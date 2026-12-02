-- Essais « simplification des statuts » sur BASE JETABLE locale uniquement (structure seule, données 100 % fictives).
-- La proposition est chargée AU MILIEU du script, après la création de devis fictifs « à valider » et « transféré »,
-- pour contrôler la reprise des données : comptes par statut avant / après, montants et familles inchangés.
\ir donnees-fictives.sql
\set admin '00000000-0000-0000-0000-0000000000a1'
\set c1 '00000000-0000-0000-0000-0000000000c1'
\set c2 '00000000-0000-0000-0000-0000000000c2'
\set a9 '00000000-0000-0000-0000-0000000aff09'
\set k1 '00000000-0000-0000-0000-00000000c111'
\set dA1 '00000000-0000-0000-0000-0000000d0901'
\set dA2 '00000000-0000-0000-0000-0000000d0902'
\set dB  '00000000-0000-0000-0000-0000000d0903'
\set dT1 '00000000-0000-0000-0000-0000000d0904'
\set dT2 '00000000-0000-0000-0000-0000000d0905'
\set dV  '00000000-0000-0000-0000-0000000d0906'
\set dP  '00000000-0000-0000-0000-0000000d0907'
\set dF  '00000000-0000-0000-0000-0000000d0199'
CREATE OR REPLACE FUNCTION pg_temp.devis_fictif(_id uuid, _a uuid, _numero text, _v int, _st text, _mcp boolean DEFAULT false, _prec uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
DECLARE l uuid;
BEGIN
  PERFORM set_config('app.devis_rpc','on',false);
  INSERT INTO public.devis(id,affaire_id,numero,libelle,redige_dans_staffing,version,statut_redaction,date_devis,auteur_id,client_id,cree_par_mcp,version_precedente_id,montant_ht)
  VALUES (_id,_a,_numero,'Devis fictif',true,_v,_st::public.devis_redaction_statut,current_date,'00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000c111',_mcp,_prec,200);
  INSERT INTO public.devis_lignes(devis_id,type,ordre,libelle,quantite,descriptif_client) VALUES (_id,'objet',1,'Objet fictif',1,'Descriptif fictif') RETURNING id INTO l;
  INSERT INTO public.devis_heures(ligne_id,poste_id,niveau,heures,par_unite,taux_vente) VALUES (l,'00000000-0000-0000-0000-00000000f001','standard',4,true,50);
  PERFORM set_config('app.devis_rpc','',false);
END $$;
CREATE OR REPLACE FUNCTION pg_temp.st(_d uuid) RETURNS text LANGUAGE sql AS $$ SELECT statut_redaction::text FROM public.devis WHERE id=_d $$;
CREATE OR REPLACE FUNCTION pg_temp.comptes() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(s||'='||n, ' ' ORDER BY s) FROM (SELECT statut_redaction::text s, count(*) n FROM public.devis WHERE redige_dans_staffing AND NOT est_modele GROUP BY 1) t $$;
-- Empreinte des montants et des familles de versions de TOUS les devis (ce qui ne doit jamais bouger).
CREATE OR REPLACE FUNCTION pg_temp.empreinte() RETURNS text LANGUAGE sql AS $$
  SELECT md5(string_agg(concat_ws('|',d.id,d.affaire_id,d.numero,d.version,d.version_precedente_id,d.montant_ht,
    public.devis_calculer_interne(d.id)->>'net_ht',d.date_envoi,d.numero_progbat), ';' ORDER BY d.id)) FROM public.devis d $$;
CREATE OR REPLACE FUNCTION pg_temp.finaliser(_d uuid) RETURNS void LANGUAGE sql AS $$
  SELECT public.devis_finaliser(_d, true, public.devis_controles_lire(_d)->>'empreinte') $$;

SELECT set_config('app.devis_rpc','on',false);
INSERT INTO public.clients(id,nom,nom_normalise,email,adresse,code_postal,ville) VALUES (:'k1','Client fictif Un','client fictif un','client@exemple.test','1 rue Fictive','75000','Paris');
INSERT INTO public.affaires(id,numero,code_opportunite,nom,phase,statut_opportunite,charge_affaires_id,client_id) VALUES
  (:'a9','9909','9909','Opportunité fictive 9','opportunite','a_faire',:'c1',:'k1');
SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.devis_fictif(:'dA1',:'a9','9909-R1',1,'a_valider',true);
SELECT pg_temp.devis_fictif(:'dA2',:'a9','9909-R2',2,'a_valider',true,:'dA1');
SELECT pg_temp.devis_fictif(:'dB', :'a9','9909-R3',3,'brouillon',true);
SELECT pg_temp.devis_fictif(:'dT1',:'a9','9909-R4',4,'transfere');
SELECT pg_temp.devis_fictif(:'dT2',:'a9','9909-R5',5,'transfere');
SELECT pg_temp.devis_fictif(:'dV', :'a9','9909-R6',6,'brouillon');
SELECT pg_temp.devis_fictif(:'dP', :'a9','9909-R7',7,'brouillon');
SELECT set_config('app.devis_rpc','on',false);
UPDATE public.devis SET date_envoi=current_date-10 WHERE id=:'dT1';
UPDATE public.devis SET numero_progbat='S000001', numero_progbat_provisoire='S000001', transfere_progbat_le=now() WHERE id=:'dT2';
SELECT set_config('app.devis_rpc','',false);

SELECT pg_temp.comptes() AS avant, pg_temp.empreinte() AS emp_avant \gset
\echo 'COMPTES AVANT  :' :avant

-- ===================== La proposition, telle quelle =====================
SELECT pg_temp.moi(NULL);
-- Sur une structure qui contient déjà 0180 (base jetable montée après son application), seule sa reprise de données est rejouée.
SELECT (to_regprocedure('public.devis_repasser_brouillon(uuid,text)') IS NOT NULL) AS deja_0180 \gset
\if :deja_0180
\! sed -n '/^-- 6\. Données/,$p' docs/propositions/devis-statuts-simplification-a-approuver.sql > /tmp/jet/0180-donnees.sql
\i /tmp/jet/0180-donnees.sql
\else
\ir ../../docs/propositions/devis-statuts-simplification-a-approuver.sql
\endif
SET client_min_messages = warning;

SELECT pg_temp.comptes() AS apres \gset
\echo 'COMPTES APRÈS  :' :apres
SELECT pg_temp.egal('0. montants, versions, familles, dates d''envoi et numéros ProGBat inchangés', pg_temp.empreinte(), :'emp_avant');
SELECT pg_temp.egal('0. plus aucun devis « à valider »', (SELECT count(*)::int FROM public.devis WHERE statut_redaction='a_valider'), 0);
SELECT pg_temp.egal('0. les 2 devis « à valider » sont en brouillon', pg_temp.st(:'dA1')||' '||pg_temp.st(:'dA2'), 'brouillon brouillon');
SELECT pg_temp.egal('0. … avec la mention « À relire »', (SELECT count(*)::int FROM public.devis WHERE a_relire_le IS NOT NULL), 2);
SELECT pg_temp.egal('0. … et une trace au journal', (SELECT count(*)::int FROM public.devis_statuts_journal WHERE de='a_valider' AND vers='brouillon' AND motif_code='autre' AND devis_id IN (:'dA1',:'dA2')), 2);
SELECT pg_temp.egal('0. les devis envoyés gardent leur valeur enregistrée', pg_temp.st(:'dT1')||' '||pg_temp.st(:'dT2'), 'transfere transfere');
SELECT pg_temp.egal('0. date d''envoi et numéro ProGBat conservés', (SELECT date_envoi::text FROM public.devis WHERE id=:'dT1')||' '||(SELECT numero_progbat FROM public.devis WHERE id=:'dT2'), (current_date-10)::text||' S000001');
SELECT pg_temp.egal('0. valeurs d''enum conservées', (SELECT count(*)::int FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid WHERE t.typname='devis_redaction_statut' AND e.enumlabel IN ('a_valider','transfere')), 2);

-- ===== 1. « À valider » n'existe plus ; « À relire » =====
SELECT pg_temp.moi(:'c1');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_statut_changer(%L,%L)',:'dB','a_valider'), 'n''existe plus');
SELECT pg_temp.egal('1. devis_soumettre : retour', public.devis_soumettre(:'dB','Hypothèses fictives à confirmer',false,NULL)->>'statut_redaction', 'brouillon');
SELECT pg_temp.egal('1. statut inchangé', pg_temp.st(:'dB'), 'brouillon');
SELECT pg_temp.egal('1. mention posée et note enregistrée', (SELECT (a_relire_le IS NOT NULL)::text||' '||note_mcp FROM public.devis WHERE id=:'dB'), 'true Hypothèses fictives à confirmer');
SELECT pg_temp.egal('1. aucun contrôle joué à la soumission', (SELECT count(*)::int FROM public.devis_controles_journal WHERE devis_id=:'dB'), 0);
SELECT pg_temp.egal('1. ancienne signature (2 arguments)', public.devis_soumettre(:'dB','Hypothèses fictives à confirmer')->>'a_relire', 'true');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_soumettre(%L,%L,false,NULL)',:'dT1','x'), 'verrouillé');
SELECT pg_temp.moi(NULL);
SELECT pg_temp.refuse_avec(format('SELECT public.devis_soumettre(%L,%L,false,NULL)',:'dB','x'), 'Droits insuffisants');
-- Finalisation par un humain : contrôles joués, mention effacée.
SELECT pg_temp.moi(:'c1');
SELECT pg_temp.finaliser(:'dB');
SELECT pg_temp.egal('1. finalisé : mention effacée, figé créé', (SELECT statut_redaction::text||' '||(a_relire_le IS NULL)||' '||(totaux_snapshot IS NOT NULL)||' '||(valide_le IS NOT NULL) FROM public.devis WHERE id=:'dB'), 'valide true true true');
SELECT pg_temp.egal('1. contrôles joués à la finalisation', (SELECT count(*)::int FROM public.devis_controles_journal WHERE devis_id=:'dB' AND cible='valide'), 1);
SELECT pg_temp.finaliser(:'dA1');
SELECT pg_temp.egal('1. ancien « à valider » finalisé : mention effacée', (SELECT statut_redaction::text||' '||(a_relire_le IS NULL) FROM public.devis WHERE id=:'dA1'), 'valide true');

-- ===== 2. Le numéro ProGBat n'est plus un statut =====
SELECT pg_temp.refuse_avec(format('SELECT public.devis_enregistrer_transfert(%L,%L,200)',:'dV','S000002'), 'finalisé ou envoyé');
SELECT pg_temp.egal('2. import sur un devis finalisé : étape', public.devis_enregistrer_transfert(:'dB','S000002',200)->>'etape', 'import');
SELECT pg_temp.egal('2. … le statut reste Finalisé, numéro enregistré', (SELECT statut_redaction::text||' '||numero_progbat||' '||(date_envoi IS NULL) FROM public.devis WHERE id=:'dB'), 'valide S000002 true');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_enregistrer_transfert(%L,%L,200)',:'dB','S000009'), 'Import déjà enregistré');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_enregistrer_transfert(%L,%L,200)',:'dA1','S000002'), 'déjà attribué');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_enregistrer_transfert(%L,%L,150)',:'dA1','S000003'), 'motif obligatoire');
SELECT pg_temp.egal('2. numéro définitif : étape', public.devis_enregistrer_transfert(:'dB','D-202612-0001',200)->>'etape', 'finalisation');
SELECT pg_temp.egal('2. … toujours Finalisé', (SELECT statut_redaction::text||' '||numero_progbat||' '||numero_progbat_provisoire FROM public.devis WHERE id=:'dB'), 'valide D-202612-0001 S000002');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_enregistrer_transfert(%L,%L,200)',:'dB','D-202612-0002'), 'Transfert déjà enregistré');
SELECT pg_temp.egal('2. numéro sur un devis déjà Envoyé (sans numéro)', public.devis_enregistrer_transfert(:'dT1','S000004',200)->>'statut_redaction', 'transfere');
SELECT pg_temp.egal('2. … date d''envoi conservée', (SELECT date_envoi FROM public.devis WHERE id=:'dT1'), current_date-10);
-- « Envoyé » ne vient que de « Marquer envoyé ».
SELECT pg_temp.egal('2. marquer envoyé', (public.devis_marquer_envoye(:'dB',current_date,'mail',NULL)->>'devis_id')::uuid, :'dB'::uuid);
SELECT pg_temp.egal('2. … Envoyé, date d''envoi posée, numéro ProGBat conservé', (SELECT statut_redaction::text||' '||date_envoi||' '||numero_progbat FROM public.devis WHERE id=:'dB'), 'transfere '||current_date||' D-202612-0001');
SELECT pg_temp.egal('2. … l''opportunité avance en « envoyé »', (SELECT statut_opportunite::text FROM public.affaires WHERE id=:'a9'), 'envoye');
SELECT pg_temp.egal('2. devis à numéro ProGBat sans date d''envoi : marquable envoyé', (public.devis_marquer_envoye(:'dT2',current_date,'progbat',NULL)->>'devis_id')::uuid, :'dT2'::uuid);

