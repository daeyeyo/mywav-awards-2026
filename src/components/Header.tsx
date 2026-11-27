"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Award,
  Compass,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  Radio,
  ShieldCheck,
  Trophy,
  Vote,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { PHASE_META } from "@/lib/constants";
import { CountdownClock } from "@/components/CountdownClock";
import { MemberAvatar } from "@/components/MemberAvatar";
import { cn } from "@/lib/utils";
import type { EventPhase, SessionContextData, SiteSettings } from "@/types/database";

interface HeaderProps {
  settings: SiteSettings;
  effectivePhase: EventPhase;
  session: SessionContextData;
}

export function Header({ settings, effectivePhase, session }: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  // Hide global header on /live presenter stage for clean 16:9 Discord screen-share
  if (pathname?.startsWith("/live")) {
    return null;
  }

  const phaseMeta = PHASE_META[effectivePhase] ?? PHASE_META.PHASE_1_NOMINATION;

  const handleDiscordLogin = async () => {
    setAuthBusy(true);
    try {
      const supabase = createClient();
      const origin = window.location.origin;
      const safeNext =
        pathname &&
        pathname.startsWith("/") &&
        !pathname.startsWith("/auth/callback")
          ? pathname
          : "/";
      await supabase.auth.signInWithOAuth({
        provider: "discord",
        options: {
          redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(
            safeNext
          )}`,
        },
      });
    } catch {
      // Ignore auth client exceptions and re-enable button
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    setAuthBusy(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.refresh();
    } catch {
      // Ignore signout error
    } finally {
      setAuthBusy(false);
    }
  };

  const isAuthenticated = Boolean(session?.isAuthenticated);
  const isAdmin = Boolean(session?.isAdmin);
  const isVerifiedMember = Boolean(session?.isVerifiedMember);

  const navItems = [
    { href: "/", label: "Overview", icon: Compass },
    { href: "/nominate", label: "Nominate", icon: Award },
    { href: "/vote", label: "Vote", icon: Vote },
    { href: "/ceremony", label: "Ceremony", icon: Trophy },
    ...(isAdmin
      ? [
          { href: "/admin", label: "Admin", icon: ShieldCheck },
          { href: "/live", label: "Live Stage", icon: Radio },
        ]
      : []),
  ];

  const rawAvatar =
    session?.member?.avatar_url ?? session?.authProfile?.avatar_url ?? null;
  const displayName =
    session?.member?.display_name ??
    session?.authProfile?.display_name ??
    "WAV Member";

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0B0B0F]/95 md:bg-[#0B0B0F]/85 md:backdrop-blur-md">
      {/* Optional Announcement Strip */}
      {settings?.announcement_banner && (
        <div className="border-b border-gold-400/20 bg-gold-500/[0.07]">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 px-4 py-1.5 text-xs text-gold-200">
            <Megaphone className="h-3.5 w-3.5 shrink-0 text-gold-300" />
            <span className="truncate font-medium">
              {settings.announcement_banner}
            </span>
          </div>
        </div>
      )}

      {/* Main 56px Top Bar */}
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4">
        {/* Left: Brand + Single-Line Status/Countdown Pill + Desktop Nav */}
        <div className="flex items-center gap-3 lg:gap-4 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-2.5 group shrink-0 whitespace-nowrap focus-ring rounded-lg"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-gold-400/35 bg-[#171720] group-hover:border-gold-300/60 transition shrink-0">
              <img
                src="/logos/mywav-icon.png"
                alt="MYWAV Crest"
                className="h-5 w-5 object-contain"
              />
            </div>
            <div className="flex flex-col leading-none">
              <span className="font-display text-sm font-extrabold tracking-tight awards-shimmer-text whitespace-nowrap">
                MYWAV 2026
              </span>
              <span className="hidden sm:block text-[9px] font-medium uppercase tracking-[0.16em] text-zinc-500 mt-0.5 whitespace-nowrap">
                Malaysian WAV
              </span>
            </div>
          </Link>

          {/* Sleek Apple/Xiaomi-inspired Single-Line Split Status & Countdown Pill */}
          <div className="hidden xl:inline-flex items-center shrink-0 whitespace-nowrap overflow-hidden rounded-full border border-white/[0.09] bg-[#14141C]/90 text-[11px] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 px-3 py-1 font-semibold",
                phaseMeta.accentClass,
                "border-0 rounded-none"
              )}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse shrink-0" />
              {phaseMeta.shortLabel}
            </span>
            <div className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border-l border-white/[0.09] px-3 py-1 text-zinc-400">
              <CountdownClock
                targetIso={settings?.phase_end_at ?? null}
                compact
                expiredLabel="Pending"
              />
              <span className="font-mono text-[10px] font-medium tabular-nums text-zinc-500 whitespace-nowrap shrink-0">
                MYT
              </span>
            </div>
          </div>

          {/* Desktop Navigation with Crisp Bottom Active Indicator */}
          <nav className="hidden md:flex items-center gap-0.5 lg:gap-1 h-14 shrink-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "relative flex h-14 items-center gap-1.5 px-2 lg:px-2.5 text-[13px] font-medium tracking-[-0.01em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:text-white",
                    active
                      ? "text-white"
                      : "text-zinc-400 hover:text-zinc-100"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-3.5 w-3.5 shrink-0",
                      active ? "text-gold-300" : "text-zinc-500"
                    )}
                  />
                  <span className="whitespace-nowrap">{item.label}</span>
                  {active && (
                    <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-gold-400" />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right: Auth & Mobile Drawer Toggle */}
        <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
          {isAuthenticated ? (
            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden lg:flex items-center gap-2 rounded-full border border-white/[0.09] bg-[#14141C] pl-1.5 pr-2.5 py-1 shrink-0">
                <MemberAvatar
                  src={rawAvatar}
                  discordId={session?.discordId ?? null}
                  alt={displayName}
                  size={256}
                  className="h-6 w-6 rounded-full border border-gold-400/35 shrink-0"
                />
                <div className="flex items-center gap-1.5 leading-none">
                  <span className="text-xs font-semibold text-zinc-100 max-w-[92px] truncate">
                    {displayName}
                  </span>
                  <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 whitespace-nowrap">
                    {isAdmin
                      ? "Admin"
                      : isVerifiedMember
                        ? "Verified"
                        : "Guest"}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                disabled={authBusy}
                title="Sign out"
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border border-white/[0.09] bg-[#14141C] px-3 text-xs font-medium text-zinc-300 hover:bg-[#1A1A24] hover:text-white transition focus-ring"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleDiscordLogin}
              disabled={authBusy}
              className="btn-gold inline-flex h-8 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full px-3.5 text-xs"
            >
              <LogIn className="h-3.5 w-3.5 shrink-0" />
              <span>Sign in with Discord</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.09] bg-[#14141C] text-zinc-300 hover:bg-[#1A1A24] hover:text-white transition focus-ring shrink-0"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" />
            ) : (
              <Menu className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Nav Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-white/[0.08] bg-[#0B0B0F] px-4 py-3 space-y-3">
          {/* Phase & MYT Telemetry Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#121218] px-3 py-2 text-xs">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold",
                phaseMeta.accentClass
              )}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
              {phaseMeta.label}
            </span>
            <div className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
              <CountdownClock
                targetIso={settings?.phase_end_at ?? null}
                compact
                expiredLabel="Pending"
              />
              <span className="font-mono text-[10px] tabular-nums text-zinc-500">
                MYT
              </span>
            </div>
          </div>

          {/* Mobile User Strip */}
          {isAuthenticated && (
            <div className="flex items-center gap-2.5 rounded-lg border border-white/[0.08] bg-[#121218] px-3 py-2">
              <MemberAvatar
                src={rawAvatar}
                discordId={session?.discordId ?? null}
                alt={displayName}
                size={256}
                className="h-7 w-7 rounded-md border border-gold-400/35"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white truncate">
                  {displayName}
                </div>
                <div className="text-[10px] text-zinc-400">
                  {isAdmin
                    ? "Admin · Verified MYWAV"
                    : isVerifiedMember
                      ? "Verified MYWAV Member"
                      : "Signed In"}
                </div>
              </div>
            </div>
          )}

          {/* Nav Links */}
          <div className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm font-medium transition",
                    active
                      ? "border-gold-400/35 bg-gold-500/12 text-gold-300"
                      : "border-transparent text-zinc-300 hover:bg-white/[0.04] hover:text-white"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
