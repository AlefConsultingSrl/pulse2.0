-- Empty Pulse domain tables on the shared Alta Studio database.
-- Spaces stay in platform.tenants. public.subsets mirrors a tenant id so existing FKs hold.
-- No legacy questionnaires are copied.

CREATE TABLE IF NOT EXISTS public.subsets (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.questionnaires (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  subset_id uuid NOT NULL REFERENCES public.subsets (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.feedback_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_code text NOT NULL,
  questionnaire_id uuid NOT NULL REFERENCES public.questionnaires (id) ON DELETE CASCADE,
  answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  subset_id uuid NOT NULL REFERENCES public.subsets (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.notification_schedule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  frequency_per_week integer NOT NULL DEFAULT 2,
  time_window_start time NOT NULL DEFAULT '09:00',
  time_window_end time NOT NULL DEFAULT '18:00',
  active_days jsonb NOT NULL DEFAULT '["monday","tuesday","wednesday","thursday","friday"]'::jsonb,
  last_sent_at timestamptz,
  next_scheduled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  notification_title text NOT NULL DEFAULT 'Pulse',
  notification_message text NOT NULL DEFAULT 'È il momento del tuo check-in Pulse. Ci vogliono 2 minuti.',
  subset_id uuid NOT NULL REFERENCES public.subsets (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.notification_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sent_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL CHECK (status IN ('success', 'failed')),
  onesignal_response jsonb
);

CREATE TABLE IF NOT EXISTS public.onesignal_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id text,
  api_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.subset_subscribers (
  user_code text PRIMARY KEY,
  subset_id uuid NOT NULL REFERENCES public.subsets (id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS questionnaires_one_active_per_subset
  ON public.questionnaires (subset_id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_questionnaires_subset ON public.questionnaires (subset_id);
CREATE INDEX IF NOT EXISTS feedback_responses_user_code_idx ON public.feedback_responses (user_code);
CREATE INDEX IF NOT EXISTS feedback_responses_questionnaire_idx ON public.feedback_responses (questionnaire_id);
CREATE INDEX IF NOT EXISTS idx_feedback_responses_subset ON public.feedback_responses (subset_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_schedule_subset_unique ON public.notification_schedule (subset_id);
CREATE INDEX IF NOT EXISTS idx_notification_log_sent_at ON public.notification_log (sent_at DESC);
CREATE INDEX IF NOT EXISTS subset_subscribers_subset_idx ON public.subset_subscribers (subset_id);

ALTER TABLE public.subsets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questionnaires ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.onesignal_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subset_subscribers ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.subsets TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subsets TO authenticated;
GRANT ALL ON public.subsets TO service_role;

GRANT SELECT ON public.questionnaires TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.questionnaires TO authenticated;
GRANT ALL ON public.questionnaires TO service_role;

GRANT INSERT ON public.feedback_responses TO anon;
GRANT SELECT, INSERT, DELETE ON public.feedback_responses TO authenticated;
GRANT ALL ON public.feedback_responses TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notification_schedule TO authenticated;
GRANT ALL ON public.notification_schedule TO service_role;

GRANT SELECT, INSERT ON public.notification_log TO authenticated;
GRANT ALL ON public.notification_log TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.onesignal_config TO authenticated;
GRANT ALL ON public.onesignal_config TO service_role;

GRANT SELECT, INSERT, UPDATE ON public.subset_subscribers TO anon, authenticated;
GRANT ALL ON public.subset_subscribers TO service_role;

DROP POLICY IF EXISTS "Anyone can read subsets" ON public.subsets;
CREATE POLICY "Anyone can read subsets" ON public.subsets
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated can insert subsets" ON public.subsets;
CREATE POLICY "Authenticated can insert subsets" ON public.subsets
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated can update subsets" ON public.subsets;
CREATE POLICY "Authenticated can update subsets" ON public.subsets
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Service role manages subsets" ON public.subsets;
CREATE POLICY "Service role manages subsets" ON public.subsets
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Anyone can read active questionnaire" ON public.questionnaires;
CREATE POLICY "Anyone can read active questionnaire" ON public.questionnaires
  FOR SELECT TO anon USING (is_active = true);

DROP POLICY IF EXISTS "Authenticated can read all questionnaires" ON public.questionnaires;
CREATE POLICY "Authenticated can read all questionnaires" ON public.questionnaires
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated can insert questionnaires" ON public.questionnaires;
CREATE POLICY "Authenticated can insert questionnaires" ON public.questionnaires
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated can update questionnaires" ON public.questionnaires;
CREATE POLICY "Authenticated can update questionnaires" ON public.questionnaires
  FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated can delete questionnaires" ON public.questionnaires;
CREATE POLICY "Authenticated can delete questionnaires" ON public.questionnaires
  FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "Anyone can submit feedback" ON public.feedback_responses;
CREATE POLICY "Anyone can submit feedback" ON public.feedback_responses
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated can read all feedback" ON public.feedback_responses;
CREATE POLICY "Authenticated can read all feedback" ON public.feedback_responses
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated can delete feedback" ON public.feedback_responses;
CREATE POLICY "Authenticated can delete feedback" ON public.feedback_responses
  FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated can manage schedule" ON public.notification_schedule;
CREATE POLICY "Authenticated can manage schedule" ON public.notification_schedule
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated can read notification log" ON public.notification_log;
CREATE POLICY "Authenticated can read notification log" ON public.notification_log
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated can insert notification log" ON public.notification_log;
CREATE POLICY "Authenticated can insert notification log" ON public.notification_log
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated can manage onesignal config" ON public.onesignal_config;
CREATE POLICY "Authenticated can manage onesignal config" ON public.onesignal_config
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anyone can read subscribers" ON public.subset_subscribers;
CREATE POLICY "anyone can read subscribers" ON public.subset_subscribers
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "anyone can insert subscriber" ON public.subset_subscribers;
CREATE POLICY "anyone can insert subscriber" ON public.subset_subscribers
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "anyone can update subscriber" ON public.subset_subscribers;
CREATE POLICY "anyone can update subscriber" ON public.subset_subscribers
  FOR UPDATE USING (true) WITH CHECK (true);

DROP VIEW IF EXISTS public.onesignal_public_config;
CREATE VIEW public.onesignal_public_config AS
SELECT app_id
FROM public.onesignal_config
WHERE app_id IS NOT NULL
ORDER BY created_at DESC
LIMIT 1;

GRANT SELECT ON public.onesignal_public_config TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
