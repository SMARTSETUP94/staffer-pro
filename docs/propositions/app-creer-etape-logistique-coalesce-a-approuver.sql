-- Correctif minimal : app_creer_etape_logistique(_payload jsonb)
--
-- Problème : quand le payload ne contient pas nb_chefs_equipe, permis_requis ou
-- caces_requis, jsonb_populate_record laisse ces champs à NULL et l'INSERT échoue
-- (colonnes NOT NULL). Toutes les créations d'étape par le connecteur MCP échouent.
--
-- Ce que fait cette migration : elle recrée LA MÊME fonction, corps à l'identique,
-- en remplaçant uniquement trois valeurs dans la clause VALUES :
--   r.nb_chefs_equipe  -> COALESCE(r.nb_chefs_equipe, 0)
--   r.permis_requis    -> COALESCE(r.permis_requis, '{}'::text[])
--   r.caces_requis     -> COALESCE(r.caces_requis, '{}'::text[])
--
-- Conservé à l'identique : signature, LANGUAGE plpgsql, SECURITY INVOKER (aucun
-- SECURITY DEFINER ajouté), SET search_path TO 'public', l'appel
-- app_assert_affaire_write, la liste des champs autorisés, le contrôle des dates,
-- origine 'manuel', statut 'valide', created_by auth.uid(), le RETURNING.
--
-- Rien d'autre n'est touché : aucun GRANT/REVOKE, aucune politique RLS, aucune
-- table, aucune donnée, aucune autre fonction.

CREATE OR REPLACE FUNCTION public.app_creer_etape_logistique(_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ DECLARE r public.affaire_etapes_logistiques; k text; result jsonb; BEGIN PERFORM app_assert_affaire_write((_payload->>'affaire_id')::uuid,'logistique.etape.edit'); FOR k IN SELECT jsonb_object_keys(_payload) LOOP IF k NOT IN ('affaire_id','type','sens','date_debut','date_fin','heure_debut','heure_fin','horaire_libre','lieu_libre','nb_personnes','responsable','vehicule_id','immatriculation_libre','acces','note','commentaire_equipe','statut','nb_chefs_equipe','nb_vehicules','permis_requis','caces_requis','caces_autre_requis') THEN RAISE EXCEPTION 'Champ interdit'; END IF; END LOOP; r:=jsonb_populate_record(NULL::public.affaire_etapes_logistiques,_payload); IF r.date_debut IS NULL OR r.date_fin<r.date_debut THEN RAISE EXCEPTION 'Dates invalides'; END IF; INSERT INTO affaire_etapes_logistiques(affaire_id,type,sens,date_debut,date_fin,heure_debut,heure_fin,horaire_libre,lieu_libre,nb_personnes,responsable,vehicule_id,immatriculation_libre,acces,note,commentaire_equipe,nb_chefs_equipe,nb_vehicules,permis_requis,caces_requis,caces_autre_requis,origine,statut,created_by) VALUES(r.affaire_id,r.type,r.sens,r.date_debut,r.date_fin,r.heure_debut,r.heure_fin,r.horaire_libre,r.lieu_libre,r.nb_personnes,r.responsable,r.vehicule_id,r.immatriculation_libre,r.acces,r.note,r.commentaire_equipe,COALESCE(r.nb_chefs_equipe, 0),r.nb_vehicules,COALESCE(r.permis_requis, '{}'::text[]),COALESCE(r.caces_requis, '{}'::text[]),r.caces_autre_requis,'manuel','valide',auth.uid()) RETURNING jsonb_build_object('id',id,'affaire_id',affaire_id) INTO result; RETURN result; END $function$;
