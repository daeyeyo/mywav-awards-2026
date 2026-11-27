/**
 * Lightweight macOS / iPadOS-inspired GPU motion constants.
 * Only transform and opacity properties should be animated.
 */
export const MAC_EASE = [0.22, 1, 0.36, 1] as const;

export const MAC_SPRING = {
  type: "spring" as const,
  stiffness: 520,
  damping: 38,
  mass: 0.8,
};

export const DURATIONS = {
  micro: 0.14,
  fast: 0.18,
  sheet: 0.22,
  view: 0.2,
} as const;

export const POPOVER_MOTION = {
  initial: { opacity: 0, y: -4, scale: 0.985 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.16, ease: MAC_EASE },
  },
  exit: {
    opacity: 0,
    y: -3,
    scale: 0.985,
    transition: { duration: 0.12, ease: MAC_EASE },
  },
} as const;

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
