"use client";

import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { DURATIONS, MAC_EASE } from "@/lib/motion";

interface PageRevealProps {
  children: ReactNode;
  className?: string;
}

/**
 * Crisp GPU-only view entrance (opacity + slight translateY) that never delays
 * pointer interactions or scrolling.
 */
export function PageReveal({ children, className }: PageRevealProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATIONS.view, ease: MAC_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
