-- Données 100 % fictives pour la BASE JETABLE locale (jamais exécuté sur la base réelle).
\set ON_ERROR_STOP 1
\set QUIET 1
SET client_min_messages = warning;
CREATE OR REPLACE FUNCTION pg_temp.moi(_u uuid, _client text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', coalesce(_u::text,''), false),
         set_config('request.jwt.claims', CASE WHEN _client IS NULL THEN '{}' ELSE json_build_object('client_id',_client)::text END, false) $$;
CREATE OR REPLACE FUNCTION pg_temp.refuse_avec(_sql text, _attendu text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE _sql; EXCEPTION WHEN others THEN
    IF SQLERRM NOT ILIKE '%'||_attendu||'%' THEN RAISE EXCEPTION 'Refus inattendu : % (attendu : %)', SQLERRM, _attendu; END IF; RETURN; END;
  RAISE EXCEPTION 'Aurait dû être refusé : %', _sql;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.egal(_nom text, _a anyelement, _b anyelement) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF _a IS DISTINCT FROM _b THEN RAISE EXCEPTION 'ÉCHEC % : % au lieu de %', _nom, _a, _b; END IF; RAISE WARNING 'ok  %', _nom; END $$;

-- Comptes fictifs : admin, chargée d'affaires, autre commercial (pas sur l'affaire).
INSERT INTO auth.users(id,email) VALUES
 ('00000000-0000-0000-0000-0000000000a1','admin@exemple.test'),('00000000-0000-0000-0000-0000000000c1','chargee@exemple.test'),
 ('00000000-0000-0000-0000-0000000000c2','autre@exemple.test') ON CONFLICT DO NOTHING;
INSERT INTO public.profiles(id,email,full_name) VALUES
 ('00000000-0000-0000-0000-0000000000a1','admin@exemple.test','Ada Fictive'),('00000000-0000-0000-0000-0000000000c1','chargee@exemple.test','Chloé Exemple'),
 ('00000000-0000-0000-0000-0000000000c2','autre@exemple.test','Bruno Inventé') ON CONFLICT (id) DO UPDATE SET full_name=EXCLUDED.full_name;
INSERT INTO public.user_roles(user_id,role) VALUES ('00000000-0000-0000-0000-0000000000a1','admin'),
 ('00000000-0000-0000-0000-0000000000c1','commercial'),('00000000-0000-0000-0000-0000000000c2','commercial') ON CONFLICT DO NOTHING;
INSERT INTO public.devis_postes_ref(id,code,libelle,metier_id) VALUES ('00000000-0000-0000-0000-00000000f001','MEN-FICTIF','Menuiserie fictive',1) ON CONFLICT DO NOTHING;
-- Taux de vente fictif : 50 € de l'heure, porté par chaque ligne d'heures.
-- Chiffre signé d'un chantier : somme du net HT des devis au statut « signé » (règle des listes de devis filtrées sur « Signé »).
CREATE OR REPLACE FUNCTION pg_temp.ca_signe(_a uuid) RETURNS numeric LANGUAGE sql AS $$
  SELECT coalesce(sum((public.devis_calculer_interne(d.id)->>'net_ht')::numeric),0)::numeric(12,2) FROM public.devis d
  WHERE d.affaire_id=_a AND d.redige_dans_staffing AND NOT d.est_modele AND d.supprime_le IS NULL AND d.statut_redaction='signe' $$;
CREATE OR REPLACE FUNCTION pg_temp.phase(_a uuid) RETURNS text LANGUAGE sql AS $$ SELECT phase::text||'/'||statut::text FROM public.affaires WHERE id=_a $$;

-- Fabrique un chantier signé fictif avec un devis signé de deux objets, puis reprend la fabrication comme l'application.
CREATE OR REPLACE FUNCTION pg_temp.chantier(_n int, _nb_devis int DEFAULT 1) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE a uuid := ('00000000-0000-0000-0000-0000000aff'||lpad(_n::text,2,'0'))::uuid; d uuid; l uuid; i int; j int;
BEGIN
  PERFORM set_config('app.devis_rpc','on',false);
  INSERT INTO public.affaires(id,numero,nom,phase,charge_affaires_id) VALUES (a,'60'||lpad(_n::text,2,'0'),'Chantier fictif '||_n,'signe','00000000-0000-0000-0000-0000000000c1');
  FOR i IN 1.._nb_devis LOOP
    d := ('00000000-0000-0000-0000-0000000d'||lpad(_n::text,2,'0')||lpad(i::text,2,'0'))::uuid;
    INSERT INTO public.devis(id,affaire_id,numero,libelle,redige_dans_staffing,version,statut_redaction,date_devis,auteur_id)
    VALUES (d,a,'DS-FICTIF-'||_n||'-'||i,'Devis fictif',true,i,'transfere',current_date,'00000000-0000-0000-0000-0000000000a1');
    FOR j IN 1..2 LOOP
      INSERT INTO public.devis_lignes(devis_id,type,ordre,libelle,quantite) VALUES (d,'objet',j,'Objet fictif '||i||'.'||j,1) RETURNING id INTO l;
      INSERT INTO public.devis_heures(ligne_id,poste_id,niveau,heures,par_unite,taux_vente) VALUES (l,'00000000-0000-0000-0000-00000000f001','standard',4,true,50);
    END LOOP;
    UPDATE public.devis SET statut_redaction='signe', date_signature=current_date WHERE id=d;  -- déclenche la reprise réelle
  END LOOP;
  RETURN a;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.valider_une_piece(_devis uuid) RETURNS void LANGUAGE sql AS $$
  UPDATE public.fabrication_piece_metiers m SET statut='termine', validation_id=gen_random_uuid(), termine_le=now(),
    termine_par='00000000-0000-0000-0000-0000000000a1', termine_par_libelle='Ada Fictive'
  WHERE (m.piece_id,m.metier_id) IN (SELECT p.id,1 FROM public.fabrication_pieces p JOIN public.devis_lignes l ON l.id=p.devis_ligne_id WHERE l.devis_id=_devis ORDER BY p.ordre LIMIT 1) $$;
CREATE OR REPLACE FUNCTION pg_temp.etat_fab(_a uuid) RETURNS text LANGUAGE sql AS $$
  SELECT (SELECT count(*) FROM public.fabrication_pieces WHERE affaire_id=_a AND supprime_le IS NULL)||' pièces / '||
         (SELECT count(*) FROM public.fabrication_piece_metiers m JOIN public.fabrication_pieces p ON p.id=m.piece_id WHERE p.affaire_id=_a AND m.statut='termine')||' validations' $$;

SELECT pg_temp.moi('00000000-0000-0000-0000-0000000000a1');
SELECT pg_temp.chantier(1) AS a1 \gset
SELECT pg_temp.chantier(2,1) AS a2 \gset
SELECT pg_temp.chantier(3) AS a3 \gset
SELECT pg_temp.chantier(4) AS a4 \gset
SELECT pg_temp.chantier(5) AS a5 \gset
\set d1 '00000000-0000-0000-0000-0000000d0101'
\set d2 '00000000-0000-0000-0000-0000000d0201'
\set d2b '00000000-0000-0000-0000-0000000d0299'
\set d3 '00000000-0000-0000-0000-0000000d0301'
\set d4 '00000000-0000-0000-0000-0000000d0401'
\set d5 '00000000-0000-0000-0000-0000000d0501'
-- Chantier 2 : second devis signé indépendant (supplément, autre famille).
SELECT set_config('app.devis_rpc','on',false);
INSERT INTO public.devis(id,affaire_id,numero,libelle,redige_dans_staffing,version,statut_redaction,auteur_id) VALUES (:'d2b',:'a2','DS-FICTIF-2-SUP','Supplément fictif',true,2,'signe','00000000-0000-0000-0000-0000000000a1');
WITH l AS (INSERT INTO public.devis_lignes(devis_id,type,ordre,libelle,quantite) VALUES (:'d2b','objet',1,'Supplément fictif',1) RETURNING id)
INSERT INTO public.devis_heures(ligne_id,poste_id,niveau,heures,par_unite,taux_vente) SELECT id,'00000000-0000-0000-0000-00000000f001','standard',12,true,50 FROM l;
-- Chantier 3 : devis transféré à Pennylane (identifiants fictifs).
UPDATE public.devis SET pennylane_quote_id='PL-FICTIF-1', pennylane_numero='D-FICTIF-0001', pennylane_lien='https://exemple.test/pl/1', pennylane_etat='transfere' WHERE id=:'d3';
SELECT pg_temp.valider_une_piece(:'d4');
SELECT set_config('app.devis_rpc','',false);

