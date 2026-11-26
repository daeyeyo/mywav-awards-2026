import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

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
  if (typeof body.is_approved === "boolean") {
    updates.is_approved = body.is_approved;
  }

  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from("official_nominees")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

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

  return NextResponse.json({ ok: true });
}
