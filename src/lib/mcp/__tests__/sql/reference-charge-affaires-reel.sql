-- Fonctions lues en base le 26/12/2026, non modifiées par la proposition (fonctions seulement, aucune donnée).
SET check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$function$
;

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(auth.uid(), 'admin'::public.app_role)
$function$
;

CREATE OR REPLACE FUNCTION public.is_chef_or_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.has_role(auth.uid(), 'chef_chantier'::public.app_role)
$function$
;

CREATE OR REPLACE FUNCTION public.user_has_capability(_user_id uuid, _cap_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.role_capabilities rc
      ON rc.role = ur.role
    WHERE ur.user_id = _user_id
      AND rc.capability = _cap_key
      AND rc.granted = true
  );
$function$
;

CREATE OR REPLACE FUNCTION public.current_user_has_capability(_cap_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.user_has_capability(auth.uid(), _cap_key);
$function$
;

CREATE OR REPLACE FUNCTION public.user_has_cap(_cap text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.role_capabilities rc ON rc.role = ur.role
    WHERE ur.user_id = auth.uid()
      AND rc.capability = _cap
      AND rc.granted = true
  );
$function$
;

CREATE OR REPLACE FUNCTION public.user_cap_scope(_cap text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    (
      SELECT CASE
        WHEN BOOL_OR(rc.scope = 'all') THEN 'all'
        WHEN BOOL_OR(rc.scope = 'team') THEN 'team'
        WHEN BOOL_OR(rc.scope = 'metier') THEN 'metier'
        WHEN BOOL_OR(rc.scope = 'own') THEN 'own'
        ELSE 'none'
      END
      FROM public.user_roles ur
      JOIN public.role_capabilities rc ON rc.role = ur.role
      WHERE ur.user_id = auth.uid()
        AND rc.capability = _cap
        AND rc.granted = true
    ),
    'none'
  );
$function$
;

CREATE OR REPLACE FUNCTION public.user_can_write_affaire(_affaire_id uuid, _cap text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.user_has_cap(_cap)
     AND EXISTS (
       SELECT 1
       FROM public.affaires a
       WHERE a.id = _affaire_id
         AND a.archived_at IS NULL
         AND (
               public.user_cap_scope(_cap) = 'all'
           OR (public.user_cap_scope(_cap) = 'own'
               AND a.charge_affaires_id = auth.uid())
           OR (public.user_cap_scope(_cap) IN ('team','affaire','assigned')
               AND public.user_has_affaire_access(_affaire_id))
         )
     );
$function$
;

CREATE OR REPLACE FUNCTION public.mcp_dispatch_actif()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS(SELECT 1 FROM public.mcp_write_dispatch_context WHERE txid=txid_current());
$function$
;

CREATE OR REPLACE FUNCTION public.mcp_assert_legacy_oauth_write(_fn text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.jwt()->>'client_id' IS NULL THEN RETURN; END IF;
  IF EXISTS(SELECT 1 FROM public.mcp_write_dispatch_context
            WHERE txid=txid_current() AND user_id=auth.uid() AND client_id=auth.jwt()->>'client_id') THEN RETURN; END IF;
  RAISE EXCEPTION 'Écriture OAuth uniquement via confirmation MCP (%)', _fn USING ERRCODE='42501';
END $function$
;

CREATE OR REPLACE FUNCTION public.mcp_safe_diff(_diff jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT COALESCE(jsonb_object_agg(key,CASE WHEN key IN ('date_debut','date_fin','date_montage','date_demontage','date_evenement_debut','date_evenement_fin','statut','statut_opportunite','type','ca_estime_ht','montage_nb_techniciens','montage_travail_nuit','montage_nb_semi','montage_nb_20m3') AND length(value::text)<200 THEN value ELSE jsonb_build_object('modifie',true) END),'{}'::jsonb) FROM jsonb_each(CASE WHEN jsonb_typeof(_diff)='object' THEN _diff ELSE '{}'::jsonb END) WHERE length(key)<64 $function$
;

CREATE OR REPLACE FUNCTION public.mcp_write_preview(_tool text, _arguments_hash text, _payload jsonb, _affaire_id uuid DEFAULT NULL::uuid, _etape_id uuid DEFAULT NULL::uuid, _snapshot text DEFAULT NULL::text, _diff jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE cid uuid; cap text; a public.affaires; BEGIN cap:=mcp_assert_write(_tool); IF _affaire_id IS NOT NULL THEN SELECT * INTO a FROM affaires WHERE id=_affaire_id AND archived_at IS NULL; IF NOT FOUND OR NOT (user_cap_scope(cap)='all' OR (user_cap_scope(cap)='own' AND a.charge_affaires_id=auth.uid()) OR user_has_affaire_access(_affaire_id)) THEN RAISE EXCEPTION 'Accès affaire refusé'; END IF; END IF; IF _etape_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM affaire_etapes_logistiques WHERE id=_etape_id AND affaire_id=_affaire_id) THEN RAISE EXCEPTION 'Étape incohérente'; END IF; INSERT INTO mcp_write_confirmations(user_id,client_id,tool,arguments_hash,payload_hash,affaire_id,etape_id,snapshot) VALUES(auth.uid(),auth.jwt()->>'client_id',_tool,_arguments_hash,encode(extensions.digest(_payload::text,'sha256'),'hex'),_affaire_id,_etape_id,_snapshot) RETURNING id INTO cid; INSERT INTO mcp_audit_log(user_id,client_id,tool,statut,confirmation_id,affaire_id,etape_id,diff) VALUES(auth.uid(),auth.jwt()->>'client_id',_tool,'preview',cid,_affaire_id,_etape_id,mcp_safe_diff(_diff)); RETURN jsonb_build_object('confirmation_id',cid,'expires_at',now()+interval '10 minutes'); END $function$
;

CREATE OR REPLACE FUNCTION public.mcp_execute_write_locked(_confirmation_id uuid, _tool text, _arguments_hash text, _payload jsonb, _diff jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.mcp_write_confirmations; cap text; output jsonb; kh text; a public.affaires; current_snapshot text; existing public.mcp_write_external_keys;
BEGIN BEGIN
cap:=mcp_assert_write(_tool);
IF user_cap_scope(cap) IS DISTINCT FROM 'all' THEN RAISE EXCEPTION 'Périmètre global requis pour les écritures MCP'; END IF;
SELECT * INTO c FROM mcp_write_confirmations WHERE id=_confirmation_id AND user_id=auth.uid() AND client_id=auth.jwt()->>'client_id' FOR UPDATE;
IF NOT FOUND OR c.tool<>_tool OR c.arguments_hash<>_arguments_hash OR c.payload_hash<>encode(extensions.digest(_payload::text,'sha256'),'hex') THEN RAISE EXCEPTION 'Confirmation invalide ou arguments modifiés'; END IF;
IF _tool='creer_opportunite' THEN IF c.affaire_id IS NOT NULL OR c.etape_id IS NOT NULL THEN RAISE EXCEPTION 'Cible création incohérente'; END IF;
ELSIF _tool='traiter_demande' THEN
IF c.etape_id IS NOT NULL OR c.snapshot IS NULL OR jsonb_array_length(COALESCE(_payload->'email_ids_resolus','[]'::jsonb))=0 THEN RAISE EXCEPTION 'Cible et état initial obligatoires'; END IF;
IF _payload->>'action'='rattacher' THEN
IF c.affaire_id IS NULL OR c.affaire_id IS DISTINCT FROM NULLIF(_payload->>'opportunite_id','')::uuid THEN RAISE EXCEPTION 'Opportunité cible incohérente'; END IF;
SELECT * INTO a FROM affaires WHERE id=c.affaire_id AND archived_at IS NULL FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Accès affaire refusé'; END IF;
ELSIF c.affaire_id IS NOT NULL THEN RAISE EXCEPTION 'Cible écart incohérente'; END IF;
current_snapshot:=mcp_demandes_empreinte(ARRAY(SELECT jsonb_array_elements_text(_payload->'email_ids_resolus')::uuid),true);
ELSE
IF c.affaire_id IS NULL OR c.snapshot IS NULL THEN RAISE EXCEPTION 'Cible et état initial obligatoires'; END IF;
SELECT * INTO a FROM affaires WHERE id=c.affaire_id AND archived_at IS NULL FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Accès affaire refusé'; END IF;
IF _tool='creer_etape_logistique' AND (_payload->>'affaire_id')::uuid IS DISTINCT FROM c.affaire_id THEN RAISE EXCEPTION 'Chantier de création incohérent'; END IF;
IF _tool IN ('devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert') THEN
IF c.etape_id IS NOT NULL THEN RAISE EXCEPTION 'Étape inattendue'; END IF;
SELECT updated_at::text INTO current_snapshot FROM devis WHERE id=NULLIF(_payload->>'devis_id','')::uuid AND affaire_id=c.affaire_id AND supprime_le IS NULL FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Devis et affaire incohérents'; END IF;
ELSIF _tool IN ('modifier_etape_logistique','deplacer_etape_logistique','annuler_etape_logistique') THEN
IF c.etape_id IS NULL THEN RAISE EXCEPTION 'Étape obligatoire'; END IF;
SELECT updated_at::text INTO current_snapshot FROM affaire_etapes_logistiques WHERE id=c.etape_id AND affaire_id=c.affaire_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Étape et chantier incohérents'; END IF;
ELSE IF c.etape_id IS NOT NULL THEN RAISE EXCEPTION 'Étape inattendue'; END IF; current_snapshot:=a.updated_at::text; END IF;
END IF;
IF c.executed_at IS NOT NULL THEN RETURN c.result || jsonb_build_object('idempotent',true); END IF;
IF c.expires_at<=now() THEN RAISE EXCEPTION 'Confirmation expirée'; END IF;
IF c.snapshot IS NOT NULL AND (CASE WHEN _tool='traiter_demande' THEN c.snapshot IS DISTINCT FROM current_snapshot ELSE c.snapshot::timestamptz IS DISTINCT FROM current_snapshot::timestamptz END) THEN RAISE EXCEPTION 'Données changées: demander un nouvel aperçu'; END IF;
IF _payload->>'cle_externe' IS NOT NULL THEN
kh:=encode(extensions.digest(auth.uid()::text||':'||(auth.jwt()->>'client_id')||':'||(_payload->>'cle_externe'),'sha256'),'hex');
PERFORM pg_advisory_xact_lock(hashtextextended(_tool||kh,0));
SELECT * INTO existing FROM mcp_write_external_keys WHERE tool=_tool AND key_hash=kh;
IF FOUND THEN IF existing.request_hash IS DISTINCT FROM _arguments_hash OR (_tool<>'creer_opportunite' AND existing.affaire_id IS DISTINCT FROM c.affaire_id) THEN RAISE EXCEPTION 'Clé externe déjà utilisée avec un contenu différent'; END IF; output:=existing.result||jsonb_build_object('doublon_cle_externe',true); END IF;
END IF;
IF output IS NULL THEN
  INSERT INTO public.mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),_tool,auth.uid(),auth.jwt()->>'client_id');
  output:=mcp_dispatch_write(_tool,_payload,c.affaire_id,c.etape_id);
  DELETE FROM public.mcp_write_dispatch_context WHERE txid=txid_current();
END IF;
IF kh IS NOT NULL THEN INSERT INTO mcp_write_external_keys(tool,key_hash,affaire_id,etape_id,result,request_hash) VALUES(_tool,kh,(output->>'affaire_id')::uuid,CASE WHEN _tool='creer_etape_logistique' THEN (output->>'id')::uuid END,output,_arguments_hash) ON CONFLICT DO NOTHING; END IF;
UPDATE mcp_write_confirmations SET executed_at=now(),result=output WHERE id=c.id;
INSERT INTO mcp_audit_log(user_id,client_id,tool,statut,confirmation_id,affaire_id,etape_id,diff,nb_lignes) VALUES(auth.uid(),auth.jwt()->>'client_id',_tool,'executed',c.id,COALESCE(c.affaire_id,(output->>'affaire_id')::uuid),COALESCE(c.etape_id,CASE WHEN _tool='creer_etape_logistique' THEN (output->>'id')::uuid END),COALESCE(mcp_safe_diff(_diff),'{}'::jsonb)||CASE WHEN _tool='traiter_demande' THEN jsonb_build_object('action',_payload->>'action','email_ids',_payload->'email_ids_resolus') ELSE '{}'::jsonb END,CASE WHEN _tool='traiter_demande' THEN jsonb_array_length(_payload->'email_ids_resolus') ELSE 1 END);
IF _tool LIKE 'devis\_%' THEN INSERT INTO devis_mcp_journal(devis_id,affaire_id,outil,mode,arguments,apercu,resultat,statut,auteur,client_id) VALUES(COALESCE(NULLIF(output->>'devis_id','')::uuid,NULLIF(_payload->>'devis_id','')::uuid),COALESCE(c.affaire_id,(output->>'affaire_id')::uuid),_tool,_payload->>'mode',_payload,COALESCE(_diff,'{}'::jsonb),output,'execute',auth.uid(),auth.jwt()->>'client_id'); END IF;
RETURN output||jsonb_build_object('statut','executed');
EXCEPTION WHEN OTHERS THEN IF _tool LIKE 'devis\_%' THEN INSERT INTO devis_mcp_journal(devis_id,affaire_id,outil,mode,arguments,apercu,resultat,statut,auteur,client_id) VALUES(NULLIF(_payload->>'devis_id','')::uuid,c.affaire_id,_tool,_payload->>'mode',_payload,COALESCE(_diff,'{}'::jsonb),jsonb_build_object('error',SQLERRM),'refuse',auth.uid(),auth.jwt()->>'client_id'); END IF; INSERT INTO mcp_audit_log(user_id,client_id,tool,statut,confirmation_id,affaire_id,etape_id) VALUES(auth.uid(),auth.jwt()->>'client_id',_tool,'refused',_confirmation_id,c.affaire_id,c.etape_id); RETURN jsonb_build_object('error',SQLERRM,'statut','refused'); END; END $function$
;

CREATE OR REPLACE FUNCTION public.app_assert_affaire_write(_id uuid, _cap text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ DECLARE a public.affaires; BEGIN
IF auth.jwt()->>'client_id' IS NOT NULL AND current_user<>'mcp_business_rls' THEN RAISE EXCEPTION 'Écriture OAuth uniquement via confirmation MCP'; END IF;
IF NOT public.user_has_cap(_cap) THEN RAISE EXCEPTION 'Droit métier insuffisant'; END IF;
SELECT * INTO a FROM affaires WHERE id=_id AND archived_at IS NULL;
IF NOT FOUND OR NOT (public.user_cap_scope(_cap)='all' OR (public.user_cap_scope(_cap)='own' AND a.charge_affaires_id=auth.uid()) OR (public.user_cap_scope(_cap) IN ('team','affaire','assigned') AND public.user_has_affaire_access(_id))) THEN RAISE EXCEPTION 'Accès affaire refusé'; END IF;
END $function$
;

CREATE OR REPLACE FUNCTION public.app_modifier_affaire(_id uuid, _patch jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ DECLARE k text; sets text:=''; result jsonb; BEGIN
  IF _patch ? 'statut_opportunite' AND NOT EXISTS(SELECT 1 FROM affaires WHERE id=_id AND phase='opportunite') THEN RAISE EXCEPTION 'Opportunité déjà signée'; END IF;
  PERFORM public.app_assert_affaire_write(_id,'section.affaires');
  IF _patch ? 'statut_opportunite' THEN
    PERFORM public.app_assert_affaire_write(_id,'action.edit_opportunite');
    IF _patch->>'statut_opportunite' NOT IN ('a_faire','envoye','a_l_etude','presque_gagne','gagne','perdu') THEN RAISE EXCEPTION 'Signature interdite'; END IF;
    IF _patch->>'statut_opportunite'='envoye' AND NOT EXISTS (SELECT 1 FROM devis WHERE affaire_id=_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL AND date_envoi IS NOT NULL AND statut_redaction IN ('transfere','signe')) THEN
      RAISE EXCEPTION 'Aucun devis envoyé : finalisez le devis puis utilisez « Marquer envoyé le… »'; END IF;
  END IF;
  IF _patch ? 'ca_estime_ht' AND (_patch->>'ca_estime_ht')::numeric<0 THEN RAISE EXCEPTION 'Montant invalide'; END IF;
  IF jsonb_typeof(_patch)<>'object' OR _patch='{}'::jsonb THEN RAISE EXCEPTION 'Modification vide'; END IF;
  FOR k IN SELECT jsonb_object_keys(_patch) LOOP
    IF k NOT IN ('nom','notes','lieu','date_montage','date_demontage','date_evenement_debut','date_evenement_fin','date_pat','date_visite_technique','typologie_future','ca_estime_ht','charge_affaires_id','chef_projet_id','dessinateur_id','statut','statut_opportunite','contact_site_nom','contact_site_tel','montage_nb_techniciens','montage_travail_nuit','montage_nb_semi','montage_nb_20m3','montage_nature_prestation','montage_notes','client_id','opportunite_source','client_contact_id','client','taille') THEN RAISE EXCEPTION 'Champ interdit: %',k; END IF;
    sets:=sets || CASE WHEN sets='' THEN '' ELSE ',' END || format('%I=p.%I',k,k);
  END LOOP;
  EXECUTE format('UPDATE public.affaires t SET %s FROM jsonb_populate_record(NULL::public.affaires,$1) p WHERE t.id=$2 RETURNING jsonb_build_object(''id'',t.id)',sets) INTO result USING _patch,_id;
  IF result IS NULL THEN RAISE EXCEPTION 'Modification refusée par les droits'; END IF;
  RETURN result; END $function$
;

CREATE OR REPLACE FUNCTION public.siret_luhn_ok(_num text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
DECLARE s int := 0; d int; i int; n int;
BEGIN
  IF _num !~ '^\d{9}$' AND _num !~ '^\d{14}$' THEN RETURN false; END IF;
  n := length(_num);
  IF left(_num, 9) = '356000000' AND n = 14 THEN
    FOR i IN 1..n LOOP s := s + substr(_num, i, 1)::int; END LOOP;
    RETURN s % 5 = 0;
  END IF;
  FOR i IN 1..n LOOP
    d := substr(_num, n - i + 1, 1)::int;
    IF i % 2 = 0 THEN d := d * 2; IF d > 9 THEN d := d - 9; END IF; END IF;
    s := s + d;
  END LOOP;
  RETURN s % 10 = 0;
END $function$
;

CREATE OR REPLACE FUNCTION public.normalize_client_name(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT lower(
    regexp_replace(
      regexp_replace(coalesce(p, ''), '[^a-zA-Z0-9]+', ' ', 'g'),
      '\s+', ' ', 'g'
    )
  )
$function$
;

CREATE OR REPLACE FUNCTION public.clients_controle_pennylane()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE e text; chk_siret bool; chk_siren bool; chk_cp bool; chk_mails bool;
  rejets text[] := '{}'; ok text[] := '{}';
BEGIN
  IF TG_OP = 'INSERT' THEN
    chk_siret := true; chk_siren := true; chk_cp := true; chk_mails := true;
  ELSE
    chk_siret := NEW.siret IS DISTINCT FROM OLD.siret;
    chk_siren := NEW.siren IS DISTINCT FROM OLD.siren OR chk_siret;
    chk_cp    := NEW.code_postal IS DISTINCT FROM OLD.code_postal
                 OR NEW.pays IS DISTINCT FROM OLD.pays;
    chk_mails := NEW.emails_facturation IS DISTINCT FROM OLD.emails_facturation;
  END IF;

  -- Jamais bloquant : valeur invalide => champ vidé, valeur brute gardée dans les notes
  IF chk_siret AND NEW.siret IS NOT NULL AND NOT public.siret_luhn_ok(NEW.siret) THEN
    rejets := rejets || ('SIRET : ' || NEW.siret); NEW.siret := NULL;
  END IF;
  IF chk_siret AND NEW.siren IS NULL AND NEW.siret ~ '^\d{14}$' THEN
    NEW.siren := left(NEW.siret, 9);
  END IF;
  IF chk_siren AND NEW.siren IS NOT NULL THEN
    IF NEW.siren !~ '^\d{9}$'
       OR (NEW.siren <> '356000000' AND NOT public.siret_luhn_ok(NEW.siren))
       OR (NEW.siret IS NOT NULL AND left(NEW.siret, 9) <> NEW.siren) THEN
      rejets := rejets || ('SIREN : ' || NEW.siren); NEW.siren := NULL;
    END IF;
  END IF;
  IF chk_mails THEN
    FOREACH e IN ARRAY coalesce(NEW.emails_facturation, '{}') LOOP
      IF e ~* '^[^@\s,]+@[^@\s,]+\.[a-z]{2,}$' THEN ok := ok || e;
      ELSE rejets := rejets || ('E-mail de facturation : ' || e); END IF;
    END LOOP;
    NEW.emails_facturation := ok;
  END IF;
  IF chk_cp AND NEW.pays = 'FR' AND NEW.code_postal IS NOT NULL
     AND NEW.code_postal !~ '^\d{5}$' THEN
    rejets := rejets || ('Code postal : ' || NEW.code_postal); NEW.code_postal := NULL;
  END IF;

  IF array_length(rejets, 1) > 0 THEN
    NEW.notes := concat_ws(E'\n', NEW.notes,
      '[Valeur non conforme écartée ' || to_char(now(), 'DD/MM/YYYY') || '] ' || array_to_string(rejets, ' ; '));
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.tg_clients_normalize()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  NEW.nom_normalise := public.normalize_client_name(NEW.nom);
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.guard_affaire_signature()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.phase = 'opportunite'
     AND NEW.phase = 'signe' THEN
    NEW.signed_at := COALESCE(NEW.signed_at, now());
    NEW.statut_opportunite := NULL;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.affaire_document_categoriser(_id uuid, _categorie text, _nom_lisible text, _source text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_src text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.current_user_has_capability('section.affaires') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _source NOT IN ('ia','humain','regle') THEN RAISE EXCEPTION 'Source invalide'; END IF;
  IF _categorie IS NOT NULL AND _categorie NOT IN ('brief','plan','visuel','reperage','offre_fournisseur','devis_setup','autre','moodboard','esquisse_commerciale') THEN
    RAISE EXCEPTION 'Catégorie invalide';
  END IF;
  SELECT categorie_source INTO v_src FROM affaire_documents WHERE id = _id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'DOCUMENT_NOT_FOUND'; END IF;
  IF _source <> 'humain' AND v_src = 'humain' THEN RETURN false; END IF;
  UPDATE affaire_documents SET categorie = _categorie,
    nom_lisible = CASE WHEN _nom_lisible IS NULL THEN nom_lisible ELSE left(btrim(_nom_lisible), 120) END,
    categorie_source = _source
   WHERE id = _id;
  RETURN true;
END $function$
;

CREATE OR REPLACE FUNCTION public.devis_eur_fr(_v numeric)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT translate(to_char(round(_v,2),'FM999,999,999,990.00'), ',.', ' ,') || ' €' $function$
;

CREATE OR REPLACE FUNCTION public.devis_peut_valider(_devis_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT is_admin() OR EXISTS (SELECT 1 FROM devis d JOIN affaires a ON a.id=d.affaire_id
     WHERE d.id=_devis_id AND a.charge_affaires_id=auth.uid() AND current_user_has_capability('devis.rediger')) $function$
;

CREATE OR REPLACE FUNCTION public.devis_peut_ecrire(_devis_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM devis d WHERE d.id=_devis_id AND d.redige_dans_staffing AND d.supprime_le IS NULL AND (
    (d.est_modele AND current_user_has_capability('devis.parametres'))
    OR (NOT d.est_modele AND user_can_write_affaire(d.affaire_id,'devis.rediger')))) $function$
;

CREATE OR REPLACE FUNCTION public.devis_assert_ecriture(_devis_id uuid, _brouillon boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 PERFORM mcp_assert_legacy_oauth_write('devis');
 IF NOT devis_peut_ecrire(_devis_id) THEN RAISE EXCEPTION 'Droits insuffisants sur ce devis' USING ERRCODE='42501'; END IF;
 IF _brouillon THEN PERFORM devis_assert_brouillon(_devis_id); END IF;
 PERFORM set_config('app.devis_rpc','on',true);
END $function$
;

CREATE OR REPLACE FUNCTION public.devis_controles_accepter_interne(_devis_id uuid, _cible devis_redaction_statut, _confirmer boolean, _empreinte text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE controles jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Aucun utilisateur identifié' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM public.devis WHERE id=_devis_id FOR UPDATE;
  controles:=public.devis_controles_lire(_devis_id);
  IF (controles->>'bloquants')::int>0 THEN RAISE EXCEPTION 'Contrôles bloquants' USING DETAIL=controles::text; END IF;
  IF controles->>'empreinte' IS DISTINCT FROM _empreinte THEN RAISE EXCEPTION 'Le devis a changé : relisez les contrôles'; END IF;
  IF (controles->>'avertissements')::int>0 AND NOT coalesce(_confirmer,false) THEN
    RAISE EXCEPTION 'Confirmez les avertissements' USING DETAIL=controles::text;
  END IF;
  INSERT INTO public.devis_controles_journal(devis_id,cible,empreinte,controles,avertissements_confirmes,confirmation,auteur,source,transaction_id)
  VALUES(_devis_id,_cible,_empreinte,controles,(controles->>'avertissements')::int>0,
    CASE WHEN (controles->>'avertissements')::int>0 THEN 'je confirme' END,auth.uid(),
    CASE WHEN auth.jwt()->>'client_id' IS NOT NULL THEN 'mcp' ELSE 'application' END,txid_current());
END $function$
;

CREATE OR REPLACE FUNCTION public.devis_finaliser(_devis_id uuid, _confirmer_avertissements boolean, _empreinte_controles text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.devis_assert_ecriture(_devis_id,false);
  IF NOT public.devis_peut_valider(_devis_id) THEN RAISE EXCEPTION 'Droits de validation insuffisants' USING ERRCODE='42501'; END IF;
  PERFORM public.devis_controles_accepter_interne(_devis_id,'valide',_confirmer_avertissements,_empreinte_controles);
  PERFORM public.devis_statut_changer(_devis_id,'valide');
END $function$
;

CREATE OR REPLACE FUNCTION public.devis_opp_avancer(_affaire_id uuid, _cible opportunite_statut, _texte text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE cur text; ok boolean := false;
  ordre text[] := ARRAY['a_faire','a_l_etude','envoye','presque_gagne'];
BEGIN
  IF _cible::text NOT IN ('a_l_etude','envoye') THEN RAISE EXCEPTION 'Statut cible interdit'; END IF;
  SELECT coalesce(statut_opportunite::text,'a_faire') INTO cur FROM affaires WHERE id=_affaire_id AND phase='opportunite' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF cur = ANY(ordre) AND array_position(ordre,cur) < array_position(ordre,_cible::text) THEN
    UPDATE affaires SET statut_opportunite=_cible, updated_at=now() WHERE id=_affaire_id;
    ok := true;
  END IF;
  IF _texte IS NOT NULL THEN
    INSERT INTO opportunite_actions(affaire_id,type,texte,auteur_id)
    VALUES(_affaire_id, CASE WHEN _cible::text='envoye' THEN 'devis_envoye'::opp_action_type ELSE 'note_interne'::opp_action_type END,
           _texte || CASE WHEN ok THEN ' — statut → '||_cible::text ELSE '' END, auth.uid());
  END IF;
  RETURN ok;
END $function$
;

CREATE OR REPLACE FUNCTION public.devis_options_exclure_interne(_devis_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d record; x record; n int := 0;
BEGIN
  SELECT dv.id, dv.numero, dv.affaire_id, f.id fam, f.groupe_options_id g INTO d
    FROM devis dv JOIN devis_familles f ON f.id=dv.famille_id WHERE dv.id=_devis_id;
  IF NOT FOUND OR d.g IS NULL THEN RETURN 0; END IF;
  PERFORM set_config('app.devis_rpc','on',true);
  FOR x IN SELECT o.id, o.statut_redaction st FROM devis o JOIN devis_familles f ON f.id=o.famille_id
            WHERE f.groupe_options_id=d.g AND f.id<>d.fam AND o.redige_dans_staffing AND NOT o.est_modele AND o.supprime_le IS NULL
              AND o.statut_redaction IN ('brouillon','a_valider','valide','transfere')
            ORDER BY o.version FOR UPDATE OF o LOOP
    UPDATE devis SET statut_redaction='remplace', non_retenue_le=now(), updated_at=now() WHERE id=x.id;
    INSERT INTO devis_statuts_journal(devis_id,affaire_id,de,vers,motif_code,motif_texte,consequences,auteur)
    VALUES(x.id,d.affaire_id,x.st,'remplace','autre',format('Option non retenue : le devis %s a été signé', d.numero),
           jsonb_build_object('option_non_retenue',true,'devis_signe_id',d.id,'devis_signe_numero',d.numero), auth.uid());
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$
;

CREATE OR REPLACE FUNCTION public.guard_devis_staffing_direct_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
 IF TG_OP='UPDATE' AND OLD.redige_dans_staffing AND OLD.statut_redaction='remplace' AND NEW IS DISTINCT FROM OLD
    -- Seule exception : le déplacement vers une autre affaire, limité aux champs qu'il écrit.
    AND NOT (coalesce(current_setting('app.devis_deplacement',true),'')='on'
             AND (to_jsonb(NEW) - ARRAY['affaire_id','numero','anciens_numeros','version','client_id','contact_id','updated_at','modifie_par_humain_le','modifie_par_humain_id'])
               = (to_jsonb(OLD) - ARRAY['affaire_id','numero','anciens_numeros','version','client_id','contact_id','updated_at','modifie_par_humain_le','modifie_par_humain_id'])) THEN
  RAISE EXCEPTION 'Devis remplacé : lecture seule, ouvrez la version en cours' USING ERRCODE='42501';
 END IF;
 IF (TG_OP='DELETE' AND OLD.redige_dans_staffing) OR (TG_OP<>'DELETE' AND (NEW.redige_dans_staffing OR (TG_OP='UPDATE' AND OLD.redige_dans_staffing))) THEN
  IF coalesce(current_setting('app.devis_rpc',true),'')<>'on' THEN
   RAISE EXCEPTION 'Devis Staffing : écriture directe interdite, passez par l''éditeur' USING ERRCODE='42501';
  END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $function$
;

CREATE OR REPLACE FUNCTION public.sign_opportunite(_affaire_id uuid, _new_code text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _old_code text;
  _phase public.affaire_phase;
  _statut public.opportunite_statut;
  _exists boolean;
BEGIN
  PERFORM public.mcp_assert_legacy_oauth_write('sign_opportunite');
  IF NOT public.user_has_cap('action.sign_opportunite') THEN
    RAISE EXCEPTION 'Action réservée : capability action.sign_opportunite requise.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Regex aligné sur le front : fabrication → 6XXX (5XXX épuisés), 4XXX montage/démontage,
  -- 1XXX/3XXX non opérationnel, 2XXXX stockage. 9XXX (prototype) refusé : reste opportunité.
  IF _new_code !~ '^([1-6][0-9]{3}|2[0-9]{4})$' THEN
    RAISE EXCEPTION 'Code affaire invalide. Attendu : 1XXX, 2XXXX, 3XXX, 4XXX, 5XXX ou 6XXX. Reçu : %', _new_code
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT numero, phase, statut_opportunite
    INTO _old_code, _phase, _statut
    FROM public.affaires
   WHERE id = _affaire_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Opportunité introuvable.' USING ERRCODE = 'no_data_found';
  END IF;

  IF _phase <> 'opportunite' THEN
    RAISE EXCEPTION 'Cette affaire n''est pas une opportunité (phase=%).', _phase
      USING ERRCODE = 'check_violation';
  END IF;

  IF _statut <> 'gagne' THEN
    RAISE EXCEPTION 'Seules les opportunités gagnées peuvent être signées.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Anti-collision : un autre affaire ne doit pas déjà porter ce numéro.
  SELECT EXISTS (
    SELECT 1 FROM public.affaires
    WHERE numero = _new_code AND id <> _affaire_id
  ) INTO _exists;
  IF _exists THEN
    RAISE EXCEPTION 'Le code % est déjà utilisé par une autre affaire.', _new_code
      USING ERRCODE = 'unique_violation';
  END IF;

  UPDATE public.affaires
     SET numero = _new_code,
         code_opportunite = _old_code,
         phase = 'signe',
         statut_opportunite = NULL,
         statut = 'en_cours',
         signed_at = now(),
         updated_at = now()
   WHERE id = _affaire_id;

  RETURN _affaire_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.sign_opportunite(_affaire_id uuid, _new_code text, _chef_projet_id uuid, _dessinateur_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  PERFORM public.mcp_assert_legacy_oauth_write('sign_opportunite');
  IF NOT public.user_has_cap('action.sign_opportunite') THEN
    RAISE EXCEPTION 'Action réservée : capability action.sign_opportunite requise.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_id := public.sign_opportunite(_affaire_id, _new_code);
  UPDATE public.affaires
     SET chef_projet_id = COALESCE(_chef_projet_id, chef_projet_id),
         dessinateur_id = COALESCE(_dessinateur_id, dessinateur_id)
   WHERE id = v_id;
  RETURN v_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.devis_marquer_envoye(_devis_id uuid, _date date DEFAULT CURRENT_DATE)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d record; v_ht numeric; v_avance boolean := false;
BEGIN
  IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'Envoi réservé à l''application' USING ERRCODE='42501'; END IF;
  SELECT * INTO d FROM devis WHERE id=_devis_id AND redige_dans_staffing AND NOT est_modele FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  IF NOT devis_peut_valider(_devis_id) THEN RAISE EXCEPTION 'Envoi réservé au chargé d''affaires de l''affaire ou à un admin' USING ERRCODE='42501'; END IF;
  IF d.statut_redaction NOT IN ('valide','transfere') THEN RAISE EXCEPTION 'Seul un devis validé peut être envoyé'; END IF;
  IF _date IS NULL OR _date > current_date + 1 THEN RAISE EXCEPTION 'Date d''envoi invalide'; END IF;
  v_ht := coalesce((d.totaux_snapshot->>'net_ht')::numeric, (d.totaux_snapshot->>'total_ht')::numeric, d.montant_ht);
  PERFORM set_config('app.devis_rpc','on',true);
  UPDATE devis SET statut_redaction='transfere', date_envoi=_date, updated_at=now() WHERE id=_devis_id;
  IF EXISTS (SELECT 1 FROM affaires WHERE id=d.affaire_id AND phase='opportunite') THEN
    v_avance := devis_opp_avancer(d.affaire_id,'envoye',
      format('Devis %s (R%s) envoyé le %s — %s net HT', coalesce(d.numero_progbat||' / ','')||d.numero, d.version, to_char(_date,'DD/MM/YYYY'), devis_eur_fr(v_ht)));
    UPDATE affaires SET ca_estime_ht=v_ht, updated_at=now() WHERE id=d.affaire_id;
    INSERT INTO opportunite_jalons(affaire_id,etape,date_atteinte,ordre) VALUES(d.affaire_id,'devis_envoye',_date,2)
      ON CONFLICT (affaire_id,etape) DO UPDATE SET date_atteinte=EXCLUDED.date_atteinte, updated_at=now();
  END IF;
  RETURN jsonb_build_object('devis_id',_devis_id,'statut_avance',v_avance,'ca_estime_ht',v_ht);
END $function$
;
