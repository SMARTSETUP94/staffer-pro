-- Essais « Déplacer un devis vers une autre affaire » sur BASE JETABLE locale uniquement (structure seule, données 100 % fictives).
-- Préalable : docs/propositions/devis-deplacer-affaire-a-approuver.sql chargée telle quelle.
\ir donnees-fictives.sql
\set admin '00000000-0000-0000-0000-0000000000a1'
\set c1 '00000000-0000-0000-0000-0000000000c1'
\set c2 '00000000-0000-0000-0000-0000000000c2'
\set a7 '00000000-0000-0000-0000-0000000aff07'
\set a8 '00000000-0000-0000-0000-0000000aff08'
\set d6 '00000000-0000-0000-0000-0000000d0601'
\set d7 '00000000-0000-0000-0000-0000000d0701'
\set k1 '00000000-0000-0000-0000-00000000c111'
\set k2 '00000000-0000-0000-0000-00000000c222'
CREATE OR REPLACE FUNCTION pg_temp.dep(_d uuid, _c uuid, _m text DEFAULT 'erreur_rattachement', _t text DEFAULT NULL, _cl text DEFAULT NULL, _ar boolean DEFAULT true)
RETURNS jsonb LANGUAGE sql AS $$ SELECT public.devis_deplacer(_d,_c,_m,_t,_cl,_ar) $$;
CREATE OR REPLACE FUNCTION pg_temp.ou(_d uuid) RETURNS text LANGUAGE sql AS $$
  SELECT a.numero||' / '||d.numero||' / R'||d.version||' / '||d.statut_redaction FROM public.devis d JOIN public.affaires a ON a.id=d.affaire_id WHERE d.id=_d $$;
CREATE OR REPLACE FUNCTION pg_temp.blocage(_d uuid, _c uuid) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(public.devis_deplacement_consequences(_d,_c)->'blocages'->>0,'aucun') $$;

-- Compléments fictifs : chantier 6 tenu par un autre commercial, deux opportunités, deux clients, un devis brouillon.
SELECT pg_temp.chantier(6) AS a6 \gset
SELECT set_config('app.devis_rpc','on',false);
UPDATE public.affaires SET charge_affaires_id=:'c2' WHERE id=:'a6';
INSERT INTO public.clients(id,nom,nom_normalise) VALUES (:'k1','Client fictif Un','client fictif un'),(:'k2','Client fictif Deux','client fictif deux');
INSERT INTO public.affaires(id,numero,code_opportunite,nom,phase,statut_opportunite,charge_affaires_id) VALUES
  (:'a7','9907','9907','Opportunité fictive 7','opportunite','a_faire',:'c1'),(:'a8','9908','9908','Opportunité fictive 8','opportunite','a_faire',:'c1');
INSERT INTO public.devis(id,affaire_id,numero,libelle,redige_dans_staffing,version,statut_redaction,date_devis,auteur_id)
  VALUES (:'d7',:'a7','9907-R1','Brouillon fictif',true,1,'brouillon',current_date,:'admin');
INSERT INTO public.devis_lignes(devis_id,type,ordre,libelle,quantite) VALUES (:'d7','objet',1,'Objet brouillon fictif',1);
SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.phase(:'a1') AS p1, pg_temp.phase(:'a3') AS p3 \gset

