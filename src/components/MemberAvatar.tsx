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
 * High-resolution Discord avatar component with automatic fallback to
 * Discord's default embed avatar if a custom/CDN URL expires or fails to load.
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
  const [imgSrc, setImgSrc] = useState(resolved);

  useEffect(() => {
    setImgSrc(resolveAvatarUrl(src, discordId, size));
  }, [src, discordId, size]);

  return (
    <img
      src={imgSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => {
        if (imgSrc !== defaultFallback) {
          setImgSrc(defaultFallback);
        }
      }}
      className={cn("object-cover bg-[#141422]", className)}
    />
  );
}
