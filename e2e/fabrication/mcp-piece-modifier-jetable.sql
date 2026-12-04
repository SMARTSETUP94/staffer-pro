-- Essai « fabrication_piece_modifier » sur BASE JETABLE locale uniquement (structure seule, données 100 % fictives).
-- . e2e/devis/monter-jetable.sh ; nouvelle pm1 ; $P -d pm1 -v ON_ERROR_STOP=1 -f e2e/fabrication/mcp-piece-modifier-jetable.sql
-- 1) les trois fonctions redéfinies ne diffèrent de leur définition actuelle que par le nouvel outil ; 2) écritures et refus.
\ir ../devis/donnees-fictives.sql
\set admin '00000000-0000-0000-0000-0000000000a1'
\set e1 '00000000-0000-0000-0000-0000000000e9'
\set a1 '00000000-0000-0000-0000-0000000aff41'
\set a2 '00000000-0000-0000-0000-0000000aff42'
CREATE TEMP TABLE avant AS SELECT p.proname, pg_get_functiondef(p.oid) def, p.proowner, p.proacl::text acl FROM pg_proc p
  WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('mcp_fabrication_ouvert','mcp_assert_write','mcp_dispatch_write','fabrication_piece_enregistrer','fabrication_metiers_enregistrer','fabrication_droit','fabrication_assert');
\ir ../../docs/propositions/mcp-fabrication-piece-modifier-a-approuver.sql
CREATE TEMP TABLE apres AS SELECT p.proname, pg_get_functiondef(p.oid) def, p.proowner, p.proacl::text acl FROM pg_proc p
  WHERE p.pronamespace='public'::regnamespace AND p.proname IN (SELECT proname FROM avant);
-- Fonctions du bureau et gardes de droits : strictement inchangées.
SELECT pg_temp.egal('1. '||a.proname||' inchangée', md5(b.def), md5(a.def)) FROM avant a JOIN apres b USING (proname)
 WHERE a.proname IN ('fabrication_piece_enregistrer','fabrication_metiers_enregistrer','fabrication_droit','fabrication_assert');
-- Les trois redéfinies : en retirant le seul ajout, on retrouve la définition actuelle, caractère pour caractère.
SELECT pg_temp.egal('2. mcp_fabrication_ouvert = actuelle + un nom d''outil', replace(b.def, 'd.tool IN (''fabrication_plan_rattacher'',''fabrication_piece_modifier'')', 'd.tool=''fabrication_plan_rattacher'''), a.def)
  FROM avant a JOIN apres b USING (proname) WHERE a.proname='mcp_fabrication_ouvert';
SELECT pg_temp.egal('3. mcp_assert_write = actuelle + un nom d''outil', replace(b.def, ',''fabrication_piece_modifier'')', ')'), a.def)
  FROM avant a JOIN apres b USING (proname) WHERE a.proname='mcp_assert_write';
SELECT pg_temp.egal('4. mcp_dispatch_write = actuelle + une branche', replace(b.def, ' ELSIF _tool=''fabrication_piece_modifier'' THEN result:=mcp_fabrication_piece_modifier(_affaire_id,_p);', ''), a.def)
  FROM avant a JOIN apres b USING (proname) WHERE a.proname='mcp_dispatch_write';
SELECT pg_temp.egal('5. empreintes de départ = celles relevées en production le 04/12 à 23:5x', (SELECT string_agg(md5(def), ',' ORDER BY proname) FROM avant WHERE proname LIKE 'mcp_%'),
  '04ab9e063dffecb9ba2934972da7bb63,24215a7b1938354c7d2265dd3957d0cb,ab4f73a8afa88a658e3bd5cbea22cb13');
SELECT pg_temp.egal('6. '||a.proname||' : propriétaire et droits conservés', (b.proowner, b.acl)::text, (a.proowner, a.acl)::text) FROM avant a JOIN apres b USING (proname);
SELECT pg_temp.egal('7. nouvelle fonction fermée aux visiteurs', has_function_privilege('anon','public.mcp_fabrication_piece_modifier(uuid,jsonb)','EXECUTE'), false);

