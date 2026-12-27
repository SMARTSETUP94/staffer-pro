-- PROPOSITION — NON APPLIQUÉE
-- Connecteur Claude, lot « heures » (version 2.16.0).
-- PARTIE A — UNIQUEMENT DES FONCTIONS NOUVELLES. Aucune fonction, table, politique ni donnée existante modifiée.
-- Peut s'appliquer seule : la lecture « mes_heures » fonctionne alors ; « heures_enregistrer » attend la partie B.
-- Aucun taux, aucun salaire, aucun coût n'est lu, écrit ni renvoyé.

-- ------------------------------------------------------------------ A0. Témoin des écritures : vrai seulement quand la partie B a ouvert l'outil.

CREATE FUNCTION public.mcp_heures_pretes() RETURNS boolean
LANGUAGE sql STABLE SET search_path TO '' AS $function$
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid = 'public.mcp_assert_write(text)'::regprocedure AND p.prosrc LIKE '%heures_enregistrer%');
$function$;

-- ------------------------------------------------------------------ A1. Lecture : MES heures, mes jours prévus, mes droits

-- Uniquement la ou les fiches salarié reliées au compte connecté (employes.profile_id). Jamais les heures d'une autre personne.
CREATE FUNCTION public.mcp_mes_heures(_du date, _au date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_uid uuid := auth.uid(); v_ids uuid[]; v_emp public.employes;
BEGIN
  IF v_uid IS NULL OR NOT public.user_has_cap('api.mcp') OR NOT public.user_has_cap('heures.personnelles.saisir') THEN
    RAISE EXCEPTION 'Droit métier insuffisant' USING ERRCODE = '42501'; END IF;
  IF _du IS NULL OR _au IS NULL OR _au < _du OR _au - _du > 61 THEN RAISE EXCEPTION 'Période de 62 jours au plus'; END IF;
  SELECT array_agg(e.id) INTO v_ids FROM public.employes e WHERE e.profile_id = v_uid;
  SELECT * INTO v_emp FROM public.employes e WHERE e.profile_id = v_uid
    ORDER BY (e.actif AND e.fusionne_dans IS NULL) DESC, e.created_at, e.id LIMIT 1;
  RETURN jsonb_build_object(
    'employe', CASE WHEN v_emp.id IS NULL THEN NULL ELSE jsonb_build_object('id', v_emp.id, 'prenom', v_emp.prenom, 'nom', v_emp.nom) END,
    'fiche_absente', v_emp.id IS NULL,
    'rows', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', h.id, 'date', h.date, 'affaire', jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom),
        'metier_id', h.metier_id, 'metier', m.libelle, 'heures', h.heures_reelles, 'heures_nuit', h.heures_nuit,
        'heure_debut', to_char(h.heure_debut, 'HH24:MI'), 'heure_fin', to_char(h.heure_fin, 'HH24:MI'), 'pause_minutes', h.duree_pause_minutes,
        'etape', h.etape_chantier, 'commentaire', h.commentaire, 'statut', h.statut, 'motif_rejet', h.motif_rejet, 'saisi_par_chef', h.saisi_par_chef)
        ORDER BY h.date, a.numero, h.created_at, h.id)
      FROM public.heures_saisies h JOIN public.affaires a ON a.id = h.affaire_id LEFT JOIN public.metiers m ON m.id = h.metier_id
      WHERE h.employe_id = ANY(v_ids) AND h.date BETWEEN _du AND _au), '[]'::jsonb),
    -- Même source que qui_est_ou : les affectations du planning, sans autre filtre ; matin et après-midi regroupés.
    'jours_prevus', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'date', x.date, 'affaire', jsonb_build_object('id', x.affaire_id, 'numero', x.numero, 'nom', x.nom),
        'etape', x.etape, 'heure_debut', to_char(x.debut, 'HH24:MI'), 'heure_fin', to_char(x.fin, 'HH24:MI'))
        ORDER BY x.date, x.numero, x.debut, x.etape)
      FROM (SELECT s.date, s.affaire_id, a.numero, a.nom, coalesce(t.type::text, s.phase, s.type_operation) AS etape,
              min(coalesce(s.heure_debut, t.heure_debut)) AS debut, max(coalesce(s.heure_fin, t.heure_fin)) AS fin
            FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id
            LEFT JOIN public.affaire_etapes_logistiques t ON t.id = s.etape_logistique_id
            WHERE s.employe_id = ANY(v_ids) AND s.date BETWEEN _du AND _au
            GROUP BY 1, 2, 3, 4, 5) x), '[]'::jsonb),
    'droits', jsonb_build_object(
      'equipe', public.user_has_cap('heures.equipe.saisir') AND public.is_chef_global(),
      'valider', public.user_has_cap('heures.valider')));
