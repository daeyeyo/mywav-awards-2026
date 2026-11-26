import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getEffectivePhase,
  getMytDateString,
  getNextMytMidnightIso,
} from "@/lib/time";
import { generateReceiptCode, upgradeDiscordAvatarUrl } from "@/lib/utils";
import type { Category, OfficialNominee, SiteSettings } from "@/types/database";

export const dynamic = "force-dynamic";

export async function GET() {
  const now = new Date();
  const todayMyt = getMytDateString(now);
  const nextResetAt = getNextMytMidnightIso(now);
  const session = await getSessionContext();

  const db = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const [{ data: settingsRow }, { data: categories }, { data: nominees }] =
    await Promise.all([
      db.from("site_settings").select("*").eq("id", 1).maybeSingle(),
      db.from("categories").select("*").order("sort_order", { ascending: true }),
      db
        .from("official_nominees")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("nomination_count", { ascending: false }),
    ]);

  const settings = settingsRow as SiteSettings | null;
  const effectivePhase = getEffectivePhase(settings, now);

  // Strictly only show live percentages in Phase 3 (Voting) when enabled; NEVER in Blind Finale!
  const showPercentages =
    effectivePhase === "PHASE_3_VOTING" &&
    Boolean(settings?.show_live_percentages);

  // Only reveal admin-approved nominees once Voting / Ceremony starts
  const canViewNominees =
    effectivePhase === "PHASE_3_VOTING" ||
    effectivePhase === "PHASE_4_BLIND" ||
    effectivePhase === "PHASE_5_CEREMONY" ||
    session.isAdmin;

  let enrichedNominees: OfficialNominee[] = canViewNominees
    ? ((nominees as OfficialNominee[] | null) ?? [])
        .filter((n) => n.is_approved !== false)
        .map((n) => ({
          ...n,
          avatar_url: n.avatar_url
            ? upgradeDiscordAvatarUrl(n.avatar_url, 512)
            : null,
          secondary_avatar_url: n.secondary_avatar_url
            ? upgradeDiscordAvatarUrl(n.secondary_avatar_url, 512)
            : null,
        }))
    : [];

  if (showPercentages && enrichedNominees.length > 0 && hasSupabaseAdminEnv()) {
    const admin = createAdminSupabaseClient();
    const { data: allVotes } = await admin
      .from("votes")
      .select("category_id, nominee_id");

    const catTotals = new Map<number, number>();
    const nomTotals = new Map<string, number>();

    for (const v of allVotes ?? []) {
      catTotals.set(v.category_id, (catTotals.get(v.category_id) ?? 0) + 1);
      nomTotals.set(v.nominee_id, (nomTotals.get(v.nominee_id) ?? 0) + 1);
    }

    enrichedNominees = enrichedNominees.map((nom) => {
      const catTotal = catTotals.get(nom.category_id) ?? 0;
      const count = nomTotals.get(nom.id) ?? 0;
      const pct = catTotal > 0 ? Math.round((count / catTotal) * 1000) / 10 : 0;
      return {
        ...nom,
        vote_percentage: pct,
      };
    });
  }

  let todayBallot = null;
  let todayVotes: Array<{ category_id: number; nominee_id: string }> = [];

  if (session.isVerifiedMember && session.discordId) {
    const [{ data: ballot }, { data: userVotes }] = await Promise.all([
      db
        .from("daily_ballots")
        .select("*")
        .eq("voter_discord_id", session.discordId)
        .eq("vote_date", todayMyt)
        .maybeSingle(),
      db
        .from("votes")
        .select("category_id, nominee_id")
        .eq("voter_discord_id", session.discordId)
        .eq("vote_date", todayMyt),
    ]);
    todayBallot = ballot ?? null;
    todayVotes =
      (userVotes as Array<{ category_id: number; nominee_id: string }>) ?? [];
  }

  return NextResponse.json({
    effective_phase: effectivePhase,
    show_percentages: showPercentages,
    today_myt: todayMyt,
    next_reset_at: nextResetAt,
    categories: (categories as Category[] | null) ?? [],
    nominees: enrichedNominees,
    today_ballot: todayBallot,
    today_votes: todayVotes,
  });
}

