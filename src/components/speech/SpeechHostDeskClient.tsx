"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  MessageSquareText,
  Radio,
  RefreshCw,
  RotateCcw,
  Trash2,
  Unlock,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import {
  buildWinnerDiscordDm,
  countWords,
  type SpeechCategoryOption,
  type SpeechSessionHostState,
} from "@/lib/speech-protocol";
import {
  copyTextToClipboard,
  useHostSpeechRoom,
} from "@/components/speech/useHostSpeechRoom";
import { SpeechLiveView } from "@/components/speech/SpeechLiveView";
import { cn } from "@/lib/utils";

interface SpeechHostDeskClientProps {
  initialSession: SpeechSessionHostState;
  categories: SpeechCategoryOption[];
  hasRealtimeEnv: boolean;
}

const TIER_GROUP_LABELS: Record<string, string> = {
  TIER_1: "Tier 1 · Special & Community",
  TIER_2: "Tier 2 · MYWAV Bonsang",
  TIER_3: "Tier 3 · MYWAV Daesang",
};

export function SpeechHostDeskClient({
  initialSession,
  categories,
  hasRealtimeEnv,
}: SpeechHostDeskClientProps) {
  const controller = useHostSpeechRoom({
    initialSession,
    hasRealtimeEnv,
  });

  const {
    session,
    realtimeReady,
    liveText,
    isTyping,
    winnerConnected,
    connectionState,
    inviteStatus,
    busyAction,
    errorMessage,
    clearError,
    generateInvite,
    revokeAndNext,
    updateLabels,
    toggleLock,
    clearSpeech,
    requestSync,
  } = controller;

  const [viewMode, setViewMode] = useState<"desk" | "live">("desk");
  const [categoryInput, setCategoryInput] = useState(
    initialSession.activeCategory
  );
  const [winnerNameInput, setWinnerNameInput] = useState(
    initialSession.winnerName
  );
  const [copiedKind, setCopiedKind] = useState<
    "link" | "dm" | "speech" | null
  >(null);
  const [origin, setOrigin] = useState("");

  const copyTimerRef = useRef<number | null>(null);
  const lastSyncedTokenRef = useRef(initialSession.roomToken);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Keep form fields aligned when the active token rotates or is revoked from another tab
  useEffect(() => {
    if (session.roomToken !== lastSyncedTokenRef.current) {
      lastSyncedTokenRef.current = session.roomToken;
      setCategoryInput(session.activeCategory);
      setWinnerNameInput(session.winnerName);
    }
  }, [session.roomToken, session.activeCategory, session.winnerName]);

  const groupedCategories = useMemo(() => {
    const order = ["TIER_1", "TIER_2", "TIER_3"];
    const buckets: Record<string, SpeechCategoryOption[]> = {
      TIER_1: [],
      TIER_2: [],
      TIER_3: [],
    };
    const other: SpeechCategoryOption[] = [];

    for (const cat of categories) {
      if (buckets[cat.tier]) {
        buckets[cat.tier].push(cat);
      } else {
        other.push(cat);
      }
    }

    const groups = order
      .filter((key) => buckets[key].length > 0)
      .map((key) => ({
        key,
        label: TIER_GROUP_LABELS[key] ?? key,
        items: buckets[key],
      }));

    if (other.length > 0) {
      groups.push({ key: "OTHER", label: "Other Categories", items: other });
    }
    return groups;
  }, [categories]);

  const selectedQuickFill = useMemo(() => {
    const match = categories.find(
      (c) => c.name.trim().toLowerCase() === categoryInput.trim().toLowerCase()
    );
    return match ? match.name : "";
  }, [categories, categoryInput]);

  const hasActiveInvite = Boolean(session.roomToken);
  const invitePath = hasActiveInvite
    ? `/speech/invite/${encodeURIComponent(session.roomToken)}`
    : "";
  const inviteUrl = hasActiveInvite
    ? origin
      ? `${origin}${invitePath}`
      : invitePath
    : "";

  const discordDmText = useMemo(() => {
    if (!inviteUrl) return "";
    return buildWinnerDiscordDm({
      inviteUrl,
      activeCategory: session.activeCategory || categoryInput,
      winnerName: session.winnerName || winnerNameInput,
    });
  }, [
    inviteUrl,
    session.activeCategory,
    session.winnerName,
    categoryInput,
    winnerNameInput,
  ]);

  const labelsDirty =
    hasActiveInvite &&
    (categoryInput.trim() !== session.activeCategory ||
      winnerNameInput.trim() !== session.winnerName);

  const wordCount = useMemo(() => countWords(liveText), [liveText]);

  const triggerCopied = (kind: "link" | "dm" | "speech") => {
    setCopiedKind(kind);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedKind(null);
      copyTimerRef.current = null;
    }, 2000);
  };

  const handleCopy = async (kind: "link" | "dm" | "speech", text: string) => {
    if (!text) return;
    const ok = await copyTextToClipboard(text);
    if (ok) triggerCopied(kind);
  };

  const handleGenerate = async () => {
    const ok = await generateInvite(categoryInput, winnerNameInput);
    if (ok) {
      setCopiedKind(null);
    }
  };

  const handleRevoke = async () => {
    const ok = await revokeAndNext();
    if (ok) {
      setCategoryInput("");
      setWinnerNameInput("");
      setCopiedKind(null);
    }
  };

  const statusBadge =
    inviteStatus === "TYPING_LIVE"
      ? {
          label: "Typing Live",
          dot: "bg-emerald-400 animate-pulse",
          cls: "border-emerald-400/30 bg-emerald-500/12 text-emerald-200",
        }
      : inviteStatus === "WAITING"
        ? {
            label: "Waiting",
            dot: "bg-amber-300",
            cls: "border-amber-400/30 bg-amber-500/10 text-amber-200",
          }
        : {
            label: "Closed / Revoked",
            dot: "bg-zinc-500",
            cls: "border-white/[0.12] bg-white/[0.04] text-zinc-400",
          };

  const connBadge = !realtimeReady
    ? {
        label: "Realtime Env Missing",
        cls: "border-amber-400/30 bg-amber-500/10 text-amber-200",
        icon: AlertTriangle,
      }
    : !hasActiveInvite
      ? {
          label: "Idle",
          cls: "border-white/[0.1] bg-white/[0.03] text-zinc-400",
          icon: WifiOff,
        }
      : connectionState === "connected"
        ? {
            label: "Socket Live",
            cls: "border-emerald-400/25 bg-emerald-500/10 text-emerald-200",
            icon: Wifi,
          }
        : {
            label: "Reconnecting...",
            cls: "border-amber-400/25 bg-amber-500/10 text-amber-200",
            icon: WifiOff,
          };

  const ConnIcon = connBadge.icon;

  if (viewMode === "live") {
    return (
      <SpeechLiveView
        controller={controller}
        mode="embedded"
        onBackToDesk={() => setViewMode("desk")}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#060609] text-zinc-100">
      {/* Top Minimal Desk Header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#060609]/92 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/logos/mywav-icon.png"
              alt="MYWAV Awards 2026"
              className="h-7 w-7 object-contain shrink-0"
            />
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-zinc-500 leading-none">
                MYWAV Awards 2026
              </p>
              <h1 className="font-display text-base sm:text-lg font-bold tracking-tight text-white truncate mt-0.5">
                Host Speech Desk
              </h1>
            </div>

            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold shrink-0",
                statusBadge.cls
              )}
            >
              <span className={cn("h-1.5 w-1.5 rounded-full", statusBadge.dot)} />
              <span>{statusBadge.label}</span>
            </span>

            <span
              className={cn(
                "hidden md:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium shrink-0",
                connBadge.cls
              )}
            >
              <ConnIcon className="h-3 w-3 shrink-0" />
              <span>{connBadge.label}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Desk / Live Feed Segmented Switcher */}
            <div className="inline-flex rounded-xl border border-white/[0.1] bg-white/[0.04] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("desk")}
                className="rounded-lg bg-white/[0.14] px-3 py-1.5 text-xs font-semibold text-white transition"
              >
                Desk
              </button>
              <button
                type="button"
                onClick={() => setViewMode("live")}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-400 transition hover:text-white"
              >
                <Radio className="h-3 w-3" />
                <span>Live Feed</span>
              </button>
            </div>

            <Link
              href="/speech/live"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-gold-400/35 bg-gold-500/12 px-3 py-1.5 text-xs font-semibold text-gold-200 transition hover:bg-gold-500/20"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open Live Tab</span>
            </Link>

            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.1] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Admin</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 space-y-5">
        {!realtimeReady && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <span>
              Supabase Realtime environment variables (
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> /{" "}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>)
              are missing. Links can still be generated, but live word-by-word
              streaming is paused.
            </span>
          </div>
        )}

        {session.storageMode === "memory" && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-white/[0.1] bg-white/[0.03] px-4 py-2.5 text-xs text-zinc-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span>
              Using in-memory fallback storage. Apply{" "}
              <code className="font-mono text-zinc-200">
                supabase/migrations/2026_live_speech_stage.sql
              </code>{" "}
              in Supabase SQL Editor so invites persist across server restarts.
            </span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-2xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-100"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={clearError}
              aria-label="Dismiss error"
              className="rounded-lg p-1 text-rose-200 hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
          {/* Left Column: Invite Generator & Active Invite Lifecycle */}
          <section className="space-y-5">
            <div className="rounded-3xl border border-white/[0.09] bg-[#0E0E13] p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-gold-300" />
                  Winner Invite Setup
                </h2>
                <button
                  type="button"
                  onClick={() => void requestSync()}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Sync</span>
                </button>
              </div>

              {/* Category Quick-Fill */}
              <div className="space-y-2">
                <label
                  htmlFor="speech-category-select"
                  className="block text-xs font-medium text-zinc-300"
                >
                  Category (24 MYWAV Awards 2026 Categories)
                </label>
                <select
                  id="speech-category-select"
                  value={selectedQuickFill}
                  onChange={(e) => {
                    if (e.target.value) setCategoryInput(e.target.value);
                  }}
                  className="w-full rounded-xl border border-white/[0.11] bg-[#09090D] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-gold-400/60 focus:outline-none focus:ring-2 focus:ring-gold-400/20"
                >
                  <option value="">Quick-fill a category...</option>
                  {groupedCategories.map((group) => (
                    <optgroup key={group.key} label={group.label}>
                      {group.items.map((cat) => (
                        <option key={cat.id} value={cat.name}>
                          {cat.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <input
                  type="text"
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  maxLength={160}
                  placeholder="Or type a custom category name..."
                  aria-label="Active award category name"
                  className="w-full rounded-xl border border-white/[0.11] bg-black/45 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-gold-400/60 focus:outline-none focus:ring-2 focus:ring-gold-400/20"
                />
              </div>

              {/* Winner Name */}
              <div className="space-y-2">
                <label
                  htmlFor="speech-winner-name"
                  className="block text-xs font-medium text-zinc-300"
                >
                  Winner Name
                </label>
                <input
                  id="speech-winner-name"
                  type="text"
                  value={winnerNameInput}
                  onChange={(e) => setWinnerNameInput(e.target.value)}
                  maxLength={160}
                  placeholder="Enter winner name..."
                  className="w-full rounded-xl border border-white/[0.11] bg-black/45 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-gold-400/60 focus:outline-none focus:ring-2 focus:ring-gold-400/20"
                />
              </div>

              {/* Generate / Sync Label Buttons */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  disabled={busyAction !== null}
                  className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-zinc-200 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busyAction === "generate" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Link2 className="h-4 w-4" />
                  )}
                  <span>Generate Winner Link</span>
                </button>

                {labelsDirty && (
                  <button
                    type="button"
                    onClick={() =>
                      void updateLabels(categoryInput, winnerNameInput)
                    }
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.06] px-3.5 py-2.5 text-xs font-medium text-white transition hover:bg-white/[0.12] disabled:opacity-50"
                  >
                    {busyAction === "labels" && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    <span>Sync Label to Live</span>
                  </button>
                )}
              </div>
            </div>

            {/* Active Invite Card */}
            <div className="rounded-3xl border border-white/[0.09] bg-[#0E0E13] p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <MessageSquareText className="h-4 w-4 text-zinc-300" />
                  Active Winner Link
                </h2>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                    statusBadge.cls
                  )}
                >
                  <span
                    className={cn("h-1.5 w-1.5 rounded-full", statusBadge.dot)}
                  />
                  <span>{statusBadge.label}</span>
                </span>
              </div>

              {hasActiveInvite ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-white/[0.1] bg-black/50 px-3.5 py-2.5 font-mono text-xs text-zinc-200 break-all select-all">
                    {inviteUrl}
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => void handleCopy("link", inviteUrl)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/[0.14] bg-white/[0.07] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/[0.14]"
                    >
                      {copiedKind === "link" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedKind === "link"
                          ? "Link Copied"
                          : "Copy Invite Link"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopy("dm", discordDmText)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-gold-400/35 bg-gold-500/15 px-4 py-2.5 text-xs font-semibold text-gold-200 transition hover:bg-gold-500/25"
                    >
                      {copiedKind === "dm" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <MessageSquareText className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedKind === "dm" ? "DM Copied" : "Copy Discord DM"}
                      </span>
                    </button>
                  </div>

                  {/* Compact Discord DM Preview */}
                  <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 space-y-1.5">
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-500">
                      Discord DM Preview
                    </p>
                    <pre className="whitespace-pre-wrap break-words font-sans text-xs text-zinc-300 leading-relaxed">
                      {discordDmText}
                    </pre>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
                    <span className="text-[11px] text-zinc-500">
                      {winnerConnected
                        ? "Winner has the link open right now."
                        : "Waiting for winner to open the link."}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleRevoke()}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/12 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/22 disabled:opacity-50"
                    >
                      {busyAction === "revoke" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      <span>Revoke &amp; Next Winner</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-white/[0.12] bg-black/25 px-5 py-8 text-center space-y-1.5">
                  <p className="text-sm font-medium text-zinc-300">
                    Closed / Revoked
                  </p>
                  <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                    Select a category and enter the winner&apos;s name above,
                    then click{" "}
                    <span className="text-zinc-300">Generate Winner Link</span>{" "}
                    to create a fresh one-click invite URL.
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Right Column: Live Speech Monitor Card */}
          <section className="flex flex-col rounded-3xl border border-white/[0.09] bg-[#0B0B10] overflow-hidden min-h-[420px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0E0E13] px-5 py-3.5">
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500 truncate">
                  {session.activeCategory || "Live Speech Preview"}
                </p>
                <p className="text-sm font-semibold text-white truncate">
                  {session.winnerName || "No winner active"}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                  {wordCount} {wordCount === 1 ? "word" : "words"}
                </span>
                <button
                  type="button"
                  onClick={() => setViewMode("live")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.06] px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-white/[0.12]"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Expand Live Feed</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-6 bg-[#050507]">
              {liveText.length > 0 ? (
                <p
                  dir="auto"
                  className="whitespace-pre-wrap break-words text-xl sm:text-2xl font-medium leading-relaxed tracking-[-0.01em] text-[#FAFAFA] [unicode-bidi:plaintext]"
                >
                  {liveText}
                  {isTyping && (
                    <span
                      aria-hidden="true"
                      className="ml-1 inline-block h-[0.95em] w-[3px] translate-y-[0.12em] rounded-full bg-emerald-400 animate-pulse"
                    />
                  )}
                </p>
              ) : (
                <div className="flex h-full min-h-[260px] items-center justify-center text-center">
                  <p className="max-w-xs text-sm text-zinc-500 leading-relaxed">
                    {!hasActiveInvite
                      ? "Generate a winner link to start receiving live speech text here."
                      : winnerConnected
                        ? "Winner is connected — words will appear here live as they type."
                        : "Waiting for the winner to open their link and start typing..."}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#0E0E13] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy("speech", liveText)}
                  disabled={!liveText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.1] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {copiedKind === "speech" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedKind === "speech" ? "Copied" : "Copy Speech Text"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void toggleLock()}
                  disabled={!hasActiveInvite || busyAction !== null}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40",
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
                  <span>
                    {session.isLocked ? "Unlock Typing" : "Lock Typing"}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => void clearSpeech()}
                disabled={!hasActiveInvite || busyAction !== null}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-rose-400/35 hover:bg-rose-500/15 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
