import { NextRequest, NextResponse } from "next/server";
import { getSessionContext, isAuditOwnerDiscordId } from "@/lib/auth";
import {
  getPredefinedCategoryConfig,
  resolvePredefinedCategoryOption,
} from "@/lib/constants";
import { getCachedCategories } from "@/lib/server-cache";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import type {
  AuditSelectionKind,
  Nomination,
  NominationAuditEntry,
  NominationAuditResponse,
  ServerMember,
} from "@/types/database";

export const dynamic = "force-dynamic";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
};

async function fetchAllNominations(
  admin: ReturnType<typeof createAdminSupabaseClient>
): Promise<Nomination[]> {
  const all: Nomination[] = [];
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data, error } = await admin
      .from("nominations")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) throw error;
    const batch = (data as Nomination[] | null) ?? [];
    all.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return all;
}

async function fetchAllMembers(
  admin: ReturnType<typeof createAdminSupabaseClient>
): Promise<ServerMember[]> {
  const all: ServerMember[] = [];
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data, error } = await admin
      .from("server_members")
      .select(
        "discord_id, username, display_name, avatar_url, joined_year, is_bot, synced_at"
      )
      .order("discord_id", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) throw error;
    const batch = (data as ServerMember[] | null) ?? [];
    all.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return all;
}

export async function GET(request: NextRequest) {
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
          "SUPABASE_SERVICE_ROLE_KEY is required to load the nomination audit log.",
      },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const admin = createAdminSupabaseClient();
    const [catList, nominations, members] = await Promise.all([
      getCachedCategories(admin),
      fetchAllNominations(admin),
      fetchAllMembers(admin),
    ]);

    const catById = new Map(catList.map((cat) => [cat.id, cat]));
    const memberMap = new Map(members.map((m) => [m.discord_id, m]));

    let entries: NominationAuditEntry[] = [];

    for (const n of nominations) {
      const cat = catById.get(n.category_id);
      if (!cat) continue;

      let selectionKind: AuditSelectionKind = "CUSTOM";
      let nomineeLabel = "";
      let nomineeSubtitle: string | null = null;
      let nomineeDiscordIds: string[] = [];
      let nomineeAvatarUrl: string | null = null;
      let nomineeSecondaryAvatarUrl: string | null = null;

      if (cat.category_type === "MEMBER") {
        selectionKind = "MEMBER";
        const targetId = n.target_discord_id;
        const target = targetId ? memberMap.get(targetId) : undefined;
        nomineeLabel = target?.display_name ?? targetId ?? "Unknown Member";
        nomineeSubtitle = target ? `@${target.username}` : targetId;
        nomineeDiscordIds = targetId ? [targetId] : [];
        nomineeAvatarUrl = target?.avatar_url ?? null;
      } else if (cat.category_type === "DUO") {
        selectionKind = "DUO";
        const id1 = n.duo_member_1_id;
        const id2 = n.duo_member_2_id;
        const mem1 = id1 ? memberMap.get(id1) : undefined;
        const mem2 = id2 ? memberMap.get(id2) : undefined;
        const label1 = mem1?.display_name ?? id1 ?? "Unknown";
        const label2 = mem2?.display_name ?? id2 ?? "Unknown";
        const handle1 = mem1 ? `@${mem1.username}` : (id1 ?? "unknown");
        const handle2 = mem2 ? `@${mem2.username}` : (id2 ?? "unknown");
        nomineeLabel = `${label1} × ${label2}`;
        nomineeSubtitle = `${handle1} & ${handle2}`;
        nomineeDiscordIds = [id1, id2].filter(
          (id): id is string => Boolean(id)
        );
        nomineeAvatarUrl = mem1?.avatar_url ?? null;
        nomineeSecondaryAvatarUrl = mem2?.avatar_url ?? null;
      } else {
        const raw = (n.custom_value ?? "").trim();
        const predefined = getPredefinedCategoryConfig(cat);
        const matched = predefined
          ? resolvePredefinedCategoryOption(cat, raw)
          : null;
        selectionKind = matched ? "PREDEFINED" : "CUSTOM";
        nomineeLabel = matched ?? (raw || "Empty Entry");
        nomineeSubtitle = matched
          ? predefined?.defaultSubtitle ?? "Predefined Option"
          : predefined?.allowCustomOther
            ? "Custom Write-In (Other)"
            : "Custom Entry";
      }

      const nominator = memberMap.get(n.nominator_discord_id);
      const trimmedReason = (n.reason ?? "").trim();

      entries.push({
        id: n.id,
        category_id: cat.id,
        category_slug: cat.slug,
        category_name: cat.name,
        category_tier: cat.tier,
        category_type: cat.category_type,
        category_sort_order: cat.sort_order,
        selection_kind: selectionKind,
        nominee_label: nomineeLabel,
        nominee_subtitle: nomineeSubtitle,
        nominee_discord_ids: nomineeDiscordIds,
        nominee_avatar_url: nomineeAvatarUrl,
        nominee_secondary_avatar_url: nomineeSecondaryAvatarUrl,
        custom_value: n.custom_value,
        custom_normalized: n.custom_normalized,
        reason: trimmedReason.length > 0 ? trimmedReason : null,
        nominator_discord_id: n.nominator_discord_id,
        nominator_display_name:
          nominator?.display_name ?? n.nominator_discord_id,
        nominator_username: nominator?.username ?? null,
        nominator_avatar_url: nominator?.avatar_url ?? null,
        created_at: n.created_at,
        updated_at: n.updated_at,
      });
    }

    const { searchParams } = new URL(request.url);
    const categoryIdParam = searchParams.get("category_id");
    const hasNoteParam = searchParams.get("has_note");
    const queryParam = (searchParams.get("q") ?? "").trim().toLowerCase();

    if (categoryIdParam && categoryIdParam !== "ALL") {
      const catId = Number(categoryIdParam);
      if (Number.isInteger(catId) && catId > 0) {
        entries = entries.filter((entry) => entry.category_id === catId);
      }
    }

    if (hasNoteParam === "true") {
      entries = entries.filter((entry) => Boolean(entry.reason));
    }

    if (queryParam) {
      entries = entries.filter((entry) => {
        const hay = [
          entry.category_name,
          entry.category_slug,
          entry.nominee_label,
          entry.nominee_subtitle ?? "",
          entry.nominee_discord_ids.join(" "),
          entry.custom_value ?? "",
          entry.reason ?? "",
          entry.nominator_display_name,
          entry.nominator_username ?? "",
          entry.nominator_discord_id,
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(queryParam);
      });
    }

    entries.sort(
      (a, b) =>
        (b.updated_at || b.created_at).localeCompare(
          a.updated_at || a.created_at
        ) || a.category_sort_order - b.category_sort_order
    );

    const uniqueNominators = new Set(
      entries.map((entry) => entry.nominator_discord_id)
    ).size;
    const categoriesWithEntries = new Set(
      entries.map((entry) => entry.category_id)
    ).size;
    const entriesWithNotes = entries.filter((entry) =>
      Boolean(entry.reason)
    ).length;

    const payload: NominationAuditResponse = {
      generated_at: new Date().toISOString(),
      viewer_discord_id: session.discordId,
      summary: {
        total_entries: entries.length,
        unique_nominators: uniqueNominators,
        categories_with_entries: categoriesWithEntries,
        entries_with_notes: entriesWithNotes,
      },
      categories: catList,
      entries,
    };

    return NextResponse.json(payload, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to load nomination audit log.";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
