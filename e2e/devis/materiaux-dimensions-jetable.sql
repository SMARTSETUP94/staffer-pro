-- Essais « dimensions des matériaux de devis » sur BASE JETABLE locale uniquement (structure seule, données 100 % fictives).
-- La proposition est chargée AU MILIEU du script, après la création de lignes « à l'ancienne » (ajout humain, remplissage de Claude journalisé),
-- pour contrôler la reprise : dimensions reprises, lignes de Claude repérées, aucun prix / quantité / coefficient / désignation / date modifié.
\ir donnees-fictives.sql
\set admin '00000000-0000-0000-0000-0000000000a1'
\set c1 '00000000-0000-0000-0000-0000000000c1'
\set c2 '00000000-0000-0000-0000-0000000000c2'
\set e1 '00000000-0000-0000-0000-0000000000e9'
\set a9 '00000000-0000-0000-0000-0000000aff09'
\set k1 '00000000-0000-0000-0000-00000000c111'
\set dB '00000000-0000-0000-0000-0000000d0901'
\set dS '00000000-0000-0000-0000-0000000d0902'
\set f1 '00000000-0000-0000-0000-0000000f0001'
\set f2 '00000000-0000-0000-0000-0000000f0002'
\set p12 '00000000-0000-0000-0000-00000000a012'
\set p19 '00000000-0000-0000-0000-00000000a019'
\set p19b '00000000-0000-0000-0000-00000000b019'
\set p30 '00000000-0000-0000-0000-00000000a030'
\set px '00000000-0000-0000-0000-00000000a0ff'
\set pautre '00000000-0000-0000-0000-00000000a119'
\set t27 '00000000-0000-0000-0000-00000000a027'
\set t40 '00000000-0000-0000-0000-00000000a040'
\set colle '00000000-0000-0000-0000-00000000a0c0'
CREATE OR REPLACE FUNCTION pg_temp.devis_fictif(_id uuid, _a uuid, _numero text, _v int) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE l uuid;
BEGIN
  PERFORM set_config('app.devis_rpc','on',false);
  INSERT INTO public.devis(id,affaire_id,numero,libelle,redige_dans_staffing,version,statut_redaction,date_devis,auteur_id,client_id,cree_par_mcp,montant_ht)
  VALUES (_id,_a,_numero,'Devis fictif',true,_v,'brouillon',current_date,'00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000c111',true,200);
  INSERT INTO public.devis_lignes(devis_id,type,ordre,libelle,quantite,descriptif_client) VALUES (_id,'objet',1,'Comptoir fictif',1,'Descriptif fictif') RETURNING id INTO l;
  INSERT INTO public.devis_heures(ligne_id,poste_id,niveau,heures,par_unite,taux_vente) VALUES (l,'00000000-0000-0000-0000-00000000f001','standard',4,true,50);
  PERFORM set_config('app.devis_rpc','',false);
  RETURN l;
