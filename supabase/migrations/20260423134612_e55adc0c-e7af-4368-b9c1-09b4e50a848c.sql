
-- QUESTIONNAIRES
CREATE TABLE public.questionnaires (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT false,
  questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Garantisce un solo questionario attivo
CREATE UNIQUE INDEX questionnaires_only_one_active
  ON public.questionnaires (is_active) WHERE is_active = true;

ALTER TABLE public.questionnaires ENABLE ROW LEVEL SECURITY;

-- Lettura pubblica del questionario attivo (utenti anonimi)
CREATE POLICY "Anyone can read active questionnaire"
  ON public.questionnaires FOR SELECT
  USING (is_active = true);

-- Admin (autenticati) gestione completa
CREATE POLICY "Authenticated can read all questionnaires"
  ON public.questionnaires FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated can insert questionnaires"
  ON public.questionnaires FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated can update questionnaires"
  ON public.questionnaires FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Authenticated can delete questionnaires"
  ON public.questionnaires FOR DELETE TO authenticated USING (true);

-- FEEDBACK_RESPONSES
CREATE TABLE public.feedback_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_code TEXT NOT NULL,
  questionnaire_id UUID NOT NULL REFERENCES public.questionnaires(id) ON DELETE CASCADE,
  answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX feedback_responses_user_code_idx ON public.feedback_responses (user_code);
CREATE INDEX feedback_responses_questionnaire_idx ON public.feedback_responses (questionnaire_id);

ALTER TABLE public.feedback_responses ENABLE ROW LEVEL SECURITY;

-- Chiunque (anche anon) può inviare un feedback
CREATE POLICY "Anyone can submit feedback"
  ON public.feedback_responses FOR INSERT
  WITH CHECK (true);

-- Solo admin (autenticati) può leggere tutti i feedback
CREATE POLICY "Authenticated can read all feedback"
  ON public.feedback_responses FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated can delete feedback"
  ON public.feedback_responses FOR DELETE TO authenticated USING (true);

-- NOTIFICATION_SCHEDULE
CREATE TABLE public.notification_schedule (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  frequency_per_week INTEGER NOT NULL DEFAULT 2,
  time_window_start TIME NOT NULL DEFAULT '09:00',
  time_window_end TIME NOT NULL DEFAULT '18:00',
  active_days JSONB NOT NULL DEFAULT '["monday","tuesday","wednesday","thursday","friday"]'::jsonb,
  last_sent_at TIMESTAMPTZ,
  next_scheduled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.notification_schedule ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can manage schedule"
  ON public.notification_schedule FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- ONESIGNAL_CONFIG
CREATE TABLE public.onesignal_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id TEXT,
  api_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.onesignal_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can manage onesignal config"
  ON public.onesignal_config FOR ALL TO authenticated
  USING (true) WITH CHECK (true);
