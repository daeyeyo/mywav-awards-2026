import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { MAX_APPROVED_NOMINEES_PER_CATEGORY } from "@/lib/constants";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getEffectivePhase,
  getMytDateString,
  getNextMytMidnightIso,
  isVotingDeployed,
  isVotingLive,
} from "@/lib/time";
import { generateReceiptCode, upgradeDiscordAvatarUrl } from "@/lib/utils";
import type {
  Category,
  DailyVoteTicket,
  OfficialNominee,
  SiteSettings,
} from "@/types/database";

export const dynamic = "force-dynamic";

function selectTop5ApprovedNominees(nominees: OfficialNominee[]): OfficialNominee[] {
  const countByCat = new Map<number, number>();
  const result: OfficialNominee[] = [];

  for (const n of nominees) {
    if (n.is_approved !== true || n.eligibility_status === "INELIGIBLE") {
      continue;
    }
    const current = countByCat.get(n.category_id) ?? 0;
    if (current >= MAX_APPROVED_NOMINEES_PER_CATEGORY) {
      continue;
    }
    countByCat.set(n.category_id, current + 1);
    result.push(n);
  }

  return result;
}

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
  const votingDeployed = isVotingDeployed(settings);
  const effectivePhase = getEffectivePhase(settings, now);
  const votingLive = isVotingLive(settings, now);

  // Strictly only show live percentages when voting is live in Phase 3 and enabled; NEVER in Blind Finale!
  const showPercentages =
    votingLive &&
    effectivePhase === "PHASE_3_VOTING" &&
    Boolean(settings?.show_live_percentages);

  // Only reveal approved Top 5 nominees once Voting is explicitly deployed or Ceremony starts
  const canViewNominees = votingLive || effectivePhase === "PHASE_5_CEREMONY";

  let enrichedNominees: OfficialNominee[] = canViewNominees
    ? selectTop5ApprovedNominees((nominees as OfficialNominee[] | null) ?? []).map(
        (n) => ({
          ...n,
          avatar_url: n.avatar_url
            ? upgradeDiscordAvatarUrl(n.avatar_url, 512)
            : null,
          secondary_avatar_url: n.secondary_avatar_url
            ? upgradeDiscordAvatarUrl(n.secondary_avatar_url, 512)
            : null,
        })
      )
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

  let todayTicket: DailyVoteTicket | null = null;
  let todayBallot = null;
  let todayVotes: Array<{ category_id: number; nominee_id: string }> = [];

  if (votingLive && session.isVerifiedMember && session.discordId) {
    const [ticketRes, { data: ballot }, { data: userVotes }] = await Promise.all([
      db
        .from("daily_vote_tickets")
        .select("*")
        .eq("voter_discord_id", session.discordId)
        .eq("vote_date", todayMyt)
        .maybeSingle(),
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

    todayTicket = (ticketRes.data as DailyVoteTicket | null) ?? null;
    todayBallot = ballot ?? null;
    todayVotes =
      (userVotes as Array<{ category_id: number; nominee_id: string }>) ?? [];
  }

  return NextResponse.json({
    effective_phase: effectivePhase,
    voting_deployed: votingDeployed,
    voting_deployed_at: settings?.voting_deployed_at ?? null,
    is_voting_live: votingLive,
    show_percentages: showPercentages,
    today_myt: todayMyt,
    next_reset_at: nextResetAt,
    categories: (categories as Category[] | null) ?? [],
    nominees: enrichedNominees,
    today_ticket: todayTicket,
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

  const settings = settingsRow as SiteSettings | null;
  if (!isVotingLive(settings, now)) {
    return NextResponse.json(
      {
        error: !isVotingDeployed(settings)
          ? "Voting has not been deployed by admins yet."
          : "Official voting is not currently open.",
      },
      { status: 403 }
    );
  }

  // Require an active, unclaimed-as-used Daily Vote Ticket for today (MYT)
  const [{ data: ticketRow, error: ticketErr }, { data: existingBallot }] =
    await Promise.all([
      db
        .from("daily_vote_tickets")
        .select("*")
        .eq("voter_discord_id", session.discordId)
        .eq("vote_date", todayMyt)
        .maybeSingle(),
      db
        .from("daily_ballots")
        .select("*")
        .eq("voter_discord_id", session.discordId)
        .eq("vote_date", todayMyt)
        .maybeSingle(),
    ]);

  if (
    ticketErr &&
    (ticketErr.code === "42P01" ||
      ticketErr.message.includes("daily_vote_tickets"))
  ) {
    return NextResponse.json(
      {
        error:
          "Database migration required: run supabase/migrations/2026_voting_lifecycle_and_tickets.sql in Supabase SQL Editor.",
      },
      { status: 400 }
    );
  }

  const ticket = ticketRow as DailyVoteTicket | null;
  if (!ticket) {
    return NextResponse.json(
      {
        error:
          "Claim your Daily Vote Ticket for today (MYT) before casting your vote.",
        code: "TICKET_REQUIRED",
      },
      { status: 403 }
    );
  }

  if (ticket.used_at || existingBallot) {
    return NextResponse.json(
      {
        error:
          "Your Daily Vote Ticket for today (UTC+8) has already been used. Come back after 00:00 MYT!",
        code: "TICKET_ALREADY_USED",
      },
      { status: 409 }
    );
  }

  const body = await request.json().catch(() => null);
  const picksInput = body?.picks;
  if (!picksInput || typeof picksInput !== "object" || Array.isArray(picksInput)) {
    return NextResponse.json(
      { error: "Invalid ballot payload." },
      { status: 400 }
    );
  }

  const seenCategories = new Set<number>();
  const entries: Array<{ category_id: number; nominee_id: string }> = [];

  for (const [catStr, rawNomId] of Object.entries(
    picksInput as Record<string, unknown>
  )) {
    const categoryId = Number(catStr);
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      return NextResponse.json(
        { error: `Invalid category key "${catStr}".` },
        { status: 400 }
      );
    }
    if (typeof rawNomId !== "string") {
      return NextResponse.json(
        {
          error:
            "You can only select 1 out of 5 approved nominees per category.",
        },
        { status: 400 }
      );
    }
    const nomineeId = rawNomId.trim();
    if (!nomineeId) continue;

    if (seenCategories.has(categoryId)) {
      return NextResponse.json(
        {
          error:
            "Only 1 nominee may be selected per category.",
        },
        { status: 400 }
      );
    }
    seenCategories.add(categoryId);
    entries.push({ category_id: categoryId, nominee_id: nomineeId });
  }

  if (entries.length === 0) {
    return NextResponse.json(
      { error: "Select at least 1 nominee before casting your ballot." },
      { status: 400 }
    );
  }

  // Load approved & eligible nominees and enforce Top 5 per category
  const { data: allOfficial, error: nomErr } = await db
    .from("official_nominees")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("nomination_count", { ascending: false });

  if (nomErr) {
    return NextResponse.json({ error: nomErr.message }, { status: 500 });
  }

  const approvedTop5 = selectTop5ApprovedNominees(
    (allOfficial as OfficialNominee[] | null) ?? []
  );
  const approvedTop5Map = new Map<string, OfficialNominee>();
  for (const n of approvedTop5) {
    approvedTop5Map.set(n.id, n);
  }

  for (const entry of entries) {
    const nom = approvedTop5Map.get(entry.nominee_id);
    if (!nom || nom.category_id !== entry.category_id) {
      return NextResponse.json(
        {
          error: `Selected nominee is not among the admin-approved Top 5 finalists for category ${entry.category_id}.`,
        },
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
      ticket_id: ticket.id,
    })
    .select("*")
    .single();

  if (ballotErr) {
    // Roll back votes if ballot insertion failed
    await db
      .from("votes")
      .delete()
      .eq("voter_discord_id", session.discordId)
      .eq("vote_date", todayMyt);
    return NextResponse.json({ error: ballotErr.message }, { status: 500 });
  }

  const { data: updatedTicket } = await db
    .from("daily_vote_tickets")
    .update({
      used_at: now.toISOString(),
      ballot_id: ballot.id,
    })
    .eq("id", ticket.id)
    .select("*")
    .single();

  return NextResponse.json({
    ballot,
    ticket: updatedTicket ?? {
      ...ticket,
      used_at: now.toISOString(),
      ballot_id: ballot.id,
    },
    votes: entries,
    today_myt: todayMyt,
  });
}