-- ===== 3. Repasser un devis Finalisé en Brouillon =====
SELECT pg_temp.finaliser(:'dV');
SELECT montant_ht AS mv FROM public.devis WHERE id=:'dV' \gset
SELECT pg_temp.moi(:'c2');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_repasser_brouillon(%L,%L)',:'dV','Erreur fictive'), 'Réservé aux admins');
SELECT pg_temp.moi(NULL);
SELECT pg_temp.refuse_avec(format('SELECT public.devis_repasser_brouillon(%L,%L)',:'dV','Erreur fictive'), 'Utilisateur requis');
SELECT pg_temp.moi(:'admin','claude-fictif');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_repasser_brouillon(%L,%L)',:'dV','Erreur fictive'), 'réservé à l''application');
SELECT pg_temp.moi(:'c1');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_repasser_brouillon(%L,NULL)',:'dV'), 'Motif obligatoire');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_repasser_brouillon(%L,%L)',:'dV','  x '), 'Motif obligatoire');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_repasser_brouillon(%L,%L)',:'dP','Erreur fictive'), 'déjà en brouillon');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_repasser_brouillon(%L,%L)',:'dB','Erreur fictive'), 'Déjà envoyé au client : faites une nouvelle version');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_repasser_brouillon(%L,%L)',:'dT1','Erreur fictive'), 'Déjà envoyé au client');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_repasser_brouillon(%L,%L)',:'d1','Erreur fictive'), 'Déjà envoyé au client');
-- Finalisé avec un numéro ProGBat mais pas encore « Envoyé » : transfert déjà fait, donc refusé aussi.
SELECT pg_temp.finaliser(:'dP');
SELECT public.devis_enregistrer_transfert(:'dP','S000005',200)->>'etape' AS etape_p \gset
SELECT pg_temp.refuse_avec(format('SELECT public.devis_repasser_brouillon(%L,%L)',:'dP','Erreur fictive'), 'Déjà envoyé au client');
SELECT pg_temp.egal('3. rien n''a changé après les refus', pg_temp.st(:'dV')||' '||pg_temp.st(:'dP'), 'valide valide');
SELECT pg_temp.egal('3. retour en brouillon', public.devis_repasser_brouillon(:'dV','Erreur de quantité fictive')->>'statut_redaction', 'brouillon');
SELECT pg_temp.egal('3. état de brouillon : plus rien de figé', (SELECT statut_redaction::text||' '||(valide_le IS NULL)||' '||(totaux_snapshot IS NULL)||' '||(dates_snapshot IS NULL) FROM public.devis WHERE id=:'dV'), 'brouillon true true true');
SELECT pg_temp.egal('3. coûts figés retirés', (SELECT count(*)::int FROM public.devis_snapshot_couts WHERE devis_id=:'dV'), 0);
SELECT pg_temp.egal('3. montant du devis inchangé', (SELECT montant_ht FROM public.devis WHERE id=:'dV'), :'mv'::numeric);
SELECT pg_temp.egal('3. journal : motif, auteur', (SELECT de::text||' → '||vers::text||' / '||motif_texte||' / '||auteur FROM public.devis_statuts_journal WHERE devis_id=:'dV'), 'valide → brouillon / Erreur de quantité fictive / '||:'c1');
SELECT pg_temp.egal('3. journal sans coût', (SELECT count(*)::int FROM public.devis_statuts_journal WHERE devis_id=:'dV' AND consequences::text ~* 'cout|marge'), 0);
SELECT pg_temp.egal('3. de nouveau modifiable', (SELECT public.devis_peut_supprimer(:'dV')), true);
-- Finalisation suivante : contrôles rejoués, nouveau figé.
SELECT pg_temp.finaliser(:'dV');
SELECT pg_temp.egal('3. refinalisé : contrôles rejoués', (SELECT count(*)::int FROM public.devis_controles_journal WHERE devis_id=:'dV' AND cible='valide'), 2);
SELECT pg_temp.egal('3. refinalisé : nouveau figé', (SELECT statut_redaction::text||' '||(totaux_snapshot IS NOT NULL)||' '||(SELECT count(*) FROM public.devis_snapshot_couts WHERE devis_id=:'dV') FROM public.devis WHERE id=:'dV'), 'valide true 1');
-- Chantier signé : un devis finalisé dont la fabrication a repris des pièces ne repasse pas en brouillon.
SELECT pg_temp.moi(:'admin');
SELECT pg_temp.devis_fictif(:'dF',:'a1','DS-FICTIF-1-SUP',9,'brouillon');
SELECT pg_temp.moi(:'c1');
SELECT pg_temp.finaliser(:'dF');
SELECT pg_temp.egal('3. chantier signé : pièces reprises à la finalisation', (SELECT count(*)::int FROM public.fabrication_pieces p JOIN public.devis_lignes l ON l.id=p.devis_ligne_id WHERE l.devis_id=:'dF'), 1);
SELECT pg_temp.refuse_avec(format('SELECT public.devis_repasser_brouillon(%L,%L)',:'dF','Erreur fictive'), 'pièce(s) de fabrication');
SELECT pg_temp.egal('3. droits : visiteurs sans accès', has_function_privilege('anon','public.devis_repasser_brouillon(uuid,text)','EXECUTE'), false);
SELECT pg_temp.egal('3. journal : aucune écriture directe', has_table_privilege('authenticated','public.devis_statuts_journal','INSERT'), false);

SELECT pg_temp.comptes() AS fin \gset
\echo 'COMPTES EN FIN D''ESSAI :' :fin
\echo 'TOUS LES ESSAIS « STATUTS » SONT PASSÉS'
