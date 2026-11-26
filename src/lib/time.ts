import type { EventPhase, SiteSettings } from "@/types/database";

export const MYT_TIMEZONE = "Asia/Kuala_Lumpur";
const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;

export const PHASE_SEQUENCE: EventPhase[] = [
  "PHASE_1_NOMINATION",
  "PHASE_2_SHORTLISTING",
  "PHASE_3_VOTING",
  "PHASE_4_BLIND",
  "PHASE_5_CEREMONY",
];

/**
 * Returns YYYY-MM-DD in Malaysia Time (Asia/Kuala_Lumpur, UTC+8).
 */
export function getMytDateString(date: Date = new Date()): string {
  const mytDate = new Date(date.getTime() + MYT_OFFSET_MS);
  const year = mytDate.getUTCFullYear();
  const month = String(mytDate.getUTCMonth() + 1).padStart(2, "0");
  const day = String(mytDate.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns the ISO string of the next 00:00:00 Asia/Kuala_Lumpur (UTC+8).
 */
export function getNextMytMidnightIso(date: Date = new Date()): string {
  const mytDate = new Date(date.getTime() + MYT_OFFSET_MS);
  const nextMidnightUtcFromMyt = Date.UTC(
    mytDate.getUTCFullYear(),
    mytDate.getUTCMonth(),
    mytDate.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  return new Date(nextMidnightUtcFromMyt - MYT_OFFSET_MS).toISOString();
}

/**
 * Formats an ISO timestamp in human-readable Malaysia Time (MYT, UTC+8).
 */
export function formatMytDateTime(iso: string | null): string {
  if (!iso) return "Not scheduled";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Invalid date";
  return (
    new Intl.DateTimeFormat("en-MY", {
      timeZone: MYT_TIMEZONE,
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(d) + " MYT"
  );
}

/**
 * Converts a UTC ISO string into YYYY-MM-DDTHH:mm in Malaysia Time for <input type="datetime-local">.
 */
export function toMytDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const myt = new Date(d.getTime() + MYT_OFFSET_MS);
  const year = myt.getUTCFullYear();
  const month = String(myt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(myt.getUTCDate()).padStart(2, "0");
  const hour = String(myt.getUTCHours()).padStart(2, "0");
  const minute = String(myt.getUTCMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

/**
 * Parses a <input type="datetime-local"> value as Malaysia Time (UTC+8) and returns a UTC ISO string.
 */
export function fromMytDatetimeLocalValue(val: string): string | null {
  if (!val || !val.trim()) return null;
  const normalized = val.length === 16 ? `${val}:00+08:00` : `${val}+08:00`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/**
 * Computes the effective phase, automatically advancing one step if auto_transition is enabled
 * and phase_end_at has passed.
 */
export function getEffectivePhase(
  settings: Pick<SiteSettings, "current_phase" | "phase_end_at" | "auto_transition"> | null | undefined,
  now: Date = new Date()
): EventPhase {
  if (!settings) return "PHASE_1_NOMINATION";
  if (settings.auto_transition && settings.phase_end_at) {
    const endMs = new Date(settings.phase_end_at).getTime();
    if (!Number.isNaN(endMs) && now.getTime() >= endMs) {
      const idx = PHASE_SEQUENCE.indexOf(settings.current_phase);
      if (idx >= 0 && idx < PHASE_SEQUENCE.length - 1) {
        return PHASE_SEQUENCE[idx + 1];
      }
      return "PHASE_5_CEREMONY";
    }
  }
  return settings.current_phase;
}

export interface CountdownParts {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}

export function getCountdownParts(
  targetIso: string | null,
  nowMs: number = Date.now()
): CountdownParts {
  if (!targetIso) {
    return {
      totalMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      expired: true,
    };
  }
  const targetMs = new Date(targetIso).getTime();
  if (Number.isNaN(targetMs)) {
    return {
      totalMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      expired: true,
    };
  }
  const diff = Math.max(0, targetMs - nowMs);
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  const seconds = Math.floor((diff / 1000) % 60);

  return {
    totalMs: diff,
    days,
    hours,
    minutes,
    seconds,
    expired: diff <= 0,
  };
}

/**
 * Computes Malaysia Time (UTC+8) year for a given ISO date string.
 */
export function getMytYear(isoDate: string): number {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 2026;
  const myt = new Date(d.getTime() + MYT_OFFSET_MS);
  return myt.getUTCFullYear();
}
