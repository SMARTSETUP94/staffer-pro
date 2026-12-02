-- Données 100 % fictives du banc navigateur « devis séparés » (BASE JETABLE locale uniquement, proposition déjà chargée).
\ir donnees-fictives.sql
\set c1 '00000000-0000-0000-0000-0000000000c1'
\set a9 '00000000-0000-0000-0000-0000000aff09'
\set k1 '00000000-0000-0000-0000-00000000c111'
\set p1 '00000000-0000-0000-0000-0000000d0901'
\set p2 '00000000-0000-0000-0000-0000000d0902'
CREATE OR REPLACE FUNCTION pg_temp.devis_fictif(_id uuid, _numero text, _v int, _st text, _prec uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
DECLARE l uuid;
BEGIN
  PERFORM set_config('app.devis_rpc','on',false);
  INSERT INTO public.devis(id,affaire_id,numero,libelle,redige_dans_staffing,version,statut_redaction,date_devis,auteur_id,client_id,version_precedente_id,montant_ht)
  VALUES (_id,'00000000-0000-0000-0000-0000000aff09',_numero,'Devis fictif',true,_v,_st::public.devis_redaction_statut,current_date,'00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000c111',_prec,12000);
  INSERT INTO public.devis_lignes(devis_id,type,ordre,libelle,quantite,descriptif_client) VALUES (_id,'objet',1,'Décor fictif',1,'Descriptif fictif') RETURNING id INTO l;
  INSERT INTO public.devis_heures(ligne_id,poste_id,niveau,heures,par_unite,taux_vente) VALUES (l,'00000000-0000-0000-0000-00000000f001','standard',240,true,50);
  PERFORM set_config('app.devis_rpc','',false);
END $$;
-- Ajoute à un devis créé par la fonction réelle un objet fictif de _h heures à 50 €.
CREATE OR REPLACE FUNCTION pg_temp.objet(_d uuid, _h numeric) RETURNS void LANGUAGE plpgsql AS $$
DECLARE l uuid; v text := current_setting('app.devis_rpc',true);
BEGIN
  PERFORM set_config('app.devis_rpc','on',false);
  INSERT INTO public.devis_lignes(devis_id,type,ordre,libelle,quantite,descriptif_client) VALUES (_d,'objet',1,'Objet fictif séparé',1,'Descriptif fictif') RETURNING id INTO l;
  INSERT INTO public.devis_heures(ligne_id,poste_id,niveau,heures,par_unite,taux_vente) VALUES (l,'00000000-0000-0000-0000-00000000f001','standard',_h,true,50);
  PERFORM set_config('app.devis_rpc',coalesce(v,''),false);
END $$;
CREATE OR REPLACE FUNCTION pg_temp.finaliser(_d uuid) RETURNS void LANGUAGE sql AS $$
  SELECT public.devis_finaliser(_d, true, public.devis_controles_lire(_d)->>'empreinte') $$;
SELECT set_config('app.devis_rpc','on',false);
INSERT INTO public.clients(id,nom,nom_normalise,email,adresse,code_postal,ville) VALUES (:'k1','Client fictif Un','client fictif un','client@exemple.test','1 rue Fictive','75000','Paris');
INSERT INTO public.affaires(id,numero,code_opportunite,nom,phase,statut_opportunite,charge_affaires_id,client_id) VALUES
  (:'a9','9909','9909','Opportunité fictive 9','opportunite','gagne',:'c1',:'k1');
UPDATE public.affaires SET client_id=:'k1' WHERE numero='6001';
UPDATE public.devis SET client_id=:'k1' WHERE numero='DS-FICTIF-1-1';
SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.devis_fictif(:'p1','9909-R1',1,'remplace');
SELECT pg_temp.devis_fictif(:'p2','9909-R2',2,'valide',:'p1');
SELECT pg_temp.moi(:'c1');
-- Opportunité 9909 : le principal (12 000 €) et deux options concurrentes (15 000 € et 18 000 €), plus un lot (3 000 €).
SELECT public.devis_creer_separe(:'a9','option',:'p2','Variante bois massif', true) AS oa \gset
SELECT public.devis_creer_separe(:'a9','option',:'oa','Variante métal laqué') AS ob \gset
SELECT public.devis_creer_separe(:'a9','lot',NULL,'Lot éclairage') AS l9 \gset
SELECT pg_temp.objet(:'oa', 300); SELECT pg_temp.objet(:'ob', 360); SELECT pg_temp.objet(:'l9', 60);
SELECT pg_temp.finaliser(:'oa'); SELECT pg_temp.finaliser(:'ob');
-- Chantier signé 6001 : un avenant finalisé et envoyé il y a 10 jours.
SELECT public.devis_creer_separe(:'a1','avenant',:'d1','Estrade supplémentaire') AS av \gset
SELECT pg_temp.objet(:'av', 10);
SELECT pg_temp.finaliser(:'av');
SELECT public.devis_marquer_envoye(:'av', current_date - 10);
