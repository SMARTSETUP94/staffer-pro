-- Essais « déplacer un devis déjà révisé » sur BASE JETABLE locale uniquement (structure seule, données 100 % fictives).
-- Le script constate d'abord le refus actuel, charge la proposition au milieu, puis joue les contrôles.
\ir donnees-fictives.sql
\set admin '00000000-0000-0000-0000-0000000000a1'
\set c1 '00000000-0000-0000-0000-0000000000c1'
\set k1 '00000000-0000-0000-0000-00000000c111'
\set o1 '00000000-0000-0000-0000-0000000aff81'
\set o2 '00000000-0000-0000-0000-0000000aff82'
\set o3 '00000000-0000-0000-0000-0000000aff83'
\set s1 '00000000-0000-0000-0000-0000000aff84'
\set s2 '00000000-0000-0000-0000-0000000aff85'
CREATE OR REPLACE FUNCTION pg_temp.nums(_a uuid) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(d.numero||'['||d.statut_redaction||']', ' ' ORDER BY f.rang, d.revision) FROM public.devis d JOIN public.devis_familles f ON f.id=d.famille_id WHERE d.affaire_id=_a $$;
-- Empreinte d'un devis hors champs écrits par un déplacement.
CREATE OR REPLACE FUNCTION pg_temp.fige(_d uuid) RETURNS text LANGUAGE sql AS $$
  SELECT md5((to_jsonb(d) - ARRAY['affaire_id','numero','anciens_numeros','version','client_id','contact_id','updated_at','modifie_par_humain_le','modifie_par_humain_id'])::text) FROM public.devis d WHERE d.id=_d $$;
CREATE OR REPLACE FUNCTION pg_temp.contenu(_d uuid) RETURNS text LANGUAGE sql AS $$
  SELECT md5(coalesce(string_agg(l.id::text||l.libelle||l.quantite::text||coalesce(h.heures::text,''), '' ORDER BY l.id, h.id),'')) FROM public.devis_lignes l LEFT JOIN public.devis_heures h ON h.ligne_id=l.id WHERE l.devis_id=_d $$;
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
  (:'o1','9801','9801','Opportunité fictive 81','opportunite','a_faire',:'c1',:'k1'),(:'o2','9802','9802','Opportunité fictive 82','opportunite','a_faire',:'c1',:'k1'),
  (:'o3','9803','9803','Opportunité fictive 83','opportunite','a_faire',:'c1',:'k1');
INSERT INTO public.affaires(id,numero,nom,phase,charge_affaires_id,client_id) VALUES
  (:'s1','6081','Chantier fictif 81','signe',:'c1',:'k1'),(:'s2','6082','Chantier fictif 82','signe',:'c1',:'k1');
SELECT set_config('app.devis_rpc','',false);

-- ===== Mise en place : un devis révisé deux fois (R1 et R2 « Remplacé », R3 brouillon) et son option révisée =====
SELECT pg_temp.moi(:'c1');
SELECT public.devis_creer(:'o1') AS a1 \gset
SELECT pg_temp.objet(:'a1');
SELECT public.devis_nouvelle_version(:'a1') AS a2 \gset
SELECT public.devis_nouvelle_version(:'a2') AS a3 \gset
SELECT public.devis_creer_separe(:'o1','option',:'a3','Option fictive A') AS b1 \gset
SELECT pg_temp.objet(:'b1');
SELECT public.devis_nouvelle_version(:'b1') AS b2 \gset
SELECT pg_temp.egal('mise en place', pg_temp.nums(:'o1'), '9801-01-R1[remplace] 9801-01-R2[remplace] 9801-01-R3[brouillon] 9801-02-R1[remplace] 9801-02-R2[brouillon]');
SELECT pg_temp.fige(:'a1') AS f_a1, pg_temp.fige(:'a2') AS f_a2, pg_temp.fige(:'a3') AS f_a3, pg_temp.fige(:'b1') AS f_b1, pg_temp.contenu(:'a1') AS c_a1, pg_temp.contenu(:'b1') AS c_b1 \gset

-- ===== AVANT la proposition : le refus constaté =====
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'a3',:'o2','regroupement'), 'Devis remplacé : lecture seule');
SELECT pg_temp.egal('avant : refus sans effet', pg_temp.nums(:'o1'), '9801-01-R1[remplace] 9801-01-R2[remplace] 9801-01-R3[brouillon] 9801-02-R1[remplace] 9801-02-R2[brouillon]');

