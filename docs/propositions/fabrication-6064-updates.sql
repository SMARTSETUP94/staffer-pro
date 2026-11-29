-- Données uniquement : autorisation explicite de Gabin pour 6064, aucun DELETE, aucun devis écrit.
-- Préserve les heures totales lors du passage de 120 ml / 180 m² à un lot.
WITH cibles AS (
 SELECT id,quantite FROM public.fabrication_pieces
 WHERE affaire_id='1555fb5e-e501-416d-8224-c32018956035' AND supprime_le IS NULL AND groupe_id IS NULL
 AND ((id='eea7559b-36e6-4bf4-8127-bc7a943efc26' AND quantite=120)
 OR (devis_ligne_id='01798ab1-d09e-4007-b8af-95b5a2fcd2e7' AND quantite=180))
), heures AS (
 UPDATE public.fabrication_piece_heures h SET heures_unite=h.heures_unite*c.quantite,modifie_le=clock_timestamp(),modifie_par='afcb9389-edb4-4ce0-b82c-e302a0aff71a'
 FROM cibles c WHERE h.piece_id=c.id RETURNING h.piece_id
), pieces AS (
 UPDATE public.fabrication_pieces p SET quantite=1 FROM cibles c WHERE p.id=c.id RETURNING p.*
)
INSERT INTO public.fabrication_journal(affaire_id,piece_id,evenement,acteur_id,acteur_libelle,motif,code_piece,nom_piece)
SELECT affaire_id,id,'modifie','afcb9389-edb4-4ce0-b82c-e302a0aff71a','Gabin — correction recette 6064','Quantité convertie en lot ; quantité du devis inchangée et heures totales préservées',code,nom FROM pieces;

WITH pieces AS (
UPDATE public.fabrication_pieces p SET supprime_le=clock_timestamp(),supprime_par='afcb9389-edb4-4ce0-b82c-e302a0aff71a'
WHERE p.affaire_id='1555fb5e-e501-416d-8224-c32018956035' AND p.supprime_le IS NULL
AND p.id IN ('19032dae-62e3-4023-a1c7-06b06d8d5c85','43fd00f0-4376-459a-bb6a-56e3eae204ba')
AND NOT EXISTS(SELECT 1 FROM public.fabrication_piece_metiers m WHERE m.piece_id=p.id AND m.actif) RETURNING p.*
)
INSERT INTO public.fabrication_journal(affaire_id,piece_id,evenement,acteur_id,acteur_libelle,motif,code_piece,nom_piece)
SELECT affaire_id,id,'supprime','afcb9389-edb4-4ce0-b82c-e302a0aff71a','Gabin — correction recette 6064','Suppression logique : aucun métier atelier',code,nom FROM pieces;

WITH pieces AS (
UPDATE public.fabrication_pieces SET dimensions=NULL
WHERE affaire_id='1555fb5e-e501-416d-8224-c32018956035' AND supprime_le IS NULL AND dimensions='1850'
AND devis_ligne_id IN ('dfb74550-c35b-447c-a251-713c62f2d71a','6ee554d5-1ba1-431d-9b94-ac0a35ebf294') RETURNING *
)
INSERT INTO public.fabrication_journal(affaire_id,piece_id,evenement,acteur_id,acteur_libelle,motif,code_piece,nom_piece)
SELECT affaire_id,id,'modifie','afcb9389-edb4-4ce0-b82c-e302a0aff71a','Gabin — correction recette 6064','Dimension isolée 1850 retirée ; aucun motif complet L × l',code,nom FROM pieces;

WITH RECURSIVE arbre AS (
 SELECT l.id,l.devis_id,ARRAY[l.ordre] chemin,ARRAY[l.id] ids FROM public.devis_lignes l JOIN public.devis d ON d.id=l.devis_id
 WHERE d.affaire_id='1555fb5e-e501-416d-8224-c32018956035' AND l.parent_id IS NULL
 UNION ALL
 SELECT l.id,l.devis_id,a.chemin||l.ordre,a.ids||l.id FROM public.devis_lignes l JOIN arbre a ON l.parent_id=a.id
 WHERE l.devis_id=a.devis_id AND NOT l.id=ANY(a.ids) AND cardinality(a.ids)<100
), racines AS (
 SELECT p.id,(row_number() OVER(ORDER BY d.created_at,d.id,a.chemin,a.ids,p.id))::numeric ordre
 FROM public.fabrication_pieces p JOIN arbre a ON a.id=p.devis_ligne_id JOIN public.devis d ON d.id=a.devis_id
 WHERE p.affaire_id='1555fb5e-e501-416d-8224-c32018956035' AND p.groupe_id IS NULL AND p.supprime_le IS NULL
), nouveaux AS (
 SELECT id,ordre FROM racines UNION ALL
 SELECT p.id,r.ordre+(row_number() OVER(PARTITION BY p.groupe_id ORDER BY p.ordre,p.id))::numeric/1000
 FROM public.fabrication_pieces p JOIN racines r ON r.id=p.groupe_id
 WHERE p.affaire_id='1555fb5e-e501-416d-8224-c32018956035' AND p.supprime_le IS NULL
), pieces AS (
 UPDATE public.fabrication_pieces p SET ordre=n.ordre FROM nouveaux n WHERE p.id=n.id AND p.ordre IS DISTINCT FROM n.ordre RETURNING p.*
)
INSERT INTO public.fabrication_journal(affaire_id,piece_id,evenement,acteur_id,acteur_libelle,motif,code_piece,nom_piece)
SELECT affaire_id,id,'modifie','afcb9389-edb4-4ce0-b82c-e302a0aff71a','Gabin — correction recette 6064','Ordre global recalculé : famille puis ligne ; repères sous leur groupe',code,nom FROM pieces;
