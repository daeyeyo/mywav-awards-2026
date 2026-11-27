"use client";

import type { ComponentType } from "react";
import { LayoutGroup, motion } from "framer-motion";
import { MAC_SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: string;
  icon?: ComponentType<{ className?: string }>;
}

interface SegmentedControlProps<T extends string | number> {
  layoutId: string;
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  variant?: "gold" | "neutral";
  size?: "sm" | "md";
  className?: string;
}

/**
 * macOS / iPadOS segmented pill control with GPU-composited sliding indicator.
 * Fires onChange immediately on click with zero blocking delay.
 */
export function SegmentedControl<T extends string | number>({
  layoutId,
  options,
  value,
  onChange,
  variant = "gold",
  size = "md",
  className,
}: SegmentedControlProps<T>) {
  return (
    <LayoutGroup id={layoutId}>
      <div className={cn("inline-flex flex-wrap items-center gap-1", className)}>
        {options.map((opt) => {
          const active = opt.value === value;
          const Icon = opt.icon;

          return (
            <button
              key={String(opt.value)}
              type="button"
              onClick={() => onChange(opt.value)}
              aria-pressed={active}
              className={cn(
                "relative inline-flex items-center gap-1.5 rounded-full font-medium whitespace-nowrap pressable focus-ring",
                size === "sm"
                  ? "h-7 px-3 text-[11px] font-semibold"
                  : "h-8 px-3.5 text-xs",
                active
                  ? variant === "gold"
                    ? "text-gold-200"
                    : "text-white"
                  : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
              )}
            >
              {active && (
                <motion.span
                  layoutId={layoutId}
                  transition={MAC_SPRING}
                  style={{ borderRadius: 9999 }}
                  className={cn(
                    "pointer-events-none absolute inset-0",
                    variant === "gold"
                      ? "border border-gold-400/45 bg-gold-500/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
                      : "border border-white/[0.14] bg-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
                  )}
                />
              )}
              {Icon && (
                <Icon
                  className={cn(
                    "relative z-10 h-3.5 w-3.5 shrink-0",
                    active && variant === "gold" ? "text-gold-300" : ""
                  )}
                />
              )}
              <span className="relative z-10">{opt.label}</span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
