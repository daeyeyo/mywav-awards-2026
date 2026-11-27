import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getDiscordDefaultAvatar(discordId?: string | null): string {
  if (!discordId) {
    return "https://cdn.discordapp.com/embed/avatars/0.png";
  }
  try {
    const idx = Number((BigInt(discordId) >> BigInt(22)) % BigInt(6));
    return `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
  } catch {
    return "https://cdn.discordapp.com/embed/avatars/0.png";
  }
}

export function upgradeDiscordAvatarUrl(url: string, size = 512): string {
  try {
    const parsed = new URL(url);
    if (
      parsed.hostname === "cdn.discordapp.com" ||
      parsed.hostname === "media.discordapp.net"
    ) {
      parsed.searchParams.set("size", String(size));
      return parsed.toString();
    }
    return url;
  } catch {
    return url;
  }
}

export function resolveAvatarUrl(
  url?: string | null,
  discordId?: string | null,
  size = 512
): string {
  if (url && url.trim().length > 0) {
    return upgradeDiscordAvatarUrl(url.trim(), size);
  }
  return getDiscordDefaultAvatar(discordId);
}

/**
 * Generates an official VIP ballot receipt serial code, e.g. MW26-261126-1234-A8K9
 */
export function generateReceiptCode(discordId: string, voteDate: string): string {
  const cleanDate = voteDate.replace(/-/g, "").slice(2); // YYMMDD
  const suffix = discordId.slice(-4).padStart(4, "0");
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `MW26-${cleanDate}-${suffix}-${rand}`;
}

/**
 * Generates a daily vote ticket serial code, e.g. TKT-261126-1234-A8K9
 */
export function generateTicketCode(discordId: string, voteDate: string): string {
  const cleanDate = voteDate.replace(/-/g, "").slice(2); // YYMMDD
  const suffix = discordId.slice(-4).padStart(4, "0");
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `TKT-${cleanDate}-${suffix}-${rand}`;
}

/**
 * Wraps external avatar URLs through our same-origin proxy for CORS-safe html-to-image PNG export.
 */
export function toCorsSafeImageUrl(url?: string | null): string {
  if (!url) return "/api/image-proxy?url=" + encodeURIComponent("https://cdn.discordapp.com/embed/avatars/0.png");
  if (url.startsWith("/")) return url;
  return `/api/image-proxy?url=${encodeURIComponent(url)}`;
}
