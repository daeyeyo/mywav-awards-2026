import { NominationPortalClient } from "@/components/nominate/NominationPortalClient";
import { getSessionContext } from "@/lib/auth";
import { CATEGORIES_SEED } from "@/lib/categories-seed";
import { normalizeCategoriesDisplay } from "@/lib/constants";
import {
  createServerSupabaseClient,
  hasSupabaseEnv,
} from "@/lib/supabase/server";
import { getEffectivePhase } from "@/lib/time";
import type { Category, SiteSettings } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function NominatePage() {
  const session = await getSessionContext();

  let effectivePhase = getEffectivePhase(null);
  let categories: Category[] = CATEGORIES_SEED.map((c, idx) => ({
    id: idx + 1,
    ...c,
  }));

  if (hasSupabaseEnv()) {
    try {
      const supabase = await createServerSupabaseClient();
      const [{ data: settingsRow }, { data: catRows }] = await Promise.all([
        supabase.from("site_settings").select("*").eq("id", 1).maybeSingle(),
        supabase
          .from("categories")
          .select("*")
          .order("sort_order", { ascending: true }),
      ]);
      if (settingsRow) {
        effectivePhase = getEffectivePhase(settingsRow as SiteSettings);
      }
      if (catRows && catRows.length > 0) {
        categories = normalizeCategoriesDisplay(catRows as Category[]);
      }
    } catch {
      // Fallback
    }
  }

  return (
    <NominationPortalClient
      effectivePhase={effectivePhase}
      categories={categories}
      session={session}
    />
  );
}
