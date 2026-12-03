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
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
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

function isMissingColumnError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  const msg = error.message ?? "";
  return (
    error.code === "42703" ||
    msg.includes("eligibility_status") ||
    msg.includes("is_approved")
  );
}

interface SaveRowResult {
  ok: boolean;
  id: string | null;
  missingMigration: boolean;
  error?: string;
}

async function findConflictingOfficialNominee(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  row: Record<string, unknown>
): Promise<OfficialNominee | null> {
  const categoryId = Number(row.category_id);
  const nomineeType = String(row.nominee_type ?? "");
  const targetDiscordId =
    typeof row.target_discord_id === "string" ? row.target_discord_id : null;
  const duoPairKey =
    typeof row.duo_pair_key === "string" ? row.duo_pair_key : null;
  const displayName =
    typeof row.display_name === "string" ? row.display_name : null;

  if (targetDiscordId) {
    const { data } = await admin
      .from("official_nominees")
      .select("*")
      .eq("category_id", categoryId)
      .eq("target_discord_id", targetDiscordId)
      .maybeSingle();
    if (data) return data as OfficialNominee;
  }

  if (duoPairKey) {
    const { data } = await admin
      .from("official_nominees")
      .select("*")
      .eq("category_id", categoryId)
      .eq("duo_pair_key", duoPairKey)
      .maybeSingle();
    if (data) return data as OfficialNominee;
  }

  if (nomineeType === "CUSTOM" && displayName) {
    const { data } = await admin
      .from("official_nominees")
      .select("*")
      .eq("category_id", categoryId)
      .eq("nominee_type", "CUSTOM");
    const targetLower = displayName.trim().toLowerCase();
    const targetNorm = normalizeCustomValue(displayName);
    const match = ((data as OfficialNominee[] | null) ?? []).find((n) => {
      const nLower = (n.display_name ?? "").trim().toLowerCase();
      return (
        nLower === targetLower ||
        normalizeCustomValue(n.display_name ?? "") === targetNorm
      );
    });
    if (match) return match;
  }

  return null;
}

/**
 * Explicitly updates by primary key `id` when a matching row exists, or inserts
 * a new row (handling `23505` races cleanly). Avoids `.upsert(..., { onConflict })`
 * which fails with Postgres `42P10` against partial unique indexes.
 */
async function saveOfficialNomineeRow(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  existingRow: OfficialNominee | undefined,
  row: Record<string, unknown>,
  isApproved: boolean
): Promise<SaveRowResult> {
  const executeWrite = async (
    targetId: string | null,
    payload: Record<string, unknown>
  ) => {
    if (targetId) {
      return admin
        .from("official_nominees")
        .update(payload)
        .eq("id", targetId)
        .select("id")
        .single();
    }
    return admin
      .from("official_nominees")
      .insert(payload)
      .select("id")
      .single();
  };

  let targetId = existingRow?.id ?? null;
  let { data, error } = await executeWrite(targetId, {
    ...row,
    is_approved: isApproved,
    eligibility_status: "ELIGIBLE",
  });

  if (error?.code === "23505" && !targetId) {
    const conflictRow = await findConflictingOfficialNominee(admin, row);
    if (conflictRow) {
      targetId = conflictRow.id;
      const retryConflict = await executeWrite(targetId, {
        ...row,
        is_approved: isApproved,
        eligibility_status: "ELIGIBLE",
      });
      data = retryConflict.data;
      error = retryConflict.error;
    }
  }

  if (!error) {
    return {
      ok: true,
      id: (data as { id?: string } | null)?.id ?? targetId,
      missingMigration: false,
    };
  }

  if (isMissingColumnError(error)) {
    const retryWithApproval = await executeWrite(targetId, {
      ...row,
      is_approved: isApproved,
    });
    if (!retryWithApproval.error) {
      return {
        ok: true,
        id:
          (retryWithApproval.data as { id?: string } | null)?.id ?? targetId,
        missingMigration: true,
      };
    }

    if (isMissingColumnError(retryWithApproval.error)) {
      const retryBase = await executeWrite(targetId, row);
      if (!retryBase.error) {
        return {
          ok: true,
          id: (retryBase.data as { id?: string } | null)?.id ?? targetId,
          missingMigration: true,
        };
      }
      console.error("[admin/promote] saveOfficialNomineeRow base retry failed:", retryBase.error);
      return {
        ok: false,
        id: null,
        missingMigration: true,
        error: retryBase.error.message,
      };
    }

    console.error("[admin/promote] saveOfficialNomineeRow approval retry failed:", retryWithApproval.error);
    return {
      ok: false,
      id: null,
      missingMigration: true,
      error: retryWithApproval.error.message,
    };
  }

  console.error("[admin/promote] saveOfficialNomineeRow failed:", error);
  return {
    ok: false,
    id: null,
    missingMigration: false,
    error: error.message,
  };
}