-- ===== Proposition chargée telle quelle =====
\ir ../../docs/propositions/devis-deplacer-revise-a-approuver.sql

-- ===== 1. Le devis révisé se déplace, avec toutes ses révisions et son option =====
SELECT pg_temp.moi(:'c1');
SELECT public.devis_deplacer(:'a3',:'o2','regroupement') AS r1 \gset
SELECT pg_temp.egal('1. famille entière déplacée et renumérotée', pg_temp.nums(:'o2'), '9802-01-R1[remplace] 9802-01-R2[remplace] 9802-01-R3[brouillon] 9802-02-R1[remplace] 9802-02-R2[brouillon]');
SELECT pg_temp.egal('1. plus rien à l''origine', coalesce(pg_temp.nums(:'o1'),'rien'), 'rien');
SELECT pg_temp.egal('1. versions déplacées', (:'r1'::jsonb->>'versions_deplacees')::int, 5);
SELECT pg_temp.egal('1. anciens numéros en trace', (SELECT string_agg(anciens_numeros[1],' ' ORDER BY numero) FROM public.devis WHERE affaire_id=:'o2'), '9801-01-R1 9801-01-R2 9801-01-R3 9801-02-R1 9801-02-R2');
SELECT pg_temp.egal('1. R1 remplacé : rien d''autre n''a changé', pg_temp.fige(:'a1'), :'f_a1');
SELECT pg_temp.egal('1. R2 remplacé : rien d''autre n''a changé', pg_temp.fige(:'a2'), :'f_a2');
SELECT pg_temp.egal('1. R3 en cours : rien d''autre n''a changé', pg_temp.fige(:'a3'), :'f_a3');
SELECT pg_temp.egal('1. option remplacée : rien d''autre n''a changé', pg_temp.fige(:'b1'), :'f_b1');
SELECT pg_temp.egal('1. lignes et heures du devis remplacé intactes', pg_temp.contenu(:'a1'), :'c_a1');
SELECT pg_temp.egal('1. lignes et heures de l''option remplacée intactes', pg_temp.contenu(:'b1'), :'c_b1');
SELECT pg_temp.egal('1. journal du déplacement', (SELECT count(*) FROM public.devis_deplacements_journal WHERE devis_id=:'a3')::int, 1);
SELECT pg_temp.egal('1. journal : 5 numéros', (SELECT jsonb_array_length(consequences->'numeros') FROM public.devis_deplacements_journal WHERE devis_id=:'a3'), 5);
SELECT pg_temp.egal('1. note à l''origine', (SELECT count(*) FROM public.opportunite_actions WHERE affaire_id=:'o1' AND texte LIKE 'Devis 9801-01-R3 et ses 4 autres versions déplacé vers l''affaire 9802 %')::int, 1);
SELECT pg_temp.egal('1. note à l''arrivée', (SELECT count(*) FROM public.opportunite_actions WHERE affaire_id=:'o2' AND texte LIKE 'Devis 9802-01-R3 (anciennement 9801-01-R3)%')::int, 1);
SELECT pg_temp.egal('1. origine vide archivée', (SELECT archived_at IS NOT NULL FROM public.affaires WHERE id=:'o1'), true);
SELECT pg_temp.egal('1. autorisation retirée après l''écriture', coalesce(current_setting('app.devis_deplacement',true),''), '');

-- ===== 2. Un devis remplacé reste en lecture seule pour tout le reste =====
SELECT pg_temp.refuse_avec(format('UPDATE public.devis SET libelle=''Modifié'' WHERE id=%L',:'a1'), 'Devis remplacé : lecture seule');
SELECT set_config('app.devis_rpc','on',false);
SELECT pg_temp.refuse_avec(format('UPDATE public.devis SET libelle=''Modifié'' WHERE id=%L',:'a1'), 'Devis remplacé : lecture seule');
SELECT pg_temp.refuse_avec(format('UPDATE public.devis SET statut_redaction=''brouillon'' WHERE id=%L',:'a1'), 'Devis remplacé : lecture seule');
SELECT pg_temp.refuse_avec(format('UPDATE public.devis SET numero=''9999-R1'' WHERE id=%L',:'a1'), 'Devis remplacé : lecture seule');
-- même avec l'autorisation de déplacement, le contenu et le statut ne se modifient pas
SELECT set_config('app.devis_deplacement','on',false);
SELECT pg_temp.refuse_avec(format('UPDATE public.devis SET libelle=''Modifié'' WHERE id=%L',:'a1'), 'Devis remplacé : lecture seule');
SELECT pg_temp.refuse_avec(format('UPDATE public.devis SET statut_redaction=''brouillon'' WHERE id=%L',:'a1'), 'Devis remplacé : lecture seule');
SELECT pg_temp.refuse_avec(format('UPDATE public.devis SET remise_valeur=10, numero=''9999-R1'' WHERE id=%L',:'a1'), 'Devis remplacé : lecture seule');
SELECT set_config('app.devis_deplacement','',false);
SELECT set_config('app.devis_rpc','',false);
-- l'autorisation seule ne lève pas l'interdiction d'écrire hors éditeur
SELECT set_config('app.devis_deplacement','on',false);
SELECT pg_temp.refuse_avec(format('UPDATE public.devis SET numero=''9999-R1'' WHERE id=%L',:'a1'), 'écriture directe interdite');
SELECT set_config('app.devis_deplacement','',false);
SELECT pg_temp.egal('2. rien n''a bougé', pg_temp.nums(:'o2'), '9802-01-R1[remplace] 9802-01-R2[remplace] 9802-01-R3[brouillon] 9802-02-R1[remplace] 9802-02-R2[brouillon]');
SELECT pg_temp.egal('2. empreinte du devis remplacé', pg_temp.fige(:'a1'), :'f_a1');

