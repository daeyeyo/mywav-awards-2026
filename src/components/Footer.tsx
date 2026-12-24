"use client";

import { usePathname } from "next/navigation";

export function Footer() {
  const pathname = usePathname();

  if (
    pathname?.startsWith("/live") ||
    pathname?.startsWith("/stage") ||
    pathname?.startsWith("/speech")
  ) {
    return null;
  }

  return (
    <footer className="relative z-10 mt-16 border-t border-white/[0.08] bg-[#09090D]/80 backdrop-blur-xl">
      <div className="mx-auto max-w-[1380px] px-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-7 pb-5 text-xs text-zinc-400">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <img
              src="/logos/mywav-horizontal-alt.png"
              alt="MYWAV Brand Lockup"
              className="h-5 w-auto object-contain opacity-90"
            />
            <span className="text-zinc-600">·</span>
            <span className="font-semibold text-zinc-200">
              MYWAV Awards 2026
            </span>
            <span className="text-zinc-600">·</span>
            <span>Malaysian WAV Community</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 text-[11px]">
            <span className="font-mono tabular-nums text-zinc-400">
              Schedules &amp; 00:00 resets in MYT (UTC+8)
            </span>
            <span className="text-zinc-700">·</span>
            <span className="text-gold-300/90 font-medium">
              Official Awards Portal
            </span>
          </div>
        </div>

        <div className="flex items-center justify-center sm:justify-end border-t border-white/[0.06] pt-4 pb-24 lg:pb-6">
          <p className="whitespace-nowrap text-[11px] tracking-[-0.01em] text-zinc-500/90">
            Developed by{" "}
            <span className="font-medium text-zinc-400">daeyeyo</span>{" "}
            <span className="text-zinc-500">(@tonebit)</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
