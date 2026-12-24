"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import {
  Award,
  Bell,
  Compass,
  Eye,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareText,
  Radio,
  ShieldCheck,
  Ticket,
  Trophy,
  Vote,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { PHASE_META } from "@/lib/constants";
import { MAC_EASE, MAC_SPRING } from "@/lib/motion";
import { useTicketCheckin } from "@/components/checkin/TicketCheckinProvider";
import { CountdownClock } from "@/components/CountdownClock";
import { MemberAvatar } from "@/components/MemberAvatar";
import { cn } from "@/lib/utils";
import type { EventPhase, SessionContextData, SiteSettings } from "@/types/database";

interface HeaderProps {
  settings: SiteSettings;
  effectivePhase: EventPhase;
  session: SessionContextData;
  canAccessSpeechDesk?: boolean;
  ownerPreviewActive?: boolean;
  ownerPreviewViaEnv?: boolean;
  realPhaseLabel?: string;
}

export function Header({
  settings,
  effectivePhase,
  session,
  canAccessSpeechDesk,
  ownerPreviewActive = false,
  ownerPreviewViaEnv = false,
  realPhaseLabel = "Nomination Review",
}: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [exitingPreview, setExitingPreview] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const {
    loading: checkinLoading,
    isVotingLive: checkinVotingLive,
    wallet: checkinWallet,
    claimedToday,
    openModal: openCheckinModal,
    refreshWallet,
  } = useTicketCheckin();

  // Clear optimistic pending route as soon as navigation completes
  useEffect(() => {
    setPendingHref(null);
    setMobileOpen(false);
  }, [pathname]);

  // Safety timeout so pendingHref can never stick if a navigation is cancelled
  useEffect(() => {
    if (!pendingHref) return;
    const timer = window.setTimeout(() => setPendingHref(null), 4000);
    return () => window.clearTimeout(timer);
  }, [pendingHref]);

  // Close mobile sheet on Escape
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  // Hide global header & mobile dock on presenter view and speech routes
  if (
    pathname?.startsWith("/live") ||
    pathname?.startsWith("/speech")
  ) {
    return null;
  }

  const activeHref = pendingHref ?? pathname;
  const phaseMeta = PHASE_META[effectivePhase] ?? PHASE_META.PHASE_1_NOMINATION;

  const handleNavClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string,
    closeSheet = false
  ) => {
    if (closeSheet) setMobileOpen(false);
    if (
      href !== pathname &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.shiftKey &&
      !e.altKey
    ) {
      setPendingHref(href);
    }
  };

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

  const handleExitOwnerPreview = async () => {
    setExitingPreview(true);
    try {
      const res = await fetch("/api/admin/audit/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: false }),
      });
      if (res.ok) {
        await refreshWallet();
        router.refresh();
      }
    } finally {
      setExitingPreview(false);
    }
  };

  const isAuthenticated = Boolean(session?.isAuthenticated);
  const isAdmin = Boolean(session?.isAdmin);
  const showSpeechDesk = canAccessSpeechDesk ?? isAdmin;
  const isVerifiedMember = Boolean(session?.isVerifiedMember);
  const availableTickets = checkinWallet?.available_tickets ?? 0;
  const hasUnclaimedTicket =
    isAuthenticated &&
    isVerifiedMember &&
    !checkinLoading &&
    checkinVotingLive &&
    !claimedToday;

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
    ...(showSpeechDesk
      ? [{ href: "/speech/host", label: "Speech Desk", icon: MessageSquareText }]
      : []),
  ];

  // Mobile/Tablet bottom dock keeps 4-5 primary tabs cleanly spaced
  const bottomTabItems = isAdmin
    ? [
        { href: "/", label: "Overview", icon: Compass },
        { href: "/nominate", label: "Nominate", icon: Award },
        { href: "/vote", label: "Vote", icon: Vote },
        { href: "/ceremony", label: "Ceremony", icon: Trophy },
        { href: "/admin", label: "Admin", icon: ShieldCheck },
      ]
    : [
        { href: "/", label: "Overview", icon: Compass },
        { href: "/nominate", label: "Nominate", icon: Award },
        { href: "/vote", label: "Vote", icon: Vote },
        { href: "/ceremony", label: "Ceremony", icon: Trophy },
      ];

  const rawAvatar =
    session?.member?.avatar_url ?? session?.authProfile?.avatar_url ?? null;
  const displayName =
    session?.member?.display_name ??
    session?.authProfile?.display_name ??
    "WAV Member";
  const roleLabel = isAdmin
    ? "Admin"
    : isVerifiedMember
      ? "Verified"
      : "Guest";

  return (
    <>
      {/* Sleek GPU-only top navigation progress indicator */}
      <AnimatePresence>
        {pendingHref !== null && (
          <motion.div
            key="nav-progress"
            initial={{ opacity: 0, scaleX: 0.12 }}
            animate={{ opacity: 1, scaleX: 0.84 }}
            exit={{ opacity: 0, scaleX: 1 }}
            transition={{ duration: 0.25, ease: MAC_EASE }}
            className="pointer-events-none fixed top-0 inset-x-0 z-50 h-[2px] origin-left bg-gradient-to-r from-gold-500 via-gold-300 to-amber-200"
          />
        )}
      </AnimatePresence>

      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#09090D]/75 backdrop-blur-xl backdrop-saturate-150">
        {/* Optional Announcement Strip */}
        {settings?.announcement_banner && (
          <div className="border-b border-gold-400/15 bg-gold-500/[0.06]">
            <div className="mx-auto flex max-w-[1380px] items-center justify-center gap-2 px-4 py-1.5 text-xs text-gold-200">
              <Megaphone className="h-3.5 w-3.5 shrink-0 text-gold-300" />
              <span className="truncate font-medium">
                {settings.announcement_banner}
              </span>
            </div>
          </div>
        )}

        {/* Subtle Owner-Only Production Preview Pill */}
        {ownerPreviewActive && (
          <div className="border-b border-indigo-400/25 bg-indigo-500/[0.10]">
            <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-center gap-2.5 px-4 py-1 text-[11px] text-indigo-100">
              <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-200">
                <Eye className="h-3 w-3 text-gold-300" />
                Owner Voting Preview Active — Public sees Closed ({realPhaseLabel})
              </span>
              {!ownerPreviewViaEnv && (
                <button
                  type="button"
                  disabled={exitingPreview}
                  onClick={handleExitOwnerPreview}
                  className="rounded-full border border-indigo-300/35 bg-indigo-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-indigo-500/35 disabled:opacity-50 pressable"
                >
                  {exitingPreview ? "Exiting..." : "Exit Preview"}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Permanent Zero-Overlap 3-Zone CSS Grid Navbar */}
        <div className="mx-auto grid h-14 max-w-[1380px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4">
          {/* Left Zone: Brand Crest & Title */}
          <Link
            href="/"
            onClick={(e) => handleNavClick(e, "/")}
            className="flex items-center gap-2.5 group shrink-0 whitespace-nowrap focus-ring rounded-xl pr-1 pressable"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-gold-400/35 bg-white/[0.05] group-hover:border-gold-300/60 transition-colors duration-150 shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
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

          {/* Center Zone: macOS Segmented Pill Navigation (Never overlaps right zone) */}
          <div className="flex items-center justify-center min-w-0">
            <LayoutGroup id="header-desktop-nav">
              <nav
                aria-label="Primary"
                className="hidden lg:flex items-center min-w-0 max-w-full overflow-x-auto no-scrollbar rounded-full border border-white/[0.08] bg-white/[0.04] p-1 gap-0.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.28)]"
              >
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeHref === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={(e) => handleNavClick(e, item.href)}
                      className={cn(
                        "relative inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium tracking-[-0.01em] whitespace-nowrap shrink-0 pressable focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold-400/60",
                        active
                          ? "text-white"
                          : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="header-desktop-pill"
                          transition={MAC_SPRING}
                          style={{ borderRadius: 9999 }}
                          className="pointer-events-none absolute inset-0 bg-white/[0.11] shadow-[0_1px_4px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.12)]"
                        />
                      )}
                      <Icon
                        className={cn(
                          "relative z-10 h-3.5 w-3.5 shrink-0 transition-colors duration-150",
                          active ? "text-gold-300" : "text-zinc-500"
                        )}
                      />
                      <span className="relative z-10 whitespace-nowrap">
                        {item.label}
                      </span>
                    </Link>
                  );
                })}
              </nav>
            </LayoutGroup>
          </div>

          {/* Right Zone: Single-Line Countdown Pill + User Profile / Auth + Mobile Sheet Toggle */}
          <div className="flex items-center justify-end gap-2 shrink-0 whitespace-nowrap">
            {/* Single-Line Live Phase & MYT Countdown Pill */}
            <div className="hidden sm:inline-flex items-center shrink-0 whitespace-nowrap overflow-hidden rounded-full border border-white/[0.09] bg-white/[0.04] text-[11px] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 px-2.5 py-1 font-semibold",
                  phaseMeta.accentClass,
                  "border-0 rounded-none"
                )}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current shrink-0" />
                <span className="hidden xl:inline whitespace-nowrap">
                  {phaseMeta.shortLabel}
                </span>
              </span>
              <div className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border-l border-white/[0.09] px-2.5 py-1 text-zinc-400">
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

            {isAuthenticated ? (
              <div className="flex items-center gap-1.5 shrink-0">
                {isVerifiedMember && (
                  <button
                    type="button"
                    onClick={openCheckinModal}
                    title={
                      hasUnclaimedTicket
                        ? "Daily Vote Ticket ready to claim!"
                        : `Ticket Inbox (${availableTickets} available)`
                    }
                    aria-label="Open Daily Check-in & Ticket Inbox"
                    className={cn(
                      "relative inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold pressable focus-ring shrink-0",
                      hasUnclaimedTicket
                        ? "border-gold-400/50 bg-gold-500/18 text-gold-200 shadow-[0_0_16px_rgba(212,175,55,0.25)]"
                        : "border-white/[0.1] bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]"
                    )}
                  >
                    <Bell
                      className={cn(
                        "h-3.5 w-3.5 shrink-0",
                        hasUnclaimedTicket ? "text-gold-300" : "text-zinc-300"
                      )}
                    />
                    {(checkinVotingLive || availableTickets > 0) && (
                      <span className="hidden sm:inline-flex items-center gap-1 font-mono text-[11px] tabular-nums">
                        <Ticket className="h-3 w-3 text-gold-300" />
                        <span>{availableTickets}</span>
                      </span>
                    )}
                    {hasUnclaimedTicket && (
                      <span
                        aria-hidden="true"
                        className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5"
                      >
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold-300 opacity-75" />
                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-gold-400 ring-2 ring-[#09090D]" />
                      </span>
                    )}
                  </button>
                )}

                <div
                  title={`${displayName} (${roleLabel})`}
                  className="hidden sm:inline-flex items-center gap-2 rounded-full border border-white/[0.09] bg-white/[0.04] p-1 2xl:pr-2.5 shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                >
                  <MemberAvatar
                    src={rawAvatar}
                    discordId={session?.discordId ?? null}
                    alt={displayName}
                    size={256}
                    className="h-6 w-6 rounded-full border border-gold-400/40 shrink-0"
                  />
                  <div className="hidden 2xl:flex items-center gap-1.5 leading-none">
                    <span className="text-xs font-semibold text-zinc-100 max-w-[92px] truncate">
                      {displayName}
                    </span>
                    <span className="rounded-full bg-white/[0.07] px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 whitespace-nowrap">
                      {roleLabel}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={authBusy}
                  title="Sign out"
                  aria-label="Sign out"
                  className="btn-glass inline-flex h-8 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full px-2.5 2xl:px-3 text-xs font-medium focus-ring"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden 2xl:inline">Sign Out</span>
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
                <span className="hidden sm:inline">Sign in with Discord</span>
                <span className="sm:hidden">Sign In</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              className="lg:hidden btn-glass inline-flex h-8 w-8 items-center justify-center rounded-full focus-ring shrink-0"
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

        {/* Mobile / Tablet Frosted Slide-Over Sheet */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              key="mobile-nav-sheet"
              initial={{ opacity: 0, y: -8, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.99 }}
              transition={{ duration: 0.19, ease: MAC_EASE }}
              className="lg:hidden border-t border-white/[0.08] bg-[#0D0D13]/92 backdrop-blur-2xl px-4 py-3.5 space-y-3 origin-top"
            >
              {/* Phase & MYT Telemetry Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-xs">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold",
                    phaseMeta.accentClass
                  )}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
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
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MemberAvatar
                        src={rawAvatar}
                        discordId={session?.discordId ?? null}
                        alt={displayName}
                        size={256}
                        className="h-8 w-8 rounded-full border border-gold-400/40 shrink-0"
                      />
                      <div className="min-w-0">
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
                    <button
                      type="button"
                      onClick={handleLogout}
                      disabled={authBusy}
                      className="btn-glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium shrink-0"
                    >
                      <LogOut className="h-3 w-3" />
                      Sign Out
                    </button>
                  </div>

                  {isVerifiedMember && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        openCheckinModal();
                      }}
                      className={cn(
                        "w-full flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold pressable",
                        hasUnclaimedTicket
                          ? "border-gold-400/45 bg-gold-500/15 text-gold-200"
                          : "border-white/[0.08] bg-white/[0.04] text-zinc-200"
                      )}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Bell className="h-3.5 w-3.5 text-gold-300" />
                        <span>
                          {hasUnclaimedTicket
                            ? "Claim Daily Check-in Ticket!"
                            : "Daily Check-in & Ticket Inbox"}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/30 px-2.5 py-0.5 font-mono text-[11px] text-gold-300">
                        <Ticket className="h-3 w-3" />
                        {availableTickets}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* All Navigation Links */}
              <div className="grid grid-cols-2 gap-1.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeHref === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={(e) => handleNavClick(e, item.href, true)}
                      className={cn(
                        "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium pressable",
                        active
                          ? "border-gold-400/35 bg-gold-500/15 text-gold-200"
                          : "border-white/[0.06] bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07] hover:text-white"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Mobile & Tablet iOS/macOS Floating Bottom Tab Bar */}
      <LayoutGroup id="header-mobile-dock">
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/[0.08] bg-[#09090D]/82 backdrop-blur-xl backdrop-saturate-150 pb-[env(safe-area-inset-bottom)]"
        >
          <div
            className={cn(
              "mx-auto grid h-16 max-w-lg items-center px-2",
              bottomTabItems.length === 5 ? "grid-cols-5" : "grid-cols-4"
            )}
          >
            {bottomTabItems.map((item) => {
              const Icon = item.icon;
              const active = activeHref === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleNavClick(e, item.href)}
                  className={cn(
                    "flex flex-col items-center justify-center gap-1 rounded-2xl py-1.5 text-[10px] font-medium tracking-tight transition-[transform,color] duration-150 ease-out active:scale-95",
                    active
                      ? "text-gold-300"
                      : "text-zinc-400 hover:text-zinc-200"
                  )}
                >
                  <div className="relative flex h-7 w-12 items-center justify-center rounded-full">
                    {active && (
                      <motion.span
                        layoutId="header-mobile-pill"
                        transition={MAC_SPRING}
                        style={{ borderRadius: 9999 }}
                        className="pointer-events-none absolute inset-0 bg-gold-500/18"
                      />
                    )}
                    <Icon className="relative z-10 h-4 w-4" />
                  </div>
                  <span className="truncate leading-none">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </LayoutGroup>
    </>
  );
}
