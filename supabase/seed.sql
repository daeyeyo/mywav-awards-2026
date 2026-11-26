-- ============================================================================
-- MYWAV Awards 2026 - Idempotent Seed Data (24 Categories + Initial Settings)
-- ============================================================================

INSERT INTO public.site_settings (
  id,
  current_phase,
  phase_end_at,
  auto_transition,
  show_live_percentages,
  ceremony_title,
  announcement_banner
)
VALUES (
  1,
  'PHASE_1_NOMINATION',
  (now() + interval '7 days'),
  false,
  true,
  'MYWAV Awards 2026',
  'Welcome to MYWAV Awards 2026 — Celebrating Malaysia''s tripleS WAV Community!'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.categories (slug, name, description, tier, category_type, sort_order)
VALUES
  -- TIER 1: SPECIAL & COMMUNITY AWARDS
  ('best-rookie-new-wav', 'Best Rookie / New WAV of the Year', 'Joined MYWAV in 2026', 'TIER_1', 'MEMBER', 1),
  ('best-duo', 'Best Duo of the Year', 'Two members with iconic chemistry', 'TIER_1', 'DUO', 2),
  ('funniest-member', 'Funniest Member of the Year', 'The undisputed comedy backbone of MYWAV', 'TIER_1', 'MEMBER', 3),
  ('whale-of-the-year', 'Whale of the Year', 'Biggest Objekt/album/merch collector', 'TIER_1', 'MEMBER', 4),
  ('most-delulu-member', 'Most Delulu Member of the Year', 'Most iconic headcanons and unhinged theories', 'TIER_1', 'MEMBER', 5),
  ('night-owl', 'Night Owl of the Year', 'Still wide awake in chat past 3AM MYT', 'TIER_1', 'MEMBER', 6),
  ('best-editor', 'Best Editor of the Year', 'Finest edits, memes, clips, and visuals in MYWAV', 'TIER_1', 'MEMBER', 7),
  ('lurker-of-the-year', 'Lurker of the Year', 'Always watching, rarely typing, forever present', 'TIER_1', 'MEMBER', 8),

  -- TIER 2: MYWAV BONSANG AWARDS
  ('mywav-bot', 'MYWAV Bot of the Year', 'MVP Discord bot powering the server', 'TIER_2', 'CUSTOM', 9),
  ('mywav-game', 'MYWAV Game of the Year', 'The game that united MYWAV in 2026', 'TIER_2', 'CUSTOM', 10),
  ('mywav-haus', 'MYWAV Haus of the Year', 'Most iconic Haus / channel / sub-community', 'TIER_2', 'CUSTOM', 11),
  ('mywav-vc', 'MYWAV VC of the Year', 'Unforgettable voice channel session or chaos', 'TIER_2', 'CUSTOM', 12),
  ('mywav-pc-gamer', 'MYWAV PC Gamer of the Year', 'Top mouse-and-keyboard warrior in MYWAV', 'TIER_2', 'MEMBER', 13),
  ('mywav-mobile-gamer', 'MYWAV Mobile Gamer of the Year', 'Carrying lobbies from mobile', 'TIER_2', 'MEMBER', 14),
  ('mywav-motm-title', 'MYWAV MOTM Title of the Year', 'Most legendary Member of the Month title', 'TIER_2', 'CUSTOM', 15),
  ('mywav-giveaway-game', 'MYWAV Giveaway Game of the Year', 'Best giveaway / event game hosted in MYWAV', 'TIER_2', 'CUSTOM', 16),
  ('mywav-weekly-event', 'MYWAV Weekly Event of the Year', 'Favourite recurring community event', 'TIER_2', 'CUSTOM', 17),

  -- TIER 3: MYWAV DAESANG AWARDS
  ('mywav-manager', 'MYWAV Manager of the Year', 'Staff / mod / organizer keeping MYWAV thriving', 'TIER_3', 'MEMBER', 18),
  ('mywav-yapper', 'MYWAV Yapper of the Year', 'Top contributor keeping every channel alive', 'TIER_3', 'MEMBER', 19),
  ('mywav-real-gamer', 'MYWAV Real Gamer of the Year', 'Pure skill across every lobby and genre', 'TIER_3', 'MEMBER', 20),
  ('mywav-fangirl', 'MYWAV Fangirl of the Year', 'Peak dedication, hype, and love for tripleS', 'TIER_3', 'MEMBER', 21),
  ('mywav-fanboy', 'MYWAV Fanboy of the Year', 'Unmatched energy, support, and stanning for tripleS', 'TIER_3', 'MEMBER', 22),
  ('wav-of-the-year', 'WAV of the Year', 'Embodies the true spirit of a Malaysian WAV', 'TIER_3', 'MEMBER', 23),
  ('mywav-member-of-the-year', 'MYWAV: MEMBER OF THE YEAR', 'The ultimate Grand Daesang of MYWAV 2026', 'TIER_3', 'MEMBER', 24)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  tier = EXCLUDED.tier,
  category_type = EXCLUDED.category_type,
  sort_order = EXCLUDED.sort_order;
