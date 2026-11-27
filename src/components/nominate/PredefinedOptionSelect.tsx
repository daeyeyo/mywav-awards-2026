"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Check, Pencil, Plus, Search, X } from "lucide-react";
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
  allowCustomOther?: boolean;
  otherOptionLabel?: string;
  otherInputPlaceholder?: string;
}

export const PredefinedOptionSelect = memo(function PredefinedOptionSelect({
  options,
  value,
  onChange,
  existingNormalizedValues,
  disabled = false,
  label = "Select from predefined options",
  filterPlaceholder = "Filter options...",
  allowCustomOther = false,
  otherOptionLabel = "Other (Type in Answer)",
  otherInputPlaceholder = "Type your custom answer...",
}: PredefinedOptionSelectProps) {
  const [filterQuery, setFilterQuery] = useState("");
  const [otherActive, setOtherActive] = useState(false);

  const existingSet = useMemo(
    () => new Set(existingNormalizedValues ?? []),
    [existingNormalizedValues]
  );

  const presetNormSet = useMemo(
    () => new Set(options.map((opt) => normalizeCustomValue(opt))),
    [options]
  );

  const existingCount = existingNormalizedValues?.length ?? 0;
  const prevExistingCountRef = useRef(existingCount);
  useEffect(() => {
    if (existingCount > prevExistingCountRef.current) {
      setOtherActive(false);
      setFilterQuery("");
    }
    prevExistingCountRef.current = existingCount;
  }, [existingCount]);

  const selectedNorm = normalizeCustomValue(value);
  const isOtherSelected = Boolean(
    allowCustomOther &&
      (otherActive || (Boolean(selectedNorm) && !presetNormSet.has(selectedNorm)))
  );
  const isDuplicateCustom = Boolean(
    isOtherSelected && selectedNorm && existingSet.has(selectedNorm)
  );

  const filteredOptions = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, filterQuery]);

  const showOtherCardInGrid = useMemo(() => {
    if (!allowCustomOther) return false;
    const q = filterQuery.trim().toLowerCase();
    if (!q) return true;
    return otherOptionLabel.toLowerCase().includes(q) || filteredOptions.length > 0;
  }, [allowCustomOther, filterQuery, otherOptionLabel, filteredOptions.length]);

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

      {filteredOptions.length === 0 && !showOtherCardInGrid ? (
        <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#14141C] px-3.5 py-3 text-xs text-zinc-400">
          <div className="flex items-center justify-between gap-3">
            <span>No matching options found.</span>
            <button
              type="button"
              onClick={() => setFilterQuery("")}
              className="rounded-full border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:text-white pressable"
            >
              Clear filter
            </button>
          </div>
          {allowCustomOther && filterQuery.trim().length > 0 && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                const typed = filterQuery.trim().slice(0, 100);
                setOtherActive(true);
                onChange(typed);
                setFilterQuery("");
              }}
              className="flex w-full items-center gap-2 rounded-lg border border-dashed border-gold-400/40 bg-gold-500/10 px-3 py-2 text-left text-xs text-gold-200 hover:bg-gold-500/20 pressable"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="break-words">
                Use &ldquo;<strong>{filterQuery.trim()}</strong>&rdquo; via{" "}
                {otherOptionLabel}
              </span>
            </button>
          )}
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
            const selected =
              !alreadyAdded && !isOtherSelected && selectedNorm === norm;

            return (
              <button
                key={option}
                type="button"
                disabled={disabled || alreadyAdded}
                aria-pressed={selected}
                onClick={() => {
                  setOtherActive(false);
                  onChange(selected ? "" : option);
                }}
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

          {showOtherCardInGrid && (
            <button
              type="button"
              disabled={disabled}
              aria-pressed={isOtherSelected}
              onClick={() => {
                if (isOtherSelected) {
                  setOtherActive(false);
                  onChange("");
                } else {
                  setOtherActive(true);
                  if (presetNormSet.has(selectedNorm)) {
                    onChange("");
                  }
                }
              }}
              className={cn(
                "flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors duration-150 focus-ring",
                isOtherSelected
                  ? "border-gold-400 bg-gold-500/20 text-gold-100 ring-1 ring-gold-400/35"
                  : "border-dashed border-white/[0.18] bg-[#14141C] text-zinc-200 hover:border-gold-400/50 hover:bg-white/[0.06] hover:text-white pressable"
              )}
            >
              <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold whitespace-normal break-words leading-snug">
                <Pencil className="h-3.5 w-3.5 text-gold-300 shrink-0" />
                {otherOptionLabel}
              </span>

              {isOtherSelected && (
                <span className="inline-flex items-center gap-1 rounded-full border border-gold-400/50 bg-gold-500/20 px-2 py-0.5 text-[10px] font-semibold text-gold-200 shrink-0">
                  <Check className="h-3 w-3" />
                  Selected
                </span>
              )}
            </button>
          )}
        </div>
      )}

      {isOtherSelected && (
        <div className="rounded-xl border border-gold-400/30 bg-gold-500/[0.06] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-gold-200">
              Custom Answer
            </span>
            <span className="font-mono tabular-nums text-zinc-400">
              {value.length}/100
            </span>
          </div>
          <input
            type="text"
            maxLength={100}
            disabled={disabled}
            value={value}
            onChange={(e) => {
              setOtherActive(true);
              onChange(e.target.value);
            }}
            placeholder={otherInputPlaceholder}
            className="input-apple h-10 w-full px-3.5 text-xs sm:text-sm"
          />
          {isDuplicateCustom && (
            <div className="inline-flex items-center gap-1.5 text-xs text-rose-300">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>Already in your nominations for this category.</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
