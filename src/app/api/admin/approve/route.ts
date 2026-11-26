import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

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

    const { data, error } = await admin
      .from("official_nominees")
      .update({ is_approved: isApproved })
      .eq("id", nomineeId)
      .select("*")
      .single();

    if (error) {
      if (error.code === "42703" || error.message.includes("is_approved")) {
        return NextResponse.json(
          {
            error:
              "Database migration required: run supabase/migrations/2026_add_nominee_approval.sql in Supabase SQL Editor.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ nominee: data });
  }

  if (action === "approve_category") {
    const categoryId = Number(body?.category_id);
    const isApproved = body?.is_approved !== false;
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      return NextResponse.json({ error: "Invalid category_id" }, { status: 400 });
    }

    const { data, error } = await admin
      .from("official_nominees")
      .update({ is_approved: isApproved })
      .eq("category_id", categoryId)
      .select("id");

    if (error) {
      if (error.code === "42703" || error.message.includes("is_approved")) {
        return NextResponse.json(
          {
            error:
              "Database migration required: run supabase/migrations/2026_add_nominee_approval.sql in Supabase SQL Editor.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      updated_count: data?.length ?? 0,
      category_id: categoryId,
      is_approved: isApproved,
    });
  }

  if (action === "approve_all_and_open_voting") {
    const approvePending = body?.approve_pending !== false;
    let migrationWarning: string | null = null;

    if (approvePending) {
      const { error: approveErr } = await admin
        .from("official_nominees")
        .update({ is_approved: true })
        .eq("is_approved", false);

      if (approveErr) {
        if (
          approveErr.code === "42703" ||
          approveErr.message.includes("is_approved")
        ) {
          migrationWarning =
            "Note: Run supabase/migrations/2026_add_nominee_approval.sql to enable per-nominee approval tracking.";
        } else {
          return NextResponse.json(
            { error: approveErr.message },
            { status: 500 }
          );
        }
      }
    }

    // Verify at least 1 approved nominee exists before opening Phase 2 Voting
    const { data: allNominees, error: nomCountErr } = await admin
      .from("official_nominees")
      .select("id, is_approved");

    if (nomCountErr) {
      return NextResponse.json({ error: nomCountErr.message }, { status: 500 });
    }

    const approvedList = (allNominees ?? []).filter(
      (n: { id: string; is_approved?: boolean }) => n.is_approved !== false
    );

    if (approvedList.length === 0) {
      return NextResponse.json(
        {
          error:
            "Approve at least 1 finalist before opening Phase 2 Voting.",
        },
        { status: 400 }
      );
    }

    const settingsUpdate: Record<string, unknown> = {
      id: 1,
      current_phase: "PHASE_3_VOTING",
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
      return NextResponse.json({ error: settingsErr.message }, { status: 500 });
    }

    return NextResponse.json({
      settings,
      approved_count: approvedList.length,
      migration_warning: migrationWarning,
    });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
