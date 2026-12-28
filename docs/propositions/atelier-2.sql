
-- ATELIER, partie 2 : lire. Une fonction par écran, tout en une fois.
CREATE FUNCTION public.atelier_int_moi() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('prenom', (SELECT split_part(public.heures_int_nom(auth.uid()), ' ', 1)), 'employe_id', public.heures_int_ma_fiche(), 'metiers', to_jsonb(public.atelier_int_mes_metiers()), 'admin', public.is_admin(), 'commander', public.atelier_int_role('admin','bureau_etude','commercial'),
    'staffer', public.atelier_int_role('admin','logistique','atelier_chef','chef_chantier'), 'renforts', public.atelier_int_role('admin','logistique','rh'), 'regler', public.is_admin() OR cardinality(public.atelier_int_mes_metiers()) > 0) $$;
CREATE FUNCTION public.atelier_int_liste_metiers() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_agg(jsonb_build_object('id', m.id, 'nom', m.libelle, 'chef', (SELECT e.prenom FROM public.heures_chefs c JOIN public.employes e ON e.id = c.employe_id WHERE c.perimetre = 'atelier' AND c.metier_id = m.id LIMIT 1)) ORDER BY public.atelier_int_rang(m.id, m.id), m.id) FROM public.metiers m WHERE m.id IN (1,2,3,4,5,9) $$;
CREATE FUNCTION public.atelier_int_matiere(_m public.atelier_matieres) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('id', _m.id, 'affaire', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) END, 'piece', p.nom, 'metier_id', _m.metier_id, 'texte', _m.texte, 'quantite', _m.quantite, 'pour_le', _m.pour_le, 'bloque', _m.bloque, 'statut', _m.statut, 'fournisseur', _m.fournisseur, 'promis_le', _m.promis_le,
    'recu_le', _m.recu_le, 'etat', _m.etat, 'place', _m.place, 'reponse', _m.reponse, 'le', _m.cree_le, 'par', public.heures_int_nom(_m.cree_par), 'mien', _m.cree_par = auth.uid(), 'commande_par', public.heures_int_nom(_m.commande_par))
  FROM (SELECT 1) z LEFT JOIN public.affaires a ON a.id = _m.affaire_id LEFT JOIN public.fabrication_pieces p ON p.id = _m.piece_id $$;
CREATE FUNCTION public.atelier_int_machine(_m public.atelier_machines) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('id', _m.id, 'nom', _m.nom, 'metier_id', _m.metier_id, 'emplacement', _m.emplacement, 'contact', _m.contact, 'etat', _m.etat, 'etat_note', _m.etat_note, 'etat_le', _m.etat_le, 'etat_par', public.heures_int_nom(_m.etat_par), 'retour_le', _m.retour_le,
    'entretien_jours', _m.entretien_jours, 'entretien_quoi', _m.entretien_quoi, 'entretien_le', _m.entretien_le, 'prochain', CASE WHEN _m.entretien_jours IS NOT NULL THEN coalesce(_m.entretien_le, _m.cree_le::date) + _m.entretien_jours END, 'sur_autorisation', _m.sur_autorisation) $$;