-- ===== Droits et motif obligatoire =====
SELECT pg_temp.moi(:'c2');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'d1',:'a2','regroupement'), 'Réservé aux admins');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacement_consequences(%L)',:'d1'), 'affaire d''origine');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacement_cibles(%L)',:'d1'), 'affaire d''origine');
SELECT pg_temp.moi(NULL);
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'d1',:'a2','regroupement'), 'Utilisateur requis');
SELECT pg_temp.moi(:'admin','claude-fictif');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'d1',:'a2','regroupement'), 'réservé à l''application');
SELECT pg_temp.moi(:'c1');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'d1',:'a6','regroupement'), 'deux affaires');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacement_consequences(%L,%L)',:'d1',:'a6'), 'affaire cible');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,NULL)',:'d1',:'a2'), 'Motif obligatoire');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'d1',:'a2','nimporte'), 'Motif obligatoire');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L,%L)',:'d1',:'a2','autre',' '), 'Précisez le motif');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'d1',:'a1','regroupement'), 'déjà rattaché');
SELECT pg_temp.egal('0. rien n''a bougé après les refus', pg_temp.ou(:'d1'), '6001 / DS-FICTIF-1-1 / R1 / signe');
SELECT pg_temp.egal('0. anon ne peut pas appeler', has_function_privilege('anon','public.devis_deplacer(uuid,uuid,text,text,text,boolean)','EXECUTE'), false);
SELECT pg_temp.egal('0. internes non appelables', has_function_privilege('authenticated','public.devis_deplacement_consequences_interne(uuid,uuid)','EXECUTE')
  OR has_function_privilege('authenticated','public.devis_deplacement_famille_interne(uuid)','EXECUTE'), false);
SELECT pg_temp.egal('0. recherche : la chargée ne voit que ses affaires', (SELECT count(*)::int FROM jsonb_array_elements(public.devis_deplacement_cibles(:'d1')) e WHERE e->>'numero'='6006'), 0);
SELECT pg_temp.egal('0. recherche par nom', (public.devis_deplacement_cibles(:'d1','fictive 8')->0->>'numero'), '9908');
SELECT pg_temp.egal('0. recherche par numéro', jsonb_array_length(public.devis_deplacement_cibles(:'d1','6003')), 1);
SELECT pg_temp.egal('0. recherche : jamais l''affaire d''origine', jsonb_array_length(public.devis_deplacement_cibles(:'d1','6001')), 0);
SELECT set_config('banc.d1', :'d1', false); SELECT set_config('banc.a1', :'a1', false); SELECT set_config('banc.a2', :'a2', false);
DO $$ BEGIN
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.devis_deplacements_journal(devis_id,famille,affaire_origine_id,affaire_cible_id,motif_code,auteur)
    VALUES (current_setting('banc.d1')::uuid,ARRAY[current_setting('banc.d1')::uuid],current_setting('banc.a1')::uuid,current_setting('banc.a2')::uuid,'regroupement','00000000-0000-0000-0000-0000000000c1');
    RAISE EXCEPTION 'ÉCHEC : écriture directe au journal acceptée';
  EXCEPTION WHEN insufficient_privilege THEN RAISE WARNING 'ok  0. écriture directe au journal refusée'; END;
END $$;

