-- ============================================================================
-- MYWAV Awards 2026 - Complete PostgreSQL Schema & Row Level Security (RLS)
-- Timezone standard: Asia/Kuala_Lumpur (UTC+8)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. ENUMS
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.event_phase AS ENUM (
    'PHASE_1_NOMINATION',
    'PHASE_2_SHORTLISTING',
    'PHASE_3_VOTING',
    'PHASE_4_BLIND',
    'PHASE_5_CEREMONY'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.category_type AS ENUM (
    'MEMBER',
    'DUO',
    'CUSTOM'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.category_tier AS ENUM (
    'TIER_1',
    'TIER_2',
    'TIER_3'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 2. TABLES
-- ----------------------------------------------------------------------------

-- Global Event State (Singleton Row id = 1)
CREATE TABLE IF NOT EXISTS public.site_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  current_phase public.event_phase NOT NULL DEFAULT 'PHASE_1_NOMINATION',
  phase_end_at timestamptz NULL,
  auto_transition boolean NOT NULL DEFAULT false,
  voting_deployed boolean NOT NULL DEFAULT false,
  voting_deployed_at timestamptz NULL,
  voting_deployed_by text NULL,
  show_live_percentages boolean NOT NULL DEFAULT true,
  ceremony_title text NOT NULL DEFAULT 'MYWAV Awards 2026',
  announcement_banner text NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 24 Award Categories
CREATE TABLE IF NOT EXISTS public.categories (
  id serial PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  tier public.category_tier NOT NULL,
  category_type public.category_type NOT NULL,
  sort_order integer NOT NULL UNIQUE
);

-- Synced MYWAV Discord Server Members
CREATE TABLE IF NOT EXISTS public.server_members (
  discord_id text PRIMARY KEY,
  username text NOT NULL,
  display_name text NOT NULL,
  avatar_url text NULL,
  joined_year integer NULL,
  is_bot boolean NOT NULL DEFAULT false,
  synced_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_server_members_username_lower
  ON public.server_members (lower(username));
CREATE INDEX IF NOT EXISTS idx_server_members_display_name_lower
  ON public.server_members (lower(display_name));
CREATE INDEX IF NOT EXISTS idx_server_members_non_bot_display
  ON public.server_members (display_name)
  WHERE is_bot = false;

-- Phase 1 User Nominations
CREATE TABLE IF NOT EXISTS public.nominations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id integer NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  nominator_discord_id text NOT NULL REFERENCES public.server_members(discord_id) ON DELETE CASCADE,
  target_discord_id text NULL REFERENCES public.server_members(discord_id) ON DELETE CASCADE,
  duo_member_1_id text NULL REFERENCES public.server_members(discord_id) ON DELETE CASCADE,
  duo_member_2_id text NULL REFERENCES public.server_members(discord_id) ON DELETE CASCADE,
  duo_pair_key text NULL,
  custom_value text NULL,
  custom_normalized text NULL,
  reason text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_duo_distinct CHECK (
    duo_member_1_id IS NULL OR duo_member_2_id IS NULL OR duo_member_1_id <> duo_member_2_id
  )
);

CREATE INDEX IF NOT EXISTS idx_nominations_user_category
  ON public.nominations (nominator_discord_id, category_id);
CREATE INDEX IF NOT EXISTS idx_nominations_category_target
  ON public.nominations (category_id, target_discord_id);
CREATE INDEX IF NOT EXISTS idx_nominations_category_duo
  ON public.nominations (category_id, duo_pair_key);
CREATE INDEX IF NOT EXISTS idx_nominations_category_custom
  ON public.nominations (category_id, custom_normalized);
CREATE INDEX IF NOT EXISTS idx_nominations_category_custom_not_null
  ON public.nominations (category_id, custom_normalized)
  WHERE custom_normalized IS NOT NULL;

-- Prevent duplicate targets per user within the same category
CREATE UNIQUE INDEX IF NOT EXISTS uq_nominations_user_category_member
  ON public.nominations (category_id, nominator_discord_id, target_discord_id)
  WHERE target_discord_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_nominations_user_category_duo
  ON public.nominations (category_id, nominator_discord_id, duo_pair_key)
  WHERE duo_pair_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_nominations_user_category_custom
  ON public.nominations (category_id, nominator_discord_id, custom_normalized)
  WHERE custom_normalized IS NOT NULL;

-- Enforce per-category slot limits (max 2 for DUO, max 3 for MEMBER / CUSTOM)
CREATE OR REPLACE FUNCTION public.enforce_nomination_slot_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  cat_type public.category_type;
  max_slots integer;
  current_count integer;
BEGIN
  SELECT category_type INTO cat_type
  FROM public.categories
  WHERE id = NEW.category_id;

  max_slots := CASE WHEN cat_type = 'DUO' THEN 2 ELSE 3 END;

  SELECT count(*) INTO current_count
  FROM public.nominations
  WHERE category_id = NEW.category_id
    AND nominator_discord_id = NEW.nominator_discord_id;

  IF current_count >= max_slots THEN
    RAISE EXCEPTION 'Maximum % nominations reached for this category.', max_slots
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_nomination_slot_limit ON public.nominations;
CREATE TRIGGER trg_enforce_nomination_slot_limit
  BEFORE INSERT ON public.nominations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_nomination_slot_limit();

-- Phase 2 -> Phase 3/4/5 Official Shortlisted Nominees
CREATE TABLE IF NOT EXISTS public.official_nominees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id integer NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  nominee_type public.category_type NOT NULL,
  target_discord_id text NULL REFERENCES public.server_members(discord_id) ON DELETE SET NULL,
  duo_member_1_id text NULL REFERENCES public.server_members(discord_id) ON DELETE SET NULL,
  duo_member_2_id text NULL REFERENCES public.server_members(discord_id) ON DELETE SET NULL,
  duo_pair_key text NULL,
  display_name text NOT NULL,
  subtitle text NULL,
  avatar_url text NULL,
  secondary_avatar_url text NULL,
  campaign_quote text NULL,
  nomination_count integer NOT NULL DEFAULT 0,
  sort_order integer NOT NULL DEFAULT 0,
  is_approved boolean NOT NULL DEFAULT false,
  eligibility_status text NOT NULL DEFAULT 'ELIGIBLE'
    CHECK (eligibility_status IN ('ELIGIBLE', 'INELIGIBLE')),
  eligibility_note text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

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

-- Admin Nomination Reviews (per-candidate eligibility tracking)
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

CREATE UNIQUE INDEX IF NOT EXISTS uq_official_nominees_member
  ON public.official_nominees (category_id, target_discord_id)
  WHERE target_discord_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_official_nominees_duo
  ON public.official_nominees (category_id, duo_pair_key)
  WHERE duo_pair_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_official_nominees_custom
  ON public.official_nominees (category_id, lower(display_name))
  WHERE nominee_type = 'CUSTOM';

CREATE INDEX IF NOT EXISTS idx_official_nominees_approved_cat
  ON public.official_nominees (category_id, sort_order, nomination_count DESC)
  WHERE is_approved = true AND eligibility_status = 'ELIGIBLE';

-- Phase 3 & 4 Daily Votes (Malaysia Time YYYY-MM-DD)
CREATE TABLE IF NOT EXISTS public.votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id integer NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  nominee_id uuid NOT NULL REFERENCES public.official_nominees(id) ON DELETE CASCADE,
  voter_discord_id text NOT NULL REFERENCES public.server_members(discord_id) ON DELETE CASCADE,
  vote_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_vote_per_day_category UNIQUE (voter_discord_id, category_id, vote_date)
);

CREATE INDEX IF NOT EXISTS idx_votes_category_nominee
  ON public.votes (category_id, nominee_id);
CREATE INDEX IF NOT EXISTS idx_votes_voter_date
  ON public.votes (voter_discord_id, vote_date);

-- Daily Ballot Summary & Proof-of-Vote Receipt Metadata
CREATE TABLE IF NOT EXISTS public.daily_ballots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  voter_discord_id text NOT NULL REFERENCES public.server_members(discord_id) ON DELETE CASCADE,
  vote_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
  categories_voted integer NOT NULL DEFAULT 0,
  receipt_code text NOT NULL,
  ticket_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_daily_ballot_per_day UNIQUE (voter_discord_id, vote_date)
);

-- Daily Vote Tickets (1 per verified user per MYT day, active only while voting is deployed & open)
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
CREATE INDEX IF NOT EXISTS idx_daily_vote_tickets_date
  ON public.daily_vote_tickets (vote_date);

DO $$ BEGIN
  ALTER TABLE public.daily_ballots
    ADD CONSTRAINT fk_daily_ballots_ticket
    FOREIGN KEY (ticket_id) REFERENCES public.daily_vote_tickets(id) ON DELETE SET NULL;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 3. UPDATED_AT TRIGGERS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_site_settings_updated_at ON public.site_settings;
CREATE TRIGGER trg_site_settings_updated_at
  BEFORE UPDATE ON public.site_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_nominations_updated_at ON public.nominations;
CREATE TRIGGER trg_nominations_updated_at
  BEFORE UPDATE ON public.nominations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_official_nominees_updated_at ON public.official_nominees;
CREATE TRIGGER trg_official_nominees_updated_at
  BEFORE UPDATE ON public.official_nominees
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_nomination_reviews_updated_at ON public.nomination_reviews;
CREATE TRIGGER trg_nomination_reviews_updated_at
  BEFORE UPDATE ON public.nomination_reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. SECURITY HELPER FUNCTIONS FOR RLS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auth_discord_id()
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    auth.jwt() -> 'user_metadata' ->> 'provider_id',
    auth.jwt() -> 'user_metadata' ->> 'sub',
    NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_verified_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.server_members
    WHERE discord_id = public.auth_discord_id()
      AND is_bot = false
  );
