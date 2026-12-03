import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { isAuditOwnerDiscordId } from "@/lib/auth";
import { MAX_APPROVED_NOMINEES_PER_CATEGORY } from "@/lib/constants";
import { getMytDateString } from "@/lib/time";
import type {
  BallotWithVotes,
  Category,
  DailyCheckinClaim,
  OfficialNominee,
  SiteSettings,
  VoteTicketWallet,
} from "@/types/database";

interface DevSandboxStore {
  wallets: Record<string, VoteTicketWallet>;
  claims: DailyCheckinClaim[];
  ballots: BallotWithVotes[];
}

const SANDBOX_FILE_PATH = path.join(
  process.cwd(),
  ".next",
  "cache",
  "mywav-dev-voting-sandbox.json"
);

const globalForSandbox = globalThis as unknown as {
  __mywavDevVotingSandbox?: DevSandboxStore;
};

/**
 * Strict server-only guardrail:
 * - Never runs in client bundles (`typeof window !== "undefined"`).
 * - Always ignored in Vercel production (`VERCEL_ENV === "production"`), even if
 *   env vars were accidentally set.
 * - Allowed only in local development (`NODE_ENV !== "production"`) or non-production previews.
 */
export function isDevOverrideAllowed(): boolean {
  if (typeof window !== "undefined") return false;
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.VERCEL_ENV !== "production"
  );
}

export function isDevForceVotingPhase(): boolean {
  if (!isDevOverrideAllowed()) return false;
  const raw = (process.env.DEV_FORCE_VOTING_PHASE ?? "").trim().toLowerCase();
  return raw === "true" || raw === "1";
}

function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getDevMockMytDate(): string | null {
  if (!isDevOverrideAllowed()) return null;
  const raw = (process.env.DEV_MOCK_MYT_DATE ?? "").trim();
  if (!raw) return null;
  return isValidCalendarDate(raw) ? raw : null;
}

export function getEffectiveMytDateString(now: Date = new Date()): string {
  return getDevMockMytDate() ?? getMytDateString(now);
}

export const OWNER_VOTING_PREVIEW_COOKIE = "owner_voting_preview";

function getOwnerPreviewSigningSecret(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "mywav-owner-preview-fallback"
  );
}

export function createOwnerPreviewCookieValue(discordId: string): string {
  const sig = crypto
    .createHmac("sha256", getOwnerPreviewSigningSecret())
    .update(`owner_voting_preview:v1:${discordId}`)
    .digest("hex")
    .slice(0, 32);
  return `1.${sig}`;
}