-- Lecture sans affaire cible (avant le choix), pour chaque identité autorisée.
SELECT pg_temp.egal('0. conséquences sans cible (chargée)', (public.devis_deplacement_consequences(:'d7')->>'cible') IS NULL AND jsonb_array_length(public.devis_deplacement_consequences(:'d7')->'blocages')=0, true);
SELECT pg_temp.moi(:'admin');
SELECT pg_temp.egal('0. conséquences sans cible (admin)', (public.devis_deplacement_consequences(:'d1')->'client'->>'different')::boolean, false);
-- ===== Cas 1 : devis brouillon, d'une opportunité à une autre ; origine vidée puis archivée =====
SELECT pg_temp.moi(:'c1');
SELECT pg_temp.egal('1. aucun blocage', pg_temp.blocage(:'d7',:'a8'), 'aucun');
SELECT pg_temp.egal('1. conséquences : origine vide après départ', (public.devis_deplacement_consequences(:'d7',:'a8')->>'origine_vide')::boolean, true);
SELECT pg_temp.egal('1. retour : origine archivée', (pg_temp.dep(:'d7',:'a8')->>'origine_archivee')::boolean, true);
SELECT pg_temp.egal('1. le devis a changé d''affaire et pris son numéro (05/12 : numéro de l''affaire d''arrivée + rang)', pg_temp.ou(:'d7'), '9908 / 9908-01-R1 / R1 / brouillon');
SELECT pg_temp.egal('1. lignes toujours là', (SELECT count(*)::int FROM public.devis_lignes WHERE devis_id=:'d7'), 1);
SELECT pg_temp.egal('1. origine archivée, pas supprimée', (SELECT (archived_at IS NOT NULL)::text||' '||phase::text FROM public.affaires WHERE id=:'a7'), 'true opportunite');
SELECT pg_temp.egal('1. cible reste une opportunité', pg_temp.phase(:'a8'), 'opportunite/en_cours');
SELECT pg_temp.egal('1. journal', (SELECT motif_code||' / '||auteur::text||' / '||origine_archivee FROM public.devis_deplacements_journal WHERE devis_id=:'d7'), 'erreur_rattachement / '||:'c1'||' / true');
SELECT pg_temp.egal('1. historique lisible', (SELECT h->>'auteur_nom'||' : '||(h->>'origine_numero')||' → '||(h->>'cible_numero') FROM (SELECT public.devis_deplacements_historique(:'d7')->0 h) x), 'Chloé Exemple : 9907 → 9908');
SELECT pg_temp.egal('1. note dans l''affaire d''origine', (SELECT count(*)::int FROM public.opportunite_actions WHERE affaire_id=:'a7' AND texte LIKE 'Devis 9907-R1 déplacé vers l''affaire 9908 %motif : erreur de rattachement%archivée'), 1);
SELECT pg_temp.egal('1. note dans l''affaire cible', (SELECT count(*)::int FROM public.opportunite_actions WHERE affaire_id=:'a8' AND texte LIKE 'Devis 9908-01-R1 (anciennement 9907-R1) reçu depuis l''affaire 9907 %'), 1);
SELECT pg_temp.egal('1. retour vers l''affaire archivée : bloqué', pg_temp.blocage(:'d7',:'a7'), 'L''affaire cible est archivée.');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'d7',:'a7','regroupement'), 'archivée');
-- Brouillon vers un chantier signé qui a déjà un devis au rang 1 : rang suivant, numéro inchangé, case d'archivage décochée.
SELECT pg_temp.egal('1bis. rang annoncé', (public.devis_deplacement_consequences(:'d7',:'a1')->'versions'->0->>'vers')::int, 2);
SELECT pg_temp.egal('1bis. archivage non demandé', (pg_temp.dep(:'d7',:'a1','regroupement',NULL,NULL,false)->>'origine_archivee')::boolean, false);
SELECT pg_temp.egal('1bis. numéro de l''affaire d''arrivée, rang suivant', pg_temp.ou(:'d7'), '6001 / 6001-02-R1 / R2 / brouillon');
SELECT pg_temp.egal('1bis. opportunité 8 non archivée', (SELECT archived_at IS NULL FROM public.affaires WHERE id=:'a8'), true);
SELECT pg_temp.egal('1bis. chantier 1 inchangé', pg_temp.phase(:'a1'), :'p1');
SELECT pg_temp.egal('1bis. chiffre signé du chantier 1 inchangé (brouillon)', pg_temp.ca_signe(:'a1'), 400.00);

