import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { CACHE_KEYS, getOrLoadCached } from "@/lib/server-cache";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import type { CustomSuggestion } from "@/types/database";

export const dynamic = "force-dynamic";

async function loadAllCustomSuggestions(): Promise<
  Record<number, CustomSuggestion[]>
> {
  const admin = createAdminSupabaseClient();
  const byCategory = new Map<
    number,
    Map<string, { label: string; count: number; variants: Map<string, number> }>
  >();

  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data, error } = await admin
      .from("nominations")
      .select("category_id, custom_value, custom_normalized")
      .not("custom_normalized", "is", null)
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) throw error;
    const rows = data ?? [];

    for (const row of rows) {
      const catId = Number(row.category_id);
      const norm = String(row.custom_normalized ?? "").trim();
      const raw = String(row.custom_value ?? "").trim();
      if (!catId || !norm || !raw) continue;

      let catMap = byCategory.get(catId);
      if (!catMap) {
        catMap = new Map();
        byCategory.set(catId, catMap);
      }

      let entry = catMap.get(norm);
      if (!entry) {
        entry = { label: raw, count: 0, variants: new Map() };
        catMap.set(norm, entry);
      }
      entry.count += 1;
      entry.variants.set(raw, (entry.variants.get(raw) ?? 0) + 1);
    }

    if (rows.length < pageSize) break;
    offset += pageSize;
  }

  const out: Record<number, CustomSuggestion[]> = {};
  for (const [catId, grouped] of byCategory.entries()) {
    out[catId] = Array.from(grouped.entries())
      .map(([custom_normalized, entry]) => {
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
  }

  return out;
}

export async function GET(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAuthenticated) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawCategoryId = searchParams.get("category_id");

  if (!hasSupabaseAdminEnv()) {
    // Without service role, RLS hides other users' nominations; return empty suggestions gracefully.
    return NextResponse.json(
      rawCategoryId
        ? { suggestions: [] }
        : { suggestions_by_category: {} }
    );
  }

  const allSuggestions = await getOrLoadCached(
    CACHE_KEYS.CUSTOM_SUGGESTIONS,
    15_000,
    loadAllCustomSuggestions
  );

  if (rawCategoryId !== null) {
    const categoryId = Number(rawCategoryId);
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      return NextResponse.json(
        { error: "Invalid category_id" },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { suggestions: allSuggestions[categoryId] ?? [] },
      {
        headers: {
          "Cache-Control": "private, max-age=15, stale-while-revalidate=30",
        },
      }
    );
  }

  return NextResponse.json(
    { suggestions_by_category: allSuggestions },
    {
      headers: {
        "Cache-Control": "private, max-age=15, stale-while-revalidate=30",
      },
    }
  );
}