END $$;
-- Un appel de Claude confirmé : contexte du connecteur + ligne de journal « exécuté » + remplissage, dans la même transaction (comme l'application).
CREATE OR REPLACE FUNCTION pg_temp.claude(_devis uuid, _p jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r jsonb;
BEGIN
  INSERT INTO public.mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES (txid_current(),'devis_remplir',auth.uid(),'client-fictif') ON CONFLICT DO NOTHING;
  r := public.devis_mcp_appliquer('devis_remplir', _p || jsonb_build_object('devis_id',_devis,'mode','conversation'), '00000000-0000-0000-0000-0000000aff09');
  INSERT INTO public.devis_mcp_journal(devis_id,affaire_id,outil,mode,statut,auteur,client_id) VALUES (_devis,'00000000-0000-0000-0000-0000000aff09','devis_remplir','conversation','execute',auth.uid(),'client-fictif');
  RETURN r;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.mat(_ligne uuid, _materiau jsonb) RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('lignes', jsonb_build_array(jsonb_build_object('ligne_id',_ligne,'materiaux',jsonb_build_array(_materiau)))) $$;
-- Ce qui ne doit jamais bouger : lignes matériaux (hors nouvelles colonnes), dates de modification et net HT de chaque devis.
CREATE OR REPLACE FUNCTION pg_temp.empreinte() RETURNS text LANGUAGE sql AS $$
  SELECT md5((SELECT string_agg(concat_ws('|',m.id,m.ligne_id,m.materiau_id,m.designation,m.fournisseur,m.ref,m.unite,m.quantite,m.prix_achat,m.coefficient,m.date_tarif,m.ordre,m.supprime_le,m.created_at), ';' ORDER BY m.id) FROM public.devis_materiaux m)
    || (SELECT string_agg(concat_ws('|',d.id,d.updated_at,d.modifie_par_humain_le,d.note_mcp,d.statut_redaction,public.devis_calculer_interne(d.id)->>'net_ht'), ';' ORDER BY d.id) FROM public.devis d)) $$;
-- État d'une ligne matériau : désignation | épaisseur×longueur×largeur | Claude | à vérifier | vérifiée
CREATE OR REPLACE FUNCTION pg_temp.etat(_id uuid) RETURNS text LANGUAGE plpgsql AS $$ BEGIN RETURN (
  SELECT concat_ws(' | ', designation, coalesce(epaisseur_mm::text,'-')||'/'||coalesce(longueur_mm::text,'-')||'/'||coalesce(largeur_mm::text,'-'),
    CASE WHEN ajoute_par_mcp THEN 'claude' ELSE 'humain' END, CASE WHEN epaisseur_supposee THEN 'a_verifier' ELSE 'ok' END, CASE WHEN epaisseur_verifiee_le IS NULL THEN 'non_verifiee' ELSE 'verifiee' END)
  FROM public.devis_materiaux WHERE id=_id); END $$;
CREATE OR REPLACE FUNCTION pg_temp.dernier(_ligne uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM public.devis_materiaux WHERE ligne_id=_ligne AND supprime_le IS NULL ORDER BY ordre DESC, created_at DESC LIMIT 1 $$;
CREATE OR REPLACE FUNCTION pg_temp.nb(_ligne uuid) RETURNS int LANGUAGE sql AS $$ SELECT count(*)::int FROM public.devis_materiaux WHERE ligne_id=_ligne AND supprime_le IS NULL $$;

SELECT set_config('app.devis_rpc','on',false);
INSERT INTO auth.users(id,email) VALUES (:'e1','sansdroit@exemple.test');
INSERT INTO public.profiles(id,email,full_name) VALUES (:'e1','sansdroit@exemple.test','Élie Sansdroit');
INSERT INTO public.user_roles(user_id,role) VALUES (:'e1','employe');
INSERT INTO public.clients(id,nom,nom_normalise,email,adresse,code_postal,ville) VALUES (:'k1','Client fictif Un','client fictif un','client@exemple.test','1 rue Fictive','75000','Paris');
INSERT INTO public.affaires(id,numero,code_opportunite,nom,phase,statut_opportunite,charge_affaires_id,client_id) VALUES
  (:'a9','9909','9909','Opportunité fictive 9','opportunite','a_faire',:'c1',:'k1');
INSERT INTO public.feature_flags(flag_key,enabled_globally) VALUES ('mcp_v1',true),('mcp_v2_write',true),('devis_staffing_v1',true) ON CONFLICT (flag_key) DO UPDATE SET enabled_globally=true;
INSERT INTO public.mcp_connections(user_id,client_id,client_name,redirect_uri) VALUES (:'c1','client-fictif','Client fictif','https://claude.ai/api/mcp/auth_callback');
INSERT INTO public.fournisseurs_tarifs(id,slug,nom) VALUES (:'f1','fournisseur-fictif-un','Fournisseur fictif Un'),(:'f2','fournisseur-fictif-deux','Fournisseur fictif Deux');
-- Catalogue fictif : « Panneau fictif 2800×2070 » en 12, 19 (deux fournisseurs, écritures différentes du même nom) et 30 mm, plus un article sans épaisseur ;
-- le même panneau dans un autre format n'existe qu'en 19 mm ; « Tasseau fictif » n'a qu'une épaisseur active (la 40 mm est désactivée) ; « Colle fictive » sans dimension.
INSERT INTO public.materiaux_catalogue(id,fournisseur_id,produit,ref,format_texte,longueur_mm,largeur_mm,epaisseur_mm,unite,prix_achat_net,date_tarif,actif,type_prix) VALUES
  (:'p12',:'f1','Panneau fictif','PF-12','2800×2070',2800,2070,12,'m²',10,'2026-01-01',true,'reference'),
  (:'p19',:'f1','Panneau fictif','PF-19','2800×2070',2800,2070,19,'m²',15,'2026-01-01',true,'reference'),
  (:'p19b',:'f2','PANNEAU FICTIF','X-19','2800x2070',2800,2070,19,'m²',16,'2026-01-01',true,'reference'),
  (:'p30',:'f1','Panneau fictif','PF-30','2800×2070',2800,2070,30,'m²',22,'2026-01-01',true,'reference'),
  (:'px',:'f2','Panneau fictif','X-??','2800×2070',2800,2070,NULL,'m²',14,'2026-01-01',true,'reference'),
  (:'pautre',:'f1','Panneau fictif','PF-19-P','2440×1220',2440,1220,19,'m²',15,'2026-01-01',true,'reference'),
  (:'t27',:'f1','Tasseau fictif','TF-27','27×27',2400,NULL,27,'ml',2,'2026-01-01',true,'reference'),
  (:'t40',:'f1','Tasseau fictif','TF-40','27×27',2400,NULL,40,'ml',3,'2026-01-01',false,'reference'),
  (:'colle',:'f1','Colle fictive','CF-1',NULL,NULL,NULL,NULL,'u',5,'2026-01-01',true,'reference');
SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.devis_fictif(:'dB',:'a9','9909-R1',1) AS lb \gset
SELECT pg_temp.devis_fictif(:'dS',:'a9','9909-R2',2) AS ls \gset

-- ===================== AVANT la proposition : lignes créées avec les fonctions actuelles =====================
SELECT pg_temp.moi(:'c1');
SELECT public.devis_materiau_enregistrer(:'lb', jsonb_build_object('materiau_id',:'p19','quantite',3)) AS h19 \gset
SELECT pg_temp.moi(:'c1','client-fictif');
SELECT pg_temp.claude(:'dB', pg_temp.mat(:'lb', jsonb_build_object('materiau_id',:'p19','quantite',2))) \gset x_
SELECT pg_temp.dernier(:'lb') AS c19 \gset
SELECT pg_temp.claude(:'dB', pg_temp.mat(:'lb', jsonb_build_object('materiau_id',:'t27','quantite',4))) \gset x_
SELECT pg_temp.dernier(:'lb') AS ct \gset
SELECT pg_temp.claude(:'dB', pg_temp.mat(:'lb', jsonb_build_object('designation','Vis fictives','quantite',10,'prix_achat',1))) \gset x_
SELECT pg_temp.dernier(:'lb') AS chc \gset
SELECT pg_temp.claude(:'dS', pg_temp.mat(:'ls', jsonb_build_object('materiau_id',:'p12','quantite',5))) \gset x_
SELECT pg_temp.dernier(:'ls') AS s12 \gset
SELECT pg_temp.moi(NULL);
SELECT set_config('app.devis_rpc','on',false);
UPDATE public.devis SET statut_redaction='transfere', date_envoi=current_date WHERE id=:'dS';   -- devis déjà envoyé
SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.egal('0. avant : désignation actuelle sans épaisseur', (SELECT designation FROM public.devis_materiaux WHERE id=:'h19'), 'Panneau fictif — 2800×2070');
SELECT pg_temp.empreinte() AS emp_avant \gset
SELECT (public.devis_calculer_interne(:'dB')->>'net_ht') AS net_avant \gset

-- ===================== La proposition, telle quelle (sans utilisateur connecté, comme une migration) =====================
BEGIN;
\ir ../../docs/propositions/devis-materiaux-dimensions-a-approuver.sql
COMMIT;

-- ===================== 0. Reprise =====================
SELECT pg_temp.egal('0. reprise : prix, quantités, coefficients, désignations, dates de modification et net HT inchangés', pg_temp.empreinte(), :'emp_avant');
SELECT pg_temp.egal('0. ligne humaine : dimensions reprises, désignation non réécrite, pas de pastille', pg_temp.etat(:'h19'), 'Panneau fictif — 2800×2070 | 19/2800/2070 | humain | ok | non_verifiee');
SELECT pg_temp.egal('0. ligne de Claude, brouillon, produit en plusieurs épaisseurs : pastille', pg_temp.etat(:'c19'), 'Panneau fictif — 2800×2070 | 19/2800/2070 | claude | a_verifier | non_verifiee');
SELECT pg_temp.egal('0. ligne de Claude, produit à épaisseur unique : pas de pastille', pg_temp.etat(:'ct'), 'Tasseau fictif — 27×27 | 27/2400/- | claude | ok | non_verifiee');
SELECT pg_temp.egal('0. ligne de Claude hors catalogue : repérée, sans dimension ni pastille', pg_temp.etat(:'chc'), 'Vis fictives | -/-/- | claude | ok | non_verifiee');
SELECT pg_temp.egal('0. ligne de Claude dans un devis déjà envoyé : repérée, sans pastille', pg_temp.etat(:'s12'), 'Panneau fictif — 2800×2070 | 12/2800/2070 | claude | ok | non_verifiee');
SELECT pg_temp.egal('0. déclencheurs de devis tous actifs', (SELECT count(*)::int FROM pg_trigger t WHERE t.tgrelid IN ('public.devis_materiaux'::regclass,'public.devis'::regclass) AND NOT t.tgisinternal AND t.tgenabled<>'O'), 0);
SELECT pg_temp.egal('0. écriture des millimètres', public.materiaux_mm_texte(19.0)||' '||public.materiaux_mm_texte(0.80)||' '||public.materiaux_mm_texte(12.5), '19 0,8 12,5');

-- ===================== 1. Ajouts par une personne (éditeur) =====================
SELECT pg_temp.moi(:'c1');
SELECT public.devis_materiau_enregistrer(:'lb', jsonb_build_object('materiau_id',:'p19','quantite',1)) AS n19 \gset
SELECT pg_temp.egal('1. personne : aucun refus, désignation avec l''épaisseur, dimensions copiées', pg_temp.etat(:'n19'), 'Panneau fictif 19 mm — 2800×2070 | 19/2800/2070 | humain | ok | non_verifiee');
SELECT pg_temp.egal('1. personne : prix, coefficient, unité, fournisseur et réf. comme avant', (SELECT concat_ws('|',prix_achat,coefficient,unite,fournisseur,ref,date_tarif,quantite::int) FROM public.devis_materiaux WHERE id=:'n19'),
                                                                                           (SELECT concat_ws('|',prix_achat,coefficient,unite,fournisseur,ref,date_tarif,1) FROM public.devis_materiaux WHERE id=:'h19'));
SELECT public.devis_materiau_enregistrer(:'lb', jsonb_build_object('materiau_id',:'t27','quantite',1)) AS nt \gset
SELECT pg_temp.egal('1. produit à épaisseur unique : désignation inchangée', pg_temp.etat(:'nt'), 'Tasseau fictif — 27×27 | 27/2400/- | humain | ok | non_verifiee');
SELECT public.devis_materiau_enregistrer(:'lb', jsonb_build_object('materiau_id',:'pautre','quantite',1)) AS na \gset
SELECT pg_temp.egal('1. même produit, autre format vendu en une seule épaisseur : désignation inchangée', pg_temp.etat(:'na'), 'Panneau fictif — 2440×1220 | 19/2440/1220 | humain | ok | non_verifiee');
SELECT public.devis_materiau_enregistrer(:'lb', jsonb_build_object('materiau_id',:'colle','quantite',1)) AS nc \gset
SELECT pg_temp.egal('1. article sans dimension', pg_temp.etat(:'nc'), 'Colle fictive | -/-/- | humain | ok | non_verifiee');
SELECT public.devis_materiau_enregistrer(:'lb', jsonb_build_object('designation','Quincaillerie fictive','quantite',2,'prix_achat',3)) AS nh \gset
SELECT pg_temp.egal('1. hors catalogue', pg_temp.etat(:'nh'), 'Quincaillerie fictive | -/-/- | humain | ok | non_verifiee');
SELECT public.devis_materiau_enregistrer(:'lb', jsonb_build_object('id',:'n19','quantite',7));
SELECT pg_temp.egal('1. modifier la quantité ne touche ni désignation ni dimensions', pg_temp.etat(:'n19')||' q='||(SELECT trim_scale(quantite) FROM public.devis_materiaux WHERE id=:'n19'), 'Panneau fictif 19 mm — 2800×2070 | 19/2800/2070 | humain | ok | non_verifiee q=7');

-- ===================== 2. Remplissage par Claude =====================
SELECT pg_temp.moi(:'c1','client-fictif');
SELECT pg_temp.nb(:'lb') AS nb0 \gset
SELECT note_mcp IS NULL AS note_vide FROM public.devis WHERE id=:'dB' \gset
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.claude(%L, pg_temp.mat(%L, %L::jsonb))', :'dB', :'lb', jsonb_build_object('materiau_id',:'p19','quantite',1)::text), 'Panneau fictif 2800×2070 existe en 12, 19, 30 mm : précise l''épaisseur attendue');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.claude(%L, pg_temp.mat(%L, %L::jsonb))', :'dB', :'lb', jsonb_build_object('materiau_id',:'p19','quantite',1,'epaisseur_mm',12)::text), 'fait 19 mm, tu as demandé 12 mm');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.claude(%L, pg_temp.mat(%L, %L::jsonb))', :'dB', :'lb', jsonb_build_object('materiau_id',:'t27','quantite',1,'epaisseur_mm',30)::text), 'fait 27 mm, tu as demandé 30 mm');
SELECT pg_temp.egal('2. refus : rien n''a été écrit', pg_temp.nb(:'lb'), :nb0);
SELECT pg_temp.claude(:'dB', pg_temp.mat(:'lb', jsonb_build_object('materiau_id',:'p19','quantite',1,'epaisseur_mm',19))) \gset x_
SELECT pg_temp.egal('2. épaisseur donnée et conforme : ligne de Claude sans pastille', pg_temp.etat(pg_temp.dernier(:'lb')), 'Panneau fictif 19 mm — 2800×2070 | 19/2800/2070 | claude | ok | non_verifiee');
SELECT pg_temp.egal('2. épaisseur confirmée : rien n''est ajouté à la note', (SELECT note_mcp IS NULL FROM public.devis WHERE id=:'dB'), :'note_vide'::boolean);
SELECT pg_temp.claude(:'dB', pg_temp.mat(:'lb', jsonb_build_object('materiau_id',:'p12','quantite',1,'epaisseur_mm',12,'epaisseur_supposee',true))) \gset x_
SELECT pg_temp.dernier(:'lb') AS sup12 \gset
SELECT pg_temp.egal('2. épaisseur supposée : pastille', pg_temp.etat(:'sup12'), 'Panneau fictif 12 mm — 2800×2070 | 12/2800/2070 | claude | a_verifier | non_verifiee');
SELECT pg_temp.egal('2. épaisseur supposée : phrase ajoutée à la note', (SELECT note_mcp FROM public.devis WHERE id=:'dB'), 'Épaisseur supposée : Panneau fictif 12 mm — 2800×2070 (objet « Comptoir fictif »)');
SELECT pg_temp.claude(:'dB', pg_temp.mat(:'lb', jsonb_build_object('materiau_id',:'t27','quantite',1))) \gset x_
SELECT pg_temp.egal('2. produit à épaisseur unique : épaisseur non exigée', pg_temp.etat(pg_temp.dernier(:'lb')), 'Tasseau fictif — 27×27 | 27/2400/- | claude | ok | non_verifiee');
SELECT pg_temp.claude(:'dB', pg_temp.mat(:'lb', jsonb_build_object('materiau_id',:'t27','quantite',1,'epaisseur_supposee',true))) \gset x_
SELECT pg_temp.egal('2. « supposée » sur un produit à épaisseur unique : pas de pastille', pg_temp.etat(pg_temp.dernier(:'lb')), 'Tasseau fictif — 27×27 | 27/2400/- | claude | ok | non_verifiee');
SELECT pg_temp.claude(:'dB', pg_temp.mat(:'lb', jsonb_build_object('materiau_id',:'px','quantite',1,'epaisseur_mm',19))) \gset x_
SELECT pg_temp.egal('2. article sans épaisseur au catalogue, produit en plusieurs épaisseurs : accepté avec pastille', pg_temp.etat(pg_temp.dernier(:'lb')), 'Panneau fictif — 2800×2070 | -/2800/2070 | claude | a_verifier | non_verifiee');
SELECT pg_temp.claude(:'dB', pg_temp.mat(:'lb', jsonb_build_object('materiau_id',:'colle','quantite',1))) \gset x_
SELECT pg_temp.egal('2. article sans dimension : accepté', pg_temp.etat(pg_temp.dernier(:'lb')), 'Colle fictive | -/-/- | claude | ok | non_verifiee');
SELECT pg_temp.claude(:'dB', pg_temp.mat(:'lb', jsonb_build_object('designation','Charnières fictives','quantite',2,'prix_achat',4))) \gset x_
SELECT pg_temp.egal('2. hors catalogue par Claude : repérée', pg_temp.etat(pg_temp.dernier(:'lb')), 'Charnières fictives | -/-/- | claude | ok | non_verifiee');
-- Remplacement d'un matériau (modification avec un autre materiau_id)
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.claude(%L, %L::jsonb)', :'dB', jsonb_build_object('modifications', jsonb_build_array(jsonb_build_object('cible','materiau','id',:'c19','champs',jsonb_build_object('materiau_id',:'p30'))))::text), 'existe en 12, 19, 30 mm');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.claude(%L, %L::jsonb)', :'dB', jsonb_build_object('modifications', jsonb_build_array(jsonb_build_object('cible','materiau','id',:'c19','champs',jsonb_build_object('materiau_id',:'p30','epaisseur_mm',19))))::text), 'fait 30 mm, tu as demandé 19 mm');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.claude(%L, %L::jsonb)', :'dB', jsonb_build_object('modifications', jsonb_build_array(jsonb_build_object('cible','materiau','id',:'c19','champs',jsonb_build_object('quantite',9,'epaisseur_mm',19))))::text), 'changement de materiau_id');
SELECT pg_temp.egal('2. remplacement refusé : ligne d''origine intacte', (SELECT (supprime_le IS NULL)::text||' '||trim_scale(quantite) FROM public.devis_materiaux WHERE id=:'c19'), 'true 2');
SELECT pg_temp.claude(:'dB', jsonb_build_object('modifications', jsonb_build_array(jsonb_build_object('cible','materiau','id',:'c19','champs',jsonb_build_object('materiau_id',:'p30','epaisseur_mm',30))))) \gset x_
SELECT pg_temp.egal('2. remplacement : ancienne ligne à la corbeille', (SELECT supprime_le IS NOT NULL FROM public.devis_materiaux WHERE id=:'c19'), true);
SELECT pg_temp.egal('2. remplacement : nouvelle ligne en 30 mm, quantité et place reprises', (SELECT pg_temp.etat(m.id)||' q='||trim_scale(m.quantite)||' o='||m.ordre FROM public.devis_materiaux m WHERE m.ligne_id=:'lb' AND m.materiau_id=:'p30' AND m.supprime_le IS NULL),
  'Panneau fictif 30 mm — 2800×2070 | 30/2800/2070 | claude | ok | non_verifiee q=2 o='||(SELECT ordre FROM public.devis_materiaux WHERE id=:'c19'));