async function lockCategoryTop5Eligible(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  categoryId: number,
  preferredIds: string[],
  ineligibleKeys: ReadonlySet<string>
): Promise<{ approvedCount: number; missingMigration: boolean; error?: string }> {
  const { data: catNominees, error: fetchErr } = await admin
    .from("official_nominees")
    .select("*")
    .eq("category_id", categoryId)
    .order("sort_order", { ascending: true })
    .order("nomination_count", { ascending: false })
    .order("id", { ascending: true });

  if (fetchErr) {
    console.error("[admin/promote] lockCategoryTop5Eligible fetch failed:", fetchErr);
    return { approvedCount: 0, missingMigration: false, error: fetchErr.message };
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

  let missingMigration = false;

  if (ineligibleRowIds.length > 0) {
    const { error: ineligErr } = await admin
      .from("official_nominees")
      .update({ is_approved: false, eligibility_status: "INELIGIBLE" })
      .in("id", ineligibleRowIds);

    if (ineligErr) {
      if (isMissingColumnError(ineligErr)) {
        missingMigration = true;
      } else {
        console.error("[admin/promote] lockCategoryTop5Eligible ineligible update failed:", ineligErr);
        return { approvedCount: 0, missingMigration, error: ineligErr.message };
      }
    }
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

  // If fewer than 5 Phase 1 candidates exist, lock all available eligible rows (1..4)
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

  if (toUnapprove.length > 0) {
    const { error: unErr } = await admin
      .from("official_nominees")
      .update({ is_approved: false })
      .in("id", toUnapprove);
    if (unErr) {
      if (isMissingColumnError(unErr)) {
        missingMigration = true;
      } else {
        console.error("[admin/promote] lockCategoryTop5Eligible unapprove failed:", unErr);
        return { approvedCount: 0, missingMigration, error: unErr.message };
      }
    }
  }

  if (lockedIds.length > 0) {
    const { error: appErr } = await admin
      .from("official_nominees")
      .update({ is_approved: true, eligibility_status: "ELIGIBLE" })
      .in("id", lockedIds);
    if (appErr) {
      if (isMissingColumnError(appErr)) {
        missingMigration = true;
        const { error: retryAppErr } = await admin
          .from("official_nominees")
          .update({ is_approved: true })
          .in("id", lockedIds);
        if (retryAppErr && !isMissingColumnError(retryAppErr)) {
          console.error("[admin/promote] lockCategoryTop5Eligible retry approve failed:", retryAppErr);
          return {
            approvedCount: 0,
            missingMigration,
            error: retryAppErr.message,
          };
        }
      } else {
        console.error("[admin/promote] lockCategoryTop5Eligible approve failed:", appErr);
        return { approvedCount: 0, missingMigration, error: appErr.message };
      }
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
  error?: string;
}> {
  let missingMigration = false;
  let skippedIneligible = 0;
  const upsertedIds: string[] = [];

  // Always enforce unapproved + INELIGIBLE on existing official rows that match ineligibleKeys
  const existingIneligibleIds = existingAllInCat
    .filter((row) => isNomineeIneligible(row, ineligibleKeys))
    .map((row) => row.id);
  if (existingIneligibleIds.length > 0) {
    const { error: ineligSyncErr } = await admin
      .from("official_nominees")
      .update({ is_approved: false, eligibility_status: "INELIGIBLE" })
      .in("id", existingIneligibleIds);
    if (ineligSyncErr) {
      if (isMissingColumnError(ineligSyncErr)) {
        missingMigration = true;
      } else {
        console.error("[admin/promote] promoteForCategory ineligible sync failed:", ineligSyncErr);
        return {
          promoted: 0,
          approved: 0,
          skippedIneligible,
          missingMigration,
          error: ineligSyncErr.message,
        };
      }
    }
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

      const res = await saveOfficialNomineeRow(
        admin,
        existing,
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
        keepApproved
      );
      if (res.missingMigration) missingMigration = true;
      if (!res.ok) {
        return {
          promoted,
          approved: 0,
          skippedIneligible,
          missingMigration,
          error: res.error ?? `Failed to save finalist in category #${cat.sort_order}.`,
        };
      }
      promoted++;
      if (res.id) upsertedIds.push(res.id);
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

      const res = await saveOfficialNomineeRow(
        admin,
        existing,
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
        keepApproved
      );
      if (res.missingMigration) missingMigration = true;
      if (!res.ok) {
        return {
          promoted,
          approved: 0,
          skippedIneligible,
          missingMigration,
          error: res.error ?? `Failed to save duo finalist in category #${cat.sort_order}.`,
        };
      }
      promoted++;
      if (res.id) upsertedIds.push(res.id);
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
      const existing =
        existingByCatKey.get(`${cat.id}:${entry.norm}`) ??
        existingByCatKey.get(
          `${cat.id}:lower:${entry.displayName.trim().toLowerCase()}`
        );
      const keepApproved = lockTop5 ? false : existing?.is_approved === true;

      const res = await saveOfficialNomineeRow(
        admin,
        existing,
        {
          category_id: cat.id,
          nominee_type: "CUSTOM",
          display_name: entry.displayName,
          subtitle:
            existing?.subtitle ??
            predefined?.defaultSubtitle ??
            "Community Nominee",
          nomination_count: entry.count,
          sort_order: idx + 1,
        },
        keepApproved
      );
      if (res.missingMigration) missingMigration = true;
      if (!res.ok) {
        return {
          promoted,
          approved: 0,
          skippedIneligible,
          missingMigration,
          error:
            res.error ??
            `Failed to save custom finalist in category #${cat.sort_order}.`,
        };
      }
      promoted++;
      if (res.id) upsertedIds.push(res.id);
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
    if (lockRes.missingMigration) missingMigration = true;
    if (lockRes.error) {
      return {
        promoted,
        approved: 0,
        skippedIneligible,
        missingMigration,
        error: lockRes.error,
      };
    }
    approved = lockRes.approvedCount;
  }

  return { promoted, approved, skippedIneligible, missingMigration };
}

export async function POST(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json(
      { ok: false, error: "Admin access required" },
      { status: 403 }
    );
  }

  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "SUPABASE_SERVICE_ROLE_KEY is not configured on the server; admin finalist writes require service-role access.",
      },
      { status: 500 }
    );
  }

  const body = await request.json().catch(() => null);
  const topN = Math.min(
    10,
    Math.max(1, Number(body?.top_n ?? body?.topN ?? 5))
  );
  const autoAllCategories = Boolean(
    body?.auto_promote_all_categories ?? body?.autoPromoteAllCategories
  );
  const autoAllMembers = Boolean(
    body?.auto_promote_all_members ?? body?.autoPromoteAllMembers
  );
  const lockTop5 = Boolean(body?.lock_top5 ?? body?.lockTop5);
  const rawCategoryId = body?.category_id ?? body?.categoryId;
  const categoryId = rawCategoryId ? Number(rawCategoryId) : null;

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
    console.error("[admin/promote] initial query failed:", queryError);
    return NextResponse.json(
      { ok: false, error: queryError.message },
      { status: 500 }
    );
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
    if (off.nominee_type === "CUSTOM" && off.display_name) {
      const lower = off.display_name.trim().toLowerCase();
      if (lower) {
        existingByCatKey.set(`${off.category_id}:lower:${lower}`, off);
      }
    }
  }

  let totalPromoted = 0;
  let totalApproved = 0;
  let totalSkippedIneligible = 0;
  let categoriesUpdated = 0;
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
      if (res.error) {
        invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
        return NextResponse.json(
          {
            ok: false,
            error: `Category #${cat.sort_order} (${cat.name}): ${res.error}`,
          },
          { status: 500 }
        );
      }
      totalPromoted += res.promoted;
      totalApproved += res.approved;
      totalSkippedIneligible += res.skippedIneligible;
      if (res.promoted > 0 || res.approved > 0) {
        categoriesUpdated++;
      }
      if (res.approved >= MAX_APPROVED_NOMINEES_PER_CATEGORY) {
        categoriesWithFive++;
      }
      if (res.missingMigration) missingMigration = true;
    }

    invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
    const migrationWarning = missingMigration
      ? "Run supabase/migrations/2026_voting_lifecycle_and_tickets.sql in Supabase SQL Editor to enable full eligibility & deployment tracking."
      : null;

    return NextResponse.json({
      ok: true,
      promotedCount: totalPromoted,
      approvedCount: totalApproved,
      categoriesUpdated,
      categoriesProcessed: targets.length,
      categoriesWithFive,
      skippedIneligible: totalSkippedIneligible,
      promoted_count: totalPromoted,
      approved_count: totalApproved,
      categories_updated: categoriesUpdated,
      categories_processed: targets.length,
      categories_with_five: categoriesWithFive,
      skipped_ineligible: totalSkippedIneligible,
      locked_top5: lockTop5,
      migration_warning: migrationWarning,
    });
  }

  if (!categoryId || !Number.isInteger(categoryId)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Provide category_id, auto_promote_all_members: true, or auto_promote_all_categories: true",
      },
      { status: 400 }
    );
  }

  const cat = catList.find((c) => c.id === categoryId);
  if (!cat) {
    return NextResponse.json(
      { ok: false, error: "Category not found" },
      { status: 404 }
    );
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

  if (res.error) {
    return NextResponse.json(
      {
        ok: false,
        error: `Category #${cat.sort_order} (${cat.name}): ${res.error}`,
      },
      { status: 500 }
    );
  }

  const catUpdated = res.promoted > 0 || res.approved > 0 ? 1 : 0;
  const migrationWarning =
    res.missingMigration || missingMigration
      ? "Run supabase/migrations/2026_voting_lifecycle_and_tickets.sql in Supabase SQL Editor to enable full eligibility & deployment tracking."
      : null;

  return NextResponse.json({
    ok: true,
    promotedCount: res.promoted,
    approvedCount: res.approved,
    categoriesUpdated: catUpdated,
    categoriesProcessed: 1,
    categoriesWithFive:
      res.approved >= MAX_APPROVED_NOMINEES_PER_CATEGORY ? 1 : 0,
    skippedIneligible: res.skippedIneligible,
    promoted_count: res.promoted,
    approved_count: res.approved,
    categories_updated: catUpdated,
    categories_processed: 1,
    categories_with_five:
      res.approved >= MAX_APPROVED_NOMINEES_PER_CATEGORY ? 1 : 0,
    skipped_ineligible: res.skippedIneligible,
    locked_top5: lockTop5,
    category_id: cat.id,
    migration_warning: migrationWarning,
  });
}
