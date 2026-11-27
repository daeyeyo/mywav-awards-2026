import { ShieldAlert } from "lucide-react";
import { AdminDashboardClient } from "@/components/admin/AdminDashboardClient";
import { AuthGateCard } from "@/components/AuthGateCard";
import { getSessionContext } from "@/lib/auth";
import {
  createServerSupabaseClient,
  hasSupabaseEnv,
} from "@/lib/supabase/server";
import type { SiteSettings } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await getSessionContext();

  if (!session.isAuthenticated) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-14">
        <AuthGateCard
          session={session}
          title="Admin Sign-In Required"
          redirectPath="/admin"
        />
      </div>
    );
  }

  if (!session.isAdmin) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="panel-card rounded-2xl border-rose-400/30 p-8 text-center">
          <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-rose-300" />
          <h1 className="font-display text-2xl font-bold text-white">
            Admin Access Restricted
          </h1>
          <p className="mt-2 text-sm text-zinc-300">
            Your Discord ID (
            <code className="text-gold-300">{session.discordId}</code>) is not
            listed in <code className="text-zinc-200">ADMIN_DISCORD_IDS</code>.
          </p>
        </div>
      </div>
    );
  }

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

  if (hasSupabaseEnv()) {
    try {
      const supabase = await createServerSupabaseClient();
      const { data } = await supabase
        .from("site_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (data) settings = data as SiteSettings;
    } catch {
      // Fallback
    }
  }

  return <AdminDashboardClient initialSettings={settings} />;
}
