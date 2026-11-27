"use client";

import type { ReactNode } from "react";
import { MotionConfig } from "framer-motion";
import { DURATIONS, MAC_EASE } from "@/lib/motion";

export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: DURATIONS.fast, ease: MAC_EASE }}
    >
      {children}
    </MotionConfig>
  );
}
