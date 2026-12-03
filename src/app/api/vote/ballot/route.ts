import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { PHASE_META, isSelfNominee } from "@/lib/constants";
import {
  applyVotingPhaseOverride,
  devGetRecentBallots,
  devGetSandboxVoteTotals,
  devGetTicketState,
  devSubmitFullBallot,
  fillDevPlaceholderFinalists,
  getDevMockMytDate,
  getEffectiveMytDateString,
  getOwnerVotingPreviewState,
  isDevForceVotingPhase,
} from "@/lib/dev-voting-override";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  CACHE_KEYS,
  getCachedApprovedTop5Nominees,
  getCachedCategories,
  getCachedSiteSettings,
  getCachedVoteTotals,
  invalidateCacheKey,
} from "@/lib/server-cache";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getEffectivePhase,
  getNextMytMidnightIso,
  isVotingDeployed,
  isVotingLive,
} from "@/lib/time";
import { generateReceiptCode } from "@/lib/utils";
import type {
  BallotWithVotes,
  DailyBallot,
  DailyCheckinClaim,
  OfficialNominee,
  Vote,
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
    msg.includes("submit_full_voting_ballot")
  );
}

export async function GET() {
  const now = new Date();
  const devOverride = isDevForceVotingPhase();
  const todayMyt = getEffectiveMytDateString(now);
  const nextResetAt = getNextMytMidnightIso(now);
  const session = await getSessionContext();

  const db = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const [rawSettings, categories, ownerPreview] = await Promise.all([
    getCachedSiteSettings(db),
    getCachedCategories(db),
    getOwnerVotingPreviewState(session.discordId),
  ]);

  const realPhase = getEffectivePhase(rawSettings, now);
  const realVotingLive = isVotingLive(rawSettings, now);
  const settings = applyVotingPhaseOverride(rawSettings, {
    ownerPreview: ownerPreview.active,
  });
  const votingDeployed = isVotingDeployed(settings);
  const effectivePhase = getEffectivePhase(settings, now);
  const votingLive = isVotingLive(settings, now);
  const ownerPreviewActive = ownerPreview.active && !realVotingLive;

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

  if (devOverride && canViewNominees) {
    enrichedNominees = fillDevPlaceholderFinalists(categories, enrichedNominees);
  }

  if (showPercentages && enrichedNominees.length > 0) {
    if (devOverride) {
      const { catTotals, nomTotals } = devGetSandboxVoteTotals();
      enrichedNominees = enrichedNominees.map((nom) => {
        const catTotal = catTotals[nom.category_id] ?? 0;
        const count = nomTotals[nom.id] ?? 0;
        const pct = catTotal > 0 ? Math.round((count / catTotal) * 1000) / 10 : 0;
        return {
          ...nom,
          vote_percentage: pct,
        };
      });
    } else if (hasSupabaseAdminEnv()) {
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
  }

  let wallet: VoteTicketWallet | null = null;
  let todayClaim: DailyCheckinClaim | null = null;
  let recentBallots: BallotWithVotes[] = [];
  let migrationNeeded = false;

  if (devOverride && canViewNominees && session.isVerifiedMember && session.discordId) {
    const devState = devGetTicketState(session.discordId, todayMyt);
    wallet = devState.wallet;
    todayClaim = devState.todayClaim;
    recentBallots = devGetRecentBallots(session.discordId);
  } else if (canViewNominees && session.isVerifiedMember && session.discordId) {
    const [walletRes, claimRes, ballotsRes, votesRes] = await Promise.all([
      db
        .from("vote_ticket_wallets")
        .select("*")
        .eq("voter_discord_id", session.discordId)
        .maybeSingle(),
      db
        .from("daily_checkin_claims")
        .select("*")
        .eq("voter_discord_id", session.discordId)
        .eq("claim_date_myt", todayMyt)
        .maybeSingle(),
      db
        .from("daily_ballots")
        .select("*")
        .eq("voter_discord_id", session.discordId)
        .order("created_at", { ascending: false })
        .limit(20),
      db
        .from("votes")
        .select("ballot_id, category_id, nominee_id, vote_date")
        .eq("voter_discord_id", session.discordId),
    ]);

    if (
      isMissingMigrationObject(walletRes.error) ||
      isMissingMigrationObject(claimRes.error)
    ) {
      migrationNeeded = true;
    } else {
      wallet = (walletRes.data as VoteTicketWallet | null) ?? {
        voter_discord_id: session.discordId,
        available_tickets: 0,
        total_earned: 0,
        total_spent: 0,
        current_streak: 0,
        longest_streak: 0,
        last_claim_date_myt: null,
        updated_at: now.toISOString(),
      };
      todayClaim = (claimRes.data as DailyCheckinClaim | null) ?? null;
    }

    const ballotList = (ballotsRes.data as DailyBallot[] | null) ?? [];
    const voteRows =
      (votesRes.data as Array<
        Pick<Vote, "ballot_id" | "category_id" | "nominee_id" | "vote_date">
      > | null) ?? [];

    const votesByBallotId = new Map<
      string,
      Array<{ category_id: number; nominee_id: string }>
    >();
    const legacyVotesByDate = new Map<
      string,
      Array<{ category_id: number; nominee_id: string }>
    >();

    for (const v of voteRows) {
      const item = { category_id: v.category_id, nominee_id: v.nominee_id };
      if (v.ballot_id) {
        const arr = votesByBallotId.get(v.ballot_id) ?? [];
        arr.push(item);
        votesByBallotId.set(v.ballot_id, arr);
      } else {
        const arr = legacyVotesByDate.get(v.vote_date) ?? [];
        arr.push(item);
        legacyVotesByDate.set(v.vote_date, arr);
      }
    }

    recentBallots = ballotList.map((b) => ({
      ...b,
      votes:
        votesByBallotId.get(b.id) ??
        legacyVotesByDate.get(b.vote_date) ??
        [],
    }));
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
    wallet,
    claimed_today: Boolean(todayClaim),
    today_claim: todayClaim,
    recent_ballots: recentBallots,
    migration_needed: migrationNeeded,
    dev_override_active: devOverride,
    dev_mock_myt_date: devOverride ? getDevMockMytDate() : null,
    owner_preview_active: ownerPreviewActive,
    real_phase_label: PHASE_META[realPhase]?.shortLabel ?? "Nomination Review",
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
  const devOverride = isDevForceVotingPhase();
  const todayMyt = getEffectiveMytDateString(now);

  const db = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const [rawSettings, ownerPreview] = await Promise.all([
    getCachedSiteSettings(db),
    getOwnerVotingPreviewState(session.discordId),
  ]);
  const realVotingLive = isVotingLive(rawSettings, now);
  const settings = applyVotingPhaseOverride(rawSettings, {
    ownerPreview: ownerPreview.active,
  });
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

  const body = await request.json().catch(() => null);
  const picksInput = body?.picks;
  if (!picksInput || typeof picksInput !== "object" || Array.isArray(picksInput)) {
    return NextResponse.json(
      { error: "Invalid ballot payload." },
      { status: 400 }
    );
  }

  const [categories, rawApprovedTop5] = await Promise.all([
    getCachedCategories(db),
    getCachedApprovedTop5Nominees(db),
  ]);

  const approvedTop5 = devOverride
    ? fillDevPlaceholderFinalists(categories, rawApprovedTop5)
    : rawApprovedTop5;

  if (categories.length === 0) {
    return NextResponse.json(
      { error: "Award categories have not been configured yet." },
      { status: 500 }
    );
  }

  const validCategoryIds = new Set(categories.map((c) => c.id));
  const seenCategories = new Set<number>();
  const entries: Array<{ category_id: number; nominee_id: string }> = [];

  for (const [catStr, rawNomId] of Object.entries(
    picksInput as Record<string, unknown>
  )) {
    const categoryId = Number(catStr);
    if (!Number.isInteger(categoryId) || !validCategoryIds.has(categoryId)) {
      return NextResponse.json(
        { error: `Invalid category key "${catStr}".` },
        { status: 400 }
      );
    }
    if (typeof rawNomId !== "string") {
      return NextResponse.json(
        {
          error:
            "You can only select strictly 1 out of 5 approved finalists per category.",
        },
        { status: 400 }
      );
    }
    const nomineeId = rawNomId.trim();
    if (!nomineeId) continue;

    if (seenCategories.has(categoryId)) {
      return NextResponse.json(
        { error: "Only 1 finalist may be selected per category." },
        { status: 400 }
      );
    }
    seenCategories.add(categoryId);
    entries.push({ category_id: categoryId, nominee_id: nomineeId });
  }

  // Mandatory All-24-Category Validation (never deduct a ticket or save partial votes)
  const missingCategories = categories.filter(
    (cat) => !seenCategories.has(cat.id)
  );
  if (missingCategories.length > 0) {
    return NextResponse.json(
      {
        error: `All ${categories.length} categories are mandatory. Please select 1 finalist in the remaining ${missingCategories.length} categor${missingCategories.length === 1 ? "y" : "ies"} before submitting.`,
        code: "INCOMPLETE_BALLOT",
        missing_categories: missingCategories.map((c) => ({
          id: c.id,
          sort_order: c.sort_order,
          name: c.name,
        })),
      },
      { status: 400 }
    );
  }

  const catById = new Map(categories.map((c) => [c.id, c]));
  const approvedTop5Map = new Map<string, OfficialNominee>();
  for (const n of approvedTop5) {
    approvedTop5Map.set(n.id, n);
  }

  for (const entry of entries) {
    const nom = approvedTop5Map.get(entry.nominee_id);
    if (!nom || nom.category_id !== entry.category_id) {
      return NextResponse.json(
        {
          error: `Selected nominee is not among the admin-approved Top 5 finalists for category #${entry.category_id}.`,
          code: "INVALID_NOMINEE",
        },
        { status: 400 }
      );
    }

    if (isSelfNominee(nom, session.discordId)) {
      const catName =
        catById.get(entry.category_id)?.name ?? `Category #${entry.category_id}`;
      const isDuo = nom.nominee_type === "DUO";
      return NextResponse.json(
        {
          error: isDuo
            ? `You cannot vote for a duo that includes yourself in "${catName}". Please choose another duo.`
            : `You cannot vote for yourself in "${catName}". Please choose another nominee.`,
          code: "SELF_VOTE_FORBIDDEN",
          category_id: entry.category_id,
        },
        { status: 400 }
      );
    }
  }

  const receiptCode = generateReceiptCode(session.discordId, todayMyt);

  if (devOverride) {
    const devResult = devSubmitFullBallot(
      session.discordId,
      todayMyt,
      receiptCode,
      entries,
      categories.length
    );
    if (!devResult.ok) {
      return NextResponse.json(
        {
          error:
            "You need at least 1 available Vote Ticket to submit a 24-category ballot. Claim your Daily Check-in Ticket first!",
          code: "INSUFFICIENT_TICKETS",
        },
        { status: 403 }
      );
    }
    return NextResponse.json({
      ballot: devResult.ballot,
      wallet: devResult.wallet,
      votes: entries,
      today_myt: todayMyt,
      dev_override_active: true,
    });
  }

  if (!realVotingLive && ownerPreview.active) {
    if (!hasSupabaseAdminEnv()) {
      return NextResponse.json(
        { error: "SUPABASE_SERVICE_ROLE_KEY is required for Owner Voting Preview." },
        { status: 500 }
      );
    }

    const admin = createAdminSupabaseClient();
    const { data: walletRow, error: walletErr } = await admin
      .from("vote_ticket_wallets")
      .select("*")
      .eq("voter_discord_id", session.discordId)
      .maybeSingle();

    if (walletErr) {
      if (isMissingMigrationObject(walletErr)) {
        return NextResponse.json({ error: MIGRATION_MSG }, { status: 400 });
      }
      return NextResponse.json({ error: walletErr.message }, { status: 500 });
    }

    const wallet = walletRow as VoteTicketWallet | null;
    if (!wallet || wallet.available_tickets < 1) {
      return NextResponse.json(
        {
          error:
            "You need at least 1 available Vote Ticket to submit a 24-category ballot. Claim your Daily Check-in Ticket first!",
          code: "INSUFFICIENT_TICKETS",
        },
        { status: 403 }
      );
    }

    const { data: deductedWallet, error: deductErr } = await admin
      .from("vote_ticket_wallets")
      .update({
        available_tickets: wallet.available_tickets - 1,
        total_spent: wallet.total_spent + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("voter_discord_id", session.discordId)
      .eq("available_tickets", wallet.available_tickets)
      .select("*")
      .maybeSingle();

    if (deductErr) {
      return NextResponse.json({ error: deductErr.message }, { status: 500 });
    }
    if (!deductedWallet) {
      return NextResponse.json(
        {
          error:
            "You need at least 1 available Vote Ticket to submit a 24-category ballot. Claim your Daily Check-in Ticket first!",
          code: "INSUFFICIENT_TICKETS",
        },
        { status: 403 }
      );
    }

    const refundTicket = async () => {
      await admin
        .from("vote_ticket_wallets")
        .update({
          available_tickets: wallet.available_tickets,
          total_spent: wallet.total_spent,
          updated_at: new Date().toISOString(),
        })
        .eq("voter_discord_id", session.discordId);
    };

    const { count: existingBallotCount } = await admin
      .from("daily_ballots")
      .select("*", { count: "exact", head: true })
      .eq("voter_discord_id", session.discordId);

    const ballotNumber = (existingBallotCount ?? 0) + 1;

    const { data: insertedBallot, error: ballotErr } = await admin
      .from("daily_ballots")
      .insert({
        voter_discord_id: session.discordId,
        vote_date: todayMyt,
        categories_voted: categories.length,
        receipt_code: receiptCode,
        tickets_spent: 1,
        ballot_number: ballotNumber,
      })
      .select("*")
      .single();

    if (ballotErr || !insertedBallot) {
      await refundTicket();
      return NextResponse.json(
        { error: ballotErr?.message ?? "Failed to record ballot." },
        { status: 500 }
      );
    }

    const ballot = insertedBallot as DailyBallot;
    const voteRows = entries.map((e) => ({
      ballot_id: ballot.id,
      category_id: e.category_id,
      nominee_id: e.nominee_id,
      voter_discord_id: session.discordId,
      vote_date: todayMyt,
    }));

    const { error: votesErr } = await admin.from("votes").insert(voteRows);
    if (votesErr) {
      await admin.from("daily_ballots").delete().eq("id", ballot.id);
      await refundTicket();
      return NextResponse.json({ error: votesErr.message }, { status: 500 });
    }

    invalidateCacheKey(CACHE_KEYS.VOTE_TOTALS);

    return NextResponse.json({
      ballot: {
        ...ballot,
        votes: entries,
      },
      wallet: deductedWallet as VoteTicketWallet,
      votes: entries,
      today_myt: todayMyt,
      owner_preview_active: true,
    });
  }

  const { data: rpcData, error: rpcErr } = await db.rpc(
    "submit_full_voting_ballot",
    {
      p_voter_discord_id: session.discordId,
      p_receipt_code: receiptCode,
      p_picks: entries,
    }
  );

  if (rpcErr) {
    if (isMissingMigrationObject(rpcErr)) {
      return NextResponse.json({ error: MIGRATION_MSG }, { status: 400 });
    }
    if (rpcErr.message.includes("INSUFFICIENT_TICKETS")) {
      return NextResponse.json(
        {
          error:
            "You need at least 1 available Vote Ticket to submit a 24-category ballot. Claim your Daily Check-in Ticket first!",
          code: "INSUFFICIENT_TICKETS",
        },
        { status: 403 }
      );
    }
    if (rpcErr.message.includes("INCOMPLETE_BALLOT")) {
      return NextResponse.json(
        {
          error: `All ${categories.length} categories are mandatory. Please select 1 finalist in every category.`,
          code: "INCOMPLETE_BALLOT",
        },
        { status: 400 }
      );
    }
    if (rpcErr.message.includes("INVALID_NOMINEE")) {
      return NextResponse.json(
        {
          error:
            "One or more selected finalists are not currently eligible Top 5 finalists.",
          code: "INVALID_NOMINEE",
        },
        { status: 400 }
      );
    }
    if (rpcErr.message.includes("SELF_VOTE_FORBIDDEN")) {
      return NextResponse.json(
        {
          error:
            "You cannot vote for yourself or a duo that includes yourself. Please choose another nominee.",
          code: "SELF_VOTE_FORBIDDEN",
        },
        { status: 400 }
      );
    }
    if (rpcErr.message.includes("VOTING_NOT_LIVE")) {
      return NextResponse.json(
        { error: "Official voting is not currently open." },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: rpcErr.message }, { status: 500 });
  }

  invalidateCacheKey(CACHE_KEYS.VOTE_TOTALS);

  const result = rpcData as {
    ballot: DailyBallot;
    wallet: VoteTicketWallet;
  };

  return NextResponse.json({
    ballot: {
      ...result.ballot,
      votes: entries,
    },
    wallet: result.wallet,
    votes: entries,
    today_myt: todayMyt,
  });
}
