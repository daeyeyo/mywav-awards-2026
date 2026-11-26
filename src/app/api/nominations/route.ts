import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { normalizeCustomValue, normalizeDuoPair } from "@/lib/constants";
import { getEffectivePhase } from "@/lib/time";
import type { Category, SiteSettings } from "@/types/database";

export const dynamic = "force-dynamic";

async function getDbAndPhase() {
  const db = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();
  const { data: settings } = await db
    .from("site_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  const phase = getEffectivePhase(settings as SiteSettings | null);
  return { db, phase };
}

export async function GET() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.discordId) {
    return NextResponse.json({ error: "Sign in with Discord required" }, { status: 401 });
  }
  if (!session.isVerifiedMember) {
    return NextResponse.json(
      { error: "Your Discord ID is not in the MYWAV server_members list." },
      { status: 403 }
    );
  }

  const { db, phase } = await getDbAndPhase();
  const { data: nominations, error } = await db
    .from("nominations")
    .select("*")
    .eq("nominator_discord_id", session.discordId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Hydrate referenced member profiles for display
  const memberIds = new Set<string>();
  for (const nom of nominations ?? []) {
    if (nom.target_discord_id) memberIds.add(nom.target_discord_id);
    if (nom.duo_member_1_id) memberIds.add(nom.duo_member_1_id);
    if (nom.duo_member_2_id) memberIds.add(nom.duo_member_2_id);
  }

  const memberMap = new Map<string, unknown>();
  if (memberIds.size > 0) {
    const { data: members } = await db
      .from("server_members")
      .select("discord_id, username, display_name, avatar_url, joined_year")
      .in("discord_id", Array.from(memberIds));
    for (const m of members ?? []) {
      memberMap.set(m.discord_id, m);
    }
  }

  const hydrated = (nominations ?? []).map((n) => ({
    ...n,
    target_member: n.target_discord_id
      ? memberMap.get(n.target_discord_id) ?? null
      : null,
    duo_member_1: n.duo_member_1_id
      ? memberMap.get(n.duo_member_1_id) ?? null
      : null,
    duo_member_2: n.duo_member_2_id
      ? memberMap.get(n.duo_member_2_id) ?? null
      : null,
  }));

  return NextResponse.json({ effective_phase: phase, nominations: hydrated });
}

export async function POST(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.discordId) {
    return NextResponse.json({ error: "Sign in with Discord required" }, { status: 401 });
  }
  if (!session.isVerifiedMember) {
    return NextResponse.json(
      { error: "Only verified MYWAV Discord server members can nominate." },
      { status: 403 }
    );
  }

  const { db, phase } = await getDbAndPhase();
  if (phase !== "PHASE_1_NOMINATION") {
    return NextResponse.json(
      { error: "Nominations are currently locked (Phase 1 is closed)." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const categoryId = Number(body?.category_id);
  const reason =
    typeof body?.reason === "string" ? body.reason.trim().slice(0, 240) : null;

  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    return NextResponse.json({ error: "Invalid category_id" }, { status: 400 });
  }

  const { data: catRow, error: catErr } = await db
    .from("categories")
    .select("*")
    .eq("id", categoryId)
    .maybeSingle();

  if (catErr || !catRow) {
    return NextResponse.json({ error: "Category not found" }, { status: 404 });
  }

  const category = catRow as Category;
  const payload: Record<string, unknown> = {
    category_id: categoryId,
    nominator_discord_id: session.discordId,
    target_discord_id: null,
    duo_member_1_id: null,
    duo_member_2_id: null,
    duo_pair_key: null,
    custom_value: null,
    custom_normalized: null,
    reason: reason && reason.length > 0 ? reason : null,
  };

  if (category.category_type === "MEMBER") {
    const targetId = String(body?.target_discord_id ?? "").trim();
    if (!targetId) {
      return NextResponse.json(
        { error: "Please select a Discord member." },
        { status: 400 }
      );
    }
    const { data: targetExists } = await db
      .from("server_members")
      .select("discord_id")
      .eq("discord_id", targetId)
      .eq("is_bot", false)
      .maybeSingle();
    if (!targetExists) {
      return NextResponse.json(
        { error: "Selected member was not found in server_members." },
        { status: 400 }
      );
    }
    payload.target_discord_id = targetId;
  } else if (category.category_type === "DUO") {
    const id1 = String(body?.duo_member_1_id ?? "").trim();
    const id2 = String(body?.duo_member_2_id ?? "").trim();
    if (!id1 || !id2) {
      return NextResponse.json(
        { error: "Please select both members for Best Duo." },
        { status: 400 }
      );
    }
    if (id1 === id2) {
      return NextResponse.json(
        { error: "Duo members must be two different members." },
        { status: 400 }
      );
    }
    const { data: foundMembers } = await db
      .from("server_members")
      .select("discord_id")
      .in("discord_id", [id1, id2])
      .eq("is_bot", false);
    if (!foundMembers || foundMembers.length !== 2) {
      return NextResponse.json(
        { error: "Both selected duo members must exist in server_members." },
        { status: 400 }
      );
    }
    const normalized = normalizeDuoPair(id1, id2);
    payload.duo_member_1_id = normalized.duo_member_1_id;
    payload.duo_member_2_id = normalized.duo_member_2_id;
    payload.duo_pair_key = normalized.duo_pair_key;
  } else {
    const rawCustom = String(body?.custom_value ?? "").trim();
    if (rawCustom.length < 1 || rawCustom.length > 100) {
      return NextResponse.json(
        { error: "Custom nomination must be between 1 and 100 characters." },
        { status: 400 }
      );
    }
    payload.custom_value = rawCustom;
    payload.custom_normalized = normalizeCustomValue(rawCustom);
  }

  const { data: saved, error: upsertErr } = await db
    .from("nominations")
    .upsert(payload, { onConflict: "category_id,nominator_discord_id" })
    .select("*")
    .single();

  if (upsertErr) {
    return NextResponse.json({ error: upsertErr.message }, { status: 500 });
  }

  return NextResponse.json({ nomination: saved });
}

export async function DELETE(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.discordId || !session.isVerifiedMember) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { db, phase } = await getDbAndPhase();
  if (phase !== "PHASE_1_NOMINATION") {
    return NextResponse.json(
      { error: "Nominations are locked." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const categoryId = Number(searchParams.get("category_id"));
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    return NextResponse.json({ error: "Invalid category_id" }, { status: 400 });
  }

  const { error } = await db
    .from("nominations")
    .delete()
    .eq("category_id", categoryId)
    .eq("nominator_discord_id", session.discordId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
