-- Lot 2.22 « Mise en service des heures » : AJOUTS SEULEMENT. Aucune fonction, table, règle ni donnée existante n'est modifiée.
-- 1. Qui aurait dû envoyer des heures et n'a rien envoyé. 2. Reconnaître un téléphone et le relier à sa fiche en un geste.
-- 3. Ranger les régimes en une fois. 4. Ce qui reste à faire avant de démarrer. Aucun taux ni montant, aucun motif d'absence.

-- Premier jour des heures dans Staffing (décision de Gabin, 30/12/2026).
CREATE FUNCTION public.heures_int_debut() RETURNS date LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$ SELECT DATE '2027-01-01' $$;

-- Un nom écrit de plusieurs façons : sans accent, sans tiret, dans n'importe quel ordre.
CREATE FUNCTION public.heures_int_mots(_nom text) RETURNS text[] LANGUAGE sql STABLE SET search_path TO 'public', 'extensions' AS $$
  SELECT coalesce(array_agg(DISTINCT m ORDER BY m), '{}') FROM regexp_split_to_table(regexp_replace(lower(extensions.unaccent(coalesce(_nom, ''))), '[^a-z]+', ' ', 'g'), ' ') m WHERE m <> '' AND m NOT IN ('mme', 'mr', 'm', 'mlle') $$;
