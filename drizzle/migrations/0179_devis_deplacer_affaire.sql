-- PROPOSITION À APPROUVER — non appliquée.
-- Devis : « Déplacer vers une autre affaire… » (toute la famille de versions), avec motif obligatoire.
-- Additif : 1 table (journal des déplacements), 9 fonctions nouvelles. Aucune table, donnée, contrainte,
-- déclencheur ni fonction existants ne sont modifiés. Rien n'est supprimé physiquement.
--
-- Constats (lecture seule du 02/12) qui expliquent les choix :
--  * l'index devis_staffing_version_uq impose un rang de version unique PAR AFFAIRE : si l'affaire cible a déjà
--    des devis aux mêmes rangs, la famille déplacée prend les rangs suivants ; le NUMÉRO du devis ne change jamais ;
--  * signer une opportunité demande de choisir à la main son numéro de chantier : la fonction ne signe donc jamais
--    une affaire à la place de l'utilisateur ; un devis signé ne se déplace que vers une affaire déjà signée ;
--  * le journal de fabrication est immuable : ses lignes passées restent sur l'affaire d'origine ;
--  * aucune affectation ni saisie d'heures ne référence aujourd'hui un devis (0 ligne) : s'il en existe un jour,
--    le déplacement est refusé (les déplacer déclencherait notifications et contrôles d'heures) ;
--  * notes de frais, étapes logistiques et documents ne référencent que l'affaire : ils sont comptés, jamais déplacés.

-- 1. Journal des déplacements (historique du devis) ------------------------------------------------
CREATE TABLE public.devis_deplacements_journal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  devis_id uuid NOT NULL REFERENCES public.devis(id) ON DELETE CASCADE,
  famille uuid[] NOT NULL,
  affaire_origine_id uuid NOT NULL,
  affaire_cible_id uuid NOT NULL,
  motif_code text NOT NULL CHECK (motif_code IN ('erreur_rattachement','regroupement','autre')),
  motif_texte text CHECK (motif_texte IS NULL OR length(motif_texte) <= 1000),
  client_choix text CHECK (client_choix IS NULL OR client_choix IN ('garder','cible')),
  origine_archivee boolean NOT NULL DEFAULT false,
  consequences jsonb NOT NULL DEFAULT '{}'::jsonb,
  auteur uuid NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  CHECK (motif_code <> 'autre' OR length(btrim(coalesce(motif_texte,''))) >= 3),
  CHECK (affaire_origine_id <> affaire_cible_id)
);
CREATE INDEX devis_deplacements_journal_devis ON public.devis_deplacements_journal (devis_id, cree_le DESC);
CREATE INDEX devis_deplacements_journal_famille ON public.devis_deplacements_journal USING gin (famille);
-- Lecture seule par ceux qui lisent déjà le devis ; aucune écriture directe (fonction uniquement).
REVOKE ALL ON public.devis_deplacements_journal FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.devis_deplacements_journal TO authenticated;
GRANT ALL ON public.devis_deplacements_journal TO service_role;
ALTER TABLE public.devis_deplacements_journal ENABLE ROW LEVEL SECURITY;
CREATE POLICY devis_deplacements_journal_lecture ON public.devis_deplacements_journal
  FOR SELECT TO authenticated USING (public.devis_peut_lire(devis_id));

