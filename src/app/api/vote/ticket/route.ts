import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  devClaimDailyCheckinTicket,
  devGetTicketState,
  devResetSandbox,
  getEffectiveMytDateString,
  isDevForceVotingPhase,
} from "@/lib/dev-voting-override";
import { checkRateLimit } from "@/lib/rate-limit";
import { getCachedSiteSettings } from "@/lib/server-cache";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getMytDateString,
  getNextMytMidnightIso,
  isVotingDeployed,
  isVotingLive,
} from "@/lib/time";
import { generateTicketCode } from "@/lib/utils";
import type {
  DailyCheckinClaim,
  VoteTicketWallet,
} from "@/types/database";

export const dynamic = "force-dynamic";

const MIGRATION_MSG =
  "Database migration required: run supabase/migrations/2026_checkin_streak_wallet_and_full_ballot.sql in Supabase SQL Editor.";

function isMissingMigrationObject(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  const msg = error.message ?? "";
  return (
    error.code === "42P01" ||
    error.code === "42883" ||
    error.code === "PGRST202" ||
    msg.includes("vote_ticket_wallets") ||
    msg.includes("daily_checkin_claims") ||
    msg.includes("claim_daily_checkin_ticket")
  );
}

function getYesterdayMyt(now: Date): string {
  return getMytDateString(new Date(now.getTime() - 24 * 60 * 60 * 1000));
}

function buildEmptyWallet(discordId: string): VoteTicketWallet {
  return {
    voter_discord_id: discordId,
    available_tickets: 0,
    total_earned: 0,
    total_spent: 0,
    current_streak: 0,
    longest_streak: 0,
    last_claim_date_myt: null,
    updated_at: new Date().toISOString(),
  };
}

export async function GET() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.discordId) {
    return NextResponse.json(
      { error: "Sign in with Discord required" },
      { status: 401 }
    );
  }
  if (!session.isVerifiedMember) {
    return NextResponse.json(
      {
        error:
          "Only verified Malaysian WAV Community members can claim check-in tickets.",
      },
      { status: 403 }
    );
  }

  const now = new Date();
  const devOverride = isDevForceVotingPhase();
  const todayMyt = getEffectiveMytDateString(now);
  const yesterdayMyt = getYesterdayMyt(now);
  const nextResetAt = getNextMytMidnightIso(now);

  if (devOverride) {
    const devState = devGetTicketState(session.discordId, todayMyt);
    return NextResponse.json({
      is_voting_live: true,
      voting_deployed: true,
      today_myt: todayMyt,
      next_reset_at: nextResetAt,
      claimed_today: devState.claimedToday,
      effective_streak: devState.effectiveStreak,
      wallet: devState.wallet,
      today_claim: devState.todayClaim,
      claims: devState.claims,
      ballots_cast_count: devState.ballotsCastCount,
      migration_needed: false,
      dev_override_active: true,
    });
  }

  const db = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const settings = await getCachedSiteSettings(db);
  const votingDeployed = isVotingDeployed(settings);
  const votingLive = isVotingLive(settings, now);

  const [walletRes, claimsRes, ballotsCountRes] = await Promise.all([
    db
      .from("vote_ticket_wallets")
      .select("*")
      .eq("voter_discord_id", session.discordId)
      .maybeSingle(),
    db
      .from("daily_checkin_claims")
      .select("*")
      .eq("voter_discord_id", session.discordId)
      .order("claim_date_myt", { ascending: false })
      .limit(30),
    db
      .from("daily_ballots")
      .select("*", { count: "exact", head: true })
      .eq("voter_discord_id", session.discordId),
  ]);

  if (
    isMissingMigrationObject(walletRes.error) ||
    isMissingMigrationObject(claimsRes.error)
  ) {
    return NextResponse.json({
      is_voting_live: votingLive,
      voting_deployed: votingDeployed,
      today_myt: todayMyt,
      next_reset_at: nextResetAt,
      claimed_today: false,
      effective_streak: 0,
      wallet: buildEmptyWallet(session.discordId),
      today_claim: null,
      claims: [],
      ballots_cast_count: ballotsCountRes.count ?? 0,
      migration_needed: true,
    });
  }

  if (walletRes.error) {
    return NextResponse.json(
      { error: walletRes.error.message },
      { status: 500 }
    );
  }
  if (claimsRes.error) {
    return NextResponse.json(
      { error: claimsRes.error.message },
      { status: 500 }
    );
  }

  const wallet =
    (walletRes.data as VoteTicketWallet | null) ??
    buildEmptyWallet(session.discordId);
  const claims = (claimsRes.data as DailyCheckinClaim[] | null) ?? [];
  const todayClaim =
    claims.find((c) => c.claim_date_myt === todayMyt) ?? null;

  const isStreakActive =
    wallet.last_claim_date_myt === todayMyt ||
    wallet.last_claim_date_myt === yesterdayMyt;
  const effectiveStreak = isStreakActive ? wallet.current_streak : 0;

  return NextResponse.json({
    is_voting_live: votingLive,
    voting_deployed: votingDeployed,
    today_myt: todayMyt,
    next_reset_at: nextResetAt,
    claimed_today: Boolean(todayClaim),
    effective_streak: effectiveStreak,
    wallet,
    today_claim: todayClaim,
    claims,
    ballots_cast_count: ballotsCountRes.count ?? 0,
    migration_needed: false,
  });
}