CREATE FUNCTION public.heures_int_portable(_tel text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN t ~ '^0[67][0-9]{8}$' THEN t END FROM (SELECT regexp_replace(regexp_replace(coalesce(_tel, ''), '[^0-9+]', '', 'g'), '^(\+33|0033)', '0') AS t) x $$;

-- Jours où l'on attend des heures : ceux du planning pour tous ; du lundi au vendredi, hors jours fériés, pour les permanents.
CREATE FUNCTION public.heures_int_attendus(_du date, _au date, _employe uuid DEFAULT NULL) RETURNS TABLE(employe_id uuid, jour date, au_planning boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH p AS (SELECT q.employe_id, q.jour, q.code FROM public.heures_int_prevu(greatest(_du, public.heures_int_debut()), _au, _employe) q),
  t AS (SELECT DISTINCT p.employe_id, p.jour, true AS pl FROM p WHERE p.code IS NULL
    UNION ALL
    SELECT e.id, d::date, false FROM public.employes e, generate_series(greatest(_du, public.heures_int_debut(), coalesce(e.date_entree, _du))::timestamp, least(_au, coalesce(e.date_sortie, _au))::timestamp, interval '1 day') d
      WHERE e.actif AND e.fusionne_dans IS NULL AND NOT e.non_staffing AND (_employe IS NULL OR e.id = _employe)
        AND public.heures_int_regime(e.id) IN ('annualise', 'permanent', 'horaire') AND NOT (e.forfait AND NOT EXISTS (SELECT 1 FROM public.heures_regimes r WHERE r.employe_id = e.id)) AND extract(isodow FROM d) < 6 AND NOT public.rh_int_ferie(d::date))
  SELECT t.employe_id, t.jour, bool_or(t.pl) FROM t JOIN public.employes e ON e.id = t.employe_id AND e.actif AND e.fusionne_dans IS NULL
    WHERE NOT EXISTS (SELECT 1 FROM p WHERE p.employe_id = t.employe_id AND p.jour = t.jour AND p.code IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM public.heures_int_toutes h WHERE h.employe_id = t.employe_id AND h.jour = t.jour)
    GROUP BY 1, 2 $$;
-- Une journée ne manque qu'une fois finie : aujourd'hui compte à partir de 19 h.
CREATE FUNCTION public.heures_int_fini() RETURNS date LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT (now() AT TIME ZONE 'Europe/Paris')::date - CASE WHEN extract(hour FROM now() AT TIME ZONE 'Europe/Paris') >= 19 THEN 0 ELSE 1 END $$;

-- Ce que l'écran d'une personne a besoin de savoir sur elle : son lieu habituel et ses jours oubliés.
CREATE FUNCTION public.heures_int_contexte(_employe uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('lieu', public.heures_int_lieu(NULL, _employe), 'intermittent', public.heures_int_regime(_employe) = 'intermittent',
    'manques', (SELECT coalesce(jsonb_agg(a.jour ORDER BY a.jour), '[]'::jsonb) FROM public.heures_int_attendus(public.heures_int_aujourdhui() - 45, public.heures_int_fini(), _employe) a
      WHERE NOT EXISTS (SELECT 1 FROM public.heures_mois m WHERE m.mois = date_trunc('month', a.jour)::date AND m.arrete))) $$;
CREATE FUNCTION public.heures_public_contexte(_jeton text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', a.etat); END IF;
  RETURN jsonb_build_object('acces', 'ouvert') || public.heures_int_contexte(a.employe);
END $$;
CREATE FUNCTION public.heures_moi_contexte() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e uuid := public.heures_int_ma_fiche();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN CASE WHEN e IS NULL THEN jsonb_build_object('lieu', NULL, 'manques', '[]'::jsonb) ELSE public.heures_int_contexte(e) END;
END $$;

-- Qui n'a rien envoyé : la RH et les administrateurs voient tout le monde, un chef voit ceux dont il valide les heures.
CREATE FUNCTION public.heures_manquants(_du date, _au date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_total boolean := public.heures_int_total(); v_fin date := least(_au, public.heures_int_fini());
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF _du IS NULL OR _au IS NULL OR _au < _du OR _au - _du > 62 THEN RAISE EXCEPTION 'Période de 62 jours au plus'; END IF;
  RETURN (WITH a AS MATERIALIZED (SELECT x.*, v.chef, v.remplacant, v.nom AS chef_nom FROM public.heures_int_attendus(_du, v_fin) x
      LEFT JOIN LATERAL (SELECT p.affaire_id, p.lieu, p.etape FROM public.heures_int_prevu(x.jour, x.jour, x.employe_id) p WHERE x.au_planning AND p.code IS NULL LIMIT 1) p ON true
      LEFT JOIN LATERAL public.heures_int_valideur(x.employe_id, x.jour, p.affaire_id, p.lieu, p.etape) v ON true),
    q AS (SELECT a.employe_id, jsonb_agg(a.jour ORDER BY a.jour) AS jours, max(a.chef_nom) AS chef FROM a WHERE v_total OR auth.uid() IN (a.chef, a.remplacant) GROUP BY 1)
    SELECT jsonb_build_object('du', _du, 'au', _au, 'jusqu_au', v_fin, 'total', v_total, 'personnes', coalesce(jsonb_agg(public.heures_int_personne(e.id) || jsonb_build_object('jours', q.jours, 'chef', q.chef, 'matricule', CASE WHEN v_total THEN e.matricule_silae END,
        'compte', e.profile_id IS NOT NULL, 'telephone', coalesce(i.telephone, public.heures_int_portable(e.mobile), public.heures_int_portable(e.telephone)),
        'acces', CASE WHEN t.statut = 'confirme' THEN 'ouvert' WHEN t.statut = 'demande' THEN 'en_attente' WHEN e.profile_id IS NOT NULL THEN 'compte' ELSE 'jamais' END) ORDER BY e.prenom, e.nom), '[]'::jsonb))
    FROM q JOIN public.employes e ON e.id = q.employe_id
    LEFT JOIN LATERAL (SELECT d.* FROM public.dispos_intervenants d WHERE d.employe_id = e.id AND d.actif ORDER BY d.jeton_hash IS NOT NULL DESC, d.cree_le DESC LIMIT 1) i ON true
    LEFT JOIN public.heures_telephones t ON t.intervenant_id = i.id AND t.jeton_hash = i.jeton_hash
    WHERE e.profile_id IS DISTINCT FROM auth.uid());
END $$;

-- Téléphones pas encore reliés : la fiche la plus probable est proposée. « sur » : le portable est celui de la fiche ET le nom correspond. Un nom seul ne suffit jamais : quelqu'un vérifie le numéro.
CREATE FUNCTION public.heures_int_reconnaitre(_intervenant uuid) RETURNS TABLE(employe_id uuid, sur boolean, pourquoi text, deja boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH i AS (SELECT d.id, d.telephone, public.heures_int_mots(d.prenom || ' ' || d.nom) AS m FROM public.dispos_intervenants d WHERE d.id = _intervenant),
  c AS (SELECT e.id, public.heures_int_mots(e.prenom || ' ' || e.nom) AS m, coalesce(public.heures_int_portable(e.mobile), public.heures_int_portable(e.telephone)) AS tel,
      EXISTS (SELECT 1 FROM public.dispos_intervenants x WHERE x.employe_id = e.id AND x.id <> _intervenant AND x.actif) AS deja
    FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL),
  n AS (SELECT c.*, i.telephone AS t0, coalesce(c.tel = i.telephone, false) AS meme_tel, c.m = i.m OR array_to_string(c.m, '') = array_to_string(i.m, '') AS meme_nom,
      cardinality(ARRAY(SELECT unnest(c.m) INTERSECT SELECT unnest(i.m))) AS communs FROM c, i),
  k AS (SELECT n.*, count(*) FILTER (WHERE n.meme_nom) OVER () AS homonymes, count(*) FILTER (WHERE n.meme_tel AND n.communs >= 1) OVER () AS memes FROM n WHERE n.meme_nom OR n.communs >= 2 OR (n.meme_tel AND n.communs >= 1))
  SELECT k.id, NOT k.deja AND k.meme_tel AND (k.meme_nom OR (k.communs >= 1 AND k.memes = 1)),
    CASE WHEN k.meme_tel AND k.meme_nom THEN 'même nom et même portable' WHEN k.meme_tel THEN 'même portable, nom écrit autrement' WHEN k.meme_nom AND k.homonymes > 1 THEN 'plusieurs personnes portent ce nom'
      WHEN k.meme_nom AND k.tel IS NULL THEN 'même nom, aucun portable sur la fiche' WHEN k.meme_nom THEN 'même nom, autre portable sur la fiche' ELSE 'nom proche' END, k.deja
  FROM k ORDER BY k.meme_tel DESC, k.meme_nom DESC, k.communs DESC, k.id LIMIT 4 $$;
CREATE FUNCTION public.heures_telephones_reconnus() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
BEGIN
  PERFORM public.heures_reglages();
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('intervenant_id', d.id, 'personne', d.prenom || ' ' || d.nom, 'telephone', d.telephone, 'demande', t.statut IS NOT DISTINCT FROM 'demande', 'reliee', l.id IS NOT NULL,
      'propositions', (SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', e.id, 'fiche', e.prenom || ' ' || e.nom, 'metier', m.libelle, 'sur', r.sur, 'pourquoi', r.pourquoi, 'deja', r.deja)), '[]'::jsonb)
        FROM (SELECT x.* FROM public.heures_int_reconnaitre(d.id) x WHERE l.id IS NULL OR x.employe_id = l.id
          UNION ALL SELECT l.id, false, 'fiche déjà reliée, nom et portable différents', false WHERE l.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.heures_int_reconnaitre(d.id) x WHERE x.employe_id = l.id)) r
        JOIN public.employes e ON e.id = r.employe_id LEFT JOIN public.metiers m ON m.id = e.metier_principal_id)) ORDER BY t.statut IS NOT DISTINCT FROM 'demande' DESC, d.prenom, d.nom), '[]'::jsonb)
    FROM public.dispos_intervenants d LEFT JOIN public.heures_telephones t ON t.intervenant_id = d.id AND t.jeton_hash = d.jeton_hash LEFT JOIN public.employes l ON l.id = d.employe_id AND l.actif
    WHERE d.actif AND d.jeton_hash IS NOT NULL AND (t.statut IS NULL OR t.statut = 'demande' OR (t.statut = 'confirme' AND l.id IS NULL)));
END $$;
-- Relier et confirmer en un geste. Un chef ne peut accepter qu'une fiche proposée comme sûre ; la RH et les administrateurs choisissent.
CREATE FUNCTION public.heures_telephones_accepter(_liste jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE x jsonb; d public.dispos_intervenants; o public.dispos_intervenants; v_emp uuid; v_total boolean := public.heures_int_total(); v_nom text; v_libre text; n integer := 0;
BEGIN
  PERFORM public.heures_int_ecriture('heures_telephones_accepter', false); PERFORM public.heures_reglages();
  IF jsonb_typeof(_liste) IS DISTINCT FROM 'array' OR jsonb_array_length(_liste) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'De 1 à 200 téléphones'; END IF;
  FOR x IN SELECT q.value FROM jsonb_array_elements(_liste) q LOOP
    SELECT * INTO d FROM public.dispos_intervenants i WHERE i.id = (x->>'intervenant_id')::uuid AND i.actif AND i.jeton_hash IS NOT NULL FOR UPDATE;
    IF d.id IS NULL THEN RAISE EXCEPTION 'Téléphone introuvable : relire la page'; END IF;
    v_emp := (x->>'employe_id')::uuid;
    SELECT e.prenom || ' ' || e.nom INTO v_nom FROM public.employes e WHERE e.id = v_emp AND e.actif AND e.fusionne_dans IS NULL FOR UPDATE;
    IF v_nom IS NULL THEN RAISE EXCEPTION 'Fiche inconnue ou inactive'; END IF;
    IF d.employe_id IS NOT NULL AND d.employe_id <> v_emp AND EXISTS (SELECT 1 FROM public.employes e WHERE e.id = d.employe_id AND e.actif) THEN RAISE EXCEPTION 'Ce téléphone est déjà relié à une autre fiche'; END IF;
    IF NOT v_total AND d.employe_id IS DISTINCT FROM v_emp AND NOT EXISTS (SELECT 1 FROM public.heures_int_reconnaitre(d.id) r WHERE r.employe_id = v_emp AND r.sur) THEN RAISE EXCEPTION '% : à relier par la RH ou un administrateur', v_nom USING ERRCODE = '42501'; END IF;
    IF NOT v_total AND EXISTS (SELECT 1 FROM public.employes e WHERE e.id = v_emp AND e.profile_id = auth.uid()) THEN RAISE EXCEPTION 'Votre propre téléphone est à confirmer par un autre' USING ERRCODE = '42501'; END IF;
    SELECT * INTO o FROM public.dispos_intervenants i WHERE i.employe_id = v_emp AND i.id <> d.id AND i.actif ORDER BY i.jeton_hash IS NOT NULL DESC, i.cree_le DESC LIMIT 1 FOR UPDATE;
    IF o.id IS NOT NULL THEN
      -- La personne a changé de numéro : son ancienne fiche Dispos garde ses réponses et prend le nouveau numéro ; la nouvelle est mise de côté, rien n'est supprimé.
      v_libre := o.telephone;
      UPDATE public.dispos_intervenants SET jeton_hash = NULL, actif = false, telephone = (SELECT z.t FROM (SELECT '07' || lpad((99999999 - s)::text, 8, '0') AS t FROM generate_series(0, 999) s) z WHERE NOT EXISTS (SELECT 1 FROM public.dispos_intervenants y WHERE y.telephone = z.t) LIMIT 1) WHERE id = d.id;
      UPDATE public.dispos_intervenants SET telephone = d.telephone, jeton_hash = d.jeton_hash WHERE id = o.id;
      UPDATE public.dispos_intervenants SET telephone = v_libre WHERE id = d.id;
      INSERT INTO public.heures_telephones (intervenant_id, jeton_hash, statut, decide_par, decide_le) VALUES (o.id, d.jeton_hash, 'confirme', auth.uid(), now())
        ON CONFLICT (intervenant_id) DO UPDATE SET jeton_hash = EXCLUDED.jeton_hash, statut = 'confirme', decide_par = EXCLUDED.decide_par, decide_le = EXCLUDED.decide_le;
    ELSE
      UPDATE public.dispos_intervenants SET employe_id = v_emp, a_valider = false WHERE id = d.id;
      INSERT INTO public.heures_telephones (intervenant_id, jeton_hash, statut, decide_par, decide_le) VALUES (d.id, d.jeton_hash, 'confirme', auth.uid(), now())
        ON CONFLICT (intervenant_id) DO UPDATE SET jeton_hash = EXCLUDED.jeton_hash, statut = 'confirme', decide_par = EXCLUDED.decide_par, decide_le = EXCLUDED.decide_le;
    END IF;
    INSERT INTO public.heures_journal (par, action, employe_id, detail) VALUES (auth.uid(), 'telephone_relie', v_emp, jsonb_build_object('intervenant', d.id, 'numero_change', o.id IS NOT NULL)); n := n + 1;
  END LOOP;
  RETURN jsonb_build_object('acceptes', n);
END $$;

-- Les régimes, d'un coup d'œil et d'un geste. Une proposition reste une proposition : rien n'est rangé sans un clic.
CREATE FUNCTION public.heures_regimes_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(public.heures_int_personne(e.id) || jsonb_build_object('regime_connu', r.employe_id IS NOT NULL, 'apprenti', e.is_apprenti OR e.sous_type_contrat = 'CDD-APPR', 'contrat', e.type_contrat,
      'propose', CASE WHEN e.type_contrat::text = 'Interim' THEN 'intermittent' WHEN e.type_contrat::text = 'Independant' THEN 'independant' WHEN e.forfait THEN 'forfait' END) ORDER BY e.nom, e.prenom), '[]'::jsonb)
    FROM public.employes e LEFT JOIN public.heures_regimes r ON r.employe_id = e.id WHERE e.actif AND e.fusionne_dans IS NULL AND NOT e.non_staffing);
END $$;
CREATE FUNCTION public.heures_regimes_definir(_liste jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE x jsonb; n integer := 0;
BEGIN
  IF jsonb_typeof(_liste) IS DISTINCT FROM 'array' OR jsonb_array_length(_liste) NOT BETWEEN 1 AND 400 THEN RAISE EXCEPTION 'De 1 à 400 personnes'; END IF;
  FOR x IN SELECT q.value FROM jsonb_array_elements(_liste) q LOOP
    IF NOT EXISTS (SELECT 1 FROM public.employes e WHERE e.id = (x->>'employe_id')::uuid AND e.actif) THEN RAISE EXCEPTION 'Personne inconnue ou inactive'; END IF;
    PERFORM public.heures_regime_definir((x->>'employe_id')::uuid, x->>'regime'); n := n + 1; END LOOP;
  RETURN jsonb_build_object('ranges', n);
END $$;

-- Ce qui reste à faire pour que tout le monde puisse saisir et que quelqu'un valide.
CREATE FUNCTION public.heures_demarrage() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui();
BEGIN
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('debut', public.heures_int_debut(),
    'telephone', (SELECT o.valeur FROM public.heures_options o WHERE o.cle = 'telephone'),
    'chefs_a_connecter', (SELECT coalesce(jsonb_agg(DISTINCT e.prenom || ' ' || e.nom), '[]'::jsonb) FROM public.heures_chefs h JOIN public.employes e ON e.id = h.employe_id
      WHERE e.profile_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = e.profile_id AND r.status::text = 'actif')),
    'telephones_confirmes', (SELECT count(*) FROM public.heures_telephones t JOIN public.dispos_intervenants i ON i.id = t.intervenant_id AND i.jeton_hash = t.jeton_hash WHERE t.statut = 'confirme' AND i.actif),
    'telephones_en_attente', (SELECT count(*) FROM public.heures_telephones t JOIN public.dispos_intervenants i ON i.id = t.intervenant_id AND i.jeton_hash = t.jeton_hash WHERE t.statut = 'demande' AND i.actif),
    'regimes_intermittents', (SELECT count(*) FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND NOT e.non_staffing AND e.type_contrat::text = 'Interim' AND NOT EXISTS (SELECT 1 FROM public.heures_regimes r WHERE r.employe_id = e.id)),
    'regimes_autres', (SELECT count(*) FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND NOT e.non_staffing AND e.type_contrat::text <> 'Interim' AND NOT EXISTS (SELECT 1 FROM public.heures_regimes r WHERE r.employe_id = e.id)),
    -- Heures que personne d'autre que la RH ou un administrateur ne validera : ni chef, ni chef de projet, ou un compte jamais ouvert.
    'sans_chef', (SELECT count(*) FROM public.heures_int_toutes l LEFT JOIN LATERAL public.heures_int_valideur(l.employe_id, l.jour, l.affaire_id, l.lieu, l.etape) v ON true
      WHERE l.statut = 'soumis' AND l.jour BETWEEN v_auj - 45 AND v_auj AND (v.chef IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = v.chef AND r.status::text = 'actif'))));
