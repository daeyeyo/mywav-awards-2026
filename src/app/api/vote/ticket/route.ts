import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { getCachedSiteSettings } from "@/lib/server-cache";
import {
  createAdminSupabaseClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getMytDateString,
  getNextMytMidnightIso,
  isVotingDeployed,
  isVotingLive,
} from "@/lib/time";
import { generateTicketCode } from "@/lib/utils";
import type { DailyVoteTicket } from "@/types/database";

export const dynamic = "force-dynamic";

const MIGRATION_MSG =
  "Database migration required: run supabase/migrations/2026_voting_lifecycle_and_tickets.sql in Supabase SQL Editor.";

function isMissingTicketTable(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    Boolean(error.message?.includes("daily_vote_tickets"))
  );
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
      { error: "Only verified Malaysian WAV Community members can claim tickets." },
      { status: 403 }
    );
  }

  const now = new Date();
  const todayMyt = getMytDateString(now);
  const nextResetAt = getNextMytMidnightIso(now);

  const db = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const settings = await getCachedSiteSettings(db);
  const votingDeployed = isVotingDeployed(settings);
  const votingLive = isVotingLive(settings, now);

  if (!votingLive) {
    return NextResponse.json({
      is_voting_live: false,
      voting_deployed: votingDeployed,
      today_myt: todayMyt,
      next_reset_at: nextResetAt,
      ticket: null,
      ballot: null,
    });
  }

  const [{ data: ticket, error: ticketErr }, { data: ballot }] =
    await Promise.all([
      db
        .from("daily_vote_tickets")
        .select("*")
        .eq("voter_discord_id", session.discordId)
        .eq("vote_date", todayMyt)
        .maybeSingle(),
      db
        .from("daily_ballots")
        .select("*")
        .eq("voter_discord_id", session.discordId)
        .eq("vote_date", todayMyt)
        .maybeSingle(),
    ]);

  if (ticketErr && isMissingTicketTable(ticketErr)) {
    return NextResponse.json({ error: MIGRATION_MSG }, { status: 400 });
  }

  return NextResponse.json({
    is_voting_live: true,
    voting_deployed: votingDeployed,
    today_myt: todayMyt,
    next_reset_at: nextResetAt,
    ticket: (ticket as DailyVoteTicket | null) ?? null,
    ballot: ballot ?? null,
  });
}

export async function POST() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.discordId) {
    return NextResponse.json(
      { error: "Sign in with Discord required" },
      { status: 401 }
    );
  }
  if (!session.isVerifiedMember) {
    return NextResponse.json(
      { error: "Only verified Malaysian WAV Community members can claim tickets." },
      { status: 403 }
    );
  }

  const rl = checkRateLimit(`vote-ticket:${session.discordId}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many ticket claim attempts. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const now = new Date();
  const todayMyt = getMytDateString(now);
  const nextResetAt = getNextMytMidnightIso(now);

  const db = hasSupabaseAdminEnv()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const settings = await getCachedSiteSettings(db);
  if (!isVotingLive(settings, now)) {
    return NextResponse.json(
      {
        error:
          "Voting has not been deployed or is currently closed. Daily vote tickets are only available while voting is live.",
      },
      { status: 403 }
    );
  }

  const [{ data: existingTicket, error: checkErr }, { data: existingBallot }] =
    await Promise.all([
      db
        .from("daily_vote_tickets")
        .select("*")
        .eq("voter_discord_id", session.discordId)
        .eq("vote_date", todayMyt)
        .maybeSingle(),
      db
        .from("daily_ballots")
        .select("*")
        .eq("voter_discord_id", session.discordId)
        .eq("vote_date", todayMyt)
        .maybeSingle(),
    ]);

  if (checkErr && isMissingTicketTable(checkErr)) {
    return NextResponse.json({ error: MIGRATION_MSG }, { status: 400 });
  }
  if (checkErr) {
    return NextResponse.json({ error: checkErr.message }, { status: 500 });
  }

  const typedTicket = existingTicket as DailyVoteTicket | null;

  if (typedTicket?.used_at || existingBallot) {
    return NextResponse.json(
      {
        error:
          "You have already used your Daily Vote Ticket for today (MYT). Come back after 00:00 MYT!",
        code: "TICKET_ALREADY_USED",
        ticket: typedTicket,
      },
      { status: 409 }
    );
  }

  if (typedTicket) {
    return NextResponse.json({
      ticket: typedTicket,
      already_claimed: true,
      today_myt: todayMyt,
      next_reset_at: nextResetAt,
    });
  }

  const ticketCode = generateTicketCode(session.discordId, todayMyt);
  const { data: created, error: insertErr } = await db
    .from("daily_vote_tickets")
    .insert({
      voter_discord_id: session.discordId,
      vote_date: todayMyt,
      ticket_code: ticketCode,
    })
    .select("*")
    .single();

  if (insertErr) {
    if (isMissingTicketTable(insertErr)) {
      return NextResponse.json({ error: MIGRATION_MSG }, { status: 400 });
    }
    if (insertErr.code === "23505") {
      const { data: raced } = await db
        .from("daily_vote_tickets")
        .select("*")
        .eq("voter_discord_id", session.discordId)
        .eq("vote_date", todayMyt)
        .maybeSingle();
      if (raced) {
        const racedTicket = raced as DailyVoteTicket;
        if (racedTicket.used_at) {
          return NextResponse.json(
            {
              error:
                "You have already used your Daily Vote Ticket for today (MYT). Come back after 00:00 MYT!",
              code: "TICKET_ALREADY_USED",
              ticket: racedTicket,
            },
            { status: 409 }
          );
        }
        return NextResponse.json({
          ticket: racedTicket,
          already_claimed: true,
          today_myt: todayMyt,
          next_reset_at: nextResetAt,
        });
      }
    }
    return NextResponse.json({ error: insertErr.message }, { status: 500 });
  }

  return NextResponse.json({
    ticket: created,
    already_claimed: false,
    today_myt: todayMyt,
    next_reset_at: nextResetAt,
  });
}
