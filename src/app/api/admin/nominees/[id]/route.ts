import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  checkCandidateKeysIneligible,
  getOfficialNomineeCandidateKey,
} from "@/lib/admin-eligibility";
import {
  MAX_APPROVED_NOMINEES_PER_CATEGORY,
  normalizeCustomValue,
} from "@/lib/constants";
import { CACHE_KEYS, invalidateCacheKey } from "@/lib/server-cache";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { EligibilityStatus, OfficialNominee } from "@/types/database";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const admin = createAdminSupabaseClient();
  const { data: existingRow, error: fetchErr } = await admin
    .from("official_nominees")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }
  if (!existingRow) {
    return NextResponse.json({ error: "Nominee not found" }, { status: 404 });
  }

  const existing = existingRow as OfficialNominee;
  const updates: Record<string, unknown> = {};

  if (typeof body.display_name === "string" && body.display_name.trim()) {
    updates.display_name = body.display_name.trim();
  }
  if (body.subtitle !== undefined) {
    updates.subtitle =
      typeof body.subtitle === "string" && body.subtitle.trim()
        ? body.subtitle.trim()
        : null;
  }
  if (body.avatar_url !== undefined) {
    updates.avatar_url =
      typeof body.avatar_url === "string" && body.avatar_url.trim()
        ? body.avatar_url.trim()
        : null;
  }
  if (body.secondary_avatar_url !== undefined) {
    updates.secondary_avatar_url =
      typeof body.secondary_avatar_url === "string" &&
      body.secondary_avatar_url.trim()
        ? body.secondary_avatar_url.trim()
        : null;
  }
  if (body.campaign_quote !== undefined) {
    updates.campaign_quote =
      typeof body.campaign_quote === "string" && body.campaign_quote.trim()
        ? body.campaign_quote.trim().slice(0, 140)
        : null;
  }
  if (body.sort_order !== undefined && Number.isFinite(Number(body.sort_order))) {
    updates.sort_order = Number(body.sort_order);
  }

  let nextEligibility: EligibilityStatus =
    existing.eligibility_status ?? "ELIGIBLE";
  if (body.eligibility_status !== undefined) {
    const raw = String(body.eligibility_status).toUpperCase();
    if (raw !== "ELIGIBLE" && raw !== "INELIGIBLE") {
      return NextResponse.json(
        { error: "eligibility_status must be ELIGIBLE or INELIGIBLE" },
        { status: 400 }
      );
    }
    nextEligibility = raw;
    updates.eligibility_status = raw;
  }

  if (body.eligibility_note !== undefined) {
    updates.eligibility_note =
      typeof body.eligibility_note === "string" && body.eligibility_note.trim()
        ? body.eligibility_note.trim().slice(0, 280)
        : null;
  }

  if (nextEligibility === "INELIGIBLE") {
    updates.is_approved = false;
  } else if (typeof body.is_approved === "boolean") {
    if (body.is_approved) {
      if (body.eligibility_status === undefined) {
        const candidateKey = getOfficialNomineeCandidateKey(existing);
        const eligibilityCheck = await checkCandidateKeysIneligible(
          admin,
          existing.category_id,
          candidateKey ? [candidateKey] : []
        );
        if (eligibilityCheck.ineligible) {
          return NextResponse.json(
            {
              error:
                "This nominee is marked Ineligible in moderation review. Mark them Eligible first before approving into the Top 5.",
            },
            { status: 400 }
          );
        }
      }

      const { count } = await admin
        .from("official_nominees")
        .select("*", { count: "exact", head: true })
        .eq("category_id", existing.category_id)
        .eq("is_approved", true)
        .neq("id", id);

      if ((count ?? 0) >= MAX_APPROVED_NOMINEES_PER_CATEGORY) {
        return NextResponse.json(
          {
            error: `Maximum ${MAX_APPROVED_NOMINEES_PER_CATEGORY} approved finalists per category.`,
          },
          { status: 400 }
        );
      }
    }
    updates.is_approved = body.is_approved;
  }

  const { data, error } = await admin
    .from("official_nominees")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (body.eligibility_status !== undefined || body.eligibility_note !== undefined) {
    const candidateKey =
      existing.target_discord_id ??
      existing.duo_pair_key ??
      (existing.nominee_type === "CUSTOM"
        ? normalizeCustomValue(existing.display_name)
        : null);

    if (candidateKey) {
      await admin.from("nomination_reviews").upsert(
        {
          category_id: existing.category_id,
          candidate_key: candidateKey,
          eligibility_status: nextEligibility,
          eligibility_note:
            (updates.eligibility_note as string | null | undefined) ??
            existing.eligibility_note ??
            null,
          reviewed_by: session.discordId,
        },
        { onConflict: "category_id,candidate_key" }
      );
    }
  }

  invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
  return NextResponse.json({ nominee: data });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { id } = await context.params;
  const admin = createAdminSupabaseClient();
  const { error } = await admin.from("official_nominees").delete().eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
  return NextResponse.json({ ok: true });
}
