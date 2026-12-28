-- RH, partie 4 : demandes des chefs, personnes sans contrat, paie, heures par chantier, fiches, reprise, réglages, accueil.
CREATE FUNCTION public.rh_int_peut_demander() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND auth.jwt()->>'client_id' IS NULL AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.status::text <> 'desactive' AND r.role::text IN ('admin','rh','chef_chantier','chef_metier_scoped','commercial','bureau_etude','atelier_chef','logistique','chef_pose')) $$;
-- État des contrats, sans taux ni date de naissance : pour les chefs aussi.
CREATE FUNCTION public.rh_int_couverture(_employe uuid, _jour date) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce((SELECT public.rh_int_statut(c) FROM public.rh_contrats c WHERE c.employe_id = _employe AND c.annule_le IS NULL AND c.remplace_par IS NULL AND _jour BETWEEN c.date_debut AND c.date_fin
    ORDER BY array_position(ARRAY['signe','a_contresigner','envoye','pret','brouillon','reprise','refuse'], public.rh_int_statut(c)) LIMIT 1), 'aucun') $$;
CREATE FUNCTION public.rh_demandes_lire(_du date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE d date := coalesce(_du, public.heures_int_aujourdhui()); f date := d + 14; t boolean := public.heures_int_total();
BEGIN
  IF NOT public.rh_int_peut_demander() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('du', d, 'au', f,
    'demandes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'personne', e.prenom || ' ' || e.nom, 'du', q.date_debut, 'au', q.date_fin, 'chantiers', public.rh_int_chantiers(q.chantiers), 'mot', q.mot, 'statut', q.statut, 'reponse', q.reponse, 'le', q.demande_le, 'par', public.heures_int_nom(q.demande_par), 'contrat', CASE WHEN c.id IS NULL THEN NULL ELSE public.rh_int_statut(c) END) ORDER BY q.demande_le DESC), '[]'::jsonb)
      FROM (SELECT * FROM public.rh_demandes z WHERE (t OR z.demande_par = auth.uid()) AND z.demande_le > now() - interval '60 days' ORDER BY z.demande_le DESC LIMIT 60) q JOIN public.employes e ON e.id = q.employe_id LEFT JOIN public.rh_contrats c ON c.id = q.contrat_id),
    'prevus', (SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', z.id, 'personne', z.nom, 'du', z.du, 'au', z.au, 'jours', z.n, 'chantiers', public.rh_int_chantiers(z.aff), 'etat', z.etat) ORDER BY z.du, z.nom), '[]'::jsonb) FROM (
      SELECT e.id, e.prenom || ' ' || e.nom AS nom, min(j.jour) AS du, max(j.jour) AS au, count(DISTINCT j.jour)::int AS n, array_agg(DISTINCT j.affaire_id) AS aff, (array_agg(j.etat ORDER BY array_position(ARRAY['aucun','refuse','brouillon','pret','reprise','envoye','a_contresigner','signe'], j.etat)))[1] AS etat
      FROM (SELECT x.*, public.rh_int_couverture(x.employe_id, x.jour) AS etat FROM public.rh_int_journees(d, f) x) j JOIN public.employes e ON e.id = j.employe_id WHERE public.rh_int_statut_personne(e) = 'intermittent' GROUP BY e.id) z));
