
-- ATELIER, partie 3 : écrire. Un seul point d'entrée, tout ou rien. « essai » joue tout puis annule, et rend les phrases à relire.
CREATE FUNCTION public.atelier_int_ecriture(_essai boolean) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  PERFORM public.atelier_int_garde();
  IF auth.jwt()->>'client_id' IS NOT NULL AND NOT coalesce(_essai, false) AND NOT public.mcp_outil_en_cours('atelier_enregistrer') THEN RAISE EXCEPTION 'Écriture par le connecteur : aperçu puis confirmation obligatoires' USING ERRCODE = '42501'; END IF;
END $$;
CREATE FUNCTION public.atelier_int_chef() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ SELECT public.atelier_int_role('admin','logistique','atelier_chef','chef_chantier') $$;
CREATE FUNCTION public.atelier_int_libelle(_code text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
  SELECT CASE _code WHEN 'plan_manquant_illisible' THEN 'plan manquant ou illisible' WHEN 'cote_a_verifier' THEN 'cote à vérifier' WHEN 'matiere_manquante' THEN 'matière manquante' WHEN 'piece_a_refaire' THEN 'pièce à refaire' WHEN 'complet' THEN 'complet' WHEN 'partiel' THEN 'incomplet' WHEN 'abime' THEN 'abîmé'
    WHEN 'refaire' THEN 'à refaire' WHEN 'reparer' THEN 'à réparer' WHEN 'casse' THEN 'casse' WHEN 'plan' THEN 'erreur de plan' WHEN 'debit' THEN 'erreur de débit' WHEN 'matiere' THEN 'défaut de matière' WHEN 'finition' THEN 'finition à reprendre' WHEN 'transport' THEN 'abîmé au transport' WHEN 'client' THEN 'changement du client'
    WHEN 'marche' THEN 'en marche' WHEN 'surveiller' THEN 'à surveiller' WHEN 'arret' THEN 'à l''arrêt' WHEN 'depart' THEN 'contrôle avant départ' WHEN 'revue' THEN 'revue de plan' WHEN 'ronde' THEN 'tour de sécurité' WHEN 'juste' THEN 'temps juste' WHEN 'court' THEN 'temps trop court' WHEN 'long' THEN 'temps trop long' ELSE 'autre' END $$;
CREATE FUNCTION public.atelier_int_chantier_ouvert(_affaire uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND a.phase::text = 'signe' AND a.archived_at IS NULL AND a.statut::text NOT IN ('termine','annule')) THEN RAISE EXCEPTION 'Chantier introuvable, terminé ou pas encore signé'; END IF;
  RETURN public.atelier_int_chantier(_affaire);
END $$;
-- Les destinataires : ceux du chantier, sinon un repli.
CREATE FUNCTION public.atelier_int_sinon(_a uuid[], _b uuid[]) RETURNS uuid[] LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$ SELECT CASE WHEN cardinality(array_remove(_a, NULL)) > 0 THEN array_remove(_a, NULL) ELSE _b END $$;
CREATE FUNCTION public.atelier_int_acheteurs(_affaire uuid) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.atelier_int_sinon((SELECT ARRAY[a.dessinateur_id, a.charge_affaires_id] FROM public.affaires a WHERE a.id = _affaire), public.atelier_int_comptes('bureau_etude')) $$;

-- Cocher : la même écriture que l'écran Fabrication, avec le droit du chef de ce métier. Rend false si c'était déjà fait.
CREATE FUNCTION public.atelier_int_finir(_piece uuid, _metier integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.fabrication_pieces; m public.fabrication_piece_metiers; v uuid := gen_random_uuid();
BEGIN
  SELECT * INTO p FROM public.fabrication_pieces WHERE id = _piece; IF p.id IS NULL THEN RAISE EXCEPTION 'Pièce introuvable'; END IF;
  PERFORM public.atelier_int_chantier_ouvert(p.affaire_id);
  IF NOT public.atelier_int_peut_finir(p.affaire_id, _metier) THEN RAISE EXCEPTION 'Seul le chef de ce métier peut cocher ou décocher : %', coalesce(public.atelier_int_metier(_metier), '?') USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:' || p.affaire_id::text, 0));
  SELECT * INTO p FROM public.fabrication_pieces WHERE id = _piece AND supprime_le IS NULL FOR UPDATE; IF p.id IS NULL OR p.est_groupe THEN RAISE EXCEPTION 'Pièce retirée de la liste, ou groupe de pièces'; END IF;
  SELECT * INTO m FROM public.fabrication_piece_metiers WHERE piece_id = p.id AND metier_id = _metier AND actif FOR UPDATE; IF m.piece_id IS NULL THEN RAISE EXCEPTION 'Ce métier n''intervient pas sur « % »', p.nom; END IF;
  IF m.statut = 'termine' THEN RETURN false; END IF;
  UPDATE public.fabrication_piece_metiers SET statut = 'termine', validation_id = v, termine_le = clock_timestamp(), termine_par = auth.uid(), termine_par_libelle = public.fabrication_acteur_interne() WHERE piece_id = p.id AND metier_id = _metier;
  PERFORM public.fabrication_journaliser_interne(p.affaire_id, p.id, _metier, 'termine', NULL, v);
  RETURN true;
END $$;
-- Décocher : avec un motif ; ou sans, dans les dix minutes et par la même personne (erreur de doigt).
CREATE FUNCTION public.atelier_int_rouvrir(_piece uuid, _metier integer, _motif text, _annuler boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.fabrication_pieces; m public.fabrication_piece_metiers; c uuid;
BEGIN
  SELECT * INTO p FROM public.fabrication_pieces WHERE id = _piece; IF p.id IS NULL THEN RAISE EXCEPTION 'Pièce introuvable'; END IF;
  PERFORM public.atelier_int_chantier_ouvert(p.affaire_id);
  IF NOT public.atelier_int_peut_finir(p.affaire_id, _metier) THEN RAISE EXCEPTION 'Seul le chef de ce métier peut cocher ou décocher : %', coalesce(public.atelier_int_metier(_metier), '?') USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:' || p.affaire_id::text, 0));
  SELECT * INTO m FROM public.fabrication_piece_metiers WHERE piece_id = p.id AND metier_id = _metier FOR UPDATE; IF m.piece_id IS NULL OR m.statut <> 'termine' THEN RETURN false; END IF;
  IF _annuler THEN IF m.termine_par IS DISTINCT FROM auth.uid() OR clock_timestamp() > m.termine_le + interval '10 minutes' THEN RAISE EXCEPTION 'Trop tard pour annuler : décochez avec un motif'; END IF;
  ELSIF char_length(btrim(coalesce(_motif, ''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Pourquoi décocher ? Écrivez un motif'; END IF;
  SELECT j.id INTO c FROM public.fabrication_journal j WHERE j.reference_operation = m.validation_id AND j.evenement = 'termine' ORDER BY j.survenu_le DESC LIMIT 1;
  PERFORM public.fabrication_journaliser_interne(p.affaire_id, p.id, _metier, CASE WHEN _annuler THEN 'annule' ELSE 'rouvert' END, nullif(btrim(_motif), ''), m.validation_id, c);
  UPDATE public.fabrication_piece_metiers SET statut = 'a_faire', validation_id = NULL, termine_le = NULL, termine_par = NULL, termine_par_libelle = NULL WHERE piece_id = p.id AND metier_id = _metier;
  RETURN true;
END $$;
-- Après des coches : prévenir le métier d'après (une fois toutes les trois heures par chantier, et quand tout est arrivé), puis le chef de projet quand tout est fini.
CREATE FUNCTION public.atelier_int_arrivees(_affaire uuid, _avant text[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; v jsonb := '[]'; n text := public.atelier_int_chantier(_affaire); q text;
BEGIN
  FOR r IN SELECT e.metier_id, sum(e.quantite) FILTER (WHERE e.prete AND e.statut <> 'termine' AND NOT (e.piece_id || ':' || e.metier_id) = ANY (_avant)) AS neuves, bool_and(e.prete OR e.statut = 'termine') AS tout FROM public.atelier_int_etapes(ARRAY[_affaire]) e GROUP BY 1 LOOP
    CONTINUE WHEN coalesce(r.neuves, 0) = 0; q := trim_scale(r.neuves)::text || CASE WHEN r.neuves > 1 THEN ' pièces arrivent' ELSE ' pièce arrive' END;
    v := v || to_jsonb(format('%s %s%s', q, public.atelier_int_vers(r.metier_id), CASE WHEN r.tout THEN ', tout y est' ELSE '' END));
    IF r.tout OR NOT EXISTS (SELECT 1 FROM public.atelier_journal j WHERE j.geste = 'arrivee' AND j.affaire_id = _affaire AND j.detail->>'metier_id' = r.metier_id::text AND j.le > now() - interval '3 hours') THEN
      PERFORM public.atelier_int_prevenir(public.atelier_int_chefs(r.metier_id), 'Du travail arrive : ' || n, format('%s %s%s.', q, public.atelier_int_vers(r.metier_id), CASE WHEN r.tout THEN '. Tout est là' ELSE '' END));
      PERFORM public.atelier_int_noter('arrivee', _affaire, jsonb_build_object('metier_id', r.metier_id, 'pieces', r.neuves)); END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.atelier_int_etapes(ARRAY[_affaire]) e WHERE e.statut <> 'termine') THEN
    PERFORM public.atelier_int_prevenir(public.atelier_int_projet(_affaire), 'Fabrication finie : ' || n, 'Toutes les pièces sont cochées. Reste le contrôle avant départ.'); v := v || to_jsonb('tout est fini, reste le contrôle avant départ'::text); END IF;
  RETURN v;
END $$;

CREATE FUNCTION public.atelier_int_appliquer(_actions jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE x jsonb; t text; ph jsonb := '[]'; al jsonb := '[]'; ids jsonb := '[]'; aff uuid; met integer; ch text; h text; v uuid; q jsonb; js date[]; j2 date[]; auj date := public.heures_int_aujourdhui(); n integer; k integer; du date; au date; txt text; b boolean;
  pc public.fabrication_pieces; mt public.atelier_matieres; rf public.atelier_renforts; mc public.atelier_machines; sg public.fabrication_signalements; av text[]; noms text[];
BEGIN
  IF jsonb_typeof(_actions) IS DISTINCT FROM 'array' OR jsonb_array_length(_actions) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'De 1 à 80 gestes à la fois'; END IF;
  FOR x IN SELECT e.value FROM jsonb_array_elements(_actions) WITH ORDINALITY e(value, o) ORDER BY e.o LOOP
    t := x->>'geste'; aff := nullif(x->>'affaire_id', '')::uuid; met := nullif(x->>'metier_id', '')::integer; txt := nullif(btrim(x->>'texte'), ''); ch := NULL; h := NULL; v := NULL;
    IF met IS NOT NULL AND met NOT IN (1,2,3,4,5,9) THEN RAISE EXCEPTION 'Métier d''atelier attendu'; END IF;
    IF char_length(txt) > 1000 THEN RAISE EXCEPTION 'Texte trop long (1 000 caractères au plus)'; END IF;
    IF x ? 'piece_id' AND nullif(x->>'piece_id', '') IS NOT NULL THEN SELECT * INTO pc FROM public.fabrication_pieces p WHERE p.id = (x->>'piece_id')::uuid AND p.supprime_le IS NULL AND NOT p.est_groupe; IF pc.id IS NULL THEN RAISE EXCEPTION 'Pièce introuvable'; END IF; aff := coalesce(aff, pc.affaire_id); IF pc.affaire_id <> aff THEN RAISE EXCEPTION 'Cette pièce est d''un autre chantier'; END IF; ELSE pc := NULL; END IF;
    IF aff IS NOT NULL THEN ch := public.atelier_int_chantier_ouvert(aff); END IF;

    IF t IN ('travail','retirer') THEN
      IF NOT public.atelier_int_chef() THEN RAISE EXCEPTION 'Donner le travail : réservé aux chefs et à la logistique' USING ERRCODE = '42501'; END IF;
      IF t = 'travail' AND (aff IS NULL OR met IS NULL) THEN RAISE EXCEPTION 'Chantier et métier obligatoires'; END IF;
      js := ARRAY(SELECT DISTINCT d::date FROM jsonb_array_elements_text(coalesce(x->'jours', '[]'::jsonb)) d ORDER BY 1); IF cardinality(js) NOT BETWEEN 1 AND 70 OR js[1] < auj - 7 OR js[cardinality(js)] > auj + 130 THEN RAISE EXCEPTION 'Entre 1 et 70 jours, dans les quatre mois à venir'; END IF;
      IF EXISTS (SELECT 1 FROM unnest(js) d WHERE extract(isodow FROM d) > 5) THEN js := ARRAY(SELECT d FROM unnest(js) d WHERE extract(isodow FROM d) < 6 ORDER BY 1); al := al || to_jsonb('Samedi et dimanche ne se posent pas ici'::text); CONTINUE WHEN cardinality(js) = 0; END IF;
      IF jsonb_typeof(x->'personnes') IS DISTINCT FROM 'array' OR jsonb_array_length(x->'personnes') NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Au moins une personne'; END IF; noms := '{}'; n := 0;
      FOR q IN SELECT e.value FROM jsonb_array_elements(x->'personnes') e LOOP
        v := (q->>'id')::uuid; b := coalesce(q->>'origine', 'employe') = 'employe'; h := NULL;
        IF b THEN SELECT e.prenom INTO h FROM public.employes e WHERE e.id = v AND e.actif; ELSE SELECT i.prenom INTO h FROM public.dispos_intervenants i WHERE i.id = v AND i.actif AND i.employe_id IS NULL; END IF; IF h IS NULL THEN RAISE EXCEPTION 'Personne inconnue ou inactive'; END IF;
        IF t = 'travail' THEN
          j2 := ARRAY(SELECT d FROM unnest(js) d WHERE NOT (b AND public.atelier_int_absent(v, d)) ORDER BY 1);
          IF cardinality(j2) < cardinality(js) THEN al := al || to_jsonb(format('%s est absent %s', h, public.atelier_int_jours((SELECT min(d) FROM unnest(js) d WHERE NOT d = ANY (j2)), (SELECT max(d) FROM unnest(js) d WHERE NOT d = ANY (j2))))); CONTINUE WHEN cardinality(j2) = 0; END IF;
          IF coalesce((x->>'remplacer')::boolean, false) THEN DELETE FROM public.assignations s WHERE s.pole_planning = 'atelier' AND s.date = ANY (j2) AND coalesce(s.employe_id, s.dispos_intervenant_id) = v AND NOT (s.affaire_id = aff AND s.metier_id IS NOT DISTINCT FROM met); END IF;
          INSERT INTO public.assignations (affaire_id, metier_id, employe_id, dispos_intervenant_id, date, demi_journee, heures, terrain, source_terrain, role_terrain, pole_planning, phase, created_by) SELECT aff, met, CASE WHEN b THEN v END, CASE WHEN NOT b THEN v END, d, 'JOURNEE', 0, true, 'manuelle', 'equipier', 'atelier', 'fabrication', auth.uid() FROM unnest(j2) d ON CONFLICT DO NOTHING;
          GET DIAGNOSTICS k = ROW_COUNT; n := n + k; noms := noms || h;
          SELECT string_agg(format('%s le %s', z.numero, to_char(z.date, 'DD/MM')), ', ' ORDER BY z.date) INTO txt FROM (SELECT DISTINCT a.numero, s.date FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id WHERE s.pole_planning IS DISTINCT FROM 'atelier' AND NOT s.historique_terrain AND s.date = ANY (j2) AND coalesce(s.employe_id, s.dispos_intervenant_id) = v AND s.statut_confirmation::text IS DISTINCT FROM 'refusee' LIMIT 5) z;
          IF txt IS NOT NULL THEN al := al || to_jsonb(format('%s est aussi prévu au montage : %s', h, txt)); END IF;
          IF b AND EXISTS (SELECT 1 FROM unnest(j2) d WHERE public.heures_int_dispo(v, d) = 'pas_dispo') THEN al := al || to_jsonb(format('%s a dit ne pas être libre un de ces jours', h)); END IF;
        ELSE DELETE FROM public.assignations s WHERE s.pole_planning = 'atelier' AND s.date = ANY (js) AND coalesce(s.employe_id, s.dispos_intervenant_id) = v AND (aff IS NULL OR s.affaire_id = aff) AND (met IS NULL OR s.metier_id = met); GET DIAGNOSTICS k = ROW_COUNT; n := n + k; noms := noms || h; END IF;
      END LOOP;
      CONTINUE WHEN cardinality(noms) = 0; h := public.atelier_int_jours(js[1], js[cardinality(js)]) || CASE WHEN cardinality(js) > 1 THEN format(' (%s jours)', cardinality(js)) ELSE '' END;
      ph := ph || to_jsonb(CASE WHEN t = 'travail' THEN format('%s : %s, %s, %s', array_to_string(noms, ', '), ch, public.atelier_int_metier(met), h) ELSE format('%s : retiré de %s, %s', array_to_string(noms, ', '), coalesce(ch, 'l''atelier'), h) END);
      PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('metier_id', met, 'jours', to_jsonb(js), 'personnes', x->'personnes', 'lignes', n));

    ELSIF t = 'fini' THEN
      IF met IS NULL THEN RAISE EXCEPTION 'Quel métier a fini ?'; END IF;
      noms := CASE WHEN pc.id IS NOT NULL THEN ARRAY[pc.id::text] WHEN jsonb_typeof(x->'pieces') = 'array' THEN ARRAY(SELECT DISTINCT e FROM jsonb_array_elements_text(x->'pieces') e)
        ELSE ARRAY(SELECT p.id::text FROM public.fabrication_pieces p JOIN public.fabrication_piece_metiers m ON m.piece_id = p.id AND m.metier_id = met AND m.actif WHERE p.affaire_id = aff AND p.supprime_le IS NULL AND NOT p.est_groupe AND m.statut <> 'termine' ORDER BY p.ordre, p.id) END;
      IF aff IS NULL AND cardinality(noms) > 0 THEN SELECT p.affaire_id INTO aff FROM public.fabrication_pieces p WHERE p.id = noms[1]::uuid; ch := public.atelier_int_chantier_ouvert(aff); END IF;
      IF cardinality(noms) = 0 THEN IF aff IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.fabrication_pieces p WHERE p.affaire_id = aff AND p.supprime_le IS NULL AND NOT p.est_groupe) THEN RAISE EXCEPTION 'Ce chantier n''a pas de pièces : créez-les d''abord depuis le devis'; END IF; al := al || to_jsonb(format('%s, %s : rien à cocher, tout est déjà fait', ch, public.atelier_int_metier(met))); CONTINUE; END IF;
      IF cardinality(noms) > 400 OR EXISTS (SELECT 1 FROM unnest(noms) u LEFT JOIN public.fabrication_pieces p ON p.id = u::uuid WHERE p.affaire_id IS DISTINCT FROM aff) THEN RAISE EXCEPTION 'Des pièces d''un seul chantier à la fois'; END IF;
      av := ARRAY(SELECT e.piece_id || ':' || e.metier_id FROM public.atelier_int_etapes(ARRAY[aff]) e WHERE e.prete AND e.statut <> 'termine'); n := 0;
      SELECT count(*) INTO k FROM unnest(noms) u WHERE NOT (u || ':' || met) = ANY (av) AND EXISTS (SELECT 1 FROM public.fabrication_piece_metiers m WHERE m.piece_id = u::uuid AND m.metier_id = met AND m.statut <> 'termine');
      IF k > 0 THEN al := al || to_jsonb(format('%s : %s cochée%s avant que le métier d''avant ait fini', ch, CASE WHEN k > 1 THEN k || ' pièces' ELSE 'une pièce' END, CASE WHEN k > 1 THEN 's' ELSE '' END)); END IF;
      FOREACH h IN ARRAY noms LOOP IF public.atelier_int_finir(h::uuid, met) THEN n := n + 1; END IF; END LOOP;
      ph := ph || to_jsonb(format('%s, %s : %s', ch, public.atelier_int_metier(met), CASE WHEN n = 0 THEN 'déjà fait' WHEN pc.id IS NOT NULL OR cardinality(noms) = 1 THEN '« ' || (SELECT p.nom FROM public.fabrication_pieces p WHERE p.id = noms[1]::uuid) || ' » fini' ELSE n || CASE WHEN n > 1 THEN ' pièces finies' ELSE ' pièce finie' END END));
      IF n > 0 THEN ph := ph || public.atelier_int_arrivees(aff, av); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('metier_id', met, 'pieces', n)); END IF;

    ELSIF t = 'rouvrir' THEN
      IF pc.id IS NULL OR met IS NULL THEN RAISE EXCEPTION 'Quelle pièce, quel métier ?'; END IF; b := coalesce((x->>'annuler')::boolean, false);
      IF public.atelier_int_rouvrir(pc.id, met, coalesce(x->>'motif', txt), b) THEN ph := ph || to_jsonb(format('%s, %s : « %s » de nouveau à faire', ch, public.atelier_int_metier(met), pc.nom)); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('metier_id', met, 'piece_id', pc.id, 'annule', b)); ELSE al := al || to_jsonb(format('« %s » n''était pas cochée', pc.nom)); END IF;

    ELSIF t = 'bloque' THEN
      IF pc.id IS NULL OR coalesce(x->>'motif', '') NOT IN ('plan_manquant_illisible','cote_a_verifier','matiere_manquante','piece_a_refaire') THEN RAISE EXCEPTION 'Quelle pièce, et pourquoi elle bloque ?'; END IF;
      INSERT INTO public.fabrication_signalements (affaire_id, piece_id, motif, note, cree_par) VALUES (aff, pc.id, x->>'motif', txt, auth.uid()) RETURNING id INTO v;
      PERFORM public.fabrication_journaliser_interne(aff, pc.id, NULL, 'signalement', (x->>'motif') || coalesce(' : ' || txt, ''), v); ids := ids || to_jsonb(v); h := public.atelier_int_libelle(x->>'motif');
      PERFORM public.atelier_int_prevenir((SELECT CASE WHEN x->>'motif' = 'piece_a_refaire' THEN public.atelier_int_sinon(public.atelier_int_projet(aff), public.atelier_int_comptes('admin')) WHEN x->>'motif' = 'matiere_manquante' THEN public.atelier_int_acheteurs(aff)
          ELSE public.atelier_int_sinon(ARRAY[a.dessinateur_id], public.atelier_int_comptes('bureau_etude')) || a.chef_projet_id END FROM public.affaires a WHERE a.id = aff), 'Bloqué à l''atelier : ' || ch, format('« %s » : %s.%s', pc.nom, h, coalesce(' ' || txt, '')));
      ph := ph || to_jsonb(format('%s, « %s » bloquée : %s', ch, pc.nom, h)); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('piece_id', pc.id, 'motif', x->>'motif'));

    ELSIF t = 'repondre' THEN
      SELECT * INTO sg FROM public.fabrication_signalements s WHERE s.id = (x->>'id')::uuid FOR UPDATE; IF sg.id IS NULL THEN RAISE EXCEPTION 'Signalement introuvable'; END IF; ch := public.atelier_int_chantier_ouvert(sg.affaire_id);
      IF NOT (sg.cree_par = auth.uid() OR public.atelier_int_chef() OR public.fabrication_droit_interne(sg.affaire_id, 'modifier') OR auth.uid() = ANY (public.atelier_int_projet(sg.affaire_id)) OR public.atelier_int_role('bureau_etude')) THEN RAISE EXCEPTION 'Réponse réservée au bureau d''études, au projet et aux chefs' USING ERRCODE = '42501'; END IF;
      IF sg.traite_le IS NOT NULL THEN al := al || to_jsonb(format('%s : déjà répondu', ch)); CONTINUE; END IF;
      UPDATE public.fabrication_signalements SET traite_le = clock_timestamp(), traite_par = auth.uid(), reponse = txt WHERE id = sg.id; PERFORM public.fabrication_journaliser_interne(sg.affaire_id, sg.piece_id, NULL, 'traite', txt, sg.id); SELECT p.nom INTO h FROM public.fabrication_pieces p WHERE p.id = sg.piece_id;
      PERFORM public.atelier_int_prevenir(ARRAY[sg.cree_par], 'Débloqué : ' || ch, format('« %s »%s', h, coalesce(' : ' || txt, ' : c''est réglé.'))); ph := ph || to_jsonb(format('%s, « %s » débloquée%s', ch, h, coalesce(' : ' || txt, ''))); PERFORM public.atelier_int_noter(t, sg.affaire_id, jsonb_build_object('piece_id', sg.piece_id));

    ELSIF t = 'manque' THEN
      IF char_length(coalesce(txt, '')) NOT BETWEEN 2 AND 300 THEN RAISE EXCEPTION 'Qu''est-ce qui manque ? (300 caractères au plus)'; END IF; b := coalesce((x->>'bloque')::boolean, false);
      INSERT INTO public.atelier_matieres (affaire_id, piece_id, metier_id, texte, quantite, pour_le, bloque, cree_par) VALUES (aff, pc.id, met, txt, nullif(btrim(x->>'quantite'), ''), nullif(x->>'pour_le', '')::date, b, auth.uid()) RETURNING * INTO mt; ids := ids || to_jsonb(mt.id);
      h := format('%s%s%s%s', mt.texte, coalesce(' (' || mt.quantite || ')', ''), CASE WHEN mt.pour_le IS NOT NULL THEN ', pour le ' || to_char(mt.pour_le, 'DD/MM') ELSE '' END, CASE WHEN b THEN ', ça bloque le travail' ELSE '' END);
      PERFORM public.atelier_int_prevenir(public.atelier_int_acheteurs(aff), 'À commander : ' || coalesce(ch, 'atelier'), h || '.'); ph := ph || to_jsonb(format('%s, il manque : %s', coalesce(ch, 'Atelier'), h)); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('matiere_id', mt.id));

    ELSIF t IN ('commande','recu','matiere_annuler') THEN
      IF nullif(x->>'id', '') IS NULL AND t = 'recu' THEN
        IF char_length(coalesce(txt, '')) NOT BETWEEN 2 AND 300 THEN RAISE EXCEPTION 'Qu''est-ce qui est arrivé ?'; END IF; INSERT INTO public.atelier_matieres (affaire_id, metier_id, texte, quantite, statut, commande_le, cree_par) VALUES (aff, met, txt, nullif(btrim(x->>'quantite'), ''), 'commande', now(), auth.uid()) RETURNING * INTO mt; txt := NULL; ids := ids || to_jsonb(mt.id);
      ELSE SELECT * INTO mt FROM public.atelier_matieres m WHERE m.id = (x->>'id')::uuid FOR UPDATE; IF mt.id IS NULL THEN RAISE EXCEPTION 'Ligne introuvable'; END IF; ch := public.atelier_int_chantier(mt.affaire_id); END IF;
      IF mt.statut NOT IN ('demande','commande') THEN al := al || to_jsonb(format('« %s » : déjà %s', mt.texte, CASE mt.statut WHEN 'recu' THEN 'reçu' ELSE 'annulé' END)); CONTINUE; END IF;
      IF t = 'commande' THEN
        IF NOT public.atelier_int_role('admin','bureau_etude','commercial') THEN RAISE EXCEPTION 'Commander : réservé au bureau d''études et au chargé d''affaires' USING ERRCODE = '42501'; END IF;
        UPDATE public.atelier_matieres SET statut = 'commande', etat = NULL, fournisseur = coalesce(nullif(btrim(x->>'fournisseur'), ''), fournisseur), promis_le = coalesce(nullif(x->>'promis_le', '')::date, promis_le), reponse = coalesce(txt, reponse), commande_le = now(), commande_par = auth.uid(), maj_le = now() WHERE id = mt.id RETURNING * INTO mt;
        h := format('commandé%s%s', coalesce(' chez ' || mt.fournisseur, ''), CASE WHEN mt.promis_le IS NOT NULL THEN ', promis le ' || to_char(mt.promis_le, 'DD/MM') ELSE '' END);
        IF mt.pour_le IS NOT NULL AND mt.promis_le > mt.pour_le THEN al := al || to_jsonb(format('« %s » arrivera après la date voulue (%s)', mt.texte, to_char(mt.pour_le, 'DD/MM'))); END IF; PERFORM public.atelier_int_prevenir(ARRAY[mt.cree_par], 'Commandé : ' || coalesce(ch, 'atelier'), mt.texte || ' : ' || h || '.');
      ELSIF t = 'recu' THEN
        h := coalesce(x->>'etat', 'complet'); IF h NOT IN ('complet','partiel','abime') THEN RAISE EXCEPTION 'Complet, incomplet ou abîmé ?'; END IF;
        UPDATE public.atelier_matieres SET statut = CASE h WHEN 'complet' THEN 'recu' WHEN 'abime' THEN 'demande' ELSE 'commande' END, etat = h, recu_le = now(), recu_par = auth.uid(), place = coalesce(nullif(btrim(x->>'place'), ''), place), reponse = coalesce(txt, reponse), maj_le = now() WHERE id = mt.id RETURNING * INTO mt;
        IF h <> 'complet' THEN PERFORM public.atelier_int_prevenir(public.atelier_int_sinon(ARRAY[mt.commande_par], public.atelier_int_acheteurs(mt.affaire_id)), CASE h WHEN 'abime' THEN 'Reçu abîmé : ' ELSE 'Reçu incomplet : ' END || coalesce(ch, 'atelier'), mt.texte || coalesce('. ' || txt, '.')); END IF;
        IF mt.cree_par IS DISTINCT FROM auth.uid() THEN PERFORM public.atelier_int_prevenir(ARRAY[mt.cree_par], 'Arrivé : ' || coalesce(ch, 'atelier'), format('%s (%s)%s.', mt.texte, public.atelier_int_libelle(h), coalesce(', rangé : ' || mt.place, ''))); END IF; h := format('reçu, %s%s', public.atelier_int_libelle(h), coalesce(', rangé : ' || mt.place, ''));
      ELSE
        IF NOT (mt.cree_par = auth.uid() OR public.atelier_int_role('admin','bureau_etude','commercial')) THEN RAISE EXCEPTION 'Seule la personne qui a demandé peut annuler, ou celle qui commande' USING ERRCODE = '42501'; END IF;
        UPDATE public.atelier_matieres SET statut = 'annule', reponse = coalesce(txt, reponse), maj_le = now() WHERE id = mt.id; PERFORM public.atelier_int_prevenir(ARRAY[mt.cree_par], 'Pas commandé : ' || coalesce(ch, 'atelier'), mt.texte || coalesce(' : ' || txt, '') || '.'); h := 'annulé'; END IF;
      ph := ph || to_jsonb(format('%s, %s : %s', coalesce(ch, 'Atelier'), mt.texte, h)); PERFORM public.atelier_int_noter(t, mt.affaire_id, jsonb_build_object('matiere_id', mt.id));

    ELSIF t = 'renfort' THEN
      IF met IS NULL THEN RAISE EXCEPTION 'Quel métier ?'; END IF; IF NOT public.atelier_int_chef() THEN RAISE EXCEPTION 'Demander un renfort : réservé aux chefs' USING ERRCODE = '42501'; END IF;
      n := coalesce((x->>'nombre')::integer, 1); du := (x->>'du')::date; au := coalesce(nullif(x->>'au', '')::date, du); IF du IS NULL OR du < auj OR au < du OR au - du > 92 OR n NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Combien de personnes, et de quand à quand ?'; END IF;
      INSERT INTO public.atelier_renforts (metier_id, nombre, du, au, affaire_id, note, cree_par) VALUES (met, n, du, au, aff, left(txt, 300), auth.uid()) RETURNING id INTO v; ids := ids || to_jsonb(v);
      h := format('%s personne%s en %s, %s%s', n, CASE WHEN n > 1 THEN 's' ELSE '' END, public.atelier_int_metier(met), public.atelier_int_jours(du, au), coalesce(', pour ' || ch, '')); PERFORM public.atelier_int_prevenir(public.atelier_int_comptes('logistique', 'rh'), 'Renfort demandé à l''atelier', h || coalesce('. ' || txt, '.')); ph := ph || to_jsonb('Renfort demandé : ' || h); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('renfort_id', v));
    ELSIF t = 'renfort_regler' THEN
      SELECT * INTO rf FROM public.atelier_renforts r WHERE r.id = (x->>'id')::uuid FOR UPDATE; IF rf.id IS NULL OR rf.statut = 'annule' THEN RAISE EXCEPTION 'Demande introuvable'; END IF; b := coalesce(x->>'statut', 'trouve') = 'trouve';
      IF NOT (public.atelier_int_role('admin','logistique','rh') OR NOT b AND rf.cree_par = auth.uid()) THEN RAISE EXCEPTION 'Réservé à la logistique et à la RH' USING ERRCODE = '42501'; END IF;
      UPDATE public.atelier_renforts SET statut = CASE WHEN b THEN 'trouve' ELSE 'annule' END, reponse = left(txt, 300), traite_par = auth.uid(), traite_le = now() WHERE id = rf.id; h := format('Renfort %s, %s : %s%s', public.atelier_int_metier(rf.metier_id), public.atelier_int_jours(rf.du, rf.au), CASE WHEN b THEN 'trouvé' ELSE 'annulé' END, coalesce(', ' || txt, ''));
      PERFORM public.atelier_int_prevenir(ARRAY[rf.cree_par], CASE WHEN b THEN 'Renfort trouvé' ELSE 'Renfort annulé' END, h || '.'); ph := ph || to_jsonb(h); PERFORM public.atelier_int_noter(t, rf.affaire_id, jsonb_build_object('renfort_id', rf.id));

    ELSIF t IN ('lancer','clore','reprendre','ranger','note','priorite','periode','pieces_du_devis') THEN
      IF aff IS NULL THEN RAISE EXCEPTION 'Quel chantier ?'; END IF; IF NOT (public.atelier_int_chef() OR public.fabrication_droit_interne(aff, 'modifier')) THEN RAISE EXCEPTION 'Réservé aux chefs, au bureau d''études et au chef de projet' USING ERRCODE = '42501'; END IF;
      INSERT INTO public.atelier_chantiers (affaire_id) VALUES (aff) ON CONFLICT DO NOTHING;
      IF t = 'lancer' THEN
        UPDATE public.atelier_chantiers SET lance_le = coalesce(lance_le, now()), lance_par = coalesce(lance_par, auth.uid()), clos_le = NULL, clos_par = NULL, zone = coalesce(nullif(btrim(x->>'zone'), ''), zone), note = coalesce(left(txt, 500), note), maj_le = now(), maj_par = auth.uid() WHERE affaire_id = aff; h := 'lancé à l''atelier';
        IF NOT EXISTS (SELECT 1 FROM public.atelier_int_depart(aff, auj)) THEN al := al || to_jsonb(ch || ' : pas de date de montage, demandez-la'); END IF; IF NOT EXISTS (SELECT 1 FROM public.fabrication_pieces p WHERE p.affaire_id = aff AND p.supprime_le IS NULL) THEN al := al || to_jsonb(ch || ' : aucune pièce, créez-les depuis le devis'); END IF;
        IF NOT EXISTS (SELECT 1 FROM public.fabrication_documents d WHERE d.affaire_id = aff AND d.retire_le IS NULL AND d.usage = 'plan') THEN al := al || to_jsonb(ch || ' : aucun plan accroché'); END IF; SELECT count(*) INTO n FROM public.atelier_matieres m WHERE m.affaire_id = aff AND m.statut IN ('demande','commande'); IF n > 0 THEN al := al || to_jsonb(format('%s : %s matière%s à recevoir', ch, n, CASE WHEN n > 1 THEN 's' ELSE '' END)); END IF;
        PERFORM public.atelier_int_prevenir(public.atelier_int_projet(aff), 'Lancé à l''atelier : ' || ch, coalesce(txt, 'La fabrication commence.'));
      ELSIF t = 'clore' THEN
        SELECT count(*) INTO n FROM public.atelier_int_etapes(ARRAY[aff]) e WHERE e.statut <> 'termine'; IF n > 0 THEN al := al || to_jsonb(format('%s : %s case%s pas cochée%s', ch, n, CASE WHEN n > 1 THEN 's' ELSE '' END, CASE WHEN n > 1 THEN 's' ELSE '' END)); END IF;
        UPDATE public.atelier_chantiers SET clos_le = now(), clos_par = auth.uid(), zone = NULL, priorite_le = NULL, priorite_par = NULL, maj_le = now(), maj_par = auth.uid() WHERE affaire_id = aff; h := 'fini pour l''atelier, il quitte la liste';
      ELSIF t = 'reprendre' THEN UPDATE public.atelier_chantiers SET clos_le = NULL, clos_par = NULL, maj_le = now(), maj_par = auth.uid() WHERE affaire_id = aff; h := 'de retour dans la liste de l''atelier';
      ELSIF t = 'ranger' THEN h := nullif(btrim(x->>'zone'), ''); IF char_length(h) > 60 THEN RAISE EXCEPTION 'Zone : 60 caractères au plus'; END IF; UPDATE public.atelier_chantiers SET zone = h, maj_le = now(), maj_par = auth.uid() WHERE affaire_id = aff; h := CASE WHEN h IS NULL THEN 'place libérée' ELSE 'rangé : ' || h END;
      ELSIF t = 'note' THEN UPDATE public.atelier_chantiers SET note = left(txt, 500), maj_le = now(), maj_par = auth.uid() WHERE affaire_id = aff; h := coalesce('note : ' || left(txt, 500), 'note effacée');
      ELSIF t = 'priorite' THEN b := coalesce((x->>'valeur')::boolean, true); UPDATE public.atelier_chantiers SET priorite_le = CASE WHEN b THEN now() END, priorite_par = CASE WHEN b THEN auth.uid() END, maj_le = now(), maj_par = auth.uid() WHERE affaire_id = aff; h := CASE WHEN b THEN 'passe devant les autres' ELSE 'reprend sa place' END;
        IF b THEN PERFORM public.atelier_int_prevenir((SELECT coalesce(array_agg(z.c), '{}') FROM public.atelier_int_travaux(ARRAY[aff]) w, unnest(public.atelier_int_chefs(w.metier_id)) z(c) WHERE w.reste > 0 OR w.finies < w.pieces), 'Passe devant : ' || ch, coalesce(txt, 'Ce chantier passe avant les autres.')); END IF;
      ELSIF t = 'periode' THEN
        IF NOT public.atelier_int_chef() THEN RAISE EXCEPTION 'Poser une période : réservé aux chefs et à la logistique' USING ERRCODE = '42501'; END IF; du := (x->>'du')::date; au := coalesce(nullif(x->>'au', '')::date, du); IF met IS NULL OR du IS NULL OR au < du OR au - du > 190 OR au < auj THEN RAISE EXCEPTION 'Quel métier, et de quand à quand ?'; END IF;
        INSERT INTO public.affaire_planning_metier (affaire_id, metier_id, date_debut, date_fin) VALUES (aff, met, du, au) ON CONFLICT (affaire_id, metier_id) DO UPDATE SET date_debut = excluded.date_debut, date_fin = excluded.date_fin, updated_at = now(); h := public.atelier_int_metier(met) || ' ' || public.atelier_int_jours(du, au);
        IF EXISTS (SELECT 1 FROM public.atelier_int_depart(aff, auj) d WHERE d.le <= au) THEN al := al || to_jsonb(ch || ' : cette période finit après le départ'); END IF;
      ELSE n := public.fabrication_reprendre_interne(aff); IF n = 0 THEN al := al || to_jsonb(ch || ' : rien de nouveau à reprendre du devis signé'); CONTINUE; END IF; h := n || CASE WHEN n > 1 THEN ' pièces créées depuis le devis' ELSE ' pièce créée depuis le devis' END; END IF;
      ph := ph || to_jsonb(ch || ' : ' || h); PERFORM public.atelier_int_noter(t, aff, jsonb_strip_nulls(jsonb_build_object('zone', x->>'zone')));

    ELSIF t = 'controle' THEN
      h := x->>'genre'; IF coalesce(h, '') NOT IN ('depart','revue','ronde') OR h <> 'ronde' AND aff IS NULL THEN RAISE EXCEPTION 'Quel contrôle, et de quel chantier ?'; END IF;
      IF jsonb_typeof(x->'points') IS DISTINCT FROM 'array' OR jsonb_array_length(x->'points') NOT BETWEEN 1 AND 40 OR EXISTS (SELECT 1 FROM jsonb_array_elements(x->'points') p WHERE coalesce(p->>'etat', '') NOT IN ('bon','a_reprendre','sans_objet') OR char_length(coalesce(p->>'texte', '')) NOT BETWEEN 1 AND 160 OR char_length(p->>'note') > 300) THEN RAISE EXCEPTION 'Répondez à chaque point : bon, à reprendre ou sans objet'; END IF;
      q := (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('texte', p->>'texte', 'etat', p->>'etat', 'note', nullif(btrim(p->>'note'), '')))) FROM jsonb_array_elements(x->'points') p); b := NOT EXISTS (SELECT 1 FROM jsonb_array_elements(q) p WHERE p->>'etat' = 'a_reprendre');
      INSERT INTO public.atelier_controles (genre, affaire_id, points, note, resultat, photos, par) VALUES (h, aff, q, txt, CASE WHEN b THEN 'bon' ELSE 'a_reprendre' END, coalesce(ARRAY(SELECT d.id FROM public.affaire_documents d WHERE aff IS NOT NULL AND d.affaire_id = aff AND d.deleted_at IS NULL AND d.id::text IN (SELECT jsonb_array_elements_text(coalesce(x->'photos', '[]'::jsonb)))), '{}'), auth.uid()) RETURNING id INTO v; ids := ids || to_jsonb(v);
      SELECT string_agg(lower(p->>'texte') || coalesce(' (' || (p->>'note') || ')', ''), ', ') INTO txt FROM jsonb_array_elements(q) p WHERE p->>'etat' = 'a_reprendre'; txt := CASE WHEN b THEN CASE h WHEN 'depart' THEN 'bon pour le départ' ELSE 'tout est bon' END ELSE 'à reprendre : ' || txt END;
      IF aff IS NOT NULL AND (h = 'depart' OR NOT b) THEN PERFORM public.atelier_int_prevenir((SELECT public.atelier_int_projet(aff) || CASE WHEN h = 'revue' THEN public.atelier_int_sinon(ARRAY[a.dessinateur_id], public.atelier_int_comptes('bureau_etude')) ELSE '{}'::uuid[] END FROM public.affaires a WHERE a.id = aff), CASE h WHEN 'depart' THEN 'Contrôle avant départ : ' ELSE 'Revue de plan : ' END || ch, upper(left(txt, 1)) || substr(txt, 2) || '.'); END IF;
      ph := ph || to_jsonb(coalesce(ch || ', ', '') || public.atelier_int_libelle(h) || ' : ' || txt); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('controle_id', v, 'genre', h, 'bon', b));

    ELSIF t = 'reprise' THEN
      IF aff IS NULL OR met IS NULL OR coalesce(x->>'decision', '') NOT IN ('refaire','reparer') OR coalesce(x->>'cause', '') NOT IN ('casse','plan','debit','matiere','finition','transport','client','autre') THEN RAISE EXCEPTION 'Quelle pièce, quel métier, refaire ou réparer, et pourquoi ?'; END IF;
      IF NOT public.atelier_int_chef() AND NOT public.fabrication_droit_interne(aff, 'modifier') THEN RAISE EXCEPTION 'Réservé aux chefs, au bureau d''études et au chef de projet' USING ERRCODE = '42501'; END IF;
      INSERT INTO public.atelier_reprises (affaire_id, piece_id, metier_id, decision, cause, heures, note, par) VALUES (aff, pc.id, met, x->>'decision', x->>'cause', nullif(x->>'heures', '')::numeric, left(txt, 500), auth.uid()) RETURNING id INTO v; ids := ids || to_jsonb(v);
      h := format('%s %s en %s (%s)', coalesce('« ' || pc.nom || ' »', 'une pièce'), public.atelier_int_libelle(x->>'decision'), public.atelier_int_metier(met), public.atelier_int_libelle(x->>'cause'));
      IF pc.id IS NOT NULL AND public.atelier_int_peut_finir(aff, met) AND public.atelier_int_rouvrir(pc.id, met, 'Reprise : ' || public.atelier_int_libelle(x->>'cause') || coalesce('. ' || txt, ''), false) THEN h := h || ', décochée'; END IF;
      PERFORM public.atelier_int_prevenir(public.atelier_int_projet(aff), 'Reprise à l''atelier : ' || ch, h || coalesce('. ' || txt, '.')); ph := ph || to_jsonb(ch || ' : ' || h); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('reprise_id', v));

    ELSIF t IN ('machine','entretien') THEN
      SELECT * INTO mc FROM public.atelier_machines m WHERE m.id = (x->>'id')::uuid AND m.retire_le IS NULL FOR UPDATE; IF mc.id IS NULL THEN RAISE EXCEPTION 'Machine introuvable'; END IF; IF NOT (public.atelier_int_chef() OR public.atelier_int_role('bureau_etude')) THEN RAISE EXCEPTION 'Réservé aux chefs' USING ERRCODE = '42501'; END IF;
      IF t = 'entretien' THEN
        du := coalesce(nullif(x->>'le', '')::date, auj); IF du > auj OR du < auj - 400 THEN RAISE EXCEPTION 'Entretien : une date passée'; END IF; UPDATE public.atelier_machines SET entretien_le = greatest(du, coalesce(entretien_le, du)) WHERE id = mc.id; INSERT INTO public.atelier_machine_suivi (machine_id, genre, note, par) VALUES (mc.id, 'entretien', left(txt, 300), auth.uid()); h := 'entretien fait le ' || to_char(du, 'DD/MM');
      ELSE
        h := x->>'etat'; IF coalesce(h, '') NOT IN ('marche','surveiller','arret') THEN RAISE EXCEPTION 'En marche, à surveiller ou à l''arrêt ?'; END IF; du := nullif(x->>'retour_le', '')::date;
        UPDATE public.atelier_machines SET etat = h, etat_note = CASE WHEN h <> 'marche' THEN left(txt, 300) END, etat_le = now(), etat_par = auth.uid(), retour_le = CASE WHEN h <> 'marche' THEN du END WHERE id = mc.id; INSERT INTO public.atelier_machine_suivi (machine_id, genre, note, par) VALUES (mc.id, CASE h WHEN 'arret' THEN 'panne' WHEN 'surveiller' THEN 'surveiller' ELSE 'repare' END, left(txt, 300), auth.uid());
        IF h = 'arret' OR h = 'marche' AND mc.etat = 'arret' THEN PERFORM public.atelier_int_prevenir((SELECT coalesce(array_agg(DISTINCT e.profile_id), '{}') FROM public.heures_chefs c JOIN public.employes e ON e.id IN (c.employe_id, c.remplacant_id) WHERE c.perimetre = 'atelier') || public.atelier_int_comptes('atelier_chef'), CASE h WHEN 'arret' THEN 'Machine à l''arrêt : ' ELSE 'Machine de nouveau en marche : ' END || mc.nom, coalesce(txt || '. ', '') || CASE WHEN h = 'arret' AND du IS NOT NULL THEN 'Retour prévu le ' || to_char(du, 'DD/MM') || '.' WHEN h = 'arret' THEN 'Pas de date de retour.' ELSE 'Le travail peut reprendre.' END); END IF;
        IF h = 'arret' AND mc.metier_id IS NOT NULL THEN SELECT count(DISTINCT w.affaire_id) INTO n FROM public.atelier_int_travaux(ARRAY(SELECT c.affaire_id FROM public.atelier_int_chantiers(auj) c WHERE c.ouvres BETWEEN 0 AND 10)) w WHERE w.metier_id = mc.metier_id AND w.reste > 0; IF n > 0 THEN al := al || to_jsonb(format('%s chantier%s des deux semaines à venir passe%s en %s', n, CASE WHEN n > 1 THEN 's' ELSE '' END, CASE WHEN n > 1 THEN 'nt' ELSE '' END, public.atelier_int_metier(mc.metier_id))); END IF; END IF;
        h := public.atelier_int_libelle(h) || CASE WHEN h <> 'marche' AND du IS NOT NULL THEN ', retour prévu le ' || to_char(du, 'DD/MM') ELSE '' END; END IF;
      ph := ph || to_jsonb(mc.nom || ' : ' || h || coalesce(' (' || txt || ')', '')); PERFORM public.atelier_int_noter(t, NULL, jsonb_build_object('machine_id', mc.id, 'etat', x->>'etat'));
    ELSIF t IN ('machine_fiche','option') THEN
      IF NOT (public.is_admin() OR cardinality(public.atelier_int_mes_metiers()) > 0) THEN RAISE EXCEPTION 'Réservé aux chefs d''atelier et aux administrateurs' USING ERRCODE = '42501'; END IF;
      IF t = 'option' THEN
        IF coalesce(x->>'cle', '') NOT IN ('points_depart','points_ronde','points_revue','points_accueil') OR jsonb_typeof(x->'valeur') IS DISTINCT FROM 'array' OR jsonb_array_length(x->'valeur') NOT BETWEEN 1 AND 30 OR EXISTS (SELECT 1 FROM jsonb_array_elements(x->'valeur') p WHERE jsonb_typeof(p) <> 'string' OR char_length(btrim(p #>> '{}')) NOT BETWEEN 2 AND 160) THEN RAISE EXCEPTION 'De 1 à 30 points, 160 caractères au plus chacun'; END IF;
        UPDATE public.atelier_options SET valeur = x->'valeur', maj_le = now(), maj_par = auth.uid() WHERE cle = x->>'cle'; ph := ph || to_jsonb('Liste mise à jour : ' || public.atelier_int_libelle(replace(x->>'cle', 'points_', ''))); PERFORM public.atelier_int_noter(t, NULL, jsonb_build_object('cle', x->>'cle'));
      ELSE
        v := nullif(x->>'id', '')::uuid;
        IF v IS NULL THEN INSERT INTO public.atelier_machines (nom, metier_id, ordre) VALUES (btrim(coalesce(x->>'nom', '')), met, (SELECT coalesce(max(m.ordre), 0) + 1 FROM public.atelier_machines m)) RETURNING id INTO v; ids := ids || to_jsonb(v); END IF;
        UPDATE public.atelier_machines SET nom = coalesce(nullif(btrim(x->>'nom'), ''), nom), metier_id = CASE WHEN x ? 'metier_id' THEN met ELSE metier_id END, emplacement = CASE WHEN x ? 'emplacement' THEN nullif(btrim(x->>'emplacement'), '') ELSE emplacement END, contact = CASE WHEN x ? 'contact' THEN nullif(btrim(x->>'contact'), '') ELSE contact END, entretien_jours = CASE WHEN x ? 'entretien_jours' THEN nullif(x->>'entretien_jours', '')::integer ELSE entretien_jours END,
          entretien_quoi = CASE WHEN x ? 'entretien_quoi' THEN nullif(btrim(x->>'entretien_quoi'), '') ELSE entretien_quoi END, sur_autorisation = coalesce((x->>'sur_autorisation')::boolean, sur_autorisation), retire_le = CASE WHEN coalesce((x->>'retirer')::boolean, false) THEN now() ELSE retire_le END WHERE id = v AND retire_le IS NULL RETURNING * INTO mc;
        IF mc.id IS NULL THEN RAISE EXCEPTION 'Machine introuvable'; END IF; ph := ph || to_jsonb(mc.nom || CASE WHEN mc.retire_le IS NOT NULL THEN ' : retirée de la liste' ELSE ' : fiche à jour' END); PERFORM public.atelier_int_noter(t, NULL, jsonb_build_object('machine_id', mc.id)); END IF;

    ELSIF t = 'accueil' THEN
      v := (x->>'employe_id')::uuid; SELECT e.prenom || ' ' || e.nom INTO h FROM public.employes e WHERE e.id = v AND e.actif; IF h IS NULL THEN RAISE EXCEPTION 'Personne inconnue ou inactive'; END IF;
      IF NOT (public.atelier_int_role('admin','rh') OR EXISTS (SELECT 1 FROM public.heures_chefs c JOIN public.employes e ON e.id IN (c.employe_id, c.remplacant_id) WHERE e.profile_id = auth.uid())) THEN RAISE EXCEPTION 'Accueil : réservé aux chefs et à la RH' USING ERRCODE = '42501'; END IF;
      IF jsonb_typeof(x->'points') IS DISTINCT FROM 'array' OR jsonb_array_length(x->'points') NOT BETWEEN 1 AND 30 OR EXISTS (SELECT 1 FROM jsonb_array_elements(x->'points') p WHERE jsonb_typeof(p) <> 'string' OR char_length(p #>> '{}') > 160) THEN RAISE EXCEPTION 'Cochez ce qui a été expliqué'; END IF; txt := nullif(x->>'signature', ''); IF txt IS NOT NULL AND (txt !~ ('^data:image/png;base' || '64,[A-Za-z0-9+/=]+$') OR char_length(txt) > 200000) THEN RAISE EXCEPTION 'Signature illisible, recommencez'; END IF;
      INSERT INTO public.atelier_accueils AS q (employe_id, fait_le, par, points, machines, signature, signe_le) VALUES (v, auj, auth.uid(), x->'points', ARRAY(SELECT m.id FROM public.atelier_machines m WHERE m.retire_le IS NULL AND m.id::text IN (SELECT jsonb_array_elements_text(coalesce(x->'machines', '[]'::jsonb)))), txt, CASE WHEN txt IS NOT NULL THEN now() END)
        ON CONFLICT (employe_id) DO UPDATE SET fait_le = excluded.fait_le, par = excluded.par, points = excluded.points, machines = excluded.machines, signature = coalesce(excluded.signature, q.signature), signe_le = coalesce(excluded.signe_le, q.signe_le), maj_le = now();
      SELECT string_agg(m.nom, ', ' ORDER BY m.ordre) INTO txt FROM public.atelier_accueils q JOIN public.atelier_machines m ON m.id = ANY (q.machines) WHERE q.employe_id = v; ph := ph || to_jsonb(format('%s accueilli à l''atelier. Machines permises : %s', h, coalesce(txt, 'aucune'))); PERFORM public.atelier_int_noter(t, NULL, jsonb_build_object('employe_id', v));

    ELSIF t = 'prevenir' THEN
      h := x->>'quoi'; IF aff IS NULL OR coalesce(h, '') NOT IN ('retard','question','date') OR h = 'question' AND txt IS NULL THEN RAISE EXCEPTION 'Quel chantier, et que faut-il dire ?'; END IF; n := nullif(x->>'jours', '')::integer; IF n NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'Retard : de 1 à 60 jours'; END IF;
      txt := CASE h WHEN 'retard' THEN format('Retard à l''atelier%s%s.', coalesce(' (' || public.atelier_int_metier(met) || ')', ''), CASE WHEN n IS NOT NULL THEN format(' : %s jour%s', n, CASE WHEN n > 1 THEN 's' ELSE '' END) ELSE '' END) || coalesce(' ' || txt, '') WHEN 'date' THEN 'L''atelier a besoin de la date de montage pour s''organiser.' || coalesce(' ' || txt, '') ELSE txt END;
      av := NULL; noms := ARRAY(SELECT DISTINCT public.heures_int_nom(p) FROM unnest(public.atelier_int_projet(aff)) p WHERE p <> auth.uid()); INSERT INTO public.affaire_commentaires (affaire_id, author_id, body, mentions) VALUES (aff, auth.uid(), txt, ARRAY(SELECT DISTINCT p FROM unnest(public.atelier_int_projet(aff)) p WHERE p <> auth.uid()));
      IF cardinality(noms) = 0 THEN PERFORM public.atelier_int_prevenir(public.atelier_int_comptes('admin'), 'Message de l''atelier : ' || ch, txt); END IF; IF h = 'date' THEN INSERT INTO public.atelier_chantiers (affaire_id, date_demandee_le, date_demandee_par) VALUES (aff, now(), auth.uid()) ON CONFLICT (affaire_id) DO UPDATE SET date_demandee_le = now(), date_demandee_par = auth.uid(); END IF;
      ph := ph || to_jsonb(format('%s, message à %s : %s', ch, CASE WHEN cardinality(noms) > 0 THEN array_to_string(noms, ' et ') ELSE 'la direction' END, txt)); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('quoi', h, 'jours', n));

    ELSIF t = 'temps' THEN
      IF aff IS NULL OR met IS NULL OR coalesce(x->>'avis', '') NOT IN ('juste','court','long') THEN RAISE EXCEPTION 'Quel métier, et le temps du devis était-il juste, trop court ou trop long ?'; END IF; IF NOT public.atelier_int_peut_finir(aff, met) THEN RAISE EXCEPTION 'Avis réservé au chef de ce métier' USING ERRCODE = '42501'; END IF;
      INSERT INTO public.atelier_avis (affaire_id, metier_id, avis, note, par) VALUES (aff, met, x->>'avis', left(txt, 300), auth.uid()) ON CONFLICT (affaire_id, metier_id) DO UPDATE SET avis = excluded.avis, note = excluded.note, le = now(), par = excluded.par; ph := ph || to_jsonb(format('%s, %s : %s%s', ch, public.atelier_int_metier(met), public.atelier_int_libelle(x->>'avis'), coalesce(' (' || txt || ')', ''))); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('metier_id', met, 'avis', x->>'avis'));
    ELSE RAISE EXCEPTION 'Geste inconnu : %', left(coalesce(t, '?'), 40); END IF;
  END LOOP;
  RETURN jsonb_build_object('phrases', ph, 'alertes', al, 'ids', ids);
END $f$;

CREATE FUNCTION public.atelier_enregistrer(_actions jsonb, _essai boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r jsonb;
BEGIN
  PERFORM public.atelier_int_ecriture(_essai);
  IF NOT coalesce(_essai, false) THEN RETURN public.atelier_int_appliquer(_actions); END IF;
  BEGIN r := public.atelier_int_appliquer(_actions); RAISE EXCEPTION USING ERRCODE = 'HX001', MESSAGE = 'essai'; EXCEPTION WHEN SQLSTATE 'HX001' THEN RETURN r || jsonb_build_object('essai', true, 'ids', '[]'::jsonb); END;
END $$;

-- Droits : tables et briques fermées ; seules les fonctions d'écran sont ouvertes aux comptes, et chacune vérifie le rôle.
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT c.oid::regclass AS t FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname IN ('atelier_options','atelier_chantiers','atelier_matieres','atelier_controles','atelier_reprises','atelier_renforts','atelier_machines','atelier_machine_suivi','atelier_accueils','atelier_avis','atelier_journal') LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', r.t); EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC, anon, authenticated', r.t); EXECUTE format('GRANT ALL ON TABLE %s TO service_role', r.t); END LOOP;
  FOR r IN SELECT p.oid::regprocedure AS f, p.proname LIKE 'atelier\_int\_%' AS interne FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND (p.proname LIKE 'atelier\_int\_%' OR p.proname IN ('atelier_module_version','atelier_jour','atelier_pieces','atelier_matieres_lire','atelier_semaine','atelier_libres','atelier_machines_lire','atelier_bilan_lire','atelier_reglages','atelier_compte','atelier_enregistrer')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.f); IF r.interne THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.f); ELSE EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.f); END IF; END LOOP;
END $$;
