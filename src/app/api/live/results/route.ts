import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { MAX_APPROVED_NOMINEES_PER_CATEGORY } from "@/lib/constants";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getEffectivePhase } from "@/lib/time";
import { upgradeDiscordAvatarUrl } from "@/lib/utils";
import type {
  Category,
  OfficialNominee,
  ServerMember,
  SiteSettings,
} from "@/types/database";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const admin = createAdminSupabaseClient();
  const [
    { data: settingsRow },
    { data: categories },
    { data: nominees },
    { data: votes },
    { data: members },
  ] = await Promise.all([
    admin.from("site_settings").select("*").eq("id", 1).maybeSingle(),
    admin.from("categories").select("*").order("sort_order", { ascending: true }),
    admin
      .from("official_nominees")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("nomination_count", { ascending: false }),
    admin.from("votes").select("category_id, nominee_id"),
    admin.from("server_members").select("discord_id, username, display_name, avatar_url"),
  ]);

  const effectivePhase = getEffectivePhase(settingsRow as SiteSettings | null);
  const catList = (categories as Category[] | null) ?? [];
  const nomList = (nominees as OfficialNominee[] | null) ?? [];

  const memberMap = new Map<string, Pick<ServerMember, "discord_id" | "username" | "display_name" | "avatar_url">>();
  for (const m of (members as Array<Pick<ServerMember, "discord_id" | "username" | "display_name" | "avatar_url">> | null) ?? []) {
    memberMap.set(m.discord_id, m);
  }

  const catVoteTotals = new Map<number, number>();
  const nomVoteTotals = new Map<string, number>();

  for (const v of votes ?? []) {
    catVoteTotals.set(v.category_id, (catVoteTotals.get(v.category_id) ?? 0) + 1);
    nomVoteTotals.set(v.nominee_id, (nomVoteTotals.get(v.nominee_id) ?? 0) + 1);
  }

  const categoriesWithResults = catList.map((cat) => {
    const totalVotes = catVoteTotals.get(cat.id) ?? 0;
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

    const catNominees = sourceNominees.map((n) => {
      const count = nomVoteTotals.get(n.id) ?? 0;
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
