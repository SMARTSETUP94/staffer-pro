-- RH, partie 3 : du planning au contrat, puis à la signature.
CREATE FUNCTION public.rh_int_contrat(_c public.rh_contrats) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('id', _c.id, 'numero', _c.numero, 'genre', _c.genre, 'statut', public.rh_int_statut(_c), 'personne', public.rh_int_personne(e), 'du', _c.date_debut, 'au', _c.date_fin, 'poste', _c.poste, 'cadre', _c.cadre, 'classification', _c.classification,
    'taux', trim_scale(_c.taux), 'forfait', _c.forfait, 'numero_objet', _c.numero_objet, 'lieu', _c.lieu, 'chantier_texte', _c.chantier_texte, 'source', _c.source, 'mode', _c.mode,
    'chantiers', public.rh_int_chantiers(ARRAY(SELECT k.affaire_id FROM public.rh_contrat_chantiers k WHERE k.contrat_id = _c.id)),
    'fige_le', _c.fige_le, 'emission', _c.date_emission, 'envoye_le', _c.envoye_le, 'ouvert_le', _c.ouvert_le, 'relances', _c.relances, 'relance_le', _c.relance_le, 'signe_salarie_le', _c.signe_salarie_le, 'signe_employeur_le', _c.signe_employeur_le,
    'refus_le', _c.refus_le, 'refus_mot', _c.refus_mot, 'fichier', _c.fichier_signe, 'dpae_le', _c.dpae_le, 'dpae_ref', _c.dpae_ref, 'annule_le', _c.annule_le, 'annule_motif', _c.annule_motif, 'note', _c.note, 'avenant_de', _c.avenant_de, 'cree_le', _c.cree_le)
  FROM public.employes e WHERE e.id = _c.employe_id $$;

