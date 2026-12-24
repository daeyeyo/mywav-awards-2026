import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  getSpeechSession,
  isSpeechHost,
  updateSpeechSession,
  validateSpeechToken,
  type SpeechSessionPatch,
} from "@/lib/speech-store";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const mode = searchParams.get("mode");
  const token = searchParams.get("token");

  if (mode === "host" || !token) {
    const authSession = await getSessionContext();
    if (!isSpeechHost(authSession)) {
      return NextResponse.json(
        { error: "Host access required" },
        { status: 403 }
      );
    }

    const hostState = await getSpeechSession();
    return NextResponse.json(
      {
        valid: true,
        role: "host",
        session: hostState,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const result = await validateSpeechToken(token);
  if (!result.valid || !result.session) {
    return NextResponse.json(
      {
        valid: false,
        reason: "ended_or_invalid",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      valid: true,
      role: "winner",
      session: result.session,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  const authSession = await getSessionContext();
  if (!isSpeechHost(authSession)) {
    return NextResponse.json(
      { error: "Host access required" },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 }
    );
  }

  const input = body as Record<string, unknown>;
  const patch: SpeechSessionPatch = {};

  if (input.activeCategory !== undefined) {
    if (typeof input.activeCategory !== "string") {
      return NextResponse.json(
        { error: "activeCategory must be a string" },
        { status: 400 }
      );
    }
    patch.activeCategory = input.activeCategory;
  }

  if (input.winnerName !== undefined) {
    if (typeof input.winnerName !== "string") {
      return NextResponse.json(
        { error: "winnerName must be a string" },
        { status: 400 }
      );
    }
    patch.winnerName = input.winnerName;
  }

  if (input.isLocked !== undefined) {
    if (typeof input.isLocked !== "boolean") {
      return NextResponse.json(
        { error: "isLocked must be a boolean" },
        { status: 400 }
      );
    }
    patch.isLocked = input.isLocked;
  }

  if (input.clearScreen !== undefined) {
    patch.clearScreen = Boolean(input.clearScreen);
  }

  if (input.generateInvite !== undefined) {
    patch.generateInvite = Boolean(input.generateInvite);
  }

  if (input.revokeInvite !== undefined) {
    patch.revokeInvite = Boolean(input.revokeInvite);
  }

  if (input.rotateToken !== undefined) {
    patch.rotateToken = Boolean(input.rotateToken);
  }

  if (input.resetLabels !== undefined) {
    patch.resetLabels = Boolean(input.resetLabels);
  }

  const updated = await updateSpeechSession(patch, authSession.discordId);
  return NextResponse.json(
    { session: updated },
    { headers: { "Cache-Control": "no-store" } }
  );
}
