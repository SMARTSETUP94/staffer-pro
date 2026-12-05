-- Essais « numérotation XXXX-YY-RN » sur BASE JETABLE locale uniquement (structure seule, données 100 % fictives).
-- Préalable : docs/propositions/devis-numerotation-a-approuver.sql chargée telle quelle.
\ir donnees-fictives.sql
\set admin '00000000-0000-0000-0000-0000000000a1'
\set c1 '00000000-0000-0000-0000-0000000000c1'
\set k1 '00000000-0000-0000-0000-00000000c111'
\set o1 '00000000-0000-0000-0000-0000000aff71'
\set o2 '00000000-0000-0000-0000-0000000aff72'
\set o3 '00000000-0000-0000-0000-0000000aff73'
\set o4 '00000000-0000-0000-0000-0000000aff74'
\set h1 '00000000-0000-0000-0000-0000000d7201'
CREATE OR REPLACE FUNCTION pg_temp.num(_d uuid) RETURNS text LANGUAGE sql AS $$ SELECT numero FROM public.devis WHERE id=_d $$;
CREATE OR REPLACE FUNCTION pg_temp.suite9() RETURNS int LANGUAGE sql AS $$
  SELECT coalesce(max(code::int),8999)+1 FROM (SELECT numero code FROM public.affaires UNION ALL SELECT code_opportunite FROM public.affaires
    UNION ALL SELECT numero_base FROM public.devis_familles) c WHERE code ~ '^9[0-9]{3}$' $$;
