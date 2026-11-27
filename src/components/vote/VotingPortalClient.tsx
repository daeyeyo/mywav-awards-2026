"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  EyeOff,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Stamp,
  Ticket,
  Vote,
} from "lucide-react";
import { TIER_META } from "@/lib/constants";
import { DURATIONS, MAC_EASE, prefersReducedMotion } from "@/lib/motion";
import { AuthGateCard } from "@/components/AuthGateCard";
import { CountdownClock } from "@/components/CountdownClock";
import { PageReveal } from "@/components/motion/PageReveal";
import { SegmentedControl } from "@/components/motion/SegmentedControl";
import { FinalistCard } from "@/components/vote/FinalistCard";
import { VoteReceiptModal } from "@/components/vote/VoteReceiptModal";
import { cn } from "@/lib/utils";
import type {
  Category,
  CategoryTier,
  DailyBallot,
  DailyVoteTicket,
  EventPhase,
  OfficialNominee,
  SessionContextData,
} from "@/types/database";

interface VotingPortalClientProps {
  session: SessionContextData;
}

const TIERS: CategoryTier[] = ["TIER_1", "TIER_2", "TIER_3"];

export function VotingPortalClient({ session }: VotingPortalClientProps) {
  const [loading, setLoading] = useState(true);
  const [effectivePhase, setEffectivePhase] = useState<EventPhase>(
    "PHASE_1_NOMINATION"
  );
  const [votingDeployed, setVotingDeployed] = useState(false);
  const [isVotingLive, setIsVotingLive] = useState(false);
  const [showPercentages, setShowPercentages] = useState(false);
  const [todayMyt, setTodayMyt] = useState("");
  const [nextResetAt, setNextResetAt] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [nominees, setNominees] = useState<OfficialNominee[]>([]);
  const [todayTicket, setTodayTicket] = useState<DailyVoteTicket | null>(null);
  const [todayBallot, setTodayBallot] = useState<DailyBallot | null>(null);
  const [picks, setPicks] = useState<Record<number, string>>({});

  const [tierFilter, setTierFilter] = useState<CategoryTier | "ALL">("ALL");
  const [unvotedOnly, setUnvotedOnly] = useState(false);

  const [claimingTicket, setClaimingTicket] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [stampOverlay, setStampOverlay] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const stampTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (stampTimerRef.current !== null) {
        window.clearTimeout(stampTimerRef.current);
      }
    };
  }, []);

  const loadBallotData = async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/vote/ballot");
      if (!res.ok) return;
      const data = await res.json();
      setEffectivePhase(data.effective_phase ?? "PHASE_1_NOMINATION");
      setVotingDeployed(Boolean(data.voting_deployed));
      setIsVotingLive(Boolean(data.is_voting_live));
      setShowPercentages(Boolean(data.show_percentages));
      setTodayMyt(data.today_myt ?? "");
      setNextResetAt(data.next_reset_at ?? null);
      setCategories(data.categories ?? []);
      setNominees(data.nominees ?? []);
      setTodayTicket(data.today_ticket ?? null);
      setTodayBallot(data.today_ballot ?? null);

      if (Array.isArray(data.today_votes) && data.today_votes.length > 0) {
        const existingPicks: Record<number, string> = {};
        for (const v of data.today_votes) {
          existingPicks[v.category_id] = v.nominee_id;
        }
        setPicks(existingPicks);
      } else {
        setPicks({});
      }
    } finally {
      if (!options?.silent) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadBallotData();
  }, []);

  const nomineesByCategory = useMemo(() => {
    const map: Record<number, OfficialNominee[]> = {};
    for (const n of nominees) {
      if (!map[n.category_id]) map[n.category_id] = [];
      map[n.category_id].push(n);
    }
    return map;
  }, [nominees]);

  const pickedNomineeByCategory = useMemo(() => {
    const byId = new Map<string, OfficialNominee>();
    for (const n of nominees) byId.set(n.id, n);
    const out: Record<number, OfficialNominee | undefined> = {};
    for (const [catStr, nomId] of Object.entries(picks)) {
      out[Number(catStr)] = byId.get(nomId);
    }
    return out;
  }, [nominees, picks]);

  const daesangCategories = useMemo(
    () => categories.filter((c) => c.tier === "TIER_3"),
    [categories]
  );

  const visibleTiers = useMemo(
    () =>
      tierFilter === "ALL" ? TIERS : TIERS.filter((t) => t === tierFilter),
    [tierFilter]
  );

  const categoriesByTier = useMemo(() => {
    const out: Record<CategoryTier, Category[]> = {
      TIER_1: [],
      TIER_2: [],
      TIER_3: [],
    };
    for (const c of categories) {
      if (unvotedOnly && picks[c.id]) continue;
      out[c.tier]?.push(c);
    }
    return out;
  }, [categories, unvotedOnly, picks]);

  const totalRenderedCats = useMemo(
    () =>
      visibleTiers.reduce(
        (acc, tier) => acc + (categoriesByTier[tier]?.length ?? 0),
        0
      ),
    [visibleTiers, categoriesByTier]
  );

  const hasClaimedTicket = Boolean(todayTicket);
  const alreadyVotedToday = Boolean(todayBallot || todayTicket?.used_at);

  const togglePick = useCallback(
    (categoryId: number, nomineeId: string) => {
      if (!isVotingLive || alreadyVotedToday) return;
      if (!hasClaimedTicket) {
        setErrorMsg(
          "Please claim your Daily Vote Ticket for today (MYT) first before selecting a nominee."
        );
        return;
      }
      setErrorMsg(null);
      setPicks((prev) => {
        if (prev[categoryId] === nomineeId) {
          const next = { ...prev };
          delete next[categoryId];
          return next;
        }
        return { ...prev, [categoryId]: nomineeId };
      });
    },
    [isVotingLive, alreadyVotedToday, hasClaimedTicket]
  );

  if (!session.isAuthenticated || !session.isVerifiedMember) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-14">
        <AuthGateCard
          session={session}
          title="Sign In to Cast Your Official Ballot"
          redirectPath="/vote"
        />
      </div>
    );
  }

  const isBlind = effectivePhase === "PHASE_4_BLIND";
  const canVoteNow = isVotingLive && hasClaimedTicket && !alreadyVotedToday;
  const selectedCount = Object.keys(picks).length;

  const handleClaimTicket = async () => {
    if (!isVotingLive) return;
    setClaimingTicket(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/vote/ticket", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Failed to claim Daily Vote Ticket.");
        if (json.ticket) {
          setTodayTicket(json.ticket);
        }
        return;
      }
      setTodayTicket(json.ticket ?? null);
    } finally {
      setClaimingTicket(false);
    }
  };

  const handleCastBallot = async () => {
    if (!hasClaimedTicket) {
      setErrorMsg(
        "Claim your Daily Vote Ticket for today (MYT) before casting your ballot."
      );
      return;
    }
    if (alreadyVotedToday) {
      setErrorMsg(
        "Your Daily Vote Ticket for today (MYT) has already been used. Come back after 00:00 MYT!"
      );
      return;
    }
    if (selectedCount === 0) {
      setErrorMsg("Select at least 1 nominee before casting your ballot.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/vote/ballot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ picks }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Failed to cast ballot.");
        return;
      }

      setTodayBallot(json.ballot);
      if (json.ticket) setTodayTicket(json.ticket);
      setStampOverlay(true);

      if (!prefersReducedMotion()) {
        confetti({
          particleCount: 95,
          spread: 76,
          origin: { y: 0.7 },
          colors: ["#D4AF37", "#F5DF96", "#E4E4E7", "#FFFFFF"],
        });
      }

      if (stampTimerRef.current !== null) {
        window.clearTimeout(stampTimerRef.current);
      }
      stampTimerRef.current = window.setTimeout(() => {
        setStampOverlay(false);
        setReceiptOpen(true);
        stampTimerRef.current = null;
      }, 750);

      void loadBallotData({ silent: true });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1380px] px-4 py-8 sm:py-10 space-y-6">
        <div className="glass-card-gold rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 flex-1">
            <div className="h-6 w-52 rounded-full bg-white/[0.07] skeleton-pulse" />
            <div className="h-9 w-72 max-w-full rounded-xl bg-white/[0.09] skeleton-pulse" />
            <div className="h-10 w-full max-w-xl rounded-xl bg-white/[0.05] skeleton-pulse" />
          </div>
          <div className="h-24 w-full sm:w-56 rounded-2xl bg-white/[0.05] skeleton-pulse shrink-0" />
        </div>
        <div className="h-20 rounded-2xl border border-white/[0.08] bg-white/[0.04] skeleton-pulse" />
        <div className="panel-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="h-10 w-64 rounded-xl bg-white/[0.06] skeleton-pulse" />
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-52 rounded-2xl border border-white/[0.07] bg-white/[0.03] skeleton-pulse"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!isVotingLive) {
    const isCeremony = effectivePhase === "PHASE_5_CEREMONY";
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <div className="glass-card-gold rounded-3xl p-8 sm:p-10 text-center space-y-5">
          {isCeremony ? (
            <Lock className="mx-auto h-10 w-10 text-gold-300" />
          ) : (
            <Clock className="mx-auto h-10 w-10 text-amber-300" />
          )}

          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/35 bg-amber-500/12 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200">
            {isCeremony
              ? "Voting Closed · Ceremony Phase"
              : "Nomination Review · Voting Coming Soon"}
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
            {isCeremony
              ? "Voting Closed — The Ceremony Awaits!"
              : "Nomination Review / Voting Coming Soon"}
          </h1>

          <p className="text-sm text-zinc-300 leading-relaxed max-w-xl mx-auto">
            {isCeremony
              ? "All ballots have been sealed! Join the Malaysian WAV Community Discord stage for the live winner reveals."
              : effectivePhase === "PHASE_1_NOMINATION"
                ? "Phase 1 nominations are currently open. Voting will only go live after nominations close, admins review nominee eligibility, and the final Top 5 nominees per category are explicitly deployed."
                : "Nominations are closed! Admins are currently reviewing nominee eligibility and finalizing the Top 5 nominees per category. Voting will open once admins deploy the approved ballot."}
          </p>

          {!isCeremony && (
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-left text-xs text-zinc-300 space-y-1.5">
              <div className="font-semibold text-gold-300">
                When Voting Deploys:
              </div>
              <ul className="list-disc pl-4 space-y-1 text-zinc-400">
                <li>
                  Claim <strong className="text-zinc-200">1 Daily Vote Ticket</strong>{" "}
                  per day (resets at{" "}
                  <strong className="text-zinc-200">00:00 MYT / UTC+8</strong>).
                </li>
                <li>
                  Vote for{" "}
                  <strong className="text-zinc-200">
                    1 out of 5 admin-approved nominees
                  </strong>{" "}
                  per category.
                </li>
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {effectivePhase === "PHASE_1_NOMINATION" && (
              <Link
                href="/nominate"
                className="btn-gold inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs sm:text-sm"
              >
                <Award className="h-4 w-4" />
                Go to Nominations
              </Link>
            )}
            {session.isAdmin && !isCeremony && (
              <Link
                href="/admin"
                className="inline-flex items-center gap-2 rounded-full border border-gold-400/40 bg-gold-500/15 px-6 py-2.5 text-xs sm:text-sm font-semibold text-gold-200 hover:bg-gold-500/25 pressable"
              >
                <ShieldCheck className="h-4 w-4" />
                Review &amp; Deploy in Admin
              </Link>
            )}
            {isCeremony && (
              <Link
                href="/ceremony"
                className="btn-gold inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs sm:text-sm"
              >
                Enter Ceremony Hub
              </Link>
            )}
          </div>

          {!isCeremony && votingDeployed === false && (
            <p className="text-[11px] font-mono text-zinc-500">
              Malaysian WAV Community · Awaiting Admin Voting Deployment
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <PageReveal className="mx-auto max-w-[1380px] px-4 py-8 sm:py-10 pb-40 lg:pb-32 space-y-6">
      {/* Gold Stamp Confirmation Overlay */}
      <AnimatePresence>
        {stampOverlay && (
          <motion.div
            key="stamp-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: DURATIONS.fast, ease: MAC_EASE }}
            onClick={() => {
              if (stampTimerRef.current !== null) {
                window.clearTimeout(stampTimerRef.current);
                stampTimerRef.current = null;
              }
              setStampOverlay(false);
              setReceiptOpen(true);
            }}
            className="fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-black/75 backdrop-blur-xl"
          >
            <motion.div
              initial={{ scale: 1.35, rotate: -10, opacity: 0 }}
              animate={{ scale: 1, rotate: -4, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: DURATIONS.sheet, ease: MAC_EASE }}
              className="rounded-3xl border-4 border-gold-300 bg-[#0B0B10]/95 px-10 py-8 text-center shadow-[0_0_80px_rgba(212,175,55,0.65)]"
            >
              <Stamp className="mx-auto h-14 w-14 text-gold-300" />
              <div className="mt-3 font-display text-3xl font-extrabold tracking-widest text-gold-300">
                OFFICIAL BALLOT CAST
              </div>
              <div className="mt-1 font-mono text-xs text-zinc-300">
                VERIFIED · MYWAV AWARDS 2026
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Voting Page Sub-Header */}
      <div className="glass-card-gold rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <img
              src="/logos/mywav-horizontal.png"
              alt="WAV Malaysia"
              className="h-7 sm:h-8 w-auto object-contain opacity-95"
            />
            {isBlind ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-400/35 bg-fuchsia-500/12 px-3 py-0.5 text-[11px] font-bold uppercase tracking-[0.16em] text-fuchsia-300">
                <EyeOff className="h-3.5 w-3.5" />
                Phase 2 · Voting (Blind Finale)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/35 bg-gold-500/12 px-3 py-0.5 text-[11px] font-bold uppercase tracking-[0.16em] text-gold-300">
                <Vote className="h-3.5 w-3.5" />
                Phase 2 · Official Voting Live
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white">
            Cast Your Daily Ballot
          </h1>
          <p className="text-xs sm:text-sm text-zinc-300 max-w-2xl leading-relaxed">
            Claim <strong className="text-white">1 Daily Vote Ticket</strong>{" "}
            per day (resets at{" "}
            <strong className="text-white">00:00 MYT / UTC+8</strong>) and vote
            for <strong className="text-gold-200">1 of 5</strong>{" "}
            admin-approved finalists per category.{" "}
            {isBlind
              ? "Live percentages are hidden during the blind finale!"
              : "Skipping categories is allowed."}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
          <div className="rounded-2xl border border-white/[0.1] bg-white/[0.04] px-4 py-3.5 space-y-1.5 min-w-[215px]">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
              <Clock className="h-3.5 w-3.5 text-gold-300" />
              Daily Reset (00:00 MYT)
            </div>
            <CountdownClock targetIso={nextResetAt} compact />
            <div className="text-[10px] font-mono tabular-nums text-zinc-500">
              Ballot Date: {todayMyt}
            </div>
          </div>

          {alreadyVotedToday && todayBallot && (
            <button
              type="button"
              onClick={() => setReceiptOpen(true)}
              className="btn-gold inline-flex items-center justify-center gap-2 rounded-full px-5 py-3.5 text-xs sm:text-sm"
            >
              <Ticket className="h-4 w-4" />
              View Today&apos;s Receipt
            </button>
          )}
        </div>
      </div>

      {/* Daily Vote Ticket Check-In Banner */}
      {!hasClaimedTicket && !alreadyVotedToday ? (
        <div className="rounded-2xl border border-gold-400/40 bg-gradient-to-r from-gold-500/14 via-white/[0.04] to-white/[0.02] backdrop-blur-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[inset_0_1px_0_rgba(245,223,150,0.16),0_12px_35px_rgba(212,175,55,0.1)]">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-gold-400/45 bg-gold-500/15 text-gold-300 shrink-0">
              <Ticket className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-base sm:text-lg font-bold text-white">
                  Step 1 · Claim Today&apos;s Daily Vote Ticket
                </span>
                <span className="rounded-full border border-gold-400/35 bg-gold-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-gold-200">
                  {todayMyt} · MYT
                </span>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">
                Each Malaysian WAV Community member receives{" "}
                <strong className="text-white">1 Daily Vote Ticket</strong>{" "}
                per MYT day (00:00 UTC+8 reset). Claim yours now to unlock your{" "}
                <strong className="text-white">1-out-of-5</strong> ballot.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={claimingTicket}
            onClick={handleClaimTicket}
            className="btn-gold inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-xs sm:text-sm shrink-0"
          >
            {claimingTicket ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Ticket className="h-4 w-4" />
            )}
            Claim Daily Vote Ticket
          </button>
        </div>
      ) : alreadyVotedToday ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-3.5 text-xs sm:text-sm text-emerald-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              Daily Vote Ticket{" "}
              {todayTicket?.ticket_code && (
                <code className="rounded-lg bg-black/35 px-2 py-0.5 font-mono text-xs text-gold-200">
                  {todayTicket.ticket_code}
                </code>
              )}{" "}
              used for <strong className="font-mono">{todayMyt}</strong>! Come
              back after 00:00 MYT to claim tomorrow&apos;s ticket.
            </span>
          </div>
          {todayBallot && (
            <button
              type="button"
              onClick={() => setReceiptOpen(true)}
              className="text-xs font-bold underline text-gold-300 hover:text-gold-200"
            >
              Open PNG Receipt
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold-400/35 bg-gold-500/10 px-4 py-3.5 text-xs sm:text-sm text-gold-100">
          <div className="flex items-center gap-2.5">
            <Ticket className="h-4 w-4 text-gold-300 shrink-0" />
            <span>
              Daily Vote Ticket Active:{" "}
              <code className="rounded-lg bg-black/40 px-2 py-0.5 font-mono text-xs font-bold text-gold-300">
                {todayTicket?.ticket_code}
              </code>{" "}
              · Pick <strong className="text-white">1 out of 5</strong>{" "}
              finalists per category, then cast your ballot.
            </span>
          </div>
          <span className="font-mono text-[11px] text-emerald-300 font-semibold">
            READY TO VOTE
          </span>
        </div>
      )}

      <AnimatePresence>
        {errorMsg && (
          <motion.div
            key="vote-error-banner"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: DURATIONS.micro, ease: MAC_EASE }}
            className="flex items-center gap-2.5 rounded-2xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm text-rose-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-300" />
            <span>{errorMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* macOS Segmented Tier & Ballot Progress Toolbar */}
      <div className="segmented-track flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl p-2">
        <div className="flex flex-wrap items-center gap-1">
          <SegmentedControl
            layoutId="vote-tier-pill"
            value={tierFilter}
            onChange={(val) => setTierFilter(val)}
            options={[
              { value: "ALL", label: `All (${categories.length})` },
              { value: "TIER_1", label: "Special" },
              { value: "TIER_2", label: "Bonsang" },
              { value: "TIER_3", label: "Daesang" },
            ]}
          />

          {!alreadyVotedToday && (
            <>
              <div className="hidden sm:block h-4 w-px bg-white/[0.1] mx-1.5" />
              <button
                type="button"
                onClick={() => setUnvotedOnly((prev) => !prev)}
                className={cn(
                  "h-8 rounded-full px-3.5 text-xs font-medium pressable focus-ring",
                  unvotedOnly
                    ? "border border-white/[0.14] bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
                    : "border border-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
                )}
              >
                Unvoted Only
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 px-3 font-mono text-xs tabular-nums text-zinc-400">
          <span>
            <strong className="text-gold-300">{selectedCount}</strong> /{" "}
            {categories.length} selected
          </span>
        </div>
      </div>

      {/* Categories & Approved Top 5 Nominee Cards Grouped by Tier */}
      {totalRenderedCats === 0 ? (
        <div className="panel-card rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-zinc-300">
            All visible categories already have a selection!
          </p>
          <button
            type="button"
            onClick={() => {
              setTierFilter("ALL");
              setUnvotedOnly(false);
            }}
            className="btn-glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold focus-ring"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Show All Categories
          </button>
        </div>
      ) : (
        <div className="space-y-10">
          {visibleTiers.map((tier) => {
            const tierMeta = TIER_META[tier];
            const tierCats = categoriesByTier[tier] ?? [];
            if (tierCats.length === 0) return null;

            return (
              <section key={tier} className="space-y-4">
                <div className="border-b border-white/[0.08] pb-3 flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={cn(
                      "rounded-full border px-3 py-0.5 text-[11px] font-bold tracking-[0.16em]",
                      tierMeta.badgeClass
                    )}
                  >
                    {tierMeta.label}
                  </span>
                  <span className="text-xs text-zinc-400">
                    {tierMeta.subtitle}
                  </span>
                </div>

                <div className="space-y-5">
                  {tierCats.map((cat) => {
                    const catNominees = nomineesByCategory[cat.id] ?? [];
                    const selectedId = picks[cat.id];

                    return (
                      <div
                        key={cat.id}
                        className={cn(
                          "panel-card rounded-3xl p-4 sm:p-6 space-y-4",
                          selectedId && "border-gold-400/35"
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3.5">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold tabular-nums text-gold-300">
                                #{String(cat.sort_order).padStart(2, "0")}
                              </span>
                              <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                                {cat.category_type}
                              </span>
                              {catNominees.length > 0 && (
                                <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] tabular-nums text-zinc-300">
                                  Pick 1 of {catNominees.length}
                                </span>
                              )}
                            </div>
                            <h2 className="font-display text-lg sm:text-xl font-bold text-white mt-1.5">
                              {cat.name}
                            </h2>
                            <p className="text-xs text-zinc-400">
                              {cat.description}
                            </p>
                          </div>

                          {selectedId && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/40 bg-gold-500/15 px-3 py-1 text-xs font-semibold text-gold-300">
                              <Sparkles className="h-3.5 w-3.5" />
                              Selected (1/1)
                            </span>
                          )}
                        </div>

                        {catNominees.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-white/[0.12] py-8 text-center text-xs text-zinc-500">
                            No admin-approved finalists published for this category yet.
                          </div>
                        ) : (
                          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
                            {catNominees.map((nom, idx) => (
                              <FinalistCard
                                key={nom.id}
                                categoryId={cat.id}
                                nominee={nom}
                                index={idx}
                                selected={selectedId === nom.id}
                                disabled={alreadyVotedToday}
                                showPercentage={showPercentages}
                                onSelect={togglePick}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Sticky Floating Frosted Bottom Ballot Dock (clears mobile bottom tab bar cleanly) */}
      <AnimatePresence>
        {!alreadyVotedToday && (
          <motion.div
            key="floating-ballot-dock"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: DURATIONS.view, ease: MAC_EASE }}
            className="fixed bottom-20 lg:bottom-5 left-1/2 z-40 w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2"
          >
            <div className="rounded-2xl lg:rounded-full border border-gold-400/35 bg-[#12121A]/88 backdrop-blur-2xl backdrop-saturate-150 px-4 sm:px-5 py-3 flex items-center justify-between gap-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_20px_50px_rgba(0,0,0,0.75)]">
            {!hasClaimedTicket ? (
              <>
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl lg:rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 shrink-0">
                    <Ticket className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-white">
                      Daily Vote Ticket Required
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      Claim today&apos;s MYT ticket to unlock your 1-of-5 ballot
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={claimingTicket}
                  onClick={handleClaimTicket}
                  className="btn-gold inline-flex items-center gap-2 rounded-full px-5 sm:px-6 py-2.5 sm:py-3 text-xs sm:text-sm shrink-0"
                >
                  {claimingTicket ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Ticket className="h-4 w-4" />
                  )}
                  Claim Daily Vote Ticket
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl lg:rounded-full bg-gold-500/15 border border-gold-400/40 font-mono text-sm font-extrabold tabular-nums text-gold-300 shrink-0">
                    {selectedCount}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-white tabular-nums">
                      {selectedCount}/{categories.length} Selected · 1 per category
                    </div>
                    <div className="text-[11px] font-mono text-zinc-400 truncate">
                      Ticket {todayTicket?.ticket_code} · Resets 00:00 MYT
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canVoteNow || submitting || selectedCount === 0}
                  onClick={handleCastBallot}
                  className="btn-gold inline-flex items-center gap-2 rounded-full px-5 sm:px-6 py-2.5 sm:py-3 text-xs sm:text-sm shrink-0"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Stamp className="h-4 w-4" />
                  )}
                  Cast Official Ballot
                </button>
              </>
            )}
          </div>
          </motion.div>
        )}
      </AnimatePresence>

      {todayBallot && (
        <VoteReceiptModal
          open={receiptOpen}
          onClose={() => setReceiptOpen(false)}
          ballot={todayBallot}
          ticketCode={todayTicket?.ticket_code}
          totalCategories={categories.length || 24}
          session={session}
          daesangCategories={daesangCategories}
          pickedNomineeByCategory={pickedNomineeByCategory}
        />
      )}
    </PageReveal>
  );
}
