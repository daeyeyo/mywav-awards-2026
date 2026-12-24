"use client";

import type { SpeechSessionHostState } from "@/lib/speech-protocol";
import { useHostSpeechRoom } from "@/components/speech/useHostSpeechRoom";
import { SpeechLiveView } from "@/components/speech/SpeechLiveView";

interface SpeechLivePageClientProps {
  initialSession: SpeechSessionHostState;
  hasRealtimeEnv: boolean;
}

export function SpeechLivePageClient({
  initialSession,
  hasRealtimeEnv,
}: SpeechLivePageClientProps) {
  const controller = useHostSpeechRoom({
    initialSession,
    hasRealtimeEnv,
  });

  return <SpeechLiveView controller={controller} mode="standalone" />;
}
