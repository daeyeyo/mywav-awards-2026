"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
  Check,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Trash2,
  Unlock,
} from "lucide-react";
import {
  DEFAULT_SPEECH_FONT_PX,
  SPEECH_FONT_STEP_PX,
  clampSpeechFontPx,
  countWords,
} from "@/lib/speech-protocol";
import {
  copyTextToClipboard,
  type HostSpeechRoomController,
} from "@/components/speech/useHostSpeechRoom";
import { cn } from "@/lib/utils";

const FONT_SIZE_STORAGE_KEY = "mywav_speech_live_font_px";

interface SpeechLiveViewProps {
  controller: HostSpeechRoomController;
  mode: "standalone" | "embedded";
  onBackToDesk?: () => void;
}

export function SpeechLiveView({
  controller,
  mode,
  onBackToDesk,
}: SpeechLiveViewProps) {
  const {
    session,
    liveText,
    isTyping,
    winnerConnected,
    inviteStatus,
    busyAction,
    clearSpeech,
    toggleLock,
  } = controller;

  const [fontSizePx, setFontSizePx] = useState(DEFAULT_SPEECH_FONT_PX);
  const [controlsHidden, setControlsHidden] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showJumpButton, setShowJumpButton] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const copyTimerRef = useRef<number | null>(null);

  // Hydrate persisted font size safely on client
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(FONT_SIZE_STORAGE_KEY);
      if (raw) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          setFontSizePx(clampSpeechFontPx(parsed));
        }
      }
    } catch {
      // Ignore storage failures
    }
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Keyboard shortcut: H to toggle Hide/Show Controls
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (event.key === "h" || event.key === "H") {
        event.preventDefault();
        setControlsHidden((prev) => !prev);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Auto-scroll to bottom when new words arrive or font grows, unless host scrolled up
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !isNearBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [liveText, fontSizePx]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 80;
    isNearBottomRef.current = nearBottom;
    setShowJumpButton(!nearBottom && liveText.length > 0);
  };

  const handleJumpToLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    isNearBottomRef.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setShowJumpButton(false);
  };

  const adjustFontSize = (delta: number) => {
    setFontSizePx((prev) => {
      const next = clampSpeechFontPx(prev + delta);
      try {
        window.localStorage.setItem(FONT_SIZE_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  };

  const handleCopySpeech = async () => {
    if (!liveText.trim()) return;
    const ok = await copyTextToClipboard(liveText);
    if (!ok) return;
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 1800);
  };

  const wordCount = useMemo(() => countWords(liveText), [liveText]);
  const hasLabels = Boolean(session.activeCategory || session.winnerName);
  const hasActiveInvite = Boolean(session.roomToken);

  const statusMeta =
    inviteStatus === "TYPING_LIVE"
      ? {
          label: "Typing Live",
          dot: "bg-emerald-400 animate-pulse",
          pill: "border-emerald-400/25 bg-emerald-500/10 text-emerald-200",
        }
      : inviteStatus === "WAITING"
        ? {
            label: "Waiting",
            dot: "bg-amber-300",
            pill: "border-amber-400/25 bg-amber-500/10 text-amber-200",
          }
        : {
            label: "Closed / Revoked",
            dot: "bg-zinc-500",
            pill: "border-white/[0.12] bg-white/[0.04] text-zinc-400",
          };

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#050507] text-[#FAFAFA]">
      {/* Minimal Context Header (whisper-clean when controls are hidden) */}
      {(!controlsHidden || hasLabels) && (
        <header
          className={cn(
            "shrink-0 flex items-center justify-between gap-4 px-5 sm:px-10 lg:px-16 transition-all",
            controlsHidden
              ? "py-4 border-b border-transparent"
              : "py-3.5 border-b border-white/[0.08] bg-[#08080B]/90"
          )}
        >
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 min-w-0">
            {session.activeCategory && (
              <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-400 truncate">
                {session.activeCategory}
              </span>
            )}
            {session.winnerName && (
              <span className="text-sm sm:text-base font-semibold tracking-tight text-white truncate">
                {session.winnerName}
              </span>
            )}
            {!hasLabels && !controlsHidden && (
              <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-500">
                Live Winner Speech Feed
              </span>
            )}
          </div>

          {!controlsHidden && (
            <div className="flex items-center gap-2 shrink-0">
              {session.isLocked && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
                  <Lock className="h-3 w-3" />
                  <span>Locked</span>
                </span>
              )}
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  statusMeta.pill
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dot)} />
                <span>{statusMeta.label}</span>
              </span>
              <span className="hidden sm:inline font-mono text-[11px] tabular-nums text-zinc-500">
                {wordCount} {wordCount === 1 ? "word" : "words"}
              </span>
            </div>
          )}
        </header>
      )}

      {/* Distraction-Free High-Contrast Speech Canvas */}
      <main
        ref={scrollRef}
        onScroll={handleScroll}
        className="relative flex-1 overflow-y-auto px-6 sm:px-12 lg:px-20 py-8 sm:py-12"
      >
        {liveText.length > 0 ? (
          <div className="mx-auto w-full max-w-5xl">
            <p
              dir="auto"
              style={{
                fontSize: `${fontSizePx}px`,
                lineHeight: 1.42,
              }}
              className="whitespace-pre-wrap break-words font-sans font-medium tracking-[-0.015em] text-[#FAFAFA] [unicode-bidi:plaintext]"
            >
              {liveText}
              {isTyping && (
                <span
                  aria-hidden="true"
                  className="ml-1 inline-block h-[0.95em] w-[3px] translate-y-[0.12em] rounded-full bg-emerald-400 animate-pulse"
                />
              )}
            </p>
          </div>
        ) : (
          <div className="flex h-full min-h-[40dvh] items-center justify-center">
            <p className="max-w-lg text-center text-base sm:text-xl text-zinc-500 leading-relaxed">
              {!hasActiveInvite
                ? "No active winner invite. Generate a winner link from the Host Speech Desk."
                : winnerConnected
                  ? "Winner connected — ready for speech..."
                  : "Waiting for winner to start typing..."}
            </p>
          </div>
        )}
      </main>

      {/* Jump to Latest Pill (when host scrolls up) */}
      {!controlsHidden && showJumpButton && (
        <button
          type="button"
          onClick={handleJumpToLatest}
          className="fixed bottom-20 right-5 z-30 inline-flex items-center gap-1.5 rounded-full border border-white/[0.18] bg-[#14141B]/95 px-3.5 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-md transition hover:bg-[#1E1E28]"
        >
          <ArrowDown className="h-3.5 w-3.5" />
          <span>Jump to latest</span>
        </button>
      )}

      {/* Edge Control Bar (Visible Mode) */}
      {!controlsHidden ? (
        <footer className="shrink-0 border-t border-white/[0.08] bg-[#08080B]/95 px-4 py-2.5 sm:px-6 backdrop-blur-md">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2.5">
            {/* Left: Navigation & Font Size */}
            <div className="flex flex-wrap items-center gap-2">
              {mode === "standalone" ? (
                <Link
                  href="/speech/host"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.1] hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Host Desk</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={onBackToDesk}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.1] hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Desk</span>
                </button>
              )}

              <div className="inline-flex items-center rounded-lg border border-white/[0.1] bg-white/[0.04] overflow-hidden">
                <button
                  type="button"
                  onClick={() => adjustFontSize(-SPEECH_FONT_STEP_PX)}
                  aria-label="Decrease speech font size"
                  className="px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1] hover:text-white"
                >
                  A-
                </button>
                <span className="border-x border-white/[0.08] px-2.5 py-1.5 font-mono text-[11px] tabular-nums text-zinc-400">
                  {fontSizePx}px
                </span>
                <button
                  type="button"
                  onClick={() => adjustFontSize(SPEECH_FONT_STEP_PX)}
                  aria-label="Increase speech font size"
                  className="px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1] hover:text-white"
                >
                  A+
                </button>
              </div>
            </div>

            {/* Right: Speech Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopySpeech()}
                disabled={!liveText.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.1] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? "Copied" : "Copy Speech Text"}</span>
              </button>

              <button
                type="button"
                onClick={() => void clearSpeech()}
                disabled={!hasActiveInvite || busyAction !== null}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-rose-400/35 hover:bg-rose-500/15 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleLock()}
                disabled={!hasActiveInvite || busyAction !== null}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40",
                  session.isLocked
                    ? "border-amber-400/45 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30"
                    : "border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:bg-white/[0.1] hover:text-white"
                )}
              >
                {session.isLocked ? (
                  <Unlock className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                <span>{session.isLocked ? "Unlock Typing" : "Lock Typing"}</span>
              </button>

              <button
                type="button"
                onClick={() => setControlsHidden(true)}
                title="Hide controls for clean Discord screen-sharing (H)"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-white/[0.08] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/[0.16]"
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>Hide Controls</span>
              </button>
            </div>
          </div>
        </footer>
      ) : (
        <button
          type="button"
          onClick={() => setControlsHidden(false)}
          title="Show controls (H)"
          className="fixed bottom-3 right-3 z-30 inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#0B0B10]/85 px-3 py-1.5 text-[11px] font-medium text-zinc-200 opacity-20 backdrop-blur-md transition-opacity hover:opacity-100 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-white/30"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Show Controls</span>
        </button>
      )}
    </div>
  );
}
