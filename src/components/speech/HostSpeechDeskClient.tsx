"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Eraser,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  MessageSquarePlus,
  RefreshCw,
  RotateCw,
  Unlock,
  XCircle,
} from "lucide-react";
import { CATEGORIES_SEED } from "@/lib/categories-seed";
import { createClient, hasPublicSupabaseEnv } from "@/lib/supabase/client";
import {
  HOST_SYNC_BROADCAST_NAME,
  SPEECH_EVENTS,
  buildWinnerDiscordDm,
  countWords,
  getSpeechChannelName,
  type HostStatePayload,
  type SessionRotatedPayload,
  type SpeechCategoryOption,
  type SpeechInviteStatus,
  type SpeechSessionHostState,
  type SpeechSessionPublicState,
  type SpeechUpdatePayload,
  type SyncRequestPayload,
} from "@/lib/speech-protocol";
import { cn } from "@/lib/utils";

const TYPING_DECAY_MS = 2200;

interface HostSpeechDeskClientProps {
  initialSession?: SpeechSessionHostState | null;
  categories?: SpeechCategoryOption[];
  hasRealtimeEnv?: boolean;
  embedded?: boolean;
}

function createHostId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `host-${Math.random().toString(36).slice(2, 10)}`;
}

export function HostSpeechDeskClient({
  initialSession = null,
  categories: providedCategories,
  hasRealtimeEnv,
  embedded = false,
}: HostSpeechDeskClientProps) {
  const realtimeReady =
    (hasRealtimeEnv ?? true) && hasPublicSupabaseEnv();

  const categoryOptions = useMemo<SpeechCategoryOption[]>(() => {
    if (providedCategories && providedCategories.length > 0) {
      return providedCategories;
    }
    return CATEGORIES_SEED.map((c, idx) => ({
      id: idx + 1,
      name: c.name,
      tier: c.tier,
    }));
  }, [providedCategories]);

  const [loadingSession, setLoadingSession] = useState(!initialSession);
  const [roomToken, setRoomToken] = useState(initialSession?.roomToken ?? "");
  const [storageMode, setStorageMode] = useState<"supabase" | "memory">(
    initialSession?.storageMode ?? "supabase"
  );
  const [sessionState, setSessionState] = useState<SpeechSessionPublicState>({
    activeCategory: initialSession?.activeCategory ?? "",
    winnerName: initialSession?.winnerName ?? "",
    isLocked: initialSession?.isLocked ?? false,
    clearSignal: initialSession?.clearSignal ?? 0,
    updatedAt: initialSession?.updatedAt ?? new Date().toISOString(),
  });

  const [draftCategory, setDraftCategory] = useState(
    initialSession?.activeCategory ?? ""
  );
  const [draftWinner, setDraftWinner] = useState(
    initialSession?.winnerName ?? ""
  );

  const [speechText, setSpeechText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [winnerConnected, setWinnerConnected] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<
    "invite" | "dm" | "speech" | null
  >(null);
  const [toast, setToast] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"desk" | "feed">("desk");

  const supabaseRef = useRef<SupabaseClient | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const hostIdRef = useRef(createHostId());
  const typingTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastSeqBySenderRef = useRef<Map<string, number>>(new Map());
  const clearSignalRef = useRef(initialSession?.clearSignal ?? 0);
  const roomTokenRef = useRef(initialSession?.roomToken ?? "");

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

  const notifyLocalHostTabs = useCallback(() => {
    try {
      if (typeof BroadcastChannel !== "undefined") {
        const bc = new BroadcastChannel(HOST_SYNC_BROADCAST_NAME);
        bc.postMessage({ type: "session_updated", at: Date.now() });
        bc.close();
      }
    } catch {
      // Ignore BroadcastChannel errors
    }
  }, []);

  const loadHostSession = useCallback(async () => {
    try {
      const res = await fetch("/api/speech/session?mode=host", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      const next = data.session as SpeechSessionHostState | undefined;
      if (!next) return;

      const prevToken = roomTokenRef.current;
      roomTokenRef.current = next.roomToken;
      clearSignalRef.current = next.clearSignal;

      setStorageMode(next.storageMode);
      setSessionState({
        activeCategory: next.activeCategory,
        winnerName: next.winnerName,
        isLocked: next.isLocked,
        clearSignal: next.clearSignal,
        updatedAt: next.updatedAt,
      });
      setDraftCategory(next.activeCategory);
      setDraftWinner(next.winnerName);
      if (next.roomToken !== prevToken) {
        lastSeqBySenderRef.current.clear();
        setSpeechText("");
        setIsTyping(false);
        setWinnerConnected(false);
        setRoomToken(next.roomToken);
      }
    } finally {
      setLoadingSession(false);
    }
  }, []);

  // Fetch initial session when embedded inside /admin
  useEffect(() => {
    if (!initialSession) {
      void loadHostSession();
    }
  }, [initialSession, loadHostSession]);

  const broadcastSyncRequest = useCallback(() => {
    const channel = channelRef.current;
    if (!channel) return;
    const payload: SyncRequestPayload = {
      requesterId: hostIdRef.current,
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

  // Subscribe to Realtime channel while an invite is active
  useEffect(() => {
    roomTokenRef.current = roomToken;
    if (!realtimeReady || !roomToken) {
      setWinnerConnected(false);
      return;
    }

    if (!supabaseRef.current) {
      supabaseRef.current = createClient();
    }
    const supabase = supabaseRef.current;
    const channel = supabase.channel(getSpeechChannelName(roomToken), {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: hostIdRef.current },
      },
    });
    channelRef.current = channel;

    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState<Record<string, unknown>>();
      const hasWinner = Object.values(state).some((entries) =>
        entries.some((entry) => entry.role === "winner")
      );
      setWinnerConnected(hasWinner);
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
        setSessionState({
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
        });
        if (nextSignal > prevSignal) {
          lastSeqBySenderRef.current.clear();
          setSpeechText("");
          setIsTyping(false);
        }
      }
    );

    channel.on("broadcast", { event: SPEECH_EVENTS.SESSION_ROTATED }, () => {
      void loadHostSession();
    });

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        void channel.track({ role: "host_desk", connectedAt: Date.now() });
        broadcastSyncRequest();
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
  }, [realtimeReady, roomToken, broadcastSyncRequest, loadHostSession]);

  // Listen to same-browser BroadcastChannel updates from /speech/live
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(HOST_SYNC_BROADCAST_NAME);
      bc.onmessage = () => {
        void loadHostSession();
      };
    } catch {
      return;
    }
    return () => {
      bc?.close();
    };
  }, [loadHostSession]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const notifyPreviousChannelRevoked = async () => {
    if (!channelRef.current) return;
    const payload: SessionRotatedPayload = { rotatedAt: Date.now() };
    await channelRef.current.send({
      type: "broadcast",
      event: SPEECH_EVENTS.SESSION_ROTATED,
      payload,
    });
  };

  const patchSession = async (
    body: Record<string, unknown>,
    key: string
  ): Promise<SpeechSessionHostState | null> => {
    setBusyAction(key);
    try {
      const res = await fetch("/api/speech/session", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        showToast("Request failed");
        return null;
      }
      const data = await res.json();
      const updated = data.session as SpeechSessionHostState;
      setStorageMode(updated.storageMode);
      return updated;
    } catch {
      showToast("Network error");
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateWinnerLink = async () => {
    if (roomToken) {
      await notifyPreviousChannelRevoked();
    }
    const updated = await patchSession(
      {
        generateInvite: true,
        activeCategory: draftCategory,
        winnerName: draftWinner,
      },
      "generate"
    );
    if (!updated) return;
    roomTokenRef.current = updated.roomToken;
    clearSignalRef.current = updated.clearSignal;
    setSessionState({
      activeCategory: updated.activeCategory,
      winnerName: updated.winnerName,
      isLocked: updated.isLocked,
      clearSignal: updated.clearSignal,
      updatedAt: updated.updatedAt,
    });
    lastSeqBySenderRef.current.clear();
    setSpeechText("");
    setIsTyping(false);
    setWinnerConnected(false);
    setRoomToken(updated.roomToken);
    notifyLocalHostTabs();
    showToast("New winner invite link generated");
  };

  const handleRevokeAndNext = async () => {
    if (roomToken) {
      await notifyPreviousChannelRevoked();
    }
    const updated = await patchSession(
      { revokeInvite: true, resetLabels: true },
      "revoke"
    );
    if (!updated) return;
    roomTokenRef.current = "";
    clearSignalRef.current = updated.clearSignal;
    setSessionState({
      activeCategory: "",
      winnerName: "",
      isLocked: false,
      clearSignal: updated.clearSignal,
      updatedAt: updated.updatedAt,
    });
    setDraftCategory("");
    setDraftWinner("");
    lastSeqBySenderRef.current.clear();
    setSpeechText("");
    setIsTyping(false);
    setWinnerConnected(false);
    setRoomToken("");
    notifyLocalHostTabs();
    showToast("Invite revoked — ready for next winner");
  };

  const handleUpdateLabels = async () => {
    const updated = await patchSession(
      { activeCategory: draftCategory, winnerName: draftWinner },
      "labels"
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
    notifyLocalHostTabs();
    showToast("Winner label updated");
  };

  const handleClearSpeech = async () => {
    if (!roomToken) return;
    const updated = await patchSession({ clearScreen: true }, "clear");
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
    notifyLocalHostTabs();
    showToast("Speech cleared");
  };

  const handleToggleLock = async () => {
    if (!roomToken) return;
    const nextLocked = !sessionState.isLocked;
    const updated = await patchSession({ isLocked: nextLocked }, "lock");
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
    notifyLocalHostTabs();
    showToast(nextLocked ? "Typing locked" : "Typing unlocked");
  };

  const getInviteUrl = () => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/speech/invite/${encodeURIComponent(roomToken)}`;
  };

  const handleCopyInviteLink = async () => {
    if (!roomToken) return;
    try {
      await navigator.clipboard.writeText(getInviteUrl());
      setCopiedKey("invite");
      showToast("Invite link copied");
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showToast("Could not copy link");
    }
  };

  const handleCopyDiscordDm = async () => {
    if (!roomToken) return;
    try {
      const dm = buildWinnerDiscordDm({
        inviteUrl: getInviteUrl(),
        activeCategory: draftCategory || sessionState.activeCategory,
        winnerName: draftWinner || sessionState.winnerName,
      });
      await navigator.clipboard.writeText(dm);
      setCopiedKey("dm");
      showToast("Discord DM copied");
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showToast("Could not copy DM");
    }
  };

  const handleCopySpeech = async () => {
    if (!speechText.trim()) return;
    try {
      await navigator.clipboard.writeText(speechText);
      setCopiedKey("speech");
      showToast("Speech text copied");
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showToast("Could not copy speech");
    }
  };

  const inviteStatus: SpeechInviteStatus = !roomToken
    ? "CLOSED"
    : isTyping || speechText.trim().length > 0
      ? "TYPING_LIVE"
      : "WAITING";

  const statusMeta =
    inviteStatus === "TYPING_LIVE"
      ? {
          label: "Typing Live",
          dot: "bg-emerald-400 animate-pulse",
          pill: "border-emerald-400/30 bg-emerald-500/12 text-emerald-200",
        }
      : inviteStatus === "WAITING"
        ? {
            label: "Waiting",
            dot: winnerConnected ? "bg-emerald-300" : "bg-amber-300",
            pill: "border-amber-400/25 bg-amber-500/10 text-amber-200",
          }
        : {
            label: "Closed / Revoked",
            dot: "bg-zinc-500",
            pill: "border-white/[0.12] bg-white/[0.05] text-zinc-400",
          };

  const wordCount = countWords(speechText);
  const invitePath = roomToken
    ? `/speech/invite/${encodeURIComponent(roomToken)}`
    : "";

  const content = (
    <div className="space-y-5">
      {/* Desk Header */}
      {!embedded ? (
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
                Host Speech Desk
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium",
                statusMeta.pill
              )}
            >
              <span
                className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dot)}
              />
              <span>{statusMeta.label}</span>
            </span>

            <Link
              href="/speech/live"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-black transition hover:bg-zinc-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open Live View</span>
            </Link>

            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.09] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Admin</span>
            </Link>
          </div>
        </header>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0D0D13] px-5 py-4">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Winner Speech Desk
            </h2>
            <p className="text-xs text-zinc-400">
              Generate zero-login winner links and open the clean{" "}
              <code className="font-mono text-zinc-200">/speech/live</code> tab
              right next to Canva.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
                statusMeta.pill
              )}
            >
              <span
                className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dot)}
              />
              <span>{statusMeta.label}</span>
            </span>
            <Link
              href="/speech/live"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-black transition hover:bg-zinc-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open /speech/live</span>
            </Link>
          </div>
        </div>
      )}

      {!realtimeReady && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>
            Missing <code>NEXT_PUBLIC_SUPABASE_URL</code> or{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>. Configure these env vars
            to enable live Supabase Realtime Broadcast.
          </span>
        </div>
      )}

      {storageMode === "memory" && (
        <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
          Using in-memory fallback. Run{" "}
          <code className="font-mono">
            supabase/migrations/2026_live_speech_stage.sql
          </code>{" "}
          for persistent invite links across serverless instances.
        </div>
      )}

      {/* Mobile Tab Switcher */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1 lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane("desk")}
          className={cn(
            "rounded-xl py-2 text-xs font-semibold transition",
            mobilePane === "desk"
              ? "bg-white text-black"
              : "text-zinc-400 hover:text-white"
          )}
        >
          Invite Desk
        </button>
        <button
          type="button"
          onClick={() => setMobilePane("feed")}
          className={cn(
            "rounded-xl py-2 text-xs font-semibold transition",
            mobilePane === "feed"
              ? "bg-white text-black"
              : "text-zinc-400 hover:text-white"
          )}
        >
          Live Feed {wordCount > 0 ? `(${wordCount})` : ""}
        </button>
      </div>

      {loadingSession ? (
        <div className="flex items-center justify-center rounded-3xl border border-white/[0.08] bg-[#0D0D13] py-20 text-xs text-zinc-400 gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading speech desk...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Invite Desk */}
          <div
            className={cn(
              "space-y-5 lg:col-span-5",
              mobilePane !== "desk" && "hidden lg:block"
            )}
          >
            <section className="rounded-3xl border border-white/[0.1] bg-[#0D0D13] p-5 space-y-4">
              <div className="space-y-1">
                <h3 className="font-display text-sm font-bold text-white">
                  Winner Details
                </h3>
                <p className="text-[11px] text-zinc-500">
                  Quick-fill any of the 24 MYWAV Awards 2026 categories or type
                  a custom label.
                </p>
              </div>

              <div className="space-y-3">
                <label className="block space-y-1.5">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Category
                  </span>
                  <input
                    type="text"
                    list="mywav-speech-categories"
                    value={draftCategory}
                    onChange={(e) => setDraftCategory(e.target.value)}
                    placeholder="Select or type category..."
                    className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                  />
                  <datalist id="mywav-speech-categories">
                    {categoryOptions.map((cat) => (
                      <option key={cat.id} value={cat.name} />
                    ))}
                  </datalist>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Winner Name
                  </span>
                  <input
                    type="text"
                    value={draftWinner}
                    onChange={(e) => setDraftWinner(e.target.value)}
                    placeholder="e.g., @winnername"
                    className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleGenerateWinnerLink}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black transition hover:bg-zinc-200 disabled:opacity-50"
                >
                  <MessageSquarePlus className="h-4 w-4" />
                  <span>
                    {busyAction === "generate"
                      ? "Generating..."
                      : roomToken
                        ? "Generate New Winner Link"
                        : "Generate Winner Link"}
                  </span>
                </button>

                {roomToken && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleUpdateLabels}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.09] disabled:opacity-50"
                  >
                    {busyAction === "labels"
                      ? "Updating..."
                      : "Update Label Without Rotating"}
                  </button>
                )}
              </div>
            </section>

            {/* Active Invite Card */}
            <section className="rounded-3xl border border-white/[0.1] bg-[#0D0D13] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-white">
                  Invite Link
                </h3>
                {roomToken ? (
                  <span className="rounded-full border border-white/[0.1] bg-black/50 px-2.5 py-0.5 font-mono text-[11px] text-zinc-300">
                    {roomToken}
                  </span>
                ) : (
                  <span className="text-[11px] text-zinc-500">None active</span>
                )}
              </div>

              {roomToken ? (
                <>
                  <div className="rounded-xl border border-white/[0.08] bg-black/50 px-3 py-2 font-mono text-[11px] text-zinc-300 break-all">
                    {invitePath}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleCopyInviteLink}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.07] px-3 py-2.5 text-xs font-medium text-white transition hover:bg-white/[0.14]"
                    >
                      {copiedKey === "invite" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-300" />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedKey === "invite" ? "Copied!" : "Copy Invite Link"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCopyDiscordDm}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.07] px-3 py-2.5 text-xs font-medium text-white transition hover:bg-white/[0.14]"
                    >
                      {copiedKey === "dm" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-300" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedKey === "dm" ? "Copied!" : "Copy Discord DM"}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 pt-1 border-t border-white/[0.08]">
                    <Link
                      href={invitePath}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Preview Editor</span>
                    </Link>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={handleRevokeAndNext}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/12 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      {busyAction === "revoke" ? (
                        <RotateCw className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      <span>Revoke &amp; Next Winner</span>
                    </button>
                  </div>
                </>
              ) : (
                <p className="rounded-xl border border-dashed border-white/[0.1] bg-black/30 px-4 py-5 text-center text-xs text-zinc-500">
                  Click <strong>Generate Winner Link</strong> above to create a
                  one-time zero-login link for the next winner.
                </p>
              )}
            </section>
          </div>

          {/* Right: Integrated Live Feed */}
          <section
            className={cn(
              "flex flex-col rounded-3xl border border-white/[0.1] bg-[#0B0B10] overflow-hidden min-h-[430px] lg:col-span-7",
              mobilePane !== "feed" && "hidden lg:flex"
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-white/[0.02] px-5 py-3.5">
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
                  Integrated Live Feed
                </p>
                <p className="truncate text-xs font-medium text-zinc-300">
                  {sessionState.activeCategory || "No category"}
                  {sessionState.winnerName
                    ? ` · ${sessionState.winnerName}`
                    : ""}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopySpeech}
                  disabled={!speechText.trim()}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:bg-white/[0.1] disabled:opacity-35"
                >
                  {copiedKey === "speech" ? (
                    <Check className="h-3 w-3 text-emerald-300" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedKey === "speech" ? "Copied" : "Copy"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearSpeech}
                  disabled={busyAction !== null || !roomToken}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:bg-white/[0.1] disabled:opacity-35"
                >
                  <Eraser className="h-3 w-3" />
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleLock}
                  disabled={busyAction !== null || !roomToken}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition disabled:opacity-35",
                    sessionState.isLocked
                      ? "border-amber-300/40 bg-amber-500/20 text-amber-100"
                      : "border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:bg-white/[0.1]"
                  )}
                >
                  {sessionState.isLocked ? (
                    <Unlock className="h-3 w-3" />
                  ) : (
                    <Lock className="h-3 w-3" />
                  )}
                  <span>{sessionState.isLocked ? "Unlock" : "Lock"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    broadcastSyncRequest();
                    showToast("Sync requested");
                  }}
                  disabled={!roomToken}
                  title="Request latest draft from winner"
                  className="inline-flex items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.04] p-1.5 text-zinc-300 transition hover:bg-white/[0.1] hover:text-white disabled:opacity-35"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 sm:p-8">
              {speechText.trim().length > 0 ? (
                <p
                  dir="auto"
                  className="whitespace-pre-wrap break-words font-display text-xl sm:text-2xl leading-relaxed text-zinc-50 [unicode-bidi:plaintext]"
                >
                  {speechText}
                </p>
              ) : (
                <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center text-zinc-500 space-y-2">
                  <p className="text-sm font-medium text-zinc-400">
                    {!roomToken
                      ? "Invite closed / waiting to generate"
                      : winnerConnected
                        ? "Winner connected — waiting for first word"
                        : "Waiting for winner to open the link"}
                  </p>
                  <p className="max-w-xs text-xs text-zinc-600">
                    For Discord Stage screen-sharing next to Canva, open{" "}
                    <Link
                      href="/speech/live"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-zinc-300 underline decoration-white/30 underline-offset-2 hover:text-white"
                    >
                      /speech/live
                    </Link>{" "}
                    in its own tab.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] bg-white/[0.02] px-5 py-3 text-xs text-zinc-400">
              <span>
                {!roomToken
                  ? "Closed / Revoked"
                  : isTyping
                    ? "Typing Live..."
                    : winnerConnected
                      ? "Winner connected"
                      : "Waiting for winner"}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                {wordCount} {wordCount === 1 ? "word" : "words"}
              </span>
            </div>
          </section>
        </div>
      )}

      {toast && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full border border-white/[0.16] bg-zinc-900/95 px-4 py-2 text-xs font-medium text-white shadow-2xl backdrop-blur-md">
          {toast}
        </div>
      )}
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <div className="min-h-[100dvh] bg-[#060609] text-zinc-100">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {content}
      </div>
    </div>
  );
}
