import { NextRequest, NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  CACHE_KEYS,
  getCachedCategories,
  getCachedSiteSettings,
  invalidateCacheKey,
} from "@/lib/server-cache";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getMaxNominationsForCategory,
  getPredefinedCategoryConfig,
  isPlaceholderOtherOption,
  normalizeCustomValue,
  normalizeDuoPair,
  resolvePredefinedCategoryOption,
} from "@/lib/constants";
import { getEffectivePhase } from "@/lib/time";
import type { Nomination } from "@/types/database";

export const dynamic = "force-dynamic";

async function getDbAndPhase() {
  const db = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();
  const settings = await getCachedSiteSettings(db);
  const phase = getEffectivePhase(settings);
  return { db, phase };
}

async function hydrateNominations(
  db: ReturnType<typeof createAdminSupabaseClient> | Awaited<ReturnType<typeof createServerSupabaseClient>>,
  nominations: Nomination[]
): Promise<Nomination[]> {
  const memberIds = new Set<string>();
  for (const nom of nominations) {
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

  return nominations.map((n) => ({
    ...n,
    target_member: n.target_discord_id
      ? ((memberMap.get(n.target_discord_id) as Nomination["target_member"]) ?? null)
      : null,
    duo_member_1: n.duo_member_1_id
      ? ((memberMap.get(n.duo_member_1_id) as Nomination["duo_member_1"]) ?? null)
      : null,
    duo_member_2: n.duo_member_2_id
      ? ((memberMap.get(n.duo_member_2_id) as Nomination["duo_member_2"]) ?? null)
      : null,
  }));
}

export async function GET() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.discordId) {
    return NextResponse.json(
      { error: "Sign in with Discord required" },
      { status: 401 }
    );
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
    .eq("nominator_discord_id", session.discordId)
    .order("category_id", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const hydrated = await hydrateNominations(
    db,
    (nominations as Nomination[] | null) ?? []
  );

  return NextResponse.json({ effective_phase: phase, nominations: hydrated });
}

export async function POST(request: NextRequest) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.discordId) {
    return NextResponse.json(
      { error: "Sign in with Discord required" },
      { status: 401 }
    );
  }
  if (!session.isVerifiedMember) {
    return NextResponse.json(
      { error: "Only verified Malaysian WAV Community members can nominate." },
      { status: 403 }
    );
  }

  const rl = checkRateLimit(`nom-write:${session.discordId}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "You are submitting too quickly. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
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

  const allCategories = await getCachedCategories(db);
  const category = allCategories.find((c) => c.id === categoryId);

  if (!category) {
    return NextResponse.json({ error: "Category not found" }, { status: 404 });
  }

  const maxSlots = getMaxNominationsForCategory(category.category_type);

  // Fetch existing nominations by this user in this category
  const { data: existingRows, error: existingErr } = await db
    .from("nominations")
    .select("*")
    .eq("category_id", categoryId)
    .eq("nominator_discord_id", session.discordId);

  if (existingErr) {
    return NextResponse.json({ error: existingErr.message }, { status: 500 });
  }

  const existing = (existingRows as Nomination[] | null) ?? [];
  if (existing.length >= maxSlots) {
    return NextResponse.json(
      {
        error: `You have already reached the maximum of ${maxSlots} nominations for this category. Remove one first to swap.`,
      },
      { status: 400 }
    );
  }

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
    if (existing.some((n) => n.target_discord_id === targetId)) {
      return NextResponse.json(
        { error: "You have already nominated this member in this category." },
        { status: 409 }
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
    const normalized = normalizeDuoPair(id1, id2);
    if (existing.some((n) => n.duo_pair_key === normalized.duo_pair_key)) {
      return NextResponse.json(
        { error: "You have already nominated this duo pair." },
        { status: 409 }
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

    let finalCustom = rawCustom;
    const predefined = getPredefinedCategoryConfig(category);
    if (predefined) {
      if (isPlaceholderOtherOption(predefined, rawCustom)) {
        return NextResponse.json(
          {
            error: `Please type your custom answer instead of "${predefined.otherOptionLabel}".`,
          },
          { status: 400 }
        );
      }
      const matched = resolvePredefinedCategoryOption(category, rawCustom);
      if (matched) {
        finalCustom = matched;
      } else if (!predefined.allowCustomOther) {
        return NextResponse.json(
          { error: predefined.invalidError },
          { status: 400 }
        );
      }
    }

    const normalizedCustom = normalizeCustomValue(finalCustom);
    if (existing.some((n) => n.custom_normalized === normalizedCustom)) {
      return NextResponse.json(
        {
          error:
            "You have already submitted that entry (case-insensitive) in this category.",
        },
        { status: 409 }
      );
    }
    payload.custom_value = finalCustom;
    payload.custom_normalized = normalizedCustom;
  }

  const { data: saved, error: insertErr } = await db
    .from("nominations")
    .insert(payload)
    .select("*")
    .single();

  if (insertErr) {
    if (insertErr.code === "23505") {
      if (insertErr.message.includes("uq_nomination_per_user_category")) {
        return NextResponse.json(
          {
            error:
              "Database migration required: run supabase/migrations/2026_multi_nominations.sql in Supabase SQL Editor to enable multi-nominations.",
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "Duplicate nomination in this category is not allowed." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: insertErr.message }, { status: 500 });
  }

  if (category.category_type === "CUSTOM") {
    invalidateCacheKey(CACHE_KEYS.CUSTOM_SUGGESTIONS);
  }
  const [hydrated] = await hydrateNominations(db, [saved as Nomination]);
  return NextResponse.json({ nomination: hydrated });
}

export async function PATCH(request: NextRequest) {
  const session = await getSessionContext();
  if (
    !session.isAuthenticated ||
    !session.discordId ||
    !session.isVerifiedMember
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`nom-write:${session.discordId}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "You are updating too quickly. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const { db, phase } = await getDbAndPhase();
  if (phase !== "PHASE_1_NOMINATION") {
    return NextResponse.json(
      { error: "Nominations are locked." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const nominationId = String(body?.id ?? "").trim();
  const reason =
    typeof body?.reason === "string" ? body.reason.trim().slice(0, 240) : null;

  if (!nominationId) {
    return NextResponse.json(
      { error: "Nomination id is required." },
      { status: 400 }
    );
  }

  const { data: updated, error } = await db
    .from("nominations")
    .update({ reason: reason && reason.length > 0 ? reason : null })
    .eq("id", nominationId)
    .eq("nominator_discord_id", session.discordId)
    .select("*")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!updated) {
    return NextResponse.json(
      { error: "Nomination not found." },
      { status: 404 }
    );
  }

  const [hydrated] = await hydrateNominations(db, [updated as Nomination]);
  return NextResponse.json({ nomination: hydrated });
}

export async function DELETE(request: NextRequest) {
  const session = await getSessionContext();
  if (
    !session.isAuthenticated ||
    !session.discordId ||
    !session.isVerifiedMember
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`nom-write:${session.discordId}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const { db, phase } = await getDbAndPhase();
  if (phase !== "PHASE_1_NOMINATION") {
    return NextResponse.json(
      { error: "Nominations are locked." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const nominationId = (searchParams.get("id") ?? "").trim();
  const categoryIdParam = searchParams.get("category_id");

  if (nominationId) {
    const { data: deleted, error } = await db
      .from("nominations")
      .delete()
      .eq("id", nominationId)
      .eq("nominator_discord_id", session.discordId)
      .select("custom_normalized")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (deleted?.custom_normalized) {
      invalidateCacheKey(CACHE_KEYS.CUSTOM_SUGGESTIONS);
    }
    return NextResponse.json({ ok: true, deleted_id: nominationId });
  }

  const categoryId = Number(categoryIdParam);
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    return NextResponse.json(
      { error: "Provide id or valid category_id" },
      { status: 400 }
    );
  }

  const { error } = await db
    .from("nominations")
    .delete()
    .eq("category_id", categoryId)
    .eq("nominator_discord_id", session.discordId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  invalidateCacheKey(CACHE_KEYS.CUSTOM_SUGGESTIONS);
  return NextResponse.json({ ok: true, cleared_category_id: categoryId });
}
