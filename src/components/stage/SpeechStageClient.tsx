"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import {
  AlertTriangle,
  ArrowDown,
  Check,
  Copy,
  Eraser,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCw,
  SlidersHorizontal,
  Unlock,
  Wifi,
  WifiOff,
  X,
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
import { cn } from "@/lib/utils";

const FONT_STORAGE_KEY = "mywav_stage_font_px";
const TYPING_DECAY_MS = 2200;

export interface StageCategoryOption {
  id: number;
  name: string;
  tier: string;
}

interface SpeechStageClientProps {
  initialSession: SpeechSessionHostState | SpeechSessionPublicState;
  roomToken: string;
  isHost: boolean;
  categories: StageCategoryOption[];
  hasRealtimeEnv: boolean;
  readOnlyTokenMode?: boolean;
}

function createRequesterId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `stage-${Math.random().toString(36).slice(2, 10)}`;
}

function isHostSession(
  s: SpeechSessionHostState | SpeechSessionPublicState
): s is SpeechSessionHostState {
  return "storageMode" in s;
}

export function SpeechStageClient({
  initialSession,
  roomToken: initialRoomToken,
  isHost,
  categories,
  hasRealtimeEnv,
  readOnlyTokenMode = false,
}: SpeechStageClientProps) {
  const canControl = isHost && !readOnlyTokenMode;
  const realtimeReady = hasRealtimeEnv && hasPublicSupabaseEnv();

  const [roomToken, setRoomToken] = useState(initialRoomToken);
  const [storageMode, setStorageMode] = useState<"supabase" | "memory">(
    isHostSession(initialSession) ? initialSession.storageMode : "supabase"
  );
  const [sessionState, setSessionState] = useState<SpeechSessionPublicState>({
    activeCategory: initialSession.activeCategory,
    winnerName: initialSession.winnerName,
    isLocked: initialSession.isLocked,
    clearSignal: initialSession.clearSignal,
    updatedAt: initialSession.updatedAt,
  });

  const [speechText, setSpeechText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [winnerPresent, setWinnerPresent] = useState(false);
  const [connectionState, setConnectionState] = useState<StageConnectionState>(
    realtimeReady ? "connecting" : "disabled"
  );

  // Stage presentation controls
  const [fontSizePx, setFontSizePx] = useState(DEFAULT_STAGE_FONT_PX);
  const [cleanMode, setCleanMode] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);

  // Host form state
  const [draftCategory, setDraftCategory] = useState(
    initialSession.activeCategory
  );
  const [draftWinner, setDraftWinner] = useState(initialSession.winnerName);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedWinner, setCopiedWinner] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const supabaseRef = useRef<SupabaseClient | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const requesterIdRef = useRef<string>(createRequesterId());
  const typingTimerRef = useRef<number | null>(null);
  const retrySyncTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastSeqBySenderRef = useRef<Map<string, number>>(new Map());
  const clearSignalRef = useRef(initialSession.clearSignal);
  const speechTextRef = useRef("");
  const autoScrollPausedRef = useRef(false);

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

  // Load saved font size preference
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

  const persistFontSize = useCallback((nextPx: number) => {
    const clamped = clampStageFontPx(nextPx);
    setFontSizePx(clamped);
    try {
      window.localStorage.setItem(FONT_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage errors
    }
    return clamped;
  }, []);

  const broadcastSyncRequest = useCallback(() => {
    const channel = channelRef.current;
    if (!channel) return;
    const payload: SyncRequestPayload = {
      requesterId: requesterIdRef.current,
      requestedAt: Date.now(),
    };
    void channel.send({
      type: "broadcast",
      event: SPEECH_EVENTS.SYNC_REQUEST,
      payload,
    });
  }, []);

  const refreshHostSessionFromServer = useCallback(async () => {
    if (!canControl) return;
    try {
      const res = await fetch("/api/speech/session?mode=host", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      const next = data.session as SpeechSessionHostState | undefined;
      if (!next) return;

      setStorageMode(next.storageMode);
      const prevSignal = clearSignalRef.current;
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

      if (next.roomToken && next.roomToken !== roomToken) {
        lastSeqBySenderRef.current.clear();
        speechTextRef.current = "";
        setSpeechText("");
        setIsTyping(false);
        setWinnerPresent(false);
        setRoomToken(next.roomToken);
        showToast("Switched to rotated winner link");
      } else if (next.clearSignal > prevSignal) {
        speechTextRef.current = "";
        setSpeechText("");
        setIsTyping(false);
      }
    } catch {
      // Ignore transient refresh errors
    }
  }, [canControl, roomToken, showToast]);

  const checkReadOnlyTokenStillValid = useCallback(async () => {
    if (canControl) return;
    try {
      const res = await fetch(
        `/api/speech/session?token=${encodeURIComponent(roomToken)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (!data.valid) {
        setSessionExpired(true);
        setConnectionState("offline");
      }
    } catch {
      // Ignore transient errors
    }
  }, [canControl, roomToken]);

  const scrollToBottom = useCallback((smooth = true) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
    autoScrollPausedRef.current = false;
    setAutoScrollPaused(false);
  }, []);

  // Auto-scroll when speech text grows (unless host scrolled up)
  useEffect(() => {
    if (!autoScrollPausedRef.current) {
      const el = scrollRef.current;
      if (el) {
        el.scrollTo({
          top: el.scrollHeight,
          behavior: "smooth",
        });
      }
    }
  }, [speechText, isTyping]);

  const handleScrollViewport = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const paused = distanceFromBottom > 120;
    if (paused !== autoScrollPausedRef.current) {
      autoScrollPausedRef.current = paused;
      setAutoScrollPaused(paused);
    }
  };

  // Subscribe to Realtime channel
  useEffect(() => {
    if (!realtimeReady || sessionExpired || !roomToken) {
      if (!realtimeReady) setConnectionState("disabled");
      return;
    }

    if (!supabaseRef.current) {
      supabaseRef.current = createClient();
    }
    const supabase = supabaseRef.current;
    const channelName = getSpeechChannelName(roomToken);

    setConnectionState(navigator.onLine ? "connecting" : "reconnecting");
    setWinnerPresent(false);

    const channel = supabase.channel(channelName, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: requesterIdRef.current },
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
        if (typeof update.seq === "number" && update.seq <= prevSeq) {
          return;
        }
        if (typeof update.seq === "number") {
          lastSeqBySenderRef.current.set(senderKey, update.seq);
        }

        speechTextRef.current = update.text;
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

        const updatedState: SpeechSessionPublicState = {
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
        setSessionState(updatedState);
        setDraftCategory(updatedState.activeCategory);
        setDraftWinner(updatedState.winnerName);

        if (nextSignal > prevSignal) {
          lastSeqBySenderRef.current.clear();
          speechTextRef.current = "";
          setSpeechText("");
          setIsTyping(false);
          autoScrollPausedRef.current = false;
          setAutoScrollPaused(false);
        }
      }
    );

    channel.on(
      "broadcast",
      { event: SPEECH_EVENTS.HOST_DISPLAY },
      ({ payload }) => {
        const display = payload as HostDisplayPayload | undefined;
        if (!display || typeof display.fontSizePx !== "number") return;
        persistFontSize(display.fontSizePx);
      }
    );

    channel.on("broadcast", { event: SPEECH_EVENTS.SESSION_ROTATED }, () => {
      if (canControl) {
        void refreshHostSessionFromServer();
      } else {
        void checkReadOnlyTokenStillValid();
      }
    });

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setConnectionState("connected");
        void channel.track({
          role: canControl ? "stage_host" : "stage_viewer",
          connectedAt: Date.now(),
        });
        broadcastSyncRequest();

        if (retrySyncTimerRef.current !== null) {
          window.clearTimeout(retrySyncTimerRef.current);
        }
        retrySyncTimerRef.current = window.setTimeout(() => {
          if (speechTextRef.current.length === 0) {
            broadcastSyncRequest();
          }
          retrySyncTimerRef.current = null;
        }, 700);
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
      if (retrySyncTimerRef.current !== null) {
        window.clearTimeout(retrySyncTimerRef.current);
        retrySyncTimerRef.current = null;
      }
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [
    realtimeReady,
    sessionExpired,
    roomToken,
    canControl,
    broadcastSyncRequest,
    checkReadOnlyTokenStillValid,
    persistFontSize,
    refreshHostSessionFromServer,
  ]);

  // Monitor fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Keyboard shortcut: 'H' toggles clean mode (when not typing in an input)
  useEffect(() => {
    if (!canControl) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (event.key.toLowerCase() === "h" && !event.metaKey && !event.ctrlKey) {
        setCleanMode((prev) => {
          const next = !prev;
          if (next) setControlsOpen(false);
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canControl]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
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

  const applyFontSizeAndBroadcast = (nextPx: number) => {
    const clamped = persistFontSize(nextPx);
    const channel = channelRef.current;
    if (channel && canControl) {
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

  const patchHostSession = async (
    body: Record<string, unknown>,
    actionKey: string,
    successToast: string
  ): Promise<SpeechSessionHostState | null> => {
    if (!canControl) return null;
    setBusyAction(actionKey);
    try {
      const res = await fetch("/api/speech/session", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        showToast("Failed to update stage");
        return null;
      }
      const data = await res.json();
      const updated = data.session as SpeechSessionHostState;
      setStorageMode(updated.storageMode);
      showToast(successToast);
      return updated;
    } catch {
      showToast("Network error updating stage");
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handleApplyLabels = async () => {
    const updated = await patchHostSession(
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
    const updated = await patchHostSession(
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
    speechTextRef.current = "";
    setSpeechText("");
    setIsTyping(false);
    autoScrollPausedRef.current = false;
    setAutoScrollPaused(false);
    broadcastHostState(nextPublic);
  };

  const handleToggleLock = async () => {
    const nextLocked = !sessionState.isLocked;
    const updated = await patchHostSession(
      { isLocked: nextLocked },
      "lock",
      nextLocked ? "Winner typing locked" : "Winner typing unlocked"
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
    if (!canControl) return;
    setBusyAction("rotate");
    try {
      // Broadcast revocation signal WITHOUT any new token before switching channels
      if (channelRef.current) {
        const rotatedPayload: SessionRotatedPayload = { rotatedAt: Date.now() };
        await channelRef.current.send({
          type: "broadcast",
          event: SPEECH_EVENTS.SESSION_ROTATED,
          payload: rotatedPayload,
        });
      }

      const res = await fetch("/api/speech/session", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rotateToken: true }),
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
      lastSeqBySenderRef.current.clear();
      speechTextRef.current = "";
      setSpeechText("");
      setIsTyping(false);
      setWinnerPresent(false);
      setRoomToken(updated.roomToken);
      showToast("New winner link generated");
    } catch {
      showToast("Network error rotating link");
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyWinnerLink = async () => {
    try {
      const link = `${window.location.origin}/speech/${encodeURIComponent(
        roomToken
      )}`;
      await navigator.clipboard.writeText(link);
      setCopiedWinner(true);
      showToast("Winner link copied");
      window.setTimeout(() => setCopiedWinner(false), 1800);
    } catch {
      showToast("Could not copy link");
    }
  };

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await stageRef.current?.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  };

  const wordCount = countWords(speechText);

  if (sessionExpired) {
    return (
      <div className="h-screen w-screen bg-[#060609] text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md rounded-3xl border border-white/[0.1] bg-[#0D0D12] p-8 text-center space-y-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-zinc-500">
            MYWAV Awards 2026
          </p>
          <h1 className="font-display text-2xl font-bold text-white">
            Stage Link Rotated
          </h1>
          <p className="text-sm text-zinc-400">
            This read-only stage preview link has expired. Ask the host for the
            new stage link.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={stageRef}
      className="relative h-screen w-screen overflow-hidden bg-[#060609] text-zinc-50 flex flex-col select-text"
    >
      {/* Subtle Monochrome Radial Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(ellipse 75% 42% at 50% -10%, rgba(255,255,255,0.06) 0%, rgba(212,175,55,0.03) 40%, transparent 72%)",
        }}
      />

      {/* Top Presentation Header */}
      <header className="relative z-10 shrink-0 border-b border-white/[0.08] bg-[#060609]/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-4 px-6 py-4 sm:px-10">
          {/* Brand Crest */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.14] bg-white/[0.05]">
              <img
                src="/logos/mywav-icon.png"
                alt="MYWAV Awards 2026"
                className="h-5 w-5 object-contain"
              />
            </div>
            <div className="leading-none">
              <p className="font-display text-sm font-bold tracking-[0.04em] text-white">
                MYWAV AWARDS 2026
              </p>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.22em] text-zinc-500">
                Live Winner Speech
              </p>
            </div>
          </div>

          {/* Center Status */}
          <div className="flex items-center gap-2">
            {!cleanMode && (
              <>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium",
                    connectionState === "connected"
                      ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
                      : connectionState === "disabled"
                        ? "border-amber-400/30 bg-amber-500/10 text-amber-200"
                        : "border-amber-400/25 bg-amber-500/10 text-amber-200"
                  )}
                >
                  {connectionState === "connected" ? (
                    <Wifi className="h-3 w-3" />
                  ) : connectionState === "disabled" ? (
                    <AlertTriangle className="h-3 w-3" />
                  ) : (
                    <WifiOff className="h-3 w-3" />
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

                {sessionState.isLocked && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.14] bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-zinc-200">
                    <Lock className="h-3 w-3" />
                    <span>Locked</span>
                  </span>
                )}
              </>
            )}

            {/* Quick Host Bar Buttons (Hidden in Clean Mode) */}
            {canControl && !cleanMode && (
              <div className="ml-1 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setControlsOpen((prev) => !prev)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition",
                    controlsOpen
                      ? "border-white/40 bg-white text-black"
                      : "border-white/[0.14] bg-white/[0.05] text-zinc-200 hover:bg-white/[0.12]"
                  )}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Controls</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCleanMode(true);
                    setControlsOpen(false);
                  }}
                  title="Clean Mode for Discord Stage (shortcut: H)"
                  className="inline-flex items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.04] p-1.5 text-zinc-300 transition hover:bg-white/[0.1] hover:text-white"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  title="Toggle Fullscreen"
                  className="inline-flex items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.04] p-1.5 text-zinc-300 transition hover:bg-white/[0.1] hover:text-white"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Active Category & Winner Name Stage Banner */}
        {(sessionState.activeCategory || sessionState.winnerName) && (
          <div className="border-t border-white/[0.06] bg-white/[0.02]">
            <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-6 py-4 sm:px-10">
              <div className="min-w-0">
                {sessionState.activeCategory && (
                  <p className="font-mono text-xs sm:text-sm uppercase tracking-[0.22em] text-zinc-400">
                    {sessionState.activeCategory}
                  </p>
                )}
                {sessionState.winnerName && (
                  <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
                    {sessionState.winnerName}
                  </h1>
                )}
              </div>
              {!cleanMode && wordCount > 0 && (
                <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                  {wordCount} {wordCount === 1 ? "word" : "words"}
                </span>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Realtime Env Fallback Banner */}
      {!realtimeReady && (
        <div
          role="alert"
          className="relative z-10 shrink-0 border-b border-amber-400/25 bg-amber-500/10 px-6 py-2.5 text-center text-xs text-amber-100"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
            Missing <code>NEXT_PUBLIC_SUPABASE_URL</code> or{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> — live Realtime streaming
            is disabled.
          </span>
        </div>
      )}

      {/* Main Live Speech Viewport */}
      <main
        ref={scrollRef}
        onScroll={handleScrollViewport}
        className="relative z-10 flex-1 overflow-y-auto px-6 py-10 sm:px-12 sm:py-14 lg:px-16"
      >
        <div className="mx-auto flex min-h-full w-full max-w-[1280px] flex-col justify-center">
          {speechText.trim().length > 0 ? (
            <div className="space-y-6 pb-20">
              <p
                dir="auto"
                style={{
                  fontSize: `${fontSizePx}px`,
                  lineHeight: 1.38,
                }}
                className="whitespace-pre-wrap break-words font-display font-medium tracking-[-0.02em] text-zinc-50 [unicode-bidi:plaintext]"
              >
                {speechText}
                {isTyping && (
                  <span
                    aria-hidden="true"
                    className="ml-1 inline-block h-[0.88em] w-[3px] translate-y-[0.1em] animate-pulse rounded-full bg-white/85 align-baseline"
                  />
                )}
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center text-center py-12 space-y-5">
              <div className="h-px w-16 bg-white/20" />
              <div className="space-y-2">
                <p className="font-mono text-xs uppercase tracking-[0.3em] text-zinc-500">
                  MYWAV Awards 2026
                </p>
                <p className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-zinc-200/90">
                  Waiting for winner&apos;s speech
                </p>
                <p className="text-sm sm:text-base text-zinc-500">
                  {winnerPresent
                    ? "Winner is connected — words will appear here live."
                    : "Share the winner link to begin streaming live."}
                </p>
              </div>
              <div className="h-px w-16 bg-white/20" />
            </div>
          )}
        </div>
      </main>

      {/* Bottom Subtle Typing Indicator & Jump-to-Live */}
      <footer className="pointer-events-none relative z-10 flex shrink-0 items-center justify-between gap-4 px-6 pb-5 pt-2 sm:px-10">
        <div className="h-7 flex items-center">
          {isTyping && (
            <div className="inline-flex items-center gap-2.5 rounded-full border border-white/[0.12] bg-black/70 px-3.5 py-1 text-xs font-medium text-zinc-200 backdrop-blur-md">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-white [animation-delay:-0.25s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-white [animation-delay:-0.12s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-white" />
              </span>
              <span>Winner is typing...</span>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {autoScrollPaused && (
            <button
              type="button"
              onClick={() => scrollToBottom(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.2] bg-white px-3.5 py-1.5 text-xs font-semibold text-black shadow-lg transition hover:bg-zinc-200"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span>Jump to live</span>
            </button>
          )}
        </div>
      </footer>

      {/* Faint Corner Restore Button in Clean Mode */}
      {canControl && cleanMode && (
        <button
          type="button"
          onClick={() => setCleanMode(false)}
          title="Show host controls (shortcut: H)"
          className="fixed bottom-4 right-4 z-30 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/60 px-3 py-1.5 text-[11px] font-medium text-zinc-300 opacity-15 backdrop-blur-md transition hover:opacity-100"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Show Controls (H)</span>
        </button>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full border border-white/[0.18] bg-zinc-900/95 px-4 py-2 text-xs font-medium text-white shadow-2xl backdrop-blur-md">
          {toast}
        </div>
      )}

      {/* Collapsible Floating Host Controls Drawer */}
      {canControl && controlsOpen && !cleanMode && (
        <aside
          aria-label="Host speech controls"
          className="fixed right-4 top-20 z-40 w-[min(360px,calc(100vw-2rem))] max-h-[calc(100vh-6rem)] overflow-y-auto rounded-3xl border border-white/[0.12] bg-[#0D0D13]/95 p-5 shadow-[0_24px_70px_rgba(0,0,0,0.65)] backdrop-blur-2xl space-y-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-white">
                Host Controls
              </h2>
              <p className="text-[11px] text-zinc-500">
                Room <span className="font-mono text-zinc-300">{roomToken}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setControlsOpen(false)}
              className="rounded-full border border-white/[0.1] bg-white/[0.04] p-1.5 text-zinc-400 hover:bg-white/[0.1] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {storageMode === "memory" && (
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
              Using in-memory fallback (run{" "}
              <code className="font-mono">2026_live_speech_stage.sql</code> for
              persistent multi-instance room state).
            </div>
          )}

          {/* Category & Winner Name */}
          <div className="space-y-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              Stage Header
            </p>
            <input
              type="text"
              list="mywav-stage-categories"
              value={draftCategory}
              onChange={(e) => setDraftCategory(e.target.value)}
              placeholder="Active Category (optional)"
              className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
            />
            <datalist id="mywav-stage-categories">
              {categories.map((cat) => (
                <option key={cat.id} value={cat.name} />
              ))}
            </datalist>
            <input
              type="text"
              value={draftWinner}
              onChange={(e) => setDraftWinner(e.target.value)}
              placeholder="Winner Name (optional)"
              className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
            />
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleApplyLabels}
              className="w-full rounded-xl bg-white px-3 py-2 text-xs font-semibold text-black transition hover:bg-zinc-200 disabled:opacity-50"
            >
              {busyAction === "labels" ? "Updating..." : "Update Stage Header"}
            </button>
          </div>

          {/* Font Size Presets + Slider */}
          <div className="space-y-2.5 border-t border-white/[0.08] pt-4">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
                Typography Size
              </p>
              <span className="font-mono text-[11px] tabular-nums text-zinc-300">
                {fontSizePx}px
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {STAGE_FONT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyFontSizeAndBroadcast(preset.px)}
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
              onChange={(e) => applyFontSizeAndBroadcast(Number(e.target.value))}
              className="w-full accent-white"
            />
          </div>

          {/* Winner Link Actions */}
          <div className="space-y-2 border-t border-white/[0.08] pt-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              Winner Link
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyWinnerLink}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.06] px-3 py-2 text-xs font-medium text-white transition hover:bg-white/[0.12]"
              >
                {copiedWinner ? (
                  <Check className="h-3.5 w-3.5 text-emerald-300" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedWinner ? "Copied!" : "Copy Link"}</span>
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleRotateLink}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.06] px-3 py-2 text-xs font-medium text-white transition hover:bg-white/[0.12] disabled:opacity-50"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>{busyAction === "rotate" ? "Rotating..." : "Rotate"}</span>
              </button>
            </div>
          </div>

          {/* Live Stage Actions */}
          <div className="space-y-2 border-t border-white/[0.08] pt-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              Live Controls
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleClearScreen}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.1] disabled:opacity-50"
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>Clear Screen</span>
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleToggleLock}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition disabled:opacity-50",
                  sessionState.isLocked
                    ? "border-amber-300/40 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30"
                    : "border-white/[0.12] bg-white/[0.04] text-zinc-200 hover:bg-white/[0.1]"
                )}
              >
                {sessionState.isLocked ? (
                  <Unlock className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                <span>{sessionState.isLocked ? "Unlock" : "Lock Typing"}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                broadcastSyncRequest();
                showToast("Sync requested");
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Request Sync</span>
            </button>
          </div>

          {/* Open Companion Control Panel */}
          <div className="border-t border-white/[0.08] pt-3">
            <Link
              href="/stage/control"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-[11px] font-medium text-zinc-400 transition hover:bg-white/[0.07] hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open Remote Control Panel</span>
            </Link>
          </div>
        </aside>
      )}
    </div>
  );
}
