"use client";

import { memo, useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { normalizeCustomValue } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface PredefinedOptionSelectProps {
  options: readonly string[];
  value: string;
  onChange: (val: string) => void;
  existingNormalizedValues?: string[];
  disabled?: boolean;
  label?: string;
  filterPlaceholder?: string;
}

export const PredefinedOptionSelect = memo(function PredefinedOptionSelect({
  options,
  value,
  onChange,
  existingNormalizedValues,
  disabled = false,
  label = "Select from predefined options",
  filterPlaceholder = "Filter options...",
}: PredefinedOptionSelectProps) {
  const [filterQuery, setFilterQuery] = useState("");

  const existingSet = useMemo(
    () => new Set(existingNormalizedValues ?? []),
    [existingNormalizedValues]
  );

  const selectedNorm = normalizeCustomValue(value);

  const filteredOptions = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, filterQuery]);

  const availableCount = useMemo(
    () =>
      options.filter((opt) => !existingSet.has(normalizeCustomValue(opt)))
        .length,
    [options, existingSet]
  );

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
        <input
          type="text"
          disabled={disabled}
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          placeholder={filterPlaceholder}
          className="input-apple h-9 w-full pl-8 pr-8 text-xs"
        />
        {filterQuery && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setFilterQuery("")}
            aria-label="Clear filter"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white pressable"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span>{label}</span>
        <span className="font-mono tabular-nums text-zinc-300">
          {availableCount} available · {filteredOptions.length}/{options.length}
        </span>
      </div>

      {filteredOptions.length === 0 ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#14141C] px-3.5 py-3 text-xs text-zinc-400">
          <span>No matching options found.</span>
          <button
            type="button"
            onClick={() => setFilterQuery("")}
            className="rounded-full border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:text-white pressable"
          >
            Clear filter
          </button>
        </div>
      ) : (
        <div
          className={cn(
            "grid grid-cols-1 xl:grid-cols-2 gap-2",
            options.length > 10 && "max-h-[360px] overflow-y-auto pr-1"
          )}
        >
          {filteredOptions.map((option) => {
            const norm = normalizeCustomValue(option);
            const alreadyAdded = existingSet.has(norm);
            const selected = !alreadyAdded && selectedNorm === norm;

            return (
              <button
                key={option}
                type="button"
                disabled={disabled || alreadyAdded}
                aria-pressed={selected}
                onClick={() => onChange(selected ? "" : option)}
                className={cn(
                  "flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors duration-150 focus-ring",
                  alreadyAdded
                    ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-200/80 cursor-not-allowed"
                    : selected
                      ? "border-gold-400 bg-gold-500/20 text-gold-100 ring-1 ring-gold-400/35"
                      : "border-white/[0.1] bg-[#14141C] text-zinc-200 hover:border-gold-400/45 hover:bg-white/[0.06] hover:text-white pressable"
                )}
              >
                <span className="text-xs sm:text-sm font-semibold whitespace-normal break-words leading-snug">
                  {option}
                </span>

                {alreadyAdded ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 shrink-0">
                    <Check className="h-3 w-3" />
                    Picked
                  </span>
                ) : selected ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-gold-400/50 bg-gold-500/20 px-2 py-0.5 text-[10px] font-semibold text-gold-200 shrink-0">
                    <Check className="h-3 w-3" />
                    Selected
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});
