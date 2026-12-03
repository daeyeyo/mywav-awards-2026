import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  buildIneligibleKeySet,
  getOfficialNomineeCandidateKey,
  isNomineeIneligible,
} from "@/lib/admin-eligibility";
import {
  MAX_APPROVED_NOMINEES_PER_CATEGORY,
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
): Promise<{ ok: boolean; id: string | null; missingMigration: boolean }> {
  const withFields = {
    ...row,
    is_approved: isApproved,
    eligibility_status: "ELIGIBLE",
  };
  const { data, error } = await admin
    .from("official_nominees")
    .upsert(withFields, { onConflict })
    .select("id")
    .single();

  if (!error) {
    return {
      ok: true,
      id: (data as { id?: string } | null)?.id ?? null,
      missingMigration: false,
    };
  }

  if (
    error.code === "42703" ||
    error.message.includes("eligibility_status") ||
    error.message.includes("is_approved")
  ) {
    const retryWithApproval = await admin
      .from("official_nominees")
      .upsert({ ...row, is_approved: isApproved }, { onConflict })
      .select("id")
      .single();

    if (!retryWithApproval.error) {
      return {
        ok: true,
        id: (retryWithApproval.data as { id?: string } | null)?.id ?? null,
        missingMigration: true,
      };
    }

    const retryBase = await admin
      .from("official_nominees")
      .upsert(row, { onConflict })
      .select("id")
      .single();
    return {
      ok: !retryBase.error,
      id: (retryBase.data as { id?: string } | null)?.id ?? null,
      missingMigration: true,
    };
  }

  return { ok: false, id: null, missingMigration: false };
}

async function lockCategoryTop5Eligible(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  categoryId: number,
  preferredIds: string[],
  ineligibleKeys: ReadonlySet<string>
): Promise<{ approvedCount: number; missingMigration: boolean }> {
  const { data: catNominees, error: fetchErr } = await admin
    .from("official_nominees")
    .select("*")
    .eq("category_id", categoryId)
    .order("sort_order", { ascending: true })
    .order("nomination_count", { ascending: false })
    .order("id", { ascending: true });

  if (fetchErr) {
    return { approvedCount: 0, missingMigration: false };
  }

  const allRows = (catNominees as OfficialNominee[] | null) ?? [];
  const ineligibleRowIds: string[] = [];
  const eligibleRows: OfficialNominee[] = [];

  for (const row of allRows) {
    if (isNomineeIneligible(row, ineligibleKeys)) {
      ineligibleRowIds.push(row.id);
    } else {
      eligibleRows.push(row);
    }
  }

  if (ineligibleRowIds.length > 0) {
    await admin
      .from("official_nominees")
      .update({ is_approved: false, eligibility_status: "INELIGIBLE" })
      .in("id", ineligibleRowIds);
  }

  const eligibleIdSet = new Set(eligibleRows.map((r) => r.id));
  const lockedIds: string[] = [];
  for (const id of preferredIds) {
    if (
      eligibleIdSet.has(id) &&
      !lockedIds.includes(id) &&
      lockedIds.length < MAX_APPROVED_NOMINEES_PER_CATEGORY
    ) {
      lockedIds.push(id);
    }
  }

  // If fewer than 5 Phase 1 candidates exist, fill remaining slots with other eligible official rows
  if (lockedIds.length < MAX_APPROVED_NOMINEES_PER_CATEGORY) {
    for (const row of eligibleRows) {
      if (!lockedIds.includes(row.id)) {
        lockedIds.push(row.id);
        if (lockedIds.length >= MAX_APPROVED_NOMINEES_PER_CATEGORY) break;
      }
    }
  }

  // Unapprove all others first so the max-5 DB trigger never rejects swaps
  const toUnapprove = allRows
    .map((r) => r.id)
    .filter((id) => !lockedIds.includes(id));

  let missingMigration = false;
  if (toUnapprove.length > 0) {
    const { error: unErr } = await admin
      .from("official_nominees")
      .update({ is_approved: false })
      .in("id", toUnapprove);
    if (
      unErr &&
      (unErr.code === "42703" || unErr.message.includes("is_approved"))
    ) {
      missingMigration = true;
    }
  }

  if (lockedIds.length > 0) {
    const { error: appErr } = await admin
      .from("official_nominees")
      .update({ is_approved: true, eligibility_status: "ELIGIBLE" })
      .in("id", lockedIds);
    if (
      appErr &&
      (appErr.code === "42703" ||
        appErr.message.includes("is_approved") ||
        appErr.message.includes("eligibility_status"))
    ) {
      missingMigration = true;
      await admin
        .from("official_nominees")
        .update({ is_approved: true })
        .in("id", lockedIds);
    }
  }

  return { approvedCount: lockedIds.length, missingMigration };
}

