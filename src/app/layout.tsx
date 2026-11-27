import type { Metadata, Viewport } from "next";
import { Geist_Mono, Onest, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { StarlightBackground } from "@/components/StarlightBackground";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { getSessionContext } from "@/lib/auth";
import {
  createServerSupabaseClient,
  hasSupabaseEnv,
} from "@/lib/supabase/server";
import { getEffectivePhase } from "@/lib/time";
import type { SiteSettings } from "@/types/database";

const onest = Onest({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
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

  const effectivePhase = getEffectivePhase(settings);

  return (
    <html
      lang="en"
      className={`${onest.variable} ${plusJakartaSans.variable} ${geistMono.variable}`}
    >
      <head>
        <link
          rel="preconnect"
          href="https://cdn.jsdelivr.net"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/npm/misans@4.0.0/lib/Normal/MiSans-Regular.min.css"
        />
        <link
          rel="stylesheet"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/npm/misans@4.0.0/lib/Normal/MiSans-Medium.min.css"
        />
        <link
          rel="stylesheet"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/npm/misans@4.0.0/lib/Normal/MiSans-Demibold.min.css"
        />
        <link
          rel="stylesheet"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/npm/misans@4.0.0/lib/Normal/MiSans-Bold.min.css"
        />
        <link
          rel="stylesheet"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/npm/misans@4.0.0/lib/Normal/MiSans-Heavy.min.css"
        />
      </head>
      <body className="font-sans antialiased bg-obsidian text-zinc-100 selection:bg-gold-500/25 selection:text-gold-200">
        <MotionProvider>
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
        </MotionProvider>
      </body>
    </html>
  );
}