export async function POST(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.discordId) {
    return NextResponse.json(
      { error: "Sign in with Discord required" },
      { status: 401 }
    );
  }
  if (!session.isVerifiedMember) {
    return NextResponse.json(
      { error: "Only verified Malaysian WAV Community members can vote." },
      { status: 403 }
    );
  }

  const now = new Date();
  const todayMyt = getMytDateString(now);

  const db = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: settingsRow } = await db
    .from("site_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  const effectivePhase = getEffectivePhase(
    settingsRow as SiteSettings | null,
    now
  );

  if (
    effectivePhase !== "PHASE_3_VOTING" &&
    effectivePhase !== "PHASE_4_BLIND"
  ) {
    return NextResponse.json(
      { error: "Official voting is not currently open." },
      { status: 403 }
    );
  }

  const { data: existingBallot } = await db
    .from("daily_ballots")
    .select("*")
    .eq("voter_discord_id", session.discordId)
    .eq("vote_date", todayMyt)
    .maybeSingle();

  if (existingBallot) {
    return NextResponse.json(
      {
        error:
          "You have already cast your official ballot for today (UTC+8). Come back after 00:00 MYT!",
      },
      { status: 409 }
    );
  }

  const body = await request.json().catch(() => null);
  const picksInput = body?.picks as Record<string, string> | undefined;
  if (!picksInput || typeof picksInput !== "object") {
    return NextResponse.json(
      { error: "Invalid ballot payload." },
      { status: 400 }
    );
  }

  const entries = Object.entries(picksInput)
    .map(([catStr, nomId]) => ({
      category_id: Number(catStr),
      nominee_id: String(nomId ?? "").trim(),
    }))
    .filter(
      (e) => Number.isInteger(e.category_id) && e.category_id > 0 && e.nominee_id
    );

  if (entries.length === 0) {
    return NextResponse.json(
      { error: "Select at least 1 nominee before casting your ballot." },
      { status: 400 }
    );
  }

  const nomineeIds = entries.map((e) => e.nominee_id);
  const { data: validNominees, error: nomErr } = await db
    .from("official_nominees")
    .select("*")
    .in("id", nomineeIds);

  if (nomErr) {
    return NextResponse.json({ error: nomErr.message }, { status: 500 });
  }

  const nomMap = new Map<string, OfficialNominee>();
  for (const n of (validNominees as OfficialNominee[] | null) ?? []) {
    nomMap.set(n.id, n);
  }

  for (const entry of entries) {
    const nom = nomMap.get(entry.nominee_id);
    if (!nom || nom.category_id !== entry.category_id) {
      return NextResponse.json(
        {
          error: `Invalid nominee selection for category ${entry.category_id}.`,
        },
        { status: 400 }
      );
    }
    if (nom.is_approved === false) {
      return NextResponse.json(
        { error: "One or more selected finalists have not been approved by admins." },
        { status: 400 }
      );
    }
  }

  const voteRows = entries.map((e) => ({
    category_id: e.category_id,
    nominee_id: e.nominee_id,
    voter_discord_id: session.discordId!,
    vote_date: todayMyt,
  }));

  const { error: votesInsertErr } = await db.from("votes").insert(voteRows);
  if (votesInsertErr) {
    return NextResponse.json({ error: votesInsertErr.message }, { status: 500 });
  }

  const receiptCode = generateReceiptCode(session.discordId, todayMyt);
  const { data: ballot, error: ballotErr } = await db
    .from("daily_ballots")
    .insert({
      voter_discord_id: session.discordId,
      vote_date: todayMyt,
      categories_voted: entries.length,
      receipt_code: receiptCode,
    })
    .select("*")
    .single();

  if (ballotErr) {
    return NextResponse.json({ error: ballotErr.message }, { status: 500 });
  }

  return NextResponse.json({
    ballot,
    votes: entries,
    today_myt: todayMyt,
  });
}
