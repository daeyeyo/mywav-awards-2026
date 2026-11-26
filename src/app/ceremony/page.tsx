import { CeremonyHubClient } from "@/components/ceremony/CeremonyHubClient";
import { getSessionContext } from "@/lib/auth";
import { CATEGORIES_SEED } from "@/lib/categories-seed";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import {
  createServerSupabaseClient,
  hasSupabaseEnv,
} from "@/lib/supabase/server";
import { getEffectivePhase } from "@/lib/time";
import { upgradeDiscordAvatarUrl } from "@/lib/utils";
import type { Category, OfficialNominee, SiteSettings } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function CeremonyPage() {
  const session = await getSessionContext();

  let settings: SiteSettings = {
    id: 1,
    current_phase: "PHASE_1_NOMINATION",
    phase_end_at: null,
    auto_transition: false,
    show_live_percentages: true,
    ceremony_title: "MYWAV Awards 2026",
    announcement_banner: null,
    updated_at: new Date().toISOString(),
  };

  let categories: Category[] = CATEGORIES_SEED.map((c, idx) => ({
    id: idx + 1,
    ...c,
  }));
  let nominees: OfficialNominee[] = [];

  if (hasSupabaseEnv()) {
    try {
      const db = hasSupabaseAdminEnv()
        ? createAdminSupabaseClient()
        : await createServerSupabaseClient();

      const [{ data: settingsRow }, { data: catRows }] = await Promise.all([
        db.from("site_settings").select("*").eq("id", 1).maybeSingle(),
        db
          .from("categories")
          .select("*")
          .order("sort_order", { ascending: true }),
      ]);

      if (settingsRow) settings = settingsRow as SiteSettings;
      if (catRows && catRows.length > 0) categories = catRows as Category[];

      const effectivePhase = getEffectivePhase(settings);
      const canShowFinalists =
        effectivePhase === "PHASE_3_VOTING" ||
        effectivePhase === "PHASE_4_BLIND" ||
        effectivePhase === "PHASE_5_CEREMONY" ||
        session.isAdmin;

      if (canShowFinalists) {
        const { data: nomRows } = await db
          .from("official_nominees")
          .select("*")
          .order("sort_order", { ascending: true })
          .order("nomination_count", { ascending: false });

        nominees = ((nomRows as OfficialNominee[] | null) ?? [])
          .filter((n) => n.is_approved !== false)
          .map((n) => ({
            ...n,
            avatar_url: n.avatar_url
              ? upgradeDiscordAvatarUrl(n.avatar_url, 512)
              : null,
            secondary_avatar_url: n.secondary_avatar_url
              ? upgradeDiscordAvatarUrl(n.secondary_avatar_url, 512)
              : null,
          }));
      }
    } catch {
      // Render safely if DB is uninitialized
    }
  }

  const effectivePhase = getEffectivePhase(settings);

  return (
    <CeremonyHubClient
      settings={settings}
      effectivePhase={effectivePhase}
      categories={categories}
      nominees={nominees}
      session={session}
    />
  );
}