END $$;

-- Droits : rien pour le public sauf la page d'un téléphone ; les fonctions internes ne s'appellent pas.
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['heures_int_debut()','heures_int_mots(text)','heures_int_portable(text)','heures_int_attendus(date,date,uuid)','heures_int_fini()','heures_int_contexte(uuid)','heures_int_reconnaitre(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f); END LOOP;
  FOREACH f IN ARRAY ARRAY['heures_moi_contexte()','heures_manquants(date,date)','heures_telephones_reconnus()','heures_telephones_accepter(jsonb)','heures_regimes_lire()','heures_regimes_definir(jsonb)','heures_demarrage()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f); EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f); END LOOP;
  REVOKE ALL ON FUNCTION public.heures_public_contexte(text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.heures_public_contexte(text) TO anon, authenticated;
END $$;

-- Le connecteur (Claude, Ville Set Up) lit les mêmes choses, sans numéro de téléphone ni matricule.
CREATE FUNCTION public.mcp_heures_suivi(_vue text, _date date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r jsonb; l date := date_trunc('week', coalesce(_date, public.heures_int_aujourdhui()))::date;
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF _vue = 'oublis' THEN r := public.heures_manquants(l, l + 6);
    RETURN r || jsonb_build_object('personnes', (SELECT coalesce(jsonb_agg(p.value - 'telephone' - 'matricule' ORDER BY p.ordinality), '[]'::jsonb) FROM jsonb_array_elements(r->'personnes') WITH ORDINALITY p));
  ELSIF _vue = 'mes_oublis' THEN RETURN public.heures_moi_contexte();
  ELSIF _vue = 'demarrage' THEN RETURN public.heures_demarrage(); END IF;
  RAISE EXCEPTION 'Vue inconnue';
END $$;
REVOKE ALL ON FUNCTION public.mcp_heures_suivi(text, date) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.mcp_heures_suivi(text, date) TO authenticated;
