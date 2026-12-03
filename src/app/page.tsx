import { HomeClient } from "@/components/HomeClient";
import { getSessionContext } from "@/lib/auth";
import { CATEGORIES_SEED } from "@/lib/categories-seed";
import { normalizeCategoriesDisplay } from "@/lib/constants";
import {
  createServerSupabaseClient,
  hasSupabaseEnv,
} from "@/lib/supabase/server";
import {
  applyVotingPhaseOverride,
  getOwnerVotingPreviewState,
} from "@/lib/dev-voting-override";
import { getEffectivePhase } from "@/lib/time";
import type { Category, SiteSettings } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getSessionContext();

  let settings: SiteSettings = {
    id: 1,
    current_phase: "PHASE_1_NOMINATION",
    phase_end_at: null,
    auto_transition: false,
    voting_deployed: false,
    voting_deployed_at: null,
    voting_deployed_by: null,
    show_live_percentages: true,
    ceremony_title: "MYWAV Awards 2026",
    announcement_banner: null,
    updated_at: new Date().toISOString(),
  };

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
      if (settingsRow) settings = settingsRow as SiteSettings;
      if (catRows && catRows.length > 0) {
        categories = normalizeCategoriesDisplay(catRows as Category[]);
      }
    } catch {
      // Render gracefully with fallback data if DB is not seeded yet
    }
  }

  const ownerPreview = await getOwnerVotingPreviewState(session.discordId);
  settings =
    applyVotingPhaseOverride(settings, {
      ownerPreview: ownerPreview.active,
    }) ?? settings;

  const effectivePhase = getEffectivePhase(settings);

  return (
    <HomeClient
      settings={settings}
      effectivePhase={effectivePhase}
      categories={categories}
      session={session}
    />
  );
}
