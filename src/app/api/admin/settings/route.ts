import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { CACHE_KEYS, invalidateCacheKey } from "@/lib/server-cache";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { PHASE_SEQUENCE } from "@/lib/time";
import type { EventPhase, SiteSettings } from "@/types/database";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const admin = createAdminSupabaseClient();
  const { data: existingRow } = await admin
    .from("site_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  const existing = existingRow as SiteSettings | null;
  const updates: Record<string, unknown> = {};

  if (body.current_phase !== undefined) {
    const requestedPhase = body.current_phase as EventPhase;
    if (!PHASE_SEQUENCE.includes(requestedPhase)) {
      return NextResponse.json({ error: "Invalid event phase" }, { status: 400 });
    }

    if (
      (requestedPhase === "PHASE_3_VOTING" ||
        requestedPhase === "PHASE_4_BLIND") &&
      existing?.voting_deployed !== true
    ) {
      return NextResponse.json(
        {
          error:
            "Voting cannot be opened from schedule settings alone. Approve the Top 5 nominees per category and use 'Deploy Voting'.",
        },
        { status: 400 }
      );
    }

    updates.current_phase = requestedPhase;
    if (
      requestedPhase === "PHASE_1_NOMINATION" ||
      requestedPhase === "PHASE_2_SHORTLISTING"
    ) {
      updates.voting_deployed = false;
    }
  }

  if (body.phase_end_at !== undefined) {
    updates.phase_end_at = body.phase_end_at || null;
  }

  if (body.auto_transition !== undefined) {
    updates.auto_transition = Boolean(body.auto_transition);
  }

  if (body.show_live_percentages !== undefined) {
    updates.show_live_percentages = Boolean(body.show_live_percentages);
  }

  if (body.announcement_banner !== undefined) {
    updates.announcement_banner =
      typeof body.announcement_banner === "string"
        ? body.announcement_banner.trim() || null
        : null;
  }

  if (body.ceremony_title !== undefined && typeof body.ceremony_title === "string") {
    updates.ceremony_title = body.ceremony_title.trim() || "MYWAV Awards 2026";
  }

  const { data, error } = await admin
    .from("site_settings")
    .upsert({ id: 1, ...updates }, { onConflict: "id" })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  invalidateCacheKey(CACHE_KEYS.SITE_SETTINGS);
  return NextResponse.json({ settings: data });
}