export function verifyOwnerPreviewCookieValue(
  rawCookie: string | undefined,
  discordId: string
): boolean {
  if (!rawCookie || !rawCookie.startsWith("1.") || !discordId) return false;
  const expected = createOwnerPreviewCookieValue(discordId);
  const actualBuf = Buffer.from(rawCookie, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Env-based Owner Voting Preview flag (works in production too, strictly
 * restricted to authenticated users listed in `AUDIT_OWNER_DISCORD_IDS`).
 */
export function isOwnerVotingPreviewEnvEnabled(): boolean {
  if (typeof window !== "undefined") return false;
  const raw = (process.env.OWNER_VOTING_PREVIEW ?? "").trim().toLowerCase();
  return raw === "true" || raw === "1";
}

export async function getOwnerVotingPreviewState(
  discordId: string | null | undefined
): Promise<{ active: boolean; viaEnv: boolean; viaCookie: boolean }> {
  if (!discordId || !isAuditOwnerDiscordId(discordId)) {
    return { active: false, viaEnv: false, viaCookie: false };
  }

  const viaEnv = isOwnerVotingPreviewEnvEnabled();
  let viaCookie = false;

  try {
    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(OWNER_VOTING_PREVIEW_COOKIE)?.value;
    viaCookie = verifyOwnerPreviewCookieValue(rawCookie, discordId);
  } catch {
    viaCookie = false;
  }

  return {
    active: viaEnv || viaCookie,
    viaEnv,
    viaCookie,
  };
}

export function applyVotingPhaseOverride(
  settings: SiteSettings | null,
  options?: { ownerPreview?: boolean }
): SiteSettings | null {
  const shouldOverride =
    isDevForceVotingPhase() || options?.ownerPreview === true;
  if (!shouldOverride) return settings;

  if (
    settings?.voting_deployed === true &&
    (settings.current_phase === "PHASE_3_VOTING" ||
      settings.current_phase === "PHASE_4_BLIND")
  ) {
    return settings;
  }

  const nowIso = new Date().toISOString();
  if (!settings) {
    return {
      id: 1,
      current_phase: "PHASE_3_VOTING",
      phase_end_at: null,
      auto_transition: false,
      voting_deployed: true,
      voting_deployed_at: nowIso,
      voting_deployed_by: options?.ownerPreview
        ? "owner-preview"
        : "dev-override",
      show_live_percentages: true,
      ceremony_title: "MYWAV Awards 2026",
      announcement_banner: null,
      updated_at: nowIso,
    };
  }
  return {
    ...settings,
    current_phase: "PHASE_3_VOTING",
    voting_deployed: true,
    voting_deployed_at: settings.voting_deployed_at ?? nowIso,
    show_live_percentages: settings.show_live_percentages ?? true,
  };
}

export function applyDevVotingSettingsOverride(
  settings: SiteSettings | null
): SiteSettings | null {
  return applyVotingPhaseOverride(settings);
}

export function getPreviousCalendarDate(dateStr: string): string {
  if (!isValidCalendarDate(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 1, d - 1));
  const py = prev.getUTCFullYear();
  const pm = String(prev.getUTCMonth() + 1).padStart(2, "0");
  const pd = String(prev.getUTCDate()).padStart(2, "0");
  return `${py}-${pm}-${pd}`;
}

export function fillDevPlaceholderFinalists(
  categories: Category[],
  existingApproved: OfficialNominee[]
): OfficialNominee[] {
  const byCat = new Map<number, OfficialNominee[]>();
  for (const n of existingApproved) {
    if (n.eligibility_status === "INELIGIBLE" || n.is_approved === false) {
      continue;
    }
    const arr = byCat.get(n.category_id) ?? [];
    if (arr.length < MAX_APPROVED_NOMINEES_PER_CATEGORY) {
      arr.push(n);
      byCat.set(n.category_id, arr);
    }
  }

  const nowIso = new Date().toISOString();
  const output: OfficialNominee[] = [];

  for (const cat of categories) {
    const list = [...(byCat.get(cat.id) ?? [])];
    for (
      let slot = list.length + 1;
      slot <= MAX_APPROVED_NOMINEES_PER_CATEGORY;
      slot++
    ) {
      const catHex = String(cat.id).padStart(4, "0");
      const id = `00000000-0000-4000-8000-${catHex}0000000${slot}`;
      const avatarIdx = (cat.id + slot) % 6;
      const secondaryIdx = (cat.id + slot + 2) % 6;

      let displayName = `${cat.name} Pick #${slot}`;
      if (cat.category_type === "MEMBER") {
        displayName = `Test WAV Member #${slot}`;
      } else if (cat.category_type === "DUO") {
        displayName = `Test Duo A${slot} × B${slot}`;
      }

      list.push({
        id,
        category_id: cat.id,
        nominee_type: cat.category_type,
        target_discord_id: null,
        duo_member_1_id: null,
        duo_member_2_id: null,
        duo_pair_key: null,
        display_name: displayName,
        subtitle: `Local Dev Placeholder · Finalist #${slot}`,
        avatar_url: `https://cdn.discordapp.com/embed/avatars/${avatarIdx}.png`,
        secondary_avatar_url:
          cat.category_type === "DUO"
            ? `https://cdn.discordapp.com/embed/avatars/${secondaryIdx}.png`
            : null,
        campaign_quote: `Sample finalist #${slot} for local voting verification.`,
        nomination_count: Math.max(1, 20 - slot * 3),
        sort_order: slot,
        is_approved: true,
        eligibility_status: "ELIGIBLE",
        eligibility_note: null,
        created_at: nowIso,
        updated_at: nowIso,
      });
    }
    output.push(...list);
  }

  return output;
}

function createEmptyStore(): DevSandboxStore {
  return { wallets: {}, claims: [], ballots: [] };
}

function readSandboxStore(): DevSandboxStore {
  if (globalForSandbox.__mywavDevVotingSandbox) {
    return globalForSandbox.__mywavDevVotingSandbox;
  }

  try {
    if (fs.existsSync(SANDBOX_FILE_PATH)) {
      const raw = fs.readFileSync(SANDBOX_FILE_PATH, "utf8");
      const parsed = JSON.parse(raw) as Partial<DevSandboxStore>;
      const loaded: DevSandboxStore = {
        wallets: parsed.wallets && typeof parsed.wallets === "object" ? parsed.wallets : {},
        claims: Array.isArray(parsed.claims) ? parsed.claims : [],
        ballots: Array.isArray(parsed.ballots) ? parsed.ballots : [],
      };
      globalForSandbox.__mywavDevVotingSandbox = loaded;
      return loaded;
    }
  } catch {
    // Fallback cleanly to empty in-memory store
  }

  const fresh = createEmptyStore();
  globalForSandbox.__mywavDevVotingSandbox = fresh;
  return fresh;
}

function writeSandboxStore(store: DevSandboxStore): void {
  globalForSandbox.__mywavDevVotingSandbox = store;
  try {
    fs.mkdirSync(path.dirname(SANDBOX_FILE_PATH), { recursive: true });
    fs.writeFileSync(SANDBOX_FILE_PATH, JSON.stringify(store, null, 2), "utf8");
  } catch {
    // Keep in-memory store if disk write is restricted
  }
}

function buildEmptyWallet(discordId: string): VoteTicketWallet {
  return {
    voter_discord_id: discordId,
    available_tickets: 0,
    total_earned: 0,
    total_spent: 0,
    current_streak: 0,
    longest_streak: 0,
    last_claim_date_myt: null,
    updated_at: new Date().toISOString(),
  };
}

export function devGetTicketState(discordId: string, todayMyt: string) {
  const store = readSandboxStore();
  const wallet = store.wallets[discordId] ?? buildEmptyWallet(discordId);
  const claims = store.claims
    .filter((c) => c.voter_discord_id === discordId)
    .sort((a, b) => b.claim_date_myt.localeCompare(a.claim_date_myt))
    .slice(0, 30);

  const todayClaim =
    claims.find((c) => c.claim_date_myt === todayMyt) ?? null;
  const yesterdayMyt = getPreviousCalendarDate(todayMyt);
  const isStreakActive =
    wallet.last_claim_date_myt === todayMyt ||
    wallet.last_claim_date_myt === yesterdayMyt;
  const effectiveStreak = isStreakActive ? wallet.current_streak : 0;

  const ballotsCastCount = store.ballots.filter(
    (b) => b.voter_discord_id === discordId
  ).length;

  return {
    wallet,
    effectiveStreak,
    claimedToday: Boolean(todayClaim),
    todayClaim,
    claims,
    ballotsCastCount,
  };
}

export function devClaimDailyCheckinTicket(
  discordId: string,
  todayMyt: string,
  ticketCode: string
) {
  const store = readSandboxStore();
  const existingWallet = store.wallets[discordId] ?? buildEmptyWallet(discordId);
  const existingClaim = store.claims.find(
    (c) => c.voter_discord_id === discordId && c.claim_date_myt === todayMyt
  );

  if (existingClaim) {
    return {
      already_claimed: true,
      awarded_tickets: 0,
      claim: existingClaim,
      wallet: existingWallet,
    };
  }

  const yesterdayMyt = getPreviousCalendarDate(todayMyt);
  const newStreak =
    existingWallet.last_claim_date_myt === yesterdayMyt
      ? existingWallet.current_streak + 1
      : 1;
  const cycleDay = ((newStreak - 1) % 7) + 1;
  const bonus =
    cycleDay === 3 ? 1 : cycleDay === 5 ? 1 : cycleDay === 7 ? 2 : 0;
  const totalAwarded = 1 + bonus;
  const nowIso = new Date().toISOString();

  const newClaim: DailyCheckinClaim = {
    id: crypto.randomUUID(),
    voter_discord_id: discordId,
    claim_date_myt: todayMyt,
    streak_day: newStreak,
    cycle_day: cycleDay,
    base_tickets: 1,
    bonus_tickets: bonus,
    total_tickets_awarded: totalAwarded,
    ticket_code: ticketCode,
    claimed_at: nowIso,
  };

  const updatedWallet: VoteTicketWallet = {
    voter_discord_id: discordId,
    available_tickets: existingWallet.available_tickets + totalAwarded,
    total_earned: existingWallet.total_earned + totalAwarded,
    total_spent: existingWallet.total_spent,
    current_streak: newStreak,
    longest_streak: Math.max(existingWallet.longest_streak, newStreak),
    last_claim_date_myt: todayMyt,
    updated_at: nowIso,
  };

  store.claims.push(newClaim);
  store.wallets[discordId] = updatedWallet;
  writeSandboxStore(store);

  return {
    already_claimed: false,
    awarded_tickets: totalAwarded,
    claim: newClaim,
    wallet: updatedWallet,
  };
}

export function devGetRecentBallots(discordId: string): BallotWithVotes[] {
  const store = readSandboxStore();
  return store.ballots
    .filter((b) => b.voter_discord_id === discordId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 20);
}

export function devSubmitFullBallot(
  discordId: string,
  todayMyt: string,
  receiptCode: string,
  picks: Array<{ category_id: number; nominee_id: string }>,
  totalCategories: number
): { ok: true; ballot: BallotWithVotes; wallet: VoteTicketWallet } | { ok: false; code: "INSUFFICIENT_TICKETS" } {
  const store = readSandboxStore();
  const wallet = store.wallets[discordId] ?? buildEmptyWallet(discordId);

  if (wallet.available_tickets < 1) {
    return { ok: false, code: "INSUFFICIENT_TICKETS" };
  }

  const nowIso = new Date().toISOString();
  const updatedWallet: VoteTicketWallet = {
    ...wallet,
    available_tickets: wallet.available_tickets - 1,
    total_spent: wallet.total_spent + 1,
    updated_at: nowIso,
  };

  const ballotNumber =
    store.ballots.filter((b) => b.voter_discord_id === discordId).length + 1;

  const ballot: BallotWithVotes = {
    id: crypto.randomUUID(),
    voter_discord_id: discordId,
    vote_date: todayMyt,
    categories_voted: totalCategories,
    receipt_code: receiptCode,
    tickets_spent: 1,
    ballot_number: ballotNumber,
    created_at: nowIso,
    votes: picks,
  };

  store.wallets[discordId] = updatedWallet;
  store.ballots.push(ballot);
  writeSandboxStore(store);

  return { ok: true, ballot, wallet: updatedWallet };
}

export function devGetSandboxVoteTotals() {
  const store = readSandboxStore();
  const catTotals: Record<number, number> = {};
  const nomTotals: Record<string, number> = {};

  for (const b of store.ballots) {
    for (const v of b.votes) {
      catTotals[v.category_id] = (catTotals[v.category_id] ?? 0) + 1;
      nomTotals[v.nominee_id] = (nomTotals[v.nominee_id] ?? 0) + 1;
    }
  }

  return { catTotals, nomTotals };
}

export function devGetAllSandboxData(): DevSandboxStore {
  return readSandboxStore();
}

export function devResetSandbox(discordId?: string): void {
  if (!discordId) {
    writeSandboxStore(createEmptyStore());
    return;
  }
  const store = readSandboxStore();
  delete store.wallets[discordId];
  store.claims = store.claims.filter((c) => c.voter_discord_id !== discordId);
  store.ballots = store.ballots.filter((b) => b.voter_discord_id !== discordId);
  writeSandboxStore(store);
}