SELECT pg_temp.claude(:'dB', jsonb_build_object('modifications', jsonb_build_array(jsonb_build_object('cible','materiau','id',:'ct','champs',jsonb_build_object('quantite',6))))) \gset x_
SELECT pg_temp.egal('2. modifier une quantité reste possible sans épaisseur', (SELECT quantite FROM public.devis_materiaux WHERE id=:'ct'), 6::numeric);
-- Aperçu (simulation annulée) : le refus arrive avant toute confirmation et rien n'est écrit
SELECT pg_temp.nb(:'lb') AS nb1 \gset
SELECT note_mcp AS note1 FROM public.devis WHERE id=:'dB' \gset
SELECT pg_temp.egal('2. article sans épaisseur : phrase dédiée ajoutée à la suite de la note', (:'note1' LIKE 'Épaisseur supposée : Panneau fictif 12 mm — 2800×2070 (objet « Comptoir fictif »)%Épaisseur absente du catalogue, à vérifier : Panneau fictif — 2800×2070 (objet « Comptoir fictif »)'), true);
SELECT pg_temp.egal('2. aperçu : refus renvoyé dès la simulation', (public.devis_mcp_simuler('devis_remplir', pg_temp.mat(:'lb', jsonb_build_object('materiau_id',:'p19','quantite',1)) || jsonb_build_object('devis_id',:'dB','mode','conversation'), :'a9')->>'error') LIKE '%existe en 12, 19, 30 mm%', true);
SELECT pg_temp.egal('2. aperçu accepté : rien n''est écrit, ni ligne ni note', (public.devis_mcp_simuler('devis_remplir', pg_temp.mat(:'lb', jsonb_build_object('materiau_id',:'p19','quantite',1,'epaisseur_mm',19,'epaisseur_supposee',true)) || jsonb_build_object('devis_id',:'dB','mode','conversation'), :'a9') ? 'apres')::text
  ||' '||pg_temp.nb(:'lb')||' '||(SELECT note_mcp FROM public.devis WHERE id=:'dB'), 'true '||:nb1||' '||:'note1');

