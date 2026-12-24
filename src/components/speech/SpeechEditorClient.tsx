"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import {
  AlertTriangle,
  Check,
  Copy,
  Link2Off,
  Lock,
  RotateCcw,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import { createClient, hasPublicSupabaseEnv } from "@/lib/supabase/client";
import {
  SPEECH_EVENTS,
  countWords,
  getSpeechChannelName,
  type HostStatePayload,
  type SpeechConnectionState,
  type SpeechSessionPublicState,
  type SpeechUpdatePayload,
} from "@/lib/speech-protocol";
import { copyTextToClipboard } from "@/components/speech/useHostSpeechRoom";
import { cn } from "@/lib/utils";

const THROTTLE_MS = 80;
const TYPING_IDLE_MS = 1800;
const UNDO_WINDOW_MS = 5000;
const VISIBILITY_DEBOUNCE_MS = 300;

interface SpeechEditorClientProps {
  roomToken: string;
  initialValid: boolean;
  initialSession: SpeechSessionPublicState | null;
  hasRealtimeEnv: boolean;
}

function getDraftStorageKey(roomToken: string, clearSignal: number): string {
  return `mywav_speech_draft:${roomToken}:${clearSignal}`;
}

function createSenderId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `winner-${Math.random().toString(36).slice(2, 10)}`;
}