-- Ce que le planning demande et qu'aucun contrat ne couvre. Calculé à chaque lecture : une personne posée au planning apparaît tout de suite, déjà remplie ; un planning qui bouge change la proposition.
CREATE FUNCTION public.rh_int_propositions(_du date, _au date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui(); v_coupe boolean := coalesce((public.rh_int_option('coupe_mois'))::text::boolean, true); r jsonb; v_limite date := public.rh_int_ouvres_apres(v_auj, 2);
BEGIN
  WITH j AS MATERIALIZED (SELECT x.employe_id, x.jour, array_agg(DISTINCT x.affaire_id) FILTER (WHERE x.affaire_id IS NOT NULL) AS aff FROM public.rh_int_journees(_du, _au) x JOIN public.employes e ON e.id = x.employe_id WHERE public.rh_int_statut_personne(e) = 'intermittent' GROUP BY 1, 2),
  c AS MATERIALIZED (SELECT c.*, public.rh_int_statut(c) AS st FROM public.rh_contrats c WHERE c.annule_le IS NULL AND c.remplace_par IS NULL AND c.refus_le IS NULL AND c.date_fin >= _du AND c.date_debut <= _au),
  k AS (SELECT j.*, (SELECT c.id FROM c WHERE c.employe_id = j.employe_id AND j.jour BETWEEN c.date_debut AND c.date_fin ORDER BY c.date_debut LIMIT 1) AS contrat FROM j
    WHERE NOT EXISTS (SELECT 1 FROM public.rh_ecartes z WHERE z.employe_id = j.employe_id AND z.retire_le IS NULL AND j.jour BETWEEN z.date_debut AND z.date_fin)),
  -- une coupure : plus de trois jours ouvrés, un changement de mois (réglable), ou une journée déjà sous contrat entre les deux
  o AS (SELECT k.*, lag(k.jour) OVER w AS avant, lag(k.contrat) OVER w AS contrat_avant FROM k WINDOW w AS (PARTITION BY k.employe_id ORDER BY k.jour)),
  g AS (SELECT o.*, sum(CASE WHEN o.avant IS NULL OR o.contrat IS DISTINCT FROM o.contrat_avant OR public.rh_int_ecart(o.avant, o.jour) > 3 OR (v_coupe AND date_trunc('month', o.avant) <> date_trunc('month', o.jour)) THEN 1 ELSE 0 END) OVER (PARTITION BY o.employe_id ORDER BY o.jour) AS n FROM o),
  t AS (SELECT g.employe_id, g.n, g.contrat, min(g.jour) AS du, max(g.jour) AS au, count(*)::int AS jours, (SELECT array_agg(DISTINCT u) FROM g g2, unnest(g2.aff) u WHERE g2.employe_id = g.employe_id AND g2.n = g.n) AS aff FROM g GROUP BY 1, 2, 3),
  -- journées sans contrat : un brouillon tout proche s'allonge, sinon un nouveau contrat
  sans AS (SELECT t.*, (SELECT c.id FROM c WHERE c.employe_id = t.employe_id AND c.st = 'brouillon' AND (NOT v_coupe OR date_trunc('month', c.date_debut) = date_trunc('month', t.du))
      AND (CASE WHEN c.date_fin < t.du THEN public.rh_int_ecart(c.date_fin, t.du) WHEN c.date_debut > t.au THEN public.rh_int_ecart(t.au, c.date_debut) ELSE 0 END) <= 3
      AND NOT EXISTS (SELECT 1 FROM c c2 WHERE c2.employe_id = t.employe_id AND c2.id <> c.id AND c2.date_debut <= greatest(c.date_fin, t.au) AND c2.date_fin >= least(c.date_debut, t.du)) ORDER BY c.date_debut LIMIT 1) AS proche FROM t WHERE t.contrat IS NULL),
  oublis AS (SELECT t.contrat, t.employe_id, min(t.du) AS du, max(t.au) AS au, sum(t.jours)::int AS jours, array_agg(DISTINCT u) AS aff FROM t, unnest(t.aff) u JOIN LATERAL (SELECT 1) q ON true
      WHERE t.contrat IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.rh_contrat_chantiers h WHERE h.contrat_id = t.contrat AND h.affaire_id = u) AND EXISTS (SELECT 1 FROM c WHERE c.id = t.contrat AND c.st <> 'reprise') GROUP BY 1, 2),
  s AS (
    SELECT 'creer' AS genre, s.employe_id, NULL::uuid AS contrat, s.du, s.au, s.jours, s.aff FROM sans s WHERE s.proche IS NULL
    UNION ALL SELECT 'allonger', s.employe_id, s.proche, least(min(s.du), c.date_debut), greatest(max(s.au), c.date_fin), sum(s.jours)::int, (SELECT array_agg(DISTINCT u) FROM sans s2, unnest(s2.aff) u WHERE s2.proche = s.proche) FROM sans s JOIN c ON c.id = s.proche GROUP BY s.employe_id, s.proche, c.date_debut, c.date_fin
    UNION ALL SELECT 'chantier', o.employe_id, o.contrat, o.du, o.au, o.jours, o.aff FROM oublis o WHERE NOT EXISTS (SELECT 1 FROM sans z WHERE z.proche = o.contrat)
    UNION ALL SELECT 'inutile', c.employe_id, c.id, c.date_debut, c.date_fin, 0, NULL FROM c WHERE c.source = 'planning' AND c.date_debut > v_auj AND c.date_debut >= _du AND c.date_fin <= _au AND NOT EXISTS (SELECT 1 FROM j WHERE j.employe_id = c.employe_id AND j.jour BETWEEN c.date_debut AND c.date_fin)
    UNION ALL SELECT 'raccourcir', c.employe_id, c.id, q.du, q.au, q.n, NULL FROM c, LATERAL (SELECT min(j.jour) AS du, max(j.jour) AS au, count(*)::int AS n FROM j WHERE j.employe_id = c.employe_id AND j.jour BETWEEN c.date_debut AND c.date_fin) q
      WHERE c.source = 'planning' AND c.st = 'brouillon' AND c.date_debut >= _du AND c.date_fin <= _au AND q.n > 0 AND (q.du > c.date_debut OR q.au < c.date_fin) AND NOT EXISTS (SELECT 1 FROM sans z WHERE z.proche = c.id))
  SELECT coalesce(jsonb_agg(jsonb_build_object('genre', s.genre, 'personne', public.rh_int_personne(e), 'contrat_id', s.contrat, 'contrat', c.numero, 'contrat_statut', c.st, 'contrat_du', c.date_debut, 'contrat_au', c.date_fin, 'du', s.du, 'au', s.au, 'jours', s.jours, 'chantiers', public.rh_int_chantiers(s.aff),
      'urgence', CASE WHEN s.genre IN ('inutile','raccourcir') THEN 'normal' WHEN s.du <= v_auj THEN 'retard' WHEN s.du <= v_limite THEN 'urgent' ELSE 'normal' END) ORDER BY s.du, e.nom, e.prenom), '[]'::jsonb) INTO r
  FROM s JOIN public.employes e ON e.id = s.employe_id LEFT JOIN c ON c.id = s.contrat;
  RETURN r;
END $$;