-- ===================== 3. Bouton « Vérifié » =====================
SELECT pg_temp.refuse_avec(format('SELECT public.devis_materiau_epaisseur_verifier(%L)', :'sup12'), 'Écriture OAuth uniquement via confirmation MCP');   -- jeton du connecteur
SELECT pg_temp.moi(:'e1');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_materiau_epaisseur_verifier(%L)', :'sup12'), 'Droits insuffisants');                              -- compte sans droit de rédiger les devis
SELECT pg_temp.moi(:'c1');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_materiau_epaisseur_verifier(%L)', :'s12'), 'Devis verrouillé');                                       -- devis déjà envoyé
SELECT public.devis_materiau_epaisseur_verifier(:'sup12');
SELECT pg_temp.egal('3. « Vérifié » : date et auteur enregistrés', (SELECT pg_temp.etat(id)||' par '||epaisseur_verifiee_par FROM public.devis_materiaux WHERE id=:'sup12'),
  'Panneau fictif 12 mm — 2800×2070 | 12/2800/2070 | claude | a_verifier | verifiee par '||:'c1');
SELECT pg_temp.egal('3. « Vérifié » : prix, quantité, coefficient inchangés', (SELECT concat_ws('|',trim_scale(quantite),trim_scale(prix_achat),coefficient) FROM public.devis_materiaux WHERE id=:'sup12'), '1|10|'||(SELECT coefficient FROM public.devis_materiaux WHERE id=:'h19'));

