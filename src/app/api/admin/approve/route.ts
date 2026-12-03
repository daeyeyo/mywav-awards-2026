import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  buildIneligibleKeySet,
  isNomineeIneligible,
} from "@/lib/admin-eligibility";
import {
  MAX_APPROVED_NOMINEES_PER_CATEGORY,
  normalizeCategoriesDisplay,
} from "@/lib/constants";
import { CACHE_KEYS, invalidateCacheKey } from "@/lib/server-cache";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { chunkArray, fetchAllRows } from "@/lib/supabase/paginate";
import type {
  Category,
  NominationReview,
  OfficialNominee,
} from "@/types/database";

export const dynamic = "force-dynamic";

const MIGRATION_WARNING =
  "Run supabase/migrations/2026_voting_lifecycle_and_tickets.sql in Supabase SQL Editor.";

export async function POST(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const action = String(body?.action ?? "");
  const admin = createAdminSupabaseClient();

  if (action === "toggle_nominee") {
    const nomineeId = String(body?.nominee_id ?? "").trim();
    const isApproved = Boolean(body?.is_approved);
    if (!nomineeId) {
      return NextResponse.json({ error: "nominee_id required" }, { status: 400 });
    }

    const { data: existing, error: fetchErr } = await admin
      .from("official_nominees")
      .select("*")
      .eq("id", nomineeId)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json({ error: "Nominee not found." }, { status: 404 });
    }

    const nominee = existing as OfficialNominee;

    const reviewsRes = await fetchAllRows<NominationReview>((from, to) =>
      admin
        .from("nomination_reviews")
        .select("*")
        .eq("category_id", nominee.category_id)
        .order("id", { ascending: true })
        .range(from, to)
    );
    const ineligibleKeys = buildIneligibleKeySet(
      reviewsRes.error ? [] : reviewsRes.data,
      [nominee]
    );

    if (isApproved) {
      if (isNomineeIneligible(nominee, ineligibleKeys)) {
        return NextResponse.json(
          {
            error:
              "Ineligible nominees cannot be approved for voting. Mark them Eligible first.",
          },
          { status: 400 }
        );
      }

      const { count: otherApprovedCount, error: countErr } = await admin
        .from("official_nominees")
        .select("*", { count: "exact", head: true })
        .eq("category_id", nominee.category_id)
        .eq("is_approved", true)
        .neq("id", nomineeId);

      if (countErr) {
        return NextResponse.json({ error: countErr.message }, { status: 500 });
      }
      if ((otherApprovedCount ?? 0) >= MAX_APPROVED_NOMINEES_PER_CATEGORY) {
        return NextResponse.json(
          {
            error: `Maximum ${MAX_APPROVED_NOMINEES_PER_CATEGORY} approved finalists per category. Unapprove another finalist first.`,
          },
          { status: 400 }
        );
      }
    }

    const { data, error } = await admin
      .from("official_nominees")
      .update({ is_approved: isApproved })
      .eq("id", nomineeId)
      .select("*")
      .single();

    if (error) {
      if (error.code === "42703" || error.message.includes("is_approved")) {
        return NextResponse.json({ error: MIGRATION_WARNING }, { status: 400 });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
    return NextResponse.json({ nominee: data });
  }

  if (action === "approve_category") {
    const categoryId = Number(body?.category_id);
    const isApproved = body?.is_approved !== false;
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      return NextResponse.json({ error: "Invalid category_id" }, { status: 400 });
    }

    if (!isApproved) {
      const { data, error } = await admin
        .from("official_nominees")
        .update({ is_approved: false })
        .eq("category_id", categoryId)
        .select("id");

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
      return NextResponse.json({
        updated_count: data?.length ?? 0,
        category_id: categoryId,
        is_approved: false,
      });
    }

    const [{ data: catNominees, error: fetchErr }, reviewsRes] =
      await Promise.all([
        admin
          .from("official_nominees")
          .select("*")
          .eq("category_id", categoryId)
          .order("sort_order", { ascending: true })
          .order("nomination_count", { ascending: false })
          .order("id", { ascending: true }),
        fetchAllRows<NominationReview>((from, to) =>
          admin
            .from("nomination_reviews")
            .select("*")
            .eq("category_id", categoryId)
            .order("id", { ascending: true })
            .range(from, to)
        ),
      ]);

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    const list = (catNominees as OfficialNominee[] | null) ?? [];
    const ineligibleKeys = buildIneligibleKeySet(
      reviewsRes.error ? [] : reviewsRes.data,
      list
    );
    const eligible = list.filter((n) => !isNomineeIneligible(n, ineligibleKeys));
    const topIds = eligible
      .slice(0, MAX_APPROVED_NOMINEES_PER_CATEGORY)
      .map((n) => n.id);

    if (topIds.length === 0) {
      return NextResponse.json(
        {
          error:
            "No eligible nominees found in this category to approve into the Top 5.",
        },
        { status: 400 }
      );
    }

    const restIds = list.filter((n) => !topIds.includes(n.id)).map((n) => n.id);

    if (restIds.length > 0) {
      const { error: unapproveErr } = await admin
        .from("official_nominees")
        .update({ is_approved: false })
        .in("id", restIds);
      if (unapproveErr) {
        return NextResponse.json(
          { error: unapproveErr.message },
          { status: 500 }
        );
      }
    }

    const { error: approveErr } = await admin
      .from("official_nominees")
      .update({ is_approved: true })
      .in("id", topIds);

    if (approveErr) {
      return NextResponse.json({ error: approveErr.message }, { status: 500 });
    }

    invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
    return NextResponse.json({
      updated_count: topIds.length,
      category_id: categoryId,
      is_approved: true,
    });
  }

  if (action === "approve_top_5_all") {
    const [{ data: allNominees, error: fetchErr }, reviewsRes] =
      await Promise.all([
        fetchAllRows<OfficialNominee>((from, to) =>
          admin
            .from("official_nominees")
            .select("*")
            .order("category_id", { ascending: true })
            .order("sort_order", { ascending: true })
            .order("nomination_count", { ascending: false })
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

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    const ineligibleKeys = buildIneligibleKeySet(
      reviewsRes.error ? [] : reviewsRes.data,
      allNominees
    );

    const byCat = new Map<number, OfficialNominee[]>();
    for (const n of allNominees) {
      const arr = byCat.get(n.category_id) ?? [];
      arr.push(n);
      byCat.set(n.category_id, arr);
    }

    const approveIds: string[] = [];
    const unapproveIds: string[] = [];
    let categoriesReady = 0;

    for (const [, list] of byCat) {
      const top5Ids = new Set(
        list
          .filter((n) => !isNomineeIneligible(n, ineligibleKeys))
          .slice(0, MAX_APPROVED_NOMINEES_PER_CATEGORY)
          .map((n) => n.id)
      );
      if (top5Ids.size > 0) categoriesReady++;
      for (const n of list) {
        if (top5Ids.has(n.id)) {
          approveIds.push(n.id);
        } else {
          unapproveIds.push(n.id);
        }
      }
    }

    for (const chunk of chunkArray(unapproveIds)) {
      const { error: unErr } = await admin
        .from("official_nominees")
        .update({ is_approved: false })
        .in("id", chunk);
      if (unErr) {
        return NextResponse.json({ error: unErr.message }, { status: 500 });
      }
    }

    for (const chunk of chunkArray(approveIds)) {
      const { error: appErr } = await admin
        .from("official_nominees")
        .update({ is_approved: true })
        .in("id", chunk);
      if (appErr) {
        return NextResponse.json({ error: appErr.message }, { status: 500 });
      }
    }

    invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
    return NextResponse.json({
      approved_count: approveIds.length,
      categories_ready: categoriesReady,
    });
  }

  if (action === "deploy_voting" || action === "approve_all_and_open_voting") {
    const allowPartial = Boolean(body?.allow_partial);

    const [
      { data: categories, error: catErr },
      { data: allNominees, error: nomErr },
      reviewsRes,
    ] = await Promise.all([
      admin.from("categories").select("*").order("sort_order", { ascending: true }),
      fetchAllRows<OfficialNominee>((from, to) =>
        admin
          .from("official_nominees")
          .select("*")
          .order("category_id", { ascending: true })
          .order("sort_order", { ascending: true })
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

    if (catErr) {
      return NextResponse.json({ error: catErr.message }, { status: 500 });
    }
    if (nomErr) {
      return NextResponse.json({ error: nomErr.message }, { status: 500 });
    }

    const catList = normalizeCategoriesDisplay(
      (categories as Category[] | null) ?? []
    );
    const nomList = (allNominees as OfficialNominee[] | null) ?? [];
    const ineligibleKeys = buildIneligibleKeySet(
      reviewsRes.error ? [] : reviewsRes.data,
      nomList
    );

    const invalidApproved = nomList.filter(
      (n) => n.is_approved === true && isNomineeIneligible(n, ineligibleKeys)
    );
    if (invalidApproved.length > 0) {
      return NextResponse.json(
        {
          error:
            "One or more approved nominees are marked Ineligible. Unapprove them or mark them Eligible before deploying voting.",
        },
        { status: 400 }
      );
    }

    const approvedByCat = new Map<number, OfficialNominee[]>();
    for (const n of nomList) {
      if (n.is_approved === true && !isNomineeIneligible(n, ineligibleKeys)) {
        const arr = approvedByCat.get(n.category_id) ?? [];
        arr.push(n);
        approvedByCat.set(n.category_id, arr);
      }
    }

    for (const [catId, list] of approvedByCat) {
      if (list.length > MAX_APPROVED_NOMINEES_PER_CATEGORY) {
        const cat = catList.find((c) => c.id === catId);
        return NextResponse.json(
          {
            error: `Category "${cat?.name ?? catId}" has ${list.length} approved nominees (maximum is ${MAX_APPROVED_NOMINEES_PER_CATEGORY}).`,
          },
          { status: 400 }
        );
      }
    }

    const totalApproved = Array.from(approvedByCat.values()).reduce(
      (sum, arr) => sum + arr.length,
      0
    );
    if (totalApproved === 0) {
      return NextResponse.json(
        {
          error:
            "Approve up to Top 5 eligible finalists per category before deploying Voting.",
        },
        { status: 400 }
      );
    }

    let categoriesWithFive = 0;
    let categoriesPartial = 0;
    let categoriesEmpty = 0;
    const incompleteCategoryNames: string[] = [];

    for (const cat of catList) {
      const count = (approvedByCat.get(cat.id) ?? []).length;
      if (count === MAX_APPROVED_NOMINEES_PER_CATEGORY) {
        categoriesWithFive++;
      } else if (count > 0) {
        categoriesPartial++;
        incompleteCategoryNames.push(`${cat.name} (${count}/5)`);
      } else {
        categoriesEmpty++;
        incompleteCategoryNames.push(`${cat.name} (0/5)`);
      }
    }

    if (categoriesWithFive < catList.length && !allowPartial) {
      return NextResponse.json(
        {
          error: `${catList.length - categoriesWithFive} categories do not yet have all 5 approved finalists (${categoriesWithFive}/${catList.length} complete). Confirm partial deployment or approve the remaining Top 5 finalists first.`,
          requires_confirmation: true,
          readiness: {
            total_categories: catList.length,
            categories_with_five: categoriesWithFive,
            categories_partial: categoriesPartial,
            categories_empty: categoriesEmpty,
            total_approved: totalApproved,
            incomplete_category_names: incompleteCategoryNames,
          },
        },
        { status: 400 }
      );
    }

    const settingsUpdate: Record<string, unknown> = {
      id: 1,
      current_phase: "PHASE_3_VOTING",
      voting_deployed: true,
      voting_deployed_at: new Date().toISOString(),
      voting_deployed_by: session.discordId,
    };
    if (body?.phase_end_at !== undefined) {
      settingsUpdate.phase_end_at = body.phase_end_at || null;
    }
    if (body?.show_live_percentages !== undefined) {
      settingsUpdate.show_live_percentages = Boolean(body.show_live_percentages);
    }

    const { data: settings, error: settingsErr } = await admin
      .from("site_settings")
      .upsert(settingsUpdate, { onConflict: "id" })
      .select("*")
      .single();

    if (settingsErr) {
      if (
        settingsErr.code === "42703" ||
        settingsErr.message.includes("voting_deployed")
      ) {
        return NextResponse.json({ error: MIGRATION_WARNING }, { status: 400 });
      }
      return NextResponse.json({ error: settingsErr.message }, { status: 500 });
    }

    invalidateCacheKey(CACHE_KEYS.SITE_SETTINGS);
    invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);

    return NextResponse.json({
      settings,
      approved_count: totalApproved,
      categories_with_five: categoriesWithFive,
      total_categories: catList.length,
    });
  }

  if (action === "undeploy_voting") {
    const { data: settings, error: settingsErr } = await admin
      .from("site_settings")
      .upsert(
        {
          id: 1,
          voting_deployed: false,
          current_phase: "PHASE_2_SHORTLISTING",
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();

    if (settingsErr) {
      if (
        settingsErr.code === "42703" ||
        settingsErr.message.includes("voting_deployed")
      ) {
        return NextResponse.json({ error: MIGRATION_WARNING }, { status: 400 });
      }
      return NextResponse.json({ error: settingsErr.message }, { status: 500 });
    }

    invalidateCacheKey(CACHE_KEYS.SITE_SETTINGS);
    return NextResponse.json({ settings });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
