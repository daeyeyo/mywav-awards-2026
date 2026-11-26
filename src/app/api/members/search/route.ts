import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createAdminSupabaseClient, hasSupabaseAdminEnv } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAuthenticated) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  const joinedYearParam = searchParams.get("joined_year");
  const limit = Math.min(30, Math.max(1, Number(searchParams.get("limit") ?? 20)));

  const supabase = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  let query = supabase
    .from("server_members")
    .select("discord_id, username, display_name, avatar_url, joined_year, is_bot")
    .eq("is_bot", false)
    .order("display_name", { ascending: true })
    .limit(limit);

  if (q.length > 0) {
    const escaped = q.replace(/[%_]/g, "");
    query = query.or(
      `display_name.ilike.%${escaped}%,username.ilike.%${escaped}%`
    );
  }

  if (joinedYearParam && /^\d{4}$/.test(joinedYearParam)) {
    query = query.eq("joined_year", Number(joinedYearParam));
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ members: data ?? [] });
}