END $function$;

-- ------------------------------------------------------------------ A2. Empreinte des lignes existantes (personne, jour)

-- _lignes : tableau d'objets { employe_id, date }. Toutes les lignes existantes de ces personnes ces jours-là, toutes affaires.
CREATE FUNCTION public.mcp_heures_empreinte(_lignes jsonb) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.user_has_cap('api.mcp') THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF NOT (public.user_has_cap('heures.equipe.saisir') AND public.is_chef_global()) AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(_lignes) l WHERE NOT EXISTS (
      SELECT 1 FROM public.employes e WHERE e.id = (l.value->>'employe_id')::uuid AND e.profile_id = auth.uid())) THEN
    RAISE EXCEPTION 'Heures d''une autre personne : accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT md5(coalesce(jsonb_agg(to_jsonb(h) ORDER BY h.id), '[]'::jsonb)::text) FROM public.heures_saisies h
    WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(_lignes) l
      JOIN public.employes e ON e.id = (l.value->>'employe_id')::uuid
      JOIN public.employes f ON f.id = e.id OR f.profile_id = e.profile_id
      WHERE f.id = h.employe_id AND h.date = (l.value->>'date')::date));
END $function$;

-- ------------------------------------------------------------------ A3. Contrôle complet d'une demande (aperçu ET confirmation)