-- ===== Cas 2 : devis signé avec 2 versions (la famille entière part), vers un chantier signé =====
SELECT public.devis_nouvelle_version(:'d5') AS n5 \gset
SELECT pg_temp.egal('2. famille de deux versions', jsonb_array_length(public.devis_deplacement_consequences(:'n5')->'famille'), 2);
SELECT pg_temp.egal('2. signé vers une opportunité : bloqué', pg_temp.blocage(:'d5',:'a8') LIKE 'Ce devis est signé et l''affaire cible est encore une opportunité%', true);
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'d5',:'a8','regroupement'), 'signez-la d''abord');
SELECT pg_temp.egal('2. pièces annoncées', (public.devis_deplacement_consequences(:'n5',:'a3')->'fabrication'->>'pieces')::int, 2);
SELECT pg_temp.egal('2. retour : 2 versions', (pg_temp.dep(:'n5',:'a3','regroupement')->>'versions_deplacees')::int, 2);
SELECT pg_temp.egal('2. version signée', pg_temp.ou(:'d5'), '6003 / 6003-02-R1 / R2 / signe');
SELECT pg_temp.egal('2. version brouillon', pg_temp.ou(:'n5'), '6003 / 6003-02-R2 / R3 / brouillon');
SELECT pg_temp.egal('2. filiation intacte', public.fabrication_famille_interne(:'n5'), :'d5'::uuid);
SELECT pg_temp.egal('2. pièces arrivées sans doublon', pg_temp.etat_fab(:'a3'), '4 pièces / 0 validations');
SELECT pg_temp.egal('2. plus de pièce à l''origine', pg_temp.etat_fab(:'a5'), '0 pièces / 0 validations');
SELECT pg_temp.egal('2. chiffre signé de la cible', pg_temp.ca_signe(:'a3'), 800.00);
SELECT pg_temp.egal('2. chiffre signé de l''origine', pg_temp.ca_signe(:'a5'), 0.00);
SELECT pg_temp.egal('2. cible : phase et statut inchangés', pg_temp.phase(:'a3'), :'p3');
SELECT pg_temp.egal('2. origine vidée : archivée, toujours « signée »', (SELECT (archived_at IS NOT NULL)::text||' '||phase::text FROM public.affaires WHERE id=:'a5'), 'true signe');
SELECT pg_temp.egal('2. historique visible depuis l''autre version', jsonb_array_length(public.devis_deplacements_historique(:'d5')), 1);
SELECT pg_temp.egal('2. note « et ses autres versions »', (SELECT count(*)::int FROM public.opportunite_actions WHERE affaire_id=:'a3' AND texte LIKE 'Devis 6003-02-R2 (anciennement DS-FICTIF-5-1-R2) et ses 1 autres versions reçu depuis%'), 1);
SELECT public.devis_nouvelle_version(:'n5') AS n5b \gset
-- Avant les devis séparés (0179 seule), le numéro suivait le rang interne décalé : « -R4 ». Avec les devis séparés, il suit la révision de la famille : « -R3 », rang interne R4.
SELECT pg_temp.egal('2. une nouvelle version reste possible après déplacement', pg_temp.ou(:'n5b'),
  CASE WHEN to_regclass('public.devis_familles') IS NULL THEN '6003 / DS-FICTIF-5-1-R4 / R4 / brouillon' ELSE '6003 / 6003-02-R3 / R4 / brouillon' END);

