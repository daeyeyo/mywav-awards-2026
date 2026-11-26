import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { stringSimilarity } from "@/lib/constants";
import type {
  Category,
  Nomination,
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

  const [
    { data: categories },
    { data: nominations },
    { data: members },
    { data: officialNominees },
    { count: memberCount },
    { count: voteCount },
  ] = await Promise.all([
    admin.from("categories").select("*").order("sort_order", { ascending: true }),
    admin.from("nominations").select("*"),
    admin.from("server_members").select("*").eq("is_bot", false),
    admin
      .from("official_nominees")
      .select("*")
      .order("category_id", { ascending: true })
      .order("sort_order", { ascending: true })
      .order("nomination_count", { ascending: false }),
    admin
      .from("server_members")
      .select("*", { count: "exact", head: true })
      .eq("is_bot", false),
    admin.from("votes").select("*", { count: "exact", head: true }),
  ]);

  const memberMap = new Map<string, ServerMember>();
  for (const m of (members as ServerMember[] | null) ?? []) {
    memberMap.set(m.discord_id, m);
  }

  const catList = (categories as Category[] | null) ?? [];
  const nomList = (nominations as Nomination[] | null) ?? [];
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
    }>
  > = {};

  const promotedKeysByCat = new Map<number, Set<string>>();
  for (const off of officialList) {
    if (!promotedKeysByCat.has(off.category_id)) {
      promotedKeysByCat.set(off.category_id, new Set());
    }
    const set = promotedKeysByCat.get(off.category_id)!;
    if (off.target_discord_id) set.add(off.target_discord_id);
    if (off.duo_pair_key) set.add(off.duo_pair_key);
    if (off.nominee_type === "CUSTOM") set.add(off.display_name.toLowerCase());
  }

  for (const cat of catList) {
    const catNoms = nomList.filter((n) => n.category_id === cat.id);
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
          };
        })
        .sort((a, b) => b.count - a.count || a.display_name.localeCompare(b.display_name));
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
          };
        })
        .sort((a, b) => b.count - a.count || a.display_name.localeCompare(b.display_name));
    } else {
      const counts = new Map<
        string,
        { labels: Set<string>; voters: Set<string>; reasons: string[] }
      >();
      for (const n of catNoms) {
        const norm = (n.custom_normalized ?? "").trim();
        const raw = (n.custom_value ?? "").trim();
        if (!norm || !raw) continue;
        const cur = counts.get(norm) ?? {
          labels: new Set<string>(),
          voters: new Set<string>(),
          reasons: [],
        };
        cur.labels.add(raw);
        cur.voters.add(n.nominator_discord_id);
        if (n.reason) cur.reasons.push(n.reason);
        counts.set(norm, cur);
      }

      const items = Array.from(counts.entries())
        .map(([norm, info]) => ({
          custom_normalized: norm,
          sample_labels: Array.from(info.labels),
          count: info.voters.size,
          reasons: info.reasons.slice(0, 5),
          cluster_id: 0,
        }))
        .sort((a, b) => b.count - a.count || a.custom_normalized.localeCompare(b.custom_normalized));

      // Assign similarity cluster IDs so likely duplicates appear near each other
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
      total_members: memberCount ?? 0,
      total_nominations: nomList.length,
      total_official_nominees: officialList.length,
      total_votes: voteCount ?? 0,
    },
    categories: catList,
    member_tallies: memberTallies,
    custom_tallies: customTallies,
    official_nominees: officialList,
  });
}
