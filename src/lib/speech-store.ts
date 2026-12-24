import { randomBytes, timingSafeEqual } from "node:crypto";
import { isAuditOwnerDiscordId } from "@/lib/auth";
import { CATEGORIES_SEED } from "@/lib/categories-seed";
import { getCachedCategories } from "@/lib/server-cache";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import {
  createServerSupabaseClient,
  hasSupabaseEnv,
} from "@/lib/supabase/server";
import type {
  SpeechCategoryOption,
  SpeechSessionHostState,
  SpeechSessionPublicState,
} from "@/lib/speech-protocol";
import type { SessionContextData } from "@/types/database";

const TOKEN_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
const MAX_LABEL_LENGTH = 160;

interface SpeechSessionRow {
  id: number;
  room_id: string | null;
  active_category: string | null;
  winner_name: string | null;
  is_locked: boolean | null;
  clear_signal: number | null;
  updated_by: string | null;
  updated_at: string | null;
}

interface MemorySpeechSession {
  roomToken: string;
  activeCategory: string;
  winnerName: string;
  isLocked: boolean;
  clearSignal: number;
  updatedAt: string;
}

export interface SpeechSessionPatch {
  activeCategory?: string;
  winnerName?: string;
  isLocked?: boolean;
  clearScreen?: boolean;
  generateInvite?: boolean;
  revokeInvite?: boolean;
  rotateToken?: boolean;
  resetLabels?: boolean;
}

const globalForSpeech = globalThis as unknown as {
  __mywavSpeechSession?: MemorySpeechSession;
};

export function isSpeechHost(session: SessionContextData): boolean {
  return Boolean(
    session.isAuthenticated &&
      (session.isAdmin || isAuditOwnerDiscordId(session.discordId))
  );
}

export function generateRoomToken(length = 12): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
  }
  return out;
}

export function tokensMatch(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate.trim().toLowerCase(), "utf8");
  const b = Buffer.from(expected.trim().toLowerCase(), "utf8");
  if (a.length === 0 || b.length === 0 || a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

function clampLabel(value: string): string {
  return value.trim().slice(0, MAX_LABEL_LENGTH);
}

function getMemoryStore(): MemorySpeechSession {
  if (!globalForSpeech.__mywavSpeechSession) {
    globalForSpeech.__mywavSpeechSession = {
      roomToken: "",
      activeCategory: "",
      winnerName: "",
      isLocked: false,
      clearSignal: 0,
      updatedAt: new Date().toISOString(),
    };
  }
  return globalForSpeech.__mywavSpeechSession;
}

function toHostStateFromMemory(
  mem: MemorySpeechSession
): SpeechSessionHostState {
  return {
    roomToken: mem.roomToken,
    activeCategory: mem.activeCategory,
    winnerName: mem.winnerName,
    isLocked: mem.isLocked,
    clearSignal: mem.clearSignal,
    updatedAt: mem.updatedAt,
    storageMode: "memory",
  };
}

function toHostStateFromRow(row: SpeechSessionRow): SpeechSessionHostState {
  return {
    roomToken: row.room_id ?? "",
    activeCategory: row.active_category ?? "",
    winnerName: row.winner_name ?? "",
    isLocked: Boolean(row.is_locked),
    clearSignal: Number(row.clear_signal ?? 0),
    updatedAt: row.updated_at ?? new Date().toISOString(),
    storageMode: "supabase",
  };
}

export function toPublicSpeechState(
  state: SpeechSessionHostState
): SpeechSessionPublicState {
  return {
    activeCategory: state.activeCategory,
    winnerName: state.winnerName,
    isLocked: state.isLocked,
    clearSignal: state.clearSignal,
    updatedAt: state.updatedAt,
  };
}

function isMissingTableError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("speech_stage_session") &&
    (msg.includes("does not exist") || msg.includes("could not find"))
  );
}

