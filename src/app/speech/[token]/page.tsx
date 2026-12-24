import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

interface SpeechTokenRedirectPageProps {
  params: Promise<{ token: string }>;
}

export default async function SpeechTokenRedirectPage({
  params,
}: SpeechTokenRedirectPageProps) {
  const { token } = await params;
  const decoded = decodeURIComponent(token || "").trim();
  if (!decoded) {
    redirect("/speech");
  }
  redirect(`/speech/invite/${encodeURIComponent(decoded)}`);
}
