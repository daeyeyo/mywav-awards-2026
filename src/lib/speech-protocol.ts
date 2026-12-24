export const SPEECH_CHANNEL_PREFIX = "mywav-live-speech:";
export const HOST_SYNC_BROADCAST_NAME = "mywav-speech-host-sync";

export function getSpeechChannelName(roomToken: string): string {
  return `${SPEECH_CHANNEL_PREFIX}${roomToken.trim().toLowerCase()}`;
}

export const SPEECH_EVENTS = {
  SPEECH_UPDATE: "speech_update",
  SYNC_REQUEST: "sync_request",
  HOST_STATE: "host_state",
  SESSION_ROTATED: "session_rotated",
} as const;

export type SpeechInviteStatus = "WAITING" | "TYPING_LIVE" | "CLOSED";

export interface SpeechCategoryOption {
  id: number;
  name: string;
  tier: string;
}

export interface SpeechSessionPublicState {
  activeCategory: string;
  winnerName: string;
  isLocked: boolean;
  clearSignal: number;
  updatedAt: string;
}

export interface SpeechSessionHostState extends SpeechSessionPublicState {
  roomToken: string;
  storageMode: "supabase" | "memory";
}

export interface SpeechUpdatePayload {
  text: string;
  seq: number;
  sentAt: number;
  isTyping: boolean;
  senderId: string;
  clearSignal?: number;
}

export interface HostSyncMessage {
  type: "session_updated";
  session: SpeechSessionHostState;
  senderTabId: string;
}

export interface SyncRequestPayload {
  requesterId: string;
  requestedAt: number;
}

export interface HostStatePayload {
  activeCategory: string;
  winnerName: string;
  isLocked: boolean;
  clearSignal: number;
  updatedAt: string;
}

export interface SessionRotatedPayload {
  rotatedAt: number;
}

export type SpeechConnectionState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "offline"
  | "disabled";

export const MIN_SPEECH_FONT_PX = 24;
export const MAX_SPEECH_FONT_PX = 76;
export const DEFAULT_SPEECH_FONT_PX = 40;
export const SPEECH_FONT_STEP_PX = 4;

export function clampSpeechFontPx(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SPEECH_FONT_PX;
  return Math.min(
    MAX_SPEECH_FONT_PX,
    Math.max(MIN_SPEECH_FONT_PX, Math.round(value))
  );
}

export function extractRoomTokenFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  let candidate = trimmed;

  try {
    if (trimmed.includes("://") || trimmed.startsWith("/speech")) {
      const parsed = new URL(
        trimmed.startsWith("/") ? `https://mywav.local${trimmed}` : trimmed
      );
      const queryToken = parsed.searchParams.get("token");
      if (queryToken) {
        candidate = queryToken;
      } else {
        const inviteMatch = parsed.pathname.match(
          /\/speech\/invite\/([^/?#]+)/i
        );
        const directMatch = parsed.pathname.match(/\/speech\/([^/?#]+)/i);
        const matched = inviteMatch?.[1] ?? directMatch?.[1];
        if (
          matched &&
          matched.toLowerCase() !== "host" &&
          matched.toLowerCase() !== "live" &&
          matched.toLowerCase() !== "invite"
        ) {
          candidate = decodeURIComponent(matched);
        }
      }
    } else {
      const queryMatch = trimmed.match(/[?&]token=([^&#\s]+)/i);
      const inviteMatch = trimmed.match(/speech\/invite\/([^/?#\s]+)/i);
      const directMatch = trimmed.match(/speech\/([^/?#\s]+)/i);
      if (queryMatch?.[1]) {
        candidate = decodeURIComponent(queryMatch[1]);
      } else if (inviteMatch?.[1]) {
        candidate = decodeURIComponent(inviteMatch[1]);
      } else if (
        directMatch?.[1] &&
        directMatch[1].toLowerCase() !== "host" &&
        directMatch[1].toLowerCase() !== "live" &&
        directMatch[1].toLowerCase() !== "invite"
      ) {
        candidate = decodeURIComponent(directMatch[1]);
      }
    }
  } catch {
    // Fall back to direct sanitization below
  }

  return candidate
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "");
}

export function buildWinnerDiscordDm({
  inviteUrl,
  activeCategory,
  winnerName,
}: {
  inviteUrl: string;
  activeCategory?: string;
  winnerName?: string;
}): string {
  const greeting = winnerName?.trim()
    ? `Congrats **${winnerName.trim()}**!`
    : "Congrats on winning!";
  const categoryLine = activeCategory?.trim()
    ? `**${activeCategory.trim()}**`
    : "your **MYWAV Awards 2026** award";

  return [
    `${greeting} You won ${categoryLine} at **MYWAV Awards 2026**!`,
    "",
    `Type your acceptance speech live here (no login needed):`,
    inviteUrl,
    "",
    "Just open the link and start typing — every word appears live as you type. No Send button needed!",
  ].join("\n");
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
