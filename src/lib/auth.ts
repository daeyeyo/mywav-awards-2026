import { cache } from "react";
import type { User } from "@supabase/supabase-js";
import {
  createServerSupabaseClient,
  hasSupabaseEnv,
} from "@/lib/supabase/server";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { CACHE_KEYS, invalidateCacheKey } from "@/lib/server-cache";
import { resolveAvatarUrl } from "@/lib/utils";
import type { ServerMember, SessionContextData } from "@/types/database";

const UNAUTHENTICATED_SESSION: SessionContextData = {
  isAuthenticated: false,
  discordId: null,
  isVerifiedMember: false,
  isAdmin: false,
  member: null,
  authProfile: null,
};

export function extractDiscordId(user: User | null | undefined): string | null {
  if (!user) return null;
  const meta =
    user.user_metadata && typeof user.user_metadata === "object"
      ? (user.user_metadata as Record<string, unknown>)
      : {};
  const identities = Array.isArray(user.identities) ? user.identities : [];
  const discordIdentity = identities.find((id) => id?.provider === "discord");

  const candidate =
    meta.provider_id ?? meta.sub ?? discordIdentity?.id ?? null;

  return typeof candidate === "string" && candidate.trim().length > 0
    ? candidate.trim()
    : null;
}

export function getAdminDiscordIds(): Set<string> {
  const raw = process.env.ADMIN_DISCORD_IDS ?? "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

export function isAdminDiscordId(discordId: string | null | undefined): boolean {
  if (!discordId) return false;
  return getAdminDiscordIds().has(discordId);
}

export function getAuditOwnerDiscordIds(): Set<string> {
  const raw = process.env.AUDIT_OWNER_DISCORD_IDS ?? "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

export function isAuditOwnerDiscordId(
  discordId: string | null | undefined
): boolean {
  if (!discordId) return false;
  const allowlist = getAuditOwnerDiscordIds();
  if (allowlist.size === 0) return false;
  return allowlist.has(discordId.trim());
}

function buildMemberProfileFromUser(
  user: User | null | undefined,
  discordId: string
) {
  const meta =
    user?.user_metadata && typeof user.user_metadata === "object"
      ? (user.user_metadata as Record<string, unknown>)
      : {};
  const claims =
    meta.custom_claims && typeof meta.custom_claims === "object"
      ? (meta.custom_claims as Record<string, unknown>)
      : {};

  const rawUsername =
    meta.name ||
    meta.preferred_username ||
    claims.username ||
    meta.full_name ||
    "wav";
  const username = String(rawUsername).trim() || "wav";

  const rawDisplayName =
    claims.global_name || meta.full_name || meta.name || username;
  const display_name = String(rawDisplayName).trim() || username;

  const rawAvatar =
    typeof meta.avatar_url === "string"
      ? meta.avatar_url
      : typeof meta.picture === "string"
        ? meta.picture
        : null;
  const avatar_url = resolveAvatarUrl(rawAvatar, discordId);

  return {
    username,
    display_name,
    avatar_url,
  };
}

/**
 * Ensures any user who signs in with Discord OAuth2 exists in `server_members`
 * so they can immediately use the site, while preserving existing Bot/JSON-synced
 * nicknames and joined_year values.
 */
export async function ensureServerMember(
  user: User | null | undefined
): Promise<ServerMember | null> {
  const discordId = extractDiscordId(user);
  if (!discordId || !user) return null;

  try {
    const dbClient = hasSupabaseAdminEnv()
      ? createAdminSupabaseClient()
      : await createServerSupabaseClient();

    const { data: existing } = await dbClient
      .from("server_members")
      .select("*")
      .eq("discord_id", discordId)
      .eq("is_bot", false)
      .maybeSingle();

    if (existing) {
      return existing as ServerMember;
    }

    const profile = buildMemberProfileFromUser(user, discordId);
    const { error: upsertErr } = await dbClient
      .from("server_members")
      .upsert(
        {
          discord_id: discordId,
          username: profile.username,
          display_name: profile.display_name,
          avatar_url: profile.avatar_url,
          joined_year: null,
          is_bot: false,
          synced_at: new Date().toISOString(),
        },
        { onConflict: "discord_id", ignoreDuplicates: true }
      );

    if (upsertErr) {
      return null;
    }

    invalidateCacheKey(CACHE_KEYS.MEMBERS_DIRECTORY);

    const { data: created } = await dbClient
      .from("server_members")
      .select("*")
      .eq("discord_id", discordId)
      .eq("is_bot", false)
      .maybeSingle();

    return (created as ServerMember | null) ?? null;
  } catch {
    return null;
  }
}

/**
 * Per-request memoized session lookup (deduplicates concurrent RootLayout + Page calls).
 */
export const getSessionContext = cache(
  async (): Promise<SessionContextData> => {
    if (!hasSupabaseEnv()) {
      return UNAUTHENTICATED_SESSION;
    }

    try {
      const supabase = await createServerSupabaseClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        return UNAUTHENTICATED_SESSION;
      }

      const discordId = extractDiscordId(user);
      const authProfile = discordId
        ? buildMemberProfileFromUser(user, discordId)
        : {
            username: "WAV",
            display_name: "WAV",
            avatar_url: null,
          };

      const member = await ensureServerMember(user);

      return {
        isAuthenticated: true,
        discordId,
        isVerifiedMember: Boolean(member),
        isAdmin: isAdminDiscordId(discordId),
        member,
        authProfile,
      };
    } catch {
      return UNAUTHENTICATED_SESSION;
    }
  }
);
