import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { CACHE_KEYS, invalidateCacheKey } from "@/lib/server-cache";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getMytYear } from "@/lib/time";
import { getDiscordDefaultAvatar } from "@/lib/utils";

export const dynamic = "force-dynamic";

interface DiscordGuildMember {
  nick?: string | null;
  joined_at?: string;
  user?: {
    id: string;
    username: string;
    global_name?: string | null;
    avatar?: string | null;
    bot?: boolean;
  };
}

interface MemberUpsertRow {
  discord_id: string;
  username: string;
  display_name: string;
  avatar_url: string;
  joined_year: number | null;
  is_bot: boolean;
  synced_at: string;
}

function buildDiscordAvatarUrl(
  userId: string,
  avatarHash?: string | null
): string {
  if (avatarHash) {
    const ext = avatarHash.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/avatars/${userId}/${avatarHash}.${ext}?size=512`;
  }
  return getDiscordDefaultAvatar(userId);
}

export async function POST(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const mode = body?.mode === "json" ? "json" : "discord";
  const nowIso = new Date().toISOString();
  const rowsToUpsert: MemberUpsertRow[] = [];

  if (mode === "json") {
    const rawMembers = body?.members;
    if (!Array.isArray(rawMembers) || rawMembers.length === 0) {
      return NextResponse.json(
        { error: "Provide a non-empty `members` JSON array." },
        { status: 400 }
      );
    }

    for (const item of rawMembers) {
      if (!item || typeof item !== "object") continue;
      const discordId = String(
        item.discord_id ?? item.id ?? item.user?.id ?? ""
      ).trim();
      const username = String(
        item.username ?? item.user?.username ?? ""
      ).trim();
      if (!discordId || !username) continue;

      const isBot = Boolean(item.is_bot ?? item.user?.bot ?? false);
      if (isBot) continue;

      const displayName = String(
        item.display_name ??
          item.nick ??
          item.global_name ??
          item.user?.global_name ??
          username
      ).trim();

      let avatarUrl = typeof item.avatar_url === "string" ? item.avatar_url.trim() : "";
      if (!avatarUrl) {
        avatarUrl = buildDiscordAvatarUrl(
          discordId,
          item.avatar ?? item.user?.avatar ?? null
        );
      }

      let joinedYear: number | null = null;
      if (typeof item.joined_year === "number") {
        joinedYear = item.joined_year;
      } else if (typeof item.joined_at === "string") {
        joinedYear = getMytYear(item.joined_at);
      }

      rowsToUpsert.push({
        discord_id: discordId,
        username,
        display_name: displayName || username,
        avatar_url: avatarUrl,
        joined_year: joinedYear,
        is_bot: false,
        synced_at: nowIso,
      });
    }
  } else {
    const botToken = process.env.DISCORD_BOT_TOKEN;
    const guildId = process.env.DISCORD_GUILD_ID;

    if (!botToken || !guildId) {
      return NextResponse.json(
        {
          error:
            "DISCORD_BOT_TOKEN or DISCORD_GUILD_ID is not configured. Use the JSON Fallback Uploader below instead.",
        },
        { status: 400 }
      );
    }

    let after = "0";
    let keepFetching = true;
    let safetyPages = 0;

    while (keepFetching && safetyPages < 25) {
      safetyPages++;
      const res = await fetch(
        `https://discord.com/api/v10/guilds/${guildId}/members?limit=1000&after=${after}`,
        {
          headers: {
            Authorization: `Bot ${botToken}`,
          },
          cache: "no-store",
        }
      );

      if (!res.ok) {
        const text = await res.text();
        return NextResponse.json(
          {
            error: `Discord API error (${res.status}): ${text.slice(0, 200)}`,
          },
          { status: 502 }
        );
      }

      const batch = (await res.json()) as DiscordGuildMember[];
      if (!Array.isArray(batch) || batch.length === 0) {
        keepFetching = false;
        break;
      }

      for (const gm of batch) {
        if (!gm.user || gm.user.bot) continue;
        const discordId = gm.user.id;
        const username = gm.user.username;
        const displayName = gm.nick || gm.user.global_name || username;
        const avatarUrl = buildDiscordAvatarUrl(discordId, gm.user.avatar);
        const joinedYear = gm.joined_at ? getMytYear(gm.joined_at) : null;

        rowsToUpsert.push({
          discord_id: discordId,
          username,
          display_name: displayName,
          avatar_url: avatarUrl,
          joined_year: joinedYear,
          is_bot: false,
          synced_at: nowIso,
        });
      }

      const lastId = batch[batch.length - 1]?.user?.id;
      if (batch.length < 1000 || !lastId) {
        keepFetching = false;
      } else {
        after = lastId;
      }
    }
  }

  if (rowsToUpsert.length === 0) {
    return NextResponse.json(
      { error: "No valid non-bot members found to sync." },
      { status: 400 }
    );
  }

  const admin = createAdminSupabaseClient();
  const chunkSize = 500;
  for (let i = 0; i < rowsToUpsert.length; i += chunkSize) {
    const chunk = rowsToUpsert.slice(i, i + chunkSize);
    const { error } = await admin
      .from("server_members")
      .upsert(chunk, { onConflict: "discord_id" });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }

  invalidateCacheKey(CACHE_KEYS.MEMBERS_DIRECTORY);

  return NextResponse.json({
    synced_count: rowsToUpsert.length,
    mode,
    synced_at: nowIso,
  });
}
