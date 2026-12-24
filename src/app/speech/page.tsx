import { SpeechEditorClient } from "@/components/speech/SpeechEditorClient";
import { SpeechTokenEntryClient } from "@/components/speech/SpeechTokenEntryClient";
import { validateSpeechToken } from "@/lib/speech-store";
import { hasPublicSupabaseEnv } from "@/lib/supabase/client";

export const dynamic = "force-dynamic";

interface SpeechPageProps {
  searchParams: Promise<{ token?: string }>;
}

export default async function SpeechPage({ searchParams }: SpeechPageProps) {
  const params = await searchParams;
  const rawToken = typeof params?.token === "string" ? params.token.trim() : "";
  const hasRealtimeEnv = hasPublicSupabaseEnv();

  if (!rawToken) {
    return <SpeechTokenEntryClient hasRealtimeEnv={hasRealtimeEnv} />;
  }

  const validation = await validateSpeechToken(rawToken);
  return (
    <SpeechEditorClient
      roomToken={rawToken}
      initialValid={validation.valid}
      initialSession={validation.session}
      hasRealtimeEnv={hasRealtimeEnv}
    />
  );
}