async function promoteForCategory(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  cat: Category,
  nominations: Nomination[],
  memberMap: Map<string, ServerMember>,
  ineligibleKeys: Set<string>,
  existingByCatKey: Map<string, OfficialNominee>,
  existingAllInCat: OfficialNominee[],
  topN: number,
  lockTop5: boolean
): Promise<{
  promoted: number;
  approved: number;
  skippedIneligible: number;
  missingMigration: boolean;
}> {
  let missingMigration = false;
  let skippedIneligible = 0;
  const upsertedIds: string[] = [];

  // Always enforce unapproved + INELIGIBLE on existing official rows that match ineligibleKeys
  const existingIneligibleIds = existingAllInCat
    .filter((row) => isNomineeIneligible(row, ineligibleKeys))
    .map((row) => row.id);
  if (existingIneligibleIds.length > 0) {
    await admin
      .from("official_nominees")
      .update({ is_approved: false, eligibility_status: "INELIGIBLE" })
      .in("id", existingIneligibleIds);
  }

  let promoted = 0;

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
      .map(([id, set]) => {
        const m = memberMap.get(id);
        return {
          id,
          count: set.size,
          displayName: m?.display_name ?? id,
          member: m,
        };
      })
      .sort(
        (a, b) =>
          b.count - a.count ||
          a.displayName.localeCompare(b.displayName) ||
          a.id.localeCompare(b.id)
      )
      .filter((entry) => {
        if (ineligibleKeys.has(`${cat.id}:${entry.id}`)) {
          skippedIneligible++;
          return false;
        }
        return true;
      })
      .slice(0, topN);

    for (let idx = 0; idx < eligibleRanked.length; idx++) {
      const entry = eligibleRanked[idx];
      const existing = existingByCatKey.get(`${cat.id}:${entry.id}`);
      const keepApproved = lockTop5 ? false : existing?.is_approved === true;

      const res = await upsertOfficialNomineeWithApprovalFallback(
        admin,
        {
          category_id: cat.id,
          nominee_type: "MEMBER",
          target_discord_id: entry.id,
          display_name: entry.displayName,
          subtitle: entry.member ? `@${entry.member.username}` : entry.id,
          avatar_url: entry.member?.avatar_url
            ? upgradeDiscordAvatarUrl(entry.member.avatar_url, 512)
            : null,
          nomination_count: entry.count,
          sort_order: idx + 1,
        },
        keepApproved,
        "category_id,target_discord_id"
      );
      if (res.missingMigration) missingMigration = true;
      if (res.ok) {
        promoted++;
        if (res.id) upsertedIds.push(res.id);
      }
    }
  } else if (cat.category_type === "DUO") {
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
      .map(([pairKey, info]) => {
        const mem1 = memberMap.get(info.m1);
        const mem2 = memberMap.get(info.m2);
        return {
          pairKey,
          m1: info.m1,
          m2: info.m2,
          mem1,
          mem2,
          displayName: `${mem1?.display_name ?? info.m1} × ${mem2?.display_name ?? info.m2}`,
          count: info.voters.size,
        };
      })
      .sort(
        (a, b) =>
          b.count - a.count ||
          a.displayName.localeCompare(b.displayName) ||
          a.pairKey.localeCompare(b.pairKey)
      )
      .filter((entry) => {
        if (ineligibleKeys.has(`${cat.id}:${entry.pairKey}`)) {
          skippedIneligible++;
          return false;
        }
        return true;
      })
      .slice(0, topN);

    for (let idx = 0; idx < eligibleRanked.length; idx++) {
      const entry = eligibleRanked[idx];
      const existing = existingByCatKey.get(`${cat.id}:${entry.pairKey}`);
      const keepApproved = lockTop5 ? false : existing?.is_approved === true;

      const res = await upsertOfficialNomineeWithApprovalFallback(
        admin,
        {
          category_id: cat.id,
          nominee_type: "DUO",
          duo_member_1_id: entry.m1,
          duo_member_2_id: entry.m2,
          duo_pair_key: entry.pairKey,
          display_name: entry.displayName,
          subtitle: `@${entry.mem1?.username ?? entry.m1} & @${entry.mem2?.username ?? entry.m2}`,
          avatar_url: entry.mem1?.avatar_url
            ? upgradeDiscordAvatarUrl(entry.mem1.avatar_url, 512)
            : null,
          secondary_avatar_url: entry.mem2?.avatar_url
            ? upgradeDiscordAvatarUrl(entry.mem2.avatar_url, 512)
            : null,
          nomination_count: entry.count,
          sort_order: idx + 1,
        },
        keepApproved,
        "category_id,duo_pair_key"
      );
      if (res.missingMigration) missingMigration = true;
      if (res.ok) {
        promoted++;
        if (res.id) upsertedIds.push(res.id);
      }
    }
  } else if (cat.category_type === "CUSTOM") {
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
        return { norm, displayName: bestLabel, count: info.voters.size };
      })
      .sort(
        (a, b) =>
          b.count - a.count ||
          a.displayName.localeCompare(b.displayName) ||
          a.norm.localeCompare(b.norm)
      )
      .filter((entry) => {
        if (ineligibleKeys.has(`${cat.id}:${entry.norm}`)) {
          skippedIneligible++;
          return false;
        }
        return true;
      })
      .slice(0, topN);

    for (let idx = 0; idx < eligibleRanked.length; idx++) {
      const entry = eligibleRanked[idx];
      const existing = existingByCatKey.get(`${cat.id}:${entry.norm}`);
      if (existing) {
        const { error: updErr } = await admin
          .from("official_nominees")
          .update({
            display_name: entry.displayName,
            nomination_count: entry.count,
            sort_order: idx + 1,
            eligibility_status: "ELIGIBLE",
          })
          .eq("id", existing.id);
        if (!updErr) {
          promoted++;
          upsertedIds.push(existing.id);
        }
      } else {
        const baseInsert = {
          category_id: cat.id,
          nominee_type: "CUSTOM",
          display_name: entry.displayName,
          subtitle: predefined?.defaultSubtitle ?? "Community Nominee",
          nomination_count: entry.count,
          sort_order: idx + 1,
        };
        const { data: insData, error: insErr } = await admin
          .from("official_nominees")
          .insert({
            ...baseInsert,
            is_approved: false,
            eligibility_status: "ELIGIBLE",
          })
          .select("id")
          .single();

        if (!insErr) {
          promoted++;
          if ((insData as { id?: string } | null)?.id) {
            upsertedIds.push((insData as { id: string }).id);
          }
        } else if (
          insErr.code === "42703" ||
          insErr.message.includes("eligibility_status") ||
          insErr.message.includes("is_approved")
        ) {
          missingMigration = true;
          const retryApproval = await admin
            .from("official_nominees")
            .insert({ ...baseInsert, is_approved: false })
            .select("id")
            .single();
          if (!retryApproval.error) {
            promoted++;
            if ((retryApproval.data as { id?: string } | null)?.id) {
              upsertedIds.push((retryApproval.data as { id: string }).id);
            }
          } else {
            const retryBase = await admin
              .from("official_nominees")
              .insert(baseInsert)
              .select("id")
              .single();
            if (!retryBase.error) {
              promoted++;
              if ((retryBase.data as { id?: string } | null)?.id) {
                upsertedIds.push((retryBase.data as { id: string }).id);
              }
            }
          }
        }
      }
    }
  }

  let approved = 0;
  if (lockTop5) {
    const lockRes = await lockCategoryTop5Eligible(
      admin,
      cat.id,
      upsertedIds,
      ineligibleKeys
    );
    approved = lockRes.approvedCount;
    if (lockRes.missingMigration) missingMigration = true;
  }

  return { promoted, approved, skippedIneligible, missingMigration };
}

