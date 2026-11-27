"use client";

import Link from "next/link";
import { RefreshCw, ShieldAlert } from "lucide-react";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-lg px-4 py-20">
      <div className="glass-card-gold rounded-2xl p-8 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-gold-400/35 bg-gold-500/12">
          <ShieldAlert className="h-6 w-6 text-gold-300" />
        </div>
        <h2 className="font-display text-xl font-bold text-white">
          Something interrupted loading this page
        </h2>
        <p className="text-xs text-zinc-300 leading-relaxed">
          Your Discord session is safe. Tap retry below or return to the
          MYWAV Awards 2026 overview.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="btn-gold inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try Again
          </button>
          <Link
            href="/"
            className="rounded-xl border border-white/[0.12] bg-[#171720] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1E1E2A] transition focus-ring"
          >
            Back to Overview
          </Link>
        </div>
      </div>
    </div>
  );
}
