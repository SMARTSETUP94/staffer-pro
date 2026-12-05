-- Essais « devis séparés sur une même affaire » sur BASE JETABLE locale uniquement (structure seule, données 100 % fictives).
-- La proposition est chargée AU MILIEU du script, après la création de devis fictifs, pour contrôler la reprise :
-- familles créées, numéros, montants, statuts, dates de modification inchangés.
\ir donnees-fictives.sql
\set admin '00000000-0000-0000-0000-0000000000a1'
\set c1 '00000000-0000-0000-0000-0000000000c1'
\set at '00000000-0000-0000-0000-0000000000e1'
\set a9 '00000000-0000-0000-0000-0000000aff09'
\set k1 '00000000-0000-0000-0000-00000000c111'
\set p1 '00000000-0000-0000-0000-0000000d0901'
\set p2 '00000000-0000-0000-0000-0000000d0902'
\set be '00000000-0000-0000-0000-00000000f0be'
CREATE OR REPLACE FUNCTION pg_temp.devis_fictif(_id uuid, _a uuid, _numero text, _v int, _st text, _prec uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
DECLARE l uuid;
BEGIN
  PERFORM set_config('app.devis_rpc','on',false);
  INSERT INTO public.devis(id,affaire_id,numero,libelle,redige_dans_staffing,version,statut_redaction,date_devis,auteur_id,client_id,version_precedente_id,montant_ht)
  VALUES (_id,_a,_numero,'Devis fictif',true,_v,_st::public.devis_redaction_statut,current_date,'00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000c111',_prec,200);
  INSERT INTO public.devis_lignes(devis_id,type,ordre,libelle,quantite,descriptif_client) VALUES (_id,'objet',1,'Objet fictif',1,'Descriptif fictif') RETURNING id INTO l;
  INSERT INTO public.devis_heures(ligne_id,poste_id,niveau,heures,par_unite,taux_vente) VALUES (l,'00000000-0000-0000-0000-00000000f001','standard',4,true,50);
  PERFORM set_config('app.devis_rpc','',false);
END $$;
-- Ajoute à un devis un objet fictif de _h heures à 50 € (et _hbe heures de bureau d'études).
CREATE OR REPLACE FUNCTION pg_temp.objet(_d uuid, _h numeric, _hbe numeric DEFAULT 0) RETURNS void LANGUAGE plpgsql AS $$
DECLARE l uuid; v text := current_setting('app.devis_rpc',true);
BEGIN
  PERFORM set_config('app.devis_rpc','on',false);
  INSERT INTO public.devis_lignes(devis_id,type,ordre,libelle,quantite,descriptif_client) VALUES (_d,'objet',1,'Objet fictif séparé',1,'Descriptif fictif') RETURNING id INTO l;
  INSERT INTO public.devis_heures(ligne_id,poste_id,niveau,heures,par_unite,taux_vente) VALUES (l,'00000000-0000-0000-0000-00000000f001','standard',_h,true,50);
  IF _hbe>0 THEN INSERT INTO public.devis_heures(ligne_id,poste_id,niveau,heures,par_unite,taux_vente) VALUES (l,'00000000-0000-0000-0000-00000000f0be','standard',_hbe,true,0); END IF;
  UPDATE public.devis SET client_id=coalesce(client_id,'00000000-0000-0000-0000-00000000c111') WHERE id=_d;
  PERFORM set_config('app.devis_rpc',coalesce(v,''),false);
END $$;
CREATE OR REPLACE FUNCTION pg_temp.st(_d uuid) RETURNS text LANGUAGE sql AS $$ SELECT statut_redaction::text FROM public.devis WHERE id=_d $$;
CREATE OR REPLACE FUNCTION pg_temp.num(_d uuid) RETURNS text LANGUAGE sql AS $$ SELECT numero FROM public.devis WHERE id=_d $$;
CREATE OR REPLACE FUNCTION pg_temp.comptes() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(s||'='||n, ' ' ORDER BY s) FROM (SELECT statut_redaction::text s, count(*) n FROM public.devis WHERE redige_dans_staffing AND NOT est_modele GROUP BY 1) t $$;
-- Empreinte de ce qui ne doit jamais bouger sur les devis créés AVANT la proposition (numéro, affaire, rang, chaîne, montants, statut, dates).
CREATE TEMP TABLE avant_ids(id uuid PRIMARY KEY);
CREATE OR REPLACE FUNCTION pg_temp.empreinte(_dates boolean) RETURNS text LANGUAGE sql AS $$
  SELECT md5(string_agg(concat_ws('|',d.id,d.affaire_id,d.numero,d.version,d.version_precedente_id,d.montant_ht,d.statut_redaction,
    public.devis_calculer_interne(d.id)->>'net_ht',d.date_envoi,d.numero_progbat,
    CASE WHEN _dates THEN concat(d.updated_at,d.modifie_par_humain_le,d.modifie_par_humain_id) END), ';' ORDER BY d.id))
  FROM public.devis d JOIN avant_ids a ON a.id=d.id $$;
CREATE OR REPLACE FUNCTION pg_temp.finaliser(_d uuid) RETURNS void LANGUAGE sql AS $$
  SELECT public.devis_finaliser(_d, true, public.devis_controles_lire(_d)->>'empreinte') $$;

SELECT set_config('app.devis_rpc','on',false);
INSERT INTO auth.users(id,email) VALUES (:'at','atelier@exemple.test');
INSERT INTO public.profiles(id,email,full_name) VALUES (:'at','atelier@exemple.test','Aton Atelier');
INSERT INTO public.user_roles(user_id,role) VALUES (:'at','atelier_metier');
INSERT INTO public.devis_postes_ref(id,code,libelle,metier_id,compte_be) VALUES (:'be','BE-FICTIF','Bureau d''études fictif',8,true);
INSERT INTO public.clients(id,nom,nom_normalise,email,adresse,code_postal,ville) VALUES (:'k1','Client fictif Un','client fictif un','client@exemple.test','1 rue Fictive','75000','Paris');
INSERT INTO public.affaires(id,numero,code_opportunite,nom,phase,statut_opportunite,charge_affaires_id,client_id) VALUES
  (:'a9','9909','9909','Opportunité fictive 9','opportunite','a_l_etude',:'c1',:'k1');
SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.devis_fictif(:'p1',:'a9','9909-R1',1,'remplace');
SELECT pg_temp.devis_fictif(:'p2',:'a9','9909-R2',2,'valide',:'p1');
INSERT INTO avant_ids SELECT id FROM public.devis;

SELECT pg_temp.comptes() AS avant, pg_temp.empreinte(true) AS emp_avant, (SELECT count(*) FROM public.devis) AS nb_avant,
       (SELECT count(DISTINCT (affaire_id, regexp_replace(numero,'-R\d+$',''))) FROM public.devis WHERE redige_dans_staffing AND NOT est_modele) AS fam_attendues \gset
SELECT public.next_affaire_numero(9) AS n9_avant \gset
SELECT md5(string_agg(concat_ws('|',d.id,d.numero,d.montant_ht,public.devis_calculer_interne(d.id)->>'net_ht'),';' ORDER BY d.id)) AS emp_num FROM public.devis d JOIN avant_ids a ON a.id=d.id \gset
\echo 'COMPTES AVANT  :' :avant ' — devis :' :nb_avant ' — familles attendues :' :fam_attendues

-- ===================== La proposition, telle quelle =====================
SELECT pg_temp.moi(NULL);
-- (05/12) La proposition « devis séparés » fait partie de la structure depuis 0181 ; préalable : devis-numerotation-a-approuver.sql chargée.
SET client_min_messages = warning;
SELECT pg_temp.moi(:'admin');
CREATE OR REPLACE FUNCTION pg_temp.tot(_a uuid, _k text) RETURNS numeric LANGUAGE sql AS $$ SELECT (public.devis_affaire_totaux(_a)->>_k)::numeric $$;

-- ===== 0. Reprise : rien ne bouge =====
SELECT pg_temp.comptes() AS apres \gset
\echo 'COMPTES APRÈS  :' :apres
SELECT pg_temp.egal('0. comptes par statut inchangés', :'apres'::text, :'avant'::text);
SELECT pg_temp.egal('0. numéros, affaires, rangs, chaînes, montants, statuts ET dates de modification inchangés', pg_temp.empreinte(true), :'emp_avant');
SELECT pg_temp.egal('0. une famille par affaire et par numéro de base', (SELECT count(*)::int FROM public.devis_familles), :fam_attendues);
SELECT pg_temp.egal('0. toutes les familles reprises sont « Principal »', (SELECT count(*)::int FROM public.devis_familles WHERE type<>'principal'), 0);
SELECT pg_temp.egal('0. chaque devis a sa famille', (SELECT count(*)::int FROM public.devis WHERE redige_dans_staffing AND NOT est_modele AND famille_id IS NULL), 0);
SELECT pg_temp.egal('0. révision = suffixe du numéro', (SELECT string_agg(numero||'→R'||revision, ' ' ORDER BY numero) FROM public.devis WHERE affaire_id=:'a9'), '9909-R1→R1 9909-R2→R2');
SELECT pg_temp.egal('0. les deux versions partagent une famille', (SELECT count(DISTINCT famille_id)::int FROM public.devis WHERE affaire_id=:'a9'), 1);
SELECT pg_temp.egal('0. déclencheurs du devis tous réactivés', (SELECT count(*)::int FROM pg_trigger WHERE tgrelid='public.devis'::regclass AND NOT tgisinternal AND tgenabled<>'O'), 0);
SELECT pg_temp.egal('0. prochain numéro d''opportunité inchangé', public.next_affaire_numero(9), :'n9_avant');
SELECT pg_temp.egal('0. devis retenu du pipeline inchangé', (SELECT numero FROM public.devis_retenu_pipeline(ARRAY[:'a9'::uuid])), '9909-R2');
SELECT pg_temp.egal('0. pipeline : une opportunité à un seul devis n''a pas de total cumulé', (SELECT (x->>'net_ht')||' / '||coalesce(x->>'total_ht','—')||' / '||(x->>'nb_devis') FROM jsonb_array_elements(public.pipeline_indicateurs(ARRAY[:'a9'::uuid])->'affaires') x), '200.00 / — / 1');
SELECT pg_temp.egal('0. totaux du chantier 6001 : signé 400, rien d''ouvert', pg_temp.tot(:'a1','signe_ht')||' '||pg_temp.tot(:'a1','ouvert_bas'), '400.00 0.00');

-- Prochain numéro 9XXX tel que le calculent next_affaire_numero(9) et les devis séparés (lu sans contrôle de rôle, pour les essais).
CREATE OR REPLACE FUNCTION pg_temp.n9() RETURNS text LANGUAGE sql AS $$
  SELECT (max(c::int)+1)::text FROM (SELECT numero c FROM public.affaires UNION ALL SELECT code_opportunite FROM public.affaires UNION ALL SELECT numero_base FROM public.devis_familles) x WHERE c ~ '^9[0-9]{3}$' $$;
SELECT pg_temp.egal('0. même calcul que next_affaire_numero(9)', pg_temp.n9(), public.next_affaire_numero(9));
-- ===== 1. Création d'un devis séparé =====
SELECT pg_temp.moi(:'at');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_creer_separe(%L,%L,%L,%L)',:'a1','lot',NULL,'Lot fictif'), 'Droits insuffisants');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_affaire_totaux(%L)',:'a1'), 'forbidden');
SELECT pg_temp.egal('1. atelier : aucun type, intitulé ni montant lisible', (SELECT count(*)::int FROM public.devis_familles_infos(ARRAY[:'d1'::uuid])), 0);
SELECT pg_temp.moi(:'c1');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_creer_separe(%L,%L,%L,%L)',:'a1','principal',:'d1','Intitulé fictif'), 'Type de devis séparé obligatoire');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_creer_separe(%L,%L,%L,%L)',:'a1','avenant',:'d1','ab'), 'Intitulé obligatoire');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_creer_separe(%L,%L,%L,%L)',:'a1','avenant',NULL,'Avenant fictif'), 'Devis de référence obligatoire');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_creer_separe(%L,%L,%L,%L)',:'a1','avenant',:'d2','Avenant fictif'), 'Devis de référence introuvable sur cette affaire');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_creer_separe(%L,%L,%L,%L)',:'a9','avenant',:'p2','Avenant fictif'), 'n''a pas de version signée');
SELECT pg_temp.egal('1. aucun refus n''a consommé de numéro', pg_temp.n9(), :'n9_avant');

