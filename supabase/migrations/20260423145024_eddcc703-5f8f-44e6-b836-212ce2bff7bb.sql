-- Rimuovi la policy SELECT pubblica sulla tabella base (non serve più)
DROP POLICY IF EXISTS "Anon can read app_id via public view" ON public.onesignal_config;

-- Ricrea la view SENZA security_invoker, così usa i permessi del proprietario
-- e bypassa RLS della tabella base. Espone comunque solo app_id.
DROP VIEW IF EXISTS public.onesignal_public_config;

CREATE VIEW public.onesignal_public_config AS
SELECT app_id
FROM public.onesignal_config
WHERE app_id IS NOT NULL
ORDER BY created_at DESC
LIMIT 1;

GRANT SELECT ON public.onesignal_public_config TO anon, authenticated;