-- ===== Cas 3 : devis avec objets de fabrication (1 validation, 1 signalement, 2 objets de l'ancienne fabrication) =====
SELECT pg_temp.moi(:'admin');
INSERT INTO public.fabrication_signalements(affaire_id,piece_id,motif,cree_par)
  SELECT p.affaire_id,p.id,'cote_a_verifier',:'admin' FROM public.fabrication_pieces p JOIN public.devis_lignes l ON l.id=p.devis_ligne_id WHERE l.devis_id=:'d4' ORDER BY p.ordre LIMIT 1;
INSERT INTO public.fabrication_objets(affaire_id,devis_id,reference,nom) VALUES (:'a4',:'d4','FICTIF-A','Objet ancien A'),(:'a4',:'d4','FICTIF-B','Objet ancien B');
INSERT INTO public.fabrication_objets(affaire_id,reference,nom) VALUES (:'a2','FICTIF-A','Objet ancien déjà là');
UPDATE public.fabrication_pieces SET code='P1' WHERE id IN (SELECT p.id FROM public.fabrication_pieces p WHERE p.affaire_id=:'a4' ORDER BY p.ordre LIMIT 1);
UPDATE public.fabrication_pieces SET code='p1' WHERE id IN (SELECT p.id FROM public.fabrication_pieces p WHERE p.affaire_id=:'a2' ORDER BY p.ordre LIMIT 1);
SELECT pg_temp.moi(:'c1');
SELECT public.devis_deplacement_consequences(:'d4',:'a2') AS cons4 \gset
SELECT pg_temp.egal('3. conséquences : pièces / validations / signalements / anciens objets',
  (:'cons4'::jsonb->'fabrication'->>'pieces')||'/'||(:'cons4'::jsonb->'fabrication'->>'validations')||'/'||(:'cons4'::jsonb->'fabrication'->>'signalements')||'/'||(:'cons4'::jsonb->'fabrication'->>'objets_historiques'), '2/1/1/2');
SELECT pg_temp.egal('3. deux blocages : repère et référence déjà pris', jsonb_array_length(:'cons4'::jsonb->'blocages'), 2);
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'d4',:'a2','regroupement'), 'repère');
SELECT pg_temp.moi(:'admin');
UPDATE public.fabrication_pieces SET code='P9' WHERE affaire_id=:'a2' AND code='p1';
UPDATE public.fabrication_objets SET reference='FICTIF-Z' WHERE affaire_id=:'a2' AND reference='FICTIF-A';
SELECT pg_temp.moi(:'c1');
SELECT pg_temp.egal('3. avant : cible', pg_temp.etat_fab(:'a2'), '2 pièces / 0 validations');
SELECT pg_temp.egal('3. retour', (pg_temp.dep(:'d4',:'a2','autre','Regroupement fictif de deux commandes')->>'origine_archivee')::boolean, true);
SELECT pg_temp.egal('3. pièces et validation arrivées, sans doublon', pg_temp.etat_fab(:'a2') IN ('4 pièces / 1 validations','5 pièces / 1 validations'), true);
SELECT pg_temp.egal('3. plus rien à l''origine', pg_temp.etat_fab(:'a4'), '0 pièces / 0 validations');
SELECT pg_temp.egal('3. repère conservé', (SELECT count(*)::int FROM public.fabrication_pieces WHERE affaire_id=:'a2' AND code='P1'), 1);
SELECT pg_temp.egal('3. signalement suivi', (SELECT count(*)::int FROM public.fabrication_signalements WHERE affaire_id=:'a2'), 1);
SELECT pg_temp.egal('3. anciens objets suivis', (SELECT count(*)::int FROM public.fabrication_objets WHERE affaire_id=:'a2' AND devis_id=:'d4'), 2);
SELECT pg_temp.egal('3. journal de fabrication d''origine intact (immuable)', (SELECT count(*) > 0 FROM public.fabrication_journal WHERE affaire_id=:'a4'), true);
SELECT pg_temp.egal('3. devis', pg_temp.ou(:'d4'), '6002 / 6002-03-R1 / R3 / signe');
SELECT pg_temp.egal('3. chiffre signé de la cible', pg_temp.ca_signe(:'a2'), 1400.00);
SELECT pg_temp.egal('3. motif « autre » journalisé', (SELECT motif_texte FROM public.devis_deplacements_journal WHERE devis_id=:'d4'), 'Regroupement fictif de deux commandes');
-- Origine non vide : la case cochée n'archive pas.
SELECT pg_temp.egal('3bis. origine non vide annoncée', (public.devis_deplacement_consequences(:'d2b',:'a1')->>'origine_vide')::boolean, false);
SELECT pg_temp.egal('3bis. pas d''archivage', (pg_temp.dep(:'d2b',:'a1','regroupement')->>'origine_archivee')::boolean, false);
SELECT pg_temp.egal('3bis. chantier 2 non archivé', (SELECT archived_at IS NULL FROM public.affaires WHERE id=:'a2'), true);

