import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  devGetAllSandboxData,
  getEffectiveMytDateString,
  isDevForceVotingPhase,
} from "@/lib/dev-voting-override";
import { getCachedCategories } from "@/lib/server-cache";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { chunkArray, fetchAllRows } from "@/lib/supabase/paginate";
import {
  getPredefinedCategoryConfig,
  normalizeCustomValue,
  resolvePredefinedCategoryOption,
  stringSimilarity,
} from "@/lib/constants";
import type {
  CategoryType,
  EligibilityStatus,
  Nomination,
  NominationReview,
  OfficialNominee,
  ServerMember,
} from "@/types/database";

export const dynamic = "force-dynamic";

type ModerationMember = Pick<
  ServerMember,
  "discord_id" | "username" | "display_name" | "avatar_url" | "joined_year"
>;

export async function GET() {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const admin = createAdminSupabaseClient();
  const devOverride = isDevForceVotingPhase();
  const todayMyt = getEffectiveMytDateString(new Date());

  const [
    catList,
    nominationsRes,
    membersCountRes,
    officialNomineesRes,
    { count: voteCount },
    { count: ballotCount },
    reviewsRes,
    checkinClaimsRes,
    legacyTicketsRes,
  ] = await Promise.all([
    getCachedCategories(admin),
    fetchAllRows<Nomination>((from, to) =>
      admin
        .from("nominations")
        .select("*")
        .order("id", { ascending: true })
        .range(from, to)
    ),
    admin
      .from("server_members")
      .select("*", { count: "exact", head: true })
      .eq("is_bot", false),
    fetchAllRows<OfficialNominee>((from, to) =>
      admin
        .from("official_nominees")
        .select("*")
        .order("category_id", { ascending: true })
        .order("sort_order", { ascending: true })
        .order("nomination_count", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to)
    ),
    admin.from("votes").select("*", { count: "exact", head: true }),
    admin.from("daily_ballots").select("*", { count: "exact", head: true }),
    fetchAllRows<NominationReview>((from, to) =>
      admin
        .from("nomination_reviews")
        .select("*")
        .order("id", { ascending: true })
        .range(from, to)
    ),
    admin
      .from("daily_checkin_claims")
      .select("*", { count: "exact", head: true })
      .eq("claim_date_myt", todayMyt),
    admin
      .from("daily_vote_tickets")
      .select("*", { count: "exact", head: true })
      .eq("vote_date", todayMyt),
  ]);

  const queryError =
    nominationsRes.error ??
    membersCountRes.error ??
    officialNomineesRes.error;
  if (queryError) {
    return NextResponse.json({ error: queryError.message }, { status: 500 });
  }

  const missingCheckinTable = Boolean(
    checkinClaimsRes.error &&
      (checkinClaimsRes.error.code === "42P01" ||
        checkinClaimsRes.error.message.includes("daily_checkin_claims"))
  );

  const migrationNeeded =
    Boolean(
      reviewsRes.error &&
        (reviewsRes.error.code === "42P01" ||
          reviewsRes.error.message.includes("nomination_reviews"))
    ) || missingCheckinTable;

  const nomList = nominationsRes.data;
  const referencedMemberIds = new Set<string>();
  const nomsByCat = new Map<number, Nomination[]>();
  for (const n of nomList) {
    if (n.target_discord_id) referencedMemberIds.add(n.target_discord_id);
    if (n.duo_member_1_id) referencedMemberIds.add(n.duo_member_1_id);
    if (n.duo_member_2_id) referencedMemberIds.add(n.duo_member_2_id);
    const arr = nomsByCat.get(n.category_id);
    if (arr) arr.push(n);
    else nomsByCat.set(n.category_id, [n]);
  }

  const memberMap = new Map<string, ModerationMember>();
  const memberChunks = chunkArray(Array.from(referencedMemberIds));
  if (memberChunks.length > 0) {
    const memberPages = await Promise.all(
      memberChunks.map((ids) =>
        admin
          .from("server_members")
          .select("discord_id, username, display_name, avatar_url, joined_year")
          .in("discord_id", ids)
      )
    );
    for (const page of memberPages) {
      if (page.error) {
        return NextResponse.json({ error: page.error.message }, { status: 500 });
      }
      for (const m of (page.data as ModerationMember[] | null) ?? []) {
        memberMap.set(m.discord_id, m);
      }
    }
  }

  const reviewMap = new Map<string, NominationReview>();
  for (const r of reviewsRes.data) {
    reviewMap.set(`${r.category_id}:${r.candidate_key}`, r);
  }

  const officialList = officialNomineesRes.data;

  // Tally Member & Duo categories
  const memberTallies: Record<
    number,
    Array<{
      key: string;
      nominee_type: "MEMBER" | "DUO";
      target_discord_id: string | null;
      duo_member_1_id: string | null;
      duo_member_2_id: string | null;
      duo_pair_key: string | null;
      display_name: string;
      subtitle: string;
      avatar_url: string | null;
      secondary_avatar_url: string | null;
      count: number;
      reasons: string[];
      already_promoted: boolean;
      eligibility_status: EligibilityStatus;
      eligibility_note: string | null;
    }>
  > = {};

  // Tally Custom categories + similarity grouping
  const customTallies: Record<
    number,
    Array<{
      custom_normalized: string;
      sample_labels: string[];
      count: number;
      reasons: string[];
      cluster_id: number;
      eligibility_status: EligibilityStatus;
      eligibility_note: string | null;
    }>
  > = {};

  const promotedKeysByCat = new Map<number, Set<string>>();
  const officialByCatKey = new Map<string, OfficialNominee>();
  for (const off of officialList) {
    if (!promotedKeysByCat.has(off.category_id)) {
      promotedKeysByCat.set(off.category_id, new Set());
    }
    const set = promotedKeysByCat.get(off.category_id)!;
    if (off.target_discord_id) {
      set.add(off.target_discord_id);
      officialByCatKey.set(`${off.category_id}:${off.target_discord_id}`, off);
    }
    if (off.duo_pair_key) {
      set.add(off.duo_pair_key);
      officialByCatKey.set(`${off.category_id}:${off.duo_pair_key}`, off);
    }
    if (off.nominee_type === "CUSTOM") {
      const norm = normalizeCustomValue(off.display_name);
      set.add(norm);
      officialByCatKey.set(`${off.category_id}:${norm}`, off);
    }
  }

  for (const cat of catList) {
    const catNoms = nomsByCat.get(cat.id) ?? [];
    const promotedSet = promotedKeysByCat.get(cat.id) ?? new Set<string>();

    if (cat.category_type === "MEMBER") {
      const counts = new Map<
        string,
        { voters: Set<string>; reasons: string[] }
      >();
      for (const n of catNoms) {
        if (!n.target_discord_id) continue;
        const cur = counts.get(n.target_discord_id) ?? {
          voters: new Set<string>(),
          reasons: [],
        };
        cur.voters.add(n.nominator_discord_id);
        const trimmedReason = (n.reason ?? "").trim();
        if (trimmedReason) cur.reasons.push(trimmedReason);
        counts.set(n.target_discord_id, cur);
      }

      memberTallies[cat.id] = Array.from(counts.entries())
        .map(([discordId, info]) => {
          const m = memberMap.get(discordId);
          const rev = reviewMap.get(`${cat.id}:${discordId}`);
          const off = officialByCatKey.get(`${cat.id}:${discordId}`);
          const eligibilityStatus: EligibilityStatus =
            rev?.eligibility_status ?? off?.eligibility_status ?? "ELIGIBLE";
          const eligibilityNote =
            rev?.eligibility_note ?? off?.eligibility_note ?? null;

          return {
            key: discordId,
            nominee_type: "MEMBER" as const,
            target_discord_id: discordId,
            duo_member_1_id: null,
            duo_member_2_id: null,
            duo_pair_key: null,
            display_name: m?.display_name ?? discordId,
            subtitle: m ? `@${m.username}` : discordId,
            avatar_url: m?.avatar_url ?? null,
            secondary_avatar_url: null,
            count: info.voters.size,
            reasons: info.reasons,
            already_promoted: promotedSet.has(discordId),
            eligibility_status: eligibilityStatus,
            eligibility_note: eligibilityNote,
          };
        })
        .sort(
          (a, b) =>
            b.count - a.count || a.display_name.localeCompare(b.display_name)
        );
    } else if (cat.category_type === "DUO") {
      const counts = new Map<
        string,
        { m1: string; m2: string; voters: Set<string>; reasons: string[] }
      >();
      for (const n of catNoms) {
        if (!n.duo_pair_key || !n.duo_member_1_id || !n.duo_member_2_id) continue;
        const cur = counts.get(n.duo_pair_key) ?? {
          m1: n.duo_member_1_id,
          m2: n.duo_member_2_id,
          voters: new Set<string>(),
          reasons: [],
        };
        cur.voters.add(n.nominator_discord_id);
        const trimmedReason = (n.reason ?? "").trim();
        if (trimmedReason) cur.reasons.push(trimmedReason);
        counts.set(n.duo_pair_key, cur);
      }

      memberTallies[cat.id] = Array.from(counts.entries())
        .map(([pairKey, info]) => {
          const mem1 = memberMap.get(info.m1);
          const mem2 = memberMap.get(info.m2);
          const rev = reviewMap.get(`${cat.id}:${pairKey}`);
          const off = officialByCatKey.get(`${cat.id}:${pairKey}`);
          const eligibilityStatus: EligibilityStatus =
            rev?.eligibility_status ?? off?.eligibility_status ?? "ELIGIBLE";
          const eligibilityNote =
            rev?.eligibility_note ?? off?.eligibility_note ?? null;

          return {
            key: pairKey,
            nominee_type: "DUO" as const,
            target_discord_id: null,
            duo_member_1_id: info.m1,
            duo_member_2_id: info.m2,
            duo_pair_key: pairKey,
            display_name: `${mem1?.display_name ?? info.m1} × ${mem2?.display_name ?? info.m2}`,
            subtitle: `@${mem1?.username ?? info.m1} & @${mem2?.username ?? info.m2}`,
            avatar_url: mem1?.avatar_url ?? null,
            secondary_avatar_url: mem2?.avatar_url ?? null,
            count: info.voters.size,
            reasons: info.reasons,
            already_promoted: promotedSet.has(pairKey),
            eligibility_status: eligibilityStatus,
            eligibility_note: eligibilityNote,
          };
        })
        .sort(
          (a, b) =>
            b.count - a.count || a.display_name.localeCompare(b.display_name)
        );
    } else {
      const predefined = getPredefinedCategoryConfig(cat);
      const counts = new Map<
        string,
        { labels: Set<string>; voters: Set<string>; reasons: string[] }
      >();
      for (const n of catNoms) {
        const norm = (n.custom_normalized ?? "").trim();
        const raw = (n.custom_value ?? "").trim();
        if (!norm || !raw) continue;
        const displayLabel = predefined
          ? (resolvePredefinedCategoryOption(cat, raw) ?? raw)
          : raw;
        const cur = counts.get(norm) ?? {
          labels: new Set<string>(),
          voters: new Set<string>(),
          reasons: [],
        };
        cur.labels.add(displayLabel);
        cur.voters.add(n.nominator_discord_id);
        const trimmedReason = (n.reason ?? "").trim();
        if (trimmedReason) cur.reasons.push(trimmedReason);
        counts.set(norm, cur);
      }

      const items = Array.from(counts.entries())
        .map(([norm, info]) => {
          const rev = reviewMap.get(`${cat.id}:${norm}`);
          const off = officialByCatKey.get(`${cat.id}:${norm}`);
          const eligibilityStatus: EligibilityStatus =
            rev?.eligibility_status ?? off?.eligibility_status ?? "ELIGIBLE";
          const eligibilityNote =
            rev?.eligibility_note ?? off?.eligibility_note ?? null;

          return {
            custom_normalized: norm,
            sample_labels: Array.from(info.labels),
            count: info.voters.size,
            reasons: info.reasons,
            cluster_id: 0,
            already_promoted: promotedSet.has(norm),
            eligibility_status: eligibilityStatus,
            eligibility_note: eligibilityNote,
          };
        })
        .sort(
          (a, b) =>
            b.count - a.count ||
            a.custom_normalized.localeCompare(b.custom_normalized)
        );

      let nextCluster = 1;
      for (let i = 0; i < items.length; i++) {
        if (items[i].cluster_id !== 0) continue;
        items[i].cluster_id = nextCluster;
        for (let j = i + 1; j < items.length; j++) {
          if (
            items[j].cluster_id === 0 &&
            stringSimilarity(items[i].custom_normalized, items[j].custom_normalized) >= 0.62
          ) {
            items[j].cluster_id = nextCluster;
          }
        }
        nextCluster++;
      }

      items.sort(
        (a, b) =>
          a.cluster_id - b.cluster_id ||
          b.count - a.count ||
          a.custom_normalized.localeCompare(b.custom_normalized)
      );

      customTallies[cat.id] = items;
    }
  }

  const catById = new Map(catList.map((c) => [c.id, c]));
  const optionalNotes: Array<{
    id: string;
    category_id: number;
    category_name: string;
    category_sort_order: number;
    category_type: CategoryType;
    nominee_label: string;
    nominee_subtitle: string | null;
    reason: string;
    created_at: string;
    updated_at: string;
  }> = [];

  for (const n of nomList) {
    const trimmedReason = (n.reason ?? "").trim();
    if (!trimmedReason) continue;
    const cat = catById.get(n.category_id);
    if (!cat) continue;

    let nomineeLabel = "";
    let nomineeSubtitle: string | null = null;
    if (cat.category_type === "MEMBER" && n.target_discord_id) {
      const target = memberMap.get(n.target_discord_id);
      nomineeLabel = target?.display_name ?? n.target_discord_id;
      nomineeSubtitle = target ? `@${target.username}` : null;
    } else if (
      cat.category_type === "DUO" &&
      n.duo_member_1_id &&
      n.duo_member_2_id
    ) {
      const mem1 = memberMap.get(n.duo_member_1_id);
      const mem2 = memberMap.get(n.duo_member_2_id);
      nomineeLabel = `${mem1?.display_name ?? n.duo_member_1_id} × ${mem2?.display_name ?? n.duo_member_2_id}`;
      nomineeSubtitle = `@${mem1?.username ?? n.duo_member_1_id} & @${mem2?.username ?? n.duo_member_2_id}`;
    } else {
      const raw = (n.custom_value ?? "").trim();
      const predefined = getPredefinedCategoryConfig(cat);
      nomineeLabel = predefined
        ? (resolvePredefinedCategoryOption(cat, raw) ?? raw)
        : raw;
    }

    optionalNotes.push({
      id: n.id,
      category_id: cat.id,
      category_name: cat.name,
      category_sort_order: cat.sort_order,
      category_type: cat.category_type,
      nominee_label: nomineeLabel || "Unknown Nominee",
      nominee_subtitle: nomineeSubtitle,
      reason: trimmedReason,
      created_at: n.created_at,
      updated_at: n.updated_at,
    });
  }

  optionalNotes.sort((a, b) =>
    (b.updated_at || b.created_at).localeCompare(a.updated_at || a.created_at)
  );

  let totalVotes = voteCount ?? 0;
  let totalBallots = ballotCount ?? 0;
  let todayCheckinsCount = missingCheckinTable
    ? (legacyTicketsRes.count ?? 0)
    : (checkinClaimsRes.count ?? 0);

  if (devOverride) {
    const sandbox = devGetAllSandboxData();
    totalBallots += sandbox.ballots.length;
    totalVotes += sandbox.ballots.reduce(
      (sum, b) => sum + (b.votes?.length ?? 0),
      0
    );
    todayCheckinsCount += sandbox.claims.filter(
      (c) => c.claim_date_myt === todayMyt
    ).length;
  }

  return NextResponse.json({
    stats: {
      total_members: membersCountRes.count ?? 0,
      total_nominations: nomList.length,
      total_optional_notes: optionalNotes.length,
      total_official_nominees: officialList.length,
      total_votes: totalVotes,
      total_ballots: totalBallots,
      today_tickets_claimed: todayCheckinsCount,
    },
    migration_needed: migrationNeeded,
    categories: catList,
    member_tallies: memberTallies,
    custom_tallies: customTallies,
    optional_notes: optionalNotes,
    official_nominees: officialList,
  });
}
