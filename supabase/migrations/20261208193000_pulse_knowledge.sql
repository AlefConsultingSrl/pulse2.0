-- Pulse check-ins join the same knowledge catalog as Cypher, Glue, and Accadem-ia.
-- One report per space. The body is rebuilt from feedback_responses.

BEGIN;

CREATE FUNCTION public.pulse_feedback_text(target uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(string_agg(block, E'\n\n────────────────────────────────────────\n\n' ORDER BY submitted_at), '')
  FROM (
    SELECT
      submitted_at,
      to_char(submitted_at AT TIME ZONE 'Europe/Rome', 'DD/MM/YYYY HH24:MI')
        || ' · '
        || user_code
        || E'\n\n'
        || coalesce((
          SELECT string_agg(
            coalesce(entry->>'questionText', '')
              || E'\n'
              || CASE
                WHEN entry->>'value' IS NULL OR btrim(entry->>'value') = '' THEN '—'
                WHEN entry->>'type' = 'scale' THEN
                  entry->>'value'
                  || CASE
                    WHEN coalesce(entry->>'scaleSteps', '') <> '' THEN '/' || (entry->>'scaleSteps')
                    ELSE ''
                  END
                  || CASE
                    WHEN coalesce(entry #>> '{scaleLabels,min}', '') <> ''
                      OR coalesce(entry #>> '{scaleLabels,max}', '') <> ''
                    THEN ' ('
                      || coalesce(entry #>> '{scaleLabels,min}', '')
                      || ' – '
                      || coalesce(entry #>> '{scaleLabels,max}', '')
                      || ')'
                    ELSE ''
                  END
                ELSE entry->>'value'
              END,
            E'\n\n'
            ORDER BY ordinality
          )
          FROM jsonb_array_elements(feedback_responses.answers) WITH ORDINALITY AS lines(entry, ordinality)
        ), '') AS block
    FROM feedback_responses
    WHERE subset_id = target
  ) checks;
$$;

CREATE FUNCTION platform.save_pulse_feedback(target_subset uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = platform, public
AS $$
DECLARE
  owner uuid;
  subset_name text;
  body text;
  chosen uuid;
BEGIN
  SELECT name INTO subset_name
  FROM subsets
  WHERE id = target_subset;

  IF subset_name IS NULL THEN
    RAISE EXCEPTION 'Sottoinsieme sconosciuto';
  END IF;

  body := btrim(coalesce(pulse_feedback_text(target_subset), ''));

  IF body = '' THEN
    DELETE FROM artifacts
    WHERE source_tool = 'pulse'
      AND source_analysis_id = target_subset;
    RETURN NULL;
  END IF;

  SELECT id INTO owner
  FROM profiles
  WHERE role = 'sub_admin'
    AND tenant_id = target_subset
  LIMIT 1;

  IF owner IS NULL THEN
    SELECT id INTO owner
    FROM profiles
    WHERE role = 'super_admin'
    ORDER BY created_at
    LIMIT 1;
  END IF;

  IF owner IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO artifacts (
    owner_id, tenant_id, source_tool, source_kind, source_id, source_analysis_id, title, summary, visibility
  )
  VALUES (
    owner,
    target_subset,
    'pulse',
    'report',
    target_subset,
    target_subset,
    left(btrim(subset_name), 200),
    left(body, 280),
    'space'
  )
  ON CONFLICT ON CONSTRAINT artifacts_one_per_analysis DO UPDATE
  SET
    tenant_id = EXCLUDED.tenant_id,
    source_id = EXCLUDED.source_id,
    title = EXCLUDED.title,
    summary = EXCLUDED.summary,
    updated_at = now()
  RETURNING id INTO chosen;

  RETURN chosen;
END;
$$;

CREATE OR REPLACE FUNCTION platform.read_artifact_body(artifact_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = platform, public, accadem
AS $$
DECLARE
  actor uuid := auth.uid();
  artifact_owner uuid;
  artifact_tenant uuid;
  artifact_visibility platform.artifact_visibility;
  artifact_tool text;
  artifact_kind text;
  artifact_source uuid;
  body jsonb;
  stored_csv text;
  stored_analysis text;
  combined text;
  transcript jsonb;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  SELECT
    artifacts.owner_id,
    artifacts.tenant_id,
    artifacts.visibility,
    artifacts.source_tool,
    artifacts.source_kind,
    artifacts.source_id
  INTO
    artifact_owner,
    artifact_tenant,
    artifact_visibility,
    artifact_tool,
    artifact_kind,
    artifact_source
  FROM artifacts
  WHERE artifacts.id = artifact_id;

  IF artifact_owner IS NULL
    OR NOT can_read_artifact(artifact_owner, artifact_tenant, artifact_visibility)
  THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF artifact_tool = 'cypher' AND artifact_kind = 'report' THEN
    SELECT reports.content INTO body
    FROM public.reports
    WHERE reports.id = artifact_source;
  END IF;

  IF artifact_tool = 'glue' AND artifact_kind = 'report' THEN
    SELECT csv, analysis
    INTO stored_csv, stored_analysis
    FROM glue_documents
    WHERE survey_id = artifact_source;

    IF btrim(coalesce(stored_analysis, '')) <> '' AND btrim(coalesce(stored_csv, '')) <> '' THEN
      combined := stored_analysis || E'\n\n────────────────────────────────────────\n\nINTERVISTA\n\n' || stored_csv;
    ELSIF btrim(coalesce(stored_analysis, '')) <> '' THEN
      combined := stored_analysis;
    ELSE
      combined := coalesce(stored_csv, '');
    END IF;

    body := jsonb_build_object('fullText', combined);
  END IF;

  IF artifact_tool = 'accadem-ia' AND artifact_kind = 'report' THEN
    SELECT full_transcript INTO transcript
    FROM accadem.completed_conversations
    WHERE id = artifact_source;

    SELECT string_agg(
      CASE WHEN entry->>'role' = 'user' THEN 'Partecipante' ELSE 'Assistente' END
        || E':\n' || coalesce(entry->>'text', ''),
      E'\n\n---\n\n'
      ORDER BY ordinality
    )
    INTO combined
    FROM jsonb_array_elements(coalesce(transcript, '[]'::jsonb)) WITH ORDINALITY AS lines(entry, ordinality);

    body := jsonb_build_object('fullText', btrim(coalesce(combined, '')));
  END IF;

  IF artifact_tool = 'pulse' AND artifact_kind = 'report' THEN
    body := jsonb_build_object('fullText', coalesce(public.pulse_feedback_text(artifact_source), ''));
  END IF;

  RETURN coalesce(body, '{}'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.pulse_feedback_text(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.save_pulse_feedback(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.save_pulse_feedback(uuid) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload config';

COMMIT;