SELECT public.devis_creer_separe(:'a1','avenant',:'d1','Estrade supplémentaire') AS av \gset
SELECT pg_temp.egal('1. avenant : numéro de l''affaire + rang 02, révision R1, brouillon (05/12)', pg_temp.num(:'av')||' '||pg_temp.st(:'av'), '6001-02-R1 brouillon');
SELECT pg_temp.egal('1. avenant : type, intitulé, référence', (SELECT type||' / '||intitule||' / '||reference_numero||' / R'||revision FROM public.devis_familles_infos(ARRAY[:'av'::uuid])), 'avenant / Estrade supplémentaire / DS-FICTIF-1-1 / R1');
SELECT pg_temp.egal('1. le devis principal signé n''a pas bougé', pg_temp.st(:'d1')||' '||pg_temp.num(:'d1'), 'signe DS-FICTIF-1-1');
SELECT pg_temp.egal('1. note dans l''affaire', (SELECT count(*)::int FROM public.opportunite_actions WHERE affaire_id=:'a1' AND texte LIKE 'Devis séparé %-R1 créé : avenant au devis DS-FICTIF-1-1 — « Estrade supplémentaire »'), 1);
SELECT pg_temp.egal('1. la suite des opportunités n''est plus touchée (05/12)', pg_temp.n9()::int, :'n9_avant'::int);
SELECT pg_temp.moi(:'admin');
SELECT public.create_opportunite('Client fictif Deux','Opportunité fictive créée après', :'n9_avant', :'c1', 'moyen', current_date) AS o2 \gset
SELECT pg_temp.egal('1. l''opportunité suivante prend le numéro que l''avenant n''a pas pris (05/12)', (SELECT numero::int FROM public.affaires WHERE id=:'o2'), :'n9_avant'::int);
SELECT pg_temp.moi(:'c1');
SELECT public.devis_creer_separe(:'a1','lot',NULL,'Lot signalétique') AS lot \gset
SELECT pg_temp.egal('1. lot : rang suivant de l''affaire, sans référence (05/12)', pg_temp.num(:'lot')||' / '||(SELECT type||' / '||coalesce(reference_numero,'—') FROM public.devis_familles_infos(ARRAY[:'lot'::uuid])), '6001-03-R1 / lot / —');
-- Le devis principal ne saute pas de numéro après des devis séparés.
SELECT public.devis_creer(:'a1') AS d1b \gset
SELECT pg_temp.egal('1. nouveau devis principal : révision suivante de SA famille', pg_temp.num(:'d1b')||' / '||(SELECT type||' / R'||revision FROM public.devis_familles_infos(ARRAY[:'d1b'::uuid]))||' / rang '||(SELECT version FROM public.devis WHERE id=:'d1b'), 'DS-FICTIF-1-1-R2 / principal / R2 / rang 4');
SELECT public.devis_supprimer(:'d1b');