-- Les chantiers avec l'état de leurs métiers : la base de la journée, des pièces, de la semaine.
CREATE FUNCTION public.atelier_int_vue_chantiers(_jour date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH c AS MATERIALIZED (SELECT * FROM public.atelier_int_chantiers(_jour)), t AS MATERIALIZED (SELECT * FROM public.atelier_int_travaux(ARRAY(SELECT c.affaire_id FROM c)))
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.affaire_id, 'numero', c.numero, 'nom', c.nom, 'depart', c.depart, 'quoi', c.quoi, 'heure', to_char(c.heure, 'HH24:MI'), 'ouvres', c.ouvres, 'signe_le', c.signe_le::date, 'chef_projet', public.heures_int_nom(c.cp), 'charge_affaires', public.heures_int_nom(c.ca), 'dessinateur', public.heures_int_nom(c.be), 'lance_le', c.lance_le::date, 'zone', c.zone, 'note', c.note, 'date_demandee_le', c.date_demandee_le::date, 'priorite', c.priorite, 'source', c.source,
      'metiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('metier_id', t.metier_id, 'pieces', t.pieces, 'finies', t.finies, 'pretes', t.pretes, 'arrivee', t.arrivee, 'heures', trim_scale(round(t.heures, 1)), 'reste', trim_scale(round(t.reste, 1)), 'source', t.source, 'debut', p.date_debut, 'fin', p.date_fin) ORDER BY public.atelier_int_rang(t.metier_id, t.metier_id), t.metier_id), '[]'::jsonb)
        FROM t LEFT JOIN public.affaire_planning_metier p ON p.affaire_id = t.affaire_id AND p.metier_id = t.metier_id WHERE t.affaire_id = c.affaire_id),
      'bloquees', (SELECT count(*) FROM public.fabrication_signalements s JOIN public.fabrication_pieces p ON p.id = s.piece_id AND p.supprime_le IS NULL WHERE s.affaire_id = c.affaire_id AND s.traite_le IS NULL),
      'manques', (SELECT count(*) FROM public.atelier_matieres m WHERE m.affaire_id = c.affaire_id AND m.statut IN ('demande','commande')),
      'equipe', (SELECT count(DISTINCT coalesce(s.employe_id, s.dispos_intervenant_id)) FROM public.assignations s WHERE s.affaire_id = c.affaire_id AND s.pole_planning = 'atelier' AND s.date = _jour),
      'controle', (SELECT jsonb_build_object('resultat', k.resultat, 'le', k.le, 'par', public.heures_int_nom(k.par), 'note', k.note, 'points', k.points) FROM public.atelier_controles k WHERE k.affaire_id = c.affaire_id AND k.genre = 'depart' ORDER BY k.le DESC LIMIT 1),
      'revue', (SELECT jsonb_build_object('resultat', k.resultat, 'le', k.le, 'par', public.heures_int_nom(k.par), 'note', k.note, 'points', k.points) FROM public.atelier_controles k WHERE k.affaire_id = c.affaire_id AND k.genre = 'revue' ORDER BY k.le DESC LIMIT 1))
    ORDER BY c.depart NULLS LAST, c.numero), '[]'::jsonb) FROM c $$;

