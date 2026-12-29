-- COMPTABILITÉ : le connecteur ne laisse passer que les gestes que l'outil propose. La seule fonction mcp_compta_confirme, recopiée de compta-5-connecteur.sql.
CREATE OR REPLACE FUNCTION public.mcp_compta_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r jsonb;
BEGIN
  PERFORM public.mcp_charge_affaires_garde('compta_enregistrer', _p, ARRAY['mode','actions','empreinte']); IF _affaire_id IS NOT NULL THEN RAISE EXCEPTION 'Cible incohérente'; END IF;
  -- Seuls les gestes que l'outil propose passent par le connecteur ; tout le reste engage l'entreprise ou touche aux réglages, et se fait à l'écran.
  IF jsonb_typeof(_p->'actions') IS DISTINCT FROM 'array' OR EXISTS (SELECT 1 FROM jsonb_array_elements(_p->'actions') x WHERE coalesce(x->>'geste', '') NOT IN ('facture_preparer','facture_reprise','facture_modifier','facture_valider','facture_devalider','facture_envoyee','facture_annuler','avoir_preparer','reglement','relance','proposition_ecarter','proposition_reprendre','client_completer','bon_client','piece_deposer','piece_modifier','piece_rapprocher','piece_annuler','accord_demander','accord_repondre','bon_a_payer','piece_litige','litige_regler','piece_payee','paiement_annuler','commande_livree','commande_close','devis_choisir','commander','fournisseur_enregistrer','manque_demander','manque_repondre','manque_rappeler','lot_creer','lot_modifier','lot_annuler','frais_controler')) THEN RAISE EXCEPTION 'Ce geste se fait dans l''application, écran Comptabilité' USING ERRCODE = '42501'; END IF;
  IF public.compta_empreinte(_p->'actions') IS DISTINCT FROM _p->>'empreinte' THEN RAISE EXCEPTION 'Données changées : demander un nouvel aperçu'; END IF;
  r := public.compta_enregistrer(_p->'actions', false); RETURN jsonb_build_object('enregistrees', jsonb_array_length(_p->'actions'), 'alertes', r->'alertes');
END $$;
REVOKE ALL ON FUNCTION public.mcp_compta_confirme(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_compta_confirme(uuid, jsonb) TO service_role;
