-- Restauration exacte de la fonction nouvelle au texte approuvé : clause ON CONFLICT omise lors de la transcription.
CREATE OR REPLACE FUNCTION public.fabrication_metiers_enregistrer(_piece uuid,_metiers integer[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.fabrication_pieces; m integer;
BEGIN
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM public.fabrication_assert(p.affaire_id,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece AND supprime_le IS NULL FOR UPDATE;
 IF p.id IS NULL THEN RAISE EXCEPTION 'Pièce introuvable'; END IF;
 IF p.est_groupe THEN RAISE EXCEPTION 'Modifiez les métiers des repères, pas le groupe'; END IF;
 IF _metiers IS NULL OR cardinality(_metiers)>6 OR EXISTS (SELECT 1 FROM unnest(_metiers) x WHERE x IS NULL OR x NOT IN (1,2,3,4,5,9)) THEN
   RAISE EXCEPTION 'Métiers atelier attendus'; END IF;
 -- Ne pas masquer une validation par un clic de métier : rouvrir d'abord avec motif.
 IF EXISTS (SELECT 1 FROM public.fabrication_piece_metiers WHERE piece_id=p.id AND statut='termine'
     AND NOT metier_id=ANY(_metiers)) THEN RAISE EXCEPTION 'Métier déjà terminé : rouvrir avant de le retirer'; END IF;
 UPDATE public.fabrication_piece_metiers SET actif=(metier_id=ANY(_metiers)) WHERE piece_id=p.id;
 FOREACH m IN ARRAY _metiers LOOP
   INSERT INTO public.fabrication_piece_metiers(piece_id,metier_id,actif,ordre) VALUES(p.id,m,true,m)
   ON CONFLICT(piece_id,metier_id) DO UPDATE SET actif=true;
 END LOOP;
 PERFORM public.fabrication_journaliser_interne(p.affaire_id,p.id,NULL,'metiers');
 -- Activer automatiquement uniquement si aucune décision manuelle n'a été prise.
 IF cardinality(_metiers)>0 AND EXISTS(SELECT 1 FROM public.affaires WHERE id=p.affaire_id AND phase='signe') THEN
   INSERT INTO public.fabrication_affichages(affaire_id,affiche,modifie_par) VALUES(p.affaire_id,true,auth.uid())
     ON CONFLICT(affaire_id) DO UPDATE SET affiche=true,modifie_par=auth.uid(),modifie_le=clock_timestamp()
     WHERE NOT fabrication_affichages.choix_manuel AND NOT fabrication_affichages.affiche;
 END IF;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_metiers_enregistrer(uuid,integer[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_metiers_enregistrer(uuid,integer[]) TO authenticated;