-- _p : { statut, remplacer, lignes }. Ne modifie rien. Lève une erreur si la demande est refusée en bloc.
CREATE FUNCTION public.mcp_heures_analyser(_p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_statut text := _p->>'statut';
  v_remplacer boolean := coalesce((_p->>'remplacer')::boolean, false);
  v_aujourdhui date := (now() AT TIME ZONE 'Europe/Paris')::date;
  v_personnelles boolean; v_equipe boolean; v_valider boolean;
  v_moi uuid; v_emp public.employes; v_aff public.affaires; h public.heures_saisies;
  l jsonb; i integer := 0; v_date date; v_heures numeric; v_nuit numeric; v_pause numeric; v_metier integer;
  v_sortie jsonb := '[]'::jsonb; v_cles text[] := '{}'; v_cle text;
  v_nb integer; v_valides integer; v_rejetees integer; v_somme numeric; v_etat text; v_raison text; v_perdus text[];
  v_totaux jsonb := '[]'::jsonb; v_avert jsonb := '[]'::jsonb; t record; v_total numeric; v_ecrire integer; v_raisons text;
BEGIN
  IF v_uid IS NULL OR NOT public.user_has_cap('api.mcp') OR NOT public.user_has_cap('api.mcp.write') THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF v_statut IS NULL OR v_statut NOT IN ('brouillon','soumis','valide') THEN RAISE EXCEPTION 'Statut refusé : brouillon, soumis ou valide'; END IF;
  IF jsonb_typeof(_p->'lignes') IS DISTINCT FROM 'array' OR jsonb_array_length(_p->'lignes') NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'De 1 à 60 lignes'; END IF;
  v_personnelles := public.user_has_cap('heures.personnelles.saisir');
  v_equipe := public.user_has_cap('heures.equipe.saisir') AND public.is_chef_global();
  v_valider := public.user_has_cap('heures.valider');
  SELECT e.id INTO v_moi FROM public.employes e WHERE e.profile_id = v_uid
    ORDER BY (e.actif AND e.fusionne_dans IS NULL) DESC, e.created_at, e.id LIMIT 1;

  FOR l IN SELECT x.value FROM jsonb_array_elements(_p->'lignes') x LOOP
    i := i + 1;
    IF jsonb_typeof(l) IS DISTINCT FROM 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(l) k WHERE NOT k = ANY(ARRAY[
        'employe_id','affaire_id','date','heures','heures_nuit','heure_debut','heure_fin','pause_minutes','metier_id','etape','commentaire'])) THEN
      RAISE EXCEPTION 'Ligne % : argument refusé', i; END IF;

    -- Personne et droits (le droit est vérifié avant l'existence de la fiche).
    SELECT * INTO v_emp FROM public.employes e WHERE e.id = coalesce((l->>'employe_id')::uuid, v_moi);
    IF v_emp.id IS NULL AND l->>'employe_id' IS NULL THEN
      RAISE EXCEPTION 'Aucune fiche salarié n''est reliée à votre compte : vos heures ne peuvent pas être saisies'; END IF;
    IF v_emp.id IS NOT NULL AND v_emp.profile_id IS NOT DISTINCT FROM v_uid THEN
      IF NOT v_personnelles THEN RAISE EXCEPTION 'Saisie de vos heures : droit refusé'; END IF;
      IF v_statut = 'valide' THEN
        RAISE EXCEPTION 'Personne ne valide ses propres heures : envoyer les vôtres à part, en brouillon ou soumis'; END IF;
    ELSE
      IF NOT v_equipe THEN RAISE EXCEPTION 'Heures d''une autre personne : réservé à la saisie d''équipe (chef d''équipe ou administrateur)'; END IF;
      IF v_statut = 'valide' AND NOT v_valider THEN RAISE EXCEPTION 'Valider des heures : droit refusé'; END IF;
      IF v_emp.id IS NULL THEN RAISE EXCEPTION 'Ligne % : salarié introuvable', i; END IF;
    END IF;
    IF NOT v_emp.actif OR v_emp.fusionne_dans IS NOT NULL THEN RAISE EXCEPTION 'Ligne % : salarié inactif', i; END IF;

    -- Jour et affaire.
    v_date := (l->>'date')::date;
    IF v_date IS NULL THEN RAISE EXCEPTION 'Ligne % : date obligatoire', i; END IF;
    IF v_date > v_aujourdhui THEN RAISE EXCEPTION 'Ligne % : date dans le futur', i; END IF;
    IF v_date < v_aujourdhui - 62 THEN RAISE EXCEPTION 'Ligne % : plus de 62 jours en arrière', i; END IF;
    SELECT * INTO v_aff FROM public.affaires a WHERE a.id = (l->>'affaire_id')::uuid;
    IF v_aff.id IS NULL THEN RAISE EXCEPTION 'Ligne % : affaire introuvable', i; END IF;
    IF v_aff.phase IS DISTINCT FROM 'signe' THEN RAISE EXCEPTION 'Ligne % : affaire % non signée', i, v_aff.numero; END IF;
    IF v_aff.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Ligne % : affaire % archivée', i, v_aff.numero; END IF;
    IF NOT public.can_saisie_on_affaire(v_aff.id, v_date) THEN
      RAISE EXCEPTION 'Ligne % : saisie fermée sur l''affaire % (annulée, ou terminée et date après le démontage)', i, v_aff.numero; END IF;

    -- Valeurs.
    v_heures := (l->>'heures')::numeric;
    IF v_heures IS NULL OR v_heures < 0.25 OR v_heures > 24 OR v_heures * 4 <> trunc(v_heures * 4) THEN
      RAISE EXCEPTION 'Ligne % : heures de 0,25 à 24, par quart d''heure', i; END IF;
    v_nuit := (l->>'heures_nuit')::numeric;
    IF v_nuit IS NOT NULL AND (v_nuit < 0 OR v_nuit > v_heures) THEN RAISE EXCEPTION 'Ligne % : heures de nuit entre 0 et les heures de la ligne', i; END IF;
    v_pause := (l->>'pause_minutes')::numeric;
    IF v_pause IS NOT NULL AND (v_pause < 0 OR v_pause > 600 OR v_pause <> trunc(v_pause)) THEN
      RAISE EXCEPTION 'Ligne % : pause de 0 à 600 minutes', i; END IF;
    IF (l->>'heure_debut') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR (l->>'heure_fin') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
      RAISE EXCEPTION 'Ligne % : heure au format HH:MM', i; END IF;
    IF (l->>'etape') IS NOT NULL AND NOT (l->>'etape') = ANY(ARRAY['Montage','Démontage','Rotation','Permanence','Finition','Chargement','Déchargement','Traçage']) THEN
      RAISE EXCEPTION 'Ligne % : étape inconnue', i; END IF;
    IF char_length(l->>'commentaire') > 300 THEN RAISE EXCEPTION 'Ligne % : commentaire de 300 caractères au plus', i; END IF;
    v_metier := (l->>'metier_id')::integer;
    IF v_metier IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.metiers m WHERE m.id = v_metier) THEN
      RAISE EXCEPTION 'Ligne % : métier inconnu', i; END IF;

    -- Une personne = le compte relié, même avec deux fiches ; sans compte, la fiche.
    v_cle := coalesce(v_emp.profile_id, v_emp.id) || '|' || v_date || '|' || v_aff.id;
    IF v_cle = ANY(v_cles) THEN RAISE EXCEPTION 'Ligne % : en double (même personne, même jour, même affaire) dans cet envoi', i; END IF;
    v_cles := v_cles || v_cle;

    -- Lignes déjà saisies pour cette personne, ce jour et cette affaire.
    SELECT count(*), count(*) FILTER (WHERE s.statut::text = 'valide'), count(*) FILTER (WHERE s.statut::text = 'rejete'), sum(s.heures_reelles)
      INTO v_nb, v_valides, v_rejetees, v_somme
      FROM public.heures_saisies s WHERE s.employe_id = v_emp.id AND s.date = v_date AND s.affaire_id = v_aff.id;
    SELECT * INTO h FROM public.heures_saisies s WHERE s.employe_id = v_emp.id AND s.date = v_date AND s.affaire_id = v_aff.id
      ORDER BY (s.statut::text IN ('valide','rejete')) DESC, s.created_at, s.id LIMIT 1;
    v_raison := NULL; v_perdus := '{}';
    IF v_nb = 0 THEN v_etat := 'nouvelle';
    ELSE
      v_etat := 'ignoree';
      IF v_valides > 0 THEN v_raison := 'Déjà validée : jamais modifiée';
      ELSIF v_rejetees > 0 THEN v_raison := 'Rejetée : jamais modifiée ici, à reprendre dans l''écran';
      ELSIF v_nb > 1 THEN v_raison := 'Plusieurs lignes existent déjà : à corriger dans l''écran';
      ELSIF h.devis_id IS NOT NULL AND public.is_devis_termine(h.devis_id) AND NOT public.is_admin() THEN v_raison := 'Rattachée à un devis terminé';
      ELSIF NOT v_remplacer THEN v_raison := 'Une ligne existe déjà et le remplacement n''est pas demandé';
      ELSIF h.statut::text = 'soumis' AND v_statut = 'brouillon' THEN v_raison := 'Déjà soumise : pas de retour en brouillon';
      ELSIF h.motif_rejet IS NOT NULL AND h.motif_rejet_lu_le IS NULL AND h.statut::text = 'brouillon' AND v_statut = 'soumis' THEN
        v_raison := 'Motif de rejet pas encore lu par la personne';
      ELSE v_etat := 'remplace';
      END IF;
    END IF;
    IF v_etat = 'remplace' THEN
      -- Même normalisation que l'écran : un champ absent est remis à vide. Le signaler.
      IF h.commentaire IS NOT NULL AND l->>'commentaire' IS NULL THEN v_perdus := v_perdus || 'le commentaire'::text; END IF;
      IF (h.heure_debut IS NOT NULL AND l->>'heure_debut' IS NULL) OR (h.heure_fin IS NOT NULL AND l->>'heure_fin' IS NULL) THEN v_perdus := v_perdus || 'les horaires'::text; END IF;
      IF h.duree_pause_minutes > 0 AND v_pause IS NULL THEN v_perdus := v_perdus || 'la pause'::text; END IF;
      IF h.heures_nuit > 0 AND v_nuit IS NULL THEN v_perdus := v_perdus || 'les heures de nuit'::text; END IF;
      IF h.etape_chantier IS NOT NULL AND l->>'etape' IS NULL THEN v_perdus := v_perdus || 'l''étape'::text; END IF;
      IF h.fabrication_objet_id IS NOT NULL OR h.fabrication_etape_type IS NOT NULL THEN v_perdus := v_perdus || 'le lien avec l''objet de fabrication'::text; END IF;
      IF cardinality(v_perdus) > 0 THEN
        v_avert := v_avert || to_jsonb(format('Ligne %s : le remplacement efface %s.', i, array_to_string(v_perdus, ', '))); END IF;
      v_metier := coalesce(v_metier, h.metier_id);
    END IF;

    v_sortie := v_sortie || jsonb_build_array(jsonb_build_object(
      'ordre', i, 'employe_id', v_emp.id, 'personne', v_emp.prenom || ' ' || v_emp.nom,
      'affaire_id', v_aff.id, 'affaire', jsonb_build_object('numero', v_aff.numero, 'nom', v_aff.nom),
      'date', v_date, 'heures', v_heures, 'metier', (SELECT m.libelle FROM public.metiers m WHERE m.id = v_metier),
      'etat', v_etat, 'raison', v_raison, 'existante_id', CASE WHEN v_etat = 'remplace' THEN h.id END,
      'avant', CASE WHEN v_nb > 0 THEN jsonb_build_object('heures', v_somme, 'statut', h.statut) END));
  END LOOP;

  -- Total par personne et par jour, toutes affaires et lignes existantes comprises (les lignes remplacées comptent pour leur nouvelle valeur).
  FOR t IN SELECT min(x.value->>'employe_id') AS employe_id, min(x.value->>'personne') AS personne, (x.value->>'date')::date AS jour,
      sum(CASE WHEN x.value->>'etat' IN ('nouvelle','remplace') THEN (x.value->>'heures')::numeric ELSE 0 END) AS ecrites
    FROM jsonb_array_elements(v_sortie) x JOIN public.employes p ON p.id = (x.value->>'employe_id')::uuid
    GROUP BY coalesce(p.profile_id, p.id), 3 ORDER BY 2, 1, 3 LOOP
    SELECT coalesce(sum(s.heures_reelles), 0) + t.ecrites INTO v_total
      FROM public.heures_saisies s
      WHERE s.date = t.jour
        AND s.employe_id IN (SELECT f.id FROM public.employes e JOIN public.employes f ON f.id = e.id OR f.profile_id = e.profile_id WHERE e.id = t.employe_id::uuid)
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_sortie) r WHERE r.value->>'existante_id' = s.id::text);
    IF t.ecrites > 0 AND v_total > 24 THEN
      RAISE EXCEPTION 'Plus de 24 h pour une même personne le % (% h, lignes existantes comprises) : refusé', to_char(t.jour, 'DD/MM/YYYY'), trim_scale(v_total); END IF;
    IF t.ecrites > 0 AND v_total > 12 THEN
      v_avert := v_avert || to_jsonb(format('%s : %s h le %s (plus de 12 h).', t.personne, replace(trim_scale(v_total)::text, '.', ','), to_char(t.jour, 'DD/MM/YYYY'))); END IF;
    v_totaux := v_totaux || jsonb_build_array(jsonb_build_object('personne', t.personne, 'date', t.jour, 'heures', trim_scale(v_total)));
  END LOOP;

  SELECT count(*) INTO v_ecrire FROM jsonb_array_elements(v_sortie) x WHERE x.value->>'etat' IN ('nouvelle','remplace');
  IF v_ecrire = 0 THEN
    SELECT string_agg(format('ligne %s : %s', x.value->>'ordre', x.value->>'raison'), ' ; ' ORDER BY (x.value->>'ordre')::integer) INTO v_raisons
      FROM jsonb_array_elements(v_sortie) x;
    RAISE EXCEPTION 'Rien à enregistrer (%)', v_raisons;
  END IF;
  RETURN jsonb_build_object('lignes', v_sortie, 'totaux', v_totaux, 'a_ecrire', v_ecrire, 'ignorees', jsonb_array_length(v_sortie) - v_ecrire,
    'avertissements', v_avert, 'empreinte', public.mcp_heures_empreinte(v_sortie));
