-- ============================================================================
-- Migration: 7-Day Daily Check-in Streak & Ticket Wallet + Mandatory 24-Category
-- Atomic Ballot Submission
-- Safe & idempotent for existing Supabase projects.
-- ============================================================================

-- 0. Ensure nomination_reviews exists so ballot RPC eligibility guards remain standalone
CREATE TABLE IF NOT EXISTS public.nomination_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id integer NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  candidate_key text NOT NULL,
  eligibility_status text NOT NULL DEFAULT 'ELIGIBLE'
    CHECK (eligibility_status IN ('ELIGIBLE', 'INELIGIBLE')),
  eligibility_note text NULL,
  reviewed_by text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_nomination_review_candidate UNIQUE (category_id, candidate_key)
);

CREATE INDEX IF NOT EXISTS idx_nomination_reviews_category
  ON public.nomination_reviews (category_id);

ALTER TABLE public.nomination_reviews ENABLE ROW LEVEL SECURITY;

-- 1. Persistent Ticket Wallet & Streak State per Verified Member
CREATE TABLE IF NOT EXISTS public.vote_ticket_wallets (
  voter_discord_id text PRIMARY KEY REFERENCES public.server_members(discord_id) ON DELETE CASCADE,
  available_tickets integer NOT NULL DEFAULT 0 CHECK (available_tickets >= 0),
  total_earned integer NOT NULL DEFAULT 0 CHECK (total_earned >= 0),
  total_spent integer NOT NULL DEFAULT 0 CHECK (total_spent >= 0),
  current_streak integer NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  longest_streak integer NOT NULL DEFAULT 0 CHECK (longest_streak >= 0),
  last_claim_date_myt date NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_vote_ticket_wallets_updated_at ON public.vote_ticket_wallets;
CREATE TRIGGER trg_vote_ticket_wallets_updated_at
  BEFORE UPDATE ON public.vote_ticket_wallets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.vote_ticket_wallets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vote_ticket_wallets_select_own" ON public.vote_ticket_wallets;
CREATE POLICY "vote_ticket_wallets_select_own"
  ON public.vote_ticket_wallets FOR SELECT
  TO authenticated
  USING (
    public.is_verified_member()
    AND voter_discord_id = public.auth_discord_id()
  );

-- 2. Daily Check-in Claims (1 claim per user per MYT day, 00:00 Asia/Kuala_Lumpur reset)
CREATE TABLE IF NOT EXISTS public.daily_checkin_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  voter_discord_id text NOT NULL REFERENCES public.server_members(discord_id) ON DELETE CASCADE,
  claim_date_myt date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
  streak_day integer NOT NULL CHECK (streak_day >= 1),
  cycle_day integer NOT NULL CHECK (cycle_day BETWEEN 1 AND 7),
  base_tickets integer NOT NULL DEFAULT 1 CHECK (base_tickets >= 1),
  bonus_tickets integer NOT NULL DEFAULT 0 CHECK (bonus_tickets >= 0),
  total_tickets_awarded integer NOT NULL DEFAULT 1 CHECK (total_tickets_awarded >= 1),
  ticket_code text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_daily_checkin_user_date UNIQUE (voter_discord_id, claim_date_myt)
);

CREATE INDEX IF NOT EXISTS idx_daily_checkin_claims_voter_date
  ON public.daily_checkin_claims (voter_discord_id, claim_date_myt DESC);

CREATE INDEX IF NOT EXISTS idx_daily_checkin_claims_date
  ON public.daily_checkin_claims (claim_date_myt);

ALTER TABLE public.daily_checkin_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "daily_checkin_claims_select_own" ON public.daily_checkin_claims;
CREATE POLICY "daily_checkin_claims_select_own"
  ON public.daily_checkin_claims FOR SELECT
  TO authenticated
  USING (
    public.is_verified_member()
    AND voter_discord_id = public.auth_discord_id()
  );

-- 3. Update daily_ballots to support multiple ballots per user/day when holding extra tickets
ALTER TABLE public.daily_ballots
  DROP CONSTRAINT IF EXISTS uq_daily_ballot_per_day;

ALTER TABLE public.daily_ballots
  ADD COLUMN IF NOT EXISTS tickets_spent integer NOT NULL DEFAULT 1 CHECK (tickets_spent >= 1),
  ADD COLUMN IF NOT EXISTS ballot_number integer NOT NULL DEFAULT 1 CHECK (ballot_number >= 1),
  ADD COLUMN IF NOT EXISTS checkin_claim_id uuid NULL REFERENCES public.daily_checkin_claims(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_daily_ballots_voter_created
  ON public.daily_ballots (voter_discord_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_daily_ballots_date
  ON public.daily_ballots (vote_date);

-- 4. Update votes to link each vote row to its specific ballot submission
ALTER TABLE public.votes
  ADD COLUMN IF NOT EXISTS ballot_id uuid NULL REFERENCES public.daily_ballots(id) ON DELETE CASCADE;

-- Backfill ballot_id on any pre-existing votes before replacing the uniqueness index
UPDATE public.votes v
SET ballot_id = b.id
FROM public.daily_ballots b
WHERE v.ballot_id IS NULL
  AND b.voter_discord_id = v.voter_discord_id
  AND b.vote_date = v.vote_date;

ALTER TABLE public.votes
  DROP CONSTRAINT IF EXISTS uq_vote_per_day_category;

CREATE UNIQUE INDEX IF NOT EXISTS uq_votes_ballot_category
  ON public.votes (ballot_id, category_id)
  WHERE ballot_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_votes_ballot_id
  ON public.votes (ballot_id);

-- 5. Backfill any legacy daily_vote_tickets rows into daily_checkin_claims & wallets
DO $$
BEGIN
  IF to_regclass('public.daily_vote_tickets') IS NOT NULL THEN
    INSERT INTO public.daily_checkin_claims (
      voter_discord_id,
      claim_date_myt,
      streak_day,
      cycle_day,
      base_tickets,
      bonus_tickets,
      total_tickets_awarded,
      ticket_code,
      claimed_at
    )
    SELECT
      t.voter_discord_id,
      t.vote_date,
      1,
      1,
      1,
      0,
      1,
      t.ticket_code,
      t.claimed_at
    FROM public.daily_vote_tickets t
    ON CONFLICT (voter_discord_id, claim_date_myt) DO NOTHING;

    INSERT INTO public.vote_ticket_wallets (
      voter_discord_id,
      available_tickets,
      total_earned,
      total_spent,
      current_streak,
      longest_streak,
      last_claim_date_myt
    )
    SELECT
      t.voter_discord_id,
      count(*) FILTER (WHERE t.used_at IS NULL)::integer AS available_tickets,
      count(*)::integer AS total_earned,
      count(*) FILTER (WHERE t.used_at IS NOT NULL)::integer AS total_spent,
      CASE WHEN count(*) > 0 THEN 1 ELSE 0 END AS current_streak,
      CASE WHEN count(*) > 0 THEN 1 ELSE 0 END AS longest_streak,
      max(t.vote_date) AS last_claim_date_myt
    FROM public.daily_vote_tickets t
    GROUP BY t.voter_discord_id
    ON CONFLICT (voter_discord_id) DO NOTHING;
  END IF;
END $$;

-- 6. Harden RLS write paths: votes & ballots are only written via atomic SECURITY DEFINER RPCs
DROP POLICY IF EXISTS "votes_insert_own_voting_phases" ON public.votes;
DROP POLICY IF EXISTS "daily_ballots_insert_own_voting_phases" ON public.daily_ballots;

-- 7. Atomic RPC: Claim Daily Check-in Ticket & Compute 7-Day Streak Bonus (MYT)
CREATE OR REPLACE FUNCTION public.claim_daily_checkin_ticket(
  p_voter_discord_id text,
  p_ticket_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_wallet public.vote_ticket_wallets%ROWTYPE;
  v_claim public.daily_checkin_claims%ROWTYPE;
  v_new_streak integer;
  v_cycle_day integer;
  v_bonus integer;
  v_total_awarded integer;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND p_voter_discord_id IS DISTINCT FROM public.auth_discord_id() THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_voting_live() THEN
    RAISE EXCEPTION 'VOTING_NOT_LIVE' USING ERRCODE = 'check_violation';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.server_members m
    WHERE m.discord_id = p_voter_discord_id
      AND m.is_bot = false
  ) THEN
    RAISE EXCEPTION 'UNVERIFIED_MEMBER' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.vote_ticket_wallets (voter_discord_id)
  VALUES (p_voter_discord_id)
  ON CONFLICT (voter_discord_id) DO NOTHING;

  SELECT *
  INTO v_wallet
  FROM public.vote_ticket_wallets
  WHERE voter_discord_id = p_voter_discord_id
  FOR UPDATE;

  SELECT *
  INTO v_claim
  FROM public.daily_checkin_claims
  WHERE voter_discord_id = p_voter_discord_id
    AND claim_date_myt = v_today;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'already_claimed', true,
      'awarded_tickets', 0,
      'claim', row_to_json(v_claim)::jsonb,
      'wallet', row_to_json(v_wallet)::jsonb
    );
  END IF;

  IF v_wallet.last_claim_date_myt = (v_today - 1) THEN
    v_new_streak := v_wallet.current_streak + 1;
  ELSE
    v_new_streak := 1;
  END IF;

  v_cycle_day := ((v_new_streak - 1) % 7) + 1;
  v_bonus := CASE v_cycle_day
    WHEN 3 THEN 1
    WHEN 5 THEN 1
    WHEN 7 THEN 2
    ELSE 0
  END;
  v_total_awarded := 1 + v_bonus;

  INSERT INTO public.daily_checkin_claims (
    voter_discord_id,
    claim_date_myt,
    streak_day,
    cycle_day,
    base_tickets,
    bonus_tickets,
    total_tickets_awarded,
    ticket_code
  )
  VALUES (
    p_voter_discord_id,
    v_today,
    v_new_streak,
    v_cycle_day,
    1,
    v_bonus,
    v_total_awarded,
    p_ticket_code
  )
  RETURNING * INTO v_claim;

  UPDATE public.vote_ticket_wallets
  SET available_tickets = available_tickets + v_total_awarded,
      total_earned = total_earned + v_total_awarded,
      current_streak = v_new_streak,
      longest_streak = GREATEST(longest_streak, v_new_streak),
      last_claim_date_myt = v_today,
      updated_at = now()
  WHERE voter_discord_id = p_voter_discord_id
  RETURNING * INTO v_wallet;

  RETURN jsonb_build_object(
    'already_claimed', false,
    'awarded_tickets', v_total_awarded,
    'claim', row_to_json(v_claim)::jsonb,
    'wallet', row_to_json(v_wallet)::jsonb
  );
END;
$$;

-- 8. Atomic RPC: Submit Complete All-24-Category Ballot & Deduct 1 Ticket
CREATE OR REPLACE FUNCTION public.submit_full_voting_ballot(
  p_voter_discord_id text,
  p_receipt_code text,
  p_picks jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_wallet public.vote_ticket_wallets%ROWTYPE;
  v_ballot public.daily_ballots%ROWTYPE;
  v_total_categories integer;
  v_distinct_categories integer;
  v_valid_picks integer;
  v_ballot_number integer;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND p_voter_discord_id IS DISTINCT FROM public.auth_discord_id() THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_voting_live() THEN
    RAISE EXCEPTION 'VOTING_NOT_LIVE' USING ERRCODE = 'check_violation';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.server_members m
    WHERE m.discord_id = p_voter_discord_id
      AND m.is_bot = false
  ) THEN
    RAISE EXCEPTION 'UNVERIFIED_MEMBER' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.vote_ticket_wallets
  WHERE voter_discord_id = p_voter_discord_id
  FOR UPDATE;

  IF NOT FOUND OR v_wallet.available_tickets < 1 THEN
    RAISE EXCEPTION 'INSUFFICIENT_TICKETS' USING ERRCODE = 'check_violation';
  END IF;

  IF p_picks IS NULL OR jsonb_typeof(p_picks) <> 'array' THEN
    RAISE EXCEPTION 'INCOMPLETE_BALLOT' USING ERRCODE = 'check_violation';
  END IF;

  SELECT count(*)::integer INTO v_total_categories FROM public.categories;

  IF v_total_categories = 0 OR jsonb_array_length(p_picks) <> v_total_categories THEN
    RAISE EXCEPTION 'INCOMPLETE_BALLOT' USING ERRCODE = 'check_violation';
  END IF;

  SELECT count(DISTINCT x.category_id)::integer
  INTO v_distinct_categories
  FROM jsonb_to_recordset(p_picks) AS x(category_id integer, nominee_id uuid)
  WHERE x.category_id IS NOT NULL AND x.nominee_id IS NOT NULL;

  IF v_distinct_categories <> v_total_categories THEN
    RAISE EXCEPTION 'INCOMPLETE_BALLOT' USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.categories c
    WHERE NOT EXISTS (
      SELECT 1
      FROM jsonb_to_recordset(p_picks) AS x(category_id integer, nominee_id uuid)
      WHERE x.category_id = c.id
    )
  ) THEN
    RAISE EXCEPTION 'INCOMPLETE_BALLOT' USING ERRCODE = 'check_violation';
  END IF;

  WITH deployed_top5 AS (
    SELECT id, category_id
    FROM (
      SELECT
        n.id,
        n.category_id,
        ROW_NUMBER() OVER (
          PARTITION BY n.category_id
          ORDER BY n.sort_order ASC, n.nomination_count DESC, n.id ASC
        ) AS rn
      FROM public.official_nominees n
      WHERE n.is_approved = true
        AND n.eligibility_status = 'ELIGIBLE'
        AND NOT EXISTS (
          SELECT 1
          FROM public.nomination_reviews nr
          WHERE nr.category_id = n.category_id
            AND nr.eligibility_status = 'INELIGIBLE'
            AND (
              (n.target_discord_id IS NOT NULL AND nr.candidate_key = n.target_discord_id)
              OR (n.duo_pair_key IS NOT NULL AND nr.candidate_key = n.duo_pair_key)
              OR (
                n.nominee_type = 'CUSTOM'
                AND nr.candidate_key = lower(regexp_replace(btrim(n.display_name), '\s+', ' ', 'g'))
              )
            )
        )
    ) ranked
    WHERE rn <= 5
  )
  SELECT count(*)::integer
  INTO v_valid_picks
  FROM jsonb_to_recordset(p_picks) AS x(category_id integer, nominee_id uuid)
  JOIN deployed_top5 d
    ON d.id = x.nominee_id
   AND d.category_id = x.category_id;

  IF v_valid_picks <> v_total_categories THEN
    RAISE EXCEPTION 'INVALID_NOMINEE' USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_picks) AS x(category_id integer, nominee_id uuid)
    JOIN public.official_nominees n ON n.id = x.nominee_id
    WHERE n.target_discord_id = p_voter_discord_id
       OR n.duo_member_1_id = p_voter_discord_id
       OR n.duo_member_2_id = p_voter_discord_id
       OR (
         n.duo_pair_key IS NOT NULL
         AND p_voter_discord_id = ANY(string_to_array(n.duo_pair_key, '_'))
       )
  ) THEN
    RAISE EXCEPTION 'SELF_VOTE_FORBIDDEN' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.vote_ticket_wallets
  SET available_tickets = available_tickets - 1,
      total_spent = total_spent + 1,
      updated_at = now()
  WHERE voter_discord_id = p_voter_discord_id
  RETURNING * INTO v_wallet;

  SELECT COALESCE(count(*), 0)::integer + 1
  INTO v_ballot_number
  FROM public.daily_ballots
  WHERE voter_discord_id = p_voter_discord_id;

  INSERT INTO public.daily_ballots (
    voter_discord_id,
    vote_date,
    categories_voted,
    receipt_code,
    tickets_spent,
    ballot_number
  )
  VALUES (
    p_voter_discord_id,
    v_today,
    v_total_categories,
    p_receipt_code,
    1,
    v_ballot_number
  )
  RETURNING * INTO v_ballot;

  INSERT INTO public.votes (
    ballot_id,
    category_id,
    nominee_id,
    voter_discord_id,
    vote_date
  )
  SELECT
    v_ballot.id,
    x.category_id,
    x.nominee_id,
    p_voter_discord_id,
    v_today
  FROM jsonb_to_recordset(p_picks) AS x(category_id integer, nominee_id uuid);

  RETURN jsonb_build_object(
    'ballot', row_to_json(v_ballot)::jsonb,
    'wallet', row_to_json(v_wallet)::jsonb
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_daily_checkin_ticket(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_full_voting_ballot(text, text, jsonb) TO authenticated, service_role;
