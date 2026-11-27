import type { Metadata, Viewport } from "next";
import "./globals.css";
import { StarlightBackground } from "@/components/StarlightBackground";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { getSessionContext } from "@/lib/auth";
import {
  createServerSupabaseClient,
  hasSupabaseEnv,
} from "@/lib/supabase/server";
import { getEffectivePhase } from "@/lib/time";
import type { SiteSettings } from "@/types/database";

export const metadata: Metadata = {
  title: "MYWAV Awards 2026 | Malaysian WAV Community Music Awards",
  description:
    "Celebrate the Malaysian WAV Community across 24 Special, Bonsang, and Daesang award categories.",
  icons: {
    icon: "/logos/mywav-icon.png",
    shortcut: "/logos/mywav-icon.png",
    apple: "/logos/mywav-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0B0B0F",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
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

  if (hasSupabaseEnv()) {
    try {
      const supabase = await createServerSupabaseClient();
      const { data } = await supabase
        .from("site_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (data) {
        settings = data as SiteSettings;
      }
    } catch {
      // Fallback safely when DB not yet initialized
    }
  }

  const effectivePhase = getEffectivePhase(settings);

  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..700;1,9..40,400..700&family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap"
        />
      </head>
      <body className="font-sans antialiased bg-obsidian text-zinc-100 selection:bg-gold-500/25 selection:text-gold-200">
        <StarlightBackground />
        <div className="relative z-10 flex min-h-screen flex-col">
          <Header
            settings={settings}
            effectivePhase={effectivePhase}
            session={session}
          />
          <main className="flex-1">{children}</main>
          <Footer />
        </div>
      </body>
    </html>
  );
}
