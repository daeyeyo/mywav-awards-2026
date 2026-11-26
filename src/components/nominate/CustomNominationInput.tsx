"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CustomSuggestion } from "@/types/database";

interface CustomNominationInputProps {
  categoryId: number;
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
}

export function CustomNominationInput({
  categoryId,
  value,
  onChange,
  disabled = false,
}: CustomNominationInputProps) {
  const [suggestions, setSuggestions] = useState<CustomSuggestion[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/nominations/suggestions?category_id=${categoryId}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) {
          setSuggestions(data.suggestions ?? []);
        }
      } catch {
        // ignore network issues
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [categoryId]);

  const filtered = value.trim()
    ? suggestions.filter((s) =>
        s.label.toLowerCase().includes(value.trim().toLowerCase())
      )
    : suggestions;

  return (
    <div className="space-y-2.5">
      <input
        type="text"
        maxLength={100}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Type your nomination or click an existing chip below..."
        className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-gold-400/60 focus:outline-none focus:ring-1 focus:ring-gold-400/40 disabled:opacity-50"
      />

      {filtered.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Sparkles className="h-3 w-3 text-gold-300" />
            <span>Already suggested in MYWAV (click to match):</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {filtered.slice(0, 12).map((s) => {
              const selected =
                value.trim().toLowerCase() === s.custom_normalized;
              return (
                <button
                  key={s.custom_normalized}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange(s.label)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition",
                    selected
                      ? "border-gold-400 bg-gold-500/20 text-gold-200 font-semibold"
                      : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-gold-400/40 hover:text-white"
                  )}
                >
                  <span>{s.label}</span>
                  <span className="rounded-full bg-white/10 px-1.5 py-0.2 text-[10px] text-slate-400">
                    {s.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