-- ===================== Données fictives =====================
INSERT INTO auth.users(id,email) VALUES (:'e1','sansdroit@exemple.test');
INSERT INTO public.profiles(id,email,full_name) VALUES (:'e1','sansdroit@exemple.test','Élie Sansdroit');
INSERT INTO public.user_roles(user_id,role) VALUES (:'e1','employe');
INSERT INTO public.affaires(id,numero,nom,phase) VALUES (:'a1','6041','Chantier fictif 41','signe'),(:'a2','6042','Chantier fictif 42','signe');
INSERT INTO public.feature_flags(flag_key,enabled_globally) VALUES ('mcp_v1',true),('mcp_v2_write',true) ON CONFLICT (flag_key) DO UPDATE SET enabled_globally=true;
INSERT INTO public.mcp_connections(user_id,client_id,client_name,redirect_uri) VALUES (:'admin','client-fictif','Client fictif','https://claude.ai/api/mcp/auth_callback'),(:'e1','client-fictif','Client fictif','https://claude.ai/api/mcp/auth_callback');
-- Pièces créées comme au bureau (sans jeton du connecteur).
SELECT pg_temp.moi(:'admin');
SELECT public.fabrication_piece_enregistrer(:'a1', NULL, NULL, '{"nom":"Comptoir fictif","code":"A1","quantite":2}') AS p1 \gset
SELECT public.fabrication_piece_enregistrer(:'a1', NULL, NULL, '{"nom":"Socle fictif","code":"A2"}') AS p2 \gset
SELECT public.fabrication_piece_enregistrer(:'a2', NULL, NULL, '{"nom":"Pièce d''un autre chantier","code":"B1"}') AS p3 \gset
SELECT public.fabrication_metiers_enregistrer(:'p1', ARRAY[1,3]);
SELECT pg_temp.moi(NULL);
UPDATE public.fabrication_piece_metiers SET statut='termine', termine_le=now(), validation_id=gen_random_uuid(), termine_par=:'admin', termine_par_libelle='Ada Fictive' WHERE piece_id=:'p1' AND metier_id=1;
CREATE FUNCTION pg_temp.v(_p uuid) RETURNS int LANGUAGE sql AS $$ SELECT version_liste FROM public.fabrication_pieces WHERE id=_p $$;
CREATE FUNCTION pg_temp.etat(_p uuid) RETURNS text LANGUAGE sql AS $$ SELECT concat_ws('|',trim_scale(quantite),dimensions,finition,emplacement,note_atelier,nom,code,
  (SELECT string_agg(metier_id::text,',' ORDER BY metier_id) FROM public.fabrication_piece_metiers WHERE piece_id=_p AND actif)) FROM public.fabrication_pieces WHERE id=_p $$;
-- Une confirmation du connecteur : contexte ouvert pour CET outil dans la transaction, puis dispatch (comme mcp_execute_write_locked).
CREATE FUNCTION pg_temp.confirme(_outil text, _affaire uuid, _p jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r jsonb;
BEGIN
  INSERT INTO public.mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES (txid_current(),_outil,auth.uid(),auth.jwt()->>'client_id') ON CONFLICT DO NOTHING;
  r := public.mcp_dispatch_write(_outil, _p, _affaire, NULL);
  DELETE FROM public.mcp_write_dispatch_context WHERE txid=txid_current();
  RETURN r;
END $$;
CREATE FUNCTION pg_temp.args(_piece uuid, _valeurs jsonb, _metiers jsonb DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('piece_id',_piece,'version_liste',pg_temp.v(_piece),'valeurs',_valeurs) || CASE WHEN _metiers IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('metiers',_metiers) END $$;
SELECT count(*) AS j0 FROM public.fabrication_journal \gset
SELECT pg_temp.etat(:'p1') AS e1_0, pg_temp.etat(:'p2') AS e2_0, pg_temp.etat(:'p3') AS e3_0 \gset

-- ===================== Refus =====================
SELECT pg_temp.moi(:'admin','client-fictif');
SELECT pg_temp.refuse_avec(format('SELECT public.mcp_fabrication_piece_modifier(%L,%L)', :'a1', pg_temp.args(:'p1','{"finition":"Laqué"}')), 'hors confirmation');
SELECT pg_temp.refuse_avec(format('SELECT public.fabrication_piece_enregistrer(%L,%L,%s,%L)', :'a1', :'p1', pg_temp.v(:'p1'), '{"finition":"Laqué"}'), 'accès refusé');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_plan_rattacher', :'a1', pg_temp.args(:'p1','{"finition":"Laqué"}')), '');
SELECT pg_temp.egal('8. hors confirmation, bureau fermé au jeton, autre outil : rien écrit', pg_temp.etat(:'p1'), :'e1_0');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_piece_modifier', :'a1', pg_temp.args(:'p1','{"nom":"Renommé"}')), 'Champ non modifiable');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_piece_modifier', :'a1', pg_temp.args(:'p1','{"code":"Z9"}')), 'Champ non modifiable');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_piece_modifier', :'a1', pg_temp.args(:'p1','{"lien_3d":"https://exemple.test"}')), 'Champ non modifiable');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_piece_modifier', :'a1', pg_temp.args(:'p1','{}')), 'Au moins un champ');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_piece_modifier', :'a1', pg_temp.args(:'p1','{"quantite":0}')), 'strictement positif');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_piece_modifier', :'a1', pg_temp.args(:'p1','{"finition":"x"}') || '{"supprimer":true}'), 'Argument refusé');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_piece_modifier', :'a1', pg_temp.args(:'p1','{"finition":"x"}') || '{"version_liste":999}'), 'nouvel aperçu');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_piece_modifier', :'a1', pg_temp.args(:'p3','{"finition":"x"}')), 'absente de ce chantier');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_piece_modifier', :'a1', pg_temp.args(:'p1','{"finition":"x"}','[3]')), 'déjà terminé');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_piece_modifier', :'a1', pg_temp.args(:'p1','{"finition":"x"}','[1,3,7]')), 'Métiers atelier');
SELECT pg_temp.egal('9. dix refus : pièce inchangée (y compris quand le refus vient des métiers, après les champs)', pg_temp.etat(:'p1'), :'e1_0');
-- Sans droit d'écriture du connecteur.
SELECT pg_temp.moi(:'e1','client-fictif');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_piece_modifier', :'a1', pg_temp.args(:'p1','{"finition":"x"}')), 'refus');
-- Connexion révoquée.
SELECT pg_temp.moi(NULL);
UPDATE public.mcp_connections SET revoked_at=now() WHERE user_id=:'admin';
SELECT pg_temp.moi(:'admin','client-fictif');
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_piece_modifier', :'a1', pg_temp.args(:'p1','{"finition":"x"}')), 'refus');
SELECT pg_temp.moi(NULL);
UPDATE public.mcp_connections SET revoked_at=NULL WHERE user_id=:'admin';
SELECT pg_temp.egal('10. sans droit ou connexion révoquée : rien écrit', pg_temp.etat(:'p1'), :'e1_0');
SELECT pg_temp.egal('11. aucun refus n''a laissé de ligne au journal de fabrication', (SELECT count(*) FROM public.fabrication_journal), :j0::bigint);

