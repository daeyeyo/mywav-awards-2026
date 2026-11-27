import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  getCachedApprovedTop5Nominees,
  getCachedCategories,
  getCachedSiteSettings,
  getCachedVoteTotals,
} from "@/lib/server-cache";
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
import { generateReceiptCode } from "@/lib/utils";
import type {
  DailyVoteTicket,
  OfficialNominee,
} from "@/types/database";

export const dynamic = "force-dynamic";

export async function GET() {
  const now = new Date();
  const todayMyt = getMytDateString(now);
  const nextResetAt = getNextMytMidnightIso(now);
  const session = await getSessionContext();

  const db = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const [settings, categories] = await Promise.all([
    getCachedSiteSettings(db),
    getCachedCategories(db),
  ]);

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
    ? await getCachedApprovedTop5Nominees(db)
    : [];

  if (showPercentages && enrichedNominees.length > 0 && hasSupabaseAdminEnv()) {
    const admin = createAdminSupabaseClient();
    const { catTotals, nomTotals } = await getCachedVoteTotals(admin);

    enrichedNominees = enrichedNominees.map((nom) => {
      const catTotal = catTotals[nom.category_id] ?? 0;
      const count = nomTotals[nom.id] ?? 0;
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
    categories,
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

  const rl = checkRateLimit(`vote-ballot:${session.discordId}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many ballot submissions. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const now = new Date();
  const todayMyt = getMytDateString(now);

  const db = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const settings = await getCachedSiteSettings(db);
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

  // Load approved & eligible Top 5 finalists from shared cache
  const approvedTop5 = await getCachedApprovedTop5Nominees(db);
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
    if (votesInsertErr.code === "23505") {
      return NextResponse.json(
        {
          error:
            "Your Daily Vote Ticket for today (UTC+8) has already been used. Come back after 00:00 MYT!",
          code: "TICKET_ALREADY_USED",
        },
        { status: 409 }
      );
    }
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
    if (ballotErr.code === "23505") {
      return NextResponse.json(
        {
          error:
            "Your Daily Vote Ticket for today (UTC+8) has already been used. Come back after 00:00 MYT!",
          code: "TICKET_ALREADY_USED",
        },
        { status: 409 }
      );
    }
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
