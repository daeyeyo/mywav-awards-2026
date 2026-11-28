import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NominationAuditClient } from "@/components/admin/NominationAuditClient";
import { getSessionContext, isAuditOwnerDiscordId } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Private Nomination Audit | MYWAV Awards 2026",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminNominationAuditPage() {
  const session = await getSessionContext();

  if (
    !session.isAuthenticated ||
    !session.discordId ||
    !isAuditOwnerDiscordId(session.discordId)
  ) {
    notFound();
  }

  const viewerDisplayName =
    session.member?.display_name ??
    session.authProfile?.display_name ??
    session.discordId;

  return (
    <NominationAuditClient
      viewerDiscordId={session.discordId}
      viewerDisplayName={viewerDisplayName}
    />
  );
}