END $function$;

-- ------------------------------------------------------------------ A4. Confirmation (appelée par la partie B seulement)

-- Refusée hors d'une confirmation du connecteur. SECURITY DEFINER : les droits sont refaits par mcp_heures_analyser,
-- et les destinataires de la notification groupée ne sont lisibles que par le propriétaire.
-- ATTENTION : les colonnes écrites ci-dessous reprennent buildHeuresSaisiePayload (src/lib/heures-upsert.ts).
-- Les deux doivent évoluer ensemble (un essai compare les listes). saisi_par et saisi_par_chef : posés par le déclencheur existant.
CREATE FUNCTION public.mcp_heures_enregistrer_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_statut text := _p->>'statut';
  v_moi uuid; v_lignes jsonb; a jsonb; l jsonb; src jsonb; r record; ch record;
  v_id uuid; v_ids uuid[] := '{}'; v_soumises uuid[] := '{}'; v_total numeric := 0; v_nouvelles integer := 0; v_remplacees integer := 0;
BEGIN
  PERFORM public.mcp_charge_affaires_garde('heures_enregistrer', _p, ARRAY['mode','statut','remplacer','lignes','empreinte']);
  IF _affaire_id IS NOT NULL THEN RAISE EXCEPTION 'Cible incohérente'; END IF;
  IF jsonb_typeof(_p->'lignes') IS DISTINCT FROM 'array' OR jsonb_array_length(_p->'lignes') NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'De 1 à 60 lignes'; END IF;
  -- « Sans employe_id » = ma fiche : même choix que l'aperçu.
  SELECT e.id INTO v_moi FROM public.employes e WHERE e.profile_id = auth.uid()
    ORDER BY (e.actif AND e.fusionne_dans IS NULL) DESC, e.created_at, e.id LIMIT 1;
  SELECT jsonb_agg(CASE WHEN x.value->>'employe_id' IS NULL THEN x.value || jsonb_build_object('employe_id', v_moi) ELSE x.value END ORDER BY x.ordinality)
    INTO v_lignes FROM jsonb_array_elements(_p->'lignes') WITH ORDINALITY x;

  -- Verrou par personne et par jour, toujours dans le même ordre.
  FOR r IN SELECT DISTINCT coalesce(e.profile_id, e.id)::text AS personne, (x.value->>'date')::date AS jour
    FROM jsonb_array_elements(v_lignes) x JOIN public.employes e ON e.id = (x.value->>'employe_id')::uuid ORDER BY 1, 2 LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('heures:' || r.personne || ':' || r.jour, 0));
  END LOOP;
  PERFORM 1 FROM public.heures_saisies h WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(v_lignes) x
    WHERE (x.value->>'employe_id')::uuid = h.employe_id AND (x.value->>'date')::date = h.date) FOR UPDATE;
  -- Empreinte prise à l'aperçu, recalculée sous verrou.
  IF public.mcp_heures_empreinte(v_lignes) IS DISTINCT FROM _p->>'empreinte' THEN
    RAISE EXCEPTION 'Données changées : demander un nouvel aperçu'; END IF;
  -- Toutes les règles de l'aperçu, rejouées sous verrou.
  a := public.mcp_heures_analyser(jsonb_build_object('statut', _p->'statut', 'remplacer', _p->'remplacer', 'lignes', _p->'lignes'));

  -- Pas de notification ligne par ligne pour les lignes soumises : une seule, groupée, plus bas.
  PERFORM set_config('app.heures_groupees', 'oui', true);
  FOR l IN SELECT x.value FROM jsonb_array_elements(a->'lignes') x WHERE x.value->>'etat' IN ('nouvelle','remplace')
      ORDER BY (x.value->>'ordre')::integer LOOP
    src := _p->'lignes'->((l->>'ordre')::integer - 1);
    IF l->>'etat' = 'nouvelle' THEN
      INSERT INTO public.heures_saisies (employe_id, date, affaire_id, heure_debut, heure_fin, duree_pause_minutes, heures_reelles, heures_nuit,
        commentaire, etape_chantier, fabrication_objet_id, fabrication_etape_type, statut, metier_id, valide_par, valide_le)
      VALUES ((l->>'employe_id')::uuid, (l->>'date')::date, (l->>'affaire_id')::uuid, (src->>'heure_debut')::time, (src->>'heure_fin')::time,
        coalesce((src->>'pause_minutes')::integer, 0), (src->>'heures')::numeric, coalesce((src->>'heures_nuit')::numeric, 0),
        src->>'commentaire', src->>'etape', NULL, NULL, v_statut::public.heures_statut, (src->>'metier_id')::integer,
        CASE WHEN v_statut = 'valide' THEN auth.uid() END, CASE WHEN v_statut = 'valide' THEN now() END)
      RETURNING id INTO v_id;
      v_nouvelles := v_nouvelles + 1;
    ELSE
      UPDATE public.heures_saisies SET
        heure_debut = (src->>'heure_debut')::time, heure_fin = (src->>'heure_fin')::time,
        duree_pause_minutes = coalesce((src->>'pause_minutes')::integer, 0), heures_reelles = (src->>'heures')::numeric,
        heures_nuit = coalesce((src->>'heures_nuit')::numeric, 0), commentaire = src->>'commentaire', etape_chantier = src->>'etape',
        fabrication_objet_id = NULL, fabrication_etape_type = NULL, statut = v_statut::public.heures_statut,
        metier_id = coalesce((src->>'metier_id')::integer, metier_id),
        valide_par = CASE WHEN v_statut = 'valide' THEN auth.uid() ELSE valide_par END,
        valide_le = CASE WHEN v_statut = 'valide' THEN now() ELSE valide_le END
      WHERE id = (l->>'existante_id')::uuid AND statut::text IN ('brouillon','soumis')
      RETURNING id INTO v_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'Données changées : demander un nouvel aperçu'; END IF;
      v_remplacees := v_remplacees + 1;
    END IF;
    v_ids := v_ids || v_id;
    v_total := v_total + (src->>'heures')::numeric;
    IF v_statut = 'soumis' AND coalesce(l->'avant'->>'statut', '') <> 'soumis' THEN v_soumises := v_soumises || v_id; END IF;
  END LOOP;
  PERFORM set_config('app.heures_groupees', '', true);

  -- Mêmes destinataires que notify_heures_change : une notification par destinataire et par personne.
  FOR r IN SELECT e.id, e.prenom, e.nom, count(*) AS n, sum(h.heures_reelles) AS total, min(h.date) AS du, max(h.date) AS au, jsonb_agg(h.id ORDER BY h.date, h.id) AS ids
    FROM public.heures_saisies h JOIN public.employes e ON e.id = h.employe_id
    WHERE h.id = ANY(v_soumises) GROUP BY e.id, e.prenom, e.nom ORDER BY e.nom, e.prenom, e.id LOOP
    FOR ch IN SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('admin', 'chef_chantier') LOOP
      PERFORM public.create_notification(ch.user_id, 'heures_soumises'::public.notification_type, 'Heures à valider',
        format('%s %s a soumis %s %s d''heures, %s h, %s.', r.prenom, r.nom, r.n, CASE WHEN r.n > 1 THEN 'lignes' ELSE 'ligne' END,
          replace(trim_scale(r.total)::text, '.', ','),
          CASE WHEN r.du = r.au THEN 'le ' || to_char(r.du, 'DD/MM') ELSE 'du ' || to_char(r.du, 'DD/MM') || ' au ' || to_char(r.au, 'DD/MM') END),
        '/validation-heures', jsonb_build_object('employe_id', r.id, 'heures_ids', r.ids, 'du', r.du, 'au', r.au));
    END LOOP;
  END LOOP;

  -- Trace sans aucun commentaire d'heures : nombres et statut seulement.
  INSERT INTO public.mcp_audit_log (user_id, client_id, tool, statut, nb_lignes, arguments)
  VALUES (auth.uid(), auth.jwt()->>'client_id', 'heures_enregistrer', 'ok', cardinality(v_ids),
    jsonb_build_object('statut', v_statut, 'nouvelles', v_nouvelles, 'remplacees', v_remplacees, 'ignorees', (a->>'ignorees')::integer));

  RETURN jsonb_build_object('enregistrees', cardinality(v_ids), 'ignorees', (a->>'ignorees')::integer,
    'total_heures', trim_scale(v_total), 'ids', to_jsonb(v_ids));
END $function$;

-- ------------------------------------------------------------------ A5. Droits d'exécution

REVOKE ALL ON FUNCTION public.mcp_heures_pretes(), public.mcp_mes_heures(date, date), public.mcp_heures_empreinte(jsonb),
  public.mcp_heures_analyser(jsonb), public.mcp_heures_enregistrer_confirme(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_heures_pretes(), public.mcp_mes_heures(date, date), public.mcp_heures_empreinte(jsonb),
  public.mcp_heures_analyser(jsonb), public.mcp_heures_enregistrer_confirme(uuid, jsonb) TO authenticated;
