"use client";

import { useState } from "react";
import { Lock, LogIn, ShieldAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { SessionContextData } from "@/types/database";

interface AuthGateCardProps {
  session: SessionContextData;
  title?: string;
  redirectPath?: string;
}

export function AuthGateCard({
  session,
  title = "MYWAV Member Verification Required",
  redirectPath = "/",
}: AuthGateCardProps) {
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      await supabase.auth.signInWithOAuth({
        provider: "discord",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
            redirectPath
          )}`,
        },
      });
    } finally {
      setLoading(false);
    }
  };

  if (!session.isAuthenticated) {
    return (
      <div className="mx-auto max-w-xl glass-card-gold rounded-2xl p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-gold-400/40 bg-gold-500/15">
          <Lock className="h-7 w-7 text-gold-300" />
        </div>
        <h2 className="font-display text-2xl font-bold text-white">{title}</h2>
        <p className="mt-2 text-sm text-slate-300 leading-relaxed">
          Sign in with your Discord account so we can verify your membership in
          the Malaysian tripleS (MYWAV) Discord server and prevent outsider or alt
          ballots.
        </p>
        <button
          type="button"
          onClick={handleLogin}
          disabled={loading}
          className="btn-gold mt-6 inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm"
        >
          <LogIn className="h-4 w-4" />
          {loading ? "Connecting to Discord..." : "Sign in with Discord"}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl glass-card rounded-2xl border-amber-400/30 p-8 text-center">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15">
        <ShieldAlert className="h-7 w-7 text-amber-300" />
      </div>
      <h2 className="font-display text-2xl font-bold text-white">
        Unable to Complete Member Registration
      </h2>
      <p className="mt-2 text-sm text-slate-300 leading-relaxed">
        You are signed in as{" "}
        <span className="font-semibold text-white">
          {session.authProfile?.display_name}
        </span>
        , but automatic registration into{" "}
        <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-gold-300">
          server_members
        </code>{" "}
        could not be completed yet.
      </p>
      {session.discordId && (
        <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 font-mono text-xs text-slate-300">
          <span>Your Discord ID:</span>
          <span className="font-bold text-gold-300">{session.discordId}</span>
        </div>
      )}
      <p className="mt-4 text-xs text-slate-400">
        Ensure <code className="text-slate-300">SUPABASE_SERVICE_ROLE_KEY</code>{" "}
        is configured in <code className="text-slate-300">.env.local</code> or
        the <code className="text-slate-300">server_members_self_insert</code>{" "}
        RLS policy from <code className="text-slate-300">supabase/schema.sql</code>{" "}
        has been applied, then refresh.
      </p>
    </div>
  );
}