export async function POST() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.discordId) {
    return NextResponse.json(
      { error: "Sign in with Discord required" },
      { status: 401 }
    );
  }
  if (!session.isVerifiedMember) {
    return NextResponse.json(
      {
        error:
          "Only verified Malaysian WAV Community members can claim check-in tickets.",
      },
      { status: 403 }
    );
  }

  const rl = checkRateLimit(`vote-ticket:${session.discordId}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many check-in attempts. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const now = new Date();
  const devOverride = isDevForceVotingPhase();
  const todayMyt = getEffectiveMytDateString(now);
  const nextResetAt = getNextMytMidnightIso(now);

  if (devOverride) {
    const ticketCode = generateTicketCode(session.discordId, todayMyt);
    const devResult = devClaimDailyCheckinTicket(
      session.discordId,
      todayMyt,
      ticketCode
    );
    return NextResponse.json({
      already_claimed: devResult.already_claimed,
      awarded_tickets: devResult.awarded_tickets,
      claim: devResult.claim,
      wallet: devResult.wallet,
      today_myt: todayMyt,
      next_reset_at: nextResetAt,
      dev_override_active: true,
    });
  }

  const db = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const settings = await getCachedSiteSettings(db);
  if (!isVotingLive(settings, now)) {
    return NextResponse.json(
      {
        error:
          "Voting has not been deployed or is currently closed. Daily check-in tickets are only available during the live voting phase.",
      },
      { status: 403 }
    );
  }

  const ticketCode = generateTicketCode(session.discordId, todayMyt);
  const { data: rpcData, error: rpcErr } = await db.rpc(
    "claim_daily_checkin_ticket",
    {
      p_voter_discord_id: session.discordId,
      p_ticket_code: ticketCode,
    }
  );

  if (rpcErr) {
    if (isMissingMigrationObject(rpcErr)) {
      return NextResponse.json({ error: MIGRATION_MSG }, { status: 400 });
    }
    if (rpcErr.message.includes("VOTING_NOT_LIVE")) {
      return NextResponse.json(
        { error: "Official voting is not currently live." },
        { status: 403 }
      );
    }
    if (
      rpcErr.message.includes("UNAUTHORIZED") ||
      rpcErr.message.includes("UNVERIFIED_MEMBER")
    ) {
      return NextResponse.json(
        { error: "Only verified Malaysian WAV Community members can claim tickets." },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: rpcErr.message }, { status: 500 });
  }

  const result = rpcData as {
    already_claimed: boolean;
    awarded_tickets: number;
    claim: DailyCheckinClaim | null;
    wallet: VoteTicketWallet | null;
  } | null;

  return NextResponse.json({
    already_claimed: Boolean(result?.already_claimed),
    awarded_tickets: result?.awarded_tickets ?? 0,
    claim: result?.claim ?? null,
    wallet: result?.wallet ?? buildEmptyWallet(session.discordId),
    today_myt: todayMyt,
    next_reset_at: nextResetAt,
  });
}

export async function DELETE() {
  if (!isDevForceVotingPhase()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.discordId) {
    return NextResponse.json(
      { error: "Sign in with Discord required" },
      { status: 401 }
    );
  }
  devResetSandbox(session.discordId);
  return NextResponse.json({ reset: true });
}