-- L'écran « Aujourd'hui ».
CREATE FUNCTION public.atelier_jour(_jour date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui(); j date := coalesce(_jour, v_auj);
BEGIN
  PERFORM public.atelier_int_garde(); IF j NOT BETWEEN v_auj - 60 AND v_auj + 92 THEN RAISE EXCEPTION 'Jour hors période'; END IF;
  RETURN jsonb_build_object('jour', j, 'aujourdhui', v_auj, 'moi', public.atelier_int_moi(), 'metiers', public.atelier_int_liste_metiers(), 'chantiers', public.atelier_int_vue_chantiers(j),
    'equipe', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'origine', e.origine, 'prenom', e.prenom, 'nom', e.nom, 'metier_id', e.metier_id, 'permanent', e.permanent, 'apprenti', e.apprenti, 'absent', e.employe_id IS NOT NULL AND public.atelier_int_absent(e.employe_id, j),
          'dispo', CASE WHEN e.employe_id IS NOT NULL THEN public.heures_int_dispo(e.employe_id, j) END, 'accueilli', EXISTS (SELECT 1 FROM public.atelier_accueils q WHERE q.employe_id = e.employe_id),
          'travail', (SELECT coalesce(jsonb_agg(jsonb_build_object('affaire_id', s.affaire_id, 'metier_id', s.metier_id, 'numero', a.numero, 'nom', a.nom) ORDER BY a.numero), '[]'::jsonb) FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id WHERE s.pole_planning = 'atelier' AND s.date = j AND coalesce(s.employe_id, s.dispos_intervenant_id) = e.id AND s.statut_confirmation::text IS DISTINCT FROM 'refusee'),
          'terrain', (SELECT jsonb_build_object('numero', a.numero, 'nom', a.nom, 'etape', t.type::text) FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id LEFT JOIN public.affaire_etapes_logistiques t ON t.id = s.etape_logistique_id WHERE s.pole_planning IS DISTINCT FROM 'atelier' AND NOT s.historique_terrain AND s.date = j AND coalesce(s.employe_id, s.dispos_intervenant_id) = e.id AND s.statut_confirmation::text IS DISTINCT FROM 'refusee' LIMIT 1),
          'avant', (SELECT coalesce(jsonb_agg(jsonb_build_object('affaire_id', s.affaire_id, 'metier_id', s.metier_id, 'numero', a.numero, 'jour', s.date) ORDER BY a.numero), '[]'::jsonb) FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id WHERE s.pole_planning = 'atelier' AND coalesce(s.employe_id, s.dispos_intervenant_id) = e.id
              AND s.date = (SELECT max(z.date) FROM public.assignations z WHERE z.pole_planning = 'atelier' AND z.date BETWEEN j - 7 AND j - 1 AND coalesce(z.employe_id, z.dispos_intervenant_id) = e.id))) ORDER BY e.metier_id NULLS LAST, e.prenom, e.nom), '[]'::jsonb) FROM public.atelier_int_equipe(j, j) e),
    'bloquees', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'affaire_id', s.affaire_id, 'numero', a.numero, 'chantier', a.nom, 'piece_id', p.id, 'piece', p.nom, 'code', p.code, 'motif', s.motif, 'note', s.note, 'le', s.cree_le, 'par', public.heures_int_nom(s.cree_par), 'mien', s.cree_par = auth.uid(), 'reponse', s.reponse, 'traite_le', s.traite_le, 'traite_par', public.heures_int_nom(s.traite_par),
          'metiers', (SELECT coalesce(jsonb_agg(m.metier_id ORDER BY m.metier_id), '[]'::jsonb) FROM public.fabrication_piece_metiers m WHERE m.piece_id = p.id AND m.actif AND m.statut <> 'termine')) ORDER BY s.traite_le NULLS FIRST, s.cree_le), '[]'::jsonb)
        FROM public.fabrication_signalements s JOIN public.fabrication_pieces p ON p.id = s.piece_id AND p.supprime_le IS NULL JOIN public.affaires a ON a.id = s.affaire_id AND a.archived_at IS NULL WHERE s.traite_le IS NULL OR s.cree_par = auth.uid() AND s.traite_le > now() - interval '3 days'),
    'matieres', (SELECT coalesce(jsonb_agg(public.atelier_int_matiere(m) ORDER BY m.bloque DESC, coalesce(m.promis_le, m.pour_le) NULLS LAST, m.cree_le), '[]'::jsonb) FROM public.atelier_matieres m WHERE m.statut IN ('demande','commande') AND (m.bloque OR m.pour_le <= j + 2 OR m.promis_le <= j + 1)),
    'arrivages', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'affaire_id', a.id, 'numero', a.numero, 'nom', a.nom, 'le', e.date_debut, 'heure', to_char(e.heure_debut, 'HH24:MI'), 'contenu', e.contenu) ORDER BY e.date_debut, e.heure_debut), '[]'::jsonb) FROM public.affaire_etapes_logistiques e JOIN public.affaires a ON a.id = e.affaire_id WHERE e.type::text = 'appro' AND e.statut::text IN ('propose','valide') AND e.date_debut BETWEEN j AND j + 7),
    'machines', (SELECT coalesce(jsonb_agg(public.atelier_int_machine(m) ORDER BY m.etat, m.ordre), '[]'::jsonb) FROM public.atelier_machines m WHERE m.retire_le IS NULL AND (m.etat <> 'marche' OR m.entretien_jours IS NOT NULL AND coalesce(m.entretien_le, m.cree_le::date) + m.entretien_jours <= j + 7)),
    'renforts', public.atelier_int_renforts(j, j + 14), 'heures_a_valider', CASE WHEN public.user_has_cap('action.validate_hours') THEN (public.heures_equipe_compte()->>'a_valider')::integer END);