-- ===================== 4. Copies, nouvelle version, mise à jour de prix =====================
SELECT public.devis_nouvelle_version(:'dS') AS dv \gset
SELECT pg_temp.egal('4. nouvelle version d''un devis envoyé : dimensions et origine copiées, toujours sans pastille',
  (SELECT pg_temp.etat(m.id) FROM public.devis_materiaux m JOIN public.devis_lignes l ON l.id=m.ligne_id WHERE l.devis_id=:'dv'), 'Panneau fictif — 2800×2070 | 12/2800/2070 | claude | ok | non_verifiee');
SELECT pg_temp.moi(NULL);
SELECT set_config('app.devis_rpc','on',false);
INSERT INTO public.devis(id,affaire_id,numero,libelle,redige_dans_staffing,version,statut_redaction,date_devis,auteur_id,client_id) VALUES ('00000000-0000-0000-0000-0000000d0977',:'a9','9909-COPIE',  'Copie fictive',true,7,'brouillon',current_date,:'admin',:'k1');
SELECT public.devis_copier_sous_arbre(:'dB','00000000-0000-0000-0000-0000000d0977',NULL,NULL,false);
SELECT pg_temp.egal('4. copie d''un brouillon : pastille, vérification et dimensions suivent la ligne', (SELECT string_agg(pg_temp.etat(m.id), ' ; ' ORDER BY m.ordre) FROM public.devis_materiaux m JOIN public.devis_lignes l ON l.id=m.ligne_id WHERE l.devis_id='00000000-0000-0000-0000-0000000d0977' AND m.materiau_id IN (:'p12',:'px')),
  'Panneau fictif 12 mm — 2800×2070 | 12/2800/2070 | claude | a_verifier | verifiee ; Panneau fictif — 2800×2070 | -/2800/2070 | claude | a_verifier | non_verifiee');
