"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Eraser,
  ExternalLink,
  Lock,
  Monitor,
  RefreshCw,
  RotateCw,
  Unlock,
  Wifi,
  WifiOff,
} from "lucide-react";
import { createClient, hasPublicSupabaseEnv } from "@/lib/supabase/client";
import {
  DEFAULT_STAGE_FONT_PX,
  MAX_STAGE_FONT_PX,
  MIN_STAGE_FONT_PX,
  SPEECH_EVENTS,
  STAGE_FONT_PRESETS,
  clampStageFontPx,
  countWords,
  getSpeechChannelName,
  type HostDisplayPayload,
  type HostStatePayload,
  type SessionRotatedPayload,
  type SpeechSessionHostState,
  type SpeechSessionPublicState,
  type SpeechUpdatePayload,
  type StageConnectionState,
  type SyncRequestPayload,
} from "@/lib/speech-protocol";
import type { StageCategoryOption } from "@/components/stage/SpeechStageClient";
import { cn } from "@/lib/utils";

const FONT_STORAGE_KEY = "mywav_stage_font_px";
const TYPING_DECAY_MS = 2200;

interface StageControlClientProps {
  initialSession: SpeechSessionHostState;
  categories: StageCategoryOption[];
  hasRealtimeEnv: boolean;
}

function createControllerId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `ctrl-${Math.random().toString(36).slice(2, 10)}`;
}

