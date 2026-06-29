CREATE TABLE public.subset_subscribers (
  user_code text PRIMARY KEY,
  subset_id uuid NOT NULL REFERENCES public.subsets(id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.subset_subscribers TO anon;
GRANT SELECT, INSERT, UPDATE ON public.subset_subscribers TO authenticated;
GRANT ALL ON public.subset_subscribers TO service_role;

ALTER TABLE public.subset_subscribers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone can read subscribers"
  ON public.subset_subscribers FOR SELECT
  USING (true);

CREATE POLICY "anyone can insert subscriber"
  ON public.subset_subscribers FOR INSERT
  WITH CHECK (true);

CREATE POLICY "anyone can update subscriber"
  ON public.subset_subscribers FOR UPDATE
  USING (true) WITH CHECK (true);

CREATE INDEX subset_subscribers_subset_idx ON public.subset_subscribers(subset_id);