export async function getSpeechSession(): Promise<SpeechSessionHostState> {
  if (!hasSupabaseAdminEnv()) {
    return toHostStateFromMemory(getMemoryStore());
  }

  try {
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from("speech_stage_session")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error)) {
        return toHostStateFromMemory(getMemoryStore());
      }
      return toHostStateFromMemory(getMemoryStore());
    }

    // Preserve empty room_id ("") as a valid Closed / Revoked state
    if (data !== null) {
      const hostState = toHostStateFromRow(data as SpeechSessionRow);
      globalForSpeech.__mywavSpeechSession = {
        roomToken: hostState.roomToken,
        activeCategory: hostState.activeCategory,
        winnerName: hostState.winnerName,
        isLocked: hostState.isLocked,
        clearSignal: hostState.clearSignal,
        updatedAt: hostState.updatedAt,
      };
      return hostState;
    }

    // Table exists but singleton row is missing — seed closed state
    const now = new Date().toISOString();
    const { data: created, error: insertError } = await admin
      .from("speech_stage_session")
      .upsert(
        {
          id: 1,
          room_id: "",
          active_category: "",
          winner_name: "",
          is_locked: false,
          clear_signal: 0,
          updated_at: now,
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();

    if (insertError || !created) {
      return toHostStateFromMemory(getMemoryStore());
    }

    return toHostStateFromRow(created as SpeechSessionRow);
  } catch {
    return toHostStateFromMemory(getMemoryStore());
  }
}

export async function updateSpeechSession(
  patch: SpeechSessionPatch,
  updatedBy?: string | null
): Promise<SpeechSessionHostState> {
  const current = await getSpeechSession();
  const now = new Date().toISOString();

  let nextRoomToken = current.roomToken;
  let nextCategory = current.activeCategory;
  let nextWinnerName = current.winnerName;
  let nextLocked = current.isLocked;
  let nextClearSignal = current.clearSignal;

  if (patch.activeCategory !== undefined) {
    nextCategory = clampLabel(patch.activeCategory);
  }

  if (patch.winnerName !== undefined) {
    nextWinnerName = clampLabel(patch.winnerName);
  }

  if (patch.isLocked !== undefined) {
    nextLocked = Boolean(patch.isLocked);
  }

  if (patch.clearScreen) {
    nextClearSignal += 1;
  }

  if (patch.generateInvite || patch.rotateToken) {
    nextRoomToken = generateRoomToken();
    nextClearSignal += 1;
    nextLocked = false;
    if (patch.resetLabels) {
      nextCategory = "";
      nextWinnerName = "";
    }
  } else if (patch.revokeInvite) {
    nextRoomToken = "";
    nextClearSignal += 1;
    nextLocked = false;
    if (patch.resetLabels !== false) {
      nextCategory = "";
      nextWinnerName = "";
    }
  }

  const nextMem: MemorySpeechSession = {
    roomToken: nextRoomToken,
    activeCategory: nextCategory,
    winnerName: nextWinnerName,
    isLocked: nextLocked,
    clearSignal: nextClearSignal,
    updatedAt: now,
  };
  globalForSpeech.__mywavSpeechSession = nextMem;

  if (hasSupabaseAdminEnv() && current.storageMode === "supabase") {
    try {
      const admin = createAdminSupabaseClient();
      const { data, error } = await admin
        .from("speech_stage_session")
        .upsert(
          {
            id: 1,
            room_id: nextRoomToken,
            active_category: nextCategory,
            winner_name: nextWinnerName,
            is_locked: nextLocked,
            clear_signal: nextClearSignal,
            updated_by: updatedBy ?? null,
            updated_at: now,
          },
          { onConflict: "id" }
        )
        .select("*")
        .single();

      if (!error && data) {
        return toHostStateFromRow(data as SpeechSessionRow);
      }
    } catch {
      // Fall through to memory state
    }
  }

  return toHostStateFromMemory(nextMem);
}

export async function validateSpeechToken(
  token: string | null | undefined
): Promise<{
  valid: boolean;
  session: SpeechSessionPublicState | null;
  storageMode: "supabase" | "memory";
}> {
  const candidate = (token ?? "").trim();
  if (!candidate) {
    return { valid: false, session: null, storageMode: "memory" };
  }

  const current = await getSpeechSession();
  if (!current.roomToken || !tokensMatch(candidate, current.roomToken)) {
    return { valid: false, session: null, storageMode: current.storageMode };
  }

  return {
    valid: true,
    session: toPublicSpeechState(current),
    storageMode: current.storageMode,
  };
}

export async function loadSpeechCategories(): Promise<SpeechCategoryOption[]> {
  if (hasSupabaseEnv()) {
    try {
      const supabase = await createServerSupabaseClient();
      const rows = await getCachedCategories(supabase);
      if (rows.length > 0) {
        return rows.map((c) => ({ id: c.id, name: c.name, tier: c.tier }));
      }
    } catch {
      // Fall back to static seed below
    }
  }

  return CATEGORIES_SEED.map((c, idx) => ({
    id: idx + 1,
    name: c.name,
    tier: c.tier,
  }));
}
