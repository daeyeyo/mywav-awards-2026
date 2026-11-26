import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getEffectivePhase } from "@/lib/time";
import type { Category, OfficialNominee, SiteSettings } from "@/types/database";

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
  ] = await Promise.all([
    admin.from("site_settings").select("*").eq("id", 1).maybeSingle(),
    admin.from("categories").select("*").order("sort_order", { ascending: true }),
    admin
      .from("official_nominees")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("nomination_count", { ascending: false }),
    admin.from("votes").select("category_id, nominee_id"),
  ]);

  const effectivePhase = getEffectivePhase(settingsRow as SiteSettings | null);
  const catList = (categories as Category[] | null) ?? [];
  const nomList = (nominees as OfficialNominee[] | null) ?? [];

  const catVoteTotals = new Map<number, number>();
  const nomVoteTotals = new Map<string, number>();

  for (const v of votes ?? []) {
    catVoteTotals.set(v.category_id, (catVoteTotals.get(v.category_id) ?? 0) + 1);
    nomVoteTotals.set(v.nominee_id, (nomVoteTotals.get(v.nominee_id) ?? 0) + 1);
  }

  const categoriesWithResults = catList.map((cat) => {
    const totalVotes = catVoteTotals.get(cat.id) ?? 0;
    const catNominees = nomList
      .filter((n) => n.category_id === cat.id)
      .map((n) => {
        const count = nomVoteTotals.get(n.id) ?? 0;
        const pct =
          totalVotes > 0 ? Math.round((count / totalVotes) * 1000) / 10 : 0;
        return {
          ...n,
          vote_count: count,
          vote_percentage: pct,
        };
      });

    // Determine #1 vote-getter (ties broken by nomination_count then sort_order)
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
