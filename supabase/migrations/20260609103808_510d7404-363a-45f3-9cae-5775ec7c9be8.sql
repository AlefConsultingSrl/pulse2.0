DROP INDEX IF EXISTS public.questionnaires_only_one_active;
CREATE UNIQUE INDEX questionnaires_one_active_per_subset
  ON public.questionnaires (subset_id) WHERE is_active = true;