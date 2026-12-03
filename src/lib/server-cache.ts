import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MAX_APPROVED_NOMINEES_PER_CATEGORY,
  normalizeCategoriesDisplay,
} from "@/lib/constants";
import { upgradeDiscordAvatarUrl } from "@/lib/utils";
import type {
  Category,
  OfficialNominee,
  ServerMember,
  SiteSettings,
} from "@/types/database";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const globalForCache = globalThis as unknown as {
  __mywavServerCache?: Map<string, CacheEntry<unknown>>;
  __mywavServerInFlight?: Map<string, Promise<unknown>>;
};

const cacheStore =
  globalForCache.__mywavServerCache ??
  (globalForCache.__mywavServerCache = new Map());
const inFlightStore =
  globalForCache.__mywavServerInFlight ??
  (globalForCache.__mywavServerInFlight = new Map());

export const CACHE_KEYS = {
  SITE_SETTINGS: "site_settings",
  CATEGORIES: "categories",
  APPROVED_TOP5_NOMINEES: "approved_top5_nominees",
  VOTE_TOTALS: "vote_totals",
  MEMBERS_DIRECTORY: "members_directory",
  CUSTOM_SUGGESTIONS: "custom_suggestions_all",
} as const;

export function getStaleCacheValue<T>(key: string): T | undefined {
  const entry = cacheStore.get(key);
  return entry ? (entry.value as T) : undefined;
}

export function invalidateCacheKey(key: string): void {
  cacheStore.delete(key);
  inFlightStore.delete(key);
}

export function invalidateCachePrefix(prefix: string): void {
  for (const key of cacheStore.keys()) {
    if (key.startsWith(prefix)) cacheStore.delete(key);
  }
  for (const key of inFlightStore.keys()) {
    if (key.startsWith(prefix)) inFlightStore.delete(key);
  }
}

/**
 * Single-flight TTL cache with stale-on-error fallback to prevent thundering
 * herds during nomination or midnight MYT ticket-claim spikes.
 */
export async function getOrLoadCached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const now = Date.now();
  const existing = cacheStore.get(key);
  if (existing && existing.expiresAt > now) {
    return existing.value as T;
  }

  const pending = inFlightStore.get(key) as Promise<T> | undefined;
  if (pending) {
    return pending;
  }

  const run = (async () => {
    try {
      const value = await loader();
      cacheStore.set(key, {
        value,
        expiresAt: Date.now() + ttlMs,
      });
      return value;
    } catch (err) {
      if (existing) {
        return existing.value as T;
      }
      throw err;
    } finally {
      inFlightStore.delete(key);
    }
  })();

  inFlightStore.set(key, run);
  return run;
}

export async function getCachedSiteSettings(
  db: SupabaseClient
): Promise<SiteSettings | null> {
  return getOrLoadCached(CACHE_KEYS.SITE_SETTINGS, 10_000, async () => {
    const { data, error } = await db
      .from("site_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    if (error) throw error;
    return (data as SiteSettings | null) ?? null;
  });
}

export async function getCachedCategories(
  db: SupabaseClient
): Promise<Category[]> {
  return getOrLoadCached(CACHE_KEYS.CATEGORIES, 60_000, async () => {
    const { data, error } = await db
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true });
    if (error) throw error;
    return normalizeCategoriesDisplay((data as Category[] | null) ?? []);
  });
}

export async function getCachedApprovedTop5Nominees(
  db: SupabaseClient
): Promise<OfficialNominee[]> {
  return getOrLoadCached(CACHE_KEYS.APPROVED_TOP5_NOMINEES, 15_000, async () => {
    const { data, error } = await db
      .from("official_nominees")
      .select("*")
      .eq("is_approved", true)
      .eq("eligibility_status", "ELIGIBLE")
      .order("sort_order", { ascending: true })
      .order("nomination_count", { ascending: false })
      .order("id", { ascending: true });

    if (error) throw error;

    const countByCat = new Map<number, number>();
    const result: OfficialNominee[] = [];

    for (const n of (data as OfficialNominee[] | null) ?? []) {
      const current = countByCat.get(n.category_id) ?? 0;
      if (current >= MAX_APPROVED_NOMINEES_PER_CATEGORY) continue;
      countByCat.set(n.category_id, current + 1);
      result.push({
        ...n,
        avatar_url: n.avatar_url ? upgradeDiscordAvatarUrl(n.avatar_url, 512) : null,
        secondary_avatar_url: n.secondary_avatar_url
          ? upgradeDiscordAvatarUrl(n.secondary_avatar_url, 512)
          : null,
      });
    }

    return result;
  });
}

export interface VoteTotalsSnapshot {
  catTotals: Record<number, number>;
  nomTotals: Record<string, number>;
}

/**
 * Paginates `votes` in 1,000-row chunks so PostgREST's default 1,000-row cap
 * never truncates tallies once vote counts grow past 1,000.
 */
export async function fetchAllVoteTotalsUncached(
  admin: SupabaseClient
): Promise<VoteTotalsSnapshot> {
  const catTotals: Record<number, number> = {};
  const nomTotals: Record<string, number> = {};

  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data, error } = await admin
      .from("votes")
      .select("category_id, nominee_id")
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) throw error;
    const rows = data ?? [];
    for (const v of rows) {
      catTotals[v.category_id] = (catTotals[v.category_id] ?? 0) + 1;
      nomTotals[v.nominee_id] = (nomTotals[v.nominee_id] ?? 0) + 1;
    }

    if (rows.length < pageSize) break;
    offset += pageSize;
  }

  return { catTotals, nomTotals };
}

export async function getCachedVoteTotals(
  admin: SupabaseClient
): Promise<VoteTotalsSnapshot> {
  return getOrLoadCached(CACHE_KEYS.VOTE_TOTALS, 15_000, () =>
    fetchAllVoteTotalsUncached(admin)
  );
}

const MAX_IN_MEMORY_DIRECTORY = 5000;

/**
 * Caches non-bot server members (up to 5,000 rows) for sub-millisecond search
 * filtering during `/nominate` bursts. Returns null if the directory exceeds
 * 5,000 members so callers fall back to indexed database `.ilike` queries.
 */
export async function getCachedMembersDirectory(
  db: SupabaseClient
): Promise<ServerMember[] | null> {
  return getOrLoadCached(CACHE_KEYS.MEMBERS_DIRECTORY, 30_000, async () => {
    const pageSize = 1000;
    const all: ServerMember[] = [];
    let offset = 0;

    while (offset < MAX_IN_MEMORY_DIRECTORY) {
      const { data, error } = await db
        .from("server_members")
        .select(
          "discord_id, username, display_name, avatar_url, joined_year, is_bot"
        )
        .eq("is_bot", false)
        .order("display_name", { ascending: true })
        .order("discord_id", { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) throw error;
      const batch = (data as ServerMember[] | null) ?? [];
      all.push(...batch);

      if (batch.length < pageSize) {
        return all;
      }
      offset += pageSize;
    }

    return null;
  });
}
