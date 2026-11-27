import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { getCachedMembersDirectory } from "@/lib/server-cache";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAuthenticated) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  const rl = checkRateLimit(
    `member-search:${session.discordId ?? "anon"}`,
    120,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many search requests. Slow down briefly." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawQuery = (searchParams.get("q") ?? "").trim().replace(/^@+/, "");
  const joinedYearParam = searchParams.get("joined_year");
  const joinedYear =
    joinedYearParam && /^\d{4}$/.test(joinedYearParam)
      ? Number(joinedYearParam)
      : null;
  const limit = Math.min(
    30,
    Math.max(1, Number(searchParams.get("limit") ?? 20))
  );

  const supabase = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const cachedDir = await getCachedMembersDirectory(supabase);
  if (cachedDir) {
    const qLower = rawQuery.toLowerCase();
    const matches = [];
    for (const m of cachedDir) {
      if (joinedYear !== null && m.joined_year !== joinedYear) continue;
      if (qLower.length > 0) {
        const hit =
          m.display_name.toLowerCase().includes(qLower) ||
          m.username.toLowerCase().includes(qLower) ||
          m.discord_id.toLowerCase().includes(qLower);
        if (!hit) continue;
      }
      matches.push(m);
      if (matches.length >= limit) break;
    }

    return NextResponse.json(
      { members: matches },
      {
        headers: {
          "Cache-Control": "private, max-age=15, stale-while-revalidate=30",
        },
      }
    );
  }

  let query = supabase
    .from("server_members")
    .select(
      "discord_id, username, display_name, avatar_url, joined_year, is_bot"
    )
    .eq("is_bot", false)
    .order("display_name", { ascending: true })
    .limit(limit);

  if (rawQuery.length > 0) {
    // Strip PostgREST .or() delimiter/wildcard characters to prevent malformed filters
    const escaped = rawQuery.replace(/[%_,()]/g, "").trim();
    if (escaped.length > 0) {
      query = query.or(
        `display_name.ilike.%${escaped}%,username.ilike.%${escaped}%,discord_id.ilike.%${escaped}%`
      );
    }
  }

  if (joinedYear !== null) {
    query = query.eq("joined_year", joinedYear);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(
    { members: data ?? [] },
    {
      headers: {
        "Cache-Control": "private, max-age=15, stale-while-revalidate=30",
      },
    }
  );
}
