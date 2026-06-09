
-- 1. Subsets table
CREATE TABLE public.subsets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.subsets TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subsets TO authenticated;
GRANT ALL ON public.subsets TO service_role;

ALTER TABLE public.subsets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read subsets" ON public.subsets FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Authenticated can insert subsets" ON public.subsets FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated can update subsets" ON public.subsets FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated can delete subsets" ON public.subsets FOR DELETE TO authenticated USING (true);

-- 2. Seed legacy subset and capture id
INSERT INTO public.subsets (code, name) VALUES ('LEGACY', 'Legacy');

-- 3. Add subset_id columns (nullable first, backfill, then NOT NULL)
ALTER TABLE public.questionnaires ADD COLUMN subset_id uuid REFERENCES public.subsets(id) ON DELETE CASCADE;
ALTER TABLE public.notification_schedule ADD COLUMN subset_id uuid REFERENCES public.subsets(id) ON DELETE CASCADE;
ALTER TABLE public.feedback_responses ADD COLUMN subset_id uuid REFERENCES public.subsets(id) ON DELETE CASCADE;

UPDATE public.questionnaires SET subset_id = (SELECT id FROM public.subsets WHERE code = 'LEGACY') WHERE subset_id IS NULL;
UPDATE public.notification_schedule SET subset_id = (SELECT id FROM public.subsets WHERE code = 'LEGACY') WHERE subset_id IS NULL;
UPDATE public.feedback_responses SET subset_id = (SELECT id FROM public.subsets WHERE code = 'LEGACY') WHERE subset_id IS NULL;

ALTER TABLE public.questionnaires ALTER COLUMN subset_id SET NOT NULL;
ALTER TABLE public.notification_schedule ALTER COLUMN subset_id SET NOT NULL;
ALTER TABLE public.feedback_responses ALTER COLUMN subset_id SET NOT NULL;

CREATE INDEX idx_questionnaires_subset ON public.questionnaires(subset_id);
CREATE INDEX idx_notification_schedule_subset ON public.notification_schedule(subset_id);
CREATE INDEX idx_feedback_responses_subset ON public.feedback_responses(subset_id);

-- Ensure one schedule per subset
CREATE UNIQUE INDEX idx_notification_schedule_subset_unique ON public.notification_schedule(subset_id);
