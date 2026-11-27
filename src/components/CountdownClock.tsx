"use client";

import { useEffect, useState } from "react";
import { getCountdownParts } from "@/lib/time";

interface CountdownClockProps {
  targetIso: string | null;
  label?: string;
  compact?: boolean;
  expiredLabel?: string;
}

export function CountdownClock({
  targetIso,
  label,
  compact = false,
  expiredLabel = "00d 00h 00m 00s",
}: CountdownClockProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!targetIso) {
    return (
      <span className="inline-flex items-center whitespace-nowrap shrink-0 font-mono text-[11px] font-medium tabular-nums tracking-[-0.01em] text-zinc-400">
        {label ? `${label}: ` : ""}TBD (MYT)
      </span>
    );
  }

  if (nowMs === null) {
    return (
      <span className="inline-flex items-center whitespace-nowrap shrink-0 font-mono text-[11px] font-semibold tabular-nums tracking-[-0.01em] text-gold-300/80">
        {label ? `${label}: ` : ""}--d --h --m --s
      </span>
    );
  }

  const parts = getCountdownParts(targetIso, nowMs);

  if (parts.expired) {
    return (
      <span className="inline-flex items-center whitespace-nowrap shrink-0 font-mono text-[11px] font-semibold tabular-nums tracking-[-0.01em] text-amber-300">
        {label ? `${label}: ` : ""}
        {expiredLabel}
      </span>
    );
  }

  const pad = (n: number) => String(n).padStart(2, "0");

  if (compact) {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 font-mono text-[11px] font-semibold tabular-nums tracking-[-0.01em] text-gold-300">
        {label && (
          <span className="text-zinc-400 font-sans font-medium whitespace-nowrap">
            {label}
          </span>
        )}
        <span className="whitespace-nowrap">
          {parts.days > 0 ? `${parts.days}d ` : ""}
          {pad(parts.hours)}h {pad(parts.minutes)}m {pad(parts.seconds)}s
        </span>
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {label && (
        <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
          {label}
        </span>
      )}
      <div className="grid grid-cols-4 gap-2 font-mono tabular-nums">
        {[
          { val: pad(parts.days), unit: "DAYS" },
          { val: pad(parts.hours), unit: "HRS" },
          { val: pad(parts.minutes), unit: "MIN" },
          { val: pad(parts.seconds), unit: "SEC" },
        ].map((item) => (
          <div
            key={item.unit}
            className="flex flex-col items-center rounded-2xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-2.5 min-w-[52px] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
          >
            <span className="text-base sm:text-lg font-bold text-gold-300 leading-none tabular-nums">
              {item.val}
            </span>
            <span className="mt-1.5 text-[9px] font-medium tracking-widest text-zinc-500">
              {item.unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
