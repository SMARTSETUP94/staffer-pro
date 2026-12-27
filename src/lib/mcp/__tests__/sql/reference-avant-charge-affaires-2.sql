-- merge_clients tel que lu en base le 27/12/2026 (avant la partie B du lot « chargé d'affaires, suite »).
CREATE OR REPLACE FUNCTION public.merge_clients(source_id uuid, target_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_affaires int := 0;
  v_emails int := 0;
  v_contacts int := 0;
  v_source_domaines text[];
  v_target_domaines text[];
BEGIN
  -- Permission check: admin only
  IF NOT public.user_has_capability(auth.uid(), 'clients.merge') THEN
    RAISE EXCEPTION 'Permission refusée: capability clients.merge requise';
  END IF;

  IF source_id = target_id THEN
    RAISE EXCEPTION 'source_id et target_id doivent être différents';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.clients WHERE id = source_id) THEN
    RAISE EXCEPTION 'Client source introuvable';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.clients WHERE id = target_id) THEN
    RAISE EXCEPTION 'Client cible introuvable';
  END IF;

  -- Merge domains arrays (union, dedup)
  SELECT domaines_email INTO v_source_domaines FROM public.clients WHERE id = source_id;
  SELECT domaines_email INTO v_target_domaines FROM public.clients WHERE id = target_id;

  UPDATE public.clients
     SET domaines_email = ARRAY(
           SELECT DISTINCT unnest(COALESCE(v_target_domaines, '{}') || COALESCE(v_source_domaines, '{}'))
         ),
         updated_at = now()
   WHERE id = target_id;

  -- Reassign affaires
  UPDATE public.affaires SET client_id = target_id WHERE client_id = source_id;
  GET DIAGNOSTICS v_affaires = ROW_COUNT;

  -- Reassign emails_entrants
  UPDATE public.emails_entrants SET client_id = target_id WHERE client_id = source_id;
  GET DIAGNOSTICS v_emails = ROW_COUNT;

  -- Reassign contacts
  UPDATE public.client_contacts SET client_id = target_id WHERE client_id = source_id;
  GET DIAGNOSTICS v_contacts = ROW_COUNT;

  -- Delete source
  DELETE FROM public.clients WHERE id = source_id;

  RETURN jsonb_build_object(
    'success', true,
    'target_id', target_id,
    'source_id', source_id,
    'affaires_transferees', v_affaires,
    'emails_transferes', v_emails,
    'contacts_transferes', v_contacts
  );
END;
$function$
;
