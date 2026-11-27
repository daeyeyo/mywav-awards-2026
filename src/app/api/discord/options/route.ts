import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { getOrLoadCached, getStaleCacheValue } from "@/lib/server-cache";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { createServerSupabaseClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { getDiscordDefaultAvatar, upgradeDiscordAvatarUrl } from "@/lib/utils";
import type { DiscordOptionCategory, DiscordOptionItem } from "@/types/database";

export const dynamic = "force-dynamic";

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const DISCORD_TIMEOUT_MS = 7000;
const VIEW_CHANNEL_BIT = BigInt(1) << BigInt(10); // 1024

interface CachedResult {
  expiresAt: number;
  options: DiscordOptionItem[];
  source: "discord" | "fallback";
  warning?: string;
}

const globalForDiscordOptions = globalThis as unknown as {
  __mywavDiscordOptsCache?: Map<DiscordOptionCategory, CachedResult>;
  __mywavDiscordOptsInFlight?: Map<DiscordOptionCategory, Promise<CachedResult>>;
  __mywavDiscordRateLimitedUntil?: number;
};

const cacheMap =
  globalForDiscordOptions.__mywavDiscordOptsCache ??
  (globalForDiscordOptions.__mywavDiscordOptsCache = new Map());
const inFlightMap =
  globalForDiscordOptions.__mywavDiscordOptsInFlight ??
  (globalForDiscordOptions.__mywavDiscordOptsInFlight = new Map());

function parseRetryAfterMs(res: Response): number {
  const header = res.headers.get("retry-after");
  if (!header) return 15_000;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(120_000, Math.ceil(seconds * 1000));
  }
  return 15_000;
}

function getStaleCategoryOptions(
  category: DiscordOptionCategory
): CachedResult | null {
  const prev = cacheMap.get(category);
  if (prev && prev.options.length > 0) {
    return {
      ...prev,
      expiresAt: Date.now() + 30_000,
    };
  }
  return null;
}

async function fetchGuildChannelsCached(
  guildId: string,
  headers: Record<string, string>
): Promise<{
  channels: DiscordGuildChannel[] | null;
  status?: number;
  rateLimitedMs?: number;
}> {
  const cacheKey = `discord_guild_channels:${guildId}`;
  try {
    const channels = await getOrLoadCached(cacheKey, CACHE_TTL_MS, async () => {
      const res = await fetch(
        `https://discord.com/api/v10/guilds/${guildId}/channels`,
        {
          headers,
          cache: "no-store",
          signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
        }
      );
      if (res.status === 429) {
        const retryMs = parseRetryAfterMs(res);
        globalForDiscordOptions.__mywavDiscordRateLimitedUntil =
          Date.now() + retryMs;
        throw new Error(`RATE_LIMIT:${retryMs}`);
      }
      if (!res.ok) {
        throw new Error(`HTTP:${res.status}`);
      }
      return (await res.json()) as DiscordGuildChannel[];
    });
    return { channels };
  } catch (err) {
    const stale = getStaleCacheValue<DiscordGuildChannel[]>(cacheKey);
    if (stale && stale.length > 0) {
      return { channels: stale };
    }
    const msg = err instanceof Error ? err.message : "";
    if (msg.startsWith("RATE_LIMIT:")) {
      return {
        channels: null,
        status: 429,
        rateLimitedMs: Number(msg.split(":")[1]) || 15_000,
      };
    }
    if (msg.startsWith("HTTP:")) {
      return { channels: null, status: Number(msg.split(":")[1]) || 502 };
    }
    return { channels: null };
  }
}

interface DiscordPermissionOverwrite {
  id: string;
  type: number; // 0 = role, 1 = member
  allow: string;
  deny: string;
}

interface DiscordGuildChannel {
  id: string;
  type: number;
  name?: string;
  parent_id?: string | null;
  position?: number;
  permission_overwrites?: DiscordPermissionOverwrite[];
}

interface DiscordThread {
  id: string;
  type: number;
  name?: string;
  parent_id?: string | null;
}

