-- PROPOSITION À APPROUVER — NON APPLIQUÉE
-- Connecteur Claude, lot « chargé d'affaires » (version 2.13.0) : client_enregistrer, documents_affaire_classer, devis_finaliser,
-- devis_marquer_envoye, opportunite_signer, bon_de_commande_enregistrer ; table des bons de commande ; lecture devis_objets_rechercher.
-- Aucune donnée, politique, rôle ni capacité existants modifiés. mcp_execute_write_locked, mcp_write_preview, sign_opportunite,
-- devis_finaliser, devis_marquer_signe, devis_signer_vers_fabrication, devis_bibliotheque_rechercher et devis_marquer_envoye(uuid,date) restent inchangées.
--
-- PARTIE A — ADDITIVE : 1 table (affaire_bons_commande, lecture seule pour les comptes) et 15 fonctions nouvelles.
-- PARTIE B — NON ADDITIVE : 4 fonctions redéfinies en entier, mot pour mot depuis leur définition lue en base le 26/12/2026.
--   mcp_assert_write     : 6 noms d'outils ajoutés avec leur droit.
--   mcp_dispatch_write   : 6 branches ajoutées. Propriétaire (mcp_business_rls) et droits conservés.
--   devis_marquer_envoye : le refus des jetons OAuth est levé seulement pendant la confirmation de l'outil devis_marquer_envoye.
--   devis_signer_version : le refus des jetons OAuth est levé seulement pendant la confirmation de l'outil opportunite_signer.
-- PARTIE C — PLUS RESTRICTIVE : 1 fonction redéfinie (affaire_document_categoriser) : un jeton du connecteur ne peut plus l'appeler
--   hors d'une confirmation. L'application et documents_affaire_classer fonctionnent comme avant. Propriétaire et droits conservés.

-- Garde : arrêt si l'une des quatre fonctions redéfinies a changé depuis la lecture (MD5 de pg_get_functiondef).
DO $garde$
BEGIN
  IF md5(pg_get_functiondef('public.mcp_assert_write(text)'::regprocedure)) IS DISTINCT FROM '31c97c0b5422a24b3b7537ece946ef1e' THEN
    RAISE EXCEPTION 'mcp_assert_write a changé depuis la lecture de référence : migration arrêtée'; END IF;
  IF md5(pg_get_functiondef('public.mcp_dispatch_write(text,jsonb,uuid,uuid)'::regprocedure)) IS DISTINCT FROM '7d68d74cc994ce922c07b06a4a38a39f' THEN
    RAISE EXCEPTION 'mcp_dispatch_write a changé depuis la lecture de référence : migration arrêtée'; END IF;
  IF md5(pg_get_functiondef('public.devis_marquer_envoye(uuid,date,text,text)'::regprocedure)) IS DISTINCT FROM '032c35e868aeec5d2e87baf00e6aa467' THEN
    RAISE EXCEPTION 'devis_marquer_envoye a changé depuis la lecture de référence : migration arrêtée'; END IF;
  IF md5(pg_get_functiondef('public.devis_signer_version(uuid,date,boolean)'::regprocedure)) IS DISTINCT FROM 'cdb252fe55461c5838c0e64493d154e0' THEN
    RAISE EXCEPTION 'devis_signer_version a changé depuis la lecture de référence : migration arrêtée'; END IF;
END $garde$;

-- Garde de la partie C (même principe, avant toute création).
DO $garde_c$
BEGIN
  IF md5(pg_get_functiondef('public.affaire_document_categoriser(uuid,text,text,text)'::regprocedure)) IS DISTINCT FROM 'b34a6dc67ebf13556fae06695a2f0b0b' THEN
    RAISE EXCEPTION 'affaire_document_categoriser a changé depuis la lecture de référence : migration arrêtée'; END IF;
END $garde_c$;

-- ============================== PARTIE A — ADDITIVE ==============================

-- A1. Vrai uniquement pendant la confirmation de CET outil, pour CE compte et CE client OAuth, dans CETTE transaction.
CREATE FUNCTION public.mcp_outil_en_cours(_tool text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT auth.uid() IS NOT NULL AND auth.jwt()->>'client_id' IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.mcp_write_dispatch_context d
    WHERE d.txid = txid_current() AND d.tool = _tool AND d.user_id = auth.uid() AND d.client_id = auth.jwt()->>'client_id');
$function$;
REVOKE ALL ON FUNCTION public.mcp_outil_en_cours(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_outil_en_cours(text) TO authenticated, service_role;

-- A2 à A5. Lecteurs d'état : empreinte de la cible (relue sous verrou à la confirmation), sans aucun montant.
CREATE FUNCTION public.mcp_client_etat(_client_id uuid, _verrou boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_ligne text; v_contacts text;
BEGIN
  IF auth.uid() IS NULL OR NOT (user_has_cap('clients.view') OR user_has_cap('clients.update'))
     OR (auth.jwt()->>'client_id' IS NOT NULL AND NOT (user_has_cap('api.mcp') AND EXISTS (SELECT 1 FROM mcp_connections WHERE user_id=auth.uid() AND client_id=auth.jwt()->>'client_id' AND revoked_at IS NULL)))
  THEN RAISE EXCEPTION 'Accès client refusé' USING ERRCODE='42501'; END IF;
  IF _verrou AND mcp_dispatch_actif() THEN PERFORM 1 FROM clients WHERE id=_client_id FOR UPDATE; END IF;
  -- Même ordre des champs que empreinteClient (src/lib/mcp/charge-affaires.ts).
  SELECT concat_ws(chr(31), coalesce(nom,''), coalesce(raison_sociale,''), coalesce(type_client,''), coalesce(siret,''), coalesce(siren,''), coalesce(tva_intracom,''),
      coalesce(adresse,''), coalesce(code_postal,''), coalesce(ville,''), coalesce(pays,''), coalesce(telephone,''), coalesce(email,''), coalesce(site_web,''),
      coalesce(array_to_string(emails_facturation,','),''), coalesce(destinataire_facturation,''), coalesce(plateforme_facturation,''), coalesce(conditions_paiement,''),
      coalesce(langue_facturation,''), coalesce(reference_client,''), coalesce(actif::text,''))
    INTO v_ligne FROM clients WHERE id=_client_id;
  IF v_ligne IS NULL THEN RAISE EXCEPTION 'Client introuvable'; END IF;
  SELECT coalesce(string_agg(concat_ws(chr(31), id::text, coalesce(prenom,''), coalesce(nom,''), coalesce(fonction,''), coalesce(email,''), coalesce(telephone,''), coalesce(actif::text,'')), chr(30) ORDER BY id), '')
    INTO v_contacts FROM client_contacts WHERE client_id=_client_id;
  RETURN jsonb_build_object('empreinte', md5(v_ligne || chr(30) || v_contacts));
END $function$;
REVOKE ALL ON FUNCTION public.mcp_client_etat(uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_client_etat(uuid,boolean) TO authenticated, service_role;

CREATE FUNCTION public.mcp_documents_etat(_affaire_id uuid, _ids uuid[], _verrou boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_docs jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT (user_can_write_affaire(_affaire_id,'section.affaires') OR user_can_write_affaire(_affaire_id,'devis.rediger'))
     OR (auth.jwt()->>'client_id' IS NOT NULL AND NOT (user_has_cap('api.mcp') AND EXISTS (SELECT 1 FROM mcp_connections WHERE user_id=auth.uid() AND client_id=auth.jwt()->>'client_id' AND revoked_at IS NULL)))
  THEN RAISE EXCEPTION 'Accès aux documents refusé' USING ERRCODE='42501'; END IF;
  IF _verrou AND mcp_dispatch_actif() THEN PERFORM 1 FROM affaire_documents WHERE affaire_id=_affaire_id AND id=ANY(_ids) FOR UPDATE; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'nom',filename,'nom_lisible',nom_lisible,'categorie',categorie) ORDER BY id), '[]'::jsonb)
    INTO v_docs FROM affaire_documents WHERE affaire_id=_affaire_id AND id=ANY(_ids) AND deleted_at IS NULL;
  RETURN jsonb_build_object('empreinte', md5(v_docs::text), 'documents', v_docs);
END $function$;
REVOKE ALL ON FUNCTION public.mcp_documents_etat(uuid,uuid[],boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_documents_etat(uuid,uuid[],boolean) TO authenticated, service_role;

CREATE FUNCTION public.mcp_devis_affaire_etat(_affaire_id uuid, _verrou boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_devis jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT (user_can_write_affaire(_affaire_id,'devis.view') OR user_can_write_affaire(_affaire_id,'devis.rediger')
       OR user_can_write_affaire(_affaire_id,'action.sign_opportunite') OR user_can_write_affaire(_affaire_id,'clients.update') OR user_can_write_affaire(_affaire_id,'section.affaires'))
     OR (auth.jwt()->>'client_id' IS NOT NULL AND NOT (user_has_cap('api.mcp') AND EXISTS (SELECT 1 FROM mcp_connections WHERE user_id=auth.uid() AND client_id=auth.jwt()->>'client_id' AND revoked_at IS NULL)))
  THEN RAISE EXCEPTION 'Accès aux devis de cette affaire refusé' USING ERRCODE='42501'; END IF;
  IF _verrou AND mcp_dispatch_actif() THEN PERFORM 1 FROM devis WHERE affaire_id=_affaire_id FOR UPDATE; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'numero',d.numero,'version',d.version,'revision',d.revision,'famille_id',d.famille_id,
      'groupe_options_id',f.groupe_options_id,'statut_redaction',d.statut_redaction,'statut',d.statut,'redige_dans_staffing',d.redige_dans_staffing,
      'client_id',d.client_id,'client_final_id',d.client_final_id,'updated_at',d.updated_at) ORDER BY d.id), '[]'::jsonb)
    INTO v_devis FROM devis d LEFT JOIN devis_familles f ON f.id=d.famille_id
    WHERE d.affaire_id=_affaire_id AND NOT d.est_modele AND d.supprime_le IS NULL;
  RETURN jsonb_build_object('empreinte', md5(v_devis::text), 'devis', v_devis);
