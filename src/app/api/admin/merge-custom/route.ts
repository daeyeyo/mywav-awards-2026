import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { checkCandidateKeysIneligible } from "@/lib/admin-eligibility";
import { CACHE_KEYS, invalidateCacheKey } from "@/lib/server-cache";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { chunkArray, fetchAllRows } from "@/lib/supabase/paginate";
import { normalizeCustomValue } from "@/lib/constants";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const categoryId = Number(body?.category_id);
  const rawValues = Array.isArray(body?.raw_normalized_values)
    ? body.raw_normalized_values.map((v: unknown) => String(v).trim()).filter(Boolean)
    : [];
  const officialTitle = String(body?.official_title ?? "").trim();
  const iconUrl =
    typeof body?.icon_url === "string" && body.icon_url.trim().length > 0
      ? body.icon_url.trim()
      : null;
  const campaignQuote =
    typeof body?.campaign_quote === "string" && body.campaign_quote.trim().length > 0
      ? body.campaign_quote.trim().slice(0, 140)
      : null;
  const promoteToOfficial = body?.promote !== false;

  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    return NextResponse.json({ error: "Invalid category_id" }, { status: 400 });
  }
  if (rawValues.length === 0) {
    return NextResponse.json(
      { error: "Select at least one raw entry to merge." },
      { status: 400 }
    );
  }
  if (!officialTitle) {
    return NextResponse.json(
      { error: "Provide an official normalized title." },
      { status: 400 }
    );
  }

  const admin = createAdminSupabaseClient();
  const newNormalized = normalizeCustomValue(officialTitle);

  if (promoteToOfficial) {
    const eligibilityCheck = await checkCandidateKeysIneligible(
      admin,
      categoryId,
      Array.from(new Set([...rawValues, newNormalized]))
    );
    if (eligibilityCheck.ineligible) {
      return NextResponse.json(
        {
          error:
            "One or more selected entries are marked Ineligible. Mark them Eligible first before promoting into finalists.",
        },
        { status: 400 }
      );
    }
  }

  // Under multi-nominations, a single user might have submitted two variants
  // (e.g. "kotone" and "kotone bot") or already have the canonical value.
  // Deduplicate per nominator_discord_id before updating so uq_nominations_user_category_custom holds.
  const targetValues = Array.from(new Set([...rawValues, newNormalized]));
  const { data: matchingRows, error: fetchErr } = await fetchAllRows<{
    id: string;
    nominator_discord_id: string;
    custom_normalized: string | null;
  }>((from, to) =>
    admin
      .from("nominations")
      .select("id, nominator_discord_id, custom_normalized")
      .eq("category_id", categoryId)
      .in("custom_normalized", targetValues)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)
  );

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }

  const keepByUser = new Map<string, string>();
  const duplicateIdsToDelete: string[] = [];
  for (const row of matchingRows) {
    if (!keepByUser.has(row.nominator_discord_id)) {
      keepByUser.set(row.nominator_discord_id, row.id);
    } else {
      duplicateIdsToDelete.push(row.id);
    }
  }

  for (const chunk of chunkArray(duplicateIdsToDelete)) {
    const { error: delErr } = await admin
      .from("nominations")
      .delete()
      .in("id", chunk);
    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }
  }

  const idsToUpdate = Array.from(keepByUser.values());
  let updatedCount = 0;
  for (const chunk of chunkArray(idsToUpdate)) {
    const { data: updatedRows, error: updateErr } = await admin
      .from("nominations")
      .update({
        custom_value: officialTitle,
        custom_normalized: newNormalized,
      })
      .in("id", chunk)
      .select("id");

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }
    updatedCount += updatedRows?.length ?? 0;
  }

  const { count: totalCount } = await admin
    .from("nominations")
    .select("*", { count: "exact", head: true })
    .eq("category_id", categoryId)
    .eq("custom_normalized", newNormalized);

  let promotedNominee = null;
  let migrationWarning: string | null = null;

  if (promoteToOfficial) {
    const { data: catCustomNominees } = await admin
      .from("official_nominees")
      .select("*")
      .eq("category_id", categoryId)
      .eq("nominee_type", "CUSTOM");

    const existing = (catCustomNominees ?? []).find(
      (n) => normalizeCustomValue(String(n.display_name ?? "")) === newNormalized
    );

    if (existing) {
      if (existing.eligibility_status === "INELIGIBLE") {
        return NextResponse.json(
          {
            error:
              "This nominee is marked Ineligible. Mark them Eligible first before promoting into finalists.",
          },
          { status: 400 }
        );
      }
      const { data: patched, error: patchErr } = await admin
        .from("official_nominees")
        .update({
          display_name: officialTitle,
          avatar_url: iconUrl ?? existing.avatar_url,
          campaign_quote: campaignQuote ?? existing.campaign_quote,
          nomination_count: totalCount ?? existing.nomination_count,
        })
        .eq("id", existing.id)
        .select("*")
        .single();
      if (patchErr) {
        return NextResponse.json({ error: patchErr.message }, { status: 500 });
      }
      promotedNominee = patched;
    } else {
      const baseInsert = {
        category_id: categoryId,
        nominee_type: "CUSTOM",
        display_name: officialTitle,
        subtitle: "Community Nominee",
        avatar_url: iconUrl,
        campaign_quote: campaignQuote,
        nomination_count: totalCount ?? Math.max(1, updatedCount),
        sort_order: 1,
      };

      const { data: inserted, error: insErr } = await admin
        .from("official_nominees")
        .insert({
          ...baseInsert,
          is_approved: false,
          eligibility_status: "ELIGIBLE",
        })
        .select("*")
        .single();

      if (insErr) {
        if (
          insErr.code === "42703" ||
          insErr.message.includes("is_approved") ||
          insErr.message.includes("eligibility_status")
        ) {
          const retryApproval = await admin
            .from("official_nominees")
            .insert({ ...baseInsert, is_approved: false })
            .select("*")
            .single();
          if (!retryApproval.error) {
            promotedNominee = retryApproval.data;
            migrationWarning =
              "Run supabase/migrations/2026_voting_lifecycle_and_tickets.sql in Supabase SQL Editor to enable full eligibility tracking.";
          } else {
            const retry = await admin
              .from("official_nominees")
              .insert(baseInsert)
              .select("*")
              .single();
            if (retry.error) {
              return NextResponse.json(
                { error: retry.error.message },
                { status: 500 }
              );
            }
            promotedNominee = retry.data;
            migrationWarning =
              "Run supabase/migrations/2026_add_nominee_approval.sql in Supabase SQL Editor to enable explicit is_approved gating.";
          }
        } else {
          return NextResponse.json({ error: insErr.message }, { status: 500 });
        }
      } else {
        promotedNominee = inserted;
      }
    }
  }

  invalidateCacheKey(CACHE_KEYS.CUSTOM_SUGGESTIONS);
  if (promoteToOfficial) {
    invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
  }

  return NextResponse.json({
    merged_rows: updatedCount,
    total_count: totalCount ?? 0,
    promoted_nominee: promotedNominee,
    migration_warning: migrationWarning,
  });
}