END $$;
CREATE FUNCTION public.atelier_int_renforts(_du date, _au date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'metier_id', r.metier_id, 'nombre', r.nombre, 'du', r.du, 'au', r.au, 'affaire', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) END, 'note', r.note, 'statut', r.statut, 'reponse', r.reponse, 'par', public.heures_int_nom(r.cree_par), 'mien', r.cree_par = auth.uid(), 'le', r.cree_le) ORDER BY r.du, r.cree_le), '[]'::jsonb)
  FROM public.atelier_renforts r LEFT JOIN public.affaires a ON a.id = r.affaire_id WHERE r.statut <> 'annule' AND r.au >= _du AND r.du <= _au $$;

-- Les pièces d'un chantier, métier par métier, avec leurs plans.
CREATE FUNCTION public.atelier_pieces(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
BEGIN
  PERFORM public.atelier_int_garde(); IF NOT EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND a.phase::text = 'signe') THEN RAISE EXCEPTION 'Chantier signé introuvable'; END IF;
  RETURN (WITH e AS MATERIALIZED (SELECT * FROM public.atelier_int_etapes(ARRAY[_affaire]))
    SELECT jsonb_build_object('affaire_id', _affaire, 'finir', (SELECT coalesce(jsonb_agg(m.id), '[]'::jsonb) FROM public.metiers m WHERE m.id IN (1,2,3,4,5,9) AND public.atelier_int_peut_finir(_affaire, m.id)),
      'pieces', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'code', p.code, 'nom', p.nom, 'quantite', trim_scale(p.quantite), 'groupe', g.nom, 'emplacement', p.emplacement, 'dimensions', p.dimensions, 'finition', p.finition, 'note', coalesce(p.note_atelier, p.description_atelier),
          'metiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('metier_id', e.metier_id, 'fini', e.statut = 'termine', 'le', e.termine_le, 'par', e.par, 'prete', e.prete, 'rang', e.rang) ORDER BY e.rang, e.metier_id), '[]'::jsonb) FROM e WHERE e.piece_id = p.id),
          'documents', (SELECT coalesce(jsonb_agg(jsonb_build_object('nom', coalesce(d.nom_lisible, d.filename), 'usage', f.usage, 'chemin', d.storage_path, 'mime', d.mime_type) ORDER BY f.usage DESC, f.cree_le DESC), '[]'::jsonb) FROM public.fabrication_documents f JOIN public.affaire_documents d ON d.id = f.document_id AND d.deleted_at IS NULL WHERE f.piece_id = p.id AND f.retire_le IS NULL),
          'bloquee', (SELECT jsonb_build_object('id', s.id, 'motif', s.motif, 'note', s.note, 'le', s.cree_le, 'par', public.heures_int_nom(s.cree_par), 'mien', s.cree_par = auth.uid()) FROM public.fabrication_signalements s WHERE s.piece_id = p.id AND s.traite_le IS NULL ORDER BY s.cree_le DESC LIMIT 1),
          'manques', (SELECT count(*) FROM public.atelier_matieres m WHERE m.piece_id = p.id AND m.statut IN ('demande','commande')), 'reprises', (SELECT count(*) FROM public.atelier_reprises r WHERE r.piece_id = p.id)) ORDER BY p.ordre, p.id), '[]'::jsonb)
        FROM public.fabrication_pieces p LEFT JOIN public.fabrication_pieces g ON g.id = p.groupe_id WHERE p.affaire_id = _affaire AND p.supprime_le IS NULL AND NOT p.est_groupe),
      'documents', (SELECT coalesce(jsonb_agg(jsonb_build_object('nom', coalesce(d.nom_lisible, d.filename), 'usage', f.usage, 'chemin', d.storage_path, 'mime', d.mime_type) ORDER BY f.cree_le DESC), '[]'::jsonb) FROM public.fabrication_documents f JOIN public.affaire_documents d ON d.id = f.document_id AND d.deleted_at IS NULL WHERE f.affaire_id = _affaire AND f.piece_id IS NULL AND f.retire_le IS NULL)));
