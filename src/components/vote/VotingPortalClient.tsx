"use client";

import { useEffect, useMemo, useState } from "react";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  Clock,
  EyeOff,
  Loader2,
  Lock,
  Sparkles,
  Stamp,
  Ticket,
  Vote,
} from "lucide-react";
import { TIER_META } from "@/lib/constants";
import { AuthGateCard } from "@/components/AuthGateCard";
import { CountdownClock } from "@/components/CountdownClock";
import { CosmoNomineeCard } from "@/components/vote/CosmoNomineeCard";
import { VoteReceiptModal } from "@/components/vote/VoteReceiptModal";
import { cn } from "@/lib/utils";
import type {
  Category,
  CategoryTier,
  DailyBallot,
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
  const [showPercentages, setShowPercentages] = useState(false);
  const [todayMyt, setTodayMyt] = useState("");
  const [nextResetAt, setNextResetAt] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [nominees, setNominees] = useState<OfficialNominee[]>([]);
  const [todayBallot, setTodayBallot] = useState<DailyBallot | null>(null);
  const [picks, setPicks] = useState<Record<number, string>>({});

  const [submitting, setSubmitting] = useState(false);
  const [stampOverlay, setStampOverlay] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadBallotData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/vote/ballot");
      if (!res.ok) return;
      const data = await res.json();
      setEffectivePhase(data.effective_phase);
      setShowPercentages(Boolean(data.show_percentages));
      setTodayMyt(data.today_myt ?? "");
      setNextResetAt(data.next_reset_at ?? null);
      setCategories(data.categories ?? []);
      setNominees(data.nominees ?? []);
      setTodayBallot(data.today_ballot ?? null);

      if (Array.isArray(data.today_votes) && data.today_votes.length > 0) {
        const existingPicks: Record<number, string> = {};
        for (const v of data.today_votes) {
          existingPicks[v.category_id] = v.nominee_id;
        }
        setPicks(existingPicks);
      }
    } finally {
      setLoading(false);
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

  const isVotingOpen =
    effectivePhase === "PHASE_3_VOTING" || effectivePhase === "PHASE_4_BLIND";
  const isBlind = effectivePhase === "PHASE_4_BLIND";
  const alreadyVotedToday = Boolean(todayBallot);
  const selectedCount = Object.keys(picks).length;

  const togglePick = (categoryId: number, nomineeId: string) => {
    if (!isVotingOpen || alreadyVotedToday) return;
    setPicks((prev) => {
      if (prev[categoryId] === nomineeId) {
        const next = { ...prev };
        delete next[categoryId];
        return next;
      }
      return { ...prev, [categoryId]: nomineeId };
    });
  };

  const handleCastBallot = async () => {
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
      setStampOverlay(true);

      confetti({
        particleCount: 110,
        spread: 80,
        origin: { y: 0.7 },
        colors: ["#D4AF37", "#F5DF96", "#E2E8F0", "#FFFFFF"],
      });

      window.setTimeout(() => {
        setStampOverlay(false);
        setReceiptOpen(true);
      }, 1350);

      await loadBallotData();
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-28 text-slate-400 gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-gold-300" />
        <span>Loading MYWAV voting ballot...</span>
      </div>
    );
  }

  if (!isVotingOpen) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <div className="glass-card-gold rounded-3xl p-8 text-center space-y-4">
          <Lock className="mx-auto h-10 w-10 text-gold-300" />
          <h1 className="font-display text-2xl font-extrabold text-white">
            {effectivePhase === "PHASE_5_CEREMONY"
              ? "Voting Closed — The Ceremony Awaits!"
              : "Phase 2 Voting Has Not Opened Yet"}
          </h1>
          <p className="text-sm text-slate-300">
            {effectivePhase === "PHASE_5_CEREMONY"
              ? "All ballots have been sealed! Join the Malaysian WAV Community Discord stage for the live winner reveals."
              : "Admin-approved finalists per category will be unveiled as soon as Phase 2 Voting opens."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 pb-32 space-y-10">
      {/* Gold Stamp Confirmation Overlay */}
      <AnimatePresence>
        {stampOverlay && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 2.2, rotate: -18, opacity: 0 }}
              animate={{ scale: 1, rotate: -6, opacity: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 18 }}
              className="rounded-3xl border-4 border-gold-300 bg-[#0B0B13]/95 px-10 py-8 text-center shadow-[0_0_80px_rgba(212,175,55,0.65)]"
            >
              <Stamp className="mx-auto h-14 w-14 text-gold-300" />
              <div className="mt-3 font-display text-3xl font-extrabold tracking-widest text-gold-300">
                OFFICIAL BALLOT CAST
              </div>
              <div className="mt-1 font-mono text-xs text-slate-300">
                VERIFIED · MYWAV AWARDS 2026
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Voting Header */}
      <div className="glass-card-gold rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <img
              src="/logos/mywav-horizontal.png"
              alt="WAV Malaysia"
              className="h-8 sm:h-9 w-auto object-contain opacity-95"
            />
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.22em] text-gold-300">
              {isBlind ? (
                <>
                  <EyeOff className="h-4 w-4 text-fuchsia-300" />
                  <span className="text-fuchsia-300">
                    Phase 2 · Voting (Blind Finale)
                  </span>
                </>
              ) : (
                <>
                  <Vote className="h-4 w-4" />
                  <span>Phase 2 · Official Voting</span>
                </>
              )}
            </div>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
            Cast Your Daily Ballot
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl">
            Vote once per day (resets at 00:00 MYT) across admin-approved
            finalists in any subset of the 24 categories.{" "}
            {isBlind
              ? "Live percentages are hidden during the blind finale!"
              : "Skipping categories is allowed."}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
          <div className="rounded-2xl border border-white/10 bg-black/40 px-5 py-3.5 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
              <Clock className="h-3.5 w-3.5 text-gold-300" />
              Next Daily Reset (00:00 MYT)
            </div>
            <CountdownClock targetIso={nextResetAt} compact />
            <div className="text-[10px] font-mono text-slate-500">
              Ballot Date: {todayMyt}
            </div>
          </div>

          {alreadyVotedToday && todayBallot && (
            <button
              type="button"
              onClick={() => setReceiptOpen(true)}
              className="btn-gold inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-xs sm:text-sm"
            >
              <Ticket className="h-4 w-4" />
              View Today&apos;s Receipt
            </button>
          )}
        </div>
      </div>

      {alreadyVotedToday && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 px-5 py-4 text-sm text-emerald-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>
              Your official ballot for <strong>{todayMyt}</strong> is locked in!
              Come back after 00:00 MYT to vote again.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setReceiptOpen(true)}
            className="text-xs font-bold underline text-gold-300"
          >
            Open PNG Receipt
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-rose-400/40 bg-rose-500/10 px-5 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Categories & Nominee Cards Grouped by Tier */}
      <div className="space-y-12">
        {TIERS.map((tier) => {
          const tierMeta = TIER_META[tier];
          const tierCats = categories.filter((c) => c.tier === tier);

          return (
            <section key={tier} className="space-y-6">
              <div className="border-b border-white/10 pb-3 flex items-center justify-between">
                <span
                  className={cn(
                    "rounded-full border px-3.5 py-1 text-xs font-bold tracking-[0.18em]",
                    tierMeta.badgeClass
                  )}
                >
                  {tierMeta.label}
                </span>
                <span className="text-xs text-slate-400">
                  {tierMeta.subtitle}
                </span>
              </div>

              <div className="space-y-8">
                {tierCats.map((cat) => {
                  const catNominees = nomineesByCategory[cat.id] ?? [];
                  const selectedId = picks[cat.id];

                  return (
                    <div
                      key={cat.id}
                      className="glass-card rounded-3xl p-5 sm:p-6 space-y-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-gold-300">
                              #{String(cat.sort_order).padStart(2, "0")}
                            </span>
                            <span className="text-[11px] uppercase tracking-widest text-slate-500">
                              {cat.category_type}
                            </span>
                          </div>
                          <h2 className="font-display text-xl font-bold text-white mt-0.5">
                            {cat.name}
                          </h2>
                          <p className="text-xs text-slate-400">
                            {cat.description}
                          </p>
                        </div>

                        {selectedId && (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/40 bg-gold-500/15 px-3 py-1 text-xs font-semibold text-gold-300">
                            <Sparkles className="h-3.5 w-3.5" />
                            Selected
                          </span>
                        )}
                      </div>

                      {catNominees.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-white/15 py-8 text-center text-xs text-slate-500">
                          No official finalists promoted for this category yet.
                        </div>
                      ) : (
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                          {catNominees.map((nom, idx) => (
                            <CosmoNomineeCard
                              key={nom.id}
                              nominee={nom}
                              index={idx}
                              selected={selectedId === nom.id}
                              disabled={alreadyVotedToday}
                              showPercentage={showPercentages}
                              onSelect={() => togglePick(cat.id, nom.id)}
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

      {/* Sticky Bottom Ballot Action Bar */}
      {!alreadyVotedToday && (
        <div className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2">
          <div className="glass-card-gold rounded-2xl px-5 py-3.5 flex items-center justify-between gap-4 shadow-[0_20px_60px_rgba(0,0,0,0.75)]">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-500/20 border border-gold-400/40 font-mono text-sm font-extrabold text-gold-300">
                {selectedCount}
              </div>
              <div>
                <div className="text-sm font-bold text-white">
                  {selectedCount}/{categories.length} Selected
                </div>
                <div className="text-[11px] text-slate-400">
                  Skip any category or complete all 24
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={submitting || selectedCount === 0}
              onClick={handleCastBallot}
              className="btn-gold inline-flex items-center gap-2 rounded-xl px-6 py-3 text-xs sm:text-sm"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Stamp className="h-4 w-4" />
              )}
              Cast Official Ballot
            </button>
          </div>
        </div>
      )}

      {todayBallot && (
        <VoteReceiptModal
          open={receiptOpen}
          onClose={() => setReceiptOpen(false)}
          ballot={todayBallot}
          session={session}
          daesangCategories={daesangCategories}
          pickedNomineeByCategory={pickedNomineeByCategory}
        />
      )}
    </div>
  );
}
