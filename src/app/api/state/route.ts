import { NextResponse } from "next/server";
import { createServerSupabaseClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { getSessionContext } from "@/lib/auth";
import {
  getEffectivePhase,
  getMytDateString,
  getNextMytMidnightIso,
  isVotingDeployed,
  isVotingLive,
} from "@/lib/time";
import { CATEGORIES_SEED } from "@/lib/categories-seed";
import { normalizeCategoriesDisplay } from "@/lib/constants";
import type { Category, SiteSettings } from "@/types/database";

export const dynamic = "force-dynamic";

export async function GET() {
  const now = new Date();
  const session = await getSessionContext();

  if (!hasSupabaseEnv()) {
    const fallbackSettings: SiteSettings = {
      id: 1,
      current_phase: "PHASE_1_NOMINATION",
      phase_end_at: null,
      auto_transition: false,
      voting_deployed: false,
      voting_deployed_at: null,
      voting_deployed_by: null,
      show_live_percentages: true,
      ceremony_title: "MYWAV Awards 2026",
      announcement_banner: "Configure Supabase env variables to connect live data.",
      updated_at: now.toISOString(),
    };
    return NextResponse.json({
      settings: fallbackSettings,
      effective_phase: fallbackSettings.current_phase,
      voting_deployed: false,
      is_voting_live: false,
      server_now: now.toISOString(),
      today_myt: getMytDateString(now),
      next_myt_midnight: getNextMytMidnightIso(now),
      categories: CATEGORIES_SEED.map((c, idx) => ({ id: idx + 1, ...c })),
      session,
    });
  }

  const supabase = await createServerSupabaseClient();
  const [{ data: settingsRow }, { data: categories }] = await Promise.all([
    supabase.from("site_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("categories").select("*").order("sort_order", { ascending: true }),
  ]);

  const settings = (settingsRow as SiteSettings | null) ?? {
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
    updated_at: now.toISOString(),
  };

  return NextResponse.json({
    settings,
    effective_phase: getEffectivePhase(settings, now),
    voting_deployed: isVotingDeployed(settings),
    is_voting_live: isVotingLive(settings, now),
    server_now: now.toISOString(),
    today_myt: getMytDateString(now),
    next_myt_midnight: getNextMytMidnightIso(now),
    categories: normalizeCategoriesDisplay((categories as Category[] | null) ?? []),
    session,
  });
}
