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

export function resolveAvatarUrl(
  url?: string | null,
  discordId?: string | null
): string {
  if (url && url.trim().length > 0) return url;
  return getDiscordDefaultAvatar(discordId);
}

/**
 * Generates a COSMO-style Objekt receipt serial code, e.g. MYWAV-26-A8K9Z
 */
export function generateReceiptCode(discordId: string, voteDate: string): string {
  const cleanDate = voteDate.replace(/-/g, "").slice(2); // YYMMDD
  const suffix = discordId.slice(-4).padStart(4, "0");
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `MW26-${cleanDate}-${suffix}-${rand}`;
}

/**
 * Wraps external avatar URLs through our same-origin proxy for CORS-safe html-to-image PNG export.
 */
export function toCorsSafeImageUrl(url?: string | null): string {
  if (!url) return "/api/image-proxy?url=" + encodeURIComponent("https://cdn.discordapp.com/embed/avatars/0.png");
  if (url.startsWith("/")) return url;
  return `/api/image-proxy?url=${encodeURIComponent(url)}`;
}
