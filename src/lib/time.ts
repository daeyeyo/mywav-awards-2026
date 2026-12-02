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
 * Formats an ISO timestamp for official certificates as "DD MMM YYYY, hh:mm AM/PM MYT".
 */
export function formatMytCertificateDateTime(iso: string | null): string {
  if (!iso) return "Not recorded";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Invalid date";

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: MYT_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(d);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const day = get("day");
  const month = get("month");
  const year = get("year");
  const hour = get("hour");
  const minute = get("minute");
  const dayPeriod = get("dayPeriod").toUpperCase() || "AM";

  return `${day} ${month} ${year}, ${hour}:${minute} ${dayPeriod} MYT`;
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
 * Returns true only when admins have explicitly deployed Voting.
 */
export function isVotingDeployed(
  settings: Pick<SiteSettings, "voting_deployed"> | null | undefined
): boolean {
  return settings?.voting_deployed === true;
}

/**
 * Computes the effective phase.
 * - Never opens Voting/Blind solely from a timer or phase_end_at: requires explicit voting_deployed = true.
 * - auto_transition may close Phase 1 Nominations into Admin Review, or advance Voting -> Blind -> Ceremony,
 *   but NEVER auto-advances from PHASE_2_SHORTLISTING into PHASE_3_VOTING.
 */
export function getEffectivePhase(
  settings:
    | Pick<
        SiteSettings,
        "current_phase" | "phase_end_at" | "auto_transition" | "voting_deployed"
      >
    | null
    | undefined,
  now: Date = new Date()
): EventPhase {
  if (!settings) return "PHASE_1_NOMINATION";

  if (
    (settings.current_phase === "PHASE_3_VOTING" ||
      settings.current_phase === "PHASE_4_BLIND") &&
    settings.voting_deployed !== true
  ) {
    return "PHASE_2_SHORTLISTING";
  }

  if (settings.auto_transition && settings.phase_end_at) {
    const endMs = new Date(settings.phase_end_at).getTime();
    if (!Number.isNaN(endMs) && now.getTime() >= endMs) {
      switch (settings.current_phase) {
        case "PHASE_1_NOMINATION":
          return "PHASE_2_SHORTLISTING";
        case "PHASE_2_SHORTLISTING":
          // Never auto-open Voting on a schedule; requires explicit admin deployment
          return "PHASE_2_SHORTLISTING";
        case "PHASE_3_VOTING":
          return "PHASE_4_BLIND";
        case "PHASE_4_BLIND":
          return "PHASE_5_CEREMONY";
        default:
          return "PHASE_5_CEREMONY";
      }
    }
  }

  return settings.current_phase;
}

/**
 * Returns true only when admins have explicitly deployed voting AND the effective phase is Voting or Blind Finale.
 */
export function isVotingLive(
  settings:
    | Pick<
        SiteSettings,
        "current_phase" | "phase_end_at" | "auto_transition" | "voting_deployed"
      >
    | null
    | undefined,
  now: Date = new Date()
): boolean {
  if (!isVotingDeployed(settings)) return false;
  const phase = getEffectivePhase(settings, now);
  return phase === "PHASE_3_VOTING" || phase === "PHASE_4_BLIND";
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
