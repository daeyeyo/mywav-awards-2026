import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { checkCandidateKeysIneligible } from "@/lib/admin-eligibility";
import { CACHE_KEYS, invalidateCacheKey } from "@/lib/server-cache";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { normalizeCustomValue, normalizeDuoPair } from "@/lib/constants";
import { upgradeDiscordAvatarUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const categoryId = Number(body?.category_id);
  const nomineeType = body?.nominee_type as "MEMBER" | "DUO" | "CUSTOM";
  const displayName = String(body?.display_name ?? "").trim();

  if (!Number.isInteger(categoryId) || categoryId <= 0 || !displayName) {
    return NextResponse.json(
      { error: "category_id and display_name are required." },
      { status: 400 }
    );
  }

  const admin = createAdminSupabaseClient();
  const payload: Record<string, unknown> = {
    category_id: categoryId,
    nominee_type: nomineeType || "CUSTOM",
    display_name: displayName,
    subtitle:
      typeof body?.subtitle === "string" && body.subtitle.trim()
        ? body.subtitle.trim()
        : null,
    avatar_url:
      typeof body?.avatar_url === "string" && body.avatar_url.trim()
        ? upgradeDiscordAvatarUrl(body.avatar_url.trim(), 512)
        : null,
    secondary_avatar_url:
      typeof body?.secondary_avatar_url === "string" &&
      body.secondary_avatar_url.trim()
        ? upgradeDiscordAvatarUrl(body.secondary_avatar_url.trim(), 512)
        : null,
    campaign_quote:
      typeof body?.campaign_quote === "string" && body.campaign_quote.trim()
        ? body.campaign_quote.trim().slice(0, 140)
        : null,
    nomination_count: Number(body?.nomination_count ?? 0) || 0,
    sort_order: Number(body?.sort_order ?? 10) || 10,
  };

  if (nomineeType === "MEMBER" && body?.target_discord_id) {
    payload.target_discord_id = String(body.target_discord_id).trim();
  }
  if (
    nomineeType === "DUO" &&
    body?.duo_member_1_id &&
    body?.duo_member_2_id
  ) {
    const pair = normalizeDuoPair(
      String(body.duo_member_1_id),
      String(body.duo_member_2_id)
    );
    payload.duo_member_1_id = pair.duo_member_1_id;
    payload.duo_member_2_id = pair.duo_member_2_id;
    payload.duo_pair_key = pair.duo_pair_key;
  }

  const candidateKeys: string[] = [];
  if (nomineeType === "MEMBER") {
    if (typeof payload.target_discord_id === "string" && payload.target_discord_id) {
      candidateKeys.push(payload.target_discord_id);
    }
    const normDisplay = normalizeCustomValue(displayName);
    if (normDisplay) candidateKeys.push(normDisplay);
  } else if (nomineeType === "DUO") {
    if (typeof payload.duo_pair_key === "string" && payload.duo_pair_key) {
      candidateKeys.push(payload.duo_pair_key);
    }
  } else {
    const normDisplay = normalizeCustomValue(displayName);
    if (normDisplay) candidateKeys.push(normDisplay);
  }

  const eligibilityCheck = await checkCandidateKeysIneligible(
    admin,
    categoryId,
    candidateKeys
  );
  if (eligibilityCheck.ineligible) {
    return NextResponse.json(
      {
        error:
          "This nominee is marked Ineligible in moderation review. Explicitly mark them Eligible again before adding them to finalists.",
      },
      { status: 400 }
    );
  }

  // Always start manually added nominees as Eligible + Pending Approval
  const { data, error } = await admin
    .from("official_nominees")
    .insert({
      ...payload,
      is_approved: false,
      eligibility_status: "ELIGIBLE",
    })
    .select("*")
    .single();

  if (error) {
    if (
      error.code === "42703" ||
      error.message.includes("eligibility_status") ||
      error.message.includes("is_approved")
    ) {
      const retry = await admin
        .from("official_nominees")
        .insert({ ...payload, is_approved: false })
        .select("*")
        .single();
      if (retry.error) {
        return NextResponse.json(
          { error: retry.error.message },
          { status: 500 }
        );
      }
      invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
      return NextResponse.json({
        nominee: retry.data,
        migration_warning:
          "Run supabase/migrations/2026_voting_lifecycle_and_tickets.sql in Supabase SQL Editor.",
      });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  invalidateCacheKey(CACHE_KEYS.APPROVED_TOP5_NOMINEES);
  return NextResponse.json({ nominee: data });
}
