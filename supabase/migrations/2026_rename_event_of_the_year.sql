UPDATE public.categories
SET
  name = 'MYWAV Event of the Year',
  description = 'Favourite MYWAV community event of 2026'
WHERE slug IN ('mywav-weekly-event', 'mywav-event', 'mywav-event-of-the-year')
   OR lower(name) LIKE '%weekly event%';
