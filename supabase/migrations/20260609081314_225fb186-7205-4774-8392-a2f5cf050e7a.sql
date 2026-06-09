
CREATE TABLE public.admin_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('super','sub')),
  subset_id uuid REFERENCES public.subsets(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'super' AND subset_id IS NULL) OR (role = 'sub' AND subset_id IS NOT NULL))
);

CREATE INDEX admin_members_subset_id_idx ON public.admin_members(subset_id);

GRANT SELECT ON public.admin_members TO authenticated;
GRANT ALL ON public.admin_members TO service_role;

ALTER TABLE public.admin_members ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_super_admin(_uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.admin_members WHERE user_id = _uid AND role = 'super');
$$;

CREATE POLICY "admin_members self read" ON public.admin_members
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_super_admin(auth.uid()));
