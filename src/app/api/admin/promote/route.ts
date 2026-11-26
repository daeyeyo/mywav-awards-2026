import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { upgradeDiscordAvatarUrl } from "@/lib/utils";
import type { Category, Nomination, ServerMember } from "@/types/database";

export const dynamic = "force-dynamic";

async function upsertOfficialNomineeWithApprovalFallback(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  row: Record<string, unknown>,
  onConflict: string
): Promise<{ ok: boolean; missingApprovalColumn: boolean }> {
  const withApproval = { ...row, is_approved: false };
  const { error } = await admin
    .from("official_nominees")
    .upsert(withApproval, { onConflict });

  if (!error) {
    return { ok: true, missingApprovalColumn: false };
  }

  // Postgres 42703: column is_approved does not exist yet in an unmigrated DB
  if (error.code === "42703" || error.message.includes("is_approved")) {
    const retry = await admin
      .from("official_nominees")
      .upsert(row, { onConflict });
    return { ok: !retry.error, missingApprovalColumn: true };
  }

  return { ok: false, missingApprovalColumn: false };
}

async function promoteForCategory(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  cat: Category,
  nominations: Nomination[],
  memberMap: Map<string, ServerMember>,
  topN: number
): Promise<{ promoted: number; missingApprovalColumn: boolean }> {
  let missingApprovalColumn = false;

  if (cat.category_type === "MEMBER") {
    const votersByTarget = new Map<string, Set<string>>();
    for (const n of nominations) {
      if (n.category_id === cat.id && n.target_discord_id) {
        const set = votersByTarget.get(n.target_discord_id) ?? new Set<string>();
        set.add(n.nominator_discord_id);
        votersByTarget.set(n.target_discord_id, set);
      }
    }
    const ranked = Array.from(votersByTarget.entries())
      .map(([id, set]) => [id, set.size] as [string, number])
      .sort((a, b) => b[1] - a[1])
      .slice(0, topN);

    let promoted = 0;
    for (let idx = 0; idx < ranked.length; idx++) {
      const [discordId, count] = ranked[idx];
      const m = memberMap.get(discordId);
      const res = await upsertOfficialNomineeWithApprovalFallback(
        admin,
        {
          category_id: cat.id,
          nominee_type: "MEMBER",
          target_discord_id: discordId,
          display_name: m?.display_name ?? discordId,
          subtitle: m ? `@${m.username}` : discordId,
          avatar_url: m?.avatar_url
            ? upgradeDiscordAvatarUrl(m.avatar_url, 512)
            : null,
          nomination_count: count,
          sort_order: idx + 1,
        },
        "category_id,target_discord_id"
      );
      if (res.missingApprovalColumn) missingApprovalColumn = true;
      if (res.ok) promoted++;
    }
    return { promoted, missingApprovalColumn };
  }

  if (cat.category_type === "DUO") {
    const counts = new Map<
      string,
      { m1: string; m2: string; voters: Set<string> }
    >();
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
          voters: new Set<string>(),
        };
        cur.voters.add(n.nominator_discord_id);
        counts.set(n.duo_pair_key, cur);
      }
    }

    const ranked = Array.from(counts.entries())
      .map(
        ([pairKey, info]) =>
          [pairKey, { m1: info.m1, m2: info.m2, count: info.voters.size }] as const
      )
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, topN);

    let promoted = 0;
    for (let idx = 0; idx < ranked.length; idx++) {
      const [pairKey, info] = ranked[idx];
      const mem1 = memberMap.get(info.m1);
      const mem2 = memberMap.get(info.m2);
      const res = await upsertOfficialNomineeWithApprovalFallback(
        admin,
        {
          category_id: cat.id,
          nominee_type: "DUO",
          duo_member_1_id: info.m1,
          duo_member_2_id: info.m2,
          duo_pair_key: pairKey,
          display_name: `${mem1?.display_name ?? info.m1} × ${mem2?.display_name ?? info.m2}`,
          subtitle: `@${mem1?.username ?? info.m1} & @${mem2?.username ?? info.m2}`,
          avatar_url: mem1?.avatar_url
            ? upgradeDiscordAvatarUrl(mem1.avatar_url, 512)
            : null,
          secondary_avatar_url: mem2?.avatar_url
            ? upgradeDiscordAvatarUrl(mem2.avatar_url, 512)
            : null,
          nomination_count: info.count,
          sort_order: idx + 1,
        },
        "category_id,duo_pair_key"
      );
      if (res.missingApprovalColumn) missingApprovalColumn = true;
      if (res.ok) promoted++;
    }
    return { promoted, missingApprovalColumn };
  }

  return { promoted: 0, missingApprovalColumn: false };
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
  let missingApprovalColumn = false;

  if (autoAllMembers) {
    const targets = catList.filter(
      (c) => c.category_type === "MEMBER" || c.category_type === "DUO"
    );
    for (const cat of targets) {
      const res = await promoteForCategory(
        admin,
        cat,
        nomList,
        memberMap,
        topN
      );
      totalPromoted += res.promoted;
      if (res.missingApprovalColumn) missingApprovalColumn = true;
    }
    return NextResponse.json({
      promoted_count: totalPromoted,
      categories_processed: targets.length,
      migration_warning: missingApprovalColumn
        ? "Run supabase/migrations/2026_add_nominee_approval.sql in Supabase SQL Editor to enable explicit is_approved gating."
        : null,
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

  const res = await promoteForCategory(admin, cat, nomList, memberMap, topN);
  return NextResponse.json({
    promoted_count: res.promoted,
    category_id: cat.id,
    migration_warning: res.missingApprovalColumn
      ? "Run supabase/migrations/2026_add_nominee_approval.sql in Supabase SQL Editor to enable explicit is_approved gating."
      : null,
  });
}
