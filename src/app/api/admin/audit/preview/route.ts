import { NextRequest, NextResponse } from "next/server";
import { getSessionContext, isAuditOwnerDiscordId } from "@/lib/auth";
import {
  OWNER_VOTING_PREVIEW_COOKIE,
  createOwnerPreviewCookieValue,
  getOwnerVotingPreviewState,
  isOwnerVotingPreviewEnvEnabled,
} from "@/lib/dev-voting-override";
import { getCachedSiteSettings } from "@/lib/server-cache";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getEffectivePhase, isVotingLive } from "@/lib/time";

export const dynamic = "force-dynamic";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
};

export async function GET() {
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

  const db = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const [rawSettings, previewState] = await Promise.all([
    getCachedSiteSettings(db),
    getOwnerVotingPreviewState(session.discordId),
  ]);

  const now = new Date();
  const realPhase = getEffectivePhase(rawSettings, now);
  const realVotingLive = isVotingLive(rawSettings, now);

  return NextResponse.json(
    {
      active: previewState.active,
      via_env: previewState.viaEnv,
      via_cookie: previewState.viaCookie,
      real_phase: realPhase,
      real_voting_live: realVotingLive,
    },
    { headers: PRIVATE_NO_STORE_HEADERS }
  );
}

export async function POST(request: NextRequest) {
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

  const body = await request.json().catch(() => null);
  const enabled = Boolean(body?.enabled);
  const viaEnv = isOwnerVotingPreviewEnvEnabled();

  const res = NextResponse.json(
    {
      active: viaEnv || enabled,
      via_env: viaEnv,
      via_cookie: enabled,
    },
    { headers: PRIVATE_NO_STORE_HEADERS }
  );

  if (enabled) {
    res.cookies.set(
      OWNER_VOTING_PREVIEW_COOKIE,
      createOwnerPreviewCookieValue(session.discordId),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 12,
      }
    );
  } else {
    res.cookies.set(OWNER_VOTING_PREVIEW_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
  }

  return res;
}