-- ===== 2. Avenant : envoi, relance, signature sans toucher aux autres devis =====
SELECT pg_temp.objet(:'av', 10, 6);
SELECT pg_temp.objet(:'lot', 6, 2);
SELECT pg_temp.finaliser(:'av');
SELECT pg_temp.finaliser(:'lot');
SELECT pg_temp.egal('2. totaux : signé 400, ouvert 800 (avenant 500 + lot 300)', pg_temp.tot(:'a1','signe_ht')||' '||pg_temp.tot(:'a1','ouvert_bas')||' '||pg_temp.tot(:'a1','total_bas'), '400.00 800.00 1200.00');
SELECT public.devis_marquer_envoye(:'av', current_date - 10);
SELECT pg_temp.moi(:'admin');
SELECT public.relances_a_faire(NULL, true) AS rel \gset
SELECT pg_temp.egal('2. relances : l''avenant envoyé apparaît, en retard', (SELECT (x->>'devis_numero')||' / '||(x->>'type')||' / '||(x->>'reference_numero')||' / '||(x->>'en_retard')||' / '||(x->>'montant_ht') FROM jsonb_array_elements(:'rel'::jsonb->'separes') x), pg_temp.num(:'av')||' / avenant / DS-FICTIF-1-1 / true / 500.00');
SELECT pg_temp.egal('2. relances : le lot finalisé non envoyé n''apparaît pas', (:'rel'::jsonb->>'nb_separes')::int, 1);
SELECT pg_temp.egal('2. relances : lignes d''opportunités toujours présentes', (:'rel'::jsonb ? 'lignes') AND (:'rel'::jsonb ? 'nb_actives'), true);
SELECT pg_temp.moi(:'c1');
SELECT pg_temp.egal('2. chantier signé avec un avenant non signé : il garde au moins un devis signé (pas d''anomalie)', (SELECT count(*)::int FROM public.devis WHERE affaire_id=:'a1' AND statut_redaction='signe' AND supprime_le IS NULL), 1);
-- Fabrication : le lot et l'avenant finalisés sont des devis à part entière.
-- Règle actuelle, non modifiée : la fabrication reprend les devis « Finalisé » ou « Signé », pas « Envoyé » (l'avenant, envoyé, attend sa signature).
SELECT pg_temp.egal('2. fabrication : principal signé et lot finalisé repris, chacun à part entière', (SELECT count(DISTINCT devis_id)::int FROM public.fabrication_sources_interne(:'a1')), 2);
SELECT public.devis_creer_separe(:'a1','option',:'d1','Variante habillage') AS opx \gset
SELECT pg_temp.objet(:'opx', 20, 4);
SELECT pg_temp.finaliser(:'opx');
SELECT pg_temp.egal('2. fabrication : une option finalisée non signée n''est PAS reprise', (SELECT count(DISTINCT devis_id)::int FROM public.fabrication_sources_interne(:'a1')), 2);
SELECT pg_temp.egal('2. … aucune pièce créée pour elle', (SELECT count(*)::int FROM public.fabrication_pieces p JOIN public.devis_lignes l ON l.id=p.devis_ligne_id WHERE l.devis_id=:'opx'), 0);
-- Charge BE : somme par famille, option non signée exclue ; le devis cité reste le principal.
SELECT pg_temp.moi(:'admin');
SELECT pg_temp.egal('2. charge BE : 6 h (avenant) + 2 h (lot), option exclue, devis cité = principal', (SELECT numero||' / '||heures_be FROM public.devis_charge_be(ARRAY[:'a1'::uuid])), 'DS-FICTIF-1-1 / 8.00');
SELECT pg_temp.moi(:'c1');
SELECT (public.devis_signer_version(:'av', current_date)->>'remplaces')::int AS rempl \gset
SELECT pg_temp.egal('2. signer l''avenant ne remplace aucun autre devis', :rempl, 0);
SELECT pg_temp.egal('2. principal toujours signé, lot et option intacts', pg_temp.st(:'d1')||' '||pg_temp.st(:'lot')||' '||pg_temp.st(:'opx'), 'signe valide valide');
SELECT pg_temp.egal('2. totaux : signé 900 (400 + avenant 500)', pg_temp.tot(:'a1','signe_ht'), 900.00);
SELECT pg_temp.egal('2. relances : l''avenant signé sort de la liste', (public.relances_a_faire()->>'nb_separes')::int, 0);
-- « Désigner comme signé » (liste) : même règle.
SELECT public.devis_marquer_signe(:'lot');
SELECT pg_temp.egal('2. signer le lot ne refuse aucun autre devis', pg_temp.st(:'d1')||' '||pg_temp.st(:'av')||' '||pg_temp.st(:'opx'), 'signe signe valide');
SELECT pg_temp.egal('2. totaux : signé 1 200 (principal + avenant + lot)', pg_temp.tot(:'a1','signe_ht'), 1200.00);
-- Nouvelle version d'un devis séparé : même famille, numéro propre.
SELECT public.devis_nouvelle_version(:'opx') AS opx2 \gset
SELECT pg_temp.egal('2. nouvelle version de l''option : même numéro, R2, même famille, même type', pg_temp.num(:'opx2')||' / '||(SELECT type||' / '||intitule FROM public.devis_familles_infos(ARRAY[:'opx2'::uuid]))||' / '||((SELECT famille_id FROM public.devis WHERE id=:'opx2')=(SELECT famille_id FROM public.devis WHERE id=:'opx')), regexp_replace(pg_temp.num(:'opx'),'-R1$','-R2')||' / option / Variante habillage / true');
SELECT pg_temp.egal('2. … l''ancienne version est remplacée (pas « non retenue »), les autres familles intactes', pg_temp.st(:'opx')||' '||(SELECT non_retenue FROM public.devis_familles_infos(ARRAY[:'opx'::uuid]))||' '||pg_temp.st(:'d1')||' '||pg_temp.st(:'av'), 'remplace false signe signe');
-- Refus après signature (0177) sur un avenant : le chantier reste signé, le principal aussi.
SELECT pg_temp.phase(:'a1') AS ph1 \gset
SELECT (public.devis_refus_signe_consequences(:'av')->>'autres_signes')::int AS autres \gset
SELECT pg_temp.egal('2. refus après signature : 2 autres devis signés annoncés', :autres, 2);
SELECT public.devis_signe_refuser(:'av','annulation_client','Client fictif désisté') \gset rf_
SELECT pg_temp.egal('2. avenant refusé, principal et lot toujours signés, chantier inchangé', pg_temp.st(:'av')||' '||pg_temp.st(:'d1')||' '||pg_temp.st(:'lot')||' '||pg_temp.phase(:'a1'), 'refuse signe signe '||:'ph1');
SELECT pg_temp.egal('2. totaux : signé 700 sans l''avenant refusé', pg_temp.tot(:'a1','signe_ht'), 700.00);

-- ===== 3. Options concurrentes sur une opportunité =====
SELECT public.devis_creer_separe(:'a9','option',:'p2','Variante bois', true) AS oa \gset
SELECT public.devis_creer_separe(:'a9','option',:'oa','Variante métal') AS ob \gset
SELECT public.devis_creer_separe(:'a9','lot',:'p2','Lot éclairage') AS l9 \gset
SELECT pg_temp.objet(:'oa', 8); SELECT pg_temp.objet(:'ob', 12); SELECT pg_temp.objet(:'l9', 6);
SELECT pg_temp.egal('3. les deux options et le principal forment UN groupe', (SELECT count(DISTINCT groupe_options_id)::int||' '||count(*)::int FROM public.devis_familles WHERE affaire_id=:'a9' AND groupe_options_id IS NOT NULL), '1 3');
SELECT pg_temp.egal('3. la 2e option, créée depuis la 1re, a la même référence', (SELECT reference_numero FROM public.devis_familles_infos(ARRAY[:'ob'::uuid])), '9909');
SELECT pg_temp.egal('3. potentiel : valeur basse 200 + lot 300 ; haute 600 + lot 300', pg_temp.tot(:'a9','ouvert_bas')||' à '||pg_temp.tot(:'a9','ouvert_haut'), '500.00 à 900.00');
SELECT pg_temp.egal('3. fourchette du groupe', (SELECT (g->>'bas')||' à '||(g->>'haut')||' / '||jsonb_array_length(g->'numeros') FROM jsonb_array_elements(public.devis_affaire_totaux(:'a9')->'groupes') g), '200.00 à 600.00 / 3');
SELECT pg_temp.egal('3. pipeline : principal 200, total 500, haut 900, 4 devis', (SELECT (x->>'devis_numero')||' / '||(x->>'net_ht')||' / '||(x->>'total_ht')||' / '||(x->>'total_haut')||' / '||(x->>'nb_devis') FROM jsonb_array_elements(public.pipeline_indicateurs(ARRAY[:'a9'::uuid])->'affaires') x), '9909-R2 / 200.00 / 500.00 / 900.00 / 4');
SELECT pg_temp.egal('3. pipeline : chiffre 500, dont 300 de suppléments', (SELECT (t->>'chiffre')||' / '||(t->>'supplements')||' / '||(t->>'supplements_nb') FROM (SELECT public.pipeline_indicateurs(ARRAY[:'a9'::uuid])->'totaux' t) z), '500.00 / 300.00 / 3');
SELECT pg_temp.egal('3. le devis retenu de l''opportunité reste le principal', (SELECT numero FROM public.devis_retenu_pipeline(ARRAY[:'a9'::uuid])), '9909-R2');
SELECT pg_temp.egal('3. « créer depuis le pipeline » rouvre le principal', (public.devis_creer_depuis_pipeline(:'a9')->>'devis_id')::uuid, :'p2'::uuid);
SELECT pg_temp.finaliser(:'oa'); SELECT pg_temp.finaliser(:'ob');
SELECT pg_temp.moi(:'admin'); SELECT set_config('app.devis_rpc','on',false);
UPDATE public.affaires SET statut_opportunite='gagne' WHERE id=:'a9';
SELECT set_config('app.devis_rpc','',false); SELECT pg_temp.moi(:'c1');
SELECT public.devis_signer_version(:'oa', current_date) \gset sg_
SELECT pg_temp.egal('3. option signée : l''autre option et le principal sortent, le lot reste', pg_temp.st(:'oa')||' '||pg_temp.st(:'ob')||' '||pg_temp.st(:'p2')||' '||pg_temp.st(:'l9'), 'signe remplace remplace brouillon');
SELECT pg_temp.egal('3. … affichées « Non retenue »', (SELECT string_agg(non_retenue::text,' ') FROM public.devis_familles_infos(ARRAY[:'ob',:'p2']::uuid[])), 'true true');
SELECT pg_temp.egal('3. … une ligne au journal par devis, motif et devis signé cités', (SELECT count(*)::int FROM public.devis_statuts_journal WHERE devis_id IN (:'ob',:'p2') AND vers='remplace' AND motif_code='autre' AND motif_texte='Option non retenue : le devis '||pg_temp.num(:'oa')||' a été signé' AND auteur=:'c1'), 2);
SELECT pg_temp.egal('3. l''ancienne version 9909-R1, déjà remplacée, n''est pas « non retenue »', (SELECT non_retenue FROM public.devis_familles_infos(ARRAY[:'p1'::uuid])), false);
SELECT pg_temp.egal('3. totaux : signé 400 (option retenue), ouvert 300 (lot), sans fourchette', pg_temp.tot(:'a9','signe_ht')||' '||pg_temp.tot(:'a9','ouvert_bas')||' '||pg_temp.tot(:'a9','ouvert_haut'), '400.00 300.00 300.00');
-- Une seule option signée par groupe.
SELECT public.devis_nouvelle_version(:'ob') AS ob2 \gset
SELECT pg_temp.finaliser(:'ob2');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_signer_version(%L, current_date)',:'ob2'), 'Une autre option de ce choix est déjà signée');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_marquer_signe(%L)',:'ob2'), 'Une autre option de ce choix est déjà signée');
SELECT pg_temp.egal('3. une option rouverte après la signature ne gonfle pas le potentiel', pg_temp.tot(:'a9','ouvert_bas'), 300.00);
SELECT pg_temp.refuse_avec(format('SELECT public.devis_creer_separe(%L,%L,%L,%L)',:'a9','option',:'oa','Troisième variante'), 'Une option de ce choix est déjà signée');
-- Retour en brouillon (0180) d'un devis séparé finalisé et jamais envoyé.
SELECT pg_temp.finaliser(:'l9');
SELECT pg_temp.egal('3. retour en brouillon d''un lot finalisé', public.devis_repasser_brouillon(:'l9','Erreur de quantité fictive')->>'statut_redaction', 'brouillon');
SELECT pg_temp.egal('3. … numéro et famille conservés', pg_temp.num(:'l9')||' '||(SELECT type FROM public.devis_familles_infos(ARRAY[:'l9'::uuid])), (SELECT numero_base FROM public.devis_familles WHERE id=(SELECT famille_id FROM public.devis WHERE id=:'l9'))||'-R1 lot');

