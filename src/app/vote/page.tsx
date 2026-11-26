import { VotingPortalClient } from "@/components/vote/VotingPortalClient";
import { getSessionContext } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function VotePage() {
  const session = await getSessionContext();
  return <VotingPortalClient session={session} />;
}
