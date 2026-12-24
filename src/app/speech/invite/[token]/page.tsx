import { SpeechEditorClient } from "@/components/speech/SpeechEditorClient";
import { validateSpeechToken } from "@/lib/speech-store";
import { hasPublicSupabaseEnv } from "@/lib/supabase/client";

export const dynamic = "force-dynamic";

interface SpeechInviteTokenPageProps {
  params: Promise<{ token: string }>;
}

export default async function SpeechInviteTokenPage({
  params,
}: SpeechInviteTokenPageProps) {
  const { token } = await params;
  const decodedToken = decodeURIComponent(token || "").trim();
  const hasRealtimeEnv = hasPublicSupabaseEnv();
  const validation = await validateSpeechToken(decodedToken);

  return (
    <SpeechEditorClient
      roomToken={decodedToken}
      initialValid={validation.valid}
      initialSession={validation.session}
      hasRealtimeEnv={hasRealtimeEnv}
    />
  );
}
