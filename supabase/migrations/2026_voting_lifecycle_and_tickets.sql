-- ============================================================================
-- Migration: Admin Review / Eligibility, Explicit Deploy Voting Gate, Top 5 Cap,
-- and MYT (Asia/Kuala_Lumpur) Daily Vote Tickets
-- Safe & idempotent for existing Supabase projects.
-- ============================================================================

-- 1. Site Settings: Explicit Admin Voting Deployment Gate
ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS voting_deployed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS voting_deployed_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS voting_deployed_by text NULL;

-- Preserve any already-live voting phase on existing deployments
UPDATE public.site_settings
SET voting_deployed = true,
    voting_deployed_at = COALESCE(voting_deployed_at, updated_at, now())
WHERE current_phase IN ('PHASE_3_VOTING', 'PHASE_4_BLIND')
  AND voting_deployed = false;

-- 2. Official Nominees: Eligibility Status, Notes & Top 5 Approved Cap
ALTER TABLE public.official_nominees
  ADD COLUMN IF NOT EXISTS is_approved boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS eligibility_status text NOT NULL DEFAULT 'ELIGIBLE',
  ADD COLUMN IF NOT EXISTS eligibility_note text NULL;

DO $$ BEGIN
  ALTER TABLE public.official_nominees
    ADD CONSTRAINT chk_official_nominees_eligibility_status
    CHECK (eligibility_status IN ('ELIGIBLE', 'INELIGIBLE'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

UPDATE public.official_nominees
SET is_approved = false
WHERE eligibility_status = 'INELIGIBLE'
  AND is_approved = true;

CREATE OR REPLACE FUNCTION public.enforce_official_nominee_rules()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  approved_count integer;
BEGIN
  IF NEW.eligibility_status = 'INELIGIBLE' THEN
    NEW.is_approved := false;
  END IF;

  IF NEW.is_approved = true THEN
    SELECT count(*) INTO approved_count
    FROM public.official_nominees
    WHERE category_id = NEW.category_id
      AND is_approved = true
      AND id IS DISTINCT FROM NEW.id;

    IF approved_count >= 5 THEN
      RAISE EXCEPTION 'Maximum 5 approved nominees allowed per category.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_official_nominee_rules ON public.official_nominees;
CREATE TRIGGER trg_enforce_official_nominee_rules
  BEFORE INSERT OR UPDATE ON public.official_nominees
  FOR EACH ROW EXECUTE FUNCTION public.enforce_official_nominee_rules();

-- 3. Admin Nomination Reviews (per-candidate eligibility before/after promotion)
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

DROP TRIGGER IF EXISTS trg_nomination_reviews_updated_at ON public.nomination_reviews;
CREATE TRIGGER trg_nomination_reviews_updated_at
  BEFORE UPDATE ON public.nomination_reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.nomination_reviews ENABLE ROW LEVEL SECURITY;

-- 4. Daily Vote Tickets (1 per verified user per MYT day, active only when voting is deployed & open)
CREATE TABLE IF NOT EXISTS public.daily_vote_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  voter_discord_id text NOT NULL REFERENCES public.server_members(discord_id) ON DELETE CASCADE,
  vote_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
  ticket_code text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz NULL,
  ballot_id uuid NULL REFERENCES public.daily_ballots(id) ON DELETE SET NULL,
  CONSTRAINT uq_daily_vote_ticket_per_day UNIQUE (voter_discord_id, vote_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_vote_tickets_voter_date
  ON public.daily_vote_tickets (voter_discord_id, vote_date);

ALTER TABLE public.daily_vote_tickets ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.daily_ballots
  ADD COLUMN IF NOT EXISTS ticket_id uuid NULL REFERENCES public.daily_vote_tickets(id) ON DELETE SET NULL;

-- 5. Phase & Voting Gate Helper Functions
-- Never auto-advance from Shortlisting/Review into Voting solely on a timer.
CREATE OR REPLACE FUNCTION public.effective_event_phase()
RETURNS public.event_phase
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s record;
BEGIN
  SELECT current_phase, phase_end_at, auto_transition, voting_deployed
  INTO s
  FROM public.site_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RETURN 'PHASE_1_NOMINATION';
  END IF;

  IF s.current_phase IN ('PHASE_3_VOTING', 'PHASE_4_BLIND')
     AND NOT COALESCE(s.voting_deployed, false) THEN
    RETURN 'PHASE_2_SHORTLISTING';
  END IF;

  IF s.auto_transition AND s.phase_end_at IS NOT NULL AND now() >= s.phase_end_at THEN
    RETURN CASE s.current_phase
      WHEN 'PHASE_1_NOMINATION' THEN 'PHASE_2_SHORTLISTING'::public.event_phase
      WHEN 'PHASE_2_SHORTLISTING' THEN 'PHASE_2_SHORTLISTING'::public.event_phase
      WHEN 'PHASE_3_VOTING' THEN 'PHASE_4_BLIND'::public.event_phase
      WHEN 'PHASE_4_BLIND' THEN 'PHASE_5_CEREMONY'::public.event_phase
      ELSE 'PHASE_5_CEREMONY'::public.event_phase
    END;
  END IF;

  RETURN s.current_phase;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_voting_live()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT voting_deployed FROM public.site_settings WHERE id = 1),
    false
  )
  AND public.effective_event_phase() IN ('PHASE_3_VOTING', 'PHASE_4_BLIND');
$$;

-- 6. Updated Row Level Security Policies
DROP POLICY IF EXISTS "official_nominees_public_read_live_phases" ON public.official_nominees;
CREATE POLICY "official_nominees_public_read_live_phases"
  ON public.official_nominees FOR SELECT
  TO anon, authenticated
  USING (
    is_approved = true
    AND eligibility_status = 'ELIGIBLE'
    AND (
      public.is_voting_live()
      OR public.effective_event_phase() = 'PHASE_5_CEREMONY'
    )
  );

DROP POLICY IF EXISTS "daily_vote_tickets_select_own" ON public.daily_vote_tickets;
CREATE POLICY "daily_vote_tickets_select_own"
  ON public.daily_vote_tickets FOR SELECT
  TO authenticated
  USING (
    public.is_verified_member()
    AND voter_discord_id = public.auth_discord_id()
  );

DROP POLICY IF EXISTS "daily_vote_tickets_insert_own_when_voting_live" ON public.daily_vote_tickets;
CREATE POLICY "daily_vote_tickets_insert_own_when_voting_live"
  ON public.daily_vote_tickets FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_verified_member()
    AND voter_discord_id = public.auth_discord_id()
    AND public.is_voting_live()
    AND vote_date = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date
  );

