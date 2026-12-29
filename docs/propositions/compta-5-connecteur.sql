-- COMPTABILITÉ, partie 5 : le connecteur Claude lit la comptabilité et prépare des gestes. Ajouts seulement.
-- L'écriture par le connecteur reste fermée : elle n'est proposée que si la partie B, à approuver par Gabin, est appliquée.
CREATE FUNCTION public.mcp_compta_lire(_vue text, _sous text DEFAULT NULL, _recherche text DEFAULT NULL, _id uuid DEFAULT NULL, _limit integer DEFAULT 40, _offset integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
BEGIN
  PERFORM public.compta_int_garde(); IF _vue IN ('facture','piece','chantier','devis_detail') AND _id IS NULL THEN RAISE EXCEPTION 'id obligatoire pour la vue « % »', _vue; END IF;
  RETURN CASE _vue WHEN 'accueil' THEN public.compta_accueil() WHEN 'a_facturer' THEN public.compta_facturer_lire(_sous = 'anciens') WHEN 'factures' THEN public.compta_factures_lire(coalesce(_sous, 'suivre'), _recherche, _limit, _offset) WHEN 'facture' THEN public.compta_facture_lire(_id) WHEN 'achats' THEN public.compta_achats_lire(coalesce(_sous, 'controler'), _recherche, NULL, NULL, _limit, _offset) WHEN 'piece' THEN public.compta_piece_lire(_id)
    WHEN 'frais' THEN public.compta_frais_lire(coalesce(_sous, 'controler')) WHEN 'chantiers' THEN public.compta_chantiers_lire(_recherche, _sous = 'tous') WHEN 'chantier' THEN public.compta_chantier_lire(_id) WHEN 'devis' THEN public.compta_devis_lire(coalesce(_sous, 'signes'), _recherche, _limit, _offset) WHEN 'devis_detail' THEN public.compta_devis_detail(_id) WHEN 'fournisseurs' THEN public.compta_fournisseurs_lire(_recherche) WHEN 'papiers' THEN public.compta_papiers_lire() WHEN 'listes' THEN public.compta_listes() WHEN 'compte' THEN jsonb_build_object('a_regler', public.compta_compte()) END;
END $$;
-- Ce que la personne a lu à l'aperçu : la confirmation rejoue tout à blanc et refuse si le résultat a changé.
CREATE FUNCTION public.compta_empreinte(_actions jsonb) RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT md5(auth.uid()::text || (r->'phrases')::text || (r->'alertes')::text) FROM (SELECT public.compta_enregistrer(_actions, true) AS r) x $$;
CREATE FUNCTION public.mcp_compta_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r jsonb;
BEGIN
  PERFORM public.mcp_charge_affaires_garde('compta_enregistrer', _p, ARRAY['mode','actions','empreinte']); IF _affaire_id IS NOT NULL THEN RAISE EXCEPTION 'Cible incohérente'; END IF;
  -- Seuls les gestes que l'outil propose passent par le connecteur ; tout le reste engage l'entreprise ou touche aux réglages, et se fait à l'écran.
  IF jsonb_typeof(_p->'actions') IS DISTINCT FROM 'array' OR EXISTS (SELECT 1 FROM jsonb_array_elements(_p->'actions') x WHERE coalesce(x->>'geste', '') NOT IN ('facture_preparer','facture_reprise','facture_modifier','facture_valider','facture_devalider','facture_envoyee','facture_annuler','avoir_preparer','reglement','relance','proposition_ecarter','proposition_reprendre','client_completer','bon_client','piece_deposer','piece_modifier','piece_rapprocher','piece_annuler','accord_demander','accord_repondre','bon_a_payer','piece_litige','litige_regler','piece_payee','paiement_annuler','commande_livree','commande_close','devis_choisir','commander','fournisseur_enregistrer','manque_demander','manque_repondre','manque_rappeler','lot_creer','lot_modifier','lot_annuler','frais_controler')) THEN RAISE EXCEPTION 'Ce geste se fait dans l''application, écran Comptabilité' USING ERRCODE = '42501'; END IF;
  IF public.compta_empreinte(_p->'actions') IS DISTINCT FROM _p->>'empreinte' THEN RAISE EXCEPTION 'Données changées : demander un nouvel aperçu'; END IF;
  r := public.compta_enregistrer(_p->'actions', false); RETURN jsonb_build_object('enregistrees', jsonb_array_length(_p->'actions'), 'alertes', r->'alertes');
END $$;
-- Témoin lu à la connexion : l'outil d'écriture n'est proposé que si la partie B est en place.
CREATE FUNCTION public.mcp_compta_pret() RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $$
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid = 'public.mcp_assert_write(text)'::regprocedure AND p.prosrc LIKE '%compta_enregistrer%') $$;
REVOKE ALL ON FUNCTION public.mcp_compta_lire(text, text, text, uuid, integer, integer), public.compta_empreinte(jsonb), public.mcp_compta_confirme(uuid, jsonb), public.mcp_compta_pret() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_compta_lire(text, text, text, uuid, integer, integer), public.compta_empreinte(jsonb), public.mcp_compta_pret() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mcp_compta_confirme(uuid, jsonb) TO service_role;