interface DiscordGuildMember {
  nick?: string | null;
  user?: {
    id: string;
    username: string;
    global_name?: string | null;
    avatar?: string | null;
    bot?: boolean;
  };
}

function normalizeCategoryParam(
  raw: string | null
): DiscordOptionCategory | null {
  const val = (raw ?? "").trim().toLowerCase();
  if (val === "bot" || val === "mywav-bot") return "bot";
  if (val === "vc" || val === "mywav-vc") return "vc";
  if (val === "haus" || val === "mywav-haus") return "haus";
  return null;
}

function buildBotAvatar(userId: string, avatarHash?: string | null): string {
  if (avatarHash) {
    const ext = avatarHash.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/avatars/${userId}/${avatarHash}.${ext}?size=512`;
  }
  return getDiscordDefaultAvatar(userId);
}

function hasViewChannelDeny(
  overwrites: DiscordPermissionOverwrite[] | undefined,
  guildId: string
): boolean {
  if (!Array.isArray(overwrites)) return false;
  const everyoneOw = overwrites.find((ow) => ow.id === guildId);
  if (!everyoneOw) return false;
  try {
    const deny = BigInt(everyoneOw.deny || "0");
    return (deny & VIEW_CHANNEL_BIT) === VIEW_CHANNEL_BIT;
  } catch {
    return false;
  }
}

function hasViewChannelAllow(
  overwrites: DiscordPermissionOverwrite[] | undefined,
  guildId: string
): boolean {
  if (!Array.isArray(overwrites)) return false;
  const everyoneOw = overwrites.find((ow) => ow.id === guildId);
  if (!everyoneOw) return false;
  try {
    const allow = BigInt(everyoneOw.allow || "0");
    return (allow & VIEW_CHANNEL_BIT) === VIEW_CHANNEL_BIT;
  } catch {
    return false;
  }
}

function isChannelPublic(
  channel: DiscordGuildChannel,
  channelById: Map<string, DiscordGuildChannel>,
  guildId: string
): boolean {
  // Explicit @everyone VIEW_CHANNEL deny on the channel always hides it
  if (hasViewChannelDeny(channel.permission_overwrites, guildId)) {
    return false;
  }

  // If the channel belongs to a category whose @everyone VIEW_CHANNEL is denied,
  // only treat it as public if the channel explicitly overrides allow
  if (channel.parent_id) {
    const parent = channelById.get(channel.parent_id);
    if (
      parent &&
      hasViewChannelDeny(parent.permission_overwrites, guildId) &&
      !hasViewChannelAllow(channel.permission_overwrites, guildId)
    ) {
      return false;
    }
  }

  return true;
}

async function fetchCachedBotsFromDb(): Promise<DiscordOptionItem[]> {
  if (!hasSupabaseEnv()) return [];
  try {
    const db = hasSupabaseAdminEnv()
      ? createAdminSupabaseClient()
      : await createServerSupabaseClient();
    const { data } = await db
      .from("server_members")
      .select("discord_id, username, display_name, avatar_url")
      .eq("is_bot", true)
      .order("display_name", { ascending: true })
      .limit(100);

    return (data ?? []).map((b) => ({
      id: b.discord_id,
      label: b.display_name || b.username,
      subtitle: `@${b.username}`,
      avatar_url: b.avatar_url
        ? upgradeDiscordAvatarUrl(b.avatar_url, 512)
        : getDiscordDefaultAvatar(b.discord_id),
      kind: "bot" as const,
    }));
  } catch {
    return [];
  }
}

async function fetchDiscordOptionsUncached(
  category: DiscordOptionCategory
): Promise<CachedResult> {
  const botToken = process.env.DISCORD_BOT_TOKEN;
  const guildId = process.env.DISCORD_GUILD_ID;

  if (!botToken || !guildId) {
    const fallbackBots =
      category === "bot" ? await fetchCachedBotsFromDb() : [];
    return {
      expiresAt: Date.now() + 60_000,
      options: fallbackBots,
      source: "fallback",
      warning: "DISCORD_BOT_TOKEN or DISCORD_GUILD_ID not configured.",
    };
  }

  const headers = {
    Authorization: `Bot ${botToken}`,
  };

  if (
    globalForDiscordOptions.__mywavDiscordRateLimitedUntil &&
    globalForDiscordOptions.__mywavDiscordRateLimitedUntil > Date.now()
  ) {
    const stale = getStaleCategoryOptions(category);
    if (stale) return stale;
    if (category === "bot") {
      const fallbackBots = await fetchCachedBotsFromDb();
      return {
        expiresAt: Date.now() + 20_000,
        options: fallbackBots,
        source: "fallback",
        warning: "Discord API rate-limited; using cached DB bots.",
      };
    }
  }

  try {
    if (category === "bot") {
      const bots: DiscordOptionItem[] = [];
      let after = "0";
      let page = 0;

      while (page < 10) {
        page++;
        const res = await fetch(
          `https://discord.com/api/v10/guilds/${guildId}/members?limit=1000&after=${after}`,
          {
            headers,
            cache: "no-store",
            signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
          }
        );

        if (res.status === 429) {
          const retryMs = parseRetryAfterMs(res);
          globalForDiscordOptions.__mywavDiscordRateLimitedUntil =
            Date.now() + retryMs;
          const stale = getStaleCategoryOptions("bot");
          if (stale) return stale;
          const fallbackBots = await fetchCachedBotsFromDb();
          return {
            expiresAt: Date.now() + Math.min(30_000, retryMs),
            options: fallbackBots,
            source: "fallback",
            warning: "Discord API rate-limited (429); using cached DB bots.",
          };
        }

        if (!res.ok) {
          const stale = getStaleCategoryOptions("bot");
          if (stale) return stale;
          const fallbackBots = await fetchCachedBotsFromDb();
          return {
            expiresAt: Date.now() + 60_000,
            options: fallbackBots,
            source: "fallback",
            warning: `Discord members fetch returned ${res.status}.`,
          };
        }

        const batch = (await res.json()) as DiscordGuildMember[];
        if (!Array.isArray(batch) || batch.length === 0) break;

        for (const gm of batch) {
          if (!gm.user?.bot) continue;
          const display =
            gm.nick || gm.user.global_name || gm.user.username || "Bot";
          bots.push({
            id: gm.user.id,
            label: display,
            subtitle: `@${gm.user.username}`,
            avatar_url: buildBotAvatar(gm.user.id, gm.user.avatar),
            kind: "bot",
          });
        }

        const lastId = batch[batch.length - 1]?.user?.id;
        if (batch.length < 1000 || !lastId) break;
        after = lastId;
      }

      bots.sort((a, b) => a.label.localeCompare(b.label));
      return {
        expiresAt: Date.now() + CACHE_TTL_MS,
        options: bots,
        source: "discord",
      };
    }

    // Share cached guild channels between VC and Haus categories
    const channelsLookup = await fetchGuildChannelsCached(guildId, headers);
    if (!channelsLookup.channels) {
      const stale = getStaleCategoryOptions(category);
      if (stale) return stale;
      return {
        expiresAt: Date.now() + (channelsLookup.rateLimitedMs ?? 60_000),
        options: [],
        source: "fallback",
        warning: channelsLookup.status
          ? `Discord channels fetch returned ${channelsLookup.status}.`
          : "Failed to reach Discord API.",
      };
    }

    const channels = channelsLookup.channels;
    const channelById = new Map<string, DiscordGuildChannel>();
    for (const ch of channels) {
      channelById.set(ch.id, ch);
    }

    if (category === "vc") {
      const vcOptions: DiscordOptionItem[] = channels
        .filter(
          (ch) =>
            (ch.type === 2 || ch.type === 13) &&
            Boolean(ch.name) &&
            isChannelPublic(ch, channelById, guildId)
        )
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
        .map((ch) => {
          const parentName = ch.parent_id
            ? channelById.get(ch.parent_id)?.name ?? null
            : null;
          return {
            id: ch.id,
            label: ch.name ?? "Voice Channel",
            subtitle: parentName
              ? `${parentName} · ${ch.type === 13 ? "Stage" : "Voice"}`
              : ch.type === 13
                ? "Stage Channel"
                : "Voice Channel",
            avatar_url: null,
            kind: ch.type === 13 ? "stage" : "voice",
          };
        });

      return {
        expiresAt: Date.now() + CACHE_TTL_MS,
        options: vcOptions,
        source: "discord",
      };
    }

    // category === "haus": public text/announcement/forum/media channels + active public threads
    const publicHausChannels = channels.filter(
      (ch) =>
        (ch.type === 0 || ch.type === 5 || ch.type === 15 || ch.type === 16) &&
        Boolean(ch.name) &&
        isChannelPublic(ch, channelById, guildId)
    );

    const publicChannelIds = new Set(publicHausChannels.map((ch) => ch.id));

    const channelItems: DiscordOptionItem[] = publicHausChannels
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((ch) => {
        const parentName = ch.parent_id
          ? channelById.get(ch.parent_id)?.name ?? null
          : null;
        return {
          id: ch.id,
          label: `#${ch.name}`,
          subtitle: parentName ?? (ch.type === 15 ? "Forum" : "Channel"),
          avatar_url: null,
          kind: ch.type === 15 ? "forum" : "channel",
        };
      });

    const threadItems: DiscordOptionItem[] = [];
    try {
      const threadsRes = await fetch(
        `https://discord.com/api/v10/guilds/${guildId}/threads/active`,
        {
          headers,
          cache: "no-store",
          signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
        }
      );
      if (threadsRes.ok) {
        const threadsPayload = (await threadsRes.json()) as {
          threads?: DiscordThread[];
        };
        const threads = Array.isArray(threadsPayload?.threads)
          ? threadsPayload.threads
          : [];
        for (const t of threads) {
          if (
            (t.type === 11 || t.type === 10) &&
            t.name &&
            t.parent_id &&
            publicChannelIds.has(t.parent_id)
          ) {
            const parentCh = channelById.get(t.parent_id);
            threadItems.push({
              id: t.id,
              label: t.name,
              subtitle: parentCh?.name
                ? `#${parentCh.name} · Thread`
                : "Public Thread",
              avatar_url: null,
              kind: "thread",
            });
          }
        }
      }
    } catch {
      // Non-fatal: still return public guild channels if thread fetch fails
    }

    threadItems.sort((a, b) => a.label.localeCompare(b.label));

    return {
      expiresAt: Date.now() + CACHE_TTL_MS,
      options: [...channelItems, ...threadItems],
      source: "discord",
    };
  } catch {
    const stale = getStaleCategoryOptions(category);
    if (stale) return stale;
    if (category === "bot") {
      const fallbackBots = await fetchCachedBotsFromDb();
      return {
        expiresAt: Date.now() + 60_000,
        options: fallbackBots,
        source: "fallback",
        warning: "Failed to reach Discord API; using cached DB bots.",
      };
    }
    return {
      expiresAt: Date.now() + 60_000,
      options: [],
      source: "fallback",
      warning: "Failed to reach Discord API.",
    };
  }
}

export async function GET(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAuthenticated) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  const rl = checkRateLimit(
    `discord-opts:${session.discordId ?? "anon"}`,
    60,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const { searchParams } = new URL(request.url);
  const category = normalizeCategoryParam(searchParams.get("category"));
  if (!category) {
    return NextResponse.json(
      { error: "Invalid category. Expected bot, vc, or haus." },
      { status: 400 }
    );
  }

  const cached = cacheMap.get(category);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(
      {
        category,
        source: cached.source,
        options: cached.options,
        warning: cached.warning ?? null,
      },
      {
        headers: {
          "Cache-Control": "private, max-age=120, stale-while-revalidate=300",
        },
      }
    );
  }

  let pending = inFlightMap.get(category);
  if (!pending) {
    pending = fetchDiscordOptionsUncached(category).finally(() => {
      inFlightMap.delete(category);
    });
    inFlightMap.set(category, pending);
  }

  const result = await pending;
  cacheMap.set(category, result);

  return NextResponse.json(
    {
      category,
      source: result.source,
      options: result.options,
      warning: result.warning ?? null,
    },
    {
      headers: {
        "Cache-Control": "private, max-age=120, stale-while-revalidate=300",
      },
    }
  );
}
