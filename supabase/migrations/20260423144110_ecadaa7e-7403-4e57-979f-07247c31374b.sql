-- Estensioni
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Pianifica il tick ogni 10 minuti.
-- Rimuove un eventuale job precedente con lo stesso nome (idempotente).
DO $$
BEGIN
  PERFORM cron.unschedule('pulse-notification-tick')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pulse-notification-tick');
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

SELECT cron.schedule(
  'pulse-notification-tick',
  '*/10 * * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://njnmfoqwydghxkdsobnk.supabase.co/functions/v1/cron-tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5qbm1mb3F3eWRnaHhrZHNvYm5rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY5NDU0MjIsImV4cCI6MjA5MjUyMTQyMn0.G-QAPWSQsZWyp4Pw155VeSinP4wW-e24qqJRCCcs210'
    ),
    body := '{}'::jsonb
  );
  $cron$
);

-- RPC: stato del cron (true = attivo).
CREATE OR REPLACE FUNCTION public.pulse_cron_is_active()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, cron
AS $$
  SELECT COALESCE(
    (SELECT active FROM cron.job WHERE jobname = 'pulse-notification-tick' LIMIT 1),
    false
  );
$$;

-- RPC: attiva il cron.
CREATE OR REPLACE FUNCTION public.pulse_cron_enable()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, cron
AS $$
  UPDATE cron.job SET active = true WHERE jobname = 'pulse-notification-tick';
$$;

-- RPC: disattiva il cron (mette in pausa senza cancellare).
CREATE OR REPLACE FUNCTION public.pulse_cron_disable()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, cron
AS $$
  UPDATE cron.job SET active = false WHERE jobname = 'pulse-notification-tick';
$$;

-- Permessi: solo authenticated può chiamare (admin per design).
REVOKE ALL ON FUNCTION public.pulse_cron_is_active() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pulse_cron_enable() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pulse_cron_disable() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pulse_cron_is_active() TO authenticated;
GRANT EXECUTE ON FUNCTION public.pulse_cron_enable() TO authenticated;
GRANT EXECUTE ON FUNCTION public.pulse_cron_disable() TO authenticated;
