import { NextResponse } from "next/server";
import { getSessionContext, isAuditOwnerDiscordId } from "@/lib/auth";
import {
  devGetAllSandboxData,
  fillDevPlaceholderFinalists,
  getEffectiveMytDateString,
  isDevForceVotingPhase,
} from "@/lib/dev-voting-override";
import { getCachedCategories } from "@/lib/server-cache";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { chunkArray, fetchAllRows } from "@/lib/supabase/paginate";
import { upgradeDiscordAvatarUrl } from "@/lib/utils";
import type {
  DailyBallot,
  OfficialNominee,
  ServerMember,
  Vote,
  VoteAuditBallotEntry,
  VoteAuditResponse,
  VoteAuditSelection,
} from "@/types/database";

export const dynamic = "force-dynamic";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
};

type AuditNominee = Pick<
  OfficialNominee,
  | "id"
  | "category_id"
  | "display_name"
  | "subtitle"
  | "avatar_url"
  | "is_approved"
  | "eligibility_status"
>;

type AuditVoter = Pick<
  ServerMember,
  "discord_id" | "username" | "display_name" | "avatar_url"
>;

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

  if (!hasSupabaseAdminEnv()) {
    return NextResponse.json(
      {
        error:
          "SUPABASE_SERVICE_ROLE_KEY is required to load the vote audit log.",
      },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const admin = createAdminSupabaseClient();
    const now = new Date();
    const devOverride = isDevForceVotingPhase();
    const todayMyt = getEffectiveMytDateString(now);

    const [catList, ballotsRes, votesRes, nomineesRes] = await Promise.all([
      getCachedCategories(admin),
      fetchAllRows<DailyBallot>((from, to) =>
        admin
          .from("daily_ballots")
          .select("*")
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(from, to)
      ),
      fetchAllRows<Vote>((from, to) =>
        admin
          .from("votes")
          .select(
            "id, ballot_id, category_id, nominee_id, voter_discord_id, vote_date, created_at"
          )
          .order("id", { ascending: true })
          .range(from, to)
      ),
      fetchAllRows<AuditNominee>((from, to) =>
        admin
          .from("official_nominees")
          .select(
            "id, category_id, display_name, subtitle, avatar_url, is_approved, eligibility_status"
          )
          .order("id", { ascending: true })
          .range(from, to)
      ),
    ]);

    const firstErr =
      ballotsRes.error ?? votesRes.error ?? nomineesRes.error ?? null;
    if (firstErr) {
      return NextResponse.json(
        { error: firstErr.message },
        { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const sandbox = devOverride ? devGetAllSandboxData() : null;
    const ballots: DailyBallot[] = sandbox
      ? [...sandbox.ballots, ...ballotsRes.data]
      : ballotsRes.data;
    const votes: Vote[] = [...votesRes.data];
    if (sandbox) {
      for (const b of sandbox.ballots) {
        for (const v of b.votes) {
          votes.push({
            id: `${b.id}-${v.category_id}`,
            ballot_id: b.id,
            category_id: v.category_id,
            nominee_id: v.nominee_id,
            voter_discord_id: b.voter_discord_id,
            vote_date: b.vote_date,
            created_at: b.created_at,
          });
        }
      }
    }

    const placeholderNominees: AuditNominee[] = devOverride
      ? fillDevPlaceholderFinalists(
          catList,
          (nomineesRes.data as OfficialNominee[]).filter(
            (n) => n.is_approved === true && n.eligibility_status !== "INELIGIBLE"
          )
        )
      : [];

    const voterIds = Array.from(
      new Set(ballots.map((b) => b.voter_discord_id).filter(Boolean))
    );
    const voterMap = new Map<string, AuditVoter>();
    const chunks = chunkArray(voterIds);
    if (chunks.length > 0) {
      const pages = await Promise.all(
        chunks.map((ids) =>
          admin
            .from("server_members")
            .select("discord_id, username, display_name, avatar_url")
            .in("discord_id", ids)
        )
      );
      for (const page of pages) {
        if (page.error) throw page.error;
        for (const m of (page.data as AuditVoter[] | null) ?? []) {
          voterMap.set(m.discord_id, m);
        }
      }
    }

    const catById = new Map(catList.map((c) => [c.id, c]));
    const nomById = new Map<string, AuditNominee>();
    for (const n of nomineesRes.data) {
      nomById.set(n.id, n);
    }
    for (const n of placeholderNominees) {
      if (!nomById.has(n.id)) {
        nomById.set(n.id, n);
      }
    }

    const votesByBallotId = new Map<string, Vote[]>();
    const legacyVotesByUserDate = new Map<string, Vote[]>();

    for (const v of votes) {
      if (v.ballot_id) {
        const arr = votesByBallotId.get(v.ballot_id) ?? [];
        arr.push(v);
        votesByBallotId.set(v.ballot_id, arr);
      } else {
        const key = `${v.voter_discord_id}:${v.vote_date}`;
        const arr = legacyVotesByUserDate.get(key) ?? [];
        arr.push(v);
        legacyVotesByUserDate.set(key, arr);
      }
    }

    let totalTicketsSpent = 0;
    let todayBallotsMyt = 0;
    const uniqueVoterSet = new Set<string>();

    const entries: VoteAuditBallotEntry[] = ballots.map((b) => {
      uniqueVoterSet.add(b.voter_discord_id);
      const spent = b.tickets_spent ?? 1;
      totalTicketsSpent += spent;
      if (b.vote_date === todayMyt) todayBallotsMyt++;

      const voter = voterMap.get(b.voter_discord_id);
      const rawVotes =
        votesByBallotId.get(b.id) ??
        legacyVotesByUserDate.get(`${b.voter_discord_id}:${b.vote_date}`) ??
        [];

      const selections: VoteAuditSelection[] = [];
      for (const v of rawVotes) {
        const cat = catById.get(v.category_id);
        if (!cat) continue;
        const nom = nomById.get(v.nominee_id);
        selections.push({
          category_id: cat.id,
          category_sort_order: cat.sort_order,
          category_name: cat.name,
          category_tier: cat.tier,
          nominee_id: v.nominee_id,
          nominee_display_name: nom?.display_name ?? v.nominee_id,
          nominee_subtitle: nom?.subtitle ?? null,
          nominee_avatar_url: nom?.avatar_url
            ? upgradeDiscordAvatarUrl(nom.avatar_url, 128)
            : null,
        });
      }

      selections.sort(
        (a, bSel) => a.category_sort_order - bSel.category_sort_order
      );

      return {
        id: b.id,
        receipt_code: b.receipt_code,
        vote_date: b.vote_date,
        ballot_number: b.ballot_number ?? 1,
        tickets_spent: spent,
        categories_voted: b.categories_voted,
        created_at: b.created_at,
        voter_discord_id: b.voter_discord_id,
        voter_display_name: voter?.display_name ?? b.voter_discord_id,
        voter_username: voter?.username ?? null,
        voter_avatar_url: voter?.avatar_url
          ? upgradeDiscordAvatarUrl(voter.avatar_url, 128)
          : null,
        selections,
      };
    });

    const payload: VoteAuditResponse = {
      generated_at: now.toISOString(),
      viewer_discord_id: session.discordId,
      today_myt: todayMyt,
      summary: {
        total_ballots: entries.length,
        unique_voters: uniqueVoterSet.size,
        total_votes: votes.length,
        total_tickets_spent: totalTicketsSpent,
        today_ballots_myt: todayBallotsMyt,
      },
      categories: catList,
      ballots: entries,
    };

    return NextResponse.json(payload, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load vote audit log.";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
