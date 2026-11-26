import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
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

  const { data: updatedRows, error: updateErr } = await admin
    .from("nominations")
    .update({
      custom_value: officialTitle,
      custom_normalized: newNormalized,
    })
    .eq("category_id", categoryId)
    .in("custom_normalized", rawValues)
    .select("id");

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  const { count: totalCount } = await admin
    .from("nominations")
    .select("*", { count: "exact", head: true })
    .eq("category_id", categoryId)
    .eq("custom_normalized", newNormalized);

  let promotedNominee = null;
  let migrationWarning: string | null = null;

  if (promoteToOfficial) {
    const { data: existing } = await admin
      .from("official_nominees")
      .select("*")
      .eq("category_id", categoryId)
      .eq("nominee_type", "CUSTOM")
      .ilike("display_name", officialTitle)
      .maybeSingle();

    if (existing) {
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
        nomination_count: totalCount ?? (updatedRows?.length ?? 1),
        sort_order: 1,
      };

      const { data: inserted, error: insErr } = await admin
        .from("official_nominees")
        .insert({ ...baseInsert, is_approved: false })
        .select("*")
        .single();

      if (insErr) {
        if (insErr.code === "42703" || insErr.message.includes("is_approved")) {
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
        } else {
          return NextResponse.json({ error: insErr.message }, { status: 500 });
        }
      } else {
        promotedNominee = inserted;
      }
    }
  }

  return NextResponse.json({
    merged_rows: updatedRows?.length ?? 0,
    total_count: totalCount ?? 0,
    promoted_nominee: promotedNominee,
    migration_warning: migrationWarning,
  });
}
