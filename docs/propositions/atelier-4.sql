-- ATELIER, partie 4 : le connecteur Claude lit l'atelier et prépare des gestes. Ajouts seulement.
-- L'écriture par le connecteur reste fermée : elle n'est proposée que si la partie B, à approuver par Gabin, est appliquée.
CREATE FUNCTION public.mcp_atelier_lire(_vue text, _date date DEFAULT NULL, _affaire uuid DEFAULT NULL, _metier integer DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
BEGIN
  PERFORM public.atelier_int_garde();
  IF _vue = 'jour' THEN RETURN public.atelier_jour(_date);
  ELSIF _vue = 'pieces' THEN IF _affaire IS NULL THEN RAISE EXCEPTION 'affaire_id obligatoire pour la vue « pieces »'; END IF; RETURN public.atelier_pieces(_affaire);
  ELSIF _vue = 'matieres' THEN RETURN public.atelier_matieres_lire();
  ELSIF _vue = 'semaine' THEN RETURN public.atelier_semaine(_date);
  ELSIF _vue = 'libres' THEN RETURN jsonb_build_object('metier_id', _metier, 'du', coalesce(_date, public.heures_int_aujourdhui()), 'personnes', public.atelier_libres(_metier, coalesce(_date, public.heures_int_aujourdhui()), coalesce(_date, public.heures_int_aujourdhui()) + 4));
  ELSIF _vue = 'machines' THEN RETURN public.atelier_machines_lire();
  ELSIF _vue = 'bilan' THEN RETURN public.atelier_bilan_lire();
  ELSIF _vue = 'compte' THEN RETURN jsonb_build_object('a_regler', public.atelier_compte());
  END IF;
  RAISE EXCEPTION 'Vue inconnue';
END $$;
-- Ce que la personne a lu à l'aperçu : la confirmation rejoue tout à blanc et refuse si le résultat a changé.
CREATE FUNCTION public.atelier_empreinte(_actions jsonb) RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT md5(auth.uid()::text || (r->'phrases')::text || (r->'alertes')::text) FROM (SELECT public.atelier_enregistrer(_actions, true) AS r) x $$;
CREATE FUNCTION public.mcp_atelier_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r jsonb;
BEGIN
  PERFORM public.mcp_charge_affaires_garde('atelier_enregistrer', _p, ARRAY['mode','actions','empreinte']); IF _affaire_id IS NOT NULL THEN RAISE EXCEPTION 'Cible incohérente'; END IF;
  IF public.atelier_empreinte(_p->'actions') IS DISTINCT FROM _p->>'empreinte' THEN RAISE EXCEPTION 'Données changées : demander un nouvel aperçu'; END IF;
  r := public.atelier_enregistrer(_p->'actions', false); RETURN jsonb_build_object('enregistrees', jsonb_array_length(_p->'actions'), 'alertes', r->'alertes');
END $$;
-- Témoin lu à la connexion : l'outil d'écriture n'est proposé que si la partie B est en place.
CREATE FUNCTION public.mcp_atelier_pret() RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $$
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid = 'public.mcp_assert_write(text)'::regprocedure AND p.prosrc LIKE '%atelier_enregistrer%') $$;
REVOKE ALL ON FUNCTION public.mcp_atelier_lire(text, date, uuid, integer), public.atelier_empreinte(jsonb), public.mcp_atelier_confirme(uuid, jsonb), public.mcp_atelier_pret() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_atelier_lire(text, date, uuid, integer), public.atelier_empreinte(jsonb), public.mcp_atelier_pret() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mcp_atelier_confirme(uuid, jsonb) TO service_role;
