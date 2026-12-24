"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { createClient, hasPublicSupabaseEnv } from "@/lib/supabase/client";
import {
  HOST_SYNC_BROADCAST_NAME,
  SPEECH_EVENTS,
  getSpeechChannelName,
  type HostStatePayload,
  type HostSyncMessage,
  type SessionRotatedPayload,
  type SpeechConnectionState,
  type SpeechInviteStatus,
  type SpeechSessionHostState,
  type SpeechUpdatePayload,
  type SyncRequestPayload,
} from "@/lib/speech-protocol";

const TYPING_IDLE_TIMEOUT_MS = 3000;
const VISIBILITY_DEBOUNCE_MS = 250;
const SYNC_RETRY_DELAY_MS = 650;

export type HostBusyAction =
  | "generate"
  | "revoke"
  | "labels"
  | "lock"
  | "clear"
  | null;

function createTabId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `host-${Math.random().toString(36).slice(2, 10)}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document === "undefined") return false;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

interface UseHostSpeechRoomOptions {
  initialSession: SpeechSessionHostState;
  hasRealtimeEnv: boolean;
}

export interface HostSpeechRoomController {
  session: SpeechSessionHostState;
  realtimeReady: boolean;
  liveText: string;
  isTyping: boolean;
  winnerConnected: boolean;
  lastUpdatedAt: number | null;
  connectionState: SpeechConnectionState;
  inviteStatus: SpeechInviteStatus;
  busyAction: HostBusyAction;
  errorMessage: string | null;
  clearError: () => void;
  generateInvite: (activeCategory: string, winnerName: string) => Promise<boolean>;
  revokeAndNext: () => Promise<boolean>;
  updateLabels: (activeCategory: string, winnerName: string) => Promise<boolean>;
  toggleLock: () => Promise<boolean>;
  clearSpeech: () => Promise<boolean>;
  requestSync: () => Promise<void>;
}

export function useHostSpeechRoom({
  initialSession,
  hasRealtimeEnv,
}: UseHostSpeechRoomOptions): HostSpeechRoomController {
  const realtimeReady = hasRealtimeEnv && hasPublicSupabaseEnv();

  const [session, setSession] = useState<SpeechSessionHostState>(initialSession);
  const [liveText, setLiveText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [winnerConnected, setWinnerConnected] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [connectionState, setConnectionState] = useState<SpeechConnectionState>(() => {
    if (!realtimeReady) return "disabled";
    if (!initialSession.roomToken) return "offline";
    return "connecting";
  });
  const [busyAction, setBusyAction] = useState<HostBusyAction>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reconnectNonce, setReconnectNonce] = useState(0);

  const supabaseRef = useRef<SupabaseClient | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const broadcastRef = useRef<BroadcastChannel | null>(null);
  const tabIdRef = useRef<string>(createTabId());
  const sessionRef = useRef<SpeechSessionHostState>(initialSession);
  const connectionStateRef = useRef<SpeechConnectionState>(connectionState);
  const lastSeqRef = useRef(0);
  const lastSenderIdRef = useRef("");
  const typingTimerRef = useRef<number | null>(null);
  const visibilityTimerRef = useRef<number | null>(null);
  const syncRetryTimerRef = useRef<number | null>(null);
  const receivedSyncAfterVisibilityRef = useRef(false);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    connectionStateRef.current = connectionState;
  }, [connectionState]);

  const clearTypingTimer = useCallback(() => {
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
  }, []);

  const clearSyncRetryTimer = useCallback(() => {
    if (syncRetryTimerRef.current !== null) {
      window.clearTimeout(syncRetryTimerRef.current);
      syncRetryTimerRef.current = null;
    }
  }, []);

  const resetLiveFeed = useCallback(() => {
    clearTypingTimer();
    lastSeqRef.current = 0;
    lastSenderIdRef.current = "";
    setLiveText("");
    setIsTyping(false);
    setLastUpdatedAt(null);
  }, [clearTypingTimer]);

  const applyServerSession = useCallback(
    (next: SpeechSessionHostState) => {
      const prev = sessionRef.current;
      sessionRef.current = next;
      setSession(next);

      if (next.roomToken !== prev.roomToken) {
        resetLiveFeed();
        setWinnerConnected(false);
        if (!next.roomToken) {
          setConnectionState(realtimeReady ? "offline" : "disabled");
        }
      } else if (next.clearSignal > prev.clearSignal) {
        resetLiveFeed();
      }
    },
    [realtimeReady, resetLiveFeed]
  );

  const postCrossTabUpdate = useCallback((next: SpeechSessionHostState) => {
    try {
      const msg: HostSyncMessage = {
        type: "session_updated",
        session: next,
        senderTabId: tabIdRef.current,
      };
      broadcastRef.current?.postMessage(msg);
    } catch {
      // Ignore BroadcastChannel errors
    }
  }, []);

  const refreshSessionFromServer = useCallback(async (): Promise<SpeechSessionHostState | null> => {
    try {
      const res = await fetch("/api/speech/session?mode=host", {
        cache: "no-store",
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.session) {
        const next = data.session as SpeechSessionHostState;
        applyServerSession(next);
        return next;
      }
      return null;
    } catch {
      return null;
    }
  }, [applyServerSession]);

  const sendSyncRequestPacket = useCallback(() => {
    const channel = channelRef.current;
    if (!channel) return;
    const payload: SyncRequestPayload = {
      requesterId: tabIdRef.current,
      requestedAt: Date.now(),
    };
    void channel.send({
      type: "broadcast",
      event: SPEECH_EVENTS.SYNC_REQUEST,
      payload,
    });
  }, []);

  const broadcastHostState = useCallback((state: SpeechSessionHostState) => {
    const channel = channelRef.current;
    if (!channel || !state.roomToken) return;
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

  const broadcastSessionRotated = useCallback(async () => {
    const channel = channelRef.current;
    if (!channel || !sessionRef.current.roomToken) return;
    const payload: SessionRotatedPayload = {
      rotatedAt: Date.now(),
    };
    try {
      await channel.send({
        type: "broadcast",
        event: SPEECH_EVENTS.SESSION_ROTATED,
        payload,
      });
    } catch {
      // Best-effort instant disconnect signal; server revocation still authoritative
    }
  }, []);

  const patchSession = useCallback(
    async (payload: Record<string, unknown>): Promise<SpeechSessionHostState | null> => {
      try {
        const res = await fetch("/api/speech/session", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.session) {
          setErrorMessage(
            (data && typeof data.error === "string" && data.error) ||
              "Failed to update speech session."
          );
          return null;
        }
        const updated = data.session as SpeechSessionHostState;
        setErrorMessage(null);
        applyServerSession(updated);
        postCrossTabUpdate(updated);
        return updated;
      } catch {
        setErrorMessage("Network error while updating speech session.");
        return null;
      }
    },
    [applyServerSession, postCrossTabUpdate]
  );

  // Cross-tab sync between /speech/host and /speech/live
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const bc = new BroadcastChannel(HOST_SYNC_BROADCAST_NAME);
    broadcastRef.current = bc;

    const handleMessage = (event: MessageEvent<HostSyncMessage>) => {
      const msg = event.data;
      if (
        !msg ||
        msg.type !== "session_updated" ||
        !msg.session ||
        msg.senderTabId === tabIdRef.current
      ) {
        return;
      }
      applyServerSession(msg.session);
    };

    bc.addEventListener("message", handleMessage);
    return () => {
      bc.removeEventListener("message", handleMessage);
      bc.close();
      if (broadcastRef.current === bc) {
        broadcastRef.current = null;
      }
    };
  }, [applyServerSession]);

  // Supabase Realtime subscription scoped to active roomToken
  useEffect(() => {
    if (!realtimeReady) {
      setConnectionState("disabled");
      return;
    }

    const activeToken = session.roomToken;
    if (!activeToken) {
      setConnectionState("offline");
      setWinnerConnected(false);
      return;
    }

    if (!supabaseRef.current) {
      supabaseRef.current = createClient();
    }
    const supabase = supabaseRef.current;
    const channelName = getSpeechChannelName(activeToken);

    setConnectionState(
      typeof navigator !== "undefined" && !navigator.onLine
        ? "reconnecting"
        : "connecting"
    );

    const channel = supabase.channel(channelName, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: tabIdRef.current },
      },
    });
    channelRef.current = channel;

    const syncWinnerPresence = () => {
      const state = channel.presenceState() as Record<
        string,
        Array<{ role?: string }>
      >;
      const hasWinner = Object.values(state).some((entries) =>
        entries.some((entry) => entry?.role === "winner")
      );
      setWinnerConnected(hasWinner);
    };

    channel.on("presence", { event: "sync" }, syncWinnerPresence);
    channel.on("presence", { event: "join" }, syncWinnerPresence);
    channel.on("presence", { event: "leave" }, syncWinnerPresence);

    channel.on(
      "broadcast",
      { event: SPEECH_EVENTS.SPEECH_UPDATE },
      ({ payload }) => {
        const update = payload as SpeechUpdatePayload | undefined;
        if (!update || typeof update !== "object" || typeof update.text !== "string") {
          return;
        }

        // Ignore stale in-flight packets sent before a host clear action
        if (
          typeof update.clearSignal === "number" &&
          update.clearSignal < sessionRef.current.clearSignal
        ) {
          return;
        }

        const senderId = typeof update.senderId === "string" ? update.senderId : "";
        const seq = typeof update.seq === "number" ? update.seq : 0;
        if (senderId === lastSenderIdRef.current && seq < lastSeqRef.current) {
          return;
        }

        lastSenderIdRef.current = senderId;
        lastSeqRef.current = seq;
        receivedSyncAfterVisibilityRef.current = true;
        clearSyncRetryTimer();

        setLiveText(update.text);
        setLastUpdatedAt(Date.now());

        const typingNow = Boolean(update.isTyping);
        setIsTyping(typingNow);
        clearTypingTimer();
        if (typingNow) {
          typingTimerRef.current = window.setTimeout(() => {
            setIsTyping(false);
            typingTimerRef.current = null;
          }, TYPING_IDLE_TIMEOUT_MS);
        }
      }
    );

    channel.on(
      "broadcast",
      { event: SPEECH_EVENTS.HOST_STATE },
      ({ payload }) => {
        const next = payload as HostStatePayload | undefined;
        if (!next || typeof next !== "object") return;

        const prev = sessionRef.current;
        const nextClearSignal = Number(next.clearSignal ?? prev.clearSignal);
        const updated: SpeechSessionHostState = {
          ...prev,
          activeCategory:
            typeof next.activeCategory === "string"
              ? next.activeCategory
              : prev.activeCategory,
          winnerName:
            typeof next.winnerName === "string"
              ? next.winnerName
              : prev.winnerName,
          isLocked: Boolean(next.isLocked),
          clearSignal: nextClearSignal,
          updatedAt:
            typeof next.updatedAt === "string"
              ? next.updatedAt
              : new Date().toISOString(),
        };

        sessionRef.current = updated;
        setSession(updated);

        if (nextClearSignal > prev.clearSignal) {
          resetLiveFeed();
        }
      }
    );

    channel.on("broadcast", { event: SPEECH_EVENTS.SESSION_ROTATED }, () => {
      void refreshSessionFromServer();
    });

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setConnectionState("connected");
        void channel.track({
          role: "host",
          connectedAt: Date.now(),
        });
        sendSyncRequestPacket();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        setConnectionState("reconnecting");
      } else if (status === "CLOSED") {
        setConnectionState("offline");
      }
    });

    return () => {
      clearTypingTimer();
      clearSyncRetryTimer();
      if (channelRef.current === channel) {
        channelRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [
    realtimeReady,
    session.roomToken,
    reconnectNonce,
    clearTypingTimer,
    clearSyncRetryTimer,
    resetLiveFeed,
    refreshSessionFromServer,
    sendSyncRequestPacket,
  ]);

  // Automatic re-sync whenever returning to this tab (e.g. from Canva)
  useEffect(() => {
    const runResync = () => {
      const prevToken = sessionRef.current.roomToken;
      void refreshSessionFromServer().then((latest) => {
        const effectiveToken = latest ? latest.roomToken : prevToken;
        if (!realtimeReady || !effectiveToken) return;

        // Token rotation already triggers effect re-subscription + sync
        if (effectiveToken !== prevToken) return;

        if (connectionStateRef.current !== "connected") {
          setReconnectNonce((n) => n + 1);
          return;
        }

        receivedSyncAfterVisibilityRef.current = false;
        sendSyncRequestPacket();
        clearSyncRetryTimer();
        syncRetryTimerRef.current = window.setTimeout(() => {
          syncRetryTimerRef.current = null;
          if (!receivedSyncAfterVisibilityRef.current && sessionRef.current.roomToken === effectiveToken) {
            sendSyncRequestPacket();
          }
        }, SYNC_RETRY_DELAY_MS);
      });
    };

    const scheduleResync = () => {
      if (visibilityTimerRef.current !== null) {
        window.clearTimeout(visibilityTimerRef.current);
      }
      visibilityTimerRef.current = window.setTimeout(() => {
        visibilityTimerRef.current = null;
        runResync();
      }, VISIBILITY_DEBOUNCE_MS);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        scheduleResync();
      }
    };

    const handleFocus = () => scheduleResync();
    const handleOnline = () => scheduleResync();

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);

    return () => {
      if (visibilityTimerRef.current !== null) {
        window.clearTimeout(visibilityTimerRef.current);
        visibilityTimerRef.current = null;
      }
      clearSyncRetryTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
    };
  }, [
    realtimeReady,
    refreshSessionFromServer,
    sendSyncRequestPacket,
    clearSyncRetryTimer,
  ]);

  const generateInvite = useCallback(
    async (activeCategory: string, winnerName: string): Promise<boolean> => {
      setBusyAction("generate");
      try {
        await broadcastSessionRotated();
        const updated = await patchSession({
          activeCategory,
          winnerName,
          generateInvite: true,
        });
        if (!updated) return false;
        resetLiveFeed();
        setWinnerConnected(false);
        return true;
      } finally {
        setBusyAction(null);
      }
    },
    [broadcastSessionRotated, patchSession, resetLiveFeed]
  );

  const revokeAndNext = useCallback(async (): Promise<boolean> => {
    setBusyAction("revoke");
    try {
      await broadcastSessionRotated();
      const updated = await patchSession({
        revokeInvite: true,
        resetLabels: true,
      });
      if (!updated) return false;
      resetLiveFeed();
      setWinnerConnected(false);
      return true;
    } finally {
      setBusyAction(null);
    }
  }, [broadcastSessionRotated, patchSession, resetLiveFeed]);

  const updateLabels = useCallback(
    async (activeCategory: string, winnerName: string): Promise<boolean> => {
      setBusyAction("labels");
      try {
        const updated = await patchSession({ activeCategory, winnerName });
        if (!updated) return false;
        broadcastHostState(updated);
        return true;
      } finally {
        setBusyAction(null);
      }
    },
    [patchSession, broadcastHostState]
  );

  const toggleLock = useCallback(async (): Promise<boolean> => {
    if (!sessionRef.current.roomToken) return false;
    setBusyAction("lock");
    try {
      const updated = await patchSession({
        isLocked: !sessionRef.current.isLocked,
      });
      if (!updated) return false;
      broadcastHostState(updated);
      return true;
    } finally {
      setBusyAction(null);
    }
  }, [patchSession, broadcastHostState]);

  const clearSpeech = useCallback(async (): Promise<boolean> => {
    if (!sessionRef.current.roomToken) return false;
    setBusyAction("clear");
    try {
      resetLiveFeed();
      const updated = await patchSession({ clearScreen: true });
      if (!updated) return false;
      broadcastHostState(updated);
      return true;
    } finally {
      setBusyAction(null);
    }
  }, [patchSession, broadcastHostState, resetLiveFeed]);

  const requestSync = useCallback(async () => {
    const latest = await refreshSessionFromServer();
    if (!realtimeReady) return;
    const token = latest?.roomToken ?? sessionRef.current.roomToken;
    if (!token) return;
    if (connectionStateRef.current !== "connected") {
      setReconnectNonce((n) => n + 1);
    } else {
      sendSyncRequestPacket();
    }
  }, [realtimeReady, refreshSessionFromServer, sendSyncRequestPacket]);

  const inviteStatus: SpeechInviteStatus = useMemo(() => {
    if (!session.roomToken) return "CLOSED";
    if (winnerConnected || isTyping) return "TYPING_LIVE";
    return "WAITING";
  }, [session.roomToken, winnerConnected, isTyping]);

  const clearError = useCallback(() => setErrorMessage(null), []);

  return {
    session,
    realtimeReady,
    liveText,
    isTyping,
    winnerConnected,
    lastUpdatedAt,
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
  };
}