END $$;

CREATE FUNCTION public.atelier_matieres_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui();
BEGIN
  PERFORM public.atelier_int_garde();
  RETURN jsonb_build_object('aujourdhui', v_auj, 'moi', public.atelier_int_moi(), 'metiers', public.atelier_int_liste_metiers(), 'chantiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.affaire_id, 'numero', c.numero, 'nom', c.nom, 'depart', c.depart) ORDER BY c.depart NULLS LAST, c.numero), '[]'::jsonb) FROM public.atelier_int_chantiers(v_auj) c),
    'lignes', (SELECT coalesce(jsonb_agg(public.atelier_int_matiere(m) ORDER BY m.cree_le DESC), '[]'::jsonb) FROM public.atelier_matieres m WHERE m.statut IN ('demande','commande') OR m.statut = 'recu' AND m.recu_le > now() - interval '21 days'),
    'arrivages', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'affaire_id', a.id, 'numero', a.numero, 'nom', a.nom, 'le', e.date_debut, 'heure', to_char(e.heure_debut, 'HH24:MI'), 'contenu', e.contenu) ORDER BY e.date_debut, e.heure_debut), '[]'::jsonb) FROM public.affaire_etapes_logistiques e JOIN public.affaires a ON a.id = e.affaire_id WHERE e.type::text = 'appro' AND e.statut::text IN ('propose','valide') AND e.date_debut BETWEEN v_auj - 2 AND v_auj + 21));
END $$;

-- La semaine : qui est posé où, ce qui reste à faire par chantier et par métier, et combien de monde on a. Le partage par semaine se calcule à l'écran.
CREATE FUNCTION public.atelier_semaine(_lundi date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui(); l date := date_trunc('week', coalesce(_lundi, v_auj))::date;
BEGIN
  PERFORM public.atelier_int_garde(); IF l NOT BETWEEN v_auj - 60 AND v_auj + 120 THEN RAISE EXCEPTION 'Semaine hors période'; END IF;
  RETURN jsonb_build_object('lundi', l, 'aujourdhui', v_auj, 'moi', public.atelier_int_moi(), 'metiers', public.atelier_int_liste_metiers(), 'chantiers', public.atelier_int_vue_chantiers(greatest(v_auj, l)), 'feries', (SELECT coalesce(jsonb_agg(d::date), '[]'::jsonb) FROM generate_series(l, l + 41, interval '1 day') d WHERE public.rh_int_ferie(d::date)),
    'equipe', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'origine', e.origine, 'prenom', e.prenom, 'nom', e.nom, 'metier_id', e.metier_id, 'permanent', e.permanent, 'apprenti', e.apprenti,
          'jours', (SELECT coalesce(jsonb_object_agg(d::date, z.v) FILTER (WHERE z.v <> '{}'::jsonb), '{}'::jsonb) FROM generate_series(l, l + 6, interval '1 day') d, LATERAL (SELECT jsonb_strip_nulls(jsonb_build_object('absent', CASE WHEN e.employe_id IS NOT NULL AND public.atelier_int_absent(e.employe_id, d::date) THEN true END, 'dispo', CASE WHEN e.employe_id IS NOT NULL THEN public.heures_int_dispo(e.employe_id, d::date) END,
              'travail', (SELECT jsonb_agg(jsonb_build_object('affaire_id', s.affaire_id, 'metier_id', s.metier_id, 'numero', a.numero) ORDER BY a.numero) FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id WHERE s.pole_planning = 'atelier' AND s.date = d::date AND coalesce(s.employe_id, s.dispos_intervenant_id) = e.id AND s.statut_confirmation::text IS DISTINCT FROM 'refusee'),
              'terrain', (SELECT a.numero FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id WHERE s.pole_planning IS DISTINCT FROM 'atelier' AND NOT s.historique_terrain AND s.date = d::date AND coalesce(s.employe_id, s.dispos_intervenant_id) = e.id AND s.statut_confirmation::text IS DISTINCT FROM 'refusee' LIMIT 1))) AS v) z)) ORDER BY e.metier_id NULLS LAST, e.prenom, e.nom), '[]'::jsonb) FROM public.atelier_int_equipe(l, l + 6) e),
    'poses', (SELECT coalesce(jsonb_agg(jsonb_build_object('metier_id', q.m, 'lundi', q.s, 'jours', q.n)), '[]'::jsonb) FROM (SELECT coalesce(s.metier_id, e.metier_principal_id) AS m, date_trunc('week', s.date)::date AS s, count(*) AS n FROM public.assignations s LEFT JOIN public.employes e ON e.id = s.employe_id WHERE s.pole_planning = 'atelier' AND s.date BETWEEN l AND l + 41 AND s.statut_confirmation::text IS DISTINCT FROM 'refusee' GROUP BY 1, 2) q),
    'permanents', (SELECT coalesce(jsonb_object_agg(q.metier_principal_id, q.n), '{}'::jsonb) FROM (SELECT e.metier_principal_id, count(*) AS n FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND NOT e.non_staffing AND e.metier_principal_id IN (1,2,3,4,5,9) AND public.heures_int_regime(e.id) IN ('annualise','permanent') GROUP BY 1) q),
    'renforts', public.atelier_int_renforts(l, l + 41));
