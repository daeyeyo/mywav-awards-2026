import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { MAX_APPROVED_NOMINEES_PER_CATEGORY } from "@/lib/constants";
import {
  fetchAllVoteTotalsUncached,
  getCachedCategories,
  getCachedSiteSettings,
} from "@/lib/server-cache";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { chunkArray, fetchAllRows } from "@/lib/supabase/paginate";
import { getEffectivePhase } from "@/lib/time";
import { upgradeDiscordAvatarUrl } from "@/lib/utils";
import type {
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
  const [settingsRow, catList, nomineesRes, voteTotals] =
    await Promise.all([
      getCachedSiteSettings(admin),
      getCachedCategories(admin),
      fetchAllRows<OfficialNominee>((from, to) =>
        admin
          .from("official_nominees")
          .select("*")
          .order("sort_order", { ascending: true })
          .order("nomination_count", { ascending: false })
          .order("id", { ascending: true })
          .range(from, to)
      ),
      fetchAllVoteTotalsUncached(admin),
    ]);

  if (nomineesRes.error) {
    return NextResponse.json(
      { error: nomineesRes.error.message },
      { status: 500 }
    );
  }

  const effectivePhase = getEffectivePhase(settingsRow);
  const nomList = nomineesRes.data;

  const sourceNomineesByCat = new Map<number, OfficialNominee[]>();
  const referencedIds = new Set<string>();
  for (const cat of catList) {
    const rawForCat = nomList.filter(
      (n) => n.category_id === cat.id && n.eligibility_status !== "INELIGIBLE"
    );
    const approvedForCat = rawForCat
      .filter((n) => n.is_approved === true)
      .slice(0, MAX_APPROVED_NOMINEES_PER_CATEGORY);
    const sourceNominees =
      approvedForCat.length > 0
        ? approvedForCat
        : rawForCat.slice(0, MAX_APPROVED_NOMINEES_PER_CATEGORY);

    sourceNomineesByCat.set(cat.id, sourceNominees);
    for (const n of sourceNominees) {
      if (n.target_discord_id) referencedIds.add(n.target_discord_id);
      if (n.duo_member_1_id) referencedIds.add(n.duo_member_1_id);
      if (n.duo_member_2_id) referencedIds.add(n.duo_member_2_id);
    }
  }

  const memberMap = new Map<
    string,
    Pick<ServerMember, "discord_id" | "username" | "display_name" | "avatar_url">
  >();
  const memberChunks = chunkArray(Array.from(referencedIds));
  if (memberChunks.length > 0) {
    const memberPages = await Promise.all(
      memberChunks.map((ids) =>
        admin
          .from("server_members")
          .select("discord_id, username, display_name, avatar_url")
          .in("discord_id", ids)
      )
    );
    for (const page of memberPages) {
      if (page.error) {
        return NextResponse.json(
          { error: page.error.message },
          { status: 500 }
        );
      }
      for (const m of (page.data as Array<
        Pick<ServerMember, "discord_id" | "username" | "display_name" | "avatar_url">
      > | null) ?? []) {
        memberMap.set(m.discord_id, m);
      }
    }
  }

  const { catTotals, nomTotals } = voteTotals;

  const categoriesWithResults = catList.map((cat) => {
    const totalVotes = catTotals[cat.id] ?? 0;
    const sourceNominees = sourceNomineesByCat.get(cat.id) ?? [];

    const catNominees = sourceNominees.map((n) => {
      const count = nomTotals[n.id] ?? 0;
      const pct =
        totalVotes > 0 ? Math.round((count / totalVotes) * 1000) / 10 : 0;

      // Refresh high-res Discord avatars from server_members when linked
      const primaryMember = n.target_discord_id
        ? memberMap.get(n.target_discord_id)
        : n.duo_member_1_id
          ? memberMap.get(n.duo_member_1_id)
          : undefined;
      const secondaryMember = n.duo_member_2_id
        ? memberMap.get(n.duo_member_2_id)
        : undefined;

      const avatarRaw = n.avatar_url || primaryMember?.avatar_url || null;
      const secondaryRaw =
        n.secondary_avatar_url || secondaryMember?.avatar_url || null;

      return {
        ...n,
        avatar_url: avatarRaw ? upgradeDiscordAvatarUrl(avatarRaw, 512) : null,
        secondary_avatar_url: secondaryRaw
          ? upgradeDiscordAvatarUrl(secondaryRaw, 512)
          : null,
        vote_count: count,
        vote_percentage: pct,
      };
    });

    const sortedByVotes = [...catNominees].sort(
      (a, b) =>
        (b.vote_count ?? 0) - (a.vote_count ?? 0) ||
        b.nomination_count - a.nomination_count ||
        a.sort_order - b.sort_order
    );

    const winner = sortedByVotes[0] ?? null;

    return {
      category: cat,
      total_votes: totalVotes,
      nominees: catNominees,
      winner,
    };
  });

  return NextResponse.json({
    effective_phase: effectivePhase,
    categories: categoriesWithResults,
  });
}