CREATE OR REPLACE FUNCTION pg_temp.nums(_a uuid) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(d.numero, ' ' ORDER BY f.rang, d.revision) FROM public.devis d JOIN public.devis_familles f ON f.id=d.famille_id WHERE d.affaire_id=_a $$;
CREATE OR REPLACE FUNCTION pg_temp.objet(_d uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE l uuid; BEGIN
  PERFORM set_config('app.devis_rpc','on',false);
  INSERT INTO public.devis_lignes(devis_id,type,ordre,libelle,quantite,descriptif_client) VALUES (_d,'objet',1,'Objet fictif',1,'Descriptif fictif') RETURNING id INTO l;
  INSERT INTO public.devis_heures(ligne_id,poste_id,niveau,heures,par_unite,taux_vente) VALUES (l,'00000000-0000-0000-0000-00000000f001','standard',4,true,50);
  PERFORM set_config('app.devis_rpc','',false);
END $$;

SELECT set_config('app.devis_rpc','on',false);
INSERT INTO public.clients(id,nom,nom_normalise) VALUES (:'k1','Client fictif Un','client fictif un');
INSERT INTO public.affaires(id,numero,code_opportunite,nom,phase,statut_opportunite,charge_affaires_id,client_id) VALUES
  (:'o1','9701','9701','Opportunité fictive 71','opportunite','a_faire',:'c1',:'k1'),(:'o2','9702','9702','Opportunité fictive 72','opportunite','a_faire',:'c1',:'k1'),
  (:'o3','9703','9703','Opportunité fictive 73','opportunite','a_faire',:'c1',:'k1'),(:'o4','9704','9704','Opportunité fictive 74','opportunite','a_faire',:'c1',:'k1');
-- Devis principal « d'avant » sur 9702, à l'ancien format (comme les 223 devis principaux existants).
INSERT INTO public.devis(id,affaire_id,numero,libelle,redige_dans_staffing,version,statut_redaction,date_devis,auteur_id,client_id)
  VALUES (:'h1',:'o2','9702-R1','Ancien principal fictif',true,1,'brouillon',current_date,:'admin',:'k1');
SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.objet(:'h1');
SELECT pg_temp.egal('écriture de reprise : famille créée au rang 1', (SELECT f.rang||'/'||f.numero_base FROM public.devis_familles f WHERE f.affaire_id=:'o2'), '1/9702');
SELECT pg_temp.suite9() AS s0 \gset

-- ===== 1. Nouveau devis principal : XXXX-01-R1 ; révision : seul R augmente =====
SELECT pg_temp.moi(:'c1');
SELECT public.devis_creer(:'o1') AS p1 \gset
SELECT pg_temp.egal('nouveau principal', pg_temp.num(:'p1'), '9701-01-R1');
SELECT pg_temp.objet(:'p1');
SELECT public.devis_nouvelle_version(:'p1') AS p2 \gset
SELECT pg_temp.egal('révision du principal', pg_temp.num(:'p2'), '9701-01-R2');
SELECT pg_temp.egal('première note cite le numéro réel', (SELECT count(*) FROM public.opportunite_actions WHERE affaire_id=:'o1' AND texte LIKE '%9701-01-R1%')::int, 1);

-- ===== 2. Trois devis séparés : YY augmente, la suite 9XXX n'est pas touchée =====
SELECT public.devis_creer_separe(:'o1','lot',NULL,'Lot fictif mobilier') AS l1 \gset
SELECT public.devis_creer_separe(:'o1','option',:'p2','Option fictive A') AS oa \gset
SELECT public.devis_creer_separe(:'o1','option',:'p2','Option fictive B') AS ob \gset
SELECT pg_temp.egal('lot', pg_temp.num(:'l1'), '9701-02-R1');
SELECT pg_temp.egal('option A', pg_temp.num(:'oa'), '9701-03-R1');
SELECT pg_temp.egal('option B', pg_temp.num(:'ob'), '9701-04-R1');
SELECT pg_temp.egal('suite des opportunités inchangée', pg_temp.suite9(), :s0);
SELECT pg_temp.egal('note de création', (SELECT count(*) FROM public.opportunite_actions WHERE affaire_id=:'o1' AND texte LIKE 'Devis séparé 9701-03-R1 créé : option du devis 9701-01 —%')::int, 1);
SELECT pg_temp.objet(:'oa');
SELECT public.devis_nouvelle_version(:'oa') AS oa2 \gset
SELECT pg_temp.egal('révision de l''option', pg_temp.num(:'oa2'), '9701-03-R2');
SELECT pg_temp.egal('mention de référence', (SELECT reference_numero FROM public.devis_familles_infos(ARRAY[:'oa2'::uuid])), '9701-01');
SELECT pg_temp.egal('rang lu', (SELECT rang FROM public.devis_numeros_infos(ARRAY[:'oa2'::uuid])), 3);

-- ===== 3. Corbeille : le rang n'est pas redonné =====
SELECT public.devis_supprimer(:'ob');
SELECT public.devis_creer_separe(:'o1','lot',NULL,'Lot fictif éclairage') AS l2 \gset
SELECT pg_temp.egal('après corbeille', pg_temp.num(:'l2'), '9701-05-R1');

-- ===== 4. Ancien principal (9702-R1) : numéro gardé, révisions à l'ancien format, devis séparé au nouveau =====
SELECT public.devis_nouvelle_version(:'h1') AS h2 \gset
SELECT pg_temp.egal('révision d''un ancien principal', pg_temp.num(:'h2'), '9702-R2');
SELECT pg_temp.egal('ancien principal inchangé', pg_temp.num(:'h1'), '9702-R1');
SELECT pg_temp.egal('forme longue d''un ancien principal trouvée', (SELECT string_agg(numero,' ' ORDER BY numero) FROM public.devis_lister_global('9702-01-R2')), '9702-R2');
SELECT public.devis_creer(:'o2') AS h3 \gset
SELECT pg_temp.egal('« nouveau devis » sur une affaire qui a déjà son principal', pg_temp.num(:'h3'), '9702-R3');
SELECT public.devis_creer_separe(:'o2','option',:'h3','Option fictive C') AS oc \gset
SELECT pg_temp.egal('séparé d''un ancien principal', pg_temp.num(:'oc'), '9702-02-R1');
SELECT public.devis_creer_separe(:'o2','lot',NULL,'Lot fictif transport') AS l3 \gset
SELECT pg_temp.egal('lot', pg_temp.num(:'l3'), '9702-03-R1');

-- ===== 5. Affaire renumérotée à la signature : le séparé suivant prend le numéro actuel, les existants ne bougent pas =====
SELECT pg_temp.moi(:'admin');
SELECT set_config('app.devis_rpc','on',false);
UPDATE public.affaires SET numero='6971', phase='signe', statut='en_cours' WHERE id=:'o1';
SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.egal('numéros existants inchangés après signature', pg_temp.nums(:'o1'), '9701-01-R1 9701-01-R2 9701-02-R1 9701-03-R1 9701-03-R2 9701-04-R1 9701-05-R1');
SELECT public.devis_creer_separe(:'o1','lot',:'p2','Lot fictif après signature') AS l4 \gset
SELECT pg_temp.egal('séparé après signature', pg_temp.num(:'l4'), '6971-06-R1');
SELECT pg_temp.egal('lien vers le devis d''origine', (SELECT reference_numero FROM public.devis_familles_infos(ARRAY[:'l4'::uuid])), '9701-01');
SELECT pg_temp.egal('suite des opportunités toujours inchangée', pg_temp.suite9(), :s0);

-- ===== 6. Déplacement : numéro de l'affaire d'arrivée + rang suivant, ancien numéro en trace =====
SELECT pg_temp.moi(:'c1');
-- 6a. un lot seul (brouillon) de 9702 vers 9703 (affaire sans devis)
SELECT public.devis_deplacer(:'l3',:'o3','erreur_rattachement') AS r1 \gset
SELECT pg_temp.egal('lot déplacé', pg_temp.num(:'l3'), '9703-01-R1');
SELECT pg_temp.egal('ancien numéro gardé', (SELECT anciens_numeros::text FROM public.devis WHERE id=:'l3'), '{9702-03-R1}');
SELECT pg_temp.egal('retour de la fonction', (:'r1'::jsonb->>'ancien_numero')||' → '||(:'r1'::jsonb->>'numero'), '9702-03-R1 → 9703-01-R1');
SELECT pg_temp.egal('journal du déplacement', (SELECT consequences->'numeros'->0->>'nouveau' FROM public.devis_deplacements_journal WHERE devis_id=:'l3'), '9703-01-R1');
SELECT pg_temp.egal('note à l''origine', (SELECT count(*) FROM public.opportunite_actions WHERE affaire_id=:'o2' AND texte LIKE 'Devis 9702-03-R1 déplacé vers l''affaire 9703 %où il porte le numéro 9703-01-R1%')::int, 1);
SELECT pg_temp.egal('note à l''arrivée', (SELECT count(*) FROM public.opportunite_actions WHERE affaire_id=:'o3' AND texte LIKE 'Devis 9703-01-R1 (anciennement 9702-03-R1) reçu depuis l''affaire 9702 %')::int, 1);
-- 6b. le rang 3 quitté par 9702 n'est pas redonné
SELECT public.devis_creer_separe(:'o2','lot',NULL,'Lot fictif régie') AS l5 \gset
SELECT pg_temp.egal('rang quitté jamais redonné', pg_temp.num(:'l5'), '9702-04-R1');
-- 6c. Une famille qui contient une révision « remplacée » : refusée par le garde-fou « Devis remplacé : lecture seule » tant que la
--     correction docs/propositions/devis-deplacer-revise-a-approuver.sql n'est pas chargée (l'essai met alors les deux anciennes
--     révisions à « refusé » pour la suite) ; avec la correction, la famille se déplace telle quelle.
SELECT (pg_get_functiondef('public.guard_devis_staffing_direct_write'::regproc) LIKE '%app.devis_deplacement%') AS corrige \gset
\if :corrige
\else
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'h3',:'o3','regroupement'), 'Devis remplacé : lecture seule');
SELECT pg_temp.egal('refus sans effet', pg_temp.nums(:'o2'), '9702-R1 9702-R2 9702-R3 9702-02-R1 9702-04-R1');
SET session_replication_role = replica;
UPDATE public.devis SET statut_redaction='refuse' WHERE id IN (:'h1',:'h2');
SET session_replication_role = DEFAULT;
\endif
-- un principal avec ses 3 révisions et son option, vers 9703 qui a déjà un devis
SELECT public.devis_deplacer(:'h3',:'o3','regroupement') AS r2 \gset
SELECT pg_temp.egal('famille entière renumérotée', pg_temp.nums(:'o3'), '9703-01-R1 9703-02-R1 9703-02-R2 9703-02-R3 9703-03-R1');
SELECT pg_temp.egal('anciens numéros de la famille', (SELECT string_agg(anciens_numeros[1], ' ' ORDER BY numero) FROM public.devis WHERE affaire_id=:'o3' AND numero LIKE '9703-02-%'), '9702-R1 9702-R2 9702-R3');
SELECT pg_temp.egal('option suivie', (SELECT anciens_numeros::text FROM public.devis WHERE id=:'oc'), '{9702-02-R1}');
SELECT pg_temp.egal('reste à l''origine', pg_temp.nums(:'o2'), '9702-04-R1');
SELECT pg_temp.egal('référence de l''option suivie', (SELECT reference_numero FROM public.devis_familles_infos(ARRAY[:'oc'::uuid])), '9703-02');
-- 6d. second déplacement du même lot : les deux anciens numéros restent
SELECT public.devis_deplacer(:'l3',:'o4','autre','Essai fictif de second déplacement') AS r3 \gset
SELECT pg_temp.egal('second déplacement', pg_temp.num(:'l3')||' '||(SELECT anciens_numeros::text FROM public.devis WHERE id=:'l3'), '9704-01-R1 {9702-03-R1,9703-01-R1}');
-- 6e. nouveau principal sur une affaire dont le rang 1 est parti : rang suivant, jamais 01 une seconde fois
SELECT public.devis_creer(:'o3') AS n3 \gset
SELECT pg_temp.egal('« nouveau devis » rejoint le principal arrivé', pg_temp.num(:'n3'), '9703-02-R4');

