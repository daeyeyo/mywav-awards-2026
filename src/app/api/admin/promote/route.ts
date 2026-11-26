import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { Category, Nomination, ServerMember } from "@/types/database";

export const dynamic = "force-dynamic";

async function promoteForCategory(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  cat: Category,
  nominations: Nomination[],
  memberMap: Map<string, ServerMember>,
  topN: number
): Promise<number> {
  if (cat.category_type === "MEMBER") {
    const counts = new Map<string, number>();
    for (const n of nominations) {
      if (n.category_id === cat.id && n.target_discord_id) {
        counts.set(n.target_discord_id, (counts.get(n.target_discord_id) ?? 0) + 1);
      }
    }
    const ranked = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, topN);

    let promoted = 0;
    for (let idx = 0; idx < ranked.length; idx++) {
      const [discordId, count] = ranked[idx];
      const m = memberMap.get(discordId);
      const { error } = await admin.from("official_nominees").upsert(
        {
          category_id: cat.id,
          nominee_type: "MEMBER",
          target_discord_id: discordId,
          display_name: m?.display_name ?? discordId,
          subtitle: m ? `@${m.username}` : discordId,
          avatar_url: m?.avatar_url ?? null,
          nomination_count: count,
          sort_order: idx + 1,
        },
        { onConflict: "category_id,target_discord_id" }
      );
      if (!error) promoted++;
    }
    return promoted;
  }

  if (cat.category_type === "DUO") {
    const counts = new Map<string, { m1: string; m2: string; count: number }>();
    for (const n of nominations) {
      if (
        n.category_id === cat.id &&
        n.duo_pair_key &&
        n.duo_member_1_id &&
        n.duo_member_2_id
      ) {
        const cur = counts.get(n.duo_pair_key) ?? {
          m1: n.duo_member_1_id,
          m2: n.duo_member_2_id,
          count: 0,
        };
        cur.count += 1;
        counts.set(n.duo_pair_key, cur);
      }
    }

    const ranked = Array.from(counts.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, topN);

    let promoted = 0;
    for (let idx = 0; idx < ranked.length; idx++) {
      const [pairKey, info] = ranked[idx];
      const mem1 = memberMap.get(info.m1);
      const mem2 = memberMap.get(info.m2);
      const { error } = await admin.from("official_nominees").upsert(
        {
          category_id: cat.id,
          nominee_type: "DUO",
          duo_member_1_id: info.m1,
          duo_member_2_id: info.m2,
          duo_pair_key: pairKey,
          display_name: `${mem1?.display_name ?? info.m1} × ${mem2?.display_name ?? info.m2}`,
          subtitle: `@${mem1?.username ?? info.m1} & @${mem2?.username ?? info.m2}`,
          avatar_url: mem1?.avatar_url ?? null,
          secondary_avatar_url: mem2?.avatar_url ?? null,
          nomination_count: info.count,
          sort_order: idx + 1,
        },
        { onConflict: "category_id,duo_pair_key" }
      );
      if (!error) promoted++;
    }
    return promoted;
  }

  return 0;
}

export async function POST(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const topN = Math.min(10, Math.max(1, Number(body?.top_n ?? 5)));
  const autoAllMembers = Boolean(body?.auto_promote_all_members);
  const categoryId = body?.category_id ? Number(body.category_id) : null;

  const admin = createAdminSupabaseClient();

  const [{ data: categories }, { data: nominations }, { data: members }] =
    await Promise.all([
      admin.from("categories").select("*").order("sort_order", { ascending: true }),
      admin.from("nominations").select("*"),
      admin.from("server_members").select("*"),
    ]);

  const catList = (categories as Category[] | null) ?? [];
  const nomList = (nominations as Nomination[] | null) ?? [];
  const memberMap = new Map<string, ServerMember>();
  for (const m of (members as ServerMember[] | null) ?? []) {
    memberMap.set(m.discord_id, m);
  }

  let totalPromoted = 0;

  if (autoAllMembers) {
    const targets = catList.filter(
      (c) => c.category_type === "MEMBER" || c.category_type === "DUO"
    );
    for (const cat of targets) {
      totalPromoted += await promoteForCategory(
        admin,
        cat,
        nomList,
        memberMap,
        topN
      );
    }
    return NextResponse.json({
      promoted_count: totalPromoted,
      categories_processed: targets.length,
    });
  }

  if (!categoryId) {
    return NextResponse.json(
      { error: "Provide category_id or auto_promote_all_members: true" },
      { status: 400 }
    );
  }

  const cat = catList.find((c) => c.id === categoryId);
  if (!cat) {
    return NextResponse.json({ error: "Category not found" }, { status: 404 });
  }

  totalPromoted = await promoteForCategory(admin, cat, nomList, memberMap, topN);
  return NextResponse.json({
    promoted_count: totalPromoted,
    category_id: cat.id,
  });
}
