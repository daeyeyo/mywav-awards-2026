import { NextResponse } from "next/server";
import { getSessionContext, isAuditOwnerDiscordId } from "@/lib/auth";
import {
  devResetSandbox,
  isDevForceVotingPhase,
} from "@/lib/dev-voting-override";
import { CACHE_KEYS, invalidateCacheKey } from "@/lib/server-cache";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
};

function isMissingTableError(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return error.code === "42P01" || Boolean(error.message?.includes("does not exist"));
}

export async function POST() {
  const session = await getSessionContext();
  if (
    !session.isAuthenticated ||
    !session.discordId ||
    !isAuditOwnerDiscordId(session.discordId)
  ) {
    return NextResponse.json(
      { error: "Forbidden" },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json(
      {
        error:
          "SUPABASE_SERVICE_ROLE_KEY is required to reset owner test data.",
      },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const ownerId = session.discordId;
  const admin = createAdminSupabaseClient();

  try {
    const { data: deletedVotes, error: votesErr } = await admin
      .from("votes")
      .delete()
      .eq("voter_discord_id", ownerId)
      .select("id");
    if (votesErr) throw votesErr;

    const { data: deletedBallots, error: ballotsErr } = await admin
      .from("daily_ballots")
      .delete()
      .eq("voter_discord_id", ownerId)
      .select("id");
    if (ballotsErr) throw ballotsErr;

    const { data: deletedLegacyTickets, error: legacyErr } = await admin
      .from("daily_vote_tickets")
      .delete()
      .eq("voter_discord_id", ownerId)
      .select("id");
    if (legacyErr && !isMissingTableError(legacyErr)) throw legacyErr;

    const { data: deletedClaims, error: claimsErr } = await admin
      .from("daily_checkin_claims")
      .delete()
      .eq("voter_discord_id", ownerId)
      .select("id");
    if (claimsErr && !isMissingTableError(claimsErr)) throw claimsErr;

    const { data: deletedWallets, error: walletsErr } = await admin
      .from("vote_ticket_wallets")
      .delete()
      .eq("voter_discord_id", ownerId)
      .select("voter_discord_id");
    if (walletsErr && !isMissingTableError(walletsErr)) throw walletsErr;

    if (isDevForceVotingPhase()) {
      devResetSandbox(ownerId);
    }

    invalidateCacheKey(CACHE_KEYS.VOTE_TOTALS);

    return NextResponse.json(
      {
        ok: true,
        owner_discord_id: ownerId,
        deleted: {
          votes: deletedVotes?.length ?? 0,
          ballots: deletedBallots?.length ?? 0,
          checkin_claims: deletedClaims?.length ?? 0,
          legacy_tickets: deletedLegacyTickets?.length ?? 0,
          wallets: deletedWallets?.length ?? 0,
        },
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to reset owner test data.";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
