"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowDown,
  Award,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  EyeOff,
  FileImage,
  Flame,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Stamp,
  Ticket,
  Vote,
} from "lucide-react";
import { TIER_META, isSelfNominee } from "@/lib/constants";
import { DURATIONS, MAC_EASE, prefersReducedMotion } from "@/lib/motion";
import { formatMytDateTime } from "@/lib/time";
import { AuthGateCard } from "@/components/AuthGateCard";
import { CountdownClock } from "@/components/CountdownClock";
import { useTicketCheckin } from "@/components/checkin/TicketCheckinProvider";
import { PageReveal } from "@/components/motion/PageReveal";
import { SegmentedControl } from "@/components/motion/SegmentedControl";
import { FinalistCard } from "@/components/vote/FinalistCard";
import { VotingCertificateModal } from "@/components/vote/VotingCertificateModal";
import { cn } from "@/lib/utils";
import type {
  BallotWithVotes,
  Category,
  CategoryTier,
  EventPhase,
  OfficialNominee,
  SessionContextData,
  VoteTicketWallet,
} from "@/types/database";

interface VotingPortalClientProps {
  session: SessionContextData;
}

const TIERS: CategoryTier[] = ["TIER_1", "TIER_2", "TIER_3"];

export function VotingPortalClient({ session }: VotingPortalClientProps) {
  const {
    wallet: contextWallet,
    claimedToday: contextClaimedToday,
    effectiveStreak,
    openModal: openCheckinModal,
    syncWallet,
    refreshWallet,
  } = useTicketCheckin();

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
  const [localWallet, setLocalWallet] = useState<VoteTicketWallet | null>(null);
  const [localClaimedToday, setLocalClaimedToday] = useState(false);
  const [recentBallots, setRecentBallots] = useState<BallotWithVotes[]>([]);
  const [migrationNeeded, setMigrationNeeded] = useState(false);
  const [devOverrideActive, setDevOverrideActive] = useState(false);
  const [devMockMytDate, setDevMockMytDate] = useState<string | null>(null);
  const [ownerPreviewActive, setOwnerPreviewActive] = useState(false);
  const [realPhaseLabel, setRealPhaseLabel] = useState("Nomination Review");
  const [resettingDevSandbox, setResettingDevSandbox] = useState(false);
  const [picks, setPicks] = useState<Record<number, string>>({});

  const [tierFilter, setTierFilter] = useState<CategoryTier | "ALL">("ALL");
  const [unvotedOnly, setUnvotedOnly] = useState(false);
  const [showMissingBar, setShowMissingBar] = useState(false);
  const [showBallotHistory, setShowBallotHistory] = useState(false);
  const [highlightedCatId, setHighlightedCatId] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [stampOverlay, setStampOverlay] = useState(false);
  const [certificateOpen, setCertificateOpen] = useState(false);
  const [activeCertificateBallotId, setActiveCertificateBallotId] = useState<
    string | null
  >(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const stampTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (stampTimerRef.current !== null) {
        window.clearTimeout(stampTimerRef.current);
      }
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const loadBallotData = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setLoading(true);
      }
      try {
        const res = await fetch("/api/vote/ballot", { cache: "no-store" });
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
        setLocalWallet(data.wallet ?? null);
        setLocalClaimedToday(Boolean(data.claimed_today));
        setRecentBallots(
          Array.isArray(data.recent_ballots) ? data.recent_ballots : []
        );
        setMigrationNeeded(Boolean(data.migration_needed));
        setDevOverrideActive(Boolean(data.dev_override_active));
        setDevMockMytDate(
          typeof data.dev_mock_myt_date === "string"
            ? data.dev_mock_myt_date
            : null
        );
        setOwnerPreviewActive(Boolean(data.owner_preview_active));
        if (typeof data.real_phase_label === "string") {
          setRealPhaseLabel(data.real_phase_label);
        }
        if (data.wallet) {
          syncWallet(data.wallet);
        }
      } finally {
        if (!options?.silent) {
          setLoading(false);
        }
      }
    },
    [syncWallet]
  );

  useEffect(() => {
    void loadBallotData();
  }, [loadBallotData]);

  // Prefer freshest wallet state between context (from header/modal check-in) and local fetch
  const effectiveWallet = contextWallet ?? localWallet;
  const claimedToday = contextClaimedToday || localClaimedToday;
  const availableTickets = effectiveWallet?.available_tickets ?? 0;
  const hasTicketToSubmit = availableTickets >= 1;

  const nomineesByCategory = useMemo(() => {
    const map: Record<number, OfficialNominee[]> = {};
    for (const n of nominees) {
      if (!map[n.category_id]) map[n.category_id] = [];
      map[n.category_id].push(n);
    }
    return map;
  }, [nominees]);

  const nomineeById = useMemo(() => {
    const map = new Map<string, OfficialNominee>();
    for (const n of nominees) {
      map.set(n.id, n);
    }
    return map;
  }, [nominees]);

  const catById = useMemo(() => {
    const map = new Map<number, Category>();
    for (const c of categories) {
      map.set(c.id, c);
    }
    return map;
  }, [categories]);

  const missingCategories = useMemo(
    () => categories.filter((c) => !picks[c.id]),
    [categories, picks]
  );

  const selectedCount = categories.length - missingCategories.length;
  const allCategoriesSelected =
    categories.length > 0 && missingCategories.length === 0;
  const progressPct =
    categories.length > 0
      ? Math.round((selectedCount / categories.length) * 100)
      : 0;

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

  const handleSelfBlocked = useCallback(
    (categoryId: number, nominee: OfficialNominee) => {
      const catName = catById.get(categoryId)?.name ?? `Category #${categoryId}`;
      const isDuo = nominee.nominee_type === "DUO";
      setErrorMsg(
        isDuo
          ? `You cannot vote for a duo that includes yourself in "${catName}" — please vote for another duo.`
          : `You cannot vote for yourself in "${catName}" — please choose another nominee.`
      );
    },
    [catById]
  );

  const togglePick = useCallback(
    (categoryId: number, nomineeId: string) => {
      if (!isVotingLive) return;
      const nom = nomineeById.get(nomineeId);
      if (nom && isSelfNominee(nom, session.discordId)) {
        handleSelfBlocked(categoryId, nom);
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
    [isVotingLive, nomineeById, session.discordId, handleSelfBlocked]
  );

  const jumpToCategory = useCallback((categoryId: number) => {
    setTierFilter("ALL");
    setUnvotedOnly(false);
    setHighlightedCatId(categoryId);

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedCatId(null);
      highlightTimerRef.current = null;
    }, 2200);

    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        const el = document.getElementById(`category-${categoryId}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 60);
    });
  }, []);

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

  const handleCastBallot = async () => {
    if (!hasTicketToSubmit) {
      setErrorMsg(
        claimedToday
          ? "You have 0 Vote Tickets remaining. Come back after 00:00 MYT for your next daily check-in!"
          : "You need at least 1 Vote Ticket to submit a ballot. Claim today's check-in ticket first!"
      );
      if (!claimedToday) openCheckinModal();
      return;
    }

    if (!allCategoriesSelected) {
      setShowMissingBar(true);
      const firstMissing = missingCategories[0];
      setErrorMsg(
        `All ${categories.length} categories are mandatory! ${missingCategories.length} categor${missingCategories.length === 1 ? "y is" : "ies are"} still unvoted.`
      );
      if (firstMissing) {
        jumpToCategory(firstMissing.id);
      }
      return;
    }

    for (const [catIdStr, nomId] of Object.entries(picks)) {
      const catId = Number(catIdStr);
      const nom = nomineeById.get(nomId);
      if (nom && isSelfNominee(nom, session.discordId)) {
        handleSelfBlocked(catId, nom);
        jumpToCategory(catId);
        return;
      }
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
        if (
          json.code === "INCOMPLETE_BALLOT" &&
          Array.isArray(json.missing_categories) &&
          json.missing_categories.length > 0
        ) {
          setShowMissingBar(true);
          jumpToCategory(json.missing_categories[0].id);
        } else if (
          json.code === "SELF_VOTE_FORBIDDEN" &&
          typeof json.category_id === "number"
        ) {
          jumpToCategory(json.category_id);
        }
        return;
      }

      const createdBallot = json.ballot as BallotWithVotes;
      setRecentBallots((prev) => [createdBallot, ...prev]);
      setActiveCertificateBallotId(createdBallot.id);

      if (json.wallet) {
        setLocalWallet(json.wallet);
        syncWallet(json.wallet);
      }
      void refreshWallet();

      // Clear selections immediately so user can cast another ballot if they hold extra tickets
      setPicks({});
      setUnvotedOnly(false);
      setShowMissingBar(false);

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
        setCertificateOpen(true);
        stampTimerRef.current = null;
      }, 750);

      void loadBallotData({ silent: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickFillAll = () => {
    if (!devOverrideActive) return;
    setErrorMsg(null);
    setPicks((prev) => {
      const next = { ...prev };
      for (const cat of categories) {
        if (!next[cat.id]) {
          const list = nomineesByCategory[cat.id] ?? [];
          const eligibleChoice = list.find(
            (n) => !isSelfNominee(n, session.discordId)
          );
          if (eligibleChoice) {
            next[cat.id] = eligibleChoice.id;
          }
        }
      }
      return next;
    });
  };

  const handleResetDevSandbox = async () => {
    if (!devOverrideActive) return;
    setResettingDevSandbox(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/vote/ticket", { method: "DELETE" });
      if (res.ok) {
        setPicks({});
        setRecentBallots([]);
        await Promise.all([loadBallotData({ silent: true }), refreshWallet()]);
      }
    } finally {
      setResettingDevSandbox(false);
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
                When the 7-Day Voting Phase Deploys:
              </div>
              <ul className="list-disc pl-4 space-y-1 text-zinc-400">
                <li>
                  Check in daily (resets{" "}
                  <strong className="text-zinc-200">00:00 MYT / UTC+8</strong>)
                  to earn <strong className="text-zinc-200">+1 Vote Ticket</strong>{" "}
                  plus consecutive streak bonuses (Day 3: +1, Day 5: +1, Day 7:
                  +2).
                </li>
                <li>
                  Spend <strong className="text-zinc-200">1 Ticket</strong> per
                  complete ballot:{" "}
                  <strong className="text-zinc-200">
                    1 out of 5 finalists across all 24 mandatory categories
                  </strong>
                  .
                </li>
                <li>
                  Receive a downloadable{" "}
                  <strong className="text-zinc-200">
                    Official Voting Certificate (PNG)
                  </strong>{" "}
                  immediately after every ballot.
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
            {isCeremony && recentBallots.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveCertificateBallotId(recentBallots[0].id);
                  setCertificateOpen(true);
                }}
                className="btn-glass inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs sm:text-sm font-semibold"
              >
                <FileImage className="h-4 w-4 text-gold-300" />
                Download My Voting Certificates ({recentBallots.length})
              </button>
            )}
          </div>

          {!isCeremony && votingDeployed === false && (
            <p className="text-[11px] font-mono text-zinc-500">
              Malaysian WAV Community · Awaiting Admin Voting Deployment
            </p>
          )}
        </div>

        {recentBallots.length > 0 && (
          <VotingCertificateModal
            open={certificateOpen}
            onClose={() => setCertificateOpen(false)}
            ballots={recentBallots}
            activeBallotId={activeCertificateBallotId}
            onSelectBallot={setActiveCertificateBallotId}
            categories={categories}
            nominees={nominees}
            session={session}
          />
        )}
      </div>
    );
  }

  return (
    <PageReveal className="mx-auto max-w-[1380px] px-4 py-8 sm:py-10 pb-44 lg:pb-36 space-y-6">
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
              setCertificateOpen(true);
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
                24/24 CATEGORIES · MYWAV AWARDS 2026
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
            Cast Your 24-Category Ballot
          </h1>
          <p className="text-xs sm:text-sm text-zinc-300 max-w-2xl leading-relaxed">
            <strong className="text-white">
              1 Vote Ticket = 1 complete 24-category ballot.
            </strong>{" "}
            Select strictly <strong className="text-gold-200">1 of 5</strong>{" "}
            deployed finalists in{" "}
            <strong className="text-white">
              every one of the {categories.length || 24} mandatory categories
            </strong>
            .{" "}
            {isBlind
              ? "Live percentages are hidden during the blind finale!"
              : "Tickets carry over across the 7-day voting phase until spent."}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
          <div className="rounded-2xl border border-white/[0.1] bg-white/[0.04] px-4 py-3.5 space-y-1.5 min-w-[215px]">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
              <Clock className="h-3.5 w-3.5 text-gold-300" />
              Daily Check-in Reset (00:00 MYT)
            </div>
            <CountdownClock targetIso={nextResetAt} compact />
            <div className="text-[10px] font-mono tabular-nums text-zinc-500">
              MYT Date: {todayMyt}
            </div>
          </div>

          {recentBallots.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveCertificateBallotId(recentBallots[0].id);
                setCertificateOpen(true);
              }}
              className="btn-gold inline-flex items-center justify-center gap-2 rounded-full px-5 py-3.5 text-xs sm:text-sm"
            >
              <FileImage className="h-4 w-4" />
              Certificates ({recentBallots.length})
            </button>
          )}
        </div>
      </div>

      {ownerPreviewActive && !devOverrideActive && (
        <div className="rounded-2xl border border-indigo-400/35 bg-indigo-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-indigo-100">
            <strong className="font-mono uppercase tracking-[0.1em] text-gold-300 mr-2">
              Owner Voting Preview Active
            </strong>
            Public sees Closed ({realPhaseLabel}) · Using real approved Top 5
            eligible finalists &amp; live DB (resettable in{" "}
            <Link
              href="/admin/audit"
              className="underline text-gold-200 hover:text-gold-100"
            >
              /admin/audit
            </Link>
            ).
          </span>
        </div>
      )}

      {devOverrideActive && (
        <div className="rounded-2xl border border-indigo-400/40 bg-indigo-500/12 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <div className="font-mono font-bold uppercase tracking-[0.12em] text-indigo-200">
              Local Dev Override Active · Sandbox Mode (No Live DB Writes)
            </div>
            <div className="text-[11px] text-indigo-200/80">
              Voting phase forced locally · Active MYT Date:{" "}
              <code className="font-mono font-bold text-white">{todayMyt}</code>
              {devMockMytDate ? " (DEV_MOCK_MYT_DATE)" : " (Live MYT Clock)"}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleQuickFillAll}
              className="btn-glass inline-flex items-center gap-1.5 rounded-full border-indigo-300/35 bg-indigo-500/20 px-3.5 py-1.5 text-xs font-semibold text-indigo-100 hover:bg-indigo-500/30"
            >
              <Sparkles className="h-3.5 w-3.5 text-gold-300" />
              Quick-Fill All 24 Picks
            </button>
            <button
              type="button"
              disabled={resettingDevSandbox}
              onClick={handleResetDevSandbox}
              className="btn-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-zinc-200"
            >
              {resettingDevSandbox ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              Reset Dev Sandbox
            </button>
          </div>
        </div>
      )}

      {migrationNeeded && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
          <span>
            Run{" "}
            <code className="rounded-lg bg-black/35 px-1.5 py-0.5 font-mono text-xs text-gold-200">
              supabase/migrations/2026_checkin_streak_wallet_and_full_ballot.sql
            </code>{" "}
            in Supabase SQL Editor to enable check-in streaks, ticket wallets,
            and full 24-category atomic ballots.
          </span>
        </div>
      )}

      {/* Ticket Wallet & Daily Check-in Status Banner */}
      <div
        className={cn(
          "rounded-2xl border p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 backdrop-blur-xl",
          hasTicketToSubmit
            ? "border-gold-400/40 bg-gradient-to-r from-gold-500/14 via-white/[0.04] to-white/[0.02] shadow-[inset_0_1px_0_rgba(245,223,150,0.16)]"
            : "border-amber-400/35 bg-gradient-to-r from-amber-500/12 via-white/[0.03] to-white/[0.02]"
        )}
      >
        <div className="flex items-start gap-3.5">
          <div
            className={cn(
              "flex h-11 w-11 items-center justify-center rounded-2xl border shrink-0",
              hasTicketToSubmit
                ? "border-gold-400/45 bg-gold-500/15 text-gold-300"
                : "border-amber-400/45 bg-amber-500/15 text-amber-300"
            )}
          >
            <Ticket className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-base sm:text-lg font-bold text-white">
                Ticket Wallet:{" "}
                <span className="font-mono text-gold-300">
                  {availableTickets}
                </span>{" "}
                {availableTickets === 1 ? "Ticket" : "Tickets"} Available
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.05] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                <Flame className="h-3 w-3 text-amber-400" />
                {effectiveStreak}d Streak
              </span>
              {claimedToday ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/12 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Today Claimed
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-gold-400/45 bg-gold-500/20 px-2.5 py-0.5 text-[10px] font-bold text-gold-200">
                  Daily Ticket Unclaimed
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              {hasTicketToSubmit
                ? `You have ${availableTickets} Vote Ticket${availableTickets === 1 ? "" : "s"} ready. Complete all ${categories.length || 24} categories below to cast a ballot (consumes 1 ticket).`
                : claimedToday
                  ? "You have spent all available tickets for now. Return after 00:00 MYT to claim tomorrow's Daily Check-in Ticket!"
                  : "Claim today's Daily Check-in Ticket (+streak bonuses on Days 3, 5 & 7) before submitting your 24-category ballot."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openCheckinModal}
            className={cn(
              "inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs sm:text-sm font-semibold",
              !claimedToday ? "btn-gold" : "btn-glass"
            )}
          >
            <Bell className="h-4 w-4" />
            {!claimedToday
              ? "Claim Today's Check-in Ticket"
              : "Open Ticket Inbox & Streak"}
          </button>
        </div>
      </div>

      {/* Recent Ballots & Official Voting Certificates Strip */}
      {recentBallots.length > 0 && (
        <div className="panel-card rounded-2xl p-4 space-y-3">
          <button
            type="button"
            onClick={() => setShowBallotHistory((prev) => !prev)}
            className="flex w-full items-center justify-between gap-3 text-left"
          >
            <div className="flex items-center gap-2.5">
              <FileImage className="h-4 w-4 text-gold-300 shrink-0" />
              <div>
                <div className="text-xs sm:text-sm font-bold text-white">
                  Your Submitted Ballots &amp; Official Voting Certificates (
                  {recentBallots.length})
                </div>
                <div className="text-[11px] text-zinc-400">
                  Download high-resolution PNG certificates for any completed
                  ballot.
                </div>
              </div>
            </div>
            <span className="btn-glass inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold shrink-0">
              {showBallotHistory ? (
                <>
                  Hide <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  View Ballots <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </span>
          </button>

          <AnimatePresence>
            {showBallotHistory && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: DURATIONS.fast, ease: MAC_EASE }}
                className="overflow-hidden"
              >
                <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-white/[0.02] mt-1">
                  {recentBallots.map((b, idx) => (
                    <div
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                        <span className="rounded-full border border-gold-400/35 bg-gold-500/12 px-2.5 py-0.5 font-mono text-[10px] font-bold text-gold-200">
                          Ballot #{b.ballot_number ?? recentBallots.length - idx}
                        </span>
                        <code className="font-mono text-xs font-bold text-white">
                          {b.receipt_code}
                        </code>
                        <span className="text-[11px] text-zinc-400">
                          {formatMytDateTime(b.created_at)}
                        </span>
                        <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                          {b.categories_voted}/{categories.length || 24} Cats
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveCertificateBallotId(b.id);
                          setCertificateOpen(true);
                        }}
                        className="btn-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-semibold text-gold-200 hover:border-gold-400/40"
                      >
                        <FileImage className="h-3.5 w-3.5 text-gold-300" />
                        Download Voting Certificate
                      </button>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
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

      {/* Mandatory 24-Category Progress & Quick-Jump Toolbar */}
      <div className="segmented-track rounded-2xl p-3 space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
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

            <div className="hidden sm:block h-4 w-px bg-white/[0.1] mx-1" />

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
              Unvoted Only ({missingCategories.length})
            </button>

            {missingCategories.length > 0 && (
              <button
                type="button"
                onClick={() => setShowMissingBar((prev) => !prev)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold pressable",
                  showMissingBar
                    ? "border-amber-400/45 bg-amber-500/20 text-amber-200"
                    : "border-amber-400/25 bg-amber-500/10 text-amber-300 hover:bg-amber-500/18"
                )}
              >
                <Compass className="h-3.5 w-3.5" />
                <span>Missing ({missingCategories.length})</span>
                {showMissingBar ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 px-2 font-mono text-xs tabular-nums">
            <div className="w-28 h-2 overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className={cn(
                  "h-full origin-left rounded-full transition-transform duration-200",
                  allCategoriesSelected
                    ? "bg-emerald-400"
                    : "bg-gradient-to-r from-gold-400 to-amber-200"
                )}
                style={{ transform: `scaleX(${progressPct / 100})` }}
              />
            </div>
            <span
              className={cn(
                "font-semibold whitespace-nowrap",
                allCategoriesSelected ? "text-emerald-300" : "text-zinc-300"
              )}
            >
              <strong
                className={
                  allCategoriesSelected ? "text-emerald-300" : "text-gold-300"
                }
              >
                {selectedCount}
              </strong>{" "}
              / {categories.length} categories selected
            </span>
          </div>
        </div>

        {/* Quick-Jump Missing Categories Chip Bar */}
        <AnimatePresence>
          {showMissingBar && missingCategories.length > 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: DURATIONS.micro, ease: MAC_EASE }}
              className="overflow-hidden border-t border-white/[0.07] pt-2.5"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-200/90 mb-1.5">
                Quick-Jump to Unvoted Mandatory Categories:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {missingCategories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => jumpToCategory(c.id)}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20 pressable"
                  >
                    <span className="font-mono font-bold text-gold-300">
                      #{String(c.sort_order).padStart(2, "0")}
                    </span>
                    <span className="max-w-[160px] truncate">{c.name}</span>
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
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
                    const isHighlighted = highlightedCatId === cat.id;

                    return (
                      <div
                        key={cat.id}
                        id={`category-${cat.id}`}
                        className={cn(
                          "panel-card scroll-mt-24 rounded-3xl p-4 sm:p-6 space-y-4 transition-all duration-300",
                          selectedId && "border-gold-400/35",
                          isHighlighted &&
                            "ring-2 ring-amber-400 border-amber-400 shadow-[0_0_32px_rgba(245,158,11,0.28)]"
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
                              <span className="rounded-full border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                                Mandatory
                              </span>
                            </div>
                            <h2 className="font-display text-lg sm:text-xl font-bold text-white mt-1.5">
                              {cat.name}
                            </h2>
                            <p className="text-xs text-zinc-400">
                              {cat.description}
                            </p>
                          </div>

                          {selectedId ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/40 bg-gold-500/15 px-3 py-1 text-xs font-semibold text-gold-300">
                              <Sparkles className="h-3.5 w-3.5" />
                              Selected (1/1)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-200">
                              Unvoted
                            </span>
                          )}
                        </div>

                        {catNominees.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-white/[0.12] py-8 text-center text-xs text-zinc-500">
                            No admin-approved finalists published for this
                            category yet.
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
                                disabled={false}
                                isSelf={isSelfNominee(nom, session.discordId)}
                                showPercentage={showPercentages}
                                onSelect={togglePick}
                                onSelfBlocked={handleSelfBlocked}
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

      {/* Sticky Floating Frosted Bottom Ballot Dock */}
      <motion.div
        key="floating-ballot-dock"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: DURATIONS.view, ease: MAC_EASE }}
        className="fixed bottom-20 lg:bottom-5 left-1/2 z-40 w-[calc(100%-2rem)] max-w-4xl -translate-x-1/2"
      >
        <div className="rounded-2xl lg:rounded-full border border-gold-400/35 bg-[#12121A]/90 backdrop-blur-2xl backdrop-saturate-150 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_20px_50px_rgba(0,0,0,0.75)]">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-xl lg:rounded-full border font-mono text-xs sm:text-sm font-extrabold tabular-nums shrink-0",
                allCategoriesSelected
                  ? "bg-emerald-500/15 border-emerald-400/45 text-emerald-300"
                  : "bg-gold-500/15 border-gold-400/40 text-gold-300"
              )}
            >
              {selectedCount}/{categories.length || 24}
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-white tabular-nums">
                {allCategoriesSelected
                  ? "All 24 Categories Selected · Ready to Submit!"
                  : `${missingCategories.length} Mandatory Categor${missingCategories.length === 1 ? "y" : "ies"} Remaining`}
              </div>
              <div className="text-[11px] font-mono text-zinc-400 truncate">
                {hasTicketToSubmit
                  ? `${availableTickets} Ticket${availableTickets === 1 ? "" : "s"} in wallet · 1 Ticket per full ballot`
                  : claimedToday
                    ? "0 Tickets left · Next check-in at 00:00 MYT"
                    : "Claim today's Daily Check-in Ticket to submit"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {missingCategories.length > 0 && (
              <button
                type="button"
                onClick={() => jumpToCategory(missingCategories[0].id)}
                className="btn-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-2.5 text-xs font-semibold text-amber-200"
              >
                <ArrowDown className="h-3.5 w-3.5 text-amber-300" />
                <span className="hidden sm:inline">Next Unvoted</span>
                <span className="font-mono text-gold-300">
                  #{String(missingCategories[0].sort_order).padStart(2, "0")}
                </span>
              </button>
            )}

            {!hasTicketToSubmit && !claimedToday ? (
              <button
                type="button"
                onClick={openCheckinModal}
                className="btn-gold inline-flex items-center gap-2 rounded-full px-5 sm:px-6 py-2.5 sm:py-3 text-xs sm:text-sm shrink-0"
              >
                <Ticket className="h-4 w-4" />
                Claim Ticket
              </button>
            ) : (
              <button
                type="button"
                disabled={
                  !allCategoriesSelected || !hasTicketToSubmit || submitting
                }
                onClick={handleCastBallot}
                title={
                  !allCategoriesSelected
                    ? `Select all ${categories.length || 24} categories first`
                    : !hasTicketToSubmit
                      ? "You need at least 1 Vote Ticket"
                      : "Submit complete 24-category ballot (uses 1 ticket)"
                }
                className="btn-gold inline-flex items-center gap-2 rounded-full px-5 sm:px-6 py-2.5 sm:py-3 text-xs sm:text-sm shrink-0"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Stamp className="h-4 w-4" />
                )}
                Cast Full Ballot (1 Ticket)
              </button>
            )}
          </div>
        </div>
      </motion.div>

      <VotingCertificateModal
        open={certificateOpen}
        onClose={() => setCertificateOpen(false)}
        ballots={recentBallots}
        activeBallotId={activeCertificateBallotId}
        onSelectBallot={setActiveCertificateBallotId}
        categories={categories}
        nominees={nominees}
        session={session}
      />
    </PageReveal>
  );
}