-- ===================== Écritures confirmées =====================
SELECT pg_temp.moi(:'admin','client-fictif');
SELECT pg_temp.v(:'p1') AS v0 \gset
SELECT pg_temp.confirme('fabrication_piece_modifier', :'a1', pg_temp.args(:'p1','{"quantite":3,"dimensions":"2000 x 600 x 900","finition":"Laqué noir","emplacement":"Travée B","note_atelier":"Chants arrondis"}')) AS r1 \gset
SELECT pg_temp.egal('12. cinq champs écrits, nom, code et métiers intacts', pg_temp.etat(:'p1'), '3|2000 x 600 x 900|Laqué noir|Travée B|Chants arrondis|Comptoir fictif|A1|1,3');
SELECT pg_temp.egal('13. réponse : champs modifiés, pas de métiers quand la liste n''est pas fournie', (:'r1'::jsonb->'champs_modifies')::text || '/' || coalesce(:'r1'::jsonb->>'metiers','aucun'), '["dimensions", "emplacement", "finition", "note_atelier", "quantite"]/aucun');
SELECT pg_temp.egal('14. la version de la pièce a avancé (une ancienne confirmation est refusée)', pg_temp.v(:'p1') > :v0, true);
SELECT pg_temp.refuse_avec(format('SELECT pg_temp.confirme(%L,%L,%L)', 'fabrication_piece_modifier', :'a1', jsonb_build_object('piece_id',:'p1','version_liste',:v0,'valeurs','{"finition":"x"}'::jsonb)), 'nouvel aperçu');
SELECT pg_temp.confirme('fabrication_piece_modifier', :'a1', pg_temp.args(:'p1','{"note_atelier":"Note 2"}','[1,3,5]')) AS r2 \gset
SELECT pg_temp.egal('15. métiers appliqués seulement quand ils sont fournis (ajout de 5, 1 terminé conservé)', pg_temp.etat(:'p1'), '3|2000 x 600 x 900|Laqué noir|Travée B|Note 2|Comptoir fictif|A1|1,3,5');
SELECT pg_temp.egal('16. le métier terminé reste terminé', (SELECT statut FROM public.fabrication_piece_metiers WHERE piece_id=:'p1' AND metier_id=1), 'termine');
SELECT pg_temp.egal('17. autres pièces et autre chantier intacts', pg_temp.etat(:'p2') || '/' || pg_temp.etat(:'p3'), :'e2_0' || '/' || :'e3_0');
SELECT pg_temp.egal('18. journal de fabrication : mêmes lignes que depuis le bureau (2 modifications + 1 métiers)', (SELECT string_agg(x, ',' ORDER BY x) FROM (SELECT j.evenement x FROM public.fabrication_journal j WHERE j.piece_id=:'p1' OFFSET 0) s WHERE x IN ('modifie','metiers') ), 'metiers,metiers,modifie,modifie');
SELECT pg_temp.egal('19. après la confirmation, le jeton ne peut plus écrire', (SELECT count(*) FROM public.mcp_write_dispatch_context), 0::bigint);
SELECT pg_temp.refuse_avec(format('SELECT public.mcp_fabrication_piece_modifier(%L,%L)', :'a1', pg_temp.args(:'p1','{"finition":"x"}')), 'hors confirmation');
-- Le bureau (sans jeton) fonctionne comme avant.
SELECT pg_temp.moi(:'admin');
SELECT public.fabrication_piece_enregistrer(:'a1', :'p2', pg_temp.v(:'p2'), '{"nom":"Socle renommé au bureau"}');
SELECT pg_temp.egal('20. le bureau garde tous ses champs (renommage)', (SELECT nom FROM public.fabrication_pieces WHERE id=:'p2'), 'Socle renommé au bureau');
\echo ESSAI TERMINÉ