END $$;
-- Qui peut venir en renfort sur un métier : libre d'après ses disponibilités d'abord, puis ceux qui ont déjà travaillé ici.
CREATE FUNCTION public.atelier_libres(_metier integer, _du date, _au date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
BEGIN
  PERFORM public.atelier_int_garde(); IF _du IS NULL OR _au IS NULL OR _au < _du OR _au - _du > 31 THEN RAISE EXCEPTION 'Période de 31 jours au plus'; END IF;
  RETURN (WITH j AS (SELECT d::date AS d FROM generate_series(_du, _au, interval '1 day') d WHERE extract(isodow FROM d) < 6 AND NOT public.rh_int_ferie(d::date)),
      e AS MATERIALIZED (SELECT x.id, x.prenom, x.nom, public.heures_int_regime(x.id) IN ('annualise','permanent') AS permanent, (SELECT count(*) FROM j) AS total,
          (SELECT count(*) FROM j WHERE public.heures_int_dispo(x.id, j.d) IN ('journee','tout')) AS libre, (SELECT count(*) FROM j WHERE public.heures_int_dispo(x.id, j.d) = 'pas_dispo' OR public.atelier_int_absent(x.id, j.d)) AS non,
          (SELECT count(DISTINCT s.date) FROM public.assignations s JOIN j ON j.d = s.date WHERE s.employe_id = x.id AND s.statut_confirmation::text IS DISTINCT FROM 'refusee') AS pris, (SELECT max(s.date) FROM public.assignations s WHERE s.employe_id = x.id AND s.date < _du) AS dernier
        FROM public.employes x WHERE x.actif AND x.fusionne_dans IS NULL AND NOT x.non_staffing AND (x.metier_principal_id = _metier OR _metier = ANY (x.metiers_secondaires)))
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'prenom', q.prenom, 'nom', q.nom, 'permanent', q.permanent, 'total', q.total, 'libre', q.libre, 'pris', q.pris, 'dernier', q.dernier) ORDER BY q.libre DESC, q.pris, q.dernier DESC NULLS LAST, q.prenom), '[]'::jsonb) FROM (SELECT * FROM e WHERE e.non < e.total AND e.pris < e.total ORDER BY e.libre DESC, e.pris, e.dernier DESC NULLS LAST LIMIT 40) q);
END $$;

