-- Complément additif pour le badge demandé « devis non signé ».
-- Aucun prix, coût ou contenu de devis ; aucun changement du SQL initial.
CREATE FUNCTION public.fabrication_origines_lire(_affaire uuid,_pieces uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.fabrication_assert(_affaire,'lire');
 IF _pieces IS NULL OR cardinality(_pieces)>200 THEN RAISE EXCEPTION 'Liste limitée à 200 pièces'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('piece_id',p.id,
   'statut_devis',d.statut_redaction,'numero_devis',d.numero) ORDER BY p.id),'[]'::jsonb)
   FROM public.fabrication_pieces p JOIN public.devis_lignes l ON l.id=p.devis_ligne_id
   JOIN public.devis d ON d.id=l.devis_id
   WHERE p.affaire_id=_affaire AND d.affaire_id=_affaire AND p.id=ANY(_pieces) AND p.supprime_le IS NULL);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_origines_lire(uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.fabrication_origines_lire(uuid,uuid[]) TO authenticated;