-- ===== 4. Déplacement (0179) : avenants et options suivent leur référence, un lot se déplace seul =====
SELECT pg_temp.moi(:'admin');
SELECT public.devis_creer_separe(:'a5','avenant',:'d5','Avenant fictif 5') AS av5 \gset
SELECT public.devis_creer_separe(:'a5','lot',:'d5','Lot fictif 5') AS l5 \gset
SELECT pg_temp.egal('4. un avenant ne se déplace pas sans son devis de référence', public.devis_deplacement_consequences(:'av5',:'a3')->'blocages'->>0, 'Ce devis est un avenant du devis DS-FICTIF-5-1 : déplacez le devis DS-FICTIF-5-1, ses avenants et ses options le suivront.');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'av5',:'a3','regroupement'), 'un avenant du devis');
SELECT public.devis_deplacement_consequences(:'d5',:'a3') AS cons5 \gset
SELECT pg_temp.egal('4. conséquences : l''avenant est annoncé, pas le lot', (SELECT string_agg((x->>'type')||' '||(x->>'intitule'), ', ') FROM jsonb_array_elements(:'cons5'::jsonb->'lies') x), 'avenant Avenant fictif 5');
SELECT pg_temp.egal('4. aucun blocage', jsonb_array_length(:'cons5'::jsonb->'blocages'), 0);
SELECT (public.devis_deplacer(:'d5',:'a3','regroupement')->>'versions_deplacees')::int AS nb5 \gset
SELECT pg_temp.egal('4. principal et avenant déplacés ensemble', :nb5, 2);
SELECT pg_temp.egal('4. avenant dans l''affaire cible, lot resté à l''origine', (SELECT string_agg(a.numero, ' ' ORDER BY d.numero) FROM public.devis d JOIN public.affaires a ON a.id=d.affaire_id WHERE d.id IN (:'d5',:'av5',:'l5')), (SELECT string_agg(x, ' ' ORDER BY n) FROM (VALUES (pg_temp.num(:'d5'),'6003'),(pg_temp.num(:'av5'),'6003'),(pg_temp.num(:'l5'),'6005')) v(n,x)));
SELECT pg_temp.egal('4. les familles ont suivi leurs devis', (SELECT count(*)::int FROM public.devis d JOIN public.devis_familles f ON f.id=d.famille_id WHERE f.affaire_id<>d.affaire_id), 0);
SELECT pg_temp.egal('4. numéros de l''affaire d''arrivée, l''avenant suit au rang suivant (05/12)', pg_temp.num(:'d5')||' '||pg_temp.num(:'av5')||' '||(SELECT reference_numero FROM public.devis_familles_infos(ARRAY[:'av5'::uuid])), '6003-02-R1 6003-03-R1 6003-02');
SELECT pg_temp.egal('4. le lot resté seul n''a plus de devis de référence', (SELECT coalesce(reference_numero,'—') FROM public.devis_familles_infos(ARRAY[:'l5'::uuid])), '—');
SELECT pg_temp.egal('4. l''affaire d''origine garde son lot : non archivée', (SELECT archived_at IS NULL FROM public.affaires WHERE id=:'a5'), true);
SELECT (public.devis_deplacer(:'l5',:'a4','regroupement')->>'versions_deplacees')::int AS nbl \gset
SELECT pg_temp.egal('4. un lot se déplace seul', :nbl||' '||(SELECT a.numero FROM public.devis d JOIN public.affaires a ON a.id=d.affaire_id WHERE d.id=:'l5'), '1 6004');

