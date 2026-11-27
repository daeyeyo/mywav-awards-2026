import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getCachedCategories } from "@/lib/server-cache";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  getPredefinedCategoryConfig,
  normalizeCustomValue,
  resolvePredefinedCategoryOption,
  stringSimilarity,
} from "@/lib/constants";
import { getMytDateString } from "@/lib/time";
import type {
  EligibilityStatus,
  Nomination,
  NominationReview,
  OfficialNominee,
  ServerMember,
} from "@/types/database";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const admin = createAdminSupabaseClient();
  const todayMyt = getMytDateString(new Date());

  const [
    catList,
    { data: nominations },
    { data: members },
    { data: officialNominees },
    { count: voteCount },
    reviewsRes,
    ticketsRes,
  ] = await Promise.all([
    getCachedCategories(admin),
    admin.from("nominations").select("*"),
    admin
      .from("server_members")
      .select("discord_id, username, display_name, avatar_url, joined_year")
      .eq("is_bot", false),
    admin
      .from("official_nominees")
      .select("*")
      .order("category_id", { ascending: true })
      .order("sort_order", { ascending: true })
      .order("nomination_count", { ascending: false }),
    admin.from("votes").select("*", { count: "exact", head: true }),
    admin.from("nomination_reviews").select("*"),
    admin
      .from("daily_vote_tickets")
      .select("*", { count: "exact", head: true })
      .eq("vote_date", todayMyt),
  ]);

  const migrationNeeded =
    Boolean(
      reviewsRes.error &&
        (reviewsRes.error.code === "42P01" ||
          reviewsRes.error.message.includes("nomination_reviews"))
    ) ||
    Boolean(
      ticketsRes.error &&
        (ticketsRes.error.code === "42P01" ||
          ticketsRes.error.message.includes("daily_vote_tickets"))
    );

  const memberList = (members as ServerMember[] | null) ?? [];
  const memberMap = new Map<string, ServerMember>();
  for (const m of memberList) {
    memberMap.set(m.discord_id, m);
  }

  const reviewMap = new Map<string, NominationReview>();
  for (const r of (reviewsRes.data as NominationReview[] | null) ?? []) {
    reviewMap.set(`${r.category_id}:${r.candidate_key}`, r);
  }

  const nomList = (nominations as Nomination[] | null) ?? [];
  const nomsByCat = new Map<number, Nomination[]>();
  for (const n of nomList) {
    const arr = nomsByCat.get(n.category_id);
    if (arr) arr.push(n);
    else nomsByCat.set(n.category_id, [n]);
  }
  const officialList = (officialNominees as OfficialNominee[] | null) ?? [];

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
        if (n.reason) cur.reasons.push(n.reason);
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
            reasons: info.reasons.slice(0, 5),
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
        if (n.reason) cur.reasons.push(n.reason);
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
            reasons: info.reasons.slice(0, 5),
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
        if (n.reason) cur.reasons.push(n.reason);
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
            reasons: info.reasons.slice(0, 5),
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

  return NextResponse.json({
    stats: {
      total_members: memberList.length,
      total_nominations: nomList.length,
      total_official_nominees: officialList.length,
      total_votes: voteCount ?? 0,
      today_tickets_claimed: ticketsRes.count ?? 0,
    },
    migration_needed: migrationNeeded,
    categories: catList,
    member_tallies: memberTallies,
    custom_tallies: customTallies,
    official_nominees: officialList,
  });
}
