import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  getPredefinedCategoryConfig,
  normalizeCategoriesDisplay,
  normalizeCustomValue,
  resolvePredefinedCategoryOption,
} from "@/lib/constants";
import { CACHE_KEYS, invalidateCacheKey } from "@/lib/server-cache";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/supabase/paginate";
import { upgradeDiscordAvatarUrl } from "@/lib/utils";
import type {
  Category,
  Nomination,
  NominationReview,
  OfficialNominee,
  ServerMember,
} from "@/types/database";

export const dynamic = "force-dynamic";

async function upsertOfficialNomineeWithApprovalFallback(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  row: Record<string, unknown>,
  isApproved: boolean,
  onConflict: string
): Promise<{ ok: boolean; missingMigration: boolean }> {
  const withFields = {
    ...row,
    is_approved: isApproved,
    eligibility_status: "ELIGIBLE",
  };
  const { error } = await admin
    .from("official_nominees")
    .upsert(withFields, { onConflict });

  if (!error) {
    return { ok: true, missingMigration: false };
  }

  if (
    error.code === "42703" ||
    error.message.includes("eligibility_status") ||
    error.message.includes("is_approved")
  ) {
    const retryWithApproval = await admin
      .from("official_nominees")
      .upsert({ ...row, is_approved: isApproved }, { onConflict });

    if (!retryWithApproval.error) {
      return { ok: true, missingMigration: true };
    }

    const retryBase = await admin
      .from("official_nominees")
      .upsert(row, { onConflict });
    return { ok: !retryBase.error, missingMigration: true };
  }

  return { ok: false, missingMigration: false };
}

