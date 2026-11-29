-- Appliqué avec l'accord de Gabin (29 nov. 2026) : redéfinitions explicites depuis les définitions courantes relues.
-- Pas de changement des devis, de suppression, de politique RLS ou des triggers non bloquants.
-- Les lignes n'ont pas d'unité de vente dédiée : seules les mentions explicites du libellé sont reconnues.
CREATE OR REPLACE FUNCTION public.fabrication_sources_interne(_affaire uuid)
 RETURNS TABLE(ligne_id uuid, devis_id uuid, famille_id uuid, source_cle uuid, nom text, quantite numeric, dimensions text, finition text, ordre numeric)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
 WITH RECURSIVE eligibles AS (
   SELECT d.id,d.version,d.created_at,d.pennylane_options_retenues,
     public.fabrication_famille_interne(d.id) famille
   FROM public.devis d WHERE d.affaire_id=_affaire AND d.redige_dans_staffing
     AND NOT d.est_modele AND NOT d.archive AND d.supprime_le IS NULL
     AND d.statut_redaction IN ('valide','signe')
 ), retenus AS (
   SELECT DISTINCT ON (famille) * FROM eligibles ORDER BY famille,version DESC,created_at DESC,id DESC
 ), arbre AS (
   SELECT l.*,r.famille,r.pennylane_options_retenues,ARRAY[l.id] chemin,ARRAY[l.ordre] ordre_chemin,r.created_at date_devis
   FROM public.devis_lignes l JOIN retenus r ON r.id=l.devis_id
   WHERE l.parent_id IS NULL AND l.supprime_le IS NULL
     AND (l.type<>'option' OR l.option_incluse OR l.id=ANY(coalesce(r.pennylane_options_retenues,ARRAY[]::uuid[])))
   UNION ALL
   SELECT l.*,a.famille,a.pennylane_options_retenues,a.chemin||l.id,a.ordre_chemin||l.ordre,a.date_devis
   FROM public.devis_lignes l JOIN arbre a ON l.parent_id=a.id
   WHERE l.devis_id=a.devis_id AND l.supprime_le IS NULL AND NOT l.id=ANY(a.chemin) AND cardinality(a.chemin)<100
     AND (l.type<>'option' OR l.option_incluse OR l.id=ANY(coalesce(a.pennylane_options_retenues,ARRAY[]::uuid[])))
 )
 SELECT a.id,a.devis_id,a.famille,public.fabrication_source_interne(a.id),
   coalesce(nullif(btrim(a.libelle),''),'Objet'),
   CASE WHEN lower(a.libelle) ~ '(prix au (mètre linéaire|metre lineaire|ml|m²|m2|mètre carré|metre carre|m³|m3|mètre cube|metre cube)|prix par heure|prix à l.heure|\mforfait\M)' THEN 1 ELSE a.quantite END,
   CASE WHEN a.longueur_mm>0 AND a.largeur_mm>0 THEN concat_ws(' × ',a.longueur_mm::text,a.largeur_mm::text,nullif(a.hauteur_mm,0)::text) ELSE NULL END,
   a.finition,(row_number() OVER(ORDER BY a.date_devis,a.devis_id,a.ordre_chemin,a.chemin))::numeric
 FROM arbre a WHERE a.type='objet' AND a.quantite>0
   AND EXISTS(SELECT 1 FROM public.fabrication_heures_source_interne(a.id));
$function$;

CREATE OR REPLACE FUNCTION public.fabrication_heures_source_interne(_ligne uuid)
 RETURNS TABLE(metier_id integer, heures_unite numeric)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
 SELECT z.metier_id,sum(z.h) FROM (
   SELECT p.metier_id,h.heures/(CASE WHEN h.par_unite THEN 1 ELSE l.quantite END)*
     (CASE WHEN lower(l.libelle) ~ '(prix au (mètre linéaire|metre lineaire|ml|m²|m2|mètre carré|metre carre|m³|m3|mètre cube|metre cube)|prix par heure|prix à l.heure|\mforfait\M)' THEN l.quantite ELSE 1 END) h
   FROM public.devis_heures h JOIN public.devis_lignes l ON l.id=h.ligne_id
   JOIN public.devis_postes_ref p ON p.id=h.poste_id
   WHERE h.ligne_id=_ligne AND h.supprime_le IS NULL AND l.quantite>0
   UNION ALL
   SELECT p.metier_id,f.heures_info/(CASE WHEN f.par_unite THEN 1 ELSE l.quantite END)*
     (CASE WHEN lower(l.libelle) ~ '(prix au (mètre linéaire|metre lineaire|ml|m²|m2|mètre carré|metre carre|m³|m3|mètre cube|metre cube)|prix par heure|prix à l.heure|\mforfait\M)' THEN l.quantite ELSE 1 END)
   FROM public.devis_lignes_libres f JOIN public.devis_lignes l ON l.id=f.ligne_id
   JOIN public.devis_postes_ref p ON p.id=f.poste_info_id
   WHERE f.ligne_id=_ligne AND f.supprime_le IS NULL AND l.quantite>0 AND f.heures_info>0
 ) z WHERE z.metier_id IN (1,2,3,4,5,9) AND z.h>0 GROUP BY z.metier_id;
$function$;