DROP POLICY IF EXISTS "daily_vote_tickets_update_own_when_voting_live" ON public.daily_vote_tickets;
CREATE POLICY "daily_vote_tickets_update_own_when_voting_live"
  ON public.daily_vote_tickets FOR UPDATE
  TO authenticated
  USING (
    public.is_verified_member()
    AND voter_discord_id = public.auth_discord_id()
    AND public.is_voting_live()
    AND vote_date = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date
  )
  WITH CHECK (
    public.is_verified_member()
    AND voter_discord_id = public.auth_discord_id()
    AND public.is_voting_live()
    AND vote_date = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date
  );

DROP POLICY IF EXISTS "votes_insert_own_voting_phases" ON public.votes;
CREATE POLICY "votes_insert_own_voting_phases"
  ON public.votes FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_verified_member()
    AND voter_discord_id = public.auth_discord_id()
    AND public.is_voting_live()
    AND vote_date = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date
    AND EXISTS (
      SELECT 1
      FROM public.official_nominees n
      WHERE n.id = votes.nominee_id
        AND n.category_id = votes.category_id
        AND n.is_approved = true
        AND n.eligibility_status = 'ELIGIBLE'
    )
    AND EXISTS (
      SELECT 1
      FROM public.daily_vote_tickets t
      WHERE t.voter_discord_id = public.auth_discord_id()
        AND t.vote_date = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date
        AND t.used_at IS NULL
    )
  );

DROP POLICY IF EXISTS "daily_ballots_insert_own_voting_phases" ON public.daily_ballots;
CREATE POLICY "daily_ballots_insert_own_voting_phases"
  ON public.daily_ballots FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_verified_member()
    AND voter_discord_id = public.auth_discord_id()
    AND public.is_voting_live()
    AND vote_date = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date
    AND EXISTS (
      SELECT 1
      FROM public.daily_vote_tickets t
      WHERE t.voter_discord_id = public.auth_discord_id()
        AND t.vote_date = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date
    )
  );