-- 2. Famille de versions d'un devis (interne) : racine puis toutes les versions qui en descendent --
CREATE FUNCTION public.devis_deplacement_famille_interne(_devis_id uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH RECURSIVE haut AS (
    SELECT d.id, d.version_precedente_id, d.affaire_id, 1 n FROM devis d WHERE d.id=_devis_id
    UNION ALL
    SELECT p.id, p.version_precedente_id, p.affaire_id, h.n+1 FROM haut h
      JOIN devis p ON p.id=h.version_precedente_id AND p.affaire_id=h.affaire_id WHERE h.n<100),
  racine AS (SELECT id, affaire_id FROM haut ORDER BY n DESC LIMIT 1),
  bas AS (
    SELECT r.id, r.affaire_id, 1 n FROM racine r
    UNION ALL
    SELECT c.id, c.affaire_id, b.n+1 FROM bas b
      JOIN devis c ON c.version_precedente_id=b.id AND c.affaire_id=b.affaire_id WHERE b.n<100)
  SELECT coalesce(array_agg(DISTINCT id), ARRAY[]::uuid[]) FROM bas;
$$;
REVOKE ALL ON FUNCTION public.devis_deplacement_famille_interne(uuid) FROM PUBLIC, anon, authenticated;

-- 3. Droit sur une affaire (interne) : admin, ou chargé d'affaires de l'affaire (même règle que la validation) --
CREATE FUNCTION public.devis_deplacement_droit_interne(_affaire_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT is_admin() OR EXISTS (SELECT 1 FROM affaires a WHERE a.id=_affaire_id
     AND a.charge_affaires_id=auth.uid() AND current_user_has_capability('devis.rediger'));
$$;
REVOKE ALL ON FUNCTION public.devis_deplacement_droit_interne(uuid) FROM PUBLIC, anon, authenticated;

-- 4. Pièces de fabrication reprises de la famille, avec leurs groupes (interne) --------------------
CREATE FUNCTION public.devis_deplacement_pieces_interne(_famille uuid[], _origine uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH s0 AS (
    SELECT p.id, p.groupe_id FROM fabrication_pieces p
    WHERE p.affaire_id=_origine AND (p.devis_famille_id=ANY(_famille)
       OR p.devis_ligne_id IN (SELECT l.id FROM devis_lignes l WHERE l.devis_id=ANY(_famille))))
  SELECT coalesce(array_agg(DISTINCT x), ARRAY[]::uuid[]) FROM (
    SELECT id x FROM s0 UNION SELECT groupe_id FROM s0 WHERE groupe_id IS NOT NULL) t;
$$;
REVOKE ALL ON FUNCTION public.devis_deplacement_pieces_interne(uuid[],uuid) FROM PUBLIC, anon, authenticated;

-- 5. Conséquences détectées et blocages (interne). _cible peut être NULL (avant le choix de l'affaire). --
CREATE FUNCTION public.devis_deplacement_consequences_interne(_devis_id uuid, _cible uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d record; o record; c record; fam uuid[]; pcs uuid[]; objs uuid[]; b text[] := ARRAY[]::text[];
  v_max int := 0; v_collision boolean := false; renum jsonb := '[]'::jsonb;
  n_pieces int; n_valid int; n_sig int; n_docs int; n_mixtes int; n_codes int := 0;
  n_obj int; n_obj_util int; n_refs int := 0; n_aff int; n_heures int;
  n_penny int; penny_nums text[]; penny_cours boolean; v_signe boolean; v_fige boolean; v_repris boolean;
  restes jsonb; vide boolean; v_diff boolean := false;
BEGIN
  SELECT * INTO d FROM devis WHERE id=_devis_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  fam := devis_deplacement_famille_interne(_devis_id);
  pcs := devis_deplacement_pieces_interne(fam, d.affaire_id);
  SELECT coalesce(array_agg(f.id), ARRAY[]::uuid[]) INTO objs FROM fabrication_objets f WHERE f.devis_id=ANY(fam);
  SELECT a.id,a.numero,a.code_opportunite,a.nom,a.phase,a.archived_at,a.client_id,coalesce(cl.nom,a.client) client_nom
    INTO o FROM affaires a LEFT JOIN clients cl ON cl.id=a.client_id WHERE a.id=d.affaire_id;

  SELECT count(*) FILTER (WHERE NOT p.est_groupe AND p.supprime_le IS NULL) INTO n_pieces FROM fabrication_pieces p WHERE p.id=ANY(pcs);
  SELECT count(*) INTO n_valid FROM fabrication_piece_metiers m JOIN fabrication_pieces p ON p.id=m.piece_id
    WHERE p.id=ANY(pcs) AND NOT p.est_groupe AND p.supprime_le IS NULL AND m.statut='termine';
  SELECT count(*) INTO n_sig FROM fabrication_signalements s WHERE s.piece_id=ANY(pcs);
  SELECT count(*) INTO n_docs FROM fabrication_documents fd WHERE fd.piece_id=ANY(pcs);
  SELECT count(*) INTO n_mixtes FROM fabrication_pieces p WHERE p.groupe_id=ANY(pcs) AND NOT p.id=ANY(pcs);
  n_obj := cardinality(objs);
  SELECT count(*) INTO n_obj_util FROM fabrication_objets f WHERE f.id=ANY(objs) AND (
       EXISTS (SELECT 1 FROM heures_saisies h WHERE h.fabrication_objet_id=f.id)
    OR EXISTS (SELECT 1 FROM assignation_objets x WHERE x.objet_id=f.id)
    OR EXISTS (SELECT 1 FROM staffing_plan_object x WHERE x.objet_id=f.id)
    OR EXISTS (SELECT 1 FROM staffing_plan_step x WHERE x.objet_id=f.id)
    OR EXISTS (SELECT 1 FROM fabrication_objets_photos x WHERE x.objet_id=f.id)
    OR EXISTS (SELECT 1 FROM affaire_documents x WHERE x.objet_id=f.id OR x.fabrication_objet_id=f.id)
    OR EXISTS (SELECT 1 FROM atelier_planning x WHERE x.objet_id=f.id));
  SELECT count(*) INTO n_aff FROM assignations s WHERE s.devis_id=ANY(fam);
  SELECT count(*) INTO n_heures FROM heures_saisies h WHERE h.devis_id=ANY(fam);
  SELECT count(*) FILTER (WHERE x.pennylane_quote_id IS NOT NULL),
         array_agg(x.pennylane_numero ORDER BY x.version) FILTER (WHERE x.pennylane_quote_id IS NOT NULL AND x.pennylane_numero IS NOT NULL),
         coalesce(bool_or(x.pennylane_quote_id IS NULL AND x.pennylane_etat='en_cours' AND x.pennylane_transfere_le > now() - interval '10 minutes'), false),
         coalesce(bool_or(x.statut_redaction='signe' AND x.supprime_le IS NULL), false),
         coalesce(bool_or(x.statut::text IN ('facture','en_cours','termine','cloture') OR x.livre_le IS NOT NULL), false),
         coalesce(bool_or(x.statut_redaction IN ('valide','signe') AND x.supprime_le IS NULL AND NOT x.archive), false)
    INTO n_penny, penny_nums, penny_cours, v_signe, v_fige, v_repris FROM devis x WHERE x.id=ANY(fam);

  -- Ce qui ne référence que l'affaire d'origine : compté, jamais déplacé.
  restes := jsonb_build_object(
    'devis', (SELECT count(*) FROM devis x WHERE x.affaire_id=o.id AND NOT x.est_modele AND NOT x.id=ANY(fam)),
    'affectations', (SELECT count(*) FROM assignations s WHERE s.affaire_id=o.id AND (s.devis_id IS NULL OR NOT s.devis_id=ANY(fam))),
    'heures', (SELECT count(*) FROM heures_saisies h WHERE h.affaire_id=o.id AND (h.devis_id IS NULL OR NOT h.devis_id=ANY(fam))),
    'notes_frais', (SELECT count(*) FROM notes_de_frais n WHERE n.affaire_id=o.id),
    'pieces', (SELECT count(*) FROM fabrication_pieces p WHERE p.affaire_id=o.id AND p.supprime_le IS NULL AND NOT p.est_groupe AND NOT p.id=ANY(pcs)),
    'objets_historiques', (SELECT count(*) FROM fabrication_objets f WHERE f.affaire_id=o.id AND NOT f.id=ANY(objs)),
    'etapes_logistiques', (SELECT count(*) FROM affaire_etapes_logistiques e WHERE e.affaire_id=o.id),
    'documents', (SELECT count(*) FROM affaire_documents x WHERE x.affaire_id=o.id AND x.deleted_at IS NULL));
  vide := NOT EXISTS (SELECT 1 FROM jsonb_each_text(restes) r WHERE r.value::int > 0);

  IF v_fige THEN b := b || 'Un devis de cette famille est en production, livré ou facturé : il ne peut pas être déplacé.'::text; END IF;
  IF penny_cours THEN b := b || 'Un transfert Pennylane de ce devis est en cours : réessayez dans quelques minutes.'::text; END IF;
  IF n_aff + n_heures > 0 THEN b := b || format('%s affectation(s) du planning et %s saisie(s) d''heures sont rattachées à ce devis : à traiter à la main avant le déplacement.', n_aff, n_heures); END IF;
  IF n_docs > 0 THEN b := b || format('%s document(s) sont joints aux pièces de fabrication de ce devis : ils appartiennent à l''affaire d''origine.', n_docs); END IF;
  IF n_mixtes > 0 THEN b := b || 'Des pièces de fabrication de ce devis sont regroupées avec des pièces d''un autre devis : défaites le regroupement d''abord.'::text; END IF;
  IF n_obj_util > 0 THEN b := b || format('%s objet(s) de l''ancienne fabrication liés à ce devis portent des heures, du planning ou des photos : à traiter à la main.', n_obj_util); END IF;

  -- Toujours lu (ligne vide si _cible est NULL), pour que « c » soit défini dans tous les cas.
  SELECT a.id,a.numero,a.code_opportunite,a.nom,a.phase,a.statut,a.statut_opportunite,a.archived_at,a.client_id,a.client_contact_id,
         coalesce(cl.nom,a.client) client_nom INTO c FROM affaires a LEFT JOIN clients cl ON cl.id=a.client_id WHERE a.id=_cible;
  IF _cible IS NOT NULL THEN
    IF c.id IS NULL THEN RETURN NULL; END IF;
    v_diff := d.client_id IS DISTINCT FROM c.client_id;
    SELECT coalesce(max(x.version),0) INTO v_max FROM devis x WHERE x.affaire_id=_cible AND x.redige_dans_staffing AND NOT x.est_modele;
    v_collision := EXISTS (SELECT 1 FROM devis x JOIN devis t ON t.affaire_id=_cible AND t.redige_dans_staffing AND NOT t.est_modele AND t.version=x.version WHERE x.id=ANY(fam));
    IF v_collision THEN
      SELECT jsonb_agg(jsonb_build_object('id',r.id,'numero',r.numero,'de',r.version,'vers',v_max+r.rn) ORDER BY r.rn) INTO renum
      FROM (SELECT x.id,x.numero,x.version,row_number() OVER (ORDER BY x.version,x.created_at,x.id) rn FROM devis x WHERE x.id=ANY(fam)) r;
    END IF;
    SELECT count(*) INTO n_codes FROM fabrication_pieces p WHERE p.id=ANY(pcs) AND p.code IS NOT NULL AND p.supprime_le IS NULL AND NOT p.est_groupe
      AND EXISTS (SELECT 1 FROM fabrication_pieces t WHERE t.affaire_id=_cible AND t.code IS NOT NULL AND t.supprime_le IS NULL AND NOT t.est_groupe AND lower(t.code)=lower(p.code));
    SELECT count(*) INTO n_refs FROM fabrication_objets f WHERE f.id=ANY(objs)
      AND EXISTS (SELECT 1 FROM fabrication_objets t WHERE t.affaire_id=_cible AND t.reference=f.reference);
    IF c.id=o.id THEN b := b || 'Le devis est déjà rattaché à cette affaire.'::text; END IF;
    IF c.archived_at IS NOT NULL THEN b := b || 'L''affaire cible est archivée.'::text; END IF;
    IF c.statut::text='annule' THEN b := b || 'L''affaire cible est annulée.'::text; END IF;
    IF c.phase='opportunite' AND c.statut_opportunite::text='perdu' THEN b := b || 'L''affaire cible est une opportunité perdue.'::text; END IF;
    IF v_signe AND c.phase<>'signe' THEN b := b || 'Ce devis est signé et l''affaire cible est encore une opportunité : signez-la d''abord (son numéro de chantier se choisit à la signature), puis déplacez le devis.'::text;
    ELSIF (cardinality(pcs) > 0 OR n_obj > 0) AND c.phase<>'signe' THEN b := b || 'Ce devis a des objets en fabrication : l''affaire cible doit être signée.'::text; END IF;
    IF n_codes > 0 THEN b := b || format('%s repère(s) de pièces existent déjà dans l''affaire cible : renommez-les avant le déplacement.', n_codes); END IF;
    IF n_refs > 0 THEN b := b || format('%s référence(s) d''objets de l''ancienne fabrication existent déjà dans l''affaire cible.', n_refs); END IF;
    IF EXISTS (SELECT 1 FROM devis x JOIN devis t ON t.affaire_id=_cible AND t.cle_externe=x.cle_externe WHERE x.id=ANY(fam) AND x.cle_externe IS NOT NULL) THEN
      b := b || 'Un devis de l''affaire cible porte déjà la même clé externe.'::text; END IF;
  END IF;

  RETURN jsonb_build_object(
    'devis', jsonb_build_object('id',d.id,'numero',d.numero,'version',d.version,'statut',d.statut_redaction),
    'famille', (SELECT jsonb_agg(jsonb_build_object('id',x.id,'numero',x.numero,'version',x.version,'statut',x.statut_redaction,
        'supprime',x.supprime_le IS NOT NULL) ORDER BY x.version,x.created_at) FROM devis x WHERE x.id=ANY(fam)),
    'origine', jsonb_build_object('id',o.id,'numero',o.numero,'nom',o.nom,'phase',o.phase,'client_nom',o.client_nom),
    'cible', CASE WHEN _cible IS NULL THEN NULL ELSE jsonb_build_object('id',c.id,'numero',c.numero,'nom',c.nom,'phase',c.phase,'client_nom',c.client_nom) END,
    'contenu', jsonb_build_object(
        'lignes', (SELECT count(*) FROM devis_lignes l WHERE l.devis_id=ANY(fam)),
        'images', (SELECT count(*) FROM devis_photos p WHERE p.devis_id=ANY(fam) AND p.deleted_at IS NULL),
        'pieces_jointes', (SELECT count(*) FROM devis_exports e WHERE e.devis_id=ANY(fam))),
    'client', jsonb_build_object('different', v_diff,
        'devis_nom', (SELECT cl.nom FROM clients cl WHERE cl.id=d.client_id),
        'cible_nom', CASE WHEN _cible IS NULL THEN NULL ELSE c.client_nom END,
        'cible_renseigne', CASE WHEN _cible IS NULL THEN NULL ELSE c.client_id IS NOT NULL END),
    'pennylane', jsonb_build_object('transferes', n_penny, 'numeros', coalesce(to_jsonb(penny_nums),'[]'::jsonb), 'en_cours', penny_cours),
    'fabrication', jsonb_build_object('pieces', n_pieces, 'validations', n_valid, 'signalements', n_sig, 'objets_historiques', n_obj),
    'lies_devis', jsonb_build_object('affectations', n_aff, 'heures', n_heures),
    'restent_origine', restes, 'origine_vide', vide,
    'signe', v_signe, 'reprise_fabrication', v_repris,
    'versions', renum, 'blocages', to_jsonb(b));
END $$;
REVOKE ALL ON FUNCTION public.devis_deplacement_consequences_interne(uuid,uuid) FROM PUBLIC, anon, authenticated;

-- 6. Lecture des conséquences avant confirmation (admins et chargés d'affaires des DEUX affaires) ---
CREATE FUNCTION public.devis_deplacement_consequences(_devis_id uuid, _cible uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_origine uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur requis' USING ERRCODE='42501'; END IF;
  SELECT affaire_id INTO v_origine FROM devis WHERE id=_devis_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL AND affaire_id IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  IF NOT devis_deplacement_droit_interne(v_origine) THEN
    RAISE EXCEPTION 'Réservé aux admins et au chargé d''affaires de l''affaire d''origine' USING ERRCODE='42501'; END IF;
  IF _cible IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM affaires WHERE id=_cible) THEN RAISE EXCEPTION 'Affaire cible introuvable'; END IF;
    IF NOT devis_deplacement_droit_interne(_cible) THEN
      RAISE EXCEPTION 'Réservé aux admins et au chargé d''affaires de l''affaire cible' USING ERRCODE='42501'; END IF;
  END IF;
  RETURN devis_deplacement_consequences_interne(_devis_id, _cible);
END $$;
REVOKE ALL ON FUNCTION public.devis_deplacement_consequences(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_deplacement_consequences(uuid,uuid) TO authenticated, service_role;

-- 7. Recherche de l'affaire cible (numéro, code d'opportunité, nom, client) parmi celles où l'on a le droit --
CREATE FUNCTION public.devis_deplacement_cibles(_devis_id uuid, _recherche text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_origine uuid; v_admin boolean := is_admin(); v_cap boolean := current_user_has_capability('devis.rediger');
  mots text[] := regexp_split_to_array(lower(btrim(coalesce(_recherche,''))), '\s+');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur requis' USING ERRCODE='42501'; END IF;
  SELECT affaire_id INTO v_origine FROM devis WHERE id=_devis_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL AND affaire_id IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  IF NOT devis_deplacement_droit_interne(v_origine) THEN
    RAISE EXCEPTION 'Réservé aux admins et au chargé d''affaires de l''affaire d''origine' USING ERRCODE='42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'numero',t.numero,'code_opportunite',t.code_opportunite,'nom',t.nom,
      'client_nom',t.client_nom,'phase',t.phase) ORDER BY t.rang),'[]'::jsonb)
    FROM (SELECT a.id,a.numero,a.code_opportunite,a.nom,a.phase,coalesce(cl.nom,a.client) client_nom,
            row_number() OVER (ORDER BY (a.phase='signe') DESC, a.created_at DESC) rang
          FROM affaires a LEFT JOIN clients cl ON cl.id=a.client_id
          WHERE a.id<>v_origine AND a.archived_at IS NULL AND a.statut::text<>'annule'
            AND (v_admin OR (v_cap AND a.charge_affaires_id=auth.uid()))
            AND NOT EXISTS (SELECT 1 FROM unnest(mots) m WHERE m<>'' AND position(m IN lower(concat_ws(' ',a.numero,a.code_opportunite,a.nom,cl.nom,a.client)))=0)
          ORDER BY (a.phase='signe') DESC, a.created_at DESC LIMIT 30) t);
END $$;
REVOKE ALL ON FUNCTION public.devis_deplacement_cibles(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_deplacement_cibles(uuid,text) TO authenticated, service_role;

-- 8. Le déplacement, en une seule transaction -----------------------------------------------------
-- _client : 'garder' (client du devis) ou 'cible' (client de l'affaire cible) ; obligatoire seulement si les clients diffèrent.
-- _archiver_origine : archive l'affaire d'origine UNIQUEMENT si plus rien ne la référence (réversible : archived_at).
CREATE FUNCTION public.devis_deplacer(_devis_id uuid, _cible uuid, _motif text, _motif_texte text DEFAULT NULL,
  _client text DEFAULT NULL, _archiver_origine boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d record; o record; c record; fam uuid[]; pcs uuid[]; v_cons jsonb; v_max int; v_collision boolean;
  v_texte text := nullif(btrim(coalesce(_motif_texte,'')),''); v_libelle text; v_archivee boolean := false; v_nb int; v_code text;
  v_k1 text; v_k2 text; v_suite text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur requis' USING ERRCODE='42501'; END IF;
  IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'Déplacement réservé à l''application' USING ERRCODE='42501'; END IF;
  IF _motif IS NULL OR _motif NOT IN ('erreur_rattachement','regroupement','autre') THEN RAISE EXCEPTION 'Motif obligatoire'; END IF;
  IF _motif='autre' AND length(coalesce(v_texte,''))<3 THEN RAISE EXCEPTION 'Précisez le motif'; END IF;
  IF length(coalesce(v_texte,''))>1000 THEN RAISE EXCEPTION 'Motif trop long (1 000 caractères au plus)'; END IF;
  IF _cible IS NULL THEN RAISE EXCEPTION 'Affaire cible obligatoire'; END IF;
  SELECT * INTO d FROM devis WHERE id=_devis_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL AND affaire_id IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  -- Mêmes verrous que la création de versions et la reprise de fabrication, pris dans un ordre fixe.
  v_k1 := least(d.affaire_id::text,_cible::text); v_k2 := greatest(d.affaire_id::text,_cible::text);
  PERFORM pg_advisory_xact_lock(hashtext('devis_version:'||v_k1)); PERFORM pg_advisory_xact_lock(hashtext('devis_version:'||v_k2));
  PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||v_k1,0)); PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||v_k2,0));
  SELECT * INTO d FROM devis WHERE id=_devis_id FOR UPDATE;
  SELECT * INTO o FROM affaires WHERE id=d.affaire_id FOR UPDATE;
  SELECT * INTO c FROM affaires WHERE id=_cible FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Affaire cible introuvable'; END IF;
  IF NOT devis_deplacement_droit_interne(o.id) OR NOT devis_deplacement_droit_interne(c.id) THEN
    RAISE EXCEPTION 'Réservé aux admins et aux chargés d''affaires des deux affaires' USING ERRCODE='42501'; END IF;
  fam := devis_deplacement_famille_interne(_devis_id);
  PERFORM 1 FROM devis WHERE id=ANY(fam) FOR UPDATE;
  v_cons := devis_deplacement_consequences_interne(_devis_id, _cible);
  IF jsonb_array_length(v_cons->'blocages') > 0 THEN RAISE EXCEPTION '%', v_cons->'blocages'->>0; END IF;
  IF (v_cons->'client'->>'different')::boolean THEN
    IF _client IS NULL OR _client NOT IN ('garder','cible') THEN RAISE EXCEPTION 'Choisissez le client à conserver'; END IF;
    IF _client='cible' AND c.client_id IS NULL THEN RAISE EXCEPTION 'L''affaire cible n''a pas de client : gardez le client du devis'; END IF;
  ELSE _client := NULL; END IF;
  pcs := devis_deplacement_pieces_interne(fam, o.id);
  v_collision := jsonb_array_length(v_cons->'versions') > 0;
  SELECT coalesce(max(version),0) INTO v_max FROM devis WHERE affaire_id=_cible AND redige_dans_staffing AND NOT est_modele;

  PERFORM set_config('app.devis_rpc','on',true);
  -- Le devis et toute sa famille changent d'affaire ; le numéro n'est jamais modifié.
  UPDATE devis x SET affaire_id=_cible,
      version=CASE WHEN v_collision THEN v_max + r.rn ELSE x.version END,
      client_id=CASE WHEN _client='cible' THEN c.client_id ELSE x.client_id END,
      contact_id=CASE WHEN _client='cible' THEN c.client_contact_id ELSE x.contact_id END,
      updated_at=now()
    FROM (SELECT id, row_number() OVER (ORDER BY version,created_at,id)::int rn FROM devis WHERE id=ANY(fam)) r
    WHERE x.id=r.id;
  GET DIAGNOSTICS v_nb = ROW_COUNT;
  -- Fabrication : seules les pièces reprises de ce devis suivent (groupes d'abord), avec leurs validations et signalements.
  UPDATE fabrication_pieces SET affaire_id=_cible WHERE id=ANY(pcs) AND est_groupe;
  UPDATE fabrication_pieces SET affaire_id=_cible WHERE id=ANY(pcs) AND NOT est_groupe;
  UPDATE fabrication_signalements SET affaire_id=_cible WHERE piece_id=ANY(pcs);
  -- Ancienne fabrication : objets liés au devis et jamais utilisés (sinon blocage plus haut) ; le lot reste à l'origine.
  UPDATE fabrication_objets SET affaire_id=_cible, lot_id=NULL WHERE devis_id=ANY(fam);
  -- Affaire cible signée : reprise de fabrication habituelle (sans doublon), sans jamais bloquer le déplacement.
  IF c.phase='signe' AND (v_cons->>'reprise_fabrication')::boolean THEN
    BEGIN
      PERFORM fabrication_reprendre_interne(_cible);
    EXCEPTION WHEN others THEN
      v_code := SQLSTATE;
      INSERT INTO fabrication_journal(affaire_id,evenement,acteur_id,acteur_libelle,motif)
      VALUES(_cible,'reprise_erreur',auth.uid(),'Système','Reprise à faire à la main après déplacement de devis (SQLSTATE '||v_code||')');
    END;
  END IF;
  -- Archivage réversible de l'affaire d'origine, seulement si plus rien ne la référence.
  IF _archiver_origine AND (v_cons->>'origine_vide')::boolean THEN
    UPDATE affaires SET archived_at=now() WHERE id=o.id AND archived_at IS NULL;
    v_archivee := FOUND;
  END IF;
  INSERT INTO devis_deplacements_journal(devis_id,famille,affaire_origine_id,affaire_cible_id,motif_code,motif_texte,client_choix,origine_archivee,consequences,auteur)
  VALUES(_devis_id,fam,o.id,c.id,_motif,v_texte,_client,v_archivee,v_cons,auth.uid());
  v_libelle := CASE _motif WHEN 'erreur_rattachement' THEN 'erreur de rattachement' WHEN 'regroupement' THEN 'regroupement' ELSE 'autre' END;
  v_suite := format(' — motif : %s%s', v_libelle, coalesce(' — '||v_texte,''));
  INSERT INTO opportunite_actions(affaire_id,type,texte,auteur_id) VALUES
    (o.id,'note_interne',format('Devis %s%s déplacé vers l''affaire %s « %s »%s%s', d.numero,
       CASE WHEN v_nb>1 THEN format(' et ses %s autres versions', v_nb-1) ELSE '' END, c.numero, c.nom, v_suite,
       CASE WHEN v_archivee THEN ' ; cette affaire, vide, a été archivée' ELSE '' END), auth.uid()),
    (c.id,'note_interne',format('Devis %s%s reçu depuis l''affaire %s « %s »%s', d.numero,
       CASE WHEN v_nb>1 THEN format(' et ses %s autres versions', v_nb-1) ELSE '' END, o.numero, o.nom, v_suite), auth.uid());
  RETURN jsonb_build_object('devis_id',_devis_id,'affaire_cible_id',c.id,'affaire_origine_id',o.id,'versions_deplacees',v_nb,
    'origine_archivee',v_archivee,'consequences',v_cons);
END $$;
REVOKE ALL ON FUNCTION public.devis_deplacer(uuid,uuid,text,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_deplacer(uuid,uuid,text,text,text,boolean) TO authenticated, service_role;

-- 9. Historique lisible des déplacements, pour l'éditeur (toute version de la famille) -------------
CREATE FUNCTION public.devis_deplacements_historique(_devis_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT devis_peut_lire(_devis_id) THEN RAISE EXCEPTION 'Droits insuffisants' USING ERRCODE='42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',j.id,'cree_le',j.cree_le,'motif_code',j.motif_code,'motif_texte',j.motif_texte,
      'auteur_nom',coalesce(nullif(btrim(p.full_name),''),'Utilisateur'),'origine_archivee',j.origine_archivee,'client_choix',j.client_choix,
      'origine_numero',ao.numero,'origine_nom',ao.nom,'cible_numero',ac.numero,'cible_nom',ac.nom) ORDER BY j.cree_le DESC),'[]'::jsonb)
    FROM devis_deplacements_journal j LEFT JOIN profiles p ON p.id=j.auteur
    LEFT JOIN affaires ao ON ao.id=j.affaire_origine_id LEFT JOIN affaires ac ON ac.id=j.affaire_cible_id
    WHERE j.famille @> ARRAY[_devis_id]);
END $$;
REVOKE ALL ON FUNCTION public.devis_deplacements_historique(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_deplacements_historique(uuid) TO authenticated, service_role;
