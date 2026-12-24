-- ============================================================================
-- MYWAV Awards 2026 - Live Winner Speech Stage Session
-- Singleton row (id = 1) storing rotating room token and host stage state.
-- Accessed strictly via server-side service role API routes (no public RLS).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.speech_stage_session (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  room_id text NOT NULL,
  active_category text NOT NULL DEFAULT '',
  winner_name text NOT NULL DEFAULT '',
  is_locked boolean NOT NULL DEFAULT false,
  clear_signal integer NOT NULL DEFAULT 0,
  updated_by text NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.speech_stage_session ENABLE ROW LEVEL SECURITY;

-- Intentionally no anon/authenticated policies so room_id cannot be read via PostgREST.

INSERT INTO public.speech_stage_session (
  id,
  room_id,
  active_category,
  winner_name,
  is_locked,
  clear_signal
)
VALUES (
  1,
  substring(replace(gen_random_uuid()::text, '-', '') from 1 for 12),
  '',
  '',
  false,
  0
)
ON CONFLICT (id) DO NOTHING;
