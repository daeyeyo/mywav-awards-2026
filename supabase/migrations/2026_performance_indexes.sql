-- ============================================================================
-- Migration: Performance Indexes for Nomination Spikes, Member Search,
-- Daily Ticket Claims, and Approved Top 5 Ballot Loads
-- Safe & idempotent for existing Supabase projects.
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_server_members_non_bot_display
  ON public.server_members (display_name)
  WHERE is_bot = false;

CREATE INDEX IF NOT EXISTS idx_official_nominees_approved_cat
  ON public.official_nominees (category_id, sort_order, nomination_count DESC)
  WHERE is_approved = true AND eligibility_status = 'ELIGIBLE';

CREATE INDEX IF NOT EXISTS idx_votes_voter_date
  ON public.votes (voter_discord_id, vote_date);

CREATE INDEX IF NOT EXISTS idx_daily_vote_tickets_date
  ON public.daily_vote_tickets (vote_date);

CREATE INDEX IF NOT EXISTS idx_nominations_category_custom_not_null
  ON public.nominations (category_id, custom_normalized)
  WHERE custom_normalized IS NOT NULL;