-- ===== Cas 4 : devis transféré à Pennylane (aucune action automatique) =====
SELECT pg_temp.moi(:'admin');
UPDATE public.affaires SET client_id=:'k1' WHERE id=:'a3'; UPDATE public.affaires SET client_id=:'k2' WHERE id=:'a6';
SELECT set_config('app.devis_rpc','on',false); UPDATE public.devis SET client_id=:'k1' WHERE id=:'d3'; SELECT set_config('app.devis_rpc','',false);
SELECT public.devis_deplacement_consequences(:'d3',:'a6') AS cons3 \gset
SELECT pg_temp.egal('4. conséquences : Pennylane', (:'cons3'::jsonb->'pennylane'->>'transferes')||' '||(:'cons3'::jsonb->'pennylane'->'numeros'->>0), '1 D-FICTIF-0001');
SELECT pg_temp.egal('4. conséquences : client différent', (:'cons3'::jsonb->'client'->>'different')||' '||(:'cons3'::jsonb->'client'->>'devis_nom')||' / '||(:'cons3'::jsonb->'client'->>'cible_nom'), 'true Client fictif Un / Client fictif Deux');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'d3',:'a6','erreur_rattachement'), 'Choisissez le client');
SELECT pg_temp.egal('4. retour', (pg_temp.dep(:'d3',:'a6','erreur_rattachement',NULL,'cible')->>'origine_archivee')::boolean, false);
SELECT pg_temp.egal('4. devis', pg_temp.ou(:'d3'), '6006 / 6006-02-R1 / R2 / signe');
SELECT pg_temp.egal('4. client de l''affaire cible repris', (SELECT client_id FROM public.devis WHERE id=:'d3'), :'k2'::uuid);
SELECT pg_temp.egal('4. Pennylane non touché', (SELECT pennylane_quote_id||' '||pennylane_numero||' '||pennylane_etat FROM public.devis WHERE id=:'d3'), 'PL-FICTIF-1 D-FICTIF-0001 transfere');
SELECT pg_temp.egal('4. aucune ligne au journal Pennylane', (SELECT count(*)::int FROM public.pennylane_journal), 0);
SELECT pg_temp.egal('4. choix du client journalisé', (SELECT client_choix FROM public.devis_deplacements_journal WHERE devis_id=:'d3'), 'cible');
-- Client différent, « garder le client du devis ».
SELECT set_config('app.devis_rpc','on',false); UPDATE public.devis SET client_id=:'k1' WHERE id=:'d6'; SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.dep(:'d6',:'a3','erreur_rattachement',NULL,'garder') \gset r6_
SELECT pg_temp.egal('4bis. client du devis gardé', (SELECT client_id FROM public.devis WHERE id=:'d6'), :'k1'::uuid);

-- ===== Blocages =====
SELECT set_config('app.devis_rpc','on',false); UPDATE public.devis SET statut='facture' WHERE id=:'d2'; SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.egal('5. facturé : bloqué', pg_temp.blocage(:'d2',:'a1') LIKE 'Un devis de cette famille est en production, livré ou facturé%', true);
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'d2',:'a1','regroupement'), 'facturé');
SELECT set_config('app.devis_rpc','on',false); UPDATE public.devis SET statut='brouillon', livre_le=now() WHERE id=:'d2'; SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'d2',:'a1','regroupement'), 'livré');
SELECT set_config('app.devis_rpc','on',false); UPDATE public.devis SET livre_le=NULL WHERE id=:'d2'; SELECT set_config('app.devis_rpc','',false);
INSERT INTO public.employes(id,prenom,nom,metier_principal_id) VALUES ('00000000-0000-0000-0000-00000000e001','Élie','Inventé',1);
INSERT INTO public.assignations(affaire_id,devis_id,employe_id,date,demi_journee) VALUES (:'a2',:'d2','00000000-0000-0000-0000-00000000e001',current_date + 30,'AM');
SELECT pg_temp.egal('5. affectation rattachée au devis : comptée', (public.devis_deplacement_consequences(:'d2',:'a1')->'lies_devis'->>'affectations')::int, 1);
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'d2',:'a1','regroupement'), 'à traiter à la main');
SELECT pg_temp.egal('5. le devis bloqué n''a pas bougé', pg_temp.ou(:'d2'), '6002 / DS-FICTIF-2-1 / R1 / signe');
SELECT pg_temp.egal('5. ce qui ne référence que l''affaire est signalé', (public.devis_deplacement_consequences(:'d2b',:'a2')->'restent_origine'->>'devis')::int >= 1, true);
SELECT pg_temp.egal('6. journal complet', (SELECT count(*)::int FROM public.devis_deplacements_journal), 7);
\echo TOUS LES ESSAIS « DÉPLACER » SONT PASSÉS
