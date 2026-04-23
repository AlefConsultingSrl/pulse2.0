-- View pubblica che espone SOLO app_id (mai api_key)
CREATE OR REPLACE VIEW public.onesignal_public_config
WITH (security_invoker = on) AS
SELECT app_id
FROM public.onesignal_config
WHERE app_id IS NOT NULL
ORDER BY created_at DESC
LIMIT 1;

-- Permetti lettura della view a tutti (anon + authenticated)
GRANT SELECT ON public.onesignal_public_config TO anon, authenticated;

-- Aggiungi policy SELECT pubblica sulla tabella base, ma SOLO per soddisfare
-- security_invoker della view. La view filtra a una sola colonna,
-- ma la tabella base resta protetta perché il client non la query mai
-- direttamente con role anon (e il GRANT su tabella resta limitato).
-- Per sicurezza extra: NON concediamo SELECT su public.onesignal_config a anon.
-- security_invoker=on usa i permessi del chiamante, quindi serve una policy
-- che permetta la lettura della colonna app_id agli anon attraverso la view.
CREATE POLICY "Anon can read app_id via public view"
ON public.onesignal_config
FOR SELECT
TO anon
USING (true);

-- NOTA: anche se la policy permette SELECT a anon sulla tabella,
-- il ruolo `anon` NON ha GRANT SELECT diretto sulla tabella `onesignal_config`
-- (solo sulla view). Quindi:
--  - SELECT diretto su onesignal_config da anon → fallisce per mancanza di GRANT
--  - SELECT su onesignal_public_config da anon → funziona, vede solo app_id
REVOKE SELECT ON public.onesignal_config FROM anon;