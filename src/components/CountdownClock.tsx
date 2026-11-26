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
      <span className="font-mono text-xs text-slate-400">
        {label ? `${label}: ` : ""}TBD (MYT)
      </span>
    );
  }

  if (nowMs === null) {
    return (
      <span className="font-mono text-xs text-gold-300/80">
        {label ? `${label}: ` : ""}--:--:--
      </span>
    );
  }

  const parts = getCountdownParts(targetIso, nowMs);

  if (parts.expired) {
    return (
      <span className="font-mono text-xs text-amber-300">
        {label ? `${label}: ` : ""}
        {expiredLabel}
      </span>
    );
  }

  const pad = (n: number) => String(n).padStart(2, "0");

  if (compact) {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold tracking-wider text-gold-300">
        {label && <span className="text-slate-400 font-sans font-medium">{label}</span>}
        <span>
          {parts.days > 0 ? `${parts.days}d ` : ""}
          {pad(parts.hours)}h {pad(parts.minutes)}m {pad(parts.seconds)}s
        </span>
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
          {label}
        </span>
      )}
      <div className="flex items-center gap-2 font-mono">
        {[
          { val: pad(parts.days), unit: "D" },
          { val: pad(parts.hours), unit: "H" },
          { val: pad(parts.minutes), unit: "M" },
          { val: pad(parts.seconds), unit: "S" },
        ].map((item) => (
          <div
            key={item.unit}
            className="flex flex-col items-center rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 min-w-[46px]"
          >
            <span className="text-base font-bold text-gold-300 leading-none">
              {item.val}
            </span>
            <span className="mt-1 text-[9px] text-slate-400">{item.unit}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
