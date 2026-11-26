-- ============================================================================
-- Migration: Equal-Weight Multi-Nominations (up to 3 per category, 2 for DUO)
-- Safe & idempotent for existing Supabase projects.
-- ============================================================================

ALTER TABLE public.nominations
  DROP CONSTRAINT IF EXISTS uq_nomination_per_user_category;

CREATE INDEX IF NOT EXISTS idx_nominations_user_category
  ON public.nominations (nominator_discord_id, category_id);

-- Prevent exact duplicate picks by the same user within the same category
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
