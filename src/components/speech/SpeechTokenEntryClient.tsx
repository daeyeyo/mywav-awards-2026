"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, KeyRound } from "lucide-react";
import { extractRoomTokenFromInput } from "@/lib/speech-protocol";

interface SpeechTokenEntryClientProps {
  hasRealtimeEnv: boolean;
}

export function SpeechTokenEntryClient({
  hasRealtimeEnv,
}: SpeechTokenEntryClientProps) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = extractRoomTokenFromInput(value);
    if (!token) {
      setError("Paste the winner speech link or room code from your host.");
      return;
    }
    setError(null);
    router.push(`/speech/${encodeURIComponent(token)}`);
  };

  return (
    <div className="min-h-[100dvh] bg-[#060609] text-zinc-100 flex flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.12] bg-white/[0.04]">
            <img
              src="/logos/mywav-icon.png"
              alt="MYWAV Awards 2026"
              className="h-7 w-7 object-contain"
            />
          </div>
          <div className="space-y-1">
            <p className="font-mono text-[11px] uppercase tracking-[0.26em] text-zinc-500">
              MYWAV Awards 2026
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Live Winner Speech
            </h1>
            <p className="text-sm text-zinc-400">
              No login required. Open the link DM&apos;d by the host or enter your
              room code below.
            </p>
          </div>
        </div>

        {!hasRealtimeEnv && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <span>
              Realtime streaming is unavailable because{" "}
              <code className="font-mono text-amber-200">
                NEXT_PUBLIC_SUPABASE_URL
              </code>{" "}
              or{" "}
              <code className="font-mono text-amber-200">
                NEXT_PUBLIC_SUPABASE_ANON_KEY
              </code>{" "}
              is not configured.
            </span>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="rounded-3xl border border-white/[0.1] bg-[#0E0E13] p-5 sm:p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
        >
          <label className="block space-y-2">
            <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
              <KeyRound className="h-3.5 w-3.5 text-zinc-400" />
              Room Code or Winner Link
            </span>
            <input
              type="text"
              autoFocus
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Paste link or room code..."
              className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-4 py-3 font-mono text-sm text-white placeholder:text-zinc-500 focus:border-white/40 focus:outline-none focus:ring-2 focus:ring-white/15"
            />
          </label>

          {error && <p className="text-xs text-rose-300">{error}</p>}

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-black transition hover:bg-zinc-200 active:scale-[0.985]"
          >
            <span>Open Speech Editor</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="text-center text-xs text-zinc-500">
          Every word you type streams live to the ceremony stage. No send button
          needed.
        </p>
      </div>
    </div>
  );
}
