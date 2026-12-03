import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getOfficialNomineeCandidateKey } from "@/lib/admin-eligibility";
import { CACHE_KEYS, invalidateCacheKey } from "@/lib/server-cache";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { normalizeCustomValue } from "@/lib/constants";
import type { EligibilityStatus, OfficialNominee } from "@/types/database";

export const dynamic = "force-dynamic";

const MIGRATION_MSG =
  "Database migration required: run supabase/migrations/2026_voting_lifecycle_and_tickets.sql in Supabase SQL Editor.";

function isMissingSchemaError(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "42703" ||
    Boolean(error.message?.includes("nomination_reviews")) ||
    Boolean(error.message?.includes("eligibility_status")) ||
    Boolean(error.message?.includes("eligibility_note"))
  );
}

function getCandidateKeyFromNominee(nominee: OfficialNominee): string | null {
  if (nominee.target_discord_id) return nominee.target_discord_id;
  if (nominee.duo_pair_key) return nominee.duo_pair_key;
  if (nominee.nominee_type === "CUSTOM" && nominee.display_name) {
    return normalizeCustomValue(nominee.display_name);
  }
  return null;
}

export async function POST(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const target = String(body?.target ?? "").trim();
  const statusRaw = String(body?.eligibility_status ?? "").toUpperCase();

  if (statusRaw !== "ELIGIBLE" && statusRaw !== "INELIGIBLE") {
    return NextResponse.json(
      { error: "eligibility_status must be ELIGIBLE or INELIGIBLE." },
      { status: 400 }
    );
  }
  const eligibilityStatus = statusRaw as EligibilityStatus;
  const eligibilityNote =
    typeof body?.eligibility_note === "string" && body.eligibility_note.trim()
      ? body.eligibility_note.trim().slice(0, 280)
      : null;

  const admin = createAdminSupabaseClient();

  if (target === "candidate") {
    const categoryId = Number(body?.category_id);
    const candidateKey = String(body?.candidate_key ?? "").trim();

    if (!Number.isInteger(categoryId) || categoryId <= 0 || !candidateKey) {
      return NextResponse.json(
        { error: "category_id and candidate_key are required." },
        { status: 400 }
      );
    }

    const { data: review, error: revErr } = await admin
      .from("nomination_reviews")
      .upsert(
        {
          category_id: categoryId,
          candidate_key: candidateKey,
          eligibility_status: eligibilityStatus,
          eligibility_note: eligibilityNote,
          reviewed_by: session.discordId,
        },
        { onConflict: "category_id,candidate_key" }
      )
      .select("*")
      .single();

    if (revErr) {
      if (isMissingSchemaError(revErr)) {
        return NextResponse.json({ error: MIGRATION_MSG }, { status: 400 });
      }
      return NextResponse.json({ error: revErr.message }, { status: 500 });
    }

    // Sync all matching rows in official_nominees
    const { data: catNominees } = await admin
      .from("official_nominees")
      .select("*")
      .eq("category_id", categoryId);

    const matchingNominees = ((catNominees as OfficialNominee[] | null) ?? []).filter(
      (n) =>
        getOfficialNomineeCandidateKey(n) === candidateKey ||
        (n.nominee_type === "CUSTOM" &&
          n.display_name &&
          normalizeCustomValue(n.display_name) === candidateKey)
    );

    let updatedNominee: OfficialNominee | null = null;
    if (matchingNominees.length > 0) {
      const updatePayload: Record<string, unknown> = {
        eligibility_status: eligibilityStatus,
        eligibility_note: eligibilityNote,
      };
      if (eligibilityStatus === "INELIGIBLE") {
        updatePayload.is_approved = false;
      }
      const { data: patchedRows, error: patchErr } = await admin
        .from("official_nominees")
        .update(updatePayload)
        .in(
          "id",
          matchingNominees.map((m) => m.id)
        )
        .select("*");

      if (patchErr && isMissingSchemaError(patchErr)) {
        return NextResponse.json({ error: MIGRATION_MSG }, { status: 400 });
      }
      if (patchErr) {
        return NextResponse.json({ error: patchErr.message }, { status: 500 });
      }
      updatedNominee =
        ((patchedRows as OfficialNominee[] | null) ?? [])[0] ?? null;
      invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
    }

    return NextResponse.json({ review, nominee: updatedNominee });
  }

  if (target === "nominee") {
    const nomineeId = String(body?.nominee_id ?? "").trim();
    if (!nomineeId) {
      return NextResponse.json({ error: "nominee_id is required." }, { status: 400 });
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

    const updatePayload: Record<string, unknown> = {
      eligibility_status: eligibilityStatus,
      eligibility_note: eligibilityNote,
    };
    if (eligibilityStatus === "INELIGIBLE") {
      updatePayload.is_approved = false;
    }

    const { data: updatedNominee, error: updateErr } = await admin
      .from("official_nominees")
      .update(updatePayload)
      .eq("id", nomineeId)
      .select("*")
      .single();

    if (updateErr) {
      if (isMissingSchemaError(updateErr)) {
        return NextResponse.json({ error: MIGRATION_MSG }, { status: 400 });
      }
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    const candidateKey = getCandidateKeyFromNominee(existing as OfficialNominee);
    if (candidateKey) {
      await admin.from("nomination_reviews").upsert(
        {
          category_id: existing.category_id,
          candidate_key: candidateKey,
          eligibility_status: eligibilityStatus,
          eligibility_note: eligibilityNote,
          reviewed_by: session.discordId,
        },
        { onConflict: "category_id,candidate_key" }
      );
    }

    invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
    return NextResponse.json({ nominee: updatedNominee });
  }

  return NextResponse.json(
    { error: "target must be 'candidate' or 'nominee'." },
    { status: 400 }
  );
}
