-- Données 100 % fictives du banc navigateur « Déplacer un devis » (BASE JETABLE locale uniquement).
\ir donnees-fictives.sql
SELECT pg_temp.chantier(6) AS a6 \gset
SELECT set_config('app.devis_rpc','on',false);
UPDATE public.affaires SET nom='Buffet fictif créé par erreur' WHERE id=:'a5';
UPDATE public.affaires SET charge_affaires_id='00000000-0000-0000-0000-0000000000c2' WHERE id=:'a6';
INSERT INTO public.clients(id,nom,nom_normalise) VALUES ('00000000-0000-0000-0000-00000000c111','Client fictif Un','client fictif un'),('00000000-0000-0000-0000-00000000c222','Client fictif Deux','client fictif deux');
INSERT INTO public.affaires(id,numero,code_opportunite,nom,phase,statut_opportunite,charge_affaires_id) VALUES
  ('00000000-0000-0000-0000-0000000aff07','9907','9907','Opportunité fictive 7','opportunite','a_faire','00000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000aff08','9908','9908','Opportunité fictive 8','opportunite','a_faire','00000000-0000-0000-0000-0000000000c1');
INSERT INTO public.devis(id,affaire_id,numero,libelle,redige_dans_staffing,version,statut_redaction,date_devis,auteur_id)
  VALUES ('00000000-0000-0000-0000-0000000d0701','00000000-0000-0000-0000-0000000aff07','9907-R1','Brouillon fictif',true,1,'brouillon',current_date,'00000000-0000-0000-0000-0000000000a1');
INSERT INTO public.devis_lignes(devis_id,type,ordre,libelle,quantite) VALUES ('00000000-0000-0000-0000-0000000d0701','objet',1,'Objet brouillon fictif',1);
UPDATE public.affaires SET client_id='00000000-0000-0000-0000-00000000c111' WHERE id=:'a3';
UPDATE public.affaires SET client_id='00000000-0000-0000-0000-00000000c222' WHERE id=:'a6';
UPDATE public.devis SET client_id='00000000-0000-0000-0000-00000000c111' WHERE id=:'d3';
INSERT INTO public.fabrication_signalements(affaire_id,piece_id,motif,cree_par)
  SELECT p.affaire_id,p.id,'cote_a_verifier','00000000-0000-0000-0000-0000000000a1' FROM public.fabrication_pieces p JOIN public.devis_lignes l ON l.id=p.devis_ligne_id WHERE l.devis_id=:'d4' ORDER BY p.ordre LIMIT 1;
INSERT INTO public.fabrication_objets(affaire_id,devis_id,reference,nom) VALUES (:'a4',:'d4','FICTIF-A','Objet ancien A'),(:'a4',:'d4','FICTIF-B','Objet ancien B'),(:'a4',:'d4','FICTIF-C','Objet ancien C');
SELECT set_config('app.devis_rpc','',false);
-- Chantier 5 : devis signé avec une seconde version en brouillon (même famille).
SELECT pg_temp.moi('00000000-0000-0000-0000-0000000000c1');
SELECT public.devis_nouvelle_version(:'d5') \gset v_
