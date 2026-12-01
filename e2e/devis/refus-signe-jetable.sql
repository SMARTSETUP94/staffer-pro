-- Essais « signé → refusé » sur BASE JETABLE locale uniquement (structure seule, données 100 % fictives).
-- Préalable : la proposition docs/propositions/devis-signe-refuse-a-approuver.sql est chargée telle quelle.
\ir donnees-fictives.sql

SELECT pg_temp.egal('0. reprise initiale chantier 1', pg_temp.etat_fab(:'a1'), '2 pièces / 0 validations');
SELECT pg_temp.egal('0. reprise initiale chantier 4', pg_temp.etat_fab(:'a4'), '2 pièces / 1 validations');
SELECT pg_temp.egal('0. chiffre signé initial chantier 1', pg_temp.ca_signe(:'a1'), 400.00);
SELECT pg_temp.egal('0. chiffre signé initial chantier 2 (devis + supplément)', pg_temp.ca_signe(:'a2'), 1000.00);
SELECT pg_temp.phase(:'a1') AS p1, pg_temp.phase(:'a2') AS p2, pg_temp.phase(:'a3') AS p3, pg_temp.phase(:'a4') AS p4 \gset

-- ===== Droits et motif obligatoire =====
SELECT pg_temp.moi('00000000-0000-0000-0000-0000000000c2');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_signe_refuser(%L,%L)',:'d1','erreur_saisie'), 'Réservé aux admins');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_refus_signe_consequences(%L)',:'d1'), 'Réservé aux admins');
SELECT pg_temp.moi(NULL);
SELECT pg_temp.refuse_avec(format('SELECT public.devis_signe_refuser(%L,%L)',:'d1','erreur_saisie'), 'Utilisateur requis');
SELECT pg_temp.moi('00000000-0000-0000-0000-0000000000a1','claude-fictif');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_signe_refuser(%L,%L)',:'d1','erreur_saisie'), 'réservé à l''application');
SELECT pg_temp.moi('00000000-0000-0000-0000-0000000000c1');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_signe_refuser(%L,NULL)',:'d1'), 'Motif obligatoire');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_signe_refuser(%L,%L)',:'d1','nimporte'), 'Motif obligatoire');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_signe_refuser(%L,%L,%L)',:'d1','autre','  '), 'Précisez le motif');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_signe_refuser(%L,%L,NULL,true)',:'d1','erreur_saisie'), 'renégociation');
SELECT pg_temp.egal('1. rien n''a changé après les refus', (SELECT statut_redaction::text FROM public.devis WHERE id=:'d1'), 'signe');
SELECT pg_temp.egal('1. droits : anon ne peut pas appeler', has_function_privilege('anon','public.devis_signe_refuser(uuid,text,text,boolean)','EXECUTE'), false);
SELECT pg_temp.egal('1. droits : interne non appelable', has_function_privilege('authenticated','public.devis_refus_signe_consequences_interne(uuid)','EXECUTE'), false);
-- La base réelle accorde par défaut les droits de table ; c'est la règle d'accès (aucune règle d'écriture) qui interdit d'écrire : essai réel.
SELECT set_config('banc.d1', :'d1', false);
DO $$ BEGIN
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.devis_statuts_journal(devis_id,de,vers,motif_code,auteur)
    VALUES (current_setting('banc.d1')::uuid,'signe','refuse','erreur_saisie','00000000-0000-0000-0000-0000000000c1');
    RAISE EXCEPTION 'ÉCHEC 1. droits : le journal accepte une écriture directe' USING ERRCODE='P0001';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  RAISE WARNING 'ok  1. droits : journal non inscriptible directement';
END $$;
SELECT pg_temp.egal('1. droits : journal vide', (SELECT count(*)::int FROM public.devis_statuts_journal), 0);

-- ===== Cas A : seul devis signé du chantier (chargée d'affaires) =====
SELECT pg_temp.egal('A. conséquences : seul signé', (public.devis_refus_signe_consequences(:'d1')->>'autres_signes')::int, 0);
SELECT pg_temp.egal('A. conséquences : pièces', (public.devis_refus_signe_consequences(:'d1')->'fabrication'->>'pieces')::int, 2);
SELECT pg_temp.egal('A. retour : plus aucun signé', (public.devis_signe_refuser(:'d1','annulation_client','Client fictif désisté')->>'plus_aucun_signe')::boolean, true);
SELECT pg_temp.egal('A. statut', (SELECT statut_redaction::text FROM public.devis WHERE id=:'d1'), 'refuse');
SELECT pg_temp.egal('A. fabrication intacte', pg_temp.etat_fab(:'a1'), '2 pièces / 0 validations');
SELECT pg_temp.egal('A. phase du chantier inchangée', (SELECT phase::text FROM public.affaires WHERE id=:'a1'), 'signe');
SELECT pg_temp.egal('A. phase et statut du chantier identiques à avant', pg_temp.phase(:'a1'), :'p1');
SELECT pg_temp.egal('A. chiffre signé du chantier : le devis refusé n''y est plus', pg_temp.ca_signe(:'a1'), 0.00);
SELECT pg_temp.egal('A. journal', (SELECT motif_code||' / '||motif_texte||' / '||auteur::text FROM public.devis_statuts_journal WHERE devis_id=:'d1'), 'annulation_client / Client fictif désisté / 00000000-0000-0000-0000-0000000000c1');
SELECT pg_temp.egal('A. historique lisible', (public.devis_statuts_historique(:'d1')->0->>'auteur_nom'), 'Chloé Exemple');
SELECT pg_temp.egal('A. note au fil du chantier', (SELECT count(*)::int FROM public.opportunite_actions WHERE affaire_id=:'a1' AND texte LIKE '%passé de signé à refusé — motif : annulation client%'), 1);
SELECT pg_temp.egal('A. second appel refusé', (SELECT count(*)::int FROM public.devis_statuts_journal WHERE devis_id=:'d1'), 1);
SELECT pg_temp.refuse_avec(format('SELECT public.devis_signe_refuser(%L,%L)',:'d1','erreur_saisie'), 'Seul un devis signé');
SELECT pg_temp.moi('00000000-0000-0000-0000-0000000000a1');
SELECT pg_temp.egal('A. bandeau fabrication', public.fabrication_devis_non_signes_lire(:'a1')->0->>'numero', 'DS-FICTIF-1-1');
SELECT pg_temp.egal('A. hors devis retenu', (SELECT count(*)::int FROM public.devis_retenu_pipeline(ARRAY[:'a1'::uuid])), 0);

-- ===== Cas B : deux devis signés (supplément) =====
SELECT pg_temp.egal('B. conséquences : un autre signé', (public.devis_refus_signe_consequences(:'d2')->>'autres_signes')::int, 1);
SELECT pg_temp.egal('B. retour', (public.devis_signe_refuser(:'d2','erreur_saisie')->>'plus_aucun_signe')::boolean, false);
SELECT pg_temp.egal('B. le supplément reste signé', (SELECT statut_redaction::text FROM public.devis WHERE id=:'d2b'), 'signe');
SELECT pg_temp.egal('B. phase et statut du chantier identiques à avant', pg_temp.phase(:'a2'), :'p2');
SELECT pg_temp.egal('B. chiffre signé : il ne reste que le supplément', pg_temp.ca_signe(:'a2'), 600.00);

-- ===== Cas C : devis transféré à Pennylane =====
SELECT pg_temp.egal('C. conséquences : Pennylane', (public.devis_refus_signe_consequences(:'d3')->'pennylane'->>'transfere')::boolean, true);
SELECT public.devis_signe_refuser(:'d3','autre','Erreur fictive de client') \gset r_
SELECT pg_temp.egal('C. statut', (SELECT statut_redaction::text FROM public.devis WHERE id=:'d3'), 'refuse');
SELECT pg_temp.egal('C. Pennylane non touché', (SELECT pennylane_quote_id||' '||pennylane_numero||' '||pennylane_etat FROM public.devis WHERE id=:'d3'), 'PL-FICTIF-1 D-FICTIF-0001 transfere');
SELECT pg_temp.egal('C. aucune ligne au journal Pennylane', (SELECT count(*)::int FROM public.pennylane_journal), 0);
SELECT pg_temp.egal('C. phase et statut du chantier identiques à avant', pg_temp.phase(:'a3'), :'p3');
SELECT pg_temp.egal('C. chiffre signé : le devis refusé n''y est plus', pg_temp.ca_signe(:'a3'), 0.00);

-- ===== Cas D : objets validés + « refuser et créer une nouvelle version » =====
SELECT pg_temp.egal('D. conséquences : validations', (public.devis_refus_signe_consequences(:'d4')->'fabrication'->>'validations')::int, 1);
SELECT (public.devis_signe_refuser(:'d4','renegociation',NULL,true)->>'nouvelle_version_id') AS n4 \gset
SELECT pg_temp.egal('D. ancien devis refusé (pas « remplacé »)', (SELECT statut_redaction::text FROM public.devis WHERE id=:'d4'), 'refuse');
SELECT pg_temp.egal('D. nouvelle version brouillon', (SELECT statut_redaction::text||' R'||version||' ← '||version_precedente_id::text FROM public.devis WHERE id=:'n4'), 'brouillon R2 ← '||:'d4');
SELECT pg_temp.egal('D. lignes copiées', (SELECT count(*)::int FROM public.devis_lignes WHERE devis_id=:'n4'), 2);
SELECT pg_temp.egal('D. fabrication intacte', pg_temp.etat_fab(:'a4'), '2 pièces / 1 validations');
SELECT pg_temp.egal('D. phase et statut du chantier identiques à avant', pg_temp.phase(:'a4'), :'p4');
SELECT pg_temp.egal('D. chiffre signé : le devis refusé n''y est plus', pg_temp.ca_signe(:'a4'), 0.00);
SELECT pg_temp.egal('D. bandeau : plus de devis signé', public.fabrication_devis_non_signes_lire(:'a4')->0->>'statut_retenu', NULL::text);
-- La nouvelle version gagne un objet, puis est signée par la fonction existante.
SELECT set_config('app.devis_rpc','on',false);
WITH l AS (INSERT INTO public.devis_lignes(devis_id,type,ordre,libelle,quantite) VALUES (:'n4','objet',3,'Objet fictif ajouté',1) RETURNING id)
INSERT INTO public.devis_heures(ligne_id,poste_id,niveau,heures,par_unite,taux_vente) SELECT id,'00000000-0000-0000-0000-00000000f001','standard',2,true,50 FROM l;
UPDATE public.devis SET statut_redaction='transfere' WHERE id=:'n4';
SELECT set_config('app.devis_rpc','',false);
SELECT public.devis_marquer_signe(:'n4') \gset s_
SELECT pg_temp.egal('D. nouvelle version signée', (SELECT statut_redaction::text FROM public.devis WHERE id=:'n4'), 'signe');
SELECT pg_temp.egal('D. reprise sans doublon (+1 objet, validation gardée)', pg_temp.etat_fab(:'a4'), '3 pièces / 1 validations');
SELECT pg_temp.egal('D. chiffre signé : seule la nouvelle version compte (3 objets)', pg_temp.ca_signe(:'a4'), 500.00);
SELECT pg_temp.egal('D. phase toujours identique après la nouvelle signature', pg_temp.phase(:'a4'), :'p4');
SELECT pg_temp.egal('D. bandeau levé', public.fabrication_devis_non_signes_lire(:'a4'), '[]'::jsonb);
SELECT pg_temp.egal('D. ancien devis toujours refusé', (SELECT statut_redaction::text FROM public.devis WHERE id=:'d4'), 'refuse');

-- ===== Cas E : ancien circuit (statut historique) =====
SELECT set_config('app.devis_rpc','on',false);
UPDATE public.devis SET statut='facture' WHERE id=:'d5';
SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.egal('E. conséquences : facturé', (public.devis_refus_signe_consequences(:'d5')->'facturation'->>'bloquant')::boolean, true);
SELECT pg_temp.refuse_avec(format('SELECT public.devis_signe_refuser(%L,%L)',:'d5','erreur_saisie'), 'facturé');
SELECT set_config('app.devis_rpc','on',false);
UPDATE public.devis SET statut='signe' WHERE id=:'d5';
SELECT set_config('app.devis_rpc','',false);
SELECT public.devis_signe_refuser(:'d5','erreur_saisie') \gset e_
SELECT pg_temp.egal('E. statut historique revenu à brouillon', (SELECT statut::text||'/'||statut_redaction::text FROM public.devis WHERE id=:'d5'), 'brouillon/refuse');
\echo TOUS LES ESSAIS SONT PASSÉS