-- Nouveau tarif : l'article PF-12 est remplacé par un article de même référence (épaisseur corrigée à 12,5 mm, prix 11)
UPDATE public.materiaux_catalogue SET actif=false WHERE id=:'p12';
INSERT INTO public.materiaux_catalogue(id,fournisseur_id,produit,ref,format_texte,longueur_mm,largeur_mm,epaisseur_mm,unite,prix_achat_net,date_tarif,actif,type_prix) VALUES
  ('00000000-0000-0000-0000-00000000a112',:'f1','Panneau fictif','PF-12','2800×2070',2800,2070,12.5,'m²',11,'2026-06-01',true,'reference');
INSERT INTO public.devis(id,affaire_id,numero,libelle,redige_dans_staffing,version,statut_redaction,date_devis,auteur_id,client_id) VALUES ('00000000-0000-0000-0000-0000000d0978',:'a9','9909-COPIE2','Copie fictive 2',true,8,'brouillon',current_date,:'admin',:'k1');
SELECT public.devis_copier_sous_arbre(:'dB','00000000-0000-0000-0000-0000000d0978',NULL,NULL,true);
SELECT pg_temp.egal('4. copie avec prix réévalués : la ligne qui change d''article prend ses dimensions, les autres gardent les leurs',
  (SELECT string_agg(concat_ws('/',m.epaisseur_mm,trim_scale(m.prix_achat)), ' ; ' ORDER BY m.epaisseur_mm) FROM public.devis_materiaux m JOIN public.devis_lignes l ON l.id=m.ligne_id WHERE l.devis_id='00000000-0000-0000-0000-0000000d0978' AND (m.materiau_id='00000000-0000-0000-0000-00000000a112' OR m.materiau_id=:'p30')),
  '12.5/11 ; 30/22');
SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.moi(:'c1');
SELECT public.devis_materiau_maj_prix(:'sup12');
SELECT pg_temp.egal('4. mise à jour du prix avec changement d''article : dimensions du nouvel article, désignation et quantité inchangées', (SELECT concat_ws('|',designation,epaisseur_mm,trim_scale(prix_achat),trim_scale(quantite)) FROM public.devis_materiaux WHERE id=:'sup12'), 'Panneau fictif 12 mm — 2800×2070|12.5|11|1');

-- ===================== 5. Lecture des épaisseurs disponibles =====================
SELECT pg_temp.egal('5. épaisseurs du produit, tous fournisseurs, articles actifs', (SELECT string_agg(id::text||'='||array_to_string(epaisseurs,','), ' ' ORDER BY id) FROM public.materiaux_epaisseurs_disponibles(ARRAY[:'p19',:'t27',:'colle',:'pautre']::uuid[])),
  :'p19'||'=12.5,19,30 '||:'t27'||'=27 '||:'colle'||'= '||:'pautre'||'=19');
SELECT pg_temp.egal('5. aucune colonne de prix dans la lecture', (SELECT count(*)::int FROM unnest((SELECT proargnames FROM pg_proc WHERE proname='materiaux_epaisseurs_disponibles')) n WHERE n LIKE 'prix%'), 0);
SELECT pg_temp.moi(:'e1');
SELECT pg_temp.refuse_avec(format('SELECT * FROM public.materiaux_epaisseurs_disponibles(ARRAY[%L]::uuid[])', :'p19'), 'forbidden');
SELECT pg_temp.moi(:'c1');
SELECT pg_temp.egal('5. devis_lire renvoie les nouvelles informations de chaque ligne', (SELECT (x ? 'epaisseur_mm' AND x ? 'longueur_mm' AND x ? 'largeur_mm' AND x ? 'ajoute_par_mcp' AND x ? 'epaisseur_supposee' AND x ? 'epaisseur_verifiee_le') FROM jsonb_array_elements(public.devis_lire(:'dB')->'materiaux') x LIMIT 1), true);