export function StageControlClient({
  initialSession,
  categories,
  hasRealtimeEnv,
}: StageControlClientProps) {
  const realtimeReady = hasRealtimeEnv && hasPublicSupabaseEnv();

  const [roomToken, setRoomToken] = useState(initialSession.roomToken);
  const [storageMode, setStorageMode] = useState(initialSession.storageMode);
  const [sessionState, setSessionState] = useState<SpeechSessionPublicState>({
    activeCategory: initialSession.activeCategory,
    winnerName: initialSession.winnerName,
    isLocked: initialSession.isLocked,
    clearSignal: initialSession.clearSignal,
    updatedAt: initialSession.updatedAt,
  });

  const [draftCategory, setDraftCategory] = useState(
    initialSession.activeCategory
  );
  const [draftWinner, setDraftWinner] = useState(initialSession.winnerName);
  const [resetLabelsOnRotate, setResetLabelsOnRotate] = useState(false);

  const [speechText, setSpeechText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [winnerPresent, setWinnerPresent] = useState(false);
  const [connectionState, setConnectionState] = useState<StageConnectionState>(
    realtimeReady ? "connecting" : "disabled"
  );
  const [fontSizePx, setFontSizePx] = useState(DEFAULT_STAGE_FONT_PX);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<"winner" | "stage" | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const supabaseRef = useRef<SupabaseClient | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const controllerIdRef = useRef(createControllerId());
  const typingTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastSeqBySenderRef = useRef<Map<string, number>>(new Map());
  const clearSignalRef = useRef(initialSession.clearSignal);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(FONT_STORAGE_KEY);
      if (raw) {
        setFontSizePx(clampStageFontPx(Number(raw)));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const broadcastSyncRequest = useCallback(() => {
    const channel = channelRef.current;
    if (!channel) return;
    const payload: SyncRequestPayload = {
      requesterId: controllerIdRef.current,
      requestedAt: Date.now(),
    };
    void channel.send({
      type: "broadcast",
      event: SPEECH_EVENTS.SYNC_REQUEST,
      payload,
    });
  }, []);

  const broadcastHostState = useCallback((state: SpeechSessionPublicState) => {
    const channel = channelRef.current;
    if (!channel) return;
    const payload: HostStatePayload = {
      activeCategory: state.activeCategory,
      winnerName: state.winnerName,
      isLocked: state.isLocked,
      clearSignal: state.clearSignal,
      updatedAt: state.updatedAt,
    };
    void channel.send({
      type: "broadcast",
      event: SPEECH_EVENTS.HOST_STATE,
      payload,
    });
  }, []);

  const refreshHostSession = useCallback(async () => {
    try {
      const res = await fetch("/api/speech/session?mode=host", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      const next = data.session as SpeechSessionHostState | undefined;
      if (!next) return;
      setStorageMode(next.storageMode);
      clearSignalRef.current = next.clearSignal;
      setSessionState({
        activeCategory: next.activeCategory,
        winnerName: next.winnerName,
        isLocked: next.isLocked,
        clearSignal: next.clearSignal,
        updatedAt: next.updatedAt,
      });
      setDraftCategory(next.activeCategory);
      setDraftWinner(next.winnerName);
      if (next.roomToken !== roomToken) {
        lastSeqBySenderRef.current.clear();
        setSpeechText("");
        setIsTyping(false);
        setWinnerPresent(false);
        setRoomToken(next.roomToken);
      }
    } catch {
      // Ignore transient errors
    }
  }, [roomToken]);

  useEffect(() => {
    if (!realtimeReady || !roomToken) {
      if (!realtimeReady) setConnectionState("disabled");
      return;
    }

    if (!supabaseRef.current) {
      supabaseRef.current = createClient();
    }
    const supabase = supabaseRef.current;
    const channel = supabase.channel(getSpeechChannelName(roomToken), {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: controllerIdRef.current },
      },
    });
    channelRef.current = channel;

    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState<Record<string, unknown>>();
      const hasWinner = Object.values(state).some((entries) =>
        entries.some((entry) => entry.role === "winner")
      );
      setWinnerPresent(hasWinner);
    });

    channel.on(
      "broadcast",
      { event: SPEECH_EVENTS.SPEECH_UPDATE },
      ({ payload }) => {
        const update = payload as SpeechUpdatePayload | undefined;
        if (!update || typeof update.text !== "string") return;
        const senderKey = update.senderId || "default";
        const prevSeq = lastSeqBySenderRef.current.get(senderKey) ?? -1;
        if (typeof update.seq === "number" && update.seq <= prevSeq) return;
        if (typeof update.seq === "number") {
          lastSeqBySenderRef.current.set(senderKey, update.seq);
        }
        setSpeechText(update.text);

        if (typingTimerRef.current !== null) {
          window.clearTimeout(typingTimerRef.current);
          typingTimerRef.current = null;
        }
        if (update.isTyping) {
          setIsTyping(true);
          typingTimerRef.current = window.setTimeout(() => {
            setIsTyping(false);
            typingTimerRef.current = null;
          }, TYPING_DECAY_MS);
        } else {
          setIsTyping(false);
        }
      }
    );

    channel.on(
      "broadcast",
      { event: SPEECH_EVENTS.HOST_STATE },
      ({ payload }) => {
        const next = payload as HostStatePayload | undefined;
        if (!next || typeof next !== "object") return;
        const prevSignal = clearSignalRef.current;
        const nextSignal = Number(next.clearSignal ?? prevSignal);
        clearSignalRef.current = nextSignal;
        const updated: SpeechSessionPublicState = {
          activeCategory:
            typeof next.activeCategory === "string" ? next.activeCategory : "",
          winnerName:
            typeof next.winnerName === "string" ? next.winnerName : "",
          isLocked: Boolean(next.isLocked),
          clearSignal: nextSignal,
          updatedAt:
            typeof next.updatedAt === "string"
              ? next.updatedAt
              : new Date().toISOString(),
        };
        setSessionState(updated);
        setDraftCategory(updated.activeCategory);
        setDraftWinner(updated.winnerName);
        if (nextSignal > prevSignal) {
          lastSeqBySenderRef.current.clear();
          setSpeechText("");
          setIsTyping(false);
        }
      }
    );

    channel.on("broadcast", { event: SPEECH_EVENTS.SESSION_ROTATED }, () => {
      void refreshHostSession();
    });

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setConnectionState("connected");
        void channel.track({ role: "host_control", connectedAt: Date.now() });
        broadcastSyncRequest();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        setConnectionState("reconnecting");
      } else if (status === "CLOSED") {
        setConnectionState("offline");
      }
    });

    return () => {
      if (typingTimerRef.current !== null) {
        window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [realtimeReady, roomToken, broadcastSyncRequest, refreshHostSession]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const patchSession = async (
    body: Record<string, unknown>,
    key: string,
    message: string
  ): Promise<SpeechSessionHostState | null> => {
    setBusyAction(key);
    try {
      const res = await fetch("/api/speech/session", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        showToast("Update failed");
        return null;
      }
      const data = await res.json();
      const updated = data.session as SpeechSessionHostState;
      setStorageMode(updated.storageMode);
      showToast(message);
      return updated;
    } catch {
      showToast("Network error");
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handleApplyLabels = async () => {
    const updated = await patchSession(
      { activeCategory: draftCategory, winnerName: draftWinner },
      "labels",
      "Stage header updated"
    );
    if (!updated) return;
    clearSignalRef.current = updated.clearSignal;
    const nextPublic: SpeechSessionPublicState = {
      activeCategory: updated.activeCategory,
      winnerName: updated.winnerName,
      isLocked: updated.isLocked,
      clearSignal: updated.clearSignal,
      updatedAt: updated.updatedAt,
    };
    setSessionState(nextPublic);
    broadcastHostState(nextPublic);
  };

  const handleClearScreen = async () => {
    const updated = await patchSession(
      { clearScreen: true },
      "clear",
      "Stage cleared"
    );
    if (!updated) return;
    clearSignalRef.current = updated.clearSignal;
    const nextPublic: SpeechSessionPublicState = {
      activeCategory: updated.activeCategory,
      winnerName: updated.winnerName,
      isLocked: updated.isLocked,
      clearSignal: updated.clearSignal,
      updatedAt: updated.updatedAt,
    };
    setSessionState(nextPublic);
    lastSeqBySenderRef.current.clear();
    setSpeechText("");
    setIsTyping(false);
    broadcastHostState(nextPublic);
  };

  const handleToggleLock = async () => {
    const nextLocked = !sessionState.isLocked;
    const updated = await patchSession(
      { isLocked: nextLocked },
      "lock",
      nextLocked ? "Typing locked" : "Typing unlocked"
    );
    if (!updated) return;
    clearSignalRef.current = updated.clearSignal;
    const nextPublic: SpeechSessionPublicState = {
      activeCategory: updated.activeCategory,
      winnerName: updated.winnerName,
      isLocked: updated.isLocked,
      clearSignal: updated.clearSignal,
      updatedAt: updated.updatedAt,
    };
    setSessionState(nextPublic);
    broadcastHostState(nextPublic);
  };

  const handleRotateLink = async () => {
    setBusyAction("rotate");
    try {
      if (channelRef.current) {
        const payload: SessionRotatedPayload = { rotatedAt: Date.now() };
        await channelRef.current.send({
          type: "broadcast",
          event: SPEECH_EVENTS.SESSION_ROTATED,
          payload,
        });
      }

      const res = await fetch("/api/speech/session", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rotateToken: true,
          resetLabels: resetLabelsOnRotate,
        }),
      });
      if (!res.ok) {
        showToast("Failed to rotate link");
        return;
      }
      const data = await res.json();
      const updated = data.session as SpeechSessionHostState;
      setStorageMode(updated.storageMode);
      clearSignalRef.current = updated.clearSignal;
      setSessionState({
        activeCategory: updated.activeCategory,
        winnerName: updated.winnerName,
        isLocked: updated.isLocked,
        clearSignal: updated.clearSignal,
        updatedAt: updated.updatedAt,
      });
      setDraftCategory(updated.activeCategory);
      setDraftWinner(updated.winnerName);
      lastSeqBySenderRef.current.clear();
      setSpeechText("");
      setIsTyping(false);
      setWinnerPresent(false);
      setRoomToken(updated.roomToken);
      showToast("Rotated to new winner link");
    } catch {
      showToast("Network error rotating link");
    } finally {
      setBusyAction(null);
    }
  };

  const handleFontSizeChange = (nextPx: number) => {
    const clamped = clampStageFontPx(nextPx);
    setFontSizePx(clamped);
    try {
      window.localStorage.setItem(FONT_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage errors
    }
    const channel = channelRef.current;
    if (channel) {
      const payload: HostDisplayPayload = {
        fontSizePx: clamped,
        updatedAt: Date.now(),
      };
      void channel.send({
        type: "broadcast",
        event: SPEECH_EVENTS.HOST_DISPLAY,
        payload,
      });
    }
  };

  const copyLink = async (kind: "winner" | "stage") => {
    try {
      const url =
        kind === "winner"
          ? `${window.location.origin}/speech/${encodeURIComponent(roomToken)}`
          : `${window.location.origin}/stage?token=${encodeURIComponent(
              roomToken
            )}`;
      await navigator.clipboard.writeText(url);
      setCopiedKey(kind);
      showToast(
        kind === "winner" ? "Winner link copied" : "Read-only stage link copied"
      );
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showToast("Could not copy link");
    }
  };

  const wordCount = countWords(speechText);
  const winnerPath = `/speech/${encodeURIComponent(roomToken)}`;

  return (
    <div className="min-h-[100dvh] bg-[#060609] text-zinc-100">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.12] bg-white/[0.04]">
              <img
                src="/logos/mywav-icon.png"
                alt="MYWAV Awards 2026"
                className="h-6 w-6 object-contain"
              />
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-zinc-500">
                MYWAV Awards 2026
              </p>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
                Speech Stage Control Panel
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium",
                connectionState === "connected"
                  ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
                  : connectionState === "disabled"
                    ? "border-amber-400/30 bg-amber-500/10 text-amber-200"
                    : "border-amber-400/25 bg-amber-500/10 text-amber-200"
              )}
            >
              {connectionState === "connected" ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : connectionState === "disabled" ? (
                <AlertTriangle className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              <span>
                {connectionState === "connected"
                  ? winnerPresent
                    ? "Winner Connected"
                    : "Awaiting Winner"
                  : connectionState === "disabled"
                    ? "Realtime Disabled"
                    : "Reconnecting..."}
              </span>
            </span>

            <Link
              href="/stage"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-black transition hover:bg-zinc-200"
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>Open /stage</span>
            </Link>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.09] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Portal</span>
            </Link>
          </div>
        </header>

        {!realtimeReady && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <span>
              Missing <code>NEXT_PUBLIC_SUPABASE_URL</code> or{" "}
              <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>. Configure these env
              vars to enable live Supabase Realtime Broadcast.
            </span>
          </div>
        )}

        {storageMode === "memory" && (
          <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
            Running in in-memory fallback mode. Run{" "}
            <code className="font-mono">
              supabase/migrations/2026_live_speech_stage.sql
            </code>{" "}
            to persist the room token and stage state across serverless
            instances.
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Controls */}
          <div className="space-y-5 lg:col-span-5">
            {/* Winner Link Card */}
            <section className="rounded-3xl border border-white/[0.1] bg-[#0D0D13] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-white">
                  Winner Link (Zero-Login)
                </h2>
                <span className="rounded-full border border-white/[0.1] bg-black/40 px-2.5 py-0.5 font-mono text-[11px] text-zinc-300">
                  {roomToken}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => copyLink("winner")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-xs font-semibold text-black transition hover:bg-zinc-200"
                >
                  {copiedKey === "winner" ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedKey === "winner" ? "Copied!" : "Copy Winner Link"}
                  </span>
                </button>
                <Link
                  href={winnerPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.1]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open Editor</span>
                </Link>
              </div>

              <div className="space-y-2.5 border-t border-white/[0.08] pt-3">
                <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={resetLabelsOnRotate}
                    onChange={(e) => setResetLabelsOnRotate(e.target.checked)}
                    className="rounded border-white/20 bg-black accent-white"
                  />
                  <span>Clear category &amp; winner name when rotating</span>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleRotateLink}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.06] px-3 py-2 text-xs font-medium text-white transition hover:bg-white/[0.12] disabled:opacity-50"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>
                      {busyAction === "rotate"
                        ? "Rotating..."
                        : "Rotate Winner Link"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyLink("stage")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
                  >
                    {copiedKey === "stage" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>Read-Only Stage</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Stage Header Card */}
            <section className="rounded-3xl border border-white/[0.1] bg-[#0D0D13] p-5 space-y-3">
              <h2 className="font-display text-sm font-bold text-white">
                Category &amp; Winner Label
              </h2>
              <input
                type="text"
                list="control-stage-categories"
                value={draftCategory}
                onChange={(e) => setDraftCategory(e.target.value)}
                placeholder="Active Category (optional)"
                className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
              />
              <datalist id="control-stage-categories">
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.name} />
                ))}
              </datalist>
              <input
                type="text"
                value={draftWinner}
                onChange={(e) => setDraftWinner(e.target.value)}
                placeholder="Winner Name (optional)"
                className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
              />
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleApplyLabels}
                className="w-full rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black transition hover:bg-zinc-200 disabled:opacity-50"
              >
                {busyAction === "labels" ? "Applying..." : "Update Stage Header"}
              </button>
            </section>

            {/* Stage Actions & Typography Card */}
            <section className="rounded-3xl border border-white/[0.1] bg-[#0D0D13] p-5 space-y-4">
              <h2 className="font-display text-sm font-bold text-white">
                Live Actions &amp; Typography
              </h2>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleClearScreen}
                  className="inline-flex flex-col items-center justify-center gap-1 rounded-xl border border-white/[0.12] bg-white/[0.04] px-2 py-2.5 text-[11px] font-medium text-zinc-200 transition hover:bg-white/[0.1] disabled:opacity-50"
                >
                  <Eraser className="h-4 w-4" />
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleToggleLock}
                  className={cn(
                    "inline-flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-[11px] font-medium transition disabled:opacity-50",
                    sessionState.isLocked
                      ? "border-amber-300/40 bg-amber-500/20 text-amber-100"
                      : "border-white/[0.12] bg-white/[0.04] text-zinc-200 hover:bg-white/[0.1]"
                  )}
                >
                  {sessionState.isLocked ? (
                    <Unlock className="h-4 w-4" />
                  ) : (
                    <Lock className="h-4 w-4" />
                  )}
                  <span>{sessionState.isLocked ? "Unlock" : "Lock"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    broadcastSyncRequest();
                    showToast("Sync requested");
                  }}
                  className="inline-flex flex-col items-center justify-center gap-1 rounded-xl border border-white/[0.12] bg-white/[0.04] px-2 py-2.5 text-[11px] font-medium text-zinc-200 transition hover:bg-white/[0.1]"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Sync</span>
                </button>
              </div>

              <div className="space-y-2.5 border-t border-white/[0.08] pt-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
                    Stage Font Size
                  </span>
                  <span className="font-mono text-xs tabular-nums text-zinc-300">
                    {fontSizePx}px
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {STAGE_FONT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleFontSizeChange(preset.px)}
                      className={cn(
                        "rounded-lg border py-1.5 text-xs font-semibold transition",
                        fontSizePx === preset.px
                          ? "border-white bg-white text-black"
                          : "border-white/[0.1] bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1]"
                      )}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={MIN_STAGE_FONT_PX}
                  max={MAX_STAGE_FONT_PX}
                  step={2}
                  value={fontSizePx}
                  onChange={(e) => handleFontSizeChange(Number(e.target.value))}
                  className="w-full accent-white"
                />
              </div>
            </section>
          </div>

          {/* Right Column: Live Stage Monitor */}
          <section className="flex flex-col rounded-3xl border border-white/[0.1] bg-[#0B0B10] overflow-hidden lg:col-span-7 min-h-[420px]">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-white/[0.02] px-5 py-3.5">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
                  Live Stage Monitor
                </p>
                <p className="text-xs font-medium text-zinc-300">
                  {sessionState.activeCategory || "No category set"}
                  {sessionState.winnerName ? ` · ${sessionState.winnerName}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {sessionState.isLocked && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.15] bg-white/[0.08] px-2.5 py-0.5 text-[10px] font-medium text-zinc-200">
                    <Lock className="h-3 w-3" />
                    Locked
                  </span>
                )}
                <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                  {wordCount} {wordCount === 1 ? "word" : "words"}
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 sm:p-8">
              {speechText.trim().length > 0 ? (
                <p
                  dir="auto"
                  className="whitespace-pre-wrap break-words font-display text-xl sm:text-2xl leading-relaxed text-zinc-100 [unicode-bidi:plaintext]"
                >
                  {speechText}
                </p>
              ) : (
                <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center text-zinc-500 space-y-2">
                  <p className="text-sm font-medium text-zinc-400">
                    No speech text yet
                  </p>
                  <p className="text-xs max-w-xs">
                    Copy the winner link above and DM it to the winner. Their
                    words will appear here and on <code>/stage</code> in real
                    time.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-white/[0.08] bg-white/[0.02] px-5 py-3 text-xs text-zinc-400">
              <span>
                {isTyping
                  ? "Winner is typing..."
                  : winnerPresent
                    ? "Winner connected and idle"
                    : "Waiting for winner to open link"}
              </span>
              <span className="font-mono text-[10px] text-zinc-500">
                Press H on /stage for Clean Mode
              </span>
            </div>
          </section>
        </div>
      </div>

      {toast && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full border border-white/[0.18] bg-zinc-900/95 px-4 py-2 text-xs font-medium text-white shadow-2xl backdrop-blur-md">
          {toast}
        </div>
      )}
    </div>
  );
}
