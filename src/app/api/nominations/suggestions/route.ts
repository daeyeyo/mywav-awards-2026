import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAuthenticated) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const categoryId = Number(searchParams.get("category_id"));

  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    return NextResponse.json({ error: "Invalid category_id" }, { status: 400 });
  }

  if (!hasSupabaseAdminEnv()) {
    // Without service role, RLS hides other users' nominations; return empty suggestions gracefully.
    return NextResponse.json({ suggestions: [] });
  }

  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from("nominations")
    .select("custom_value, custom_normalized")
    .eq("category_id", categoryId)
    .not("custom_normalized", "is", null);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const grouped = new Map<
    string,
    { label: string; count: number; variants: Map<string, number> }
  >();

  for (const row of data ?? []) {
    const norm = String(row.custom_normalized ?? "").trim();
    const raw = String(row.custom_value ?? "").trim();
    if (!norm || !raw) continue;

    let entry = grouped.get(norm);
    if (!entry) {
      entry = { label: raw, count: 0, variants: new Map() };
      grouped.set(norm, entry);
    }
    entry.count += 1;
    entry.variants.set(raw, (entry.variants.get(raw) ?? 0) + 1);
  }

  const suggestions = Array.from(grouped.entries())
    .map(([custom_normalized, entry]) => {
      // Pick the most frequent casing variant as the chip label
      let bestLabel = entry.label;
      let bestCount = 0;
      for (const [variant, c] of entry.variants.entries()) {
        if (c > bestCount) {
          bestCount = c;
          bestLabel = variant;
        }
      }
      return {
        custom_normalized,
        label: bestLabel,
        count: entry.count,
      };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 30);

  return NextResponse.json({ suggestions });
}
