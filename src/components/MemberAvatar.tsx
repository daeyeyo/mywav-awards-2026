"use client";

import { useEffect, useState } from "react";
import { cn, getDiscordDefaultAvatar, resolveAvatarUrl } from "@/lib/utils";

interface MemberAvatarProps {
  src?: string | null;
  discordId?: string | null;
  alt: string;
  size?: number;
  className?: string;
  fallbackSrc?: string;
}

/**
 * High-resolution Discord avatar component with 2-stage fallback:
 * primary URL -> Discord default embed avatar -> pure CSS initials badge
 * (prevents infinite onError loops on mobile/restricted networks).
 */
export function MemberAvatar({
  src,
  discordId,
  alt,
  size = 512,
  className,
  fallbackSrc,
}: MemberAvatarProps) {
  const defaultFallback = fallbackSrc || getDiscordDefaultAvatar(discordId);
  const resolved = resolveAvatarUrl(src, discordId, size);
  const [failStep, setFailStep] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    setFailStep(0);
  }, [src, discordId, size]);

  if (failStep >= 2) {
    const initials = (alt || "W").trim().slice(0, 2).toUpperCase();
    return (
      <div
        aria-label={alt}
        className={cn(
          "flex items-center justify-center bg-[#181828] font-display text-xs font-bold text-gold-300 select-none",
          className
        )}
      >
        {initials}
      </div>
    );
  }

  const currentSrc = failStep === 0 ? resolved : defaultFallback;

  return (
    <img
      src={currentSrc}
      alt={alt || "Member avatar"}
      loading="lazy"
      decoding="async"
      onError={() => {
        setFailStep((prev) => {
          if (prev === 0 && resolved !== defaultFallback) return 1;
          return 2;
        });
      }}
      className={cn("object-cover bg-[#141422]", className)}
    />
  );
}
