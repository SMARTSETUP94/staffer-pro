-- Additif : nouveau lecteur bureau uniquement ; aucune fonction existante redéfinie.
-- Les unités d'achat des matériaux ne sont jamais utilisées comme unités vendues.
CREATE FUNCTION public.fabrication_quantites_sources_lire(_affaire uuid, _pieces uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 PERFORM public.fabrication_assert(_affaire,'lire');
 IF _pieces IS NULL OR cardinality(_pieces)>200 THEN RAISE EXCEPTION 'Liste limitée à 200 pièces'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('piece_id',p.id,'quantite_source',l.quantite,'unite_source',
 CASE WHEN lower(l.libelle) ~ 'prix au (mètre linéaire|metre lineaire|ml)' THEN 'ml'
 WHEN lower(l.libelle) ~ 'prix au (m²|m2|mètre carré|metre carre)' THEN 'm²'
 WHEN lower(l.libelle) ~ 'prix au (m³|m3|mètre cube|metre cube)' THEN 'm³'
 WHEN lower(l.libelle) ~ '(prix par heure|prix à l.heure)' THEN 'h'
 WHEN lower(l.libelle) ~ '\mforfait\M' THEN 'forfait' ELSE 'u' END) ORDER BY p.id),'[]'::jsonb)
 FROM public.fabrication_pieces p JOIN public.devis_lignes l ON l.id=p.devis_ligne_id
 WHERE p.affaire_id=_affaire AND p.id=ANY(_pieces) AND p.supprime_le IS NULL AND p.groupe_id IS NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.fabrication_quantites_sources_lire(uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.fabrication_quantites_sources_lire(uuid,uuid[]) TO authenticated,service_role;