END $$;
CREATE FUNCTION public.rh_demande_chercher(_recherche text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.rh_int_peut_demander() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('personnes', (SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', e.id, 'prenom', e.prenom, 'nom', e.nom, 'poste', e.poste_principal) ORDER BY e.nom, e.prenom), '[]'::jsonb) FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND public.rh_int_statut_personne(e) <> 'autre'
      AND (coalesce(btrim(_recherche), '') = '' OR extensions.unaccent(lower(e.prenom || ' ' || e.nom || ' ' || e.prenom)) LIKE '%' || extensions.unaccent(lower(btrim(_recherche))) || '%')),
    'chantiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) ORDER BY a.numero DESC), '[]'::jsonb) FROM (SELECT * FROM public.affaires a WHERE a.phase::text = 'signe' AND a.archived_at IS NULL AND (coalesce(btrim(_recherche), '') = '' OR strpos(lower(a.numero || ' ' || a.nom), lower(btrim(_recherche))) > 0) ORDER BY a.numero DESC LIMIT 200) a));
END $$;
CREATE FUNCTION public.rh_demander(_lignes jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE x jsonb; e public.employes; n integer := 0; du date; au date;
BEGIN
  IF NOT public.rh_int_peut_demander() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF; IF jsonb_typeof(_lignes) IS DISTINCT FROM 'array' OR jsonb_array_length(_lignes) NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Entre 1 et 40 personnes à la fois'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(_lignes) LOOP
    SELECT * INTO e FROM public.employes WHERE id = (x->>'employe_id')::uuid AND actif; IF e.id IS NULL OR public.rh_int_statut_personne(e) = 'autre' THEN RAISE EXCEPTION 'Cette personne n''est pas intermittente'; END IF;
    du := (x->>'du')::date; au := coalesce((x->>'au')::date, du); IF du IS NULL OR au < du OR au - du > 366 THEN RAISE EXCEPTION '% % : dates invalides', e.prenom, e.nom; END IF;
    IF EXISTS (SELECT 1 FROM public.rh_demandes d WHERE d.employe_id = e.id AND d.statut = 'a_traiter' AND d.date_debut <= au AND d.date_fin >= du) THEN RAISE EXCEPTION '% % : une demande est déjà en attente sur ces dates', e.prenom, e.nom; END IF;
    INSERT INTO public.rh_demandes (employe_id, date_debut, date_fin, chantiers, mot, demande_par) VALUES (e.id, du, au, ARRAY(SELECT DISTINCT a.id FROM jsonb_array_elements_text(coalesce(x->'chantiers', '[]')) t JOIN public.affaires a ON a.id = t::uuid), nullif(btrim(x->>'mot'), ''), auth.uid()); n := n + 1;
  END LOOP;
  INSERT INTO public.notifications (user_id, type, titre, message, lien) SELECT DISTINCT r.user_id, 'system'::public.notification_type, 'Contrats demandés', n || CASE WHEN n > 1 THEN ' contrats demandés par ' ELSE ' contrat demandé par ' END || coalesce(public.heures_int_nom(auth.uid()), 'un chef') || '.', '/rh/contrats' FROM public.user_roles r WHERE r.role::text = 'rh' AND r.status::text = 'actif' AND r.user_id <> auth.uid();
  RETURN jsonb_build_object('demandes', n);
END $$;
CREATE FUNCTION public.rh_demande_refuser(_id uuid, _reponse text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.rh_int_garde(); IF char_length(btrim(coalesce(_reponse, ''))) < 3 THEN RAISE EXCEPTION 'Dites pourquoi en quelques mots'; END IF; UPDATE public.rh_demandes SET statut = 'refusee', reponse = left(btrim(_reponse), 300), traite_le = now(), traite_par = auth.uid() WHERE id = _id AND statut = 'a_traiter'; IF NOT FOUND THEN RAISE EXCEPTION 'Demande déjà traitée'; END IF; END $$;

-- Heures et personnes sans contrat signé, jour par jour. Un contrat envoyé ou en brouillon ne compte pas comme signé.
CREATE FUNCTION public.rh_int_sans_contrat(_du date, _au date) RETURNS TABLE (employe_id uuid, jour date, affaire_id uuid, faites numeric, prevues numeric, etat text, statut text, dpae boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH j AS MATERIALIZED (SELECT x.*, public.rh_int_statut_personne(e) AS st FROM public.rh_int_journees(_du, _au) x JOIN public.employes e ON e.id = x.employe_id), k AS MATERIALIZED (SELECT DISTINCT j.employe_id, j.jour FROM j WHERE j.st <> 'autre'),
  v AS MATERIALIZED (SELECT k.*, public.rh_int_couverture(k.employe_id, k.jour) AS etat, EXISTS (SELECT 1 FROM public.rh_contrats c WHERE c.employe_id = k.employe_id AND c.annule_le IS NULL AND k.jour BETWEEN c.date_debut AND c.date_fin AND c.dpae_le IS NOT NULL) AS dpae FROM k)
  SELECT j.employe_id, j.jour, j.affaire_id, j.faites, j.prevues, v.etat, j.st, v.dpae FROM j JOIN v ON v.employe_id = j.employe_id AND v.jour = j.jour $$;
CREATE FUNCTION public.rh_sans_contrat(_du date, _au date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
BEGIN
  PERFORM public.rh_int_garde(); IF _du IS NULL OR _au < _du OR _au - _du > 400 THEN RAISE EXCEPTION 'Période invalide'; END IF;
  RETURN (WITH s AS MATERIALIZED (SELECT * FROM public.rh_int_sans_contrat(_du, _au)), m AS (SELECT * FROM s WHERE s.etat <> 'signe')
    SELECT jsonb_build_object('du', _du, 'au', _au, 'aujourdhui', public.heures_int_aujourdhui(), 'personnes_total', (SELECT count(DISTINCT s.employe_id) FROM s), 'heures_total', (SELECT coalesce(trim_scale(sum(s.faites + s.prevues)), 0) FROM s),
      'heures_sans', (SELECT coalesce(trim_scale(sum(m.faites + m.prevues)), 0) FROM m), 'jours_sans', (SELECT count(DISTINCT (m.employe_id, m.jour)) FROM m), 'sans_dpae', (SELECT count(DISTINCT s.employe_id) FROM s WHERE NOT s.dpae AND s.jour <= public.heures_int_aujourdhui() AND s.statut = 'intermittent'),
      'personnes', (SELECT coalesce(jsonb_agg(z.x ORDER BY z.du, z.nom), '[]'::jsonb) FROM (SELECT min(m.jour) AS du, e.nom, jsonb_build_object('personne', public.rh_int_personne(e), 'du', min(m.jour), 'au', max(m.jour), 'jours', count(DISTINCT m.jour), 'passes', count(DISTINCT m.jour) FILTER (WHERE m.jour <= public.heures_int_aujourdhui()), 'faites', trim_scale(sum(m.faites)), 'prevues', trim_scale(sum(m.prevues)),
          'etat', (array_agg(m.etat ORDER BY array_position(ARRAY['aucun','refuse','brouillon','pret','reprise','envoye','a_contresigner'], m.etat)))[1], 'chantiers', public.rh_int_chantiers(array_agg(DISTINCT m.affaire_id))) AS x FROM m JOIN public.employes e ON e.id = m.employe_id GROUP BY e.id, e.*) z)));
END $$;

-- La paie du mois : contrats, étapes faites, et de quoi contrôler. Les heures viennent de heures_mois_lire, le calcul de la règle commune.
CREATE FUNCTION public.rh_paie_lire(_mois date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE m date := date_trunc('month', _mois)::date; f date := (date_trunc('month', _mois) + interval '1 month - 1 day')::date;
BEGIN
  PERFORM public.rh_int_garde(); IF m IS NULL THEN RAISE EXCEPTION 'Mois obligatoire'; END IF;
  RETURN jsonb_build_object('mois', m, 'aujourdhui', public.heures_int_aujourdhui(), 'aem_avant', (f + 15),
    'personnes', (SELECT coalesce(jsonb_agg(public.rh_int_personne(e) || jsonb_build_object('etapes', (SELECT coalesce(jsonb_object_agg(p.etape, p.le), '{}'::jsonb) FROM public.rh_paie p WHERE p.mois = m AND p.employe_id = e.id),
      'contrats', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'numero', c.numero, 'du', c.date_debut, 'au', c.date_fin, 'statut', public.rh_int_statut(c), 'taux', trim_scale(c.taux), 'forfait', c.forfait, 'poste', c.poste, 'numero_objet', c.numero_objet, 'dpae', c.dpae_le IS NOT NULL, 'chantiers', public.rh_int_chantiers(ARRAY(SELECT k.affaire_id FROM public.rh_contrat_chantiers k WHERE k.contrat_id = c.id))) ORDER BY c.date_debut), '[]'::jsonb)
        FROM public.rh_contrats c WHERE c.employe_id = e.id AND c.annule_le IS NULL AND c.remplace_par IS NULL AND c.date_debut <= f AND c.date_fin >= m)) ORDER BY e.nom, e.prenom), '[]'::jsonb)
      FROM public.employes e WHERE EXISTS (SELECT 1 FROM public.rh_contrats c WHERE c.employe_id = e.id AND c.annule_le IS NULL AND c.date_debut <= f AND c.date_fin >= m) OR EXISTS (SELECT 1 FROM public.heures_int_toutes l WHERE l.employe_id = e.id AND l.jour BETWEEN m AND f) OR EXISTS (SELECT 1 FROM public.rh_paie p WHERE p.mois = m AND p.employe_id = e.id)
        OR EXISTS (SELECT 1 FROM public.assignations a WHERE a.employe_id = e.id AND a.date BETWEEN m AND least(f, public.heures_int_aujourdhui()) AND a.statut_confirmation::text <> 'refusee')));
END $$;
CREATE FUNCTION public.rh_paie_noter(_mois date, _employes uuid[], _etape text, _fait boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m date := date_trunc('month', _mois)::date;
BEGIN
  PERFORM public.rh_int_garde(); IF m > public.heures_int_aujourdhui() THEN RAISE EXCEPTION 'Mois à venir'; END IF; IF cardinality(_employes) NOT BETWEEN 1 AND 400 THEN RAISE EXCEPTION 'Personne choisie : aucune, ou trop'; END IF;
  IF _fait THEN INSERT INTO public.rh_paie (mois, employe_id, etape, par) SELECT m, e.id, _etape, auth.uid() FROM public.employes e WHERE e.id = ANY (_employes) ON CONFLICT DO NOTHING; ELSE DELETE FROM public.rh_paie WHERE mois = m AND etape = _etape AND employe_id = ANY (_employes); END IF;
  INSERT INTO public.rh_journal (par, action, employe_id, detail) SELECT auth.uid(), CASE WHEN _fait THEN 'paie' ELSE 'paie_retiree' END, u, jsonb_build_object('mois', m, 'etape', _etape) FROM unnest(_employes) u;
  RETURN jsonb_build_object('notes', cardinality(_employes));
END $$;

-- Heures par chantier, dans le mois et depuis le début, à côté du devis ; avec ce qui est sans contrat signé.
-- Heures du devis : celles des devis signés, une seule version par devis (la plus haute), figées à la validation. Avenants, lots et option retenue s'ajoutent.
CREATE FUNCTION public.rh_int_devis_heures(_affaire uuid) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT trim_scale(sum(h.value::numeric)) FROM (SELECT DISTINCT ON (coalesce(d.famille_id, d.id)) d.totaux_snapshot AS t FROM public.devis d
      WHERE d.affaire_id = _affaire AND d.statut_redaction::text = 'signe' AND d.supprime_le IS NULL AND NOT coalesce(d.est_modele, false) ORDER BY coalesce(d.famille_id, d.id), d.version DESC, d.created_at DESC) q,
    jsonb_each_text(coalesce(q.t->'heures_metier', '{}'::jsonb)) h WHERE h.value ~ '^\d+(\.\d+)?$' $$;
CREATE FUNCTION public.rh_heures_chantiers(_mois date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE m date := date_trunc('month', _mois)::date; f date := (date_trunc('month', _mois) + interval '1 month - 1 day')::date;
BEGIN
  PERFORM public.rh_int_garde(); IF m IS NULL THEN RAISE EXCEPTION 'Mois obligatoire'; END IF;
  RETURN (WITH j AS MATERIALIZED (SELECT x.*, mt.libelle AS metier FROM public.rh_int_journees(m, f) x JOIN public.employes e ON e.id = x.employe_id LEFT JOIN public.metiers mt ON mt.id = e.metier_principal_id), s AS MATERIALIZED (SELECT * FROM public.rh_int_sans_contrat(m, f) q WHERE q.etat <> 'signe'),
    t AS MATERIALIZED (SELECT j.affaire_id, sum(j.validees) AS v, sum(j.faites - j.validees) AS a, sum(j.prevues) AS p, count(DISTINCT j.employe_id) AS n FROM j GROUP BY 1)
    SELECT jsonb_build_object('mois', m, 'chantiers', coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom, 'validees', trim_scale(t.v), 'a_valider', trim_scale(t.a), 'prevues', trim_scale(t.p), 'personnes', t.n,
      'metiers', (SELECT jsonb_agg(jsonb_build_object('metier', coalesce(z.metier, 'Sans métier'), 'heures', trim_scale(z.h), 'personnes', z.n) ORDER BY z.h DESC) FROM (SELECT j.metier, sum(j.faites + j.prevues) AS h, count(DISTINCT j.employe_id) AS n FROM j WHERE j.affaire_id = t.affaire_id GROUP BY 1) z),
      'detail', (SELECT jsonb_agg(jsonb_build_object('personne', e.prenom || ' ' || e.nom, 'metier', z.metier, 'validees', trim_scale(z.v), 'a_valider', trim_scale(z.a), 'prevues', trim_scale(z.p), 'jours', z.n) ORDER BY e.nom, e.prenom) FROM (SELECT j.employe_id, max(j.metier) AS metier, sum(j.validees) AS v, sum(j.faites - j.validees) AS a, sum(j.prevues) AS p, count(DISTINCT j.jour) AS n FROM j WHERE j.affaire_id = t.affaire_id GROUP BY 1) z JOIN public.employes e ON e.id = z.employe_id),
      'cumul', (SELECT coalesce(trim_scale(sum(l.heures)), 0) FROM public.heures_int_toutes l WHERE l.affaire_id = a.id AND l.statut = 'valide'), 'devis', public.rh_int_devis_heures(a.id),
      'sans_contrat_personnes', (SELECT count(DISTINCT s.employe_id) FROM s WHERE s.affaire_id = a.id), 'sans_contrat_heures', (SELECT coalesce(trim_scale(sum(s.faites + s.prevues)), 0) FROM s WHERE s.affaire_id = a.id)) ORDER BY t.v + t.a + t.p DESC, a.numero) FILTER (WHERE a.id IS NOT NULL), '[]'::jsonb),
      'hors_chantier', (SELECT coalesce(trim_scale(sum(j.faites)), 0) FROM j WHERE j.affaire_id IS NULL)) FROM t LEFT JOIN public.affaires a ON a.id = t.affaire_id);
END $$;

-- Jours de contrat par année civile, du premier au dernier jour de chaque contrat (article 4.3.3) : alerte de proposition de CDI.
CREATE FUNCTION public.rh_int_jours_an(_employe uuid, _an integer) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT count(DISTINCT d)::int FROM public.rh_contrats c, generate_series(greatest(c.date_debut, make_date(_an, 1, 1)), least(c.date_fin, make_date(_an, 12, 31)), interval '1 day') d WHERE c.employe_id = _employe AND c.annule_le IS NULL AND c.remplace_par IS NULL AND public.rh_int_statut(c) IN ('signe','reprise','a_contresigner') $$;
CREATE FUNCTION public.rh_personnes(_toutes boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui(); v_an integer := extract(year FROM v_auj);
BEGIN
  PERFORM public.rh_int_garde();
  RETURN jsonb_build_object('an', v_an, 'aujourdhui', v_auj, 'personnes', (SELECT coalesce(jsonb_agg(public.rh_int_personne(e) || jsonb_build_object('naissance', e.date_naissance, 'adresse', e.adresse, 'code_postal', e.code_postal, 'ville', e.ville, 'regime', public.heures_int_regime(e.id),
      'jours_an', public.rh_int_jours_an(e.id, v_an), 'jours_avant', public.rh_int_jours_an(e.id, v_an - 1), 'dernier', (SELECT max(c.date_fin) FROM public.rh_contrats c WHERE c.employe_id = e.id AND c.annule_le IS NULL), 'prochain', (SELECT min(a.date) FROM public.assignations a WHERE a.employe_id = e.id AND a.date >= v_auj AND a.statut_confirmation::text <> 'refusee'),
      'pieces', (SELECT coalesce(jsonb_object_agg(p.piece, jsonb_build_object('recu_le', p.recu_le, 'expire_le', p.expire_le)), '{}'::jsonb) FROM public.rh_pieces p WHERE p.employe_id = e.id)) ORDER BY e.nom, e.prenom), '[]'::jsonb)
    FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND (_toutes OR public.rh_int_statut_personne(e) <> 'autre')));
END $$;
CREATE FUNCTION public.rh_fiche_completer(_employe uuid, _champs jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e public.employes; k text;
BEGIN
  PERFORM public.rh_int_garde(); SELECT * INTO e FROM public.employes WHERE id = _employe FOR UPDATE; IF e.id IS NULL THEN RAISE EXCEPTION 'Personne introuvable'; END IF;
  FOR k IN SELECT jsonb_object_keys(_champs) LOOP IF k NOT IN ('adresse','code_postal','ville','naissance','poste','cadre','taux','forfait','telephone','email','matricule','statut') THEN RAISE EXCEPTION 'Champ inconnu : %', k; END IF; END LOOP;
  IF _champs ? 'code_postal' AND coalesce(_champs->>'code_postal', '') !~ '^(\d{5})?$' THEN RAISE EXCEPTION 'Code postal invalide'; END IF; IF (_champs->>'taux')::numeric NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Taux horaire invalide'; END IF;
  IF (_champs->>'naissance')::date NOT BETWEEN date '1930-01-01' AND public.heures_int_aujourdhui() - 5475 THEN RAISE EXCEPTION 'Date de naissance invalide'; END IF; IF _champs ? 'statut' AND _champs->>'statut' NOT IN ('CDDU intermittent','CDI','CDD chantier','Intérim','Auto-entrepreneur') THEN RAISE EXCEPTION 'Statut inconnu'; END IF;
  UPDATE public.employes SET adresse = CASE WHEN _champs ? 'adresse' THEN nullif(btrim(_champs->>'adresse'), '') ELSE adresse END, code_postal = CASE WHEN _champs ? 'code_postal' THEN nullif(_champs->>'code_postal', '') ELSE code_postal END, ville = CASE WHEN _champs ? 'ville' THEN nullif(btrim(_champs->>'ville'), '') ELSE ville END,
    date_naissance = CASE WHEN _champs ? 'naissance' THEN (_champs->>'naissance')::date ELSE date_naissance END, poste_principal = CASE WHEN _champs ? 'poste' THEN nullif(btrim(_champs->>'poste'), '') ELSE poste_principal END, est_cadre = coalesce((_champs->>'cadre')::boolean, est_cadre), taux_horaire_brut = CASE WHEN _champs ? 'taux' THEN (_champs->>'taux')::numeric ELSE taux_horaire_brut END,
    forfait = coalesce((_champs->>'forfait')::boolean, forfait), telephone = CASE WHEN _champs ? 'telephone' THEN nullif(btrim(_champs->>'telephone'), '') ELSE telephone END, email = CASE WHEN _champs ? 'email' THEN nullif(btrim(_champs->>'email'), '') ELSE email END, matricule_silae = CASE WHEN _champs ? 'matricule' THEN nullif(btrim(_champs->>'matricule'), '') ELSE matricule_silae END,
    statut_contrat = CASE WHEN _champs ? 'statut' THEN (_champs->>'statut')::public.statut_contrat_type ELSE statut_contrat END WHERE id = _employe RETURNING * INTO e;
  PERFORM public.rh_int_noter('fiche', NULL, _employe, jsonb_build_object('champs', (SELECT jsonb_agg(q) FROM jsonb_object_keys(_champs) q))); RETURN public.rh_int_personne(e);
END $$;
CREATE FUNCTION public.rh_piece_noter(_employe uuid, _piece text, _recu date, _expire date) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.rh_int_garde(); IF _recu IS NULL AND _expire IS NULL THEN DELETE FROM public.rh_pieces WHERE employe_id = _employe AND piece = _piece; ELSE INSERT INTO public.rh_pieces (employe_id, piece, recu_le, expire_le, maj_par) VALUES (_employe, _piece, _recu, _expire, auth.uid()) ON CONFLICT (employe_id, piece) DO UPDATE SET recu_le = EXCLUDED.recu_le, expire_le = EXCLUDED.expire_le, maj_le = now(), maj_par = auth.uid(); END IF; PERFORM public.rh_int_noter('piece', NULL, _employe, jsonb_build_object('piece', _piece)); END $$;

-- Reprise de l'historique du générateur Excel : aperçu, puis écriture. Un contrat repris est « reprise » : on ne sait pas s'il a été signé.
CREATE FUNCTION public.rh_reprise(_lignes jsonb, _essai boolean DEFAULT true) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE x jsonb; e public.employes; n integer := 0; deja integer := 0; chev integer := 0; v_id uuid; du date; au date; v_an text;
BEGIN
  PERFORM public.rh_int_garde(); IF jsonb_typeof(_lignes) IS DISTINCT FROM 'array' OR jsonb_array_length(_lignes) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Entre 1 et 1000 lignes'; END IF;
  FOR x IN SELECT t.v FROM jsonb_array_elements(_lignes) t(v) ORDER BY t.v->>'du' LOOP
    SELECT * INTO e FROM public.employes WHERE id = (x->>'employe_id')::uuid; IF e.id IS NULL THEN RAISE EXCEPTION 'Personne introuvable'; END IF; du := (x->>'du')::date; au := (x->>'au')::date;
    IF du IS NULL OR au IS NULL OR au < du OR au - du > 366 THEN RAISE EXCEPTION '% % : dates invalides', e.prenom, e.nom; END IF;
    IF EXISTS (SELECT 1 FROM public.rh_contrats c WHERE c.employe_id = e.id AND c.annule_le IS NULL AND c.date_debut = du AND c.date_fin = au) THEN deja := deja + 1; CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM public.rh_contrats c WHERE c.employe_id = e.id AND c.annule_le IS NULL AND c.source <> 'reprise' AND c.date_debut <= au AND c.date_fin >= du) THEN chev := chev + 1; CONTINUE; END IF;
    n := n + 1; CONTINUE WHEN _essai;
    INSERT INTO public.rh_contrats (numero, employe_id, date_debut, date_fin, poste, cadre, taux, chantier_texte, source, date_emission, mode, cree_par) VALUES (public.rh_int_numero(du), e.id, du, au, nullif(btrim(x->>'poste'), ''), e.est_cadre, nullif((x->>'taux')::numeric, 0), left(nullif(btrim(x->>'chantier'), ''), 200), 'reprise', (x->>'emis')::date, 'adobe', auth.uid()) RETURNING id INTO v_id;
    INSERT INTO public.rh_contrat_chantiers SELECT DISTINCT v_id, a.id FROM regexp_matches(coalesce(x->>'chantier', ''), '(?:^|\D)(\d{4})(?!\d)', 'g') r JOIN public.affaires a ON a.numero = r[1];
  END LOOP;
  IF NOT _essai THEN PERFORM public.rh_int_noter('reprise', NULL, NULL, jsonb_build_object('contrats', n)); END IF;
  RETURN jsonb_build_object('contrats', n, 'deja', deja, 'chevauchent', chev, 'essai', _essai);
END $$;

CREATE FUNCTION public.rh_reglages() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.rh_int_garde(); RETURN jsonb_build_object('options', (SELECT jsonb_object_agg(o.cle, o.valeur) FROM public.rh_options o), 'admin', public.is_admin(), 'signataires', (SELECT coalesce(jsonb_agg(public.heures_int_nom(t::uuid)), '[]'::jsonb) FROM jsonb_array_elements_text(public.rh_int_option('signataires')) t),
  'administrateurs', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nom', coalesce(p.full_name, split_part(p.email, '@', 1))) ORDER BY p.full_name), '[]'::jsonb) FROM public.profiles p JOIN public.user_roles r ON r.user_id = p.id AND r.role::text = 'admin' AND r.status::text <> 'desactive'),
  'modeles', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'genre', m.genre, 'nom', m.nom, 'corps', m.corps, 'statut', m.statut, 'note', m.note, 'cree_le', m.cree_le, 'active_le', m.active_le, 'active_par', public.heures_int_nom(m.active_par)) ORDER BY m.genre DESC, m.statut = 'actif' DESC, m.cree_le DESC), '[]'::jsonb) FROM public.rh_modeles m)); END $$;