CREATE FUNCTION public.rh_contrats_lire(_du date, _au date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
BEGIN
  PERFORM public.rh_int_garde(); IF _du IS NULL OR _au IS NULL OR _au < _du OR _au - _du > 400 THEN RAISE EXCEPTION 'Période invalide'; END IF;
  RETURN jsonb_build_object('du', _du, 'au', _au, 'aujourdhui', public.heures_int_aujourdhui(), 'signataire', public.rh_int_signataire(), 'signature_lien', public.rh_int_option('signature_lien') #>> '{}', 'delai', (public.rh_int_option('delai_signature'))::text::int,
    'a_faire', public.rh_int_propositions(_du, _au),
    'contrats', (SELECT coalesce(jsonb_agg(public.rh_int_contrat(c) ORDER BY c.date_debut DESC, c.numero DESC), '[]'::jsonb) FROM public.rh_contrats c WHERE c.date_fin >= _du AND c.date_debut <= _au),
    'demandes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'personne', public.rh_int_personne(e), 'du', d.date_debut, 'au', d.date_fin, 'chantiers', public.rh_int_chantiers(d.chantiers), 'mot', d.mot, 'par', public.heures_int_nom(d.demande_par), 'le', d.demande_le) ORDER BY d.date_debut), '[]'::jsonb) FROM public.rh_demandes d JOIN public.employes e ON e.id = d.employe_id WHERE d.statut = 'a_traiter'));
END $$;
CREATE FUNCTION public.rh_contrat_lire(_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats; r record; x jsonb;
BEGIN
  PERFORM public.rh_int_garde(); SELECT * INTO c FROM public.rh_contrats WHERE id = _id; IF c.id IS NULL THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  x := public.rh_int_contrat(c);
  IF c.texte IS NULL AND c.source <> 'reprise' THEN SELECT * INTO r FROM public.rh_int_remplir(_id); x := x || jsonb_build_object('texte', r.texte, 'manques', r.manques); ELSE x := x || jsonb_build_object('texte', c.texte, 'manques', '[]'::jsonb); END IF;
  RETURN x || jsonb_build_object('empreinte', c.empreinte, 'signature_salarie', c.signature_salarie, 'signature_employeur', c.signature_employeur, 'signe_salarie_ip', c.signe_salarie_ip, 'signe_salarie_appareil', c.signe_salarie_appareil, 'signe_employeur_nom', public.heures_int_nom(c.signe_employeur_par), 'mention_employeur', CASE WHEN c.signe_employeur_le IS NULL THEN public.rh_int_option('mention_signataire') #>> '{}' ELSE c.mention_employeur END, 'naissance', (SELECT e.date_naissance FROM public.employes e WHERE e.id = c.employe_id),
    'journal', (SELECT coalesce(jsonb_agg(jsonb_build_object('le', j.le, 'par', public.heures_int_nom(j.par), 'action', j.action, 'detail', j.detail) ORDER BY j.id), '[]'::jsonb) FROM public.rh_journal j WHERE j.contrat_id = _id));
END $$;

CREATE FUNCTION public.rh_int_chevauche(_employe uuid, _du date, _au date, _sauf uuid[]) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n text; BEGIN
  SELECT c.numero || ' (' || public.rh_int_dates(c.date_debut) || ' au ' || public.rh_int_dates(c.date_fin) || ')' INTO n FROM public.rh_contrats c WHERE c.employe_id = _employe AND c.annule_le IS NULL AND c.remplace_par IS NULL AND c.refus_le IS NULL AND NOT (c.id = ANY (coalesce(_sauf, '{}'))) AND c.date_debut <= _au AND c.date_fin >= _du LIMIT 1;
  IF n IS NOT NULL THEN RAISE EXCEPTION '% : ces dates chevauchent le contrat %', (SELECT e.prenom || ' ' || e.nom FROM public.employes e WHERE e.id = _employe), n; END IF; END $$;
-- Prépare un ou plusieurs contrats, en brouillon, à partir de la fiche. [{employe_id, du, au, chantiers:[uuid], source?, demande_id?}] : tout ou rien.
CREATE FUNCTION public.rh_contrats_preparer(_lignes jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE x jsonb; e public.employes; v_id uuid; v_ids uuid[] := '{}'; du date; au date; ch uuid[]; v_lieu text;
BEGIN
  PERFORM public.rh_int_garde(); IF jsonb_typeof(_lignes) IS DISTINCT FROM 'array' OR jsonb_array_length(_lignes) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Entre 1 et 100 contrats à la fois'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(_lignes) LOOP
    SELECT * INTO e FROM public.employes WHERE id = (x->>'employe_id')::uuid AND fusionne_dans IS NULL FOR UPDATE; IF e.id IS NULL THEN RAISE EXCEPTION 'Personne introuvable'; END IF;
    du := (x->>'du')::date; au := (x->>'au')::date; IF du IS NULL OR au IS NULL OR au < du THEN RAISE EXCEPTION '% % : dates invalides', e.prenom, e.nom; END IF;
    PERFORM public.rh_int_chevauche(e.id, du, au, NULL);
    SELECT coalesce(array_agg(DISTINCT a.id), '{}') INTO ch FROM jsonb_array_elements_text(coalesce(x->'chantiers', '[]')) t JOIN public.affaires a ON a.id = t::uuid;
    SELECT CASE WHEN count(*) FILTER (WHERE q.lieu = 'terrain') > 0 THEN (SELECT string_agg(DISTINCT nullif(btrim(a.lieu), ''), ', ') FROM public.affaires a WHERE a.id = ANY (ch)) END INTO v_lieu FROM public.heures_int_prevu(du, au, e.id) q WHERE q.code IS NULL;
    INSERT INTO public.rh_contrats (numero, employe_id, date_debut, date_fin, poste, cadre, taux, forfait, lieu, source, modele_id, cree_par)
      VALUES (public.rh_int_numero(du), e.id, du, au, nullif(btrim(e.poste_principal), ''), e.est_cadre, nullif(e.taux_horaire_brut, 0), e.forfait, coalesce('Atelier de Vitry sur Seine et ' || v_lieu, 'Atelier de Vitry sur Seine et lieux de montage des chantiers cités'), coalesce(nullif(x->>'source', ''), 'main'), NULL, auth.uid()) RETURNING id INTO v_id;
    INSERT INTO public.rh_contrat_chantiers SELECT v_id, u FROM unnest(ch) u;
    IF x->>'demande_id' IS NOT NULL THEN UPDATE public.rh_demandes SET statut = 'faite', contrat_id = v_id, traite_le = now(), traite_par = auth.uid() WHERE id = (x->>'demande_id')::uuid AND statut = 'a_traiter'; END IF;
    PERFORM public.rh_int_noter('prepare', v_id, e.id, jsonb_build_object('source', coalesce(x->>'source', 'main'))); v_ids := v_ids || v_id;
  END LOOP;
  RETURN jsonb_build_object('ids', to_jsonb(v_ids), 'nombre', cardinality(v_ids));
END $$;
-- Corrige un brouillon. Un contrat figé, envoyé ou signé ne se corrige pas : on le rouvre (non signé) ou on fait un avenant (signé).
CREATE FUNCTION public.rh_contrat_modifier(_id uuid, _champs jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats; du date; au date; k text;
BEGIN
  PERFORM public.rh_int_garde(); SELECT * INTO c FROM public.rh_contrats WHERE id = _id FOR UPDATE; IF c.id IS NULL THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  FOR k IN SELECT jsonb_object_keys(_champs) LOOP IF k NOT IN ('du','au','poste','cadre','classification','taux','forfait','numero_objet','lieu','chantier_texte','chantiers','note') THEN RAISE EXCEPTION 'Champ inconnu : %', k; END IF; END LOOP;
  IF public.rh_int_statut(c) <> 'brouillon' AND EXISTS (SELECT 1 FROM jsonb_object_keys(_champs) q WHERE q <> 'note') THEN RAISE EXCEPTION 'Ce contrat est figé : rouvrez-le, ou faites un avenant s''il est signé'; END IF;
  du := coalesce((_champs->>'du')::date, c.date_debut); au := coalesce((_champs->>'au')::date, c.date_fin); IF au < du THEN RAISE EXCEPTION 'La fin est avant le début'; END IF;
  IF (du, au) IS DISTINCT FROM (c.date_debut, c.date_fin) THEN PERFORM public.rh_int_chevauche(c.employe_id, du, au, ARRAY[_id, c.avenant_de]); END IF;
  UPDATE public.rh_contrats SET date_debut = du, date_fin = au, poste = CASE WHEN _champs ? 'poste' THEN nullif(btrim(_champs->>'poste'), '') ELSE poste END, cadre = coalesce((_champs->>'cadre')::boolean, cadre), classification = CASE WHEN _champs ? 'classification' THEN nullif(btrim(_champs->>'classification'), '') ELSE classification END,
    taux = CASE WHEN _champs ? 'taux' THEN (_champs->>'taux')::numeric ELSE taux END, forfait = coalesce((_champs->>'forfait')::boolean, forfait), numero_objet = CASE WHEN _champs ? 'numero_objet' THEN nullif(btrim(_champs->>'numero_objet'), '') ELSE numero_objet END,
    lieu = CASE WHEN _champs ? 'lieu' THEN nullif(btrim(_champs->>'lieu'), '') ELSE lieu END, chantier_texte = CASE WHEN _champs ? 'chantier_texte' THEN nullif(btrim(_champs->>'chantier_texte'), '') ELSE chantier_texte END, note = CASE WHEN _champs ? 'note' THEN nullif(btrim(_champs->>'note'), '') ELSE note END, maj_le = now() WHERE id = _id;
  IF _champs ? 'chantiers' THEN DELETE FROM public.rh_contrat_chantiers WHERE contrat_id = _id; INSERT INTO public.rh_contrat_chantiers SELECT DISTINCT _id, a.id FROM jsonb_array_elements_text(_champs->'chantiers') t JOIN public.affaires a ON a.id = t::uuid; END IF;
  -- Le journal dit quels champs ont changé, jamais les valeurs.
  PERFORM public.rh_int_noter('modifie', _id, c.employe_id, jsonb_build_object('champs', (SELECT jsonb_agg(q) FROM jsonb_object_keys(_champs) q)));
  RETURN public.rh_contrat_lire(_id);
END $$;
-- Applique une proposition à un contrat existant : ajuster un brouillon, ou annuler un contrat sans jour prévu.
CREATE FUNCTION public.rh_contrat_ajuster(_id uuid, _du date, _au date, _ajouter uuid[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN RETURN public.rh_contrat_modifier(_id, jsonb_build_object('du', _du, 'au', _au, 'chantiers', (SELECT coalesce(jsonb_agg(DISTINCT z.u), '[]') FROM (SELECT affaire_id AS u FROM public.rh_contrat_chantiers WHERE contrat_id = _id UNION SELECT unnest(coalesce(_ajouter, '{}'))) z))); END $$;

-- Figer : le texte est rempli, daté, et son empreinte gardée. C'est ce texte, et lui seul, qui sera signé.
CREATE FUNCTION public.rh_contrats_figer(_ids uuid[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats; r record; n integer := 0; x jsonb := '[]'; v_manques jsonb;
BEGIN
  PERFORM public.rh_int_garde();
  FOR c IN SELECT * FROM public.rh_contrats WHERE id = ANY (_ids) ORDER BY date_debut, id FOR UPDATE LOOP
    CONTINUE WHEN public.rh_int_statut(c) <> 'brouillon';
    UPDATE public.rh_contrats SET date_emission = public.heures_int_aujourdhui() WHERE id = c.id;
    SELECT * INTO r FROM public.rh_int_remplir(c.id); v_manques := r.manques;
    IF jsonb_array_length(v_manques) > 0 THEN x := x || jsonb_build_object('id', c.id, 'numero', c.numero, 'personne', public.heures_int_personne(c.employe_id)->>'personne', 'manques', v_manques); UPDATE public.rh_contrats SET date_emission = NULL WHERE id = c.id; CONTINUE; END IF;
    UPDATE public.rh_contrats SET texte = r.texte, modele_id = r.modele, empreinte = encode(extensions.digest(convert_to(r.texte, 'UTF8'), 'sha256'), 'hex'), fige_le = now(), maj_le = now() WHERE id = c.id;
    PERFORM public.rh_int_noter('fige', c.id, c.employe_id); n := n + 1;
  END LOOP;
  RETURN jsonb_build_object('figes', n, 'bloques', x);
END $$;
CREATE FUNCTION public.rh_contrat_rouvrir(_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats;
BEGIN
  PERFORM public.rh_int_garde(); SELECT * INTO c FROM public.rh_contrats WHERE id = _id FOR UPDATE;
  IF c.id IS NULL OR public.rh_int_statut(c) NOT IN ('pret','envoye','refuse') THEN RAISE EXCEPTION 'Ce contrat ne peut pas être rouvert'; END IF;
  IF c.refus_le IS NOT NULL THEN PERFORM public.rh_int_chevauche(c.employe_id, c.date_debut, c.date_fin, ARRAY[_id, c.avenant_de]); END IF;
  UPDATE public.rh_contrats SET texte = NULL, empreinte = NULL, fige_le = NULL, date_emission = NULL, envoye_le = NULL, mode = NULL, jeton_hash = NULL, jeton_expire = NULL, essais = 0, ouvert_le = NULL, refus_le = NULL, refus_mot = NULL, signature_employeur = NULL, signe_employeur_le = NULL, signe_employeur_par = NULL, maj_le = now() WHERE id = _id;
  PERFORM public.rh_int_noter('rouvert', _id, c.employe_id); RETURN public.rh_contrat_lire(_id);
END $$;
-- Signature de l'employeur : seulement la personne désignée dans les réglages, sur des contrats figés.
CREATE FUNCTION public.rh_contrats_signer_employeur(_ids uuid[], _signature text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats; n integer := 0;
BEGIN
  PERFORM public.rh_int_garde(); IF NOT public.rh_int_signataire() THEN RAISE EXCEPTION 'Seule la personne désignée pour signer au nom de Set Up peut le faire' USING ERRCODE = '42501'; END IF;
  IF _signature IS NULL OR _signature !~ '^data:image/png;base64,[A-Za-z0-9+/=]{200,}$' OR char_length(_signature) > 200000 THEN RAISE EXCEPTION 'Signature illisible, recommencez'; END IF;
  FOR c IN SELECT * FROM public.rh_contrats WHERE id = ANY (_ids) FOR UPDATE LOOP
    CONTINUE WHEN public.rh_int_statut(c) NOT IN ('pret','envoye','a_contresigner') OR c.signe_employeur_le IS NOT NULL;
    UPDATE public.rh_contrats SET signature_employeur = _signature, signe_employeur_le = now(), signe_employeur_par = auth.uid(), mention_employeur = public.rh_int_option('mention_signataire') #>> '{}', maj_le = now() WHERE id = c.id; PERFORM public.rh_int_noter('signe_employeur', c.id, c.employe_id); PERFORM public.rh_int_apres_signature(c.id); n := n + 1;
  END LOOP; RETURN jsonb_build_object('signes', n);
END $$;
CREATE FUNCTION public.rh_int_apres_signature(_id uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  UPDATE public.rh_contrats p SET remplace_par = c.id, maj_le = now() FROM public.rh_contrats c WHERE c.id = _id AND c.avenant_de = p.id AND c.signe_salarie_le IS NOT NULL AND c.signe_employeur_le IS NOT NULL AND p.remplace_par IS NULL $$;
-- Envoi : rien ne part tout seul. « lien » rend un lien personnel par contrat, à copier dans un SMS ou un mail ; « adobe » et « papier » notent l'envoi fait ailleurs.
CREATE FUNCTION public.rh_contrats_envoyer(_ids uuid[], _mode text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats; e public.employes; j text; x jsonb := '[]';
BEGIN
  PERFORM public.rh_int_garde(); IF _mode NOT IN ('lien','adobe','papier') THEN RAISE EXCEPTION 'Mode inconnu'; END IF;
  IF _mode = 'lien' AND public.rh_int_option('signature_lien') #>> '{}' <> 'ouvert' THEN RAISE EXCEPTION 'La signature par lien est fermée dans les réglages'; END IF;
  FOR c IN SELECT * FROM public.rh_contrats WHERE id = ANY (_ids) ORDER BY date_debut FOR UPDATE LOOP
    CONTINUE WHEN public.rh_int_statut(c) NOT IN ('pret','envoye'); SELECT * INTO e FROM public.employes WHERE id = c.employe_id; j := NULL;
    IF _mode = 'lien' THEN IF e.date_naissance IS NULL THEN RAISE EXCEPTION '% % : la date de naissance manque, elle ouvre le lien', e.prenom, e.nom; END IF; j := encode(extensions.gen_random_bytes(24), 'hex'); END IF;
    UPDATE public.rh_contrats SET mode = _mode, relances = CASE WHEN envoye_le IS NULL THEN 0 ELSE relances + 1 END, relance_le = CASE WHEN envoye_le IS NULL THEN NULL ELSE now() END, envoye_le = coalesce(envoye_le, now()), jeton_hash = CASE WHEN j IS NULL THEN NULL ELSE encode(extensions.digest(j, 'sha256'), 'hex') END, jeton_expire = CASE WHEN j IS NULL THEN NULL ELSE now() + interval '45 days' END, essais = 0, maj_le = now() WHERE id = c.id;
    PERFORM public.rh_int_noter(CASE WHEN c.envoye_le IS NULL THEN 'envoye' ELSE 'relance' END, c.id, c.employe_id, jsonb_build_object('mode', _mode));
    x := x || jsonb_build_object('id', c.id, 'numero', c.numero, 'prenom', e.prenom, 'nom', upper(e.nom), 'du', c.date_debut, 'au', c.date_fin, 'jeton', j, 'telephone', coalesce(nullif(btrim(e.telephone), ''), nullif(btrim(e.mobile), '')), 'email', nullif(btrim(e.email), ''));
  END LOOP; RETURN jsonb_build_object('envois', x);
END $$;
-- Signé ailleurs (Adobe Sign, papier) : la RH note la date et range le fichier signé.
CREATE FUNCTION public.rh_contrat_note_signe(_id uuid, _le date, _fichier text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats;
BEGIN
  PERFORM public.rh_int_garde(); SELECT * INTO c FROM public.rh_contrats WHERE id = _id FOR UPDATE;
  IF c.id IS NULL OR public.rh_int_statut(c) NOT IN ('pret','envoye','reprise','signe') OR c.signature_salarie IS NOT NULL THEN RAISE EXCEPTION 'Ce contrat ne peut pas être noté signé'; END IF;
  IF _le IS NULL OR _le > public.heures_int_aujourdhui() THEN RAISE EXCEPTION 'Date de signature invalide'; END IF;
  IF _fichier IS NOT NULL AND _fichier !~ ('^rh/' || _id::text || '/[A-Za-z0-9._-]{1,120}$') THEN RAISE EXCEPTION 'Fichier invalide'; END IF;
  UPDATE public.rh_contrats SET mode = coalesce(CASE WHEN mode = 'lien' THEN 'papier' ELSE mode END, 'adobe'), envoye_le = coalesce(envoye_le, _le::timestamptz), signe_salarie_le = (_le + time '12:00') AT TIME ZONE 'Europe/Paris', signe_employeur_le = coalesce(signe_employeur_le, (_le + time '12:00') AT TIME ZONE 'Europe/Paris'), fichier_signe = coalesce(_fichier, fichier_signe), jeton_hash = NULL, maj_le = now() WHERE id = _id;
  PERFORM public.rh_int_apres_signature(_id); PERFORM public.rh_int_noter('note_signe', _id, c.employe_id, jsonb_build_object('fichier', _fichier IS NOT NULL)); RETURN public.rh_contrat_lire(_id);
END $$;
CREATE FUNCTION public.rh_contrat_annuler(_id uuid, _motif text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats;
BEGIN
  PERFORM public.rh_int_garde(); IF char_length(btrim(coalesce(_motif, ''))) < 3 THEN RAISE EXCEPTION 'Dites pourquoi en quelques mots'; END IF; SELECT * INTO c FROM public.rh_contrats WHERE id = _id FOR UPDATE;
  IF c.id IS NULL OR c.annule_le IS NOT NULL OR c.remplace_par IS NOT NULL THEN RAISE EXCEPTION 'Ce contrat ne peut pas être annulé'; END IF;
  UPDATE public.rh_contrats SET annule_le = now(), annule_par = auth.uid(), annule_motif = btrim(_motif), jeton_hash = NULL, maj_le = now() WHERE id = _id; UPDATE public.rh_contrats SET remplace_par = NULL WHERE remplace_par = _id;
  PERFORM public.rh_int_noter('annule', _id, c.employe_id); RETURN public.rh_contrat_lire(_id);
END $$;
CREATE FUNCTION public.rh_contrat_avenant(_id uuid, _du date, _au date, _ajouter uuid[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats; v_id uuid; v_du date; v_au date;
BEGIN
  PERFORM public.rh_int_garde(); SELECT * INTO c FROM public.rh_contrats WHERE id = _id; IF c.id IS NULL OR public.rh_int_statut(c) <> 'signe' THEN RAISE EXCEPTION 'Un avenant se fait sur un contrat signé'; END IF;
  IF EXISTS (SELECT 1 FROM public.rh_contrats a WHERE a.avenant_de = _id AND a.annule_le IS NULL AND a.refus_le IS NULL) THEN RAISE EXCEPTION 'Un avenant est déjà en cours pour ce contrat'; END IF;
  v_du := coalesce(_du, c.date_debut); v_au := coalesce(_au, c.date_fin); PERFORM public.rh_int_chevauche(c.employe_id, v_du, v_au, ARRAY[_id]);
  INSERT INTO public.rh_contrats (numero, genre, employe_id, date_debut, date_fin, poste, cadre, classification, taux, forfait, numero_objet, lieu, source, avenant_de, dpae_le, dpae_ref, dpae_par, cree_par)
    VALUES (public.rh_int_numero(v_du), 'avenant', c.employe_id, v_du, v_au, c.poste, c.cadre, c.classification, c.taux, c.forfait, c.numero_objet, c.lieu, 'main', _id, c.dpae_le, c.dpae_ref, c.dpae_par, auth.uid()) RETURNING id INTO v_id;
  INSERT INTO public.rh_contrat_chantiers SELECT v_id, z.u FROM (SELECT affaire_id AS u FROM public.rh_contrat_chantiers WHERE contrat_id = _id UNION SELECT unnest(coalesce(_ajouter, '{}'))) z;
  PERFORM public.rh_int_noter('avenant', v_id, c.employe_id, jsonb_build_object('de', c.numero)); RETURN public.rh_contrat_lire(v_id);
END $$;
CREATE FUNCTION public.rh_dpae_noter(_ids uuid[], _le date, _ref text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer; BEGIN PERFORM public.rh_int_garde(); IF _le > public.heures_int_aujourdhui() THEN RAISE EXCEPTION 'Date à venir'; END IF;
  WITH u AS (UPDATE public.rh_contrats SET dpae_le = _le, dpae_ref = CASE WHEN _le IS NULL THEN NULL ELSE coalesce(nullif(btrim(_ref), ''), dpae_ref) END, dpae_par = auth.uid(), maj_le = now() WHERE id = ANY (_ids) AND annule_le IS NULL RETURNING id, employe_id), z AS (INSERT INTO public.rh_journal (par, action, contrat_id, employe_id) SELECT auth.uid(), CASE WHEN _le IS NULL THEN 'dpae_retiree' ELSE 'dpae' END, u.id, u.employe_id FROM u RETURNING 1) SELECT count(*) INTO n FROM z;
  RETURN jsonb_build_object('notes', n); END $$;
CREATE FUNCTION public.rh_ecarter(_employe uuid, _du date, _au date, _motif text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.rh_int_garde(); IF _du IS NULL OR _au < _du THEN RAISE EXCEPTION 'Dates invalides'; END IF; INSERT INTO public.rh_ecartes (employe_id, date_debut, date_fin, motif, par) VALUES (_employe, _du, _au, btrim(_motif), auth.uid()); PERFORM public.rh_int_noter('ecarte', NULL, _employe, jsonb_build_object('du', _du, 'au', _au)); END $$;

-- ===== La personne, avec son lien : sans compte. Le lien seul ne montre rien, il faut la date de naissance ; cinq erreurs le ferment. =====
CREATE FUNCTION public.rh_int_lien(_jeton text, _naissance date, OUT c public.rh_contrats, OUT etat text, OUT prenom text) LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e public.employes;
BEGIN
  PERFORM public.dispos_debit('contrat-ip:' || public.dispos_ip(), 120);
  IF _jeton IS NULL OR _jeton !~ '^[0-9a-f]{48}$' THEN etat := 'inconnu'; RETURN; END IF;
  SELECT * INTO c FROM public.rh_contrats x WHERE x.jeton_hash = encode(extensions.digest(_jeton, 'sha256'), 'hex') FOR UPDATE;
  IF c.id IS NULL OR c.annule_le IS NOT NULL THEN etat := 'inconnu'; c := NULL; RETURN; END IF;
  IF c.jeton_expire < now() THEN etat := 'expire'; c := NULL; RETURN; END IF; IF c.essais >= 5 THEN etat := 'bloque'; c := NULL; RETURN; END IF;
  SELECT * INTO e FROM public.employes WHERE id = c.employe_id; prenom := e.prenom;
  IF _naissance IS NULL THEN etat := 'naissance'; c := NULL; RETURN; END IF;
  IF e.date_naissance IS DISTINCT FROM _naissance THEN UPDATE public.rh_contrats SET essais = essais + 1 WHERE id = c.id; etat := CASE WHEN c.essais >= 4 THEN 'bloque' ELSE 'erreur' END; c := NULL; RETURN; END IF;
  UPDATE public.rh_contrats SET essais = 0, ouvert_le = coalesce(ouvert_le, now()) WHERE id = c.id; etat := 'ouvert';
END $$;
CREATE FUNCTION public.contrat_public_lire(_jeton text, _naissance date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; c public.rh_contrats;
BEGIN
  SELECT * INTO r FROM public.rh_int_lien(_jeton, _naissance); c := r.c; IF r.etat <> 'ouvert' THEN RETURN jsonb_build_object('etat', r.etat, 'prenom', CASE WHEN r.etat IN ('naissance','erreur') THEN r.prenom END); END IF;
  SELECT * INTO c FROM public.rh_contrats WHERE id = c.id;
  RETURN jsonb_build_object('etat', CASE WHEN c.refus_le IS NOT NULL THEN 'refuse' WHEN c.signe_salarie_le IS NOT NULL THEN 'signe' ELSE 'a_signer' END, 'prenom', r.prenom, 'nom', (SELECT upper(e.nom) || ' ' || e.prenom FROM public.employes e WHERE e.id = c.employe_id), 'numero', c.numero, 'du', c.date_debut, 'au', c.date_fin, 'texte', c.texte, 'empreinte', c.empreinte,
    'signature_salarie', c.signature_salarie, 'signe_salarie_le', c.signe_salarie_le, 'signature_employeur', c.signature_employeur, 'signe_employeur_le', c.signe_employeur_le, 'mention_employeur', CASE WHEN c.signe_employeur_le IS NULL THEN public.rh_int_option('mention_signataire') #>> '{}' ELSE c.mention_employeur END);
END $$;
CREATE FUNCTION public.contrat_public_signer(_jeton text, _naissance date, _signature text, _empreinte text, _lu boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; c public.rh_contrats; v_ap text;
BEGIN
  SELECT * INTO r FROM public.rh_int_lien(_jeton, _naissance); IF r.etat <> 'ouvert' THEN RETURN jsonb_build_object('etat', r.etat); END IF; c := r.c;
  IF public.rh_int_statut(c) <> 'envoye' THEN RETURN public.contrat_public_lire(_jeton, _naissance); END IF;
  IF _lu IS NOT TRUE THEN RETURN jsonb_build_object('etat', 'a_signer', 'erreur', 'Cochez « Lu et approuvé » avant de signer.'); END IF;
  IF _empreinte IS DISTINCT FROM c.empreinte THEN RETURN jsonb_build_object('etat', 'a_signer', 'erreur', 'Le contrat a changé : rechargez la page.'); END IF;
  IF _signature IS NULL OR _signature !~ '^data:image/png;base64,[A-Za-z0-9+/=]{200,}$' OR char_length(_signature) > 200000 THEN RETURN jsonb_build_object('etat', 'a_signer', 'erreur', 'Signature illisible, recommencez.'); END IF;
  BEGIN v_ap := left((current_setting('request.headers', true))::json->>'user-agent', 300); EXCEPTION WHEN others THEN v_ap := NULL; END;
  UPDATE public.rh_contrats SET signature_salarie = _signature, signe_salarie_le = now(), signe_salarie_ip = public.dispos_ip(), signe_salarie_appareil = v_ap, maj_le = now() WHERE id = c.id;
  INSERT INTO public.rh_journal (action, contrat_id, employe_id) VALUES ('signe_salarie', c.id, c.employe_id); PERFORM public.rh_int_apres_signature(c.id);
  INSERT INTO public.notifications (user_id, type, titre, message, lien) SELECT DISTINCT u.user_id, 'system'::public.notification_type, CASE WHEN c.signe_employeur_le IS NULL THEN 'Contrat à contresigner' ELSE 'Contrat signé' END, r.prenom || ' a signé le contrat ' || c.numero || '.', '/rh/contrats'
    FROM public.user_roles u WHERE u.status::text = 'actif' AND (u.role::text = 'rh' OR c.signe_employeur_le IS NULL AND public.rh_int_option('signataires') @> to_jsonb(u.user_id));
  RETURN public.contrat_public_lire(_jeton, _naissance);
END $$;
CREATE FUNCTION public.contrat_public_refuser(_jeton text, _naissance date, _mot text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; c public.rh_contrats;
BEGIN
  SELECT * INTO r FROM public.rh_int_lien(_jeton, _naissance); IF r.etat <> 'ouvert' THEN RETURN jsonb_build_object('etat', r.etat); END IF; c := r.c; IF public.rh_int_statut(c) <> 'envoye' THEN RETURN public.contrat_public_lire(_jeton, _naissance); END IF;
  UPDATE public.rh_contrats SET refus_le = now(), refus_mot = left(btrim(_mot), 500), maj_le = now() WHERE id = c.id; INSERT INTO public.rh_journal (action, contrat_id, employe_id) VALUES ('refuse', c.id, c.employe_id);
  INSERT INTO public.notifications (user_id, type, titre, message, lien) SELECT DISTINCT u.user_id, 'system'::public.notification_type, 'Contrat à revoir', r.prenom || ' demande une correction sur le contrat ' || c.numero || '.', '/rh/contrats' FROM public.user_roles u WHERE u.status::text = 'actif' AND u.role::text = 'rh';
  RETURN public.contrat_public_lire(_jeton, _naissance);
END $$;