$$;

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

-- ----------------------------------------------------------------------------
-- 5. ENABLE ROW LEVEL SECURITY & POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.server_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nominations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.official_nominees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nomination_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_ballots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_vote_tickets ENABLE ROW LEVEL SECURITY;

-- site_settings: public read-only (mutations via Service Role in Admin API)
DROP POLICY IF EXISTS "site_settings_public_read" ON public.site_settings;
CREATE POLICY "site_settings_public_read"
  ON public.site_settings FOR SELECT
  TO anon, authenticated
  USING (true);

-- categories: public read-only
DROP POLICY IF EXISTS "categories_public_read" ON public.categories;
CREATE POLICY "categories_public_read"
  ON public.categories FOR SELECT
  TO anon, authenticated
  USING (true);

-- server_members: authenticated users can read directory and self-register on Discord login
DROP POLICY IF EXISTS "server_members_authenticated_read" ON public.server_members;
CREATE POLICY "server_members_authenticated_read"
  ON public.server_members FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "server_members_self_insert" ON public.server_members;
CREATE POLICY "server_members_self_insert"
  ON public.server_members FOR INSERT
  TO authenticated
  WITH CHECK (
    discord_id = public.auth_discord_id()
    AND is_bot = false
  );

-- nominations: verified members can view/manage ONLY their own rows during Phase 1
DROP POLICY IF EXISTS "nominations_select_own" ON public.nominations;
CREATE POLICY "nominations_select_own"
  ON public.nominations FOR SELECT
  TO authenticated
  USING (
    public.is_verified_member()
    AND nominator_discord_id = public.auth_discord_id()
  );

