"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Gift,
  Loader2,
  Sparkles,
  Ticket,
  Trophy,
  X,
} from "lucide-react";
import { STREAK_MILESTONES } from "@/lib/constants";
import { DURATIONS, MAC_EASE } from "@/lib/motion";
import { formatMytDateTime } from "@/lib/time";
import { CountdownClock } from "@/components/CountdownClock";
import { cn } from "@/lib/utils";
import type { DailyCheckinClaim, VoteTicketWallet } from "@/types/database";

interface DailyCheckinModalProps {
  open: boolean;
  onClose: () => void;
  isVotingLive: boolean;
  loading: boolean;
  claiming: boolean;
  wallet: VoteTicketWallet | null;
  effectiveStreak: number;
  claimedToday: boolean;
  todayClaim: DailyCheckinClaim | null;
  claims: DailyCheckinClaim[];
  ballotsCastCount: number;
  todayMyt: string;
  nextResetAt: string | null;
  migrationNeeded: boolean;
  errorMsg: string | null;
  lastAwardedBanner: string | null;
  suppressToday: boolean;
  onToggleSuppressToday: (next: boolean) => void;
  disableAutoPopup: boolean;
  onToggleDisableAutoPopup: (next: boolean) => void;
  onClaimTicket: () => Promise<void>;
}