export async function POST(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const topN = Math.min(10, Math.max(1, Number(body?.top_n ?? 5)));
  const autoAllCategories = Boolean(body?.auto_promote_all_categories);
  const autoAllMembers = Boolean(body?.auto_promote_all_members);
  const lockTop5 = Boolean(body?.lock_top5);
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

  const reviewsList = reviewsRes.error ? [] : reviewsRes.data;
  const ineligibleKeys = buildIneligibleKeySet(
    reviewsList,
    existingOfficialRes.data
  );

  const existingByCatKey = new Map<string, OfficialNominee>();
  const existingByCat = new Map<number, OfficialNominee[]>();

  for (const off of existingOfficialRes.data) {
    const arr = existingByCat.get(off.category_id) ?? [];
    arr.push(off);
    existingByCat.set(off.category_id, arr);

    const key = getOfficialNomineeCandidateKey(off);
    if (key) {
      existingByCatKey.set(`${off.category_id}:${key}`, off);
    }
  }

  let totalPromoted = 0;
  let totalApproved = 0;
  let totalSkippedIneligible = 0;
  let categoriesWithFive = 0;
  let missingMigration = Boolean(
    reviewsRes.error && reviewsRes.error.code === "42P01"
  );

  if (autoAllCategories || autoAllMembers) {
    const targets = autoAllCategories
      ? catList
      : catList.filter(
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
        existingByCat.get(cat.id) ?? [],
        topN,
        lockTop5
      );
      totalPromoted += res.promoted;
      totalApproved += res.approved;
      totalSkippedIneligible += res.skippedIneligible;
      if (res.approved >= MAX_APPROVED_NOMINEES_PER_CATEGORY) {
        categoriesWithFive++;
      }
      if (res.missingMigration) missingMigration = true;
    }

    invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
    return NextResponse.json({
      promoted_count: totalPromoted,
      approved_count: totalApproved,
      skipped_ineligible: totalSkippedIneligible,
      categories_processed: targets.length,
      categories_with_five: categoriesWithFive,
      locked_top5: lockTop5,
      migration_warning: missingMigration
        ? "Run supabase/migrations/2026_voting_lifecycle_and_tickets.sql in Supabase SQL Editor to enable full eligibility & deployment tracking."
        : null,
    });
  }

  if (!categoryId) {
    return NextResponse.json(
      {
        error:
          "Provide category_id, auto_promote_all_members: true, or auto_promote_all_categories: true",
      },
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
    existingByCat.get(cat.id) ?? [],
    topN,
    lockTop5
  );
  invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
  return NextResponse.json({
    promoted_count: res.promoted,
    approved_count: res.approved,
    skipped_ineligible: res.skippedIneligible,
    categories_processed: 1,
    categories_with_five:
      res.approved >= MAX_APPROVED_NOMINEES_PER_CATEGORY ? 1 : 0,
    locked_top5: lockTop5,
    category_id: cat.id,
    migration_warning: res.missingMigration || missingMigration
      ? "Run supabase/migrations/2026_voting_lifecycle_and_tickets.sql in Supabase SQL Editor to enable full eligibility & deployment tracking."
      : null,
  });
}