DROP POLICY IF EXISTS "nominations_insert_own_phase1" ON public.nominations;
CREATE POLICY "nominations_insert_own_phase1"
  ON public.nominations FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_verified_member()
    AND nominator_discord_id = public.auth_discord_id()
    AND public.effective_event_phase() = 'PHASE_1_NOMINATION'
  );

DROP POLICY IF EXISTS "nominations_update_own_phase1" ON public.nominations;
CREATE POLICY "nominations_update_own_phase1"
  ON public.nominations FOR UPDATE
  TO authenticated
  USING (
    public.is_verified_member()
    AND nominator_discord_id = public.auth_discord_id()
    AND public.effective_event_phase() = 'PHASE_1_NOMINATION'
  )
  WITH CHECK (
    public.is_verified_member()
    AND nominator_discord_id = public.auth_discord_id()
    AND public.effective_event_phase() = 'PHASE_1_NOMINATION'
  );

DROP POLICY IF EXISTS "nominations_delete_own_phase1" ON public.nominations;
CREATE POLICY "nominations_delete_own_phase1"
  ON public.nominations FOR DELETE
  TO authenticated
  USING (
    public.is_verified_member()
    AND nominator_discord_id = public.auth_discord_id()
    AND public.effective_event_phase() = 'PHASE_1_NOMINATION'
  );

-- official_nominees: public read ONLY once Voting is deployed/Ceremony starts AND nominee is eligible + admin-approved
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

-- daily_vote_tickets: verified members can read/claim ONLY their own daily ticket when voting is live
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

-- votes: verified members can read ONLY their own votes & insert ONLY on today (UTC+8) when voting is live and ticket is claimed
DROP POLICY IF EXISTS "votes_select_own" ON public.votes;
CREATE POLICY "votes_select_own"
  ON public.votes FOR SELECT
  TO authenticated
  USING (
    public.is_verified_member()
    AND voter_discord_id = public.auth_discord_id()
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

-- daily_ballots: verified members can read/insert ONLY their own ballot records when voting is live and ticket is claimed
DROP POLICY IF EXISTS "daily_ballots_select_own" ON public.daily_ballots;
CREATE POLICY "daily_ballots_select_own"
  ON public.daily_ballots FOR SELECT
  TO authenticated
  USING (
    public.is_verified_member()
    AND voter_discord_id = public.auth_discord_id()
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