export function SpeechEditorClient({
  roomToken,
  initialValid,
  initialSession,
  hasRealtimeEnv,
}: SpeechEditorClientProps) {
  const realtimeReady = hasRealtimeEnv && hasPublicSupabaseEnv();

  const [isValid, setIsValid] = useState(initialValid);
  const [endedByHost, setEndedByHost] = useState(!initialValid);
  const [hadActiveSession] = useState(initialValid);
  const [sessionState, setSessionState] = useState<SpeechSessionPublicState>(
    initialSession ?? {
      activeCategory: "",
      winnerName: "",
      isLocked: false,
      clearSignal: 0,
      updatedAt: new Date().toISOString(),
    }
  );
  const [text, setText] = useState("");
  const [connectionState, setConnectionState] = useState<SpeechConnectionState>(
    !initialValid
      ? "offline"
      : realtimeReady
        ? "connecting"
        : "disabled"
  );
  const [hostNotice, setHostNotice] = useState<string | null>(null);
  const [undoDraft, setUndoDraft] = useState<string | null>(null);
  const [copiedSpeech, setCopiedSpeech] = useState(false);

  const supabaseRef = useRef<SupabaseClient | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const senderIdRef = useRef<string>(createSenderId());
  const seqRef = useRef(0);
  const latestTextRef = useRef("");
  const clearSignalRef = useRef(initialSession?.clearSignal ?? 0);
  const isLockedRef = useRef(Boolean(initialSession?.isLocked));
  const lastSendAtRef = useRef(0);
  const trailingTimerRef = useRef<number | null>(null);
  const typingIdleTimerRef = useRef<number | null>(null);
  const hostNoticeTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const visibilityTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const hydratedDraftRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (trailingTimerRef.current !== null) {
      window.clearTimeout(trailingTimerRef.current);
      trailingTimerRef.current = null;
    }
    if (typingIdleTimerRef.current !== null) {
      window.clearTimeout(typingIdleTimerRef.current);
      typingIdleTimerRef.current = null;
    }
  }, []);

  const showTransientNotice = useCallback((message: string) => {
    setHostNotice(message);
    if (hostNoticeTimerRef.current !== null) {
      window.clearTimeout(hostNoticeTimerRef.current);
    }
    hostNoticeTimerRef.current = window.setTimeout(() => {
      setHostNotice(null);
      hostNoticeTimerRef.current = null;
    }, 3200);
  }, []);

  const saveDraft = useCallback(
    (value: string, signal: number) => {
      try {
        const key = getDraftStorageKey(roomToken, signal);
        if (value.length === 0) {
          window.sessionStorage.removeItem(key);
        } else {
          window.sessionStorage.setItem(key, value);
        }
      } catch {
        // Ignore sessionStorage errors on restricted mobile contexts
      }
    },
    [roomToken]
  );

  const sendSpeechUpdate = useCallback((nextText: string, isTyping: boolean) => {
    const channel = channelRef.current;
    if (!channel) return;

    seqRef.current += 1;
    const payload: SpeechUpdatePayload = {
      text: nextText,
      seq: seqRef.current,
      sentAt: Date.now(),
      isTyping,
      senderId: senderIdRef.current,
      clearSignal: clearSignalRef.current,
    };

    void channel.send({
      type: "broadcast",
      event: SPEECH_EVENTS.SPEECH_UPDATE,
      payload,
    });
  }, []);

  const scheduleThrottledSend = useCallback(
    (nextText: string) => {
      const now = Date.now();
      const elapsed = now - lastSendAtRef.current;

      const emit = () => {
        lastSendAtRef.current = Date.now();
        sendSpeechUpdate(latestTextRef.current, true);
      };

      if (elapsed >= THROTTLE_MS) {
        if (trailingTimerRef.current !== null) {
          window.clearTimeout(trailingTimerRef.current);
          trailingTimerRef.current = null;
        }
        emit();
      } else {
        if (trailingTimerRef.current !== null) {
          window.clearTimeout(trailingTimerRef.current);
        }
        trailingTimerRef.current = window.setTimeout(() => {
          trailingTimerRef.current = null;
          emit();
        }, THROTTLE_MS - elapsed);
      }

      if (typingIdleTimerRef.current !== null) {
        window.clearTimeout(typingIdleTimerRef.current);
      }
      typingIdleTimerRef.current = window.setTimeout(() => {
        typingIdleTimerRef.current = null;
        sendSpeechUpdate(latestTextRef.current, false);
      }, TYPING_IDLE_MS);
    },
    [sendSpeechUpdate]
  );

  const markEndedByHost = useCallback(() => {
    clearTimers();
    setIsValid(false);
    setEndedByHost(true);
    setConnectionState("offline");
    setUndoDraft(null);
  }, [clearTimers]);

  const reverifyToken = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/speech/session?token=${encodeURIComponent(roomToken)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return false;
      const data = await res.json();
      if (!data.valid) {
        markEndedByHost();
        return false;
      }
      if (data.session) {
        const nextSession = data.session as SpeechSessionPublicState;
        const prevSignal = clearSignalRef.current;
        clearSignalRef.current = nextSession.clearSignal;
        isLockedRef.current = nextSession.isLocked;
        setSessionState(nextSession);

        if (nextSession.clearSignal > prevSignal) {
          saveDraft("", prevSignal);
          latestTextRef.current = "";
          setText("");
          saveDraft("", nextSession.clearSignal);
          showTransientNotice("Cleared by host");
        }
      }
      return true;
    } catch {
      // Ignore transient network errors
      return true;
    }
  }, [roomToken, markEndedByHost, saveDraft, showTransientNotice]);

  useEffect(() => {
    isLockedRef.current = sessionState.isLocked;
  }, [sessionState.isLocked]);

  // Hydrate draft from sessionStorage once on mount
  useEffect(() => {
    if (!isValid || hydratedDraftRef.current) return;
    hydratedDraftRef.current = true;
    try {
      const key = getDraftStorageKey(roomToken, clearSignalRef.current);
      const saved = window.sessionStorage.getItem(key);
      if (saved && saved.length > 0) {
        latestTextRef.current = saved;
        setText(saved);
      }
    } catch {
      // Ignore storage access errors
    }
  }, [isValid, roomToken]);

  // Auto-focus textarea immediately on load when valid and unlocked
  useEffect(() => {
    if (!isValid || sessionState.isLocked) return;
    const id = window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [isValid, sessionState.isLocked]);

  // Subscribe to Supabase Realtime Broadcast channel
  useEffect(() => {
    if (!isValid || !realtimeReady) {
      if (!realtimeReady) setConnectionState("disabled");
      return;
    }

    if (!supabaseRef.current) {
      supabaseRef.current = createClient();
    }
    const supabase = supabaseRef.current;
    const channelName = getSpeechChannelName(roomToken);

    setConnectionState(navigator.onLine ? "connecting" : "reconnecting");

    const channel = supabase.channel(channelName, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: senderIdRef.current },
      },
    });
    channelRef.current = channel;

    channel.on("broadcast", { event: SPEECH_EVENTS.SYNC_REQUEST }, () => {
      sendSpeechUpdate(latestTextRef.current, false);
    });

    channel.on(
      "broadcast",
      { event: SPEECH_EVENTS.HOST_STATE },
      ({ payload }) => {
        const next = payload as HostStatePayload | undefined;
        if (!next || typeof next !== "object") return;

        const prevSignal = clearSignalRef.current;
        const nextSignal = Number(next.clearSignal ?? prevSignal);
        const nextLocked = Boolean(next.isLocked);

        clearSignalRef.current = nextSignal;
        isLockedRef.current = nextLocked;

        setSessionState({
          activeCategory:
            typeof next.activeCategory === "string" ? next.activeCategory : "",
          winnerName:
            typeof next.winnerName === "string" ? next.winnerName : "",
          isLocked: nextLocked,
          clearSignal: nextSignal,
          updatedAt:
            typeof next.updatedAt === "string"
              ? next.updatedAt
              : new Date().toISOString(),
        });

        if (nextSignal > prevSignal) {
          saveDraft("", prevSignal);
          saveDraft("", nextSignal);
          latestTextRef.current = "";
          setText("");
          setUndoDraft(null);
          showTransientNotice("Cleared by host");
        }
      }
    );

    channel.on("broadcast", { event: SPEECH_EVENTS.SESSION_ROTATED }, () => {
      markEndedByHost();
      void reverifyToken();
    });

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setConnectionState("connected");
        void channel.track({
          role: "winner",
          connectedAt: Date.now(),
        });
        if (latestTextRef.current.length > 0) {
          sendSpeechUpdate(latestTextRef.current, false);
        }
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        setConnectionState("reconnecting");
      } else if (status === "CLOSED") {
        setConnectionState("offline");
      }
    });

    return () => {
      clearTimers();
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [
    isValid,
    realtimeReady,
    roomToken,
    clearTimers,
    markEndedByHost,
    reverifyToken,
    saveDraft,
    sendSpeechUpdate,
    showTransientNotice,
  ]);

  // Monitor browser online/offline transitions and visibility/focus resync
  useEffect(() => {
    if (!isValid || !realtimeReady) return;

    const handleOffline = () => {
      setConnectionState("reconnecting");
    };
    const handleOnline = () => {
      setConnectionState("reconnecting");
      void reverifyToken().then((stillValid) => {
        if (stillValid && channelRef.current) {
          setConnectionState("connected");
          sendSpeechUpdate(latestTextRef.current, false);
        }
      });
    };

    const scheduleForegroundSync = () => {
      if (visibilityTimerRef.current !== null) {
        window.clearTimeout(visibilityTimerRef.current);
      }
      visibilityTimerRef.current = window.setTimeout(() => {
        visibilityTimerRef.current = null;
        void reverifyToken().then((stillValid) => {
          if (stillValid && channelRef.current) {
            sendSpeechUpdate(latestTextRef.current, false);
          }
        });
      }, VISIBILITY_DEBOUNCE_MS);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        scheduleForegroundSync();
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", scheduleForegroundSync);
    return () => {
      if (visibilityTimerRef.current !== null) {
        window.clearTimeout(visibilityTimerRef.current);
        visibilityTimerRef.current = null;
      }
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", scheduleForegroundSync);
    };
  }, [isValid, realtimeReady, reverifyToken, sendSpeechUpdate]);

  useEffect(() => {
    return () => {
      if (hostNoticeTimerRef.current !== null) {
        window.clearTimeout(hostNoticeTimerRef.current);
      }
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleTextChange = (nextValue: string) => {
    if (endedByHost || sessionState.isLocked) return;
    setText(nextValue);
    latestTextRef.current = nextValue;
    saveDraft(nextValue, clearSignalRef.current);
    if (undoDraft !== null && nextValue.length > 0) {
      setUndoDraft(null);
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
        undoTimerRef.current = null;
      }
    }
    scheduleThrottledSend(nextValue);
  };

  const handleClearDraft = () => {
    if (endedByHost || sessionState.isLocked) return;
    const previous = latestTextRef.current;
    if (!previous) return;

    clearTimers();
    setUndoDraft(previous);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    undoTimerRef.current = window.setTimeout(() => {
      setUndoDraft(null);
      undoTimerRef.current = null;
    }, UNDO_WINDOW_MS);

    latestTextRef.current = "";
    setText("");
    saveDraft("", clearSignalRef.current);
    lastSendAtRef.current = Date.now();
    sendSpeechUpdate("", false);
    textareaRef.current?.focus();
  };

  const handleUndoClear = () => {
    if (endedByHost || undoDraft === null || sessionState.isLocked) return;
    const restored = undoDraft;
    setUndoDraft(null);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    latestTextRef.current = restored;
    setText(restored);
    saveDraft(restored, clearSignalRef.current);
    lastSendAtRef.current = Date.now();
    sendSpeechUpdate(restored, false);
    textareaRef.current?.focus();
  };

  const handleCopyMySpeech = async () => {
    if (!text.trim()) return;
    const ok = await copyTextToClipboard(text);
    if (!ok) return;
    setCopiedSpeech(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedSpeech(false);
      copyTimerRef.current = null;
    }, 1800);
  };

  const wordCount = useMemo(() => countWords(text), [text]);

  if (!hadActiveSession && endedByHost) {
    return (
      <div className="min-h-[100dvh] bg-[#060609] text-zinc-100 flex flex-col items-center justify-center px-5 py-10">
        <div className="w-full max-w-md rounded-3xl border border-white/[0.1] bg-[#0E0E13] p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.12] bg-white/[0.04]">
            <Link2Off className="h-5 w-5 text-zinc-300" />
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/30 bg-rose-500/12 px-3 py-1 text-[11px] font-medium text-rose-200">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
            <span>Ended by Host</span>
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-bold text-white">
              Speech Link Closed
            </h1>
            <p className="text-sm text-zinc-400">
              This invite link has ended or is invalid. Ask the host for a new
              winner speech link if you still need to type.
            </p>
          </div>
          <Link
            href="/speech"
            className="inline-flex items-center justify-center rounded-xl border border-white/[0.14] bg-white/[0.06] px-4 py-2.5 text-xs font-medium text-white transition hover:bg-white/[0.12]"
          >
            Enter Another Code
          </Link>
        </div>
      </div>
    );
  }

  const statusMeta = endedByHost
    ? {
        label: "Ended by Host",
        dot: "bg-rose-400",
        pill: "border-rose-400/30 bg-rose-500/12 text-rose-200",
        icon: Link2Off,
      }
    : connectionState === "connected"
      ? {
          label: "Live Connected",
          dot: "bg-emerald-400",
          pill: "border-emerald-400/25 bg-emerald-500/10 text-emerald-200",
          icon: Wifi,
        }
      : connectionState === "disabled"
        ? {
            label: "Offline Preview",
            dot: "bg-amber-400",
            pill: "border-amber-400/30 bg-amber-500/10 text-amber-200",
            icon: AlertTriangle,
          }
        : {
            label: "Reconnecting...",
            dot: "bg-amber-300 animate-pulse",
            pill: "border-amber-400/25 bg-amber-500/10 text-amber-200",
            icon: WifiOff,
          };

  const StatusIcon = statusMeta.icon;

  return (
    <div className="min-h-[100dvh] bg-[#060609] text-zinc-50 flex flex-col">
      {/* Top Minimal Header */}
      <header className="sticky top-0 z-20 border-b border-white/[0.08] bg-[#060609]/92 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logos/mywav-icon.png"
              alt="MYWAV Awards 2026"
              className="h-6 w-6 object-contain shrink-0"
            />
            <div className="min-w-0 leading-tight">
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-zinc-500 truncate">
                MYWAV Awards 2026
              </p>
              <p className="text-xs font-semibold text-zinc-200 truncate">
                Live Winner Speech
              </p>
            </div>
          </div>

          <div
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium shrink-0",
              statusMeta.pill
            )}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dot)} />
            <StatusIcon className="h-3 w-3 shrink-0 opacity-80" />
            <span>{statusMeta.label}</span>
          </div>
        </div>
      </header>

      {/* Main Distraction-Free Editor */}
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 py-5 sm:px-6 sm:py-8 gap-4">
        {!realtimeReady && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <span>
              Supabase Realtime env vars are missing. Your draft works locally,
              but live streaming is paused until{" "}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
              are configured.
            </span>
          </div>
        )}

        {(sessionState.activeCategory || sessionState.winnerName) && (
          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
            {sessionState.activeCategory && (
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-400">
                {sessionState.activeCategory}
              </p>
            )}
            {sessionState.winnerName && (
              <p className="font-display text-sm sm:text-base font-semibold text-white">
                {sessionState.winnerName}
              </p>
            )}
          </div>
        )}

        {hostNotice && (
          <div className="rounded-xl border border-white/[0.14] bg-white/[0.07] px-3.5 py-2 text-xs text-zinc-100 text-center">
            {hostNotice}
          </div>
        )}

        {endedByHost && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-100">
            <span>
              This speech session was ended by the host. Your words are kept
              read-only below so you can copy them.
            </span>
            <Link
              href="/speech"
              className="inline-flex items-center justify-center rounded-lg border border-white/[0.16] bg-white/[0.08] px-3 py-1.5 text-[11px] font-medium text-white transition hover:bg-white/[0.14]"
            >
              Enter Another Code
            </Link>
          </div>
        )}

        {!endedByHost && sessionState.isLocked && (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-xs text-zinc-300">
            <Lock className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
            <span>
              Typing is currently paused by the host. Your words remain saved
              with the host.
            </span>
          </div>
        )}

        <div className="relative flex flex-1 flex-col rounded-3xl border border-white/[0.1] bg-[#0B0B10] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] focus-within:border-white/[0.24] transition-colors">
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => handleTextChange(e.target.value)}
            disabled={endedByHost || sessionState.isLocked}
            dir="auto"
            autoCorrect="on"
            spellCheck
            placeholder={
              endedByHost
                ? "This session has been ended by the host."
                : sessionState.isLocked
                  ? "Typing is paused by the host."
                  : "Start typing your acceptance speech here — every word appears live as you type..."
            }
            aria-label="Live acceptance speech editor"
            className="w-full flex-1 min-h-[52dvh] sm:min-h-[58dvh] resize-none bg-transparent p-5 sm:p-7 text-lg sm:text-2xl leading-relaxed tracking-[-0.01em] text-zinc-50 placeholder:text-zinc-600 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 [unicode-bidi:plaintext]"
          />
        </div>

        {/* Footer Action Bar */}
        <footer className="flex flex-wrap items-center justify-between gap-3 pb-[env(safe-area-inset-bottom)] pt-1">
          <p className="text-xs text-zinc-500">
            {endedByHost ? "Session ended" : "Streaming live"} ·{" "}
            <span className="font-mono tabular-nums text-zinc-300">
              {wordCount} {wordCount === 1 ? "word" : "words"}
            </span>{" "}
            · No send button needed
          </p>

          <div className="flex items-center gap-2">
            {endedByHost ? (
              <button
                type="button"
                onClick={() => void handleCopyMySpeech()}
                disabled={!text.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.16] bg-white/[0.08] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-white/[0.14] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {copiedSpeech ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedSpeech ? "Copied" : "Copy My Speech"}</span>
              </button>
            ) : (
              <>
                {undoDraft !== null && !sessionState.isLocked && (
                  <button
                    type="button"
                    onClick={handleUndoClear}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.18] bg-white/[0.08] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-white/[0.14]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Undo Clear</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClearDraft}
                  disabled={sessionState.isLocked || text.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-zinc-300 transition hover:border-white/[0.2] hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear My Draft</span>
                </button>
              </>
            )}
          </div>
        </footer>
      </main>
    </div>
  );
}
