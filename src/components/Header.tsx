"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Award,
  Compass,
  LogIn,
  LogOut,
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
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#09090E]/95 md:bg-[#09090E]/85 md:backdrop-blur-md">
      {/* Top thin UTC+8 status bar */}
      <div className="border-b border-white/[0.06] bg-white/[0.02]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide",
                phaseMeta.accentClass
              )}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
              {phaseMeta.label}
            </span>
            {settings?.announcement_banner && (
              <span className="hidden md:inline text-slate-400 truncate max-w-md">
                {settings.announcement_banner}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-[11px] uppercase tracking-widest text-slate-500">
              MYT (UTC+8)
            </span>
            <CountdownClock
              targetIso={settings?.phase_end_at ?? null}
              label="Phase Ends"
              compact
              expiredLabel="Transition Pending"
            />
          </div>
        </div>
      </div>

      {/* Main Nav */}
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-3 group">
          <div className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-gold-400/40 bg-gradient-to-br from-gold-400/20 via-slate-200/10 to-transparent shadow-[0_0_20px_rgba(212,175,55,0.2)] group-hover:border-gold-300/70 transition">
            <img
              src="/logos/mywav-icon.png"
              alt="MYWAV Crest"
              className="h-7 w-7 object-contain"
            />
          </div>
          <div className="flex flex-col">
            <span className="font-display text-base font-extrabold tracking-tight cosmo-holo-text">
              MYWAV AWARDS 2026
            </span>
            <span className="text-[10px] font-medium uppercase tracking-[0.22em] text-slate-400">
              Malaysian WAV Community
            </span>
          </div>
        </Link>

        {/* Desktop Links */}
        <nav className="hidden md:flex items-center gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition",
                  active
                    ? "bg-gold-500/15 text-gold-300 border border-gold-400/35 shadow-[0_0_18px_rgba(212,175,55,0.14)]"
                    : "text-slate-300 hover:text-white hover:bg-white/[0.05] border border-transparent"
                )}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Auth Controls */}
        <div className="flex items-center gap-2.5">
          {isAuthenticated ? (
            <div className="flex items-center gap-2.5">
              <div className="hidden sm:flex items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.04] pl-1.5 pr-3 py-1">
                <MemberAvatar
                  src={rawAvatar}
                  discordId={session?.discordId ?? null}
                  alt={displayName}
                  size={256}
                  className="h-7 w-7 rounded-full border border-gold-400/40"
                />
                <div className="flex flex-col leading-tight">
                  <span className="text-xs font-semibold text-white max-w-[120px] truncate">
                    {displayName}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {isAdmin
                      ? "Admin · Verified"
                      : isVerifiedMember
                        ? "Verified MYWAV"
                        : "Signed In"}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                disabled={authBusy}
                title="Sign out"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleDiscordLogin}
              disabled={authBusy}
              className="btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign in with Discord</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-300"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Nav */}
      {mobileOpen && (
        <div className="md:hidden border-t border-white/10 bg-[#09090E]/95 px-4 py-3 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition",
                  active
                    ? "bg-gold-500/15 text-gold-300 border border-gold-400/35"
                    : "text-slate-300 hover:bg-white/[0.05]"
                )}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </div>
      )}
    </header>
  );
}