async function promoteForCategory(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  cat: Category,
  nominations: Nomination[],
  memberMap: Map<string, ServerMember>,
  ineligibleKeys: Set<string>,
  existingByCatKey: Map<string, OfficialNominee>,
  topN: number
): Promise<{ promoted: number; skippedIneligible: number; missingMigration: boolean }> {
  let missingMigration = false;
  let skippedIneligible = 0;

  if (cat.category_type === "MEMBER") {
    const votersByTarget = new Map<string, Set<string>>();
    for (const n of nominations) {
      if (n.category_id === cat.id && n.target_discord_id) {
        const set = votersByTarget.get(n.target_discord_id) ?? new Set<string>();
        set.add(n.nominator_discord_id);
        votersByTarget.set(n.target_discord_id, set);
      }
    }
    const eligibleRanked = Array.from(votersByTarget.entries())
      .map(([id, set]) => [id, set.size] as [string, number])
      .sort((a, b) => b[1] - a[1])
      .filter(([id]) => {
        if (ineligibleKeys.has(`${cat.id}:${id}`)) {
          skippedIneligible++;
          return false;
        }
        return true;
      })
      .slice(0, topN);

    let promoted = 0;
    for (let idx = 0; idx < eligibleRanked.length; idx++) {
      const [discordId, count] = eligibleRanked[idx];
      const m = memberMap.get(discordId);
      const existing = existingByCatKey.get(`${cat.id}:${discordId}`);
      const keepApproved = existing?.is_approved === true;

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
        keepApproved,
        "category_id,target_discord_id"
      );
      if (res.missingMigration) missingMigration = true;
      if (res.ok) promoted++;
    }
    return { promoted, skippedIneligible, missingMigration };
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

    const eligibleRanked = Array.from(counts.entries())
      .map(
        ([pairKey, info]) =>
          [pairKey, { m1: info.m1, m2: info.m2, count: info.voters.size }] as const
      )
      .sort((a, b) => b[1].count - a[1].count)
      .filter(([pairKey]) => {
        if (ineligibleKeys.has(`${cat.id}:${pairKey}`)) {
          skippedIneligible++;
          return false;
        }
        return true;
      })
      .slice(0, topN);

    let promoted = 0;
    for (let idx = 0; idx < eligibleRanked.length; idx++) {
      const [pairKey, info] = eligibleRanked[idx];
      const mem1 = memberMap.get(info.m1);
      const mem2 = memberMap.get(info.m2);
      const existing = existingByCatKey.get(`${cat.id}:${pairKey}`);
      const keepApproved = existing?.is_approved === true;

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
        keepApproved,
        "category_id,duo_pair_key"
      );
      if (res.missingMigration) missingMigration = true;
      if (res.ok) promoted++;
    }
    return { promoted, skippedIneligible, missingMigration };
  }

  if (cat.category_type === "CUSTOM") {
    const predefined = getPredefinedCategoryConfig(cat);
    const counts = new Map<
      string,
      { voters: Set<string>; variants: Map<string, number> }
    >();

    for (const n of nominations) {
      if (n.category_id !== cat.id) continue;
      const raw = (n.custom_value ?? "").trim();
      const norm = (n.custom_normalized ?? normalizeCustomValue(raw)).trim();
      if (!norm || !raw) continue;
      const displayLabel = predefined
        ? (resolvePredefinedCategoryOption(cat, raw) ?? raw)
        : raw;
      const cur = counts.get(norm) ?? {
        voters: new Set<string>(),
        variants: new Map<string, number>(),
      };
      cur.voters.add(n.nominator_discord_id);
      cur.variants.set(displayLabel, (cur.variants.get(displayLabel) ?? 0) + 1);
      counts.set(norm, cur);
    }

    const eligibleRanked = Array.from(counts.entries())
      .map(([norm, info]) => {
        let bestLabel = norm;
        let bestCount = -1;
        for (const [label, c] of info.variants.entries()) {
          if (c > bestCount) {
            bestCount = c;
            bestLabel = label;
          }
        }
        return [norm, { displayName: bestLabel, count: info.voters.size }] as const;
      })
      .sort(
        (a, b) =>
          b[1].count - a[1].count ||
          a[1].displayName.localeCompare(b[1].displayName)
      )
      .filter(([norm]) => {
        if (ineligibleKeys.has(`${cat.id}:${norm}`)) {
          skippedIneligible++;
          return false;
        }
        return true;
      })
      .slice(0, topN);

    let promoted = 0;
    for (let idx = 0; idx < eligibleRanked.length; idx++) {
      const [norm, info] = eligibleRanked[idx];
      const existing = existingByCatKey.get(`${cat.id}:${norm}`);
      if (existing) {
        const { error: updErr } = await admin
          .from("official_nominees")
          .update({
            display_name: info.displayName,
            nomination_count: info.count,
            sort_order: idx + 1,
          })
          .eq("id", existing.id);
        if (!updErr) promoted++;
      } else {
        const baseInsert = {
          category_id: cat.id,
          nominee_type: "CUSTOM",
          display_name: info.displayName,
          subtitle: predefined?.defaultSubtitle ?? "Community Nominee",
          nomination_count: info.count,
          sort_order: idx + 1,
        };
        const { error: insErr } = await admin
          .from("official_nominees")
          .insert({
            ...baseInsert,
            is_approved: false,
            eligibility_status: "ELIGIBLE",
          });

        if (!insErr) {
          promoted++;
        } else if (
          insErr.code === "42703" ||
          insErr.message.includes("eligibility_status") ||
          insErr.message.includes("is_approved")
        ) {
          missingMigration = true;
          const retryApproval = await admin
            .from("official_nominees")
            .insert({ ...baseInsert, is_approved: false });
          if (!retryApproval.error) {
            promoted++;
          } else {
            const retryBase = await admin
              .from("official_nominees")
              .insert(baseInsert);
            if (!retryBase.error) promoted++;
          }
        }
      }
    }

    return { promoted, skippedIneligible, missingMigration };
  }

  return { promoted: 0, skippedIneligible: 0, missingMigration: false };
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

  const [
    { data: categories, error: categoriesError },
    nominationsRes,
    membersRes,
    existingOfficialRes,
    reviewsRes,
  ] = await Promise.all([
    admin.from("categories").select("*").order("sort_order", { ascending: true }),
    fetchAllRows<Nomination>((from, to) =>
      admin
        .from("nominations")
        .select("*")
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<ServerMember>((from, to) =>
      admin
        .from("server_members")
        .select("*")
        .order("discord_id", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<OfficialNominee>((from, to) =>
      admin
        .from("official_nominees")
        .select("*")
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<NominationReview>((from, to) =>
      admin
        .from("nomination_reviews")
        .select("*")
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);

  const queryError =
    categoriesError ??
    nominationsRes.error ??
    membersRes.error ??
    existingOfficialRes.error;
  if (queryError) {
    return NextResponse.json({ error: queryError.message }, { status: 500 });
  }

  const catList = normalizeCategoriesDisplay(
    (categories as Category[] | null) ?? []
  );
  const nomList = nominationsRes.data;
  const memberMap = new Map<string, ServerMember>();
  for (const m of membersRes.data) {
    memberMap.set(m.discord_id, m);
  }

  const ineligibleKeys = new Set<string>();
  const existingByCatKey = new Map<string, OfficialNominee>();

  for (const r of reviewsRes.data) {
    if (r.eligibility_status === "INELIGIBLE") {
      ineligibleKeys.add(`${r.category_id}:${r.candidate_key}`);
    }
  }
  for (const off of existingOfficialRes.data) {
    const key =
      off.target_discord_id ??
      off.duo_pair_key ??
      (off.nominee_type === "CUSTOM" && off.display_name
        ? normalizeCustomValue(off.display_name)
        : null);
    if (key) {
      existingByCatKey.set(`${off.category_id}:${key}`, off);
      if (off.eligibility_status === "INELIGIBLE") {
        ineligibleKeys.add(`${off.category_id}:${key}`);
      }
    }
  }

  let totalPromoted = 0;
  let totalSkippedIneligible = 0;
  let missingMigration = Boolean(
    reviewsRes.error && reviewsRes.error.code === "42P01"
  );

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
        ineligibleKeys,
        existingByCatKey,
        topN
      );
      totalPromoted += res.promoted;
      totalSkippedIneligible += res.skippedIneligible;
      if (res.missingMigration) missingMigration = true;
    }
    invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
    return NextResponse.json({
      promoted_count: totalPromoted,
      skipped_ineligible: totalSkippedIneligible,
      categories_processed: targets.length,
      migration_warning: missingMigration
        ? "Run supabase/migrations/2026_voting_lifecycle_and_tickets.sql in Supabase SQL Editor to enable full eligibility & deployment tracking."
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

  const res = await promoteForCategory(
    admin,
    cat,
    nomList,
    memberMap,
    ineligibleKeys,
    existingByCatKey,
    topN
  );
  invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
  return NextResponse.json({
    promoted_count: res.promoted,
    skipped_ineligible: res.skippedIneligible,
    category_id: cat.id,
    migration_warning: res.missingMigration || missingMigration
      ? "Run supabase/migrations/2026_voting_lifecycle_and_tickets.sql in Supabase SQL Editor to enable full eligibility & deployment tracking."
      : null,
  });
}