CREATE FUNCTION public.atelier_machines_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui();
BEGIN
  PERFORM public.atelier_int_garde();
  RETURN jsonb_build_object('aujourdhui', v_auj, 'moi', public.atelier_int_moi() || jsonb_build_object('accueillir', public.atelier_int_role('admin','rh') OR EXISTS (SELECT 1 FROM public.heures_chefs c JOIN public.employes e ON e.id IN (c.employe_id, c.remplacant_id) WHERE e.profile_id = auth.uid())), 'metiers', public.atelier_int_liste_metiers(),
    'machines', (SELECT coalesce(jsonb_agg(public.atelier_int_machine(m) || jsonb_build_object('suivi', (SELECT coalesce(jsonb_agg(jsonb_build_object('genre', s.genre, 'note', s.note, 'le', s.le, 'par', public.heures_int_nom(s.par)) ORDER BY s.id DESC), '[]'::jsonb) FROM (SELECT * FROM public.atelier_machine_suivi z WHERE z.machine_id = m.id ORDER BY z.id DESC LIMIT 8) s)) ORDER BY m.ordre, m.nom), '[]'::jsonb) FROM public.atelier_machines m WHERE m.retire_le IS NULL),
    'personnes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'prenom', e.prenom, 'nom', e.nom, 'metier_id', e.metier_id, 'permanent', e.permanent, 'prochain', (SELECT min(s.date) FROM public.assignations s WHERE s.employe_id = e.id AND s.pole_planning = 'atelier' AND s.date >= v_auj), 'accueil', CASE WHEN q.employe_id IS NOT NULL THEN jsonb_build_object('le', q.fait_le, 'par', public.heures_int_nom(q.par), 'points', q.points, 'machines', to_jsonb(q.machines), 'signe_le', q.signe_le) END) ORDER BY (q.employe_id IS NOT NULL), e.permanent, e.prenom, e.nom), '[]'::jsonb)
      FROM public.atelier_int_equipe(v_auj, v_auj + 14) e LEFT JOIN public.atelier_accueils q ON q.employe_id = e.employe_id WHERE e.employe_id IS NOT NULL),
    'rondes', (SELECT coalesce(jsonb_agg(jsonb_build_object('le', k.le, 'par', public.heures_int_nom(k.par), 'resultat', k.resultat, 'note', k.note, 'points', k.points) ORDER BY k.le DESC), '[]'::jsonb) FROM (SELECT * FROM public.atelier_controles z WHERE z.genre = 'ronde' ORDER BY z.le DESC LIMIT 6) k),
    'points', (SELECT jsonb_object_agg(replace(o.cle, 'points_', ''), o.valeur) FROM public.atelier_options o WHERE o.cle LIKE 'points\_%'));
END $$;