-- ===== 5. Outils Claude (devis_creer_brouillon) =====
BEGIN;
SELECT pg_temp.moi(:'c1','client-fictif');
INSERT INTO public.mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES (txid_current(),'devis_creer_brouillon',:'c1','client-fictif');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_mcp_appliquer(%L,%L::jsonb,%L)','devis_creer_brouillon','{"mode":"autonomie"}',:'a2'), 'ou créer un devis séparé avec type avenant, option ou lot');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_mcp_appliquer(%L,%L::jsonb,%L)','devis_creer_brouillon','{"mode":"autonomie","type":"avenant","intitule":"Avenant Claude"}',:'a2'), 'Devis de référence obligatoire');
SELECT public.devis_mcp_appliquer('devis_creer_brouillon', jsonb_build_object('mode','autonomie','type','avenant','devis_reference_id',:'d2','intitule','Avenant rédigé par Claude','modele_id','vierge','cle_externe','cle-fictive-1'), :'a2') AS mcp \gset
SELECT pg_temp.egal('5. Claude : avenant en brouillon, marqué « rédigé par Claude »', (SELECT statut_redaction::text||' '||cree_par_mcp||' '||(SELECT type FROM public.devis_familles WHERE id=d.famille_id) FROM public.devis d WHERE id=(:'mcp'::jsonb->>'devis_id')::uuid), 'brouillon true avenant');
SELECT pg_temp.egal('5. Claude : même clé externe = même devis (pas de doublon)', public.devis_mcp_appliquer('devis_creer_brouillon', jsonb_build_object('mode','autonomie','type','avenant','devis_reference_id',:'d2','intitule','Avenant rédigé par Claude','cle_externe','cle-fictive-1'), :'a2')->>'existant', 'true');
COMMIT;
SELECT pg_temp.moi(:'c1');
-- Un jeton Claude hors confirmation ne crée rien.
SELECT pg_temp.moi(:'c1','client-fictif');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_creer_separe(%L,%L,%L,%L)',:'a2','lot',NULL,'Lot hors confirmation'), 'uniquement via confirmation MCP');
SELECT pg_temp.moi(:'c1');

