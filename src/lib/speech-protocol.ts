export const SPEECH_CHANNEL_PREFIX = "mywav-stage-speech:";

export function getSpeechChannelName(roomToken: string): string {
  return `${SPEECH_CHANNEL_PREFIX}${roomToken.trim().toLowerCase()}`;
}

export const SPEECH_EVENTS = {
  SPEECH_UPDATE: "speech_update",
  SYNC_REQUEST: "sync_request",
  HOST_STATE: "host_state",
  HOST_DISPLAY: "host_display",
  SESSION_ROTATED: "session_rotated",
} as const;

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

export interface HostDisplayPayload {
  fontSizePx: number;
  updatedAt: number;
}

export interface SessionRotatedPayload {
  rotatedAt: number;
}

export type StageConnectionState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "offline"
  | "disabled";

export interface StageFontPreset {
  id: "S" | "M" | "L" | "XL";
  label: string;
  px: number;
}

export const STAGE_FONT_PRESETS: StageFontPreset[] = [
  { id: "S", label: "S", px: 28 },
  { id: "M", label: "M", px: 38 },
  { id: "L", label: "L", px: 48 },
  { id: "XL", label: "XL", px: 60 },
];

export const MIN_STAGE_FONT_PX = 24;
export const MAX_STAGE_FONT_PX = 76;
export const DEFAULT_STAGE_FONT_PX = 42;

export function clampStageFontPx(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_STAGE_FONT_PX;
  return Math.min(MAX_STAGE_FONT_PX, Math.max(MIN_STAGE_FONT_PX, Math.round(value)));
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
        const match = parsed.pathname.match(/\/speech\/([^/?#]+)/i);
        if (match?.[1]) {
          candidate = decodeURIComponent(match[1]);
        }
      }
    } else {
      const speechPathMatch = trimmed.match(/speech\/([^/?#\s]+)/i);
      const queryMatch = trimmed.match(/[?&]token=([^&#\s]+)/i);
      if (queryMatch?.[1]) {
        candidate = decodeURIComponent(queryMatch[1]);
      } else if (speechPathMatch?.[1]) {
        candidate = decodeURIComponent(speechPathMatch[1]);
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

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