-- Le bilan : heures du devis et heures validées par métier, sans aucun nom ; ce qu'il a fallu refaire ; l'avis du chef.
CREATE FUNCTION public.atelier_bilan_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui();
BEGIN
  PERFORM public.atelier_int_garde();
  RETURN (WITH c AS MATERIALIZED (SELECT a.id, a.numero, a.nom, a.date_montage, k.clos_le::date AS clos FROM public.affaires a LEFT JOIN public.atelier_chantiers k ON k.affaire_id = a.id WHERE a.phase::text = 'signe' AND (a.archived_at IS NULL OR a.archived_at > now() - interval '120 days') AND (a.date_montage BETWEEN v_auj - 120 AND v_auj OR k.clos_le > now() - interval '120 days')
        AND EXISTS (SELECT 1 FROM public.atelier_int_heures_devis(a.id) h WHERE h.metier_id IN (1,2,3,4,5,9))),
      f AS MATERIALIZED (SELECT l.affaire_id, e.metier_principal_id AS metier_id, sum(l.heures) AS h FROM public.heures_int_toutes l JOIN public.employes e ON e.id = l.employe_id WHERE l.affaire_id IN (SELECT c.id FROM c) AND l.statut = 'valide' GROUP BY 1, 2)
    SELECT jsonb_build_object('aujourdhui', v_auj, 'moi', public.atelier_int_moi(), 'metiers', public.atelier_int_liste_metiers(),
      'chantiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'numero', c.numero, 'nom', c.nom, 'le', coalesce(c.date_montage, c.clos), 'metiers', (SELECT jsonb_agg(jsonb_build_object('metier_id', d.metier_id, 'devis', trim_scale(round(d.heures, 1)), 'faites', (SELECT trim_scale(round(f.h, 1)) FROM f WHERE f.affaire_id = c.id AND f.metier_id = d.metier_id), 'avis', v.avis, 'note', v.note, 'par', public.heures_int_nom(v.par)) ORDER BY public.atelier_int_rang(d.metier_id, d.metier_id), d.metier_id)
            FROM public.atelier_int_heures_devis(c.id) d LEFT JOIN public.atelier_avis v ON v.affaire_id = c.id AND v.metier_id = d.metier_id WHERE d.metier_id IN (1,2,3,4,5,9))) ORDER BY coalesce(c.date_montage, c.clos) DESC, c.numero), '[]'::jsonb) FROM c),
      'reprises', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'numero', a.numero, 'chantier', a.nom, 'piece', p.nom, 'metier_id', r.metier_id, 'decision', r.decision, 'cause', r.cause, 'heures', r.heures, 'note', r.note, 'le', r.le) ORDER BY r.le DESC), '[]'::jsonb) FROM public.atelier_reprises r JOIN public.affaires a ON a.id = r.affaire_id LEFT JOIN public.fabrication_pieces p ON p.id = r.piece_id WHERE r.le > now() - interval '180 days')));
END $$;
CREATE FUNCTION public.atelier_reglages() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.atelier_int_garde(); RETURN jsonb_build_object('moi', public.atelier_int_moi(), 'metiers', public.atelier_int_liste_metiers(), 'options', (SELECT jsonb_object_agg(o.cle, o.valeur) FROM public.atelier_options o), 'machines', (SELECT coalesce(jsonb_agg(public.atelier_int_machine(m) ORDER BY m.ordre, m.nom), '[]'::jsonb) FROM public.atelier_machines m WHERE m.retire_le IS NULL)); END $$;
-- La pastille du menu : ce qui presse pour les métiers du compte (tous les métiers pour un administrateur).
CREATE FUNCTION public.atelier_compte() RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui(); m integer[] := public.atelier_int_mes_metiers();
BEGIN
  IF NOT public.atelier_int_acces() THEN RETURN 0; END IF; IF cardinality(m) = 0 THEN IF NOT public.is_admin() THEN RETURN 0; END IF; m := ARRAY[1,2,3,4,5,9]; END IF;
  RETURN (SELECT count(*) FROM public.atelier_matieres x WHERE x.statut IN ('demande','commande') AND x.bloque AND (x.metier_id IS NULL OR x.metier_id = ANY (m)))
    + (SELECT count(*) FROM public.atelier_machines x WHERE x.retire_le IS NULL AND x.etat = 'arret' AND (x.metier_id IS NULL OR x.metier_id = ANY (m)))
    + (SELECT count(DISTINCT s.id) FROM public.fabrication_signalements s JOIN public.fabrication_pieces p ON p.id = s.piece_id AND p.supprime_le IS NULL JOIN public.affaires a ON a.id = s.affaire_id AND a.archived_at IS NULL JOIN public.fabrication_piece_metiers q ON q.piece_id = p.id AND q.actif AND q.statut <> 'termine' AND q.metier_id = ANY (m) WHERE s.traite_le IS NULL)
    + (WITH c AS MATERIALIZED (SELECT * FROM public.atelier_int_chantiers(v_auj) z WHERE z.ouvres BETWEEN 0 AND 2 AND z.source = 'pieces') SELECT count(DISTINCT t.affaire_id) FROM public.atelier_int_travaux(ARRAY(SELECT c.affaire_id FROM c)) t WHERE t.finies < t.pieces AND t.metier_id = ANY (m));
END $$;
