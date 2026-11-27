"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardCheck,
  Copy,
  Drum,
  Eye,
  EyeOff,
  List,
  Loader2,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { TIER_META } from "@/lib/constants";
import { CeremonyAudioEngine } from "@/lib/drumrollAudio";
import { DURATIONS, MAC_EASE, prefersReducedMotion } from "@/lib/motion";
import { MemberAvatar } from "@/components/MemberAvatar";
import { SegmentedControl } from "@/components/motion/SegmentedControl";
import { cn } from "@/lib/utils";
import type {
  Category,
  CategoryTier,
  EventPhase,
  OfficialNominee,
} from "@/types/database";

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

  // VC / Stage Hosting enhancements
  const [tierFilter, setTierFilter] = useState<CategoryTier | "ALL">("ALL");
  const [showHostCue, setShowHostCue] = useState(true);
  const [cleanMode, setCleanMode] = useState(false);
  const [revealedIds, setRevealedIds] = useState<number[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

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
    if (prefersReducedMotion()) return;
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

  // Track revealed categories & play audio cues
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
      const catId = items[catIndex]?.category.id;
      if (catId) {
        setRevealedIds((prev) =>
          prev.includes(catId) ? prev : [...prev, catId]
        );
      }
    }
  }, [stageStep, catIndex, items, triggerWinnerBurst]);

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
      } else if (e.key.toLowerCase() === "d") {
        setStageStep(2);
      } else if (e.key.toLowerCase() === "r") {
        setStageStep(3);
      } else if (e.key.toLowerCase() === "h") {
        setShowHostCue((prev) => !prev);
      } else if (e.key.toLowerCase() === "c") {
        setCleanMode((prev) => !prev);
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

  const filteredItems = useMemo(() => {
    if (tierFilter === "ALL") return items;
    return items.filter((item) => item.category.tier === tierFilter);
  }, [items, tierFilter]);

  const indexByCategoryId = useMemo(() => {
    const map = new Map<number, number>();
    items.forEach((item, idx) => map.set(item.category.id, idx));
    return map;
  }, [items]);

  // Preload current category's finalist avatars so Step 1 & Step 3 reveal with zero decode flicker
  useEffect(() => {
    const currentItem = items[catIndex];
    if (!currentItem || typeof window === "undefined") return;
    for (const nom of currentItem.nominees) {
      if (nom.avatar_url) {
        const img = new window.Image();
        img.src = nom.avatar_url;
      }
      if (nom.secondary_avatar_url) {
        const img2 = new window.Image();
        img2.src = nom.secondary_avatar_url;
      }
    }
  }, [catIndex, items]);

  const copyWinnerRecap = async (item: LiveCategoryResult) => {
    if (!item.winner) return;
    const tierShort = TIER_META[item.category.tier].shortName;
    const handle = item.winner.subtitle ? ` (${item.winner.subtitle})` : "";
    const text = [
      `🏆 **MYWAV AWARDS 2026 — ${tierShort.toUpperCase()} WINNER**`,
      `**Category #${item.category.sort_order}:** ${item.category.name}`,
      `👑 **Winner:** ${item.winner.display_name}${handle}`,
      `📊 **Vote Share:** ${item.winner.vote_percentage.toFixed(1)}% (${item.winner.vote_count}/${item.total_votes} votes)`,
    ].join("\n");

    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedId(String(item.category.id));
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const copyAllRevealedRecap = async () => {
    const revealedList = items.filter(
      (i) => revealedIds.includes(i.category.id) && i.winner
    );
    const targetList =
      revealedList.length > 0
        ? revealedList
        : items.filter((i) => i.winner !== null);

    if (targetList.length === 0) return;

    const lines = [
      "✨ **MYWAV AWARDS 2026 — OFFICIAL WINNERS RECAP** ✨",
      "_Malaysian WAV Community_",
      "",
      ...targetList.map((item) => {
        const tierShort = TIER_META[item.category.tier].shortName;
        const handle = item.winner?.subtitle ? ` (${item.winner.subtitle})` : "";
        return `• **[${tierShort}] ${item.category.name}** — 🏆 **${item.winner?.display_name}**${handle} (${item.winner?.vote_percentage.toFixed(1)}%)`;
      }),
    ];

    await navigator.clipboard.writeText(lines.join("\n")).catch(() => undefined);
    setCopiedId("all");
    window.setTimeout(() => setCopiedId(null), 2200);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-obsidian text-zinc-300 gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-gold-300" />
        <span>Preparing MYWAV Ceremony Stage...</span>
      </div>
    );
  }

  const current = items[catIndex];
  if (!current) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-obsidian text-center p-6 space-y-4">
        <p className="text-zinc-300">No award categories loaded.</p>
        <Link href="/admin" className="btn-gold rounded-full px-6 py-2.5 text-sm">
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

  // Context-aware Host Cue / MC Prompt (hidden when Clean Broadcast Mode is active)
  const hostCueText = (() => {
    if (stageStep === 0) {
      return `Welcome VC/Stage to Category #${current.category.sort_order} (${tierMeta.shortName}). Read "${current.category.name}" and ask chat for early predictions before revealing finalists.`;
    }
    if (stageStep === 1) {
      return `Introduce all ${current.nominees.length} finalists one by one. Read their campaign quotes aloud and build hype before hitting Drumroll (D).`;
    }
    if (stageStep === 2) {
      return `Hold the drumroll for 3–5 seconds while reading the category tension line. Hit Space or Reveal Winner (R) when ready!`;
    }
    if (current.winner) {
      return `Announce "${current.winner.display_name}" (${current.winner.vote_percentage.toFixed(1)}% share, ${current.winner.vote_count}/${current.total_votes} votes). Invite them on stage or copy recap to Discord!`;
    }
    return "No votes recorded for this category yet.";
  })();

  return (
    <div
      ref={stageRef}
      className="relative flex min-h-screen w-full flex-col justify-between overflow-hidden bg-[#0B0B0F] text-white select-none"
    >
      {/* Dramatic Stage Lighting */}
      <div className="pointer-events-none fixed inset-0">
        <div
          className={cn(
            "absolute inset-0 transition-opacity duration-200 bg-[radial-gradient(ellipse_at_top,rgba(212,175,55,0.16)_0%,transparent_60%)]",
            stageStep === 2 ? "opacity-100" : "opacity-75"
          )}
        />
        {stageStep === 3 && (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(245,223,150,0.18)_0%,transparent_65%)]" />
        )}
      </div>

      {/* Top Presenter HUD */}
      {!cleanMode ? (
        <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-white/[0.08] bg-[#09090D]/75 backdrop-blur-xl backdrop-saturate-150">
          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="btn-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Admin
            </Link>
            <div className="flex items-center gap-3">
              <img
                src="/logos/mywav-horizontal-alt.png"
                alt="MYWAV Stage Brand Lockup"
                className="h-6 sm:h-7 w-auto object-contain"
              />
              <div className="hidden sm:flex flex-col leading-tight border-l border-white/[0.12] pl-3">
                <span className="font-display text-xs font-extrabold tracking-wider awards-shimmer-text">
                  MYWAV AWARDS 2026 · LIVE STAGE
                </span>
                <span className="text-[10px] uppercase tracking-[0.18em] text-zinc-400">
                  Malaysian WAV Community
                </span>
              </div>
            </div>
            {effectivePhase !== "PHASE_5_CEREMONY" && (
              <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                Rehearsal Mode
              </span>
            )}
          </div>

          {/* Quick Tier Filter + HUD Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden lg:flex items-center rounded-full border border-white/[0.08] bg-white/[0.04] p-1">
              <SegmentedControl
                layoutId="live-hud-tier"
                size="sm"
                value={tierFilter}
                onChange={(tf) => {
                  setTierFilter(tf);
                  if (tf !== "ALL") {
                    const firstIdx = items.findIndex(
                      (i) => i.category.tier === tf
                    );
                    if (firstIdx >= 0) {
                      setCatIndex(firstIdx);
                      setStageStep(0);
                    }
                  }
                }}
                options={[
                  { value: "ALL", label: "All (24)" },
                  { value: "TIER_1", label: TIER_META.TIER_1.shortName },
                  { value: "TIER_2", label: TIER_META.TIER_2.shortName },
                  { value: "TIER_3", label: TIER_META.TIER_3.shortName },
                ]}
              />
            </div>

            <span className="hidden sm:inline font-mono text-xs tabular-nums text-zinc-400 mx-1">
              #{catIndex + 1}/{items.length} · {stepNames[stageStep]}
            </span>

            <button
              type="button"
              onClick={() => setShowHostCue((prev) => !prev)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs pressable",
                showHostCue
                  ? "border-gold-400/40 bg-gold-500/15 text-gold-200"
                  : "border-white/[0.1] bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1]"
              )}
              title="Toggle Host Cue / MC Prompt (H)"
            >
              <MessageSquareText className="h-3.5 w-3.5" />
              MC Cue
            </button>

            <button
              type="button"
              onClick={() => setCleanMode(true)}
              className="btn-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs"
              title="Clean Broadcast View for Screen Share (C)"
            >
              <EyeOff className="h-3.5 w-3.5" />
              Clean View
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="btn-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs"
              title="Jump to Category (G)"
            >
              <List className="h-3.5 w-3.5" />
              Categories
            </button>

            <button
              type="button"
              onClick={toggleMute}
              className="btn-glass rounded-full p-2"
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
              className="btn-glass rounded-full p-2"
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
      ) : (
        /* Subtle floating restore button in Clean Broadcast Mode */
        <div className="fixed right-4 top-4 z-30 opacity-20 hover:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={() => setCleanMode(false)}
            className="btn-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs backdrop-blur-xl"
            title="Show Presenter Controls (C)"
          >
            <Eye className="h-3.5 w-3.5" />
            Show HUD (C)
          </button>
        </div>
      )}

      {/* Admin-Only Host Cue / MC Prompt (Hidden in Clean Broadcast Mode) */}
      {!cleanMode && showHostCue && (
        <div className="relative z-20 mx-auto mt-3 w-[calc(100%-3rem)] max-w-4xl rounded-xl border border-sky-400/30 bg-sky-950/35 backdrop-blur-md px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-sky-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="rounded bg-sky-400/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-sky-300 shrink-0">
              HOST MC CUE
            </span>
            <span className="truncate sm:whitespace-normal">{hostCueText}</span>
          </div>
          <span className="hidden md:inline font-mono text-[10px] text-sky-300/80 shrink-0">
            Press C for Clean Screen-Share
          </span>
        </div>
      )}

      {/* Main 16:9 Stage Canvas */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-6 py-8">
        <AnimatePresence mode="popLayout" initial={false}>
          {stageStep === 0 && (
            <motion.div
              key={`intro-${current.category.id}`}
              initial={{ opacity: 0, scale: 0.97, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 1.01, y: -6 }}
              transition={{ duration: DURATIONS.view, ease: MAC_EASE }}
              className="max-w-4xl text-center space-y-6"
            >
              <img
                src="/logos/mywav-horizontal-alt.png"
                alt="MYWAV Awards 2026"
                className="mx-auto h-7 sm:h-8 w-auto object-contain opacity-90"
              />

              <div
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-5 py-2 text-xs font-bold tracking-[0.25em]",
                  tierMeta.badgeClass
                )}
              >
                <Sparkles className="h-4 w-4" />
                {tierMeta.label}
              </div>

              <div className="font-mono text-sm font-bold tabular-nums tracking-[0.35em] text-zinc-400">
                CATEGORY #{String(current.category.sort_order).padStart(2, "0")}
              </div>

              <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight awards-shimmer-text leading-tight">
                {current.category.name}
              </h1>

              <p className="mx-auto max-w-2xl text-lg text-zinc-300">
                {current.category.description}
              </p>
            </motion.div>
          )}

          {stageStep === 1 && (
            <motion.div
              key={`nominees-${current.category.id}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: DURATIONS.fast, ease: MAC_EASE }}
              className="w-full max-w-6xl space-y-8 text-center"
            >
              <div className="space-y-1">
                <span className="text-xs font-bold uppercase tracking-[0.25em] text-gold-300">
                  Official Finalists · {tierMeta.shortName}
                </span>
                <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
                  {current.category.name}
                </h2>
              </div>

              {current.nominees.length === 0 ? (
                <p className="text-zinc-400">
                  No official finalists shortlisted for this category yet.
                </p>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5 justify-center">
                  {current.nominees.map((nom, idx) => {
                    const isDuo = nom.nominee_type === "DUO";
                    const primaryId =
                      nom.target_discord_id ?? nom.duo_member_1_id;
                    return (
                      <motion.div
                        key={nom.id}
                        initial={{ opacity: 0, y: 12, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{
                          delay: idx * 0.045,
                          duration: DURATIONS.view,
                          ease: MAC_EASE,
                        }}
                        className="glass-card-gold relative overflow-hidden rounded-3xl p-5 flex flex-col items-center text-center space-y-3"
                      >
                        <div className="pointer-events-none absolute inset-0 holo-sheen opacity-60" />
                        <span className="relative z-10 font-mono text-[10px] tabular-nums tracking-[0.2em] text-gold-300">
                          FINALIST #{idx + 1}
                        </span>

                        {isDuo &&
                        (nom.secondary_avatar_url || nom.duo_member_2_id) ? (
                          <div className="relative z-10 flex items-center -space-x-3">
                            <MemberAvatar
                              src={nom.avatar_url}
                              discordId={primaryId}
                              alt={nom.display_name}
                              size={512}
                              className="h-20 w-20 rounded-2xl border-2 border-gold-400/60 shadow-[0_0_24px_rgba(212,175,55,0.28)]"
                            />
                            <MemberAvatar
                              src={nom.secondary_avatar_url}
                              discordId={nom.duo_member_2_id}
                              alt={nom.display_name}
                              size={512}
                              className="h-20 w-20 rounded-2xl border-2 border-gold-400/60 shadow-[0_0_24px_rgba(212,175,55,0.28)]"
                            />
                          </div>
                        ) : (
                          <MemberAvatar
                            src={nom.avatar_url}
                            discordId={primaryId}
                            alt={nom.display_name}
                            size={512}
                            className="relative z-10 h-28 w-28 rounded-2xl border-2 border-gold-400/60 shadow-[0_0_28px_rgba(212,175,55,0.3)]"
                          />
                        )}

                        <div className="relative z-10 w-full">
                          <div className="font-display text-base font-bold text-white break-words leading-snug">
                            {nom.display_name}
                          </div>
                          {nom.subtitle && (
                            <div className="text-xs text-zinc-400 truncate">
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
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}

          {stageStep === 2 && (
            <motion.div
              key={`drumroll-${current.category.id}`}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.02 }}
              transition={{ duration: DURATIONS.fast, ease: MAC_EASE }}
              className="text-center space-y-6 max-w-3xl"
            >
              <motion.div
                animate={{ scale: [1, 1.05, 1], rotate: [0, 1.5, -1.5, 0] }}
                transition={{ repeat: Infinity, duration: 1.1, ease: "easeInOut" }}
                className="mx-auto flex h-28 w-28 items-center justify-center rounded-full border-2 border-gold-300/70 bg-gold-500/20 shadow-[0_0_80px_rgba(212,175,55,0.55)]"
              >
                <img
                  src="/logos/mywav-icon.png"
                  alt="MYWAV Crest"
                  className="h-16 w-16 object-contain"
                />
              </motion.div>

              <div className="font-mono text-sm font-bold uppercase tracking-[0.35em] text-gold-300">
                And the MYWAV 2026 Winner Is...
              </div>

              <h2 className="font-display text-4xl sm:text-5xl font-extrabold text-white">
                {current.category.name}
              </h2>

              <p className="text-sm text-zinc-400">
                Malaysian WAV Community · Phase 3 Ceremony Reveal
              </p>
            </motion.div>
          )}

          {stageStep === 3 && (
            <motion.div
              key={`winner-${current.category.id}`}
              initial={{ opacity: 0, scale: 0.94, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: DURATIONS.sheet, ease: MAC_EASE }}
              className="w-full max-w-3xl text-center space-y-6"
            >
              <img
                src="/logos/mywav-horizontal-alt.png"
                alt="MYWAV Awards 2026"
                className="mx-auto h-7 sm:h-8 w-auto object-contain opacity-90"
              />

              <div className="inline-flex items-center gap-2 rounded-full border border-gold-300/60 bg-gold-500/20 px-5 py-1.5 text-xs font-extrabold uppercase tracking-[0.28em] text-gold-200 shadow-[0_0_30px_rgba(212,175,55,0.35)]">
                <Trophy className="h-4 w-4 text-gold-300" />
                MYWAV AWARDS 2026 WINNER
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-300">
                {current.category.name}
              </h2>

              {current.winner ? (
                <div className="glass-card-gold relative overflow-hidden rounded-3xl p-8 sm:p-10 shadow-[0_0_90px_rgba(212,175,55,0.35)]">
                  <div className="pointer-events-none absolute inset-0 holo-sheen opacity-90" />

                  <div className="relative z-10 flex flex-col items-center space-y-5">
                    {current.winner.nominee_type === "DUO" &&
                    (current.winner.secondary_avatar_url ||
                      current.winner.duo_member_2_id) ? (
                      <div className="flex items-center -space-x-5">
                        <MemberAvatar
                          src={current.winner.avatar_url}
                          discordId={current.winner.duo_member_1_id}
                          alt={current.winner.display_name}
                          size={512}
                          className="h-36 w-36 rounded-3xl border-4 border-gold-300 shadow-[0_0_40px_rgba(212,175,55,0.5)]"
                        />
                        <MemberAvatar
                          src={current.winner.secondary_avatar_url}
                          discordId={current.winner.duo_member_2_id}
                          alt={current.winner.display_name}
                          size={512}
                          className="h-36 w-36 rounded-3xl border-4 border-gold-300 shadow-[0_0_40px_rgba(212,175,55,0.5)]"
                        />
                      </div>
                    ) : (
                      <MemberAvatar
                        src={current.winner.avatar_url}
                        discordId={
                          current.winner.target_discord_id ??
                          current.winner.duo_member_1_id
                        }
                        alt={current.winner.display_name}
                        size={512}
                        className="h-40 w-40 rounded-3xl border-4 border-gold-300 shadow-[0_0_45px_rgba(212,175,55,0.55)]"
                      />
                    )}

                    <div className="space-y-1">
                      <h3 className="font-display text-4xl sm:text-5xl font-extrabold awards-shimmer-text">
                        {current.winner.display_name}
                      </h3>
                      {current.winner.subtitle && (
                        <p className="text-base text-zinc-300">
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
                      <div className="rounded-xl border border-gold-400/40 bg-[#0B0B0F]/75 px-6 py-2.5">
                        <span className="text-xs text-zinc-400 mr-2">
                          Vote Share
                        </span>
                        <span className="font-mono text-2xl font-extrabold tabular-nums text-gold-300">
                          {current.winner.vote_percentage.toFixed(1)}%
                        </span>
                      </div>
                      <div className="rounded-xl border border-white/[0.1] bg-[#0B0B0F]/75 px-5 py-2.5">
                        <span className="text-xs text-zinc-400 mr-2">
                          Votes
                        </span>
                        <span className="font-mono text-xl font-bold tabular-nums text-white">
                          {current.winner.vote_count} / {current.total_votes}
                        </span>
                      </div>
                    </div>

                    {!cleanMode && (
                      <button
                        type="button"
                        onClick={() => copyWinnerRecap(current)}
                        className="mt-2 inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-white hover:bg-white/15 transition"
                      >
                        {copiedId === String(current.category.id) ? (
                          <>
                            <ClipboardCheck className="h-4 w-4 text-emerald-300" />
                            Copied for Discord!
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4 text-gold-300" />
                            Copy Channel Recap
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="glass-card rounded-3xl p-10 text-zinc-400">
                  No winner data available for this category.
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Bottom Presenter Control Bar */}
      {!cleanMode && (
        <footer className="relative z-20 flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-white/[0.08] bg-[#09090D]/75 backdrop-blur-xl backdrop-saturate-150">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goBack}
              disabled={catIndex === 0 && stageStep === 0}
              className="btn-glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" />
              Previous
            </button>

            <div className="hidden md:flex items-center rounded-full border border-white/[0.08] bg-white/[0.04] p-1">
              <SegmentedControl
                layoutId="live-stage-step"
                size="sm"
                value={stageStep}
                onChange={(step) => setStageStep(step)}
                options={[
                  { value: 0 as StageStep, label: "Intro" },
                  { value: 1 as StageStep, label: "Nominees" },
                  { value: 2 as StageStep, label: "Drumroll (D)", icon: Drum },
                  { value: 3 as StageStep, label: "Reveal (R)", icon: Trophy },
                ]}
              />
            </div>
          </div>

          <div className="hidden xl:flex items-center gap-2 text-[11px] text-zinc-400">
            <kbd className="rounded-lg border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-zinc-200">
              Space / →
            </kbd>
            <span>Next</span>
            <kbd className="rounded-lg border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-zinc-200">
              H
            </kbd>
            <span>MC Cue</span>
            <kbd className="rounded-lg border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-zinc-200">
              C
            </kbd>
            <span>Clean</span>
            <kbd className="rounded-lg border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-zinc-200">
              F
            </kbd>
            <span>Fullscreen</span>
            <kbd className="rounded-lg border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-zinc-200">
              M
            </kbd>
            <span>Mute</span>
          </div>

          <button
            type="button"
            onClick={goForward}
            disabled={catIndex === items.length - 1 && stageStep === 3}
            className="btn-gold inline-flex items-center gap-2 rounded-full px-6 py-2 text-xs sm:text-sm"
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
      )}

      {/* Category Jump & Tier Filter Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            key="live-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: DURATIONS.fast, ease: MAC_EASE }}
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xl"
          >
            <motion.div
              key="live-drawer-sheet"
              initial={{ x: "100%", opacity: 0.85 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: "100%", opacity: 0.85 }}
              transition={{ duration: DURATIONS.sheet, ease: MAC_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#101016]/95 backdrop-blur-2xl border-l border-white/[0.1] rounded-l-3xl p-5 overflow-y-auto space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Jump to Award Category
                  </h3>
                  <p className="font-mono text-[11px] tabular-nums text-zinc-400">
                    {revealedIds.length}/{items.length} revealed in this session
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="btn-glass rounded-full p-1.5"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <SegmentedControl
                layoutId="live-drawer-tier"
                size="sm"
                value={tierFilter}
                onChange={(tf) => setTierFilter(tf)}
                options={[
                  { value: "ALL", label: "All" },
                  { value: "TIER_1", label: TIER_META.TIER_1.shortName },
                  { value: "TIER_2", label: TIER_META.TIER_2.shortName },
                  { value: "TIER_3", label: TIER_META.TIER_3.shortName },
                ]}
              />

              <button
                type="button"
                onClick={copyAllRevealedRecap}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-gold-400/40 bg-gold-500/15 px-4 py-2.5 text-xs font-bold text-gold-200 hover:bg-gold-500/25 pressable"
              >
                {copiedId === "all" ? (
                  <>
                    <ClipboardCheck className="h-4 w-4 text-emerald-300" />
                    Copied Full Recap to Clipboard!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copy Channel Recap ({revealedIds.length > 0 ? "Revealed" : "All Winners"})
                  </>
                )}
              </button>

              <div className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0B0F]">
                {filteredItems.map((item) => {
                  const actualIdx =
                    indexByCategoryId.get(item.category.id) ?? 0;
                  const isRevealed = revealedIds.includes(item.category.id);

                  return (
                    <button
                      key={item.category.id}
                      type="button"
                      onClick={() => {
                        setCatIndex(actualIdx);
                        setStageStep(0);
                        setDrawerOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs pressable active:scale-[0.99]",
                        actualIdx === catIndex
                          ? "bg-gold-500/15 text-gold-200 font-semibold"
                          : "text-zinc-300 hover:bg-white/[0.05]"
                      )}
                    >
                      <span className="truncate flex items-center gap-2">
                        {isRevealed && (
                          <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        )}
                        <span className="truncate">
                          #{String(item.category.sort_order).padStart(2, "0")}{" "}
                          {item.category.name}
                        </span>
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-zinc-400 shrink-0">
                        {item.total_votes} votes
                      </span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
