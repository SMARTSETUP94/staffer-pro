-- Données 100 % fictives du banc navigateur « statuts des devis » (BASE JETABLE locale uniquement, proposition déjà chargée).
\ir donnees-fictives.sql
\set c1 '00000000-0000-0000-0000-0000000000c1'
\set a9 '00000000-0000-0000-0000-0000000aff09'
\set k1 '00000000-0000-0000-0000-00000000c111'
CREATE OR REPLACE FUNCTION pg_temp.devis_fictif(_n int, _st text, _mcp boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE l uuid; _id uuid := ('00000000-0000-0000-0000-0000000d09'||lpad(_n::text,2,'0'))::uuid;
BEGIN
  PERFORM set_config('app.devis_rpc','on',false);
  INSERT INTO public.devis(id,affaire_id,numero,libelle,redige_dans_staffing,version,statut_redaction,date_devis,auteur_id,client_id,cree_par_mcp,montant_ht,signataire_prenom,signataire_nom,signataire_email)
  VALUES (_id,'00000000-0000-0000-0000-0000000aff09','9909-R'||_n,'Devis fictif',true,_n,_st::public.devis_redaction_statut,current_date,'00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000c111',_mcp,200,'Chloé','Exemple','chargee@exemple.test');
  INSERT INTO public.devis_lignes(devis_id,type,ordre,libelle,quantite,descriptif_client) VALUES (_id,'objet',1,'Objet fictif',1,'Descriptif fictif') RETURNING id INTO l;
  INSERT INTO public.devis_heures(ligne_id,poste_id,niveau,heures,par_unite,taux_vente) VALUES (l,'00000000-0000-0000-0000-00000000f001','standard',4,true,50);
  PERFORM set_config('app.devis_rpc','',false);
  RETURN _id;
END $$;
SELECT set_config('app.devis_rpc','on',false);
INSERT INTO public.clients(id,nom,nom_normalise,email,adresse,code_postal,ville) VALUES (:'k1','Client fictif Un','client fictif un','client@exemple.test','1 rue Fictive','75000','Paris');
INSERT INTO public.client_contacts(id,client_id,nom,prenom,email) VALUES ('00000000-0000-0000-0000-00000000cc01',:'k1','Contact','Camille','camille@exemple.test');
INSERT INTO public.affaires(id,numero,code_opportunite,nom,phase,statut_opportunite,charge_affaires_id,client_id) VALUES
  (:'a9','9909','9909','Opportunité fictive 9','opportunite','a_faire',:'c1',:'k1');
SELECT pg_temp.devis_fictif(1,'brouillon',true) AS d1 \gset
SELECT pg_temp.devis_fictif(2,'brouillon',true) AS d2 \gset
SELECT pg_temp.devis_fictif(3,'brouillon') AS d3 \gset
SELECT pg_temp.devis_fictif(4,'brouillon') AS d4 \gset
SELECT pg_temp.devis_fictif(5,'brouillon') AS d5 \gset
SELECT pg_temp.devis_fictif(6,'brouillon') AS d6 \gset
SELECT set_config('app.devis_rpc','on',false);
UPDATE public.devis SET contact_id='00000000-0000-0000-0000-00000000cc01' WHERE affaire_id=:'a9';
SELECT set_config('app.devis_rpc','',false);
-- R1 : brouillon de Claude soumis à relecture (outil devis_soumettre). R2 : brouillon de Claude non soumis.
SELECT pg_temp.moi(:'c1');
SELECT public.devis_soumettre(:'d1','Hypothèse fictive : quantité à confirmer');
-- R3 et R4 : finalisés par la chargée d'affaires ; R4 reçoit un numéro ProGBat provisoire (toujours « Finalisé »).
SELECT public.devis_finaliser(d, true, public.devis_controles_lire(d)->>'empreinte') FROM unnest(ARRAY[:'d3',:'d4',:'d5',:'d6']::uuid[]) d;
SELECT public.devis_enregistrer_transfert(:'d4','S000004',200);
-- R5 : envoyé avec date, numéro ProGBat définitif et numéro Pennylane fictifs. R6 : numéro ProGBat, « Envoyé » sans date d'envoi (cas à vérifier).
SELECT public.devis_enregistrer_transfert(:'d5','D-202611-0005',200);
SELECT public.devis_marquer_envoye(:'d5',current_date-12);
SELECT public.devis_enregistrer_transfert(:'d6','S000006',200);
SELECT set_config('app.devis_rpc','on',false);
UPDATE public.devis SET pennylane_quote_id='PL-FICTIF-5', pennylane_numero='D-FICTIF-0005', pennylane_lien='https://exemple.test/pl/5' WHERE id=:'d5';
UPDATE public.devis SET statut_redaction='transfere' WHERE id=:'d6';
UPDATE public.affaires SET statut_opportunite='a_faire' WHERE id=:'a9';
SELECT set_config('app.devis_rpc','',false);
SELECT numero, statut_redaction, a_relire_le IS NOT NULL a_relire, numero_progbat, date_envoi FROM public.devis WHERE affaire_id=:'a9' ORDER BY version;