END $function$;
REVOKE ALL ON FUNCTION public.mcp_devis_affaire_etat(uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_devis_affaire_etat(uuid,boolean) TO authenticated, service_role;

-- A5. Code de la future affaire (le calcul de next_affaire_numero, réservé aux chefs et admins, ouvert ici à qui peut signer) et noms choisis.
CREATE FUNCTION public.mcp_signature_contexte(_prefix integer, _code text, _chef uuid, _dessinateur uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_next int; v_chef text; v_dess text;
BEGIN
  IF auth.uid() IS NULL OR NOT user_has_cap('action.sign_opportunite')
     OR (auth.jwt()->>'client_id' IS NOT NULL AND NOT (user_has_cap('api.mcp') AND EXISTS (SELECT 1 FROM mcp_connections WHERE user_id=auth.uid() AND client_id=auth.jwt()->>'client_id' AND revoked_at IS NULL)))
  THEN RAISE EXCEPTION 'Droit de signer une opportunité requis' USING ERRCODE='42501'; END IF;
  IF _prefix NOT IN (4,6) THEN RAISE EXCEPTION 'Préfixe non supporté'; END IF;
  SELECT coalesce(max(CASE WHEN numero ~ '^[0-9]{4}$' THEN numero::int END) FILTER (WHERE numero ~ ('^' || _prefix || '[0-9]{3}$')), _prefix*1000-1) + 1
    INTO v_next FROM affaires;
  IF _chef IS NOT NULL THEN
    SELECT coalesce(full_name,'Profil sans nom') INTO v_chef FROM profiles WHERE id=_chef;
    IF v_chef IS NULL THEN RAISE EXCEPTION 'Chef de projet inconnu'; END IF;
  END IF;
  IF _dessinateur IS NOT NULL THEN
    SELECT coalesce(full_name,'Profil sans nom') INTO v_dess FROM profiles WHERE id=_dessinateur;
    IF v_dess IS NULL THEN RAISE EXCEPTION 'Dessinateur inconnu'; END IF;
  END IF;
  RETURN jsonb_build_object('prochain', CASE WHEN v_next <= _prefix*1000+999 THEN v_next::text END,
    'libre', _code IS NULL OR NOT EXISTS (SELECT 1 FROM affaires WHERE numero=_code),
    'chef', CASE WHEN _chef IS NOT NULL THEN jsonb_build_object('id',_chef,'nom',v_chef) END,
    'dessinateur', CASE WHEN _dessinateur IS NOT NULL THEN jsonb_build_object('id',_dessinateur,'nom',v_dess) END);
END $function$;
REVOKE ALL ON FUNCTION public.mcp_signature_contexte(integer,text,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_signature_contexte(integer,text,uuid,uuid) TO authenticated, service_role;

-- A6. Bons de commande clients. Aucune colonne de montant, exprès.
CREATE TABLE public.affaire_bons_commande (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
  devis_id uuid REFERENCES public.devis(id) ON DELETE SET NULL,
  numero text NOT NULL CHECK (length(btrim(numero)) BETWEEN 1 AND 80),
  date_reception date NOT NULL,
  mentions_facture text CHECK (length(mentions_facture) <= 500),
  document_id uuid REFERENCES public.affaire_documents(id) ON DELETE SET NULL,
  note text CHECK (length(note) <= 500),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  annule_le timestamptz,
  annule_par uuid,
  motif_annulation text CHECK (length(motif_annulation) <= 500),
  CHECK ((annule_le IS NULL) = (motif_annulation IS NULL))
);
CREATE UNIQUE INDEX affaire_bons_commande_numero_actif ON public.affaire_bons_commande (affaire_id, lower(btrim(numero))) WHERE annule_le IS NULL;
CREATE INDEX affaire_bons_commande_affaire ON public.affaire_bons_commande (affaire_id, date_reception);
REVOKE ALL ON TABLE public.affaire_bons_commande FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.affaire_bons_commande TO authenticated;
GRANT ALL ON TABLE public.affaire_bons_commande TO service_role;
ALTER TABLE public.affaire_bons_commande ENABLE ROW LEVEL SECURITY;
-- Même lecture que affaire_documents_business_read.
CREATE POLICY affaire_bons_commande_lecture ON public.affaire_bons_commande FOR SELECT TO authenticated
  USING (current_user_has_capability('section.affaires') AND EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = affaire_bons_commande.affaire_id));

-- A7. Les deux seules écritures de la table. Jetons OAuth refusés hors confirmation.
CREATE FUNCTION public.bon_commande_enregistrer(_affaire_id uuid, _numero text, _date_reception date, _devis_id uuid DEFAULT NULL,
   _mentions_facture text DEFAULT NULL, _document_id uuid DEFAULT NULL, _note text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; v_numero text := btrim(coalesce(_numero,''));
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('bon_commande_enregistrer');
  IF auth.uid() IS NULL OR NOT (user_can_write_affaire(_affaire_id,'section.affaires') OR user_can_write_affaire(_affaire_id,'devis.rediger')) THEN
    RAISE EXCEPTION 'Droits insuffisants sur cette affaire' USING ERRCODE='42501'; END IF;
  IF length(v_numero) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'Numéro de bon de commande obligatoire (80 caractères au plus)'; END IF;
  IF _date_reception IS NULL OR _date_reception > (now() AT TIME ZONE 'Europe/Paris')::date THEN RAISE EXCEPTION 'Date de réception manquante ou dans le futur'; END IF;
  IF _devis_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM devis WHERE id=_devis_id AND affaire_id=_affaire_id AND NOT est_modele AND supprime_le IS NULL) THEN
    RAISE EXCEPTION 'Devis absent de cette affaire'; END IF;
  IF _document_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM affaire_documents WHERE id=_document_id AND affaire_id=_affaire_id AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Document absent de la boîte de cette affaire'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('bon_commande:'||_affaire_id::text,0));
  IF EXISTS (SELECT 1 FROM affaire_bons_commande WHERE affaire_id=_affaire_id AND annule_le IS NULL AND lower(btrim(numero))=lower(v_numero)) THEN
    RAISE EXCEPTION 'Le bon de commande % est déjà enregistré sur cette affaire', v_numero; END IF;
  INSERT INTO affaire_bons_commande(affaire_id,devis_id,numero,date_reception,mentions_facture,document_id,note,created_by)
  VALUES (_affaire_id,_devis_id,v_numero,_date_reception,nullif(btrim(_mentions_facture),''),_document_id,nullif(btrim(_note),''),auth.uid())
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('bon_commande_id', v_id, 'numero', v_numero);
END $function$;
REVOKE ALL ON FUNCTION public.bon_commande_enregistrer(uuid,text,date,uuid,text,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bon_commande_enregistrer(uuid,text,date,uuid,text,uuid,text) TO authenticated, service_role;

CREATE FUNCTION public.bon_commande_annuler(_id uuid, _motif text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.affaire_bons_commande;
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('bon_commande_annuler');
  SELECT * INTO b FROM affaire_bons_commande WHERE id=_id FOR UPDATE;
  IF auth.uid() IS NULL OR b.id IS NULL OR NOT (user_can_write_affaire(b.affaire_id,'section.affaires') OR user_can_write_affaire(b.affaire_id,'devis.rediger')) THEN
    RAISE EXCEPTION 'Bon de commande introuvable ou droits insuffisants' USING ERRCODE='42501'; END IF;
  IF length(btrim(coalesce(_motif,''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Motif d''annulation obligatoire (500 caractères au plus)'; END IF;
  IF b.annule_le IS NOT NULL THEN RAISE EXCEPTION 'Ce bon de commande est déjà annulé'; END IF;
  UPDATE affaire_bons_commande SET annule_le=now(), annule_par=auth.uid(), motif_annulation=btrim(_motif) WHERE id=_id;
  RETURN jsonb_build_object('bon_commande_id', _id, 'annule', true);
END $function$;
REVOKE ALL ON FUNCTION public.bon_commande_annuler(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bon_commande_annuler(uuid,text) TO authenticated, service_role;

-- A8. Écritures du connecteur : SECURITY INVOKER (mêmes droits et politiques que l'appelant), uniquement dans la confirmation de leur outil.
CREATE FUNCTION public.mcp_charge_affaires_garde(_tool text, _p jsonb, _cles text[])
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT mcp_outil_en_cours(_tool) THEN RAISE EXCEPTION 'Écriture MCP hors confirmation refusée'; END IF;
  IF _p->>'mode' IS DISTINCT FROM 'conversation' THEN
    RAISE EXCEPTION 'Refusé en autonomie : uniquement sur demande explicite de l''utilisateur dans la conversation'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(_p) k WHERE NOT k = ANY(_cles)) THEN RAISE EXCEPTION 'Argument refusé'; END IF;
END $function$;
REVOKE ALL ON FUNCTION public.mcp_charge_affaires_garde(text,jsonb,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_charge_affaires_garde(text,jsonb,text[]) TO authenticated, service_role;

CREATE FUNCTION public.mcp_client_enregistrer(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_client uuid := (_p->>'client_id')::uuid; champs jsonb := coalesce(_p->'champs','{}'::jsonb); contacts jsonb := coalesce(_p->'contacts','[]'::jsonb);
  v_rattacher boolean := coalesce((_p->>'rattacher')::boolean,false); etat jsonb; avant public.clients; apres public.clients; a public.affaires;
  k text; c jsonb; v_cols text; v_vals text; v_siren text; v_cree boolean := false; v_rattache boolean := false;
BEGIN
  PERFORM mcp_charge_affaires_garde('client_enregistrer', _p, ARRAY['mode','client_id','rattacher','champs','contacts','empreinte_client','empreinte_devis']);
  IF jsonb_typeof(champs)<>'object' OR jsonb_typeof(contacts)<>'array' THEN RAISE EXCEPTION 'Format des champs ou des contacts invalide'; END IF;
  FOR k IN SELECT jsonb_object_keys(champs) LOOP
    IF k NOT IN ('nom','raison_sociale','type_client','siret','siren','tva_intracom','adresse','code_postal','ville','pays','telephone','email','site_web',
      'emails_facturation','destinataire_facturation','plateforme_facturation','conditions_paiement','langue_facturation','reference_client') THEN
      RAISE EXCEPTION 'Champ interdit : %', k; END IF;
    IF k='emails_facturation' THEN
      IF jsonb_typeof(champs->k)<>'array' OR jsonb_array_length(champs->k) NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'De 1 à 10 e-mails de facturation'; END IF;
    ELSIF jsonb_typeof(champs->k)<>'string' OR btrim(champs->>k)='' THEN RAISE EXCEPTION 'Valeur vide refusée pour % : rien n''est effacé par le connecteur', k;
    END IF;
  END LOOP;
  IF champs ? 'langue_facturation' AND champs->>'langue_facturation' NOT IN ('fr_FR','en_GB') THEN RAISE EXCEPTION 'Langue de facturation inconnue'; END IF;
  IF jsonb_array_length(contacts) > 10 THEN RAISE EXCEPTION '10 contacts au plus'; END IF;
  FOR c IN SELECT value FROM jsonb_array_elements(contacts) LOOP
    IF jsonb_typeof(c)<>'object' THEN RAISE EXCEPTION 'Contact invalide'; END IF;
    FOR k IN SELECT jsonb_object_keys(c) LOOP
      IF k NOT IN ('contact_id','prenom','nom','fonction','email','telephone') THEN RAISE EXCEPTION 'Champ de contact interdit : %', k; END IF;
      IF jsonb_typeof(c->k)<>'string' OR btrim(c->>k)='' THEN RAISE EXCEPTION 'Valeur de contact vide refusée : %', k; END IF;
    END LOOP;
  END LOOP;
  IF champs='{}'::jsonb AND jsonb_array_length(contacts)=0 THEN RAISE EXCEPTION 'Rien à enregistrer'; END IF;
  SELECT * INTO a FROM affaires WHERE id=_affaire_id AND archived_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Affaire introuvable ou accès refusé'; END IF;
  etat := mcp_devis_affaire_etat(_affaire_id, true);
  IF etat->>'empreinte' IS DISTINCT FROM _p->>'empreinte_devis' THEN RAISE EXCEPTION 'Les données ont changé depuis l''aperçu : demander un nouvel aperçu'; END IF;

  IF v_client IS NOT NULL THEN
    IF v_rattacher THEN RAISE EXCEPTION 'rattacher ne s''applique qu''à la création d''un client'; END IF;
    IF a.client_id IS DISTINCT FROM v_client AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(etat->'devis') d
         WHERE d->>'client_id'=v_client::text OR d->>'client_final_id'=v_client::text) THEN
      RAISE EXCEPTION 'Ce client n''est ni celui de l''affaire ni celui d''un de ses devis'; END IF;
    IF mcp_client_etat(v_client, true)->>'empreinte' IS DISTINCT FROM _p->>'empreinte_client' THEN
      RAISE EXCEPTION 'Les données ont changé depuis l''aperçu : demander un nouvel aperçu'; END IF;
    SELECT * INTO avant FROM clients WHERE id=v_client AND actif;
    IF NOT FOUND THEN RAISE EXCEPTION 'Client introuvable ou désactivé'; END IF;
    IF champs ? 'nom' AND EXISTS (SELECT 1 FROM clients WHERE nom_normalise=normalize_client_name(champs->>'nom') AND id<>v_client) THEN
      RAISE EXCEPTION 'Un autre client porte déjà ce nom'; END IF;
    apres := avant;
    IF champs<>'{}'::jsonb THEN
      SELECT string_agg(format('%I=p.%I', x, x), ',') INTO v_cols FROM jsonb_object_keys(champs) x;
      EXECUTE format('UPDATE public.clients t SET %s, updated_at=now() FROM jsonb_populate_record(NULL::public.clients,$1) p WHERE t.id=$2 RETURNING t.*', v_cols)
        INTO apres USING champs, v_client;
      IF apres.id IS NULL THEN RAISE EXCEPTION 'Modification du client refusée par les droits'; END IF;
      -- Aucune valeur déjà enregistrée ne doit disparaître par le contrôle automatique de la fiche.
      FOR k IN SELECT key FROM jsonb_each(to_jsonb(avant)) WHERE value<>'null'::jsonb LOOP
        IF to_jsonb(apres)->k = 'null'::jsonb THEN RAISE EXCEPTION 'La valeur « % » serait effacée par le contrôle de la fiche : la corriger aussi', k; END IF;
      END LOOP;
    END IF;
  ELSE
    IF NOT is_chef_or_admin() THEN RAISE EXCEPTION 'Création d''un client réservée aux chefs d''équipe et aux admins' USING ERRCODE='42501'; END IF;
    IF NOT champs ? 'nom' THEN RAISE EXCEPTION 'Nom obligatoire pour créer un client'; END IF;
    IF EXISTS (SELECT 1 FROM clients WHERE nom_normalise=normalize_client_name(champs->>'nom')) THEN RAISE EXCEPTION 'Un client porte déjà ce nom'; END IF;
    v_siren := coalesce(champs->>'siren', left(champs->>'siret', 9));
    IF v_siren IS NOT NULL AND EXISTS (SELECT 1 FROM clients WHERE actif AND coalesce(siren, left(siret,9))=v_siren) THEN
      RAISE EXCEPTION 'Un client actif porte déjà ce SIREN'; END IF;
    SELECT string_agg(format('%I', x), ','), string_agg(format('p.%I', x), ',') INTO v_cols, v_vals FROM jsonb_object_keys(champs) x;
    EXECUTE format('INSERT INTO public.clients AS t (%s, created_by) SELECT %s, $2 FROM jsonb_populate_record(NULL::public.clients,$1) p RETURNING t.*', v_cols, v_vals)
      INTO apres USING champs, auth.uid();
    v_cree := true;
  END IF;
  -- La fiche n'a pas le droit d'écarter en silence une valeur envoyée : tout ou rien.
  FOR k IN SELECT jsonb_object_keys(champs) LOOP
    IF to_jsonb(apres)->k IS DISTINCT FROM champs->k THEN RAISE EXCEPTION 'Valeur non conforme pour « % » : la fiche l''aurait écartée, rien n''a été écrit', k; END IF;
  END LOOP;

  IF v_cree AND v_rattacher THEN
    IF a.phase IS DISTINCT FROM 'opportunite' THEN RAISE EXCEPTION 'Rattachement possible seulement sur une opportunité'; END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(etat->'devis') d WHERE ((d->>'redige_dans_staffing')::boolean AND d->>'statut_redaction' IN ('valide','transfere','signe'))
         OR (NOT (d->>'redige_dans_staffing')::boolean AND d->>'statut'<>'brouillon')) THEN
      RAISE EXCEPTION 'Un devis est finalisé, envoyé ou signé : le client de l''affaire ne peut pas changer'; END IF;
    PERFORM app_modifier_affaire(_affaire_id, jsonb_build_object('client_id', apres.id, 'client', apres.nom));
    v_rattache := true;
  END IF;

  FOR c IN SELECT value FROM jsonb_array_elements(contacts) LOOP
    IF c ? 'contact_id' THEN
      UPDATE client_contacts SET prenom=coalesce(c->>'prenom',prenom), nom=coalesce(c->>'nom',nom), fonction=coalesce(c->>'fonction',fonction),
        email=coalesce(c->>'email',email), telephone=coalesce(c->>'telephone',telephone), updated_at=now()
      WHERE id=(c->>'contact_id')::uuid AND client_id=apres.id;
      IF NOT FOUND THEN RAISE EXCEPTION 'Contact absent de ce client ou droits insuffisants'; END IF;
    ELSE
      IF coalesce(c->>'nom', c->>'prenom', c->>'email') IS NULL THEN RAISE EXCEPTION 'Un nouveau contact demande au moins un prénom, un nom ou un e-mail'; END IF;
      INSERT INTO client_contacts(client_id,prenom,nom,fonction,email,telephone,created_by)
      VALUES (apres.id, c->>'prenom', c->>'nom', c->>'fonction', c->>'email', c->>'telephone', auth.uid());
    END IF;
  END LOOP;
  RETURN jsonb_build_object('client_id', apres.id, 'nom', apres.nom, 'cree', v_cree, 'contacts', jsonb_array_length(contacts), 'rattache', v_rattache);
END $function$;
REVOKE ALL ON FUNCTION public.mcp_client_enregistrer(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_client_enregistrer(uuid,jsonb) TO authenticated, service_role;

CREATE FUNCTION public.mcp_documents_affaire_classer(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE docs jsonb := _p->'documents'; d jsonb; k text; v_ids uuid[]; etat jsonb;
BEGIN
  PERFORM mcp_charge_affaires_garde('documents_affaire_classer', _p, ARRAY['mode','documents','empreinte']);
  IF docs IS NULL OR jsonb_typeof(docs)<>'array' OR jsonb_array_length(docs) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'De 1 à 50 documents'; END IF;
  FOR d IN SELECT value FROM jsonb_array_elements(docs) LOOP
    FOR k IN SELECT jsonb_object_keys(d) LOOP
      IF k NOT IN ('document_id','categorie','nom_lisible') THEN RAISE EXCEPTION 'Champ interdit : %', k; END IF;
    END LOOP;
    IF coalesce(d->>'categorie','') NOT IN ('brief','plan','visuel','reperage','offre_fournisseur','devis_setup','autre','moodboard','esquisse_commerciale') THEN
      RAISE EXCEPTION 'Catégorie invalide'; END IF;
    IF d ? 'nom_lisible' AND length(btrim(coalesce(d->>'nom_lisible',''))) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Nom lisible : 1 à 120 caractères'; END IF;
  END LOOP;
  SELECT array_agg((x->>'document_id')::uuid) INTO v_ids FROM jsonb_array_elements(docs) x;
  IF (SELECT count(DISTINCT i) FROM unnest(v_ids) i) <> jsonb_array_length(docs) THEN RAISE EXCEPTION 'Document en double'; END IF;
  etat := mcp_documents_etat(_affaire_id, v_ids, true);
  IF jsonb_array_length(etat->'documents') <> cardinality(v_ids) THEN RAISE EXCEPTION 'Document absent ou retiré de cette affaire'; END IF;
  IF etat->>'empreinte' IS DISTINCT FROM _p->>'empreinte' THEN RAISE EXCEPTION 'Les données ont changé depuis l''aperçu : demander un nouvel aperçu'; END IF;
  FOR d IN SELECT value FROM jsonb_array_elements(docs) LOOP
    -- Source « humain » : la personne a validé l'aperçu.
    IF NOT affaire_document_categoriser((d->>'document_id')::uuid, d->>'categorie', d->>'nom_lisible', 'humain') THEN RAISE EXCEPTION 'Classement refusé'; END IF;
  END LOOP;
  RETURN jsonb_build_object('nombre', cardinality(v_ids));
END $function$;
REVOKE ALL ON FUNCTION public.mcp_documents_affaire_classer(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_documents_affaire_classer(uuid,jsonb) TO authenticated, service_role;

CREATE FUNCTION public.mcp_devis_finaliser_confirme(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE etat jsonb; d jsonb;
BEGIN
  PERFORM mcp_charge_affaires_garde('devis_finaliser', _p, ARRAY['mode','devis_id','confirmer_avertissements','empreinte_controles','empreinte_devis']);
  etat := mcp_devis_affaire_etat(_affaire_id, true);
  SELECT value INTO d FROM jsonb_array_elements(etat->'devis') WHERE value->>'id'=_p->>'devis_id';
  IF d IS NULL THEN RAISE EXCEPTION 'Devis absent de cette affaire'; END IF;
  IF etat->>'empreinte' IS DISTINCT FROM _p->>'empreinte_devis' THEN RAISE EXCEPTION 'Les données ont changé depuis l''aperçu : demander un nouvel aperçu'; END IF;
  IF d->>'statut_redaction' NOT IN ('brouillon','a_valider') THEN RAISE EXCEPTION 'Seul un brouillon peut être finalisé'; END IF;
  -- Fonction existante, inchangée : contrôles, empreinte, droits et journal.
  PERFORM devis_finaliser((_p->>'devis_id')::uuid, coalesce((_p->>'confirmer_avertissements')::boolean,false), _p->>'empreinte_controles');
  RETURN jsonb_build_object('devis_id', _p->>'devis_id', 'numero', d->>'numero', 'version', d->'version', 'statut_redaction', 'valide');
END $function$;
REVOKE ALL ON FUNCTION public.mcp_devis_finaliser_confirme(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_devis_finaliser_confirme(uuid,jsonb) TO authenticated, service_role;

CREATE FUNCTION public.mcp_devis_marquer_envoye_confirme(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE etat jsonb; d jsonb; r jsonb;
BEGIN
  PERFORM mcp_charge_affaires_garde('devis_marquer_envoye', _p, ARRAY['mode','devis_id','date_envoi','canal','note','empreinte_devis']);
  etat := mcp_devis_affaire_etat(_affaire_id, true);
  SELECT value INTO d FROM jsonb_array_elements(etat->'devis') WHERE value->>'id'=_p->>'devis_id';
  IF d IS NULL THEN RAISE EXCEPTION 'Devis absent de cette affaire'; END IF;
  IF etat->>'empreinte' IS DISTINCT FROM _p->>'empreinte_devis' THEN RAISE EXCEPTION 'Les données ont changé depuis l''aperçu : demander un nouvel aperçu'; END IF;
  r := devis_marquer_envoye((_p->>'devis_id')::uuid, (_p->>'date_envoi')::date, _p->>'canal', _p->>'note');
  RETURN r || jsonb_build_object('numero', d->>'numero', 'version', d->'version', 'date_envoi', _p->>'date_envoi');
END $function$;
REVOKE ALL ON FUNCTION public.mcp_devis_marquer_envoye_confirme(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_devis_marquer_envoye_confirme(uuid,jsonb) TO authenticated, service_role;

CREATE FUNCTION public.mcp_opportunite_signer_confirme(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE a public.affaires; etat jsonb; d jsonb; bc jsonb := _p->'bon_de_commande'; v_sig jsonb; v_bc jsonb; k text;
  v_devis uuid := (_p->>'devis_id')::uuid; v_date date := (_p->>'date_signature')::date; v_code text := _p->>'code';
BEGIN
  PERFORM mcp_charge_affaires_garde('opportunite_signer', _p, ARRAY['mode','devis_id','date_signature','code','chef_projet_id','dessinateur_id','bon_de_commande','empreinte_devis']);
  SELECT * INTO a FROM affaires WHERE id=_affaire_id AND archived_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Affaire archivée ou introuvable'; END IF;
  IF a.phase IS DISTINCT FROM 'opportunite' THEN RAISE EXCEPTION 'Affaire déjà signée'; END IF;
  IF a.statut_opportunite IN ('perdu','termine') THEN RAISE EXCEPTION 'Opportunité perdue ou clôturée : signature refusée'; END IF;
  IF v_date IS NULL OR v_date > (now() AT TIME ZONE 'Europe/Paris')::date THEN RAISE EXCEPTION 'La date de signature ne peut pas être dans le futur'; END IF;
  IF v_code IS NULL OR v_code !~ '^([1-6][0-9]{3}|2[0-9]{4})$' THEN RAISE EXCEPTION 'Code affaire invalide'; END IF;
  etat := mcp_devis_affaire_etat(_affaire_id, true);
  IF etat->>'empreinte' IS DISTINCT FROM _p->>'empreinte_devis' THEN RAISE EXCEPTION 'Les données ont changé depuis l''aperçu : demander un nouvel aperçu'; END IF;
  IF v_devis IS NOT NULL THEN
    SELECT value INTO d FROM jsonb_array_elements(etat->'devis') WHERE value->>'id'=v_devis::text;
    IF d IS NULL OR NOT (d->>'redige_dans_staffing')::boolean THEN RAISE EXCEPTION 'Devis absent de cette affaire'; END IF;
    IF d->>'statut_redaction' NOT IN ('valide','transfere') THEN RAISE EXCEPTION 'Seul un devis finalisé ou envoyé peut être signé'; END IF;
  END IF;
  IF a.statut_opportunite IS DISTINCT FROM 'gagne' THEN PERFORM app_modifier_affaire(_affaire_id, '{"statut_opportunite":"gagne"}'::jsonb); END IF;
  IF v_devis IS NOT NULL THEN v_sig := devis_signer_version(v_devis, v_date); END IF;
  IF jsonb_typeof(bc)='object' THEN
    FOR k IN SELECT jsonb_object_keys(bc) LOOP
      IF k NOT IN ('numero','date_reception','mentions_facture','document_id','note') THEN RAISE EXCEPTION 'Champ de bon de commande interdit : %', k; END IF;
    END LOOP;
    v_bc := bon_commande_enregistrer(_affaire_id, bc->>'numero', (bc->>'date_reception')::date, v_devis, bc->>'mentions_facture', (bc->>'document_id')::uuid, bc->>'note');
  END IF;
  IF v_devis IS NULL THEN
    INSERT INTO opportunite_actions(affaire_id, type, texte, auteur_id)
    VALUES (_affaire_id, 'note_interne', format('Accord du client daté du %s, sans version de devis signée dans Staffing', to_char(v_date,'DD/MM/YYYY')), auth.uid());
  END IF;
  PERFORM sign_opportunite(_affaire_id, v_code, (_p->>'chef_projet_id')::uuid, (_p->>'dessinateur_id')::uuid);
  RETURN jsonb_build_object('id', _affaire_id, 'ancien_numero', a.numero, 'numero', v_code, 'devis_signe', d->>'numero',
    'versions_remplacees', coalesce(v_sig->'remplaces','0'::jsonb), 'options_non_retenues', coalesce(v_sig->'options_non_retenues','0'::jsonb),
    'bon_commande_id', v_bc->>'bon_commande_id');
END $function$;
REVOKE ALL ON FUNCTION public.mcp_opportunite_signer_confirme(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_opportunite_signer_confirme(uuid,jsonb) TO authenticated, service_role;

CREATE FUNCTION public.mcp_bon_de_commande_confirme(_affaire_id uuid, _p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM mcp_charge_affaires_garde('bon_de_commande_enregistrer', _p, ARRAY['mode','devis_id','numero','date_reception','mentions_facture','document_id','note']);
  RETURN bon_commande_enregistrer(_affaire_id, _p->>'numero', (_p->>'date_reception')::date, (_p->>'devis_id')::uuid,
    _p->>'mentions_facture', (_p->>'document_id')::uuid, _p->>'note');
END $function$;
REVOKE ALL ON FUNCTION public.mcp_bon_de_commande_confirme(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_bon_de_commande_confirme(uuid,jsonb) TO authenticated, service_role;

-- A9. Lecture : objets déjà chiffrés, avec heures par exemplaire et matières. Aucun prix, taux, coût, coefficient ni montant.
CREATE FUNCTION public.devis_objets_rechercher(_q text, _longueur numeric DEFAULT NULL, _largeur numeric DEFAULT NULL,
   _hauteur numeric DEFAULT NULL, _limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_mots text[]; v_n int; v_rows jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT (current_user_has_capability('devis.rediger') OR current_user_has_capability('devis.parametres'))
     OR (auth.jwt()->>'client_id' IS NOT NULL AND NOT (user_has_cap('api.mcp') AND EXISTS (SELECT 1 FROM mcp_connections WHERE user_id=auth.uid() AND client_id=auth.jwt()->>'client_id' AND revoked_at IS NULL)))
  THEN RAISE EXCEPTION 'Accès aux objets chiffrés refusé' USING ERRCODE='42501'; END IF;
  -- Mots de la demande : 3 signes ou plus, 12 au plus ; « s » ou « x » final ignoré à partir de 4 signes (des deux côtés).
  SELECT coalesce(array_agg(x.mot ORDER BY x.rang), '{}') INTO v_mots FROM (
    SELECT CASE WHEN length(t.w) > 3 THEN regexp_replace(t.w, '[sx]$', '') ELSE t.w END AS mot, min(t.pos) AS rang
    FROM regexp_split_to_table(devis_normalize(left(_q, 200)), '[^[:alnum:]]+') WITH ORDINALITY AS t(w, pos)
    WHERE length(t.w) >= 3 GROUP BY 1 ORDER BY 2 LIMIT 12) x;
  v_n := cardinality(v_mots);
  IF v_n = 0 THEN RETURN jsonb_build_object('rows', '[]'::jsonb); END IF;

  WITH versions AS (
    -- Une version par famille de devis : la version signée, sinon la plus récente.
    SELECT DISTINCT ON (coalesce(d.famille_id, d.id)) d.id, d.numero, d.statut_redaction, d.date_devis, d.affaire_id
    FROM devis d
    WHERE d.redige_dans_staffing AND NOT d.est_modele AND d.supprime_le IS NULL
    ORDER BY coalesce(d.famille_id, d.id), (d.statut_redaction = 'signe') DESC, d.version DESC, d.created_at DESC, d.id
  ), objets AS (
    SELECT l.id, l.type, l.libelle, l.descriptif_client, l.quantite, l.longueur_mm, l.largeur_mm, l.hauteur_mm, l.finition,
      v.id AS devis_id, v.numero AS devis_numero, v.statut_redaction, v.date_devis, v.affaire_id,
      ARRAY(SELECT CASE WHEN length(w) > 3 THEN regexp_replace(w, '[sx]$', '') ELSE w END
            FROM regexp_split_to_table(devis_normalize(l.libelle), '[^[:alnum:]]+') w WHERE length(w) >= 3) AS dans_libelle,
      ARRAY(SELECT CASE WHEN length(w) > 3 THEN regexp_replace(w, '[sx]$', '') ELSE w END
            FROM regexp_split_to_table(devis_normalize(concat_ws(' ', l.descriptif_client, l.finition)), '[^[:alnum:]]+') w WHERE length(w) >= 3) AS ailleurs
    FROM versions v JOIN devis_lignes l ON l.devis_id = v.id
    WHERE l.type IN ('objet','option') AND l.supprime_le IS NULL
  ), notes AS (
    SELECT o.*, m.points, m.au_libelle, m.trouves
    FROM objets o CROSS JOIN LATERAL (
      SELECT sum(CASE WHEN q.mot = ANY(o.dans_libelle) THEN 3 WHEN q.mot = ANY(o.ailleurs) THEN 1 ELSE 0 END) AS points,
        count(*) FILTER (WHERE q.mot = ANY(o.dans_libelle)) AS au_libelle,
        count(*) FILTER (WHERE q.mot = ANY(o.dans_libelle) OR q.mot = ANY(o.ailleurs)) AS trouves
      FROM unnest(v_mots) AS q(mot)) m
    WHERE m.au_libelle >= 1 OR 2 * m.trouves >= v_n
  ), classes AS (
    SELECT n.*, round(
        70.0 * n.points / (3 * v_n)
        + 20 * coalesce((SELECT avg(least(c.demande, c.connue) / greatest(c.demande, c.connue))
              FROM (VALUES (_longueur, n.longueur_mm), (_largeur, n.largeur_mm), (_hauteur, n.hauteur_mm)) AS c(demande, connue)
              WHERE c.demande > 0 AND c.connue > 0), 0)
        + CASE WHEN EXISTS (SELECT 1 FROM devis_heures h WHERE h.ligne_id = n.id AND h.supprime_le IS NULL AND h.heures > 0) THEN 5 ELSE 0 END
        + CASE WHEN n.statut_redaction = 'signe' THEN 5 ELSE 0 END)::int AS score
    FROM notes n
  ), retenus AS (
    SELECT * FROM classes ORDER BY score DESC, date_devis DESC NULLS LAST, id LIMIT least(greatest(coalesce(_limit, 20), 1), 40)
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'ligne_id', r.id, 'devis_id', r.devis_id, 'devis_numero', r.devis_numero, 'statut', r.statut_redaction, 'date_devis', r.date_devis,
      'affaire_id', r.affaire_id, 'affaire_numero', a.numero, 'affaire_nom', a.nom, 'type', r.type, 'libelle', r.libelle,
      'descriptif', left(r.descriptif_client, 1200), 'quantite', r.quantite, 'longueur_mm', r.longueur_mm, 'largeur_mm', r.largeur_mm,
      'hauteur_mm', r.hauteur_mm, 'finition', r.finition, 'score', r.score,
      -- Heures pour UN exemplaire : une ligne « pour tout » est divisée par la quantité de l'objet.
      'heures', coalesce((SELECT jsonb_object_agg(x.code, x.heures) FROM (
            SELECT p.code, round(sum(CASE WHEN h.par_unite THEN h.heures ELSE h.heures / coalesce(nullif(r.quantite, 0), 1) END), 2) AS heures
            FROM devis_heures h JOIN devis_postes_ref p ON p.id = h.poste_id
            WHERE h.ligne_id = r.id AND h.supprime_le IS NULL GROUP BY p.code) x WHERE x.heures > 0), '{}'::jsonb),
      'materiaux', coalesce((SELECT jsonb_agg(jsonb_build_object('materiau_id', y.materiau_id, 'designation', y.designation,
              'epaisseur_mm', y.epaisseur_mm, 'quantite', y.quantite, 'unite', y.unite) ORDER BY y.ordre, y.created_at, y.id)
            FROM (SELECT * FROM devis_materiaux m WHERE m.ligne_id = r.id AND m.supprime_le IS NULL ORDER BY m.ordre, m.created_at, m.id LIMIT 12) y), '[]'::jsonb)
    ) ORDER BY r.score DESC, r.date_devis DESC NULLS LAST, r.id), '[]'::jsonb)
    INTO v_rows FROM retenus r LEFT JOIN affaires a ON a.id = r.affaire_id;
  RETURN jsonb_build_object('rows', v_rows);
END $function$;
REVOKE ALL ON FUNCTION public.devis_objets_rechercher(text,numeric,numeric,numeric,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_objets_rechercher(text,numeric,numeric,numeric,integer) TO authenticated, service_role;

-- ============================ PARTIE B — NON ADDITIVE ============================

-- B1. Seuls changements : les six nouveaux noms d'outils et leur droit.
CREATE OR REPLACE FUNCTION public.mcp_assert_write(_tool text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE c text:=auth.jwt()->>'client_id'; cap text; BEGIN IF auth.uid() IS NULL OR c IS NULL OR NOT user_has_cap('api.mcp') OR NOT user_has_cap('api.mcp.write') OR NOT is_feature_flag_enabled('mcp_v1') OR NOT is_feature_flag_enabled('mcp_v2_write') OR NOT EXISTS(SELECT 1 FROM mcp_connections WHERE user_id=auth.uid() AND client_id=c AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Écriture MCP refusée'; END IF; cap:=CASE WHEN _tool='creer_opportunite' THEN 'action.create_opportunite' WHEN _tool IN ('ajouter_action_opportunite','mettre_a_jour_opportunite','traiter_demande') THEN 'action.edit_opportunite' WHEN _tool IN ('modifier_chantier','ajouter_note_chantier') THEN 'section.affaires' WHEN _tool IN ('creer_etape_logistique','modifier_etape_logistique','deplacer_etape_logistique','annuler_etape_logistique') THEN 'logistique.etape.edit' WHEN _tool='affecter_role_projet' THEN 'affaires.edit' WHEN _tool IN ('devis_creer_brouillon','devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert','materiaux_proposer','devis_finaliser','devis_marquer_envoye') THEN 'devis.rediger' WHEN _tool IN ('documents_affaire_televerser','fabrication_plan_rattacher','fabrication_piece_modifier','fabrication_pieces_ajouter','documents_affaire_classer') THEN 'section.affaires' WHEN _tool IN ('affecter_personne_etape','retirer_personne_etape') THEN 'logistique.etape.edit' WHEN _tool='client_enregistrer' THEN 'clients.update' WHEN _tool='opportunite_signer' THEN 'action.sign_opportunite' WHEN _tool='bon_de_commande_enregistrer' THEN CASE WHEN user_has_cap('section.affaires') AND user_cap_scope('section.affaires')='all' THEN 'section.affaires' ELSE 'devis.rediger' END END; IF cap='devis.rediger' AND NOT is_feature_flag_enabled('devis_staffing_v1') THEN RAISE EXCEPTION 'Module devis non activé'; END IF; IF cap IS NULL OR NOT user_has_cap(cap) THEN RAISE EXCEPTION 'Outil ou droit métier refusé'; END IF; IF _tool IN ('affecter_personne_etape','retirer_personne_etape') AND NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'logistique')) THEN RAISE EXCEPTION 'Rôle admin ou logistique requis pour affecter ou retirer une personne'; END IF; RETURN cap; END $function$
;

-- B2. Seuls changements : les six nouvelles branches avant « Outil interdit ».
CREATE OR REPLACE FUNCTION public.mcp_dispatch_write(_tool text, _p jsonb, _affaire_id uuid, _etape_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE result jsonb; k text; patch jsonb; allowed text[]; a public.affaires; BEGIN PERFORM mcp_assert_write(_tool); IF _tool IN ('ajouter_action_opportunite','mettre_a_jour_opportunite') THEN SELECT * INTO a FROM affaires WHERE id=_affaire_id AND phase='opportunite' AND archived_at IS NULL; IF NOT FOUND THEN RAISE EXCEPTION 'Opportunité non signée requise'; END IF; END IF; IF _tool='creer_opportunite' THEN result:=app_creer_opportunite_client(_p-'email_ids'); IF jsonb_array_length(COALESCE(_p->'email_ids','[]'::jsonb))>0 THEN result:=result || jsonb_build_object('demandes',app_traiter_demande(ARRAY(SELECT jsonb_array_elements_text(_p->'email_ids')::uuid),'rattacher',(result->>'affaire_id')::uuid,NULL,false)); END IF; ELSIF _tool='traiter_demande' THEN result:=app_traiter_demande(ARRAY(SELECT jsonb_array_elements_text(_p->'email_ids_resolus')::uuid),_p->>'action',NULLIF(_p->>'opportunite_id','')::uuid,NULLIF(trim(_p->>'motif'),''),false); ELSIF _tool='ajouter_action_opportunite' THEN result:=app_ajouter_action_opportunite(_affaire_id,(_p->>'type')::public.opp_action_type,_p->>'note',(_p->>'echeance')::date); ELSIF _tool='ajouter_note_chantier' THEN result:=app_ajouter_note_chantier(_affaire_id,_p->>'texte'); ELSIF _tool IN ('modifier_chantier','mettre_a_jour_opportunite') THEN patch:=_p->'patch'; allowed:=CASE WHEN _tool='modifier_chantier' THEN ARRAY['date_montage','date_demontage','lieu','contact_site_nom','contact_site_tel','chef_projet_id','charge_affaires_id','dessinateur_id','statut','montage_nb_techniciens','montage_travail_nuit','montage_nb_semi','montage_nb_20m3','montage_nature_prestation','montage_notes','notes'] ELSE ARRAY['nom','notes','lieu','date_montage','date_demontage','date_evenement_debut','date_evenement_fin','date_pat','date_visite_technique','typologie_future','ca_estime_ht','charge_affaires_id','statut_opportunite'] END; FOR k IN SELECT jsonb_object_keys(patch) LOOP IF NOT k=ANY(allowed) THEN RAISE EXCEPTION 'Champ interdit'; END IF; END LOOP; IF _tool='mettre_a_jour_opportunite' AND patch ? 'statut_opportunite' AND patch->>'statut_opportunite' NOT IN ('a_faire','envoye','a_l_etude','presque_gagne','perdu') THEN RAISE EXCEPTION 'Statut gagné réservé à l''application'; END IF; IF _tool='mettre_a_jour_opportunite' AND patch->>'statut_opportunite'='perdu' THEN IF _p->>'mode' IS DISTINCT FROM 'conversation' THEN RAISE EXCEPTION 'Passage en perdu refusé hors conversation : demande explicite de l''utilisateur requise'; END IF; IF length(trim(COALESCE(_p->>'motif',''))) NOT BETWEEN 1 AND 1900 THEN RAISE EXCEPTION 'Motif obligatoire pour clore en perdu (1 à 1900 caractères)'; END IF; IF a.statut_opportunite IN ('perdu','gagne','termine') THEN RAISE EXCEPTION 'Opportunité déjà gagnée, perdue ou clôturée'; END IF; IF EXISTS(SELECT 1 FROM devis d WHERE d.affaire_id=_affaire_id AND NOT d.est_modele AND d.supprime_le IS NULL AND (d.statut_redaction='signe' OR (NOT d.redige_dans_staffing AND d.statut='signe'))) THEN RAISE EXCEPTION 'Un devis est signé sur cette opportunité : passage en perdu refusé'; END IF; IF _p->>'prochaine_action' IS NOT NULL OR _p->>'jalon' IS NOT NULL THEN RAISE EXCEPTION 'Pas de prochaine action ni de jalon avec un passage en perdu'; END IF; END IF; IF patch<>'{}'::jsonb THEN result:=app_modifier_affaire(_affaire_id,patch); ELSE result:=jsonb_build_object('id',_affaire_id); END IF; IF _tool='mettre_a_jour_opportunite' THEN IF _p->>'prochaine_action' IS NOT NULL THEN PERFORM app_ajouter_action_opportunite(_affaire_id,'note_interne',_p->>'prochaine_action',(_p->>'echeance')::date); END IF; IF _p->>'motif' IS NOT NULL THEN PERFORM app_ajouter_action_opportunite(_affaire_id,'note_interne',CASE WHEN patch->>'statut_opportunite'='perdu' THEN 'Clôturée perdue via Claude (MCP) – motif : '||trim(_p->>'motif') ELSE _p->>'motif' END,NULL); END IF; IF _p->>'jalon' IS NOT NULL THEN IF _p->>'jalon' NOT IN ('qualification','devis_envoye','negociation') THEN RAISE EXCEPTION 'Jalon signature interdit'; END IF; UPDATE opportunite_jalons SET date_prevue=(_p->>'echeance')::date WHERE affaire_id=_affaire_id AND etape::text=_p->>'jalon'; IF NOT FOUND THEN RAISE EXCEPTION 'Jalon absent: initialiser dans l’UI'; END IF; END IF; END IF; ELSIF _tool='creer_etape_logistique' THEN result:=app_creer_etape_logistique(_p-'cle_externe'); ELSIF _tool='modifier_etape_logistique' THEN patch:=_p->'patch'; IF patch ? 'statut' AND patch->>'statut' NOT IN ('propose','valide','fait') THEN RAISE EXCEPTION 'Annulation nécessite motif'; END IF; result:=app_modifier_etape_logistique(_etape_id,patch); ELSIF _tool='deplacer_etape_logistique' THEN result:=deplacer_etape_logistique(_etape_id,(_p->>'nouveau_debut')::date,(_p->>'nouvelle_fin')::date); ELSIF _tool='annuler_etape_logistique' THEN IF length(trim(_p->>'motif')) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Motif obligatoire'; END IF; result:=app_modifier_etape_logistique(_etape_id,jsonb_build_object('statut','annule','commentaire_equipe',_p->>'motif')); ELSIF _tool='affecter_role_projet' THEN result:=app_affecter_role_projet(_affaire_id,(_p->>'role')::public.projet_role,(_p->>'employe_id')::uuid,(_p->>'date_debut')::date,(_p->>'date_fin')::date,NULL,COALESCE((_p->>'remplacer_dates')::boolean,false)); ELSIF _tool IN ('devis_creer_brouillon','devis_remplir','devis_modifier_entete','devis_ajouter_photo','devis_nouvelle_version','devis_soumettre','devis_enregistrer_transfert') THEN result:=devis_mcp_appliquer(_tool,_p,_affaire_id); ELSIF _tool='documents_affaire_televerser' THEN result:=mcp_document_affaire_ajouter(_affaire_id,_p); ELSIF _tool='materiaux_proposer' THEN result:=materiau_proposer_mcp(_affaire_id,_p); ELSIF _tool='fabrication_plan_rattacher' THEN result:=mcp_fabrication_plan_rattacher(_affaire_id,_p); ELSIF _tool='fabrication_piece_modifier' THEN result:=mcp_fabrication_piece_modifier(_affaire_id,_p); ELSIF _tool='fabrication_pieces_ajouter' THEN result:=mcp_fabrication_pieces_ajouter(_affaire_id,_p); ELSIF _tool='affecter_personne_etape' THEN result:=app_affecter_personne_etape(_affaire_id,_p); ELSIF _tool='retirer_personne_etape' THEN result:=app_retirer_personne_etape(_affaire_id,_p); ELSIF _tool='client_enregistrer' THEN result:=mcp_client_enregistrer(_affaire_id,_p); ELSIF _tool='documents_affaire_classer' THEN result:=mcp_documents_affaire_classer(_affaire_id,_p); ELSIF _tool='devis_finaliser' THEN result:=mcp_devis_finaliser_confirme(_affaire_id,_p); ELSIF _tool='devis_marquer_envoye' THEN result:=mcp_devis_marquer_envoye_confirme(_affaire_id,_p); ELSIF _tool='opportunite_signer' THEN result:=mcp_opportunite_signer_confirme(_affaire_id,_p); ELSIF _tool='bon_de_commande_enregistrer' THEN result:=mcp_bon_de_commande_confirme(_affaire_id,_p); ELSE RAISE EXCEPTION 'Outil interdit'; END IF; RETURN result || jsonb_build_object('affaire_id',COALESCE(_affaire_id,(result->>'affaire_id')::uuid)); END $function$
;

-- B3. Seul changement : « AND NOT public.mcp_outil_en_cours('devis_marquer_envoye') ».
CREATE OR REPLACE FUNCTION public.devis_marquer_envoye(_devis_id uuid, _date date, _canal text, _note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d record; v_ht numeric; v_avance boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur requis' USING ERRCODE='42501'; END IF;
  IF auth.jwt()->>'client_id' IS NOT NULL AND NOT public.mcp_outil_en_cours('devis_marquer_envoye') THEN RAISE EXCEPTION 'Envoi réservé à l''application' USING ERRCODE='42501'; END IF;
  IF _canal IS NULL OR _canal NOT IN ('mail','main_propre','progbat','autre') THEN RAISE EXCEPTION 'Canal d''envoi invalide'; END IF;
  SELECT * INTO d FROM devis WHERE id=_devis_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  IF NOT devis_peut_valider(_devis_id) THEN RAISE EXCEPTION 'Envoi réservé au chargé d''affaires de l''affaire ou à un admin' USING ERRCODE='42501'; END IF;
  IF d.statut_redaction NOT IN ('valide','transfere') THEN RAISE EXCEPTION 'Finalisez d''abord le devis (contrôles « Avant de valider »), puis marquez-le envoyé'; END IF;
  IF _date IS NULL OR _date > current_date THEN RAISE EXCEPTION 'La date d''envoi ne peut pas être dans le futur'; END IF;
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
  INSERT INTO opportunite_actions(affaire_id,type,date,texte,auteur_id)
  VALUES(d.affaire_id,'devis_envoye',_date::timestamptz,
    format('Devis %s (R%s) envoyé — canal : %s%s', d.numero, d.version,
      CASE _canal WHEN 'mail' THEN 'mail' WHEN 'main_propre' THEN 'remis en main propre' WHEN 'progbat' THEN 'ProGBat' ELSE 'autre' END,
      CASE WHEN nullif(trim(_note),'') IS NULL THEN '' ELSE ' — '||left(trim(_note),500) END), auth.uid());
  RETURN jsonb_build_object('devis_id',_devis_id,'statut_avance',v_avance,'ca_estime_ht',v_ht);
END $function$
;

-- B4. Seul changement : « AND NOT public.mcp_outil_en_cours('opportunite_signer') ».
CREATE OR REPLACE FUNCTION public.devis_signer_version(_devis_id uuid, _date date, _remplacer_autres boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d record; n int := 0; v_opt int := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur requis' USING ERRCODE='42501'; END IF;
  IF auth.jwt()->>'client_id' IS NOT NULL AND NOT public.mcp_outil_en_cours('opportunite_signer') THEN RAISE EXCEPTION 'Signature réservée à l''application' USING ERRCODE='42501'; END IF;
  SELECT * INTO d FROM devis WHERE id=_devis_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  IF NOT devis_peut_valider(_devis_id) THEN RAISE EXCEPTION 'Droits insuffisants' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM affaires WHERE id=d.affaire_id AND (statut_opportunite='gagne' OR phase='signe')) THEN
    RAISE EXCEPTION 'Passez d''abord l''opportunité en « Gagné »'; END IF;
  IF d.statut_redaction NOT IN ('valide','transfere') THEN RAISE EXCEPTION 'Finalisez d''abord cette version (contrôles « Avant de valider »)'; END IF;
  IF _date IS NULL OR _date > current_date THEN RAISE EXCEPTION 'La date de signature ne peut pas être dans le futur'; END IF;
  IF EXISTS (SELECT 1 FROM devis_familles f JOIN devis_familles g ON g.groupe_options_id=f.groupe_options_id AND g.id<>f.id
               JOIN devis o ON o.famille_id=g.id WHERE f.id=d.famille_id AND o.statut_redaction='signe' AND o.supprime_le IS NULL) THEN
    RAISE EXCEPTION 'Une autre option de ce choix est déjà signée : une seule option par groupe peut être signée'; END IF;
  PERFORM set_config('app.devis_rpc','on',true);
  UPDATE devis SET statut_redaction='signe', date_signature=_date, heures_be_fige=devis_heures_be(_devis_id), updated_at=now() WHERE id=_devis_id;
  IF _remplacer_autres THEN
    UPDATE devis SET statut_redaction='remplace', updated_at=now()
     WHERE affaire_id=d.affaire_id AND famille_id IS NOT DISTINCT FROM d.famille_id AND id<>_devis_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL
       AND statut_redaction IN ('brouillon','a_valider','valide','transfere');
    GET DIAGNOSTICS n = ROW_COUNT;
  END IF;
  v_opt := devis_options_exclure_interne(_devis_id);
  INSERT INTO opportunite_actions(affaire_id,type,texte,auteur_id)
  VALUES(d.affaire_id,'note_interne',format('Devis %s (R%s) signé le %s ; %s autre(s) version(s) remplacée(s)%s', d.numero, coalesce(d.revision,d.version), to_char(_date,'DD/MM/YYYY'), n,
    CASE WHEN v_opt>0 THEN format(' ; %s option(s) non retenue(s)', v_opt) ELSE '' END), auth.uid());
  RETURN jsonb_build_object('devis_id',_devis_id,'remplaces',n,'options_non_retenues',v_opt);
END $function$
;

-- ========================== PARTIE C — PLUS RESTRICTIVE ==========================

-- C1. Seul changement : « PERFORM mcp_assert_legacy_oauth_write('affaire_document_categoriser'); » en tête.
CREATE OR REPLACE FUNCTION public.affaire_document_categoriser(_id uuid, _categorie text, _nom_lisible text, _source text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_src text;
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('affaire_document_categoriser');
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
