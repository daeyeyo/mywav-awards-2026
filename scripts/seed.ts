import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { CATEGORIES_SEED } from "../src/lib/categories-seed";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    console.error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment."
    );
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log("Seeding site_settings (singleton id=1)...");
  const defaultPhaseEnd = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000
  ).toISOString();

  const { error: settingsError } = await supabase
    .from("site_settings")
    .upsert(
      {
        id: 1,
        current_phase: "PHASE_1_NOMINATION",
        phase_end_at: defaultPhaseEnd,
        auto_transition: false,
        show_live_percentages: true,
        ceremony_title: "MYWAV Awards 2026",
        announcement_banner:
          "Welcome to MYWAV Awards 2026 — Celebrating Malaysia's tripleS WAV Community!",
      },
      { onConflict: "id", ignoreDuplicates: true }
    );

  if (settingsError) {
    console.error("Failed seeding site_settings:", settingsError.message);
    process.exit(1);
  }

  console.log(`Seeding ${CATEGORIES_SEED.length} MYWAV Awards 2026 categories...`);
  const { error: categoriesError } = await supabase
    .from("categories")
    .upsert(CATEGORIES_SEED, { onConflict: "slug" });

  if (categoriesError) {
    console.error("Failed seeding categories:", categoriesError.message);
    process.exit(1);
  }

  console.log("Seed completed successfully! All 24 categories are ready.");
}

main().catch((err) => {
  console.error("Unexpected seed error:", err);
  process.exit(1);
});
