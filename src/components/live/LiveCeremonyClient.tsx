"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Crown,
  List,
  Loader2,
  Maximize2,
  Minimize2,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { TIER_META } from "@/lib/constants";
import { CeremonyAudioEngine } from "@/lib/drumrollAudio";
import { cn, resolveAvatarUrl } from "@/lib/utils";
import type { Category, EventPhase, OfficialNominee } from "@/types/database";

interface LiveCategoryResult {
  category: Category;
  total_votes: number;
  nominees: Array<
    OfficialNominee & { vote_count: number; vote_percentage: number }
  >;
  winner:
    | (OfficialNominee & { vote_count: number; vote_percentage: number })
    | null;
}

type StageStep = 0 | 1 | 2 | 3;
// 0 = Category Intro, 1 = Nominees Showcase, 2 = Suspense Drumroll, 3 = Winner Reveal

export function LiveCeremonyClient() {
  const [loading, setLoading] = useState(true);
  const [effectivePhase, setEffectivePhase] = useState<EventPhase>(
    "PHASE_1_NOMINATION"
  );
  const [items, setItems] = useState<LiveCategoryResult[]>([]);
  const [catIndex, setCatIndex] = useState(0);
  const [stageStep, setStageStep] = useState<StageStep>(0);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<CeremonyAudioEngine | null>(null);

  useEffect(() => {
    audioRef.current = new CeremonyAudioEngine();
    return () => {
      audioRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/live/results");
        if (!res.ok) return;
        const data = await res.json();
        setEffectivePhase(data.effective_phase);
        setItems(data.categories ?? []);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const triggerWinnerBurst = useCallback(() => {
    const end = Date.now() + 1800;
    const frame = () => {
      confetti({
        particleCount: 5,
        angle: 60,
        spread: 60,
        origin: { x: 0, y: 0.7 },
        colors: ["#D4AF37", "#F5DF96", "#FFFFFF", "#E2E8F0"],
      });
      confetti({
        particleCount: 5,
        angle: 120,
        spread: 60,
        origin: { x: 1, y: 0.7 },
        colors: ["#D4AF37", "#F5DF96", "#FFFFFF", "#E2E8F0"],
      });
      if (Date.now() < end) requestAnimationFrame(frame);
    };
    frame();
  }, []);

  // Trigger audio/confetti cues when stageStep changes
  useEffect(() => {
    const engine = audioRef.current;
    if (!engine) return;

    if (stageStep === 0 || stageStep === 1) {
      engine.stopDrumroll();
      engine.playSpotlightCue();
    } else if (stageStep === 2) {
      engine.startDrumroll();
    } else if (stageStep === 3) {
      engine.playWinnerFanfare();
      triggerWinnerBurst();
    }
  }, [stageStep, catIndex, triggerWinnerBurst]);

  const goForward = useCallback(() => {
    if (items.length === 0) return;
    if (stageStep < 3) {
      setStageStep((prev) => (prev + 1) as StageStep);
    } else if (catIndex < items.length - 1) {
      setCatIndex((prev) => prev + 1);
      setStageStep(0);
    }
  }, [items.length, stageStep, catIndex]);

  const goBack = useCallback(() => {
    if (items.length === 0) return;
    if (stageStep > 0) {
      setStageStep((prev) => (prev - 1) as StageStep);
    } else if (catIndex > 0) {
      setCatIndex((prev) => prev - 1);
      setStageStep(3);
    }
  }, [items.length, stageStep, catIndex]);

  const toggleFullscreen = useCallback(async () => {
    if (!document.fullscreenElement) {
      await stageRef.current?.requestFullscreen().catch(() => undefined);
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => undefined);
      setIsFullscreen(false);
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioRef.current?.setMuted(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (drawerOpen && e.key !== "Escape" && e.key.toLowerCase() !== "g") {
        return;
      }
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        goForward();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goBack();
      } else if (e.key.toLowerCase() === "m") {
        toggleMute();
      } else if (e.key.toLowerCase() === "f") {
        void toggleFullscreen();
      } else if (e.key.toLowerCase() === "g") {
        setDrawerOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goForward, goBack, toggleMute, toggleFullscreen, drawerOpen]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-obsidian text-slate-300 gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-gold-300" />
        <span>Preparing MYWAV Ceremony Stage...</span>
      </div>
    );
  }

  const current = items[catIndex];
  if (!current) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-obsidian text-center p-6 space-y-4">
        <p className="text-slate-300">No award categories loaded.</p>
        <Link href="/admin" className="btn-gold rounded-xl px-5 py-2.5 text-sm">
          Back to Admin
        </Link>
      </div>
    );
  }

  const tierMeta = TIER_META[current.category.tier];
  const stepNames = [
    "1. Category Intro",
    "2. Nominees Showcase",
    "3. Suspense Drumroll",
    "4. Winner Reveal",
  ];

  return (
    <div
      ref={stageRef}
      className="relative flex min-h-screen w-full flex-col justify-between overflow-hidden bg-[#09090E] text-white select-none"
    >
      {/* Dramatic Stage Lighting */}
      <div className="pointer-events-none fixed inset-0">
        <div
          className={cn(
            "absolute inset-0 transition-opacity duration-700 bg-[radial-gradient(ellipse_at_top,rgba(212,175,55,0.18)_0%,transparent_60%)]",
            stageStep === 2 ? "opacity-100 animate-pulse" : "opacity-75"
          )}
        />
        {stageStep === 3 && (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(245,223,150,0.22)_0%,transparent_65%)]" />
        )}
      </div>

      {/* Top Presenter HUD */}
      <header className="relative z-20 flex items-center justify-between px-6 py-4 border-b border-white/10 bg-black/40 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-300 hover:text-white transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Admin
          </Link>
          <div className="flex items-center gap-2">
            <Crown className="h-5 w-5 text-gold-300" />
            <span className="font-display text-sm font-extrabold tracking-wider cosmo-holo-text">
              MYWAV AWARDS 2026 · LIVE STAGE
            </span>
          </div>
          {effectivePhase !== "PHASE_5_CEREMONY" && (
            <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Rehearsal Mode ({effectivePhase})
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline font-mono text-xs text-slate-400 mr-2">
            Award {catIndex + 1} / {items.length} · {stepNames[stageStep]}
          </span>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 transition"
            title="Jump to Category (G)"
          >
            <List className="h-3.5 w-3.5" />
            Categories
          </button>
          <button
            type="button"
            onClick={toggleMute}
            className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-200 hover:bg-white/10 transition"
            title="Mute / Unmute Audio (M)"
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-rose-300" />
            ) : (
              <Volume2 className="h-4 w-4 text-gold-300" />
            )}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-200 hover:bg-white/10 transition"
            title="Fullscreen (F)"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main 16:9 Stage Canvas */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-6 py-8">
        <AnimatePresence mode="wait">
          {stageStep === 0 && (
            <motion.div
              key={`intro-${current.category.id}`}
              initial={{ opacity: 0, scale: 0.94, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 1.04 }}
              transition={{ duration: 0.45 }}
              className="max-w-4xl text-center space-y-6"
            >
              <div
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-5 py-2 text-xs font-bold tracking-[0.25em]",
                  tierMeta.badgeClass
                )}
              >
                <Sparkles className="h-4 w-4" />
                {tierMeta.label}
              </div>

              <div className="font-mono text-sm font-bold tracking-[0.35em] text-slate-400">
                CATEGORY #{String(current.category.sort_order).padStart(2, "0")}
              </div>

              <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight cosmo-holo-text leading-tight">
                {current.category.name}
              </h1>

              <p className="mx-auto max-w-2xl text-lg text-slate-300">
                {current.category.description}
              </p>
            </motion.div>
          )}

          {stageStep === 1 && (
            <motion.div
              key={`nominees-${current.category.id}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="w-full max-w-6xl space-y-8 text-center"
            >
              <div className="space-y-1">
                <span className="text-xs font-bold uppercase tracking-[0.25em] text-gold-300">
                  Official Nominees
                </span>
                <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
                  {current.category.name}
                </h2>
              </div>

              {current.nominees.length === 0 ? (
                <p className="text-slate-400">
                  No official nominees shortlisted for this category.
                </p>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5 justify-center">
                  {current.nominees.map((nom, idx) => (
                    <motion.div
                      key={nom.id}
                      initial={{ opacity: 0, y: 28, scale: 0.92 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ delay: idx * 0.14, duration: 0.4 }}
                      className="glass-card-gold relative overflow-hidden rounded-2xl p-5 flex flex-col items-center text-center space-y-3"
                    >
                      <div className="pointer-events-none absolute inset-0 holo-sheen opacity-60" />
                      <span className="relative z-10 font-mono text-[10px] tracking-[0.2em] text-gold-300">
                        FINALIST #{idx + 1}
                      </span>
                      <img
                        src={resolveAvatarUrl(
                          nom.avatar_url,
                          nom.target_discord_id ?? nom.duo_member_1_id
                        )}
                        alt={nom.display_name}
                        className="relative z-10 h-24 w-24 rounded-2xl object-cover border-2 border-gold-400/50 shadow-[0_0_24px_rgba(212,175,55,0.28)]"
                      />
                      <div className="relative z-10 w-full">
                        <div className="font-display text-base font-bold text-white truncate">
                          {nom.display_name}
                        </div>
                        {nom.subtitle && (
                          <div className="text-xs text-slate-400 truncate">
                            {nom.subtitle}
                          </div>
                        )}
                      </div>
                      {nom.campaign_quote && (
                        <p className="relative z-10 text-[11px] italic text-gold-200/80 line-clamp-2">
                          &ldquo;{nom.campaign_quote}&rdquo;
                        </p>
                      )}
                    </motion.div>
                  ))}
                </div>
              )}
            </motion.div>
          )}

          {stageStep === 2 && (
            <motion.div
              key={`drumroll-${current.category.id}`}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.08 }}
              className="text-center space-y-6 max-w-3xl"
            >
              <motion.div
                animate={{ scale: [1, 1.08, 1], rotate: [0, 2, -2, 0] }}
                transition={{ repeat: Infinity, duration: 0.9 }}
                className="mx-auto flex h-28 w-28 items-center justify-center rounded-full border-2 border-gold-300/70 bg-gold-500/20 shadow-[0_0_80px_rgba(212,175,55,0.55)]"
              >
                <Crown className="h-14 w-14 text-gold-300" />
              </motion.div>

              <div className="font-mono text-sm font-bold uppercase tracking-[0.35em] text-gold-300 animate-pulse">
                And the MYWAV 2026 Winner Is...
              </div>

              <h2 className="font-display text-4xl sm:text-5xl font-extrabold text-white">
                {current.category.name}
              </h2>

              <p className="text-sm text-slate-400">
                Press <kbd className="rounded bg-white/10 px-2 py-0.5 text-gold-300">Space</kbd> or{" "}
                <kbd className="rounded bg-white/10 px-2 py-0.5 text-gold-300">→</kbd> to crown the winner!
              </p>
            </motion.div>
          )}

          {stageStep === 3 && (
            <motion.div
              key={`winner-${current.category.id}`}
              initial={{ opacity: 0, scale: 0.84 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: "spring", stiffness: 210, damping: 18 }}
              className="w-full max-w-3xl text-center space-y-6"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-gold-300/60 bg-gold-500/20 px-5 py-1.5 text-xs font-extrabold uppercase tracking-[0.28em] text-gold-200 shadow-[0_0_30px_rgba(212,175,55,0.35)]">
                <Crown className="h-4 w-4 text-gold-300" />
                MYWAV AWARDS 2026 WINNER
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-300">
                {current.category.name}
              </h2>

              {current.winner ? (
                <div className="glass-card-gold relative overflow-hidden rounded-3xl p-8 sm:p-10 shadow-[0_0_90px_rgba(212,175,55,0.35)]">
                  <div className="pointer-events-none absolute inset-0 holo-sheen opacity-90" />

                  <div className="relative z-10 flex flex-col items-center space-y-5">
                    {current.winner.nominee_type === "DUO" &&
                    current.winner.secondary_avatar_url ? (
                      <div className="flex items-center -space-x-5">
                        <img
                          src={resolveAvatarUrl(
                            current.winner.avatar_url,
                            current.winner.duo_member_1_id
                          )}
                          alt={current.winner.display_name}
                          className="h-32 w-32 rounded-3xl object-cover border-4 border-gold-300 shadow-[0_0_40px_rgba(212,175,55,0.5)]"
                        />
                        <img
                          src={resolveAvatarUrl(
                            current.winner.secondary_avatar_url,
                            current.winner.duo_member_2_id
                          )}
                          alt={current.winner.display_name}
                          className="h-32 w-32 rounded-3xl object-cover border-4 border-gold-300 shadow-[0_0_40px_rgba(212,175,55,0.5)]"
                        />
                      </div>
                    ) : (
                      <img
                        src={resolveAvatarUrl(
                          current.winner.avatar_url,
                          current.winner.target_discord_id ??
                            current.winner.duo_member_1_id
                        )}
                        alt={current.winner.display_name}
                        className="h-36 w-36 rounded-3xl object-cover border-4 border-gold-300 shadow-[0_0_45px_rgba(212,175,55,0.55)]"
                      />
                    )}

                    <div className="space-y-1">
                      <h3 className="font-display text-4xl sm:text-5xl font-extrabold cosmo-holo-text">
                        {current.winner.display_name}
                      </h3>
                      {current.winner.subtitle && (
                        <p className="text-base text-slate-300">
                          {current.winner.subtitle}
                        </p>
                      )}
                    </div>

                    {current.winner.campaign_quote && (
                      <p className="max-w-xl text-sm italic text-gold-200/90">
                        &ldquo;{current.winner.campaign_quote}&rdquo;
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
                      <div className="rounded-2xl border border-gold-400/40 bg-black/50 px-6 py-2.5">
                        <span className="text-xs text-slate-400 mr-2">
                          Vote Share
                        </span>
                        <span className="font-mono text-2xl font-extrabold text-gold-300">
                          {current.winner.vote_percentage.toFixed(1)}%
                        </span>
                      </div>
                      <div className="rounded-2xl border border-white/10 bg-black/50 px-5 py-2.5">
                        <span className="text-xs text-slate-400 mr-2">
                          Votes
                        </span>
                        <span className="font-mono text-xl font-bold text-white">
                          {current.winner.vote_count} / {current.total_votes}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="glass-card rounded-3xl p-10 text-slate-400">
                  No winner data available for this category.
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Bottom Presenter Control Bar */}
      <footer className="relative z-20 flex items-center justify-between px-6 py-4 border-t border-white/10 bg-black/50 backdrop-blur-md">
        <button
          type="button"
          onClick={goBack}
          disabled={catIndex === 0 && stageStep === 0}
          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-40 transition"
        >
          <ArrowLeft className="h-4 w-4" />
          Previous
        </button>

        <div className="hidden md:flex items-center gap-2 text-xs text-slate-400">
          <span>Controls:</span>
          <kbd className="rounded bg-white/10 px-2 py-0.5 text-slate-200">
            Space / →
          </kbd>
          <span>Next</span>
          <kbd className="rounded bg-white/10 px-2 py-0.5 text-slate-200">
            ←
          </kbd>
          <span>Back</span>
          <kbd className="rounded bg-white/10 px-2 py-0.5 text-slate-200">
            F
          </kbd>
          <span>Fullscreen</span>
          <kbd className="rounded bg-white/10 px-2 py-0.5 text-slate-200">
            M
          </kbd>
          <span>Mute</span>
        </div>

        <button
          type="button"
          onClick={goForward}
          disabled={catIndex === items.length - 1 && stageStep === 3}
          className="btn-gold inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm"
        >
          <span>
            {stageStep === 2
              ? "Reveal Winner!"
              : stageStep === 3
                ? "Next Category"
                : "Next Stage"}
          </span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </footer>

      {/* Category Jump Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-md bg-[#0E0E17] border-l border-white/15 p-5 overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-display text-base font-bold text-white">
                Jump to Award Category
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              {items.map((item, idx) => (
                <button
                  key={item.category.id}
                  type="button"
                  onClick={() => {
                    setCatIndex(idx);
                    setStageStep(0);
                    setDrawerOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition",
                    idx === catIndex
                      ? "border-gold-400/60 bg-gold-500/15 text-gold-200 font-semibold"
                      : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
                  )}
                >
                  <span className="truncate">
                    #{String(item.category.sort_order).padStart(2, "0")}{" "}
                    {item.category.name}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {item.total_votes} votes
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