-- ===================== 6. Droits et non-régression du calcul =====================
SELECT pg_temp.egal('6. droits : fonctions nouvelles et redéfinies', (SELECT string_agg(p.proname||':'||has_function_privilege('authenticated',p.oid,'EXECUTE')::text||'/'||has_function_privilege('anon',p.oid,'EXECUTE')::text, ' ' ORDER BY p.proname, p.pronargs)
  FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('devis_materiau_enregistrer','devis_copier_sous_arbre','devis_materiau_maj_prix','devis_remplir_lot','materiaux_epaisseurs_du_produit','materiaux_epaisseurs_disponibles','devis_materiau_epaisseur_verifier')),
  'devis_copier_sous_arbre:false/false devis_materiau_enregistrer:true/false devis_materiau_epaisseur_verifier:true/false devis_materiau_maj_prix:true/false devis_remplir_lot:true/false devis_remplir_lot:true/false materiaux_epaisseurs_disponibles:true/false materiaux_epaisseurs_du_produit:false/false');
SELECT pg_temp.egal('6. calcul : le net HT du devis n''a varié que des lignes ajoutées par les essais', ((public.devis_calculer_interne(:'dB')->>'net_ht')::numeric > :'net_avant'::numeric), true);
SELECT pg_temp.egal('6. devis déjà envoyé : rien n''a changé', (SELECT concat_ws('|',m.designation,trim_scale(m.quantite),trim_scale(m.prix_achat),m.coefficient) FROM public.devis_materiaux m WHERE m.id=:'s12'), 'Panneau fictif — 2800×2070|5|10|'||(SELECT coefficient FROM public.devis_materiaux WHERE id=:'h19'));
\echo 'ESSAIS DIMENSIONS MATÉRIAUX : TERMINÉS'
