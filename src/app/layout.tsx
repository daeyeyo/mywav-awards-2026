import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { StarlightBackground } from "@/components/StarlightBackground";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { TicketCheckinProvider } from "@/components/checkin/TicketCheckinProvider";
import { getSessionContext } from "@/lib/auth";
import { isSpeechHost } from "@/lib/speech-store";
import {
  createServerSupabaseClient,
  hasSupabaseEnv,
} from "@/lib/supabase/server";
import { PHASE_META } from "@/lib/constants";
import {
  applyVotingPhaseOverride,
  getOwnerVotingPreviewState,
} from "@/lib/dev-voting-override";
import { getEffectivePhase, isVotingLive } from "@/lib/time";
import type { SiteSettings } from "@/types/database";

const onest = localFont({
  src: "./fonts/onest-latin-wght.woff2",
  weight: "400 700",
  style: "normal",
  variable: "--font-sans",
  display: "swap",
});

const plusJakartaSans = localFont({
  src: "./fonts/plus-jakarta-sans-latin-wght.woff2",
  weight: "500 800",
  style: "normal",
  variable: "--font-display",
  display: "swap",
});

const geistMono = localFont({
  src: "./fonts/geist-mono-latin-wght.woff2",
  weight: "400 700",
  style: "normal",
  variable: "--font-mono",
  display: "swap",
});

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

  const ownerPreview = await getOwnerVotingPreviewState(session.discordId);
  const rawSettings = settings;
  const realPhase = getEffectivePhase(rawSettings);
  const realVotingLive = isVotingLive(rawSettings);

  settings =
    applyVotingPhaseOverride(rawSettings, {
      ownerPreview: ownerPreview.active,
    }) ?? rawSettings;

  const effectivePhase = getEffectivePhase(settings);
  const votingLive = isVotingLive(settings);
  const canAccessSpeechDesk = isSpeechHost(session);
  const ownerPreviewBanner = ownerPreview.active && !realVotingLive;
  const realPhaseLabel =
    PHASE_META[realPhase]?.shortLabel ?? "Nomination Review";

  return (
    <html
      lang="en"
      className={`${onest.variable} ${plusJakartaSans.variable} ${geistMono.variable}`}
    >
      <body className="font-sans antialiased bg-obsidian text-zinc-100 selection:bg-gold-500/25 selection:text-gold-200">
        <MotionProvider>
          <StarlightBackground />
          <TicketCheckinProvider session={session} isVotingLive={votingLive}>
            <div className="relative z-10 flex min-h-screen flex-col">
              <Header
                settings={settings}
                effectivePhase={effectivePhase}
                session={session}
                canAccessSpeechDesk={canAccessSpeechDesk}
                ownerPreviewActive={ownerPreviewBanner}
                ownerPreviewViaEnv={ownerPreview.viaEnv}
                realPhaseLabel={realPhaseLabel}
              />
              <main className="flex-1">{children}</main>
              <Footer />
            </div>
          </TicketCheckinProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
