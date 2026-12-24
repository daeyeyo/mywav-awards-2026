import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { AuthGateCard } from "@/components/AuthGateCard";
import {
  SpeechStageClient,
  type StageCategoryOption,
} from "@/components/stage/SpeechStageClient";
import { getSessionContext } from "@/lib/auth";
import { CATEGORIES_SEED } from "@/lib/categories-seed";
import { getCachedCategories } from "@/lib/server-cache";
import {
  getSpeechSession,
  isSpeechHost,
  validateSpeechToken,
} from "@/lib/speech-store";
import { hasPublicSupabaseEnv } from "@/lib/supabase/client";
import {
  createServerSupabaseClient,
  hasSupabaseEnv,
} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface StagePageProps {
  searchParams: Promise<{ token?: string }>;
}

async function loadStageCategories(): Promise<StageCategoryOption[]> {
  if (hasSupabaseEnv()) {
    try {
      const supabase = await createServerSupabaseClient();
      const rows = await getCachedCategories(supabase);
      if (rows.length > 0) {
        return rows.map((c) => ({ id: c.id, name: c.name, tier: c.tier }));
      }
    } catch {
      // Fall back to static category seed
    }
  }
  return CATEGORIES_SEED.map((c, idx) => ({
    id: idx + 1,
    name: c.name,
    tier: c.tier,
  }));
}

export default async function StagePage({ searchParams }: StagePageProps) {
  const params = await searchParams;
  const queryToken = typeof params?.token === "string" ? params.token.trim() : "";
  const hasRealtimeEnv = hasPublicSupabaseEnv();
  const session = await getSessionContext();
  const isHost = isSpeechHost(session);

  if (isHost) {
    const [speechSession, categories] = await Promise.all([
      getSpeechSession(),
      loadStageCategories(),
    ]);

    return (
      <SpeechStageClient
        initialSession={speechSession}
        roomToken={speechSession.roomToken}
        isHost
        categories={categories}
        hasRealtimeEnv={hasRealtimeEnv}
      />
    );
  }

  if (queryToken) {
    const validation = await validateSpeechToken(queryToken);
    if (validation.valid && validation.session) {
      return (
        <SpeechStageClient
          initialSession={validation.session}
          roomToken={queryToken}
          isHost={false}
          categories={[]}
          hasRealtimeEnv={hasRealtimeEnv}
          readOnlyTokenMode
        />
      );
    }
  }

  if (!session.isAuthenticated) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-14">
        <AuthGateCard
          session={session}
          title="Stage Host Sign-In Required"
          redirectPath="/stage"
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-20">
      <div className="panel-card rounded-2xl border-rose-400/30 p-8 text-center space-y-3">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-300" />
        <h1 className="font-display text-2xl font-bold text-white">
          Speech Stage Locked
        </h1>
        <p className="text-sm text-zinc-300">
          Only MYWAV Awards hosts listed in{" "}
          <code className="text-gold-300">ADMIN_DISCORD_IDS</code> or{" "}
          <code className="text-gold-300">AUDIT_OWNER_DISCORD_IDS</code> can
          control the <code className="text-zinc-200">/stage</code> display.
        </p>
        <Link
          href="/"
          className="inline-block rounded-lg border border-white/[0.12] bg-[#171720] px-4 py-2 text-xs text-zinc-200 hover:bg-[#1E1E2A] transition"
        >
          Return Home
        </Link>
      </div>
    </div>
  );
}
