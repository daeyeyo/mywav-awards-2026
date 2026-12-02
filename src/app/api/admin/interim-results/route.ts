import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { MAX_APPROVED_NOMINEES_PER_CATEGORY } from "@/lib/constants";
import {
  applyDevVotingSettingsOverride,
  devGetAllSandboxData,
  devGetSandboxVoteTotals,
  fillDevPlaceholderFinalists,
  getEffectiveMytDateString,
  isDevForceVotingPhase,
} from "@/lib/dev-voting-override";
import {
  fetchAllVoteTotalsUncached,
  getCachedCategories,
  getCachedSiteSettings,
} from "@/lib/server-cache";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/supabase/paginate";
import { getEffectivePhase, isVotingDeployed } from "@/lib/time";
import { upgradeDiscordAvatarUrl } from "@/lib/utils";
import type {
  AdminInterimResultsResponse,
  InterimCategoryResult,
  InterimNomineeTally,
  OfficialNominee,
} from "@/types/database";

export const dynamic = "force-dynamic";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
};

interface WalletAggregateRow {
  available_tickets: number;
  total_earned: number;
  total_spent: number;
}

export async function GET() {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json(
      { error: "Admin access required" },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const admin = createAdminSupabaseClient();
  const now = new Date();
  const devOverride = isDevForceVotingPhase();
  const todayMyt = getEffectiveMytDateString(now);

  const [
    settingsRow,
    catList,
    nomineesRes,
    voteTotals,
    ballotsCountRes,
    claimsTotalRes,
    claimsTodayRes,
    walletsRes,
  ] = await Promise.all([
    getCachedSiteSettings(admin),
    getCachedCategories(admin),
    fetchAllRows<OfficialNominee>((from, to) =>
      admin
        .from("official_nominees")
        .select("*")
        .eq("is_approved", true)
        .eq("eligibility_status", "ELIGIBLE")
        .order("category_id", { ascending: true })
        .order("sort_order", { ascending: true })
        .order("nomination_count", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllVoteTotalsUncached(admin),
    admin.from("daily_ballots").select("*", { count: "exact", head: true }),
    admin.from("daily_checkin_claims").select("*", { count: "exact", head: true }),
    admin
      .from("daily_checkin_claims")
      .select("*", { count: "exact", head: true })
      .eq("claim_date_myt", todayMyt),
    fetchAllRows<WalletAggregateRow>((from, to) =>
      admin
        .from("vote_ticket_wallets")
        .select("available_tickets, total_earned, total_spent")
        .order("updated_at", { ascending: true })
        .order("total_earned", { ascending: false })
        .range(from, to)
    ),
  ]);

  if (nomineesRes.error) {
    return NextResponse.json(
      { error: nomineesRes.error.message },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const settings = applyDevVotingSettingsOverride(settingsRow);
  const effectivePhase = getEffectivePhase(settings, now);
  const votingDeployed = isVotingDeployed(settings);

  const catTotals = { ...voteTotals.catTotals };
  const nomTotals = { ...voteTotals.nomTotals };

  const sourceNominees = devOverride
    ? fillDevPlaceholderFinalists(catList, nomineesRes.data)
    : nomineesRes.data;

  if (devOverride) {
    const devTotals = devGetSandboxVoteTotals();
    for (const [catIdStr, count] of Object.entries(devTotals.catTotals)) {
      const catId = Number(catIdStr);
      catTotals[catId] = (catTotals[catId] ?? 0) + count;
    }
    for (const [nomId, count] of Object.entries(devTotals.nomTotals)) {
      nomTotals[nomId] = (nomTotals[nomId] ?? 0) + count;
    }
  }

  const nomineesByCat = new Map<number, OfficialNominee[]>();
  for (const n of sourceNominees) {
    const arr = nomineesByCat.get(n.category_id) ?? [];
    if (arr.length < MAX_APPROVED_NOMINEES_PER_CATEGORY) {
      arr.push(n);
      nomineesByCat.set(n.category_id, arr);
    }
  }

  let totalCategoryVotes = 0;
  const categories: InterimCategoryResult[] = catList.map((cat) => {
    const catTotal = catTotals[cat.id] ?? 0;
    totalCategoryVotes += catTotal;
    const catNominees = nomineesByCat.get(cat.id) ?? [];

    const ranked: InterimNomineeTally[] = catNominees
      .map((n) => {
        const count = nomTotals[n.id] ?? 0;
        const pct = catTotal > 0 ? Math.round((count / catTotal) * 1000) / 10 : 0;
        return {
          id: n.id,
          rank: 0,
          display_name: n.display_name,
          subtitle: n.subtitle,
          nominee_type: n.nominee_type,
          avatar_url: n.avatar_url
            ? upgradeDiscordAvatarUrl(n.avatar_url, 256)
            : null,
          secondary_avatar_url: n.secondary_avatar_url
            ? upgradeDiscordAvatarUrl(n.secondary_avatar_url, 256)
            : null,
          nomination_count: n.nomination_count,
          vote_count: count,
          vote_percentage: pct,
        };
      })
      .sort(
        (a, b) =>
          b.vote_count - a.vote_count ||
          b.nomination_count - a.nomination_count ||
          a.display_name.localeCompare(b.display_name)
      )
      .map((item, idx) => ({ ...item, rank: idx + 1 }));

    return {
      category: cat,
      total_votes: catTotal,
      nominees: ranked,
    };
  });

  // Aggregate anonymous ticket metrics (fallback cleanly if migration tables are missing)
  let totalTicketsAwarded = 0;
  let totalTicketsSpent = 0;
  let activeTicketsInWallets = 0;

  if (!walletsRes.error) {
    for (const w of walletsRes.data) {
      activeTicketsInWallets += w.available_tickets ?? 0;
      totalTicketsAwarded += w.total_earned ?? 0;
      totalTicketsSpent += w.total_spent ?? 0;
    }
  }

  let totalBallotsCast = ballotsCountRes.count ?? 0;
  let totalCheckinClaims = claimsTotalRes.error ? 0 : (claimsTotalRes.count ?? 0);
  let todayCheckinsMyt = claimsTodayRes.error ? 0 : (claimsTodayRes.count ?? 0);

  if (devOverride) {
    const sandbox = devGetAllSandboxData();
    totalBallotsCast += sandbox.ballots.length;
    totalCheckinClaims += sandbox.claims.length;
    todayCheckinsMyt += sandbox.claims.filter(
      (c) => c.claim_date_myt === todayMyt
    ).length;
    for (const w of Object.values(sandbox.wallets)) {
      activeTicketsInWallets += w.available_tickets ?? 0;
      totalTicketsAwarded += w.total_earned ?? 0;
      totalTicketsSpent += w.total_spent ?? 0;
    }
  }

  const payload: AdminInterimResultsResponse = {
    generated_at: now.toISOString(),
    today_myt: todayMyt,
    effective_phase: effectivePhase,
    voting_deployed: votingDeployed,
    summary: {
      total_ballots_cast: totalBallotsCast,
      total_category_votes: totalCategoryVotes,
      total_checkin_claims: totalCheckinClaims,
      total_tickets_awarded: totalTicketsAwarded,
      total_tickets_spent: totalTicketsSpent,
      active_tickets_in_wallets: activeTicketsInWallets,
      today_checkins_myt: todayCheckinsMyt,
    },
    categories,
  };

  return NextResponse.json(payload, { headers: PRIVATE_NO_STORE_HEADERS });
}