-- ===== 7. Recherche par ancien numéro, droits =====
SELECT pg_temp.moi(:'admin');
SELECT pg_temp.egal('recherche par ancien numéro', (SELECT string_agg(numero,' ' ORDER BY numero) FROM public.devis_lister_global('9702-r2')), '9703-02-R2');
SELECT pg_temp.egal('recherche par premier ancien numéro', (SELECT string_agg(numero,' ' ORDER BY numero) FROM public.devis_lister_global('9702-03-R1')), '9704-01-R1');
SELECT pg_temp.egal('recherche par numéro actuel', (SELECT count(*) FROM public.devis_lister_global('9703-02-R4'))::int, 1);
SELECT pg_temp.egal('forme courte d''un nouveau principal', (SELECT string_agg(numero,' ' ORDER BY numero) FROM public.devis_lister_global('9701-R2')), '9701-01-R2');
SELECT pg_temp.moi(NULL);
SELECT pg_temp.egal('sans compte : rien', (SELECT count(*) FROM public.devis_numeros_infos(ARRAY[:'l3'::uuid]))::int, 0);
SELECT pg_temp.egal('fonctions internes fermées', has_function_privilege('authenticated','public.devis_rang_suivant_interne(uuid)','execute')::text||has_function_privilege('anon','public.devis_numeros_infos(uuid[])','execute')::text||has_table_privilege('authenticated','public.devis_rangs','select')::text, 'falsefalsefalse');
SELECT pg_temp.egal('ancienne attribution 9XXX retirée', (SELECT count(*) FROM pg_proc WHERE proname='devis_numero_separe_interne')::int, 0);