-- ===== 3. Droits et blocages inchangés =====
SELECT pg_temp.moi('00000000-0000-0000-0000-0000000000c2');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'a3',:'o3','regroupement'), 'Réservé aux admins');
SELECT pg_temp.moi(:'c1','client-claude');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'a3',:'o3','regroupement'), 'réservé à l''application');
SELECT pg_temp.moi(:'c1');
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,NULL)',:'a3',:'o3'), 'Motif obligatoire');

-- ===== 4. Devis signé déjà révisé (R1 « Remplacé », R2 signé) d'un chantier signé vers un autre chantier signé =====
SELECT public.devis_creer(:'s1') AS g1 \gset
SELECT pg_temp.objet(:'g1');
SELECT public.devis_nouvelle_version(:'g1') AS g2 \gset
SELECT set_config('app.devis_rpc','on',false);
UPDATE public.devis SET statut_redaction='transfere', date_envoi=current_date WHERE id=:'g2';
UPDATE public.devis SET statut_redaction='signe', date_signature=current_date WHERE id=:'g2';
SELECT set_config('app.devis_rpc','',false);
SELECT pg_temp.egal('4. mise en place', pg_temp.nums(:'s1'), '6081-01-R1[remplace] 6081-01-R2[signe]');
SELECT pg_temp.etat_fab(:'s1') AS fab_avant, pg_temp.fige(:'g1') AS f_g1, pg_temp.fige(:'g2') AS f_g2 \gset
SELECT public.devis_deplacer(:'g2',:'s2','erreur_rattachement') AS r4 \gset
SELECT pg_temp.egal('4. famille signée déplacée', pg_temp.nums(:'s2'), '6082-01-R1[remplace] 6082-01-R2[signe]');
SELECT pg_temp.egal('4. R1 remplacé inchangé', pg_temp.fige(:'g1'), :'f_g1');
SELECT pg_temp.egal('4. R2 signé inchangé', pg_temp.fige(:'g2'), :'f_g2');
SELECT pg_temp.egal('4. fabrication suivie sans doublon', pg_temp.etat_fab(:'s2'), :'fab_avant');
SELECT pg_temp.egal('4. plus de pièce à l''origine', pg_temp.etat_fab(:'s1'), '0 pièces / 0 validations');
-- un devis signé ne va toujours pas vers une opportunité non signée
SELECT pg_temp.refuse_avec(format('SELECT public.devis_deplacer(%L,%L,%L)',:'g2',:'o3','regroupement'), '');
SELECT pg_temp.egal('4. refus sans effet', pg_temp.nums(:'s2'), '6082-01-R1[remplace] 6082-01-R2[signe]');

-- ===== 5. Protections =====
SELECT pg_temp.egal('5. déclencheurs des devis actifs', (SELECT count(*) FILTER (WHERE tgenabled='O')||'/'||count(*) FROM pg_trigger WHERE tgrelid='public.devis'::regclass AND NOT tgisinternal), '12/12');
SELECT pg_temp.egal('5. déplacement toujours fermé aux visiteurs', has_function_privilege('anon','public.devis_deplacer(uuid,uuid,text,text,text,boolean)','EXECUTE'), false);
\echo TOUS LES ESSAIS « DÉPLACER UN DEVIS RÉVISÉ » SONT PASSÉS