export function DailyCheckinModal({
  open,
  onClose,
  isVotingLive,
  loading,
  claiming,
  wallet,
  effectiveStreak,
  claimedToday,
  todayClaim,
  claims,
  ballotsCastCount,
  todayMyt,
  nextResetAt,
  migrationNeeded,
  errorMsg,
  lastAwardedBanner,
  suppressToday,
  onToggleSuppressToday,
  disableAutoPopup,
  onToggleDisableAutoPopup,
  onClaimTicket,
}: DailyCheckinModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const availableTickets = wallet?.available_tickets ?? 0;
  const totalEarned = wallet?.total_earned ?? 0;
  const totalSpent = wallet?.total_spent ?? 0;
  const longestStreak = wallet?.longest_streak ?? 0;

  // Compute current 7-day cycle progress
  const completedInCycle = claimedToday
    ? effectiveStreak > 0
      ? ((effectiveStreak - 1) % 7) + 1
      : 1
    : effectiveStreak % 7;
  const nextClaimCycleDay =
    isVotingLive && !claimedToday ? (effectiveStreak % 7) + 1 : null;
  const nextMilestone = nextClaimCycleDay
    ? STREAK_MILESTONES[nextClaimCycleDay - 1]
    : null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="daily-checkin-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: DURATIONS.fast, ease: MAC_EASE }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xl p-3 sm:p-4 overflow-y-auto"
        >
          <motion.div
            key="daily-checkin-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="daily-checkin-title"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: DURATIONS.sheet, ease: MAC_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-2xl my-auto rounded-3xl border border-gold-400/35 bg-[#0D0D14]/95 backdrop-blur-2xl p-5 sm:p-7 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_28px_80px_rgba(0,0,0,0.8)] space-y-5"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/35 bg-gold-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-gold-300">
                    <Bell className="h-3 w-3" />
                    Ticket Inbox · 7-Day Check-in
                  </span>
                  {todayMyt && (
                    <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] tabular-nums text-zinc-300">
                      {todayMyt} · MYT
                    </span>
                  )}
                </div>
                <h2
                  id="daily-checkin-title"
                  className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white"
                >
                  Daily Vote Ticket &amp; Streak Hub
                </h2>
                <p className="text-xs text-zinc-400">
                  Malaysian WAV Community · Daily check-in resets at{" "}
                  <strong className="text-zinc-200">00:00 MYT (UTC+8)</strong>.
                  Tickets stay in your wallet until spent on a 24-category
                  ballot.
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Daily Check-in"
                className="btn-glass rounded-full p-2 shrink-0 focus-ring"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Wallet & Streak Summary Hero */}
            <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr]">
              <div className="rounded-2xl border border-gold-400/35 bg-gradient-to-br from-gold-500/15 via-white/[0.04] to-transparent p-4 flex items-center justify-between gap-3 shadow-[inset_0_1px_0_rgba(245,223,150,0.16)]">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold-300">
                    Available Vote Tickets
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-3xl sm:text-4xl font-extrabold tabular-nums text-white">
                      {loading ? "—" : availableTickets}
                    </span>
                    <span className="text-xs text-zinc-400">
                      {availableTickets === 1 ? "ticket ready" : "tickets ready"}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    1 Ticket = 1 Complete 24-Category Ballot
                  </div>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-gold-400/40 bg-gold-500/15 text-gold-300">
                  <Ticket className="h-6 w-6" />
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.09] bg-white/[0.03] p-4 flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                    <Flame className="h-4 w-4 text-amber-400" />
                    Current Streak
                  </span>
                  <span className="font-mono text-base font-extrabold tabular-nums text-gold-300">
                    {effectiveStreak} {effectiveStreak === 1 ? "Day" : "Days"}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 border-t border-white/[0.07] pt-2 text-center font-mono">
                  <div>
                    <div className="text-[10px] text-zinc-500">EARNED</div>
                    <div className="text-xs font-bold tabular-nums text-emerald-300">
                      {totalEarned}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500">SPENT</div>
                    <div className="text-xs font-bold tabular-nums text-zinc-200">
                      {totalSpent}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500">BEST</div>
                    <div className="text-xs font-bold tabular-nums text-amber-300">
                      {longestStreak}d ({ballotsCastCount}🗳)
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 7-Day Streak Milestone Tracker */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-zinc-300">
                  <Sparkles className="h-3.5 w-3.5 text-gold-300" />
                  7-Day Check-in Streak Rewards
                </div>
                <div className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <Clock className="h-3 w-3 text-gold-300" />
                  <span>Reset:</span>
                  <CountdownClock targetIso={nextResetAt} compact />
                  <span className="font-mono text-[10px] text-zinc-500">MYT</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                {STREAK_MILESTONES.map((item) => {
                  const isCompleted = item.day <= completedInCycle;
                  const isClaimableToday = nextClaimCycleDay === item.day;

                  return (
                    <div
                      key={item.day}
                      className={cn(
                        "relative rounded-2xl border p-2.5 text-center transition-all flex flex-col items-center justify-between gap-1.5",
                        isClaimableToday
                          ? "border-gold-400 bg-gradient-to-b from-gold-500/25 to-gold-500/5 shadow-[0_0_24px_rgba(212,175,55,0.22)]"
                          : isCompleted
                            ? "border-emerald-400/40 bg-emerald-500/12"
                            : item.isMilestone
                              ? "border-gold-400/25 bg-white/[0.04]"
                              : "border-white/[0.08] bg-white/[0.025]"
                      )}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="font-mono text-[10px] font-bold text-zinc-400">
                          D{item.day}
                        </span>
                        {isCompleted ? (
                          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-400 text-obsidian">
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        ) : isClaimableToday ? (
                          <span className="rounded-full bg-gold-400 px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-wider text-obsidian">
                            Today
                          </span>
                        ) : item.isMilestone ? (
                          <Gift className="h-3.5 w-3.5 text-gold-300" />
                        ) : null}
                      </div>

                      <div className="py-0.5">
                        <div
                          className={cn(
                            "font-mono text-base font-extrabold tabular-nums",
                            isCompleted
                              ? "text-emerald-300"
                              : isClaimableToday || item.isMilestone
                                ? "text-gold-300"
                                : "text-white"
                          )}
                        >
                          +{item.totalTickets}
                        </div>
                        <div className="text-[9px] font-medium text-zinc-400">
                          {item.totalTickets === 1 ? "Ticket" : "Tickets"}
                        </div>
                      </div>

                      <div
                        className={cn(
                          "w-full rounded-lg px-1 py-0.5 text-[9px] font-semibold leading-tight",
                          item.bonusTickets > 0
                            ? "bg-gold-500/15 text-gold-200 border border-gold-400/25"
                            : "text-zinc-500"
                        )}
                      >
                        {item.bonusTickets > 0
                          ? `1 + ${item.bonusTickets} Bonus`
                          : "Base +1"}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Feedback & Error Messages */}
            {migrationNeeded && (
              <div className="flex items-start gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
                <span>
                  Database migration needed: run{" "}
                  <code className="font-mono text-gold-200">
                    supabase/migrations/2026_checkin_streak_wallet_and_full_ballot.sql
                  </code>{" "}
                  in Supabase SQL Editor.
                </span>
              </div>
            )}

            {errorMsg && (
              <div className="flex items-center gap-2 rounded-2xl border border-rose-400/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-300" />
                <span>{errorMsg}</span>
              </div>
            )}

            {lastAwardedBanner && (
              <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/12 px-3.5 py-2.5 text-xs font-medium text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                <span>{lastAwardedBanner}</span>
              </div>
            )}

            {/* Primary Action Area */}
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {!isVotingLive ? (
                <>
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-amber-200">
                      Voting Phase Not Active Yet
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Daily check-in tickets unlock once admins deploy the Top
                      5 finalists for the 7-day voting phase.
                    </p>
                  </div>
                  <Link
                    href="/vote"
                    onClick={onClose}
                    className="btn-glass inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shrink-0"
                  >
                    View Voting Status
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </>
              ) : !claimedToday ? (
                <>
                  <div className="space-y-0.5">
                    <div className="text-xs sm:text-sm font-bold text-white">
                      {nextMilestone?.bonusTickets
                        ? `Day ${nextMilestone.day} Milestone Ready! (+1 Base + ${nextMilestone.bonusTickets} Bonus)`
                        : `Day ${nextMilestone?.day ?? 1} Daily Ticket Ready`}
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Claim now before 00:00 MYT to keep your consecutive streak
                      alive.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={claiming || loading || migrationNeeded}
                    onClick={onClaimTicket}
                    className="btn-gold inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-xs sm:text-sm shrink-0"
                  >
                    {claiming ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Ticket className="h-4 w-4" />
                    )}
                    Claim Ticket (+{nextMilestone?.totalTickets ?? 1})
                  </button>
                </>
              ) : (
                <>
                  <div className="space-y-0.5">
                    <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      Today&apos;s Daily Check-in Claimed!
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      {todayClaim
                        ? `Claimed +${todayClaim.total_tickets_awarded} ticket${todayClaim.total_tickets_awarded > 1 ? "s" : ""} (Day ${todayClaim.streak_day} streak). `
                        : ""}
                      Next check-in unlocks at 00:00 MYT.
                    </p>
                  </div>

                  {availableTickets > 0 ? (
                    <Link
                      href="/vote"
                      onClick={onClose}
                      className="btn-gold inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs sm:text-sm shrink-0"
                    >
                      <Trophy className="h-4 w-4" />
                      Vote Now ({availableTickets} Ticket
                      {availableTickets === 1 ? "" : "s"})
                    </Link>
                  ) : (
                    <Link
                      href="/vote"
                      onClick={onClose}
                      className="btn-glass inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shrink-0"
                    >
                      View Certificates
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </>
              )}
            </div>

            {/* Popup Dismissal / Auto-Popup Preferences */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5 text-[11px] text-zinc-300">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={suppressToday}
                  onChange={(e) => onToggleSuppressToday(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-amber-400"
                />
                <span>Don&apos;t show popup again today</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={disableAutoPopup}
                  onChange={(e) => onToggleDisableAutoPopup(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-amber-400"
                />
                <span>Don&apos;t show auto-popup again (use Inbox bell)</span>
              </label>
            </div>

            {/* Streak & Check-in History */}
            {claims.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  Recent Check-in History ({claims.length})
                </div>
                <div className="max-h-36 overflow-y-auto divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-white/[0.02]">
                  {claims.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] font-bold text-white tabular-nums">
                          {c.claim_date_myt}
                        </span>
                        <span className="rounded-full border border-gold-400/30 bg-gold-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-gold-200">
                          Streak Day {c.streak_day}
                        </span>
                        <span className="hidden sm:inline font-mono text-[10px] text-zinc-500">
                          {c.ticket_code}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[11px] font-bold text-emerald-300">
                          +{c.total_tickets_awarded} Ticket
                          {c.total_tickets_awarded > 1 ? "s" : ""}
                          {c.bonus_tickets > 0
                            ? ` (incl. +${c.bonus_tickets} bonus)`
                            : ""}
                        </span>
                        <span className="hidden sm:inline text-[10px] text-zinc-500">
                          {formatMytDateTime(c.claimed_at)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
