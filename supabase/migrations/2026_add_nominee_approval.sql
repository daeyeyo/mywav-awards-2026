-- ============================================================================
-- Migration: Add explicit Admin Approval Gate (is_approved) to official_nominees
-- Safe & idempotent for existing Supabase projects.
-- ============================================================================

ALTER TABLE public.official_nominees
  ADD COLUMN IF NOT EXISTS is_approved boolean NOT NULL DEFAULT false;

-- Update RLS policy so only admin-approved finalists are visible in live voting/ceremony
DROP POLICY IF EXISTS "official_nominees_public_read_live_phases" ON public.official_nominees;
CREATE POLICY "official_nominees_public_read_live_phases"
  ON public.official_nominees FOR SELECT
  TO anon, authenticated
  USING (
    is_approved = true
    AND public.effective_event_phase() IN ('PHASE_3_VOTING', 'PHASE_4_BLIND', 'PHASE_5_CEREMONY')
  );