CREATE FUNCTION public.rh_option_definir(_cle text, _valeur jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.rh_int_garde();
  IF NOT (CASE _cle WHEN 'signature_lien' THEN _valeur IN ('"ouvert"', '"ferme"') WHEN 'coupe_mois' THEN jsonb_typeof(_valeur) = 'boolean' WHEN 'delai_signature' THEN jsonb_typeof(_valeur) = 'number' AND _valeur::text::numeric BETWEEN 0 AND 15 WHEN 'certification' THEN jsonb_typeof(_valeur) = 'string' AND char_length(_valeur #>> '{}') <= 60 WHEN 'mail_rh' THEN jsonb_typeof(_valeur) = 'string' AND _valeur #>> '{}' ~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' WHEN 'mention_signataire' THEN jsonb_typeof(_valeur) = 'string' AND char_length(btrim(_valeur #>> '{}')) BETWEEN 5 AND 90 WHEN 'signataires' THEN jsonb_typeof(_valeur) = 'array' ELSE false END) THEN RAISE EXCEPTION 'Réglage invalide'; END IF;
  IF _cle IN ('signataires','signature_lien','mention_signataire') AND NOT public.is_admin() THEN RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501'; END IF;
  IF _cle = 'signataires' AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(_valeur) t WHERE NOT public.has_role(t::uuid, 'admin')) THEN RAISE EXCEPTION 'Un signataire doit être administrateur'; END IF;
  UPDATE public.rh_options SET valeur = _valeur, maj_le = now(), maj_par = auth.uid() WHERE cle = _cle; PERFORM public.rh_int_noter('reglage', NULL, NULL, jsonb_build_object('cle', _cle)); END $$;
CREATE FUNCTION public.rh_modele_enregistrer(_id uuid, _genre text, _nom text, _corps text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v uuid; b text; BEGIN PERFORM public.rh_int_garde();
  SELECT string_agg(DISTINCT r[1], ', ') INTO b FROM regexp_matches(_corps, '\{\{([^}]*)\}\}', 'g') r WHERE r[1] NOT IN ('numero','salarie','adresse','naissance','poste','categorie','classification','chantiers','numero_objet','lieu','debut','fin','taux','emission','duree_travail','certification','mail_rh','contrat_initial'); IF b IS NOT NULL THEN RAISE EXCEPTION 'Blanc inconnu dans le texte : %', b; END IF;
  -- Un modèle actif ou ancien ne se réécrit pas : l'enregistrer crée une nouvelle version, en brouillon.
  UPDATE public.rh_modeles SET nom = btrim(_nom), corps = _corps WHERE id = _id AND statut = 'brouillon' RETURNING id INTO v; IF v IS NULL THEN INSERT INTO public.rh_modeles (genre, nom, corps, cree_par) VALUES (_genre, btrim(_nom), _corps, auth.uid()) RETURNING id INTO v; END IF; PERFORM public.rh_int_noter('modele', NULL, NULL, jsonb_build_object('modele', v)); RETURN v; END $$;
CREATE FUNCTION public.rh_modele_activer(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m public.rh_modeles; BEGIN PERFORM public.rh_int_garde(); IF NOT public.is_admin() THEN RAISE EXCEPTION 'Un administrateur active le modèle, après la relecture de la RH' USING ERRCODE = '42501'; END IF; SELECT * INTO m FROM public.rh_modeles WHERE id = _id; IF m.id IS NULL THEN RAISE EXCEPTION 'Modèle introuvable'; END IF;
  IF m.genre = 'contrat' AND (SELECT count(*) FROM unnest(ARRAY['salarie','poste','chantiers','debut','fin','taux']) k WHERE strpos(m.corps, '{{' || k || '}}') = 0) > 0 THEN RAISE EXCEPTION 'Il manque un blanc obligatoire : salarié, poste, chantiers, début, fin ou taux'; END IF;
  UPDATE public.rh_modeles SET statut = 'ancien' WHERE genre = m.genre AND statut = 'actif' AND id <> _id; UPDATE public.rh_modeles SET statut = 'actif', active_le = now(), active_par = auth.uid() WHERE id = _id; PERFORM public.rh_int_noter('modele_actif', NULL, NULL, jsonb_build_object('modele', _id)); END $$;

-- L'accueil de la RH : ce qui attend, tout de suite. Des nombres et des noms, jamais un montant.
CREATE FUNCTION public.rh_accueil() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE d date := public.heures_int_aujourdhui(); p jsonb; mp date := (date_trunc('month', d) - interval '1 month')::date; v_an integer := extract(year FROM d);
BEGIN
  PERFORM public.rh_int_garde(); p := public.rh_int_propositions(d - 14, d + 45);
  RETURN (WITH s AS MATERIALIZED (SELECT * FROM public.rh_int_sans_contrat(least(date_trunc('month', d)::date, d - 6), d + 7)), c AS MATERIALIZED (SELECT c.*, public.rh_int_statut(c) AS st FROM public.rh_contrats c WHERE c.date_fin >= d - 60)
    SELECT jsonb_build_object('aujourdhui', d, 'signataire', public.rh_int_signataire(),
      'a_preparer', (SELECT count(*) FROM jsonb_array_elements(p) x WHERE x->>'genre' = 'creer'), 'a_ajuster', (SELECT count(*) FROM jsonb_array_elements(p) x WHERE x->>'genre' <> 'creer'), 'urgents', (SELECT count(*) FROM jsonb_array_elements(p) x WHERE x->>'genre' = 'creer' AND x->>'urgence' <> 'normal'),
      'demandes', (SELECT count(*) FROM public.rh_demandes q WHERE q.statut = 'a_traiter'), 'a_figer', (SELECT count(*) FROM c WHERE c.st = 'brouillon'), 'a_envoyer', (SELECT count(*) FROM c WHERE c.st = 'pret'), 'en_attente', (SELECT count(*) FROM c WHERE c.st = 'envoye'), 'refuses', (SELECT count(*) FROM c WHERE c.st = 'refuse'),
      'en_retard', (SELECT count(*) FROM c WHERE c.st IN ('envoye','pret','brouillon') AND c.date_debut <= d), 'a_signer_employeur', (SELECT count(*) FROM c WHERE c.st IN ('pret','envoye','a_contresigner') AND c.signe_employeur_le IS NULL),
      'dpae', (SELECT count(*) FROM c WHERE c.dpae_le IS NULL AND c.st NOT IN ('annule','remplace','reprise','refuse') AND c.date_debut <= public.rh_int_ouvres_apres(d, 2)), 'dpae_retard', (SELECT count(*) FROM c WHERE c.dpae_le IS NULL AND c.st NOT IN ('annule','remplace','reprise','refuse') AND c.date_debut <= d),
      'sur_place_sans', (SELECT coalesce(jsonb_agg(z.n ORDER BY z.n), '[]'::jsonb) FROM (SELECT DISTINCT e.prenom || ' ' || e.nom AS n FROM s JOIN public.employes e ON e.id = s.employe_id WHERE s.jour = d AND s.etat <> 'signe') z), 'mois_sans_personnes', (SELECT count(DISTINCT s.employe_id) FROM s WHERE s.jour BETWEEN date_trunc('month', d)::date AND d AND s.etat <> 'signe'), 'mois_sans_heures', (SELECT coalesce(trim_scale(sum(s.faites + s.prevues)), 0) FROM s WHERE s.jour BETWEEN date_trunc('month', d)::date AND d AND s.etat <> 'signe'),
      'fiches', (SELECT count(*) FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND public.rh_int_statut_personne(e) = 'intermittent' AND jsonb_array_length(public.rh_int_manques(e)) > 0), 'a_preciser', (SELECT count(*) FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND public.rh_int_statut_personne(e) = 'a_preciser'),
      'pieces', (SELECT coalesce(jsonb_agg(jsonb_build_object('personne', e.prenom || ' ' || e.nom, 'piece', q.piece, 'expire_le', q.expire_le) ORDER BY q.expire_le), '[]'::jsonb) FROM public.rh_pieces q JOIN public.employes e ON e.id = q.employe_id AND e.actif WHERE q.expire_le <= d + 30),
      -- Article 4.3.3 : 152 jours par an sur les deux dernières années civiles. Exact seulement si l'historique des contrats est complet.
      'cdi', (SELECT coalesce(jsonb_agg(jsonb_build_object('personne', z.n, 'avant', z.a, 'an', z.b) ORDER BY z.b DESC), '[]'::jsonb) FROM (SELECT e.prenom || ' ' || e.nom AS n, public.rh_int_jours_an(e.id, v_an - 1) AS a, public.rh_int_jours_an(e.id, v_an) AS b FROM public.employes e WHERE e.actif AND EXISTS (SELECT 1 FROM public.rh_contrats q WHERE q.employe_id = e.id)) z WHERE z.b >= 130 OR z.a >= 152),
      'paie', (SELECT jsonb_build_object('mois', mp, 'arrete', EXISTS (SELECT 1 FROM public.heures_mois h WHERE h.mois = mp AND h.arrete), 'personnes', count(DISTINCT l.employe_id), 'transmis', (SELECT count(*) FROM public.rh_paie r WHERE r.mois = mp AND r.etape = 'transmis'), 'aem', (SELECT count(*) FROM public.rh_paie r WHERE r.mois = mp AND r.etape = 'aem'), 'aem_avant', (date_trunc('month', d)::date + 14)) FROM public.heures_int_toutes l WHERE l.jour >= mp AND l.jour < date_trunc('month', d)::date)));
END $$;
CREATE FUNCTION public.rh_compte() RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE d date := public.heures_int_aujourdhui(); BEGIN PERFORM public.rh_int_garde(); RETURN (SELECT count(*) FROM jsonb_array_elements(public.rh_int_propositions(d - 14, d + 14)) x WHERE x->>'genre' = 'creer') + (SELECT count(*) FROM public.rh_demandes q WHERE q.statut = 'a_traiter'); END $$;

-- Droits : les outils internes à personne, les fonctions de la RH aux comptes connectés (elles vérifient le rôle), les trois du lien à tous.
DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS s, p.proname AS n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND (p.proname LIKE 'rh\_%' OR p.proname LIKE 'contrat\_public\_%') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.s);
    IF f.n LIKE 'contrat\_public\_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated', f.s); ELSIF f.n NOT LIKE 'rh\_int\_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.s); END IF;
  END LOOP; END $$;