-- ===== 8. Rang à deux chiffres, trois au-delà de 99 =====
SELECT pg_temp.moi(:'c1');
SELECT public.devis_creer(:'o4') AS q1 \gset
SELECT pg_temp.egal('principal créé après un lot arrivé', pg_temp.num(:'q1'), '9704-02-R1');
SELECT set_config('app.devis_rpc','on',false);
UPDATE public.devis_rangs SET dernier_rang=9 WHERE affaire_id=:'o4';
SELECT public.devis_creer_separe(:'o4','lot',NULL,'Lot fictif dix') AS q10 \gset
SELECT pg_temp.egal('rang 10', pg_temp.num(:'q10'), '9704-10-R1');
UPDATE public.devis_rangs SET dernier_rang=99 WHERE affaire_id=:'o4';
SELECT public.devis_creer_separe(:'o4','lot',NULL,'Lot fictif cent') AS q100 \gset
SELECT pg_temp.egal('rang 100', pg_temp.num(:'q100'), '9704-100-R1');
SELECT public.devis_nouvelle_version(:'q100') AS q100b \gset
SELECT pg_temp.egal('révision au rang 100', pg_temp.num(:'q100b'), '9704-100-R2');

-- ===== 9. Unicités =====
SELECT pg_temp.refuse_avec(format('UPDATE public.devis_familles SET rang=2 WHERE affaire_id=%L AND rang=10',:'o4'), 'devis_familles_affaire_rang_key');
SELECT pg_temp.refuse_avec(format('UPDATE public.devis SET revision=1 WHERE id=%L',:'q100b'), 'devis_famille_revision_uq');
SELECT pg_temp.refuse_avec(format('UPDATE public.devis_familles SET rang=NULL WHERE affaire_id=%L AND rang=10',:'o4'), 'devis_familles_rang_check');
SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.egal('numéro = base + révision partout', (SELECT count(*) FROM public.devis d JOIN public.devis_familles f ON f.id=d.famille_id WHERE d.numero<>f.numero_base||'-R'||d.revision AND d.numero NOT LIKE 'DS-FICTIF%')::int, 0);
\echo FIN numerotation-jetable