-- ===== 6. Droits et bilan =====
SELECT pg_temp.egal('6. visiteurs : aucune fonction nouvelle', (SELECT count(*)::int FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('devis_creer_separe','devis_retenus_affaire','devis_familles_infos','devis_affaire_totaux','devis_options_exclure_interne','devis_numero_separe_interne','devis_famille_defaut','devis_famille_suivre_affaire') AND has_function_privilege('anon',p.oid,'EXECUTE')), 0);
SELECT pg_temp.egal('6. comptes connectés : fonctions internes non appelables', (SELECT count(*)::int FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('devis_options_exclure_interne','devis_numero_separe_interne') AND has_function_privilege('authenticated',p.oid,'EXECUTE')), 0);
SELECT pg_temp.egal('6. table des familles : ni lecture ni écriture directe', has_table_privilege('authenticated','public.devis_familles','SELECT')::text||' '||has_table_privilege('authenticated','public.devis_familles','INSERT')::text||' '||has_table_privilege('anon','public.devis_familles','SELECT')::text||' '||(SELECT relrowsecurity FROM pg_class WHERE oid='public.devis_familles'::regclass)::text, 'false false false true');
SELECT pg_temp.egal('6. droits des fonctions redéfinies inchangés (appelables par les comptes connectés)', (SELECT count(*)::int FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('devis_creer','devis_nouvelle_version','devis_signer_version','devis_marquer_signe','devis_retenu_pipeline','pipeline_indicateurs','relances_a_faire','devis_charge_be','devis_lire_client','devis_mcp_appliquer','next_affaire_numero') AND has_function_privilege('authenticated',p.oid,'EXECUTE') AND NOT has_function_privilege('anon',p.oid,'EXECUTE')), 11);
SELECT pg_temp.egal('6. … et les fonctions internes le restent', (SELECT count(*)::int FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('fabrication_sources_interne','devis_deplacement_famille_interne','devis_deplacement_consequences_interne') AND has_function_privilege('authenticated',p.oid,'EXECUTE')), 0);
SELECT pg_temp.egal('6. PDF client : mention de l''avenant', public.devis_lire_client(:'av5')->'separe', jsonb_build_object('type','avenant','intitule','Avenant fictif 5','reference_numero','6003-02'));
SELECT pg_temp.egal('6. PDF client : rien pour un devis principal', public.devis_lire_client(:'d1')->'separe', 'null'::jsonb);
SELECT pg_temp.egal('6. aucun numéro de devis en double', (SELECT count(*)::int FROM (SELECT numero FROM public.devis GROUP BY 1 HAVING count(*)>1) x), 0);
SELECT pg_temp.egal('6. aucun numéro de base partagé avec une opportunité', (SELECT count(*)::int FROM public.devis_familles f JOIN public.affaires a ON a.id<>f.affaire_id AND f.type<>'principal' AND f.numero_base IN (a.numero, a.code_opportunite)), 0);
-- Les devis créés avant la proposition gardent numéro, montant et rang ; seuls ceux que les essais ont volontairement signés, refusés ou déplacés ont changé de statut ou d'affaire.
SELECT pg_temp.egal('6. devis d''avant : montants inchangés, numéro d''origine intact ou gardé en trace après déplacement (05/12)', (SELECT md5(string_agg(concat_ws('|',d.id,coalesce(d.anciens_numeros[1],d.numero),d.montant_ht,public.devis_calculer_interne(d.id)->>'net_ht'),';' ORDER BY d.id)) FROM public.devis d JOIN avant_ids a ON a.id=d.id), :'emp_num');
SELECT pg_temp.comptes() AS fin \gset
\echo 'COMPTES EN FIN D''ESSAI :' :fin
\echo 'TOUS LES ESSAIS « DEVIS SÉPARÉS » SONT PASSÉS'
