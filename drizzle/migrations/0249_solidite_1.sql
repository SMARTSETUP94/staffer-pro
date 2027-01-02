-- Lot 2.39 — Solidité 1. PROPOSITION AUTONOME, NE PAS APPLIQUER SANS ACCORD.
-- Aucun changement de tâche dans ce fichier. La bascule gérée ne peut pas être écrite
-- sans son outil dédié : suivre docs/solidite/bascule-releve.md.
-- Le drapeau reste faux : le relevé historique continue jusqu'à cette manœuvre.
CREATE TABLE public.solidite_releve (id boolean PRIMARY KEY DEFAULT true CHECK(id), garde boolean NOT NULL DEFAULT false, en_cours uuid, pris_le timestamptz, fini_le timestamptz);
ALTER TABLE public.solidite_releve ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.solidite_releve FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO public.solidite_releve(id) VALUES(true);
CREATE FUNCTION public.solidite_releve_etat() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$
 SELECT jsonb_build_object('garde',garde) FROM solidite_releve WHERE id $f$;
CREATE FUNCTION public.solidite_releve_prendre() RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE r solidite_releve; c uuid:=gen_random_uuid(); BEGIN
 SELECT * INTO r FROM solidite_releve WHERE id FOR UPDATE;
 -- un relevé coupé net ne bloque jamais les suivants : son verrou tombe au bout de quinze minutes
 IF (r.en_cours IS NOT NULL AND r.pris_le > clock_timestamp()-interval '15 minutes') OR r.fini_le > clock_timestamp()-interval '1 minute' THEN RETURN NULL; END IF;
 UPDATE solidite_releve SET en_cours=c,pris_le=clock_timestamp() WHERE id; RETURN c;
END $f$;
-- un relevé raté libère le verrou sans compter comme fait : on peut relancer tout de suite
CREATE FUNCTION public.solidite_releve_finir(_cle uuid,_reussi boolean DEFAULT true) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $f$
 UPDATE solidite_releve SET en_cours=NULL,pris_le=NULL,fini_le=CASE WHEN _reussi THEN clock_timestamp() ELSE fini_le END WHERE id AND en_cours=_cle $f$;
REVOKE ALL ON FUNCTION public.solidite_releve_etat(),public.solidite_releve_prendre(),public.solidite_releve_finir(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.solidite_releve_etat(),public.solidite_releve_prendre(),public.solidite_releve_finir(uuid,boolean) TO service_role;

-- Lecteurs : mêmes signatures, mêmes droits, aucun accès supplémentaire.
CREATE OR REPLACE FUNCTION public.opportunites_planning_lire()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_couts boolean; v_params jsonb; v_rows jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT current_user_has_capability('opportunites.planning.view') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE='42501';
  END IF;
  v_couts := current_user_has_capability('devis.couts');

  SELECT coalesce(jsonb_object_agg(cle, valeur),'{}'::jsonb) INTO v_params
    FROM v_devis_parametres_courants WHERE cle LIKE 'opp_plan_%' OR cle LIKE 'proba_%';

  WITH a AS (
    SELECT a.id, a.numero, a.nom, a.statut_opportunite::text st, a.taille::text taille,
           a.date_montage, a.date_demontage, a.date_evenement_debut, a.date_evenement_fin,
           a.charge_affaires_id, a.client_id
      FROM affaires a
     WHERE a.typologie = 'prototype' AND a.archived_at IS NULL
       AND a.statut_opportunite IN ('a_faire','envoye','a_l_etude','presque_gagne')
       AND coalesce(a.numero,'') NOT IN ('9440','9462')),
  -- la dernière version de chaque famille ; puis ce qui compte : ni refusé, ni option que personne n'a choisie
  v AS (
    SELECT DISTINCT ON (dv.affaire_id, coalesce(dv.famille_id,dv.id)) dv.affaire_id, dv.id, dv.numero, dv.montant_ht, dv.redige_dans_staffing, dv.version, dv.created_at,
           coalesce(dv.statut_redaction::text,'')<>'refuse' AND (coalesce(f.type,'principal')<>'option' OR dv.statut_redaction::text='signe') AS bon
      FROM devis dv JOIN a ON a.id=dv.affaire_id LEFT JOIN devis_familles f ON f.id=dv.famille_id
     WHERE dv.supprime_le IS NULL AND NOT coalesce(dv.est_modele,false)
     ORDER BY dv.affaire_id, coalesce(dv.famille_id,dv.id), dv.version DESC NULLS LAST, dv.created_at DESC, dv.id),
  -- un ancien devis importé ne s'ajoute pas à un devis rédigé dans Staffing
  w AS (SELECT v.*, bon AND (redige_dans_staffing OR NOT bool_or(redige_dans_staffing) OVER (PARTITION BY affaire_id)) AS compte FROM v),
  x AS (SELECT w.*, bool_or(compte) OVER (PARTITION BY affaire_id) AS reste, row_number() OVER (PARTITION BY affaire_id ORDER BY created_at DESC, version DESC, id) AS rang FROM w),
  -- s'il ne reste rien qui compte, le dernier créé, comme avant
  d AS (SELECT affaire_id, id, numero, montant_ht, redige_dans_staffing, version, created_at FROM x WHERE compte OR (NOT reste AND rang=1)),
  c0 AS (SELECT d.*, CASE WHEN d.redige_dans_staffing THEN devis_calculer_interne(d.id) END calc FROM d),
  c AS (
    SELECT c0.affaire_id,(array_agg(c0.id ORDER BY c0.created_at DESC,c0.version DESC,c0.id))[1] id,
      CASE WHEN count(*)=1 THEN max(c0.montant_ht) ELSE sum(coalesce(c0.montant_ht,(c0.calc->>'net_ht')::numeric)) END montant_ht,
      CASE WHEN count(*)=1 THEN (array_agg(c0.calc))[1] ELSE jsonb_build_object('heures_metier',
        (SELECT coalesce(jsonb_object_agg(k,h),'{}') FROM (SELECT e.key k,sum(e.value::numeric) h FROM c0 x CROSS JOIN LATERAL jsonb_each_text(coalesce(x.calc->'heures_metier','{}')) e WHERE x.affaire_id=c0.affaire_id GROUP BY e.key) z)) END calc,
      count(*) nb,jsonb_agg(jsonb_build_object('id',c0.id,'numero',c0.numero,'version',c0.version) ORDER BY c0.numero,c0.id) comptes
    FROM c0 GROUP BY c0.affaire_id),
  lt AS (
    WITH RECURSIVE t AS (
      SELECT l.id, l.devis_id, (l.type='option' AND NOT l.option_incluse) opt, l.quantite::numeric q
        FROM devis_lignes l JOIN d ON d.id=l.devis_id WHERE l.parent_id IS NULL AND l.supprime_le IS NULL
      UNION ALL
      SELECT l.id, t.devis_id, t.opt OR (l.type='option' AND NOT l.option_incluse), t.q*coalesce(l.quantite,1)
        FROM devis_lignes l JOIN t ON l.parent_id=t.id WHERE l.supprime_le IS NULL)
    SELECT * FROM t WHERE NOT opt),
  mat AS (
    SELECT d.affaire_id, jsonb_agg(jsonb_build_object(
             'materiau_id', m.materiau_id, 'designation', m.designation, 'unite', m.unite,
             'fournisseur', m.fournisseur,
             'quantite', round(m.quantite*coalesce(lt.q,1),3),
             'prix_achat', CASE WHEN v_couts THEN m.prix_achat END,
             'a_prix', coalesce(m.prix_achat,0) > 0) ORDER BY m.designation) j
      FROM devis_materiaux m JOIN lt ON lt.id=m.ligne_id JOIN d ON d.id=lt.devis_id
     WHERE m.supprime_le IS NULL AND coalesce(m.quantite,0) <> 0
     GROUP BY d.affaire_id),
  lib AS (
    SELECT d.affaire_id, jsonb_agg(jsonb_build_object(
             'designation', x.designation, 'unite', x.unite, 'categorie', x.categorie,
             'quantite', round(x.quantite*CASE WHEN x.par_unite THEN coalesce(lt.q,1) ELSE 1 END,3)) ORDER BY x.designation) j
      FROM devis_lignes_libres x JOIN lt ON lt.id=x.ligne_id JOIN d ON d.id=lt.devis_id
     WHERE x.supprime_le IS NULL
     GROUP BY d.affaire_id),
  act AS (
    SELECT DISTINCT ON (o.affaire_id) o.affaire_id, jsonb_build_object('type',o.type,'texte',left(o.texte,300),'due',o.prochaine_action_due_le,'date',o.date) j
      FROM opportunite_actions o JOIN a ON a.id=o.affaire_id
     ORDER BY o.affaire_id, (o.prochaine_action_due_le IS NULL OR o.prochaine_action_due_le < current_date), o.prochaine_action_due_le, o.date DESC)
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'affaire_id', a.id, 'numero', a.numero, 'nom', a.nom, 'statut', a.st, 'taille', a.taille,
      'date_montage', a.date_montage, 'date_demontage', a.date_demontage,
      'date_evenement_debut', a.date_evenement_debut, 'date_evenement_fin', a.date_evenement_fin,
      'charge_affaires_id', a.charge_affaires_id,
      'charge_affaires_nom', (SELECT pr.full_name FROM profiles pr WHERE pr.id=a.charge_affaires_id),
      'client_nom', (SELECT coalesce(cl.raison_sociale, cl.nom) FROM clients cl WHERE cl.id=a.client_id),
      'devis_id', c.id,
      'montant_ht', CASE WHEN v_couts THEN coalesce(c.montant_ht, (c.calc->>'net_ht')::numeric) END,
      'heures_fabrication', (SELECT coalesce(sum(value::numeric),0) FROM jsonb_each_text(coalesce(c.calc->'heures_metier','{}'::jsonb)) WHERE key IN ('1','2','3','4','5','9')),
      'materiaux', coalesce(mat.j,'[]'::jsonb),
      'autres_lignes', coalesce(lib.j,'[]'::jsonb),
      'prochaine_action', act.j) || CASE WHEN c.nb>1 THEN jsonb_build_object('devis_comptes',c.comptes) ELSE '{}'::jsonb END ORDER BY a.date_montage NULLS LAST, a.numero), '[]'::jsonb)
    INTO v_rows
    FROM a LEFT JOIN c ON c.affaire_id=a.id LEFT JOIN mat ON mat.affaire_id=a.id
           LEFT JOIN lib ON lib.affaire_id=a.id LEFT JOIN act ON act.affaire_id=a.id;

  RETURN jsonb_build_object('couts', v_couts, 'parametres', v_params, 'opportunites', v_rows);
END $function$;

CREATE OR REPLACE FUNCTION public.suivi_ecarts_lire()
 RETURNS TABLE(affaire_id uuid, numero text, nom text, client text, devis_id uuid, devis_numero text, montant_ht numeric, ecart text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH v AS (
    SELECT DISTINCT ON (dv.affaire_id,coalesce(dv.famille_id,dv.id)) dv.*, coalesce(dv.statut_redaction::text,'')<>'refuse' AND (coalesce(f.type,'principal')<>'option' OR dv.statut_redaction::text='signe') AS compte
      FROM devis dv LEFT JOIN devis_familles f ON f.id=dv.famille_id
     WHERE dv.affaire_id IS NOT NULL AND dv.supprime_le IS NULL AND dv.redige_dans_staffing AND NOT dv.est_modele
     ORDER BY dv.affaire_id,coalesce(dv.famille_id,dv.id),dv.version DESC NULLS LAST,dv.created_at DESC,dv.id),
  x AS (SELECT v.*, bool_or(compte) OVER (PARTITION BY affaire_id) AS reste, row_number() OVER (PARTITION BY affaire_id ORDER BY version DESC NULLS LAST,created_at DESC,id) AS rang FROM v),
  -- s'il ne reste rien qui compte, le dernier, comme avant : un devis refusé se signale toujours
  d AS (SELECT x.*, row_number() OVER (PARTITION BY affaire_id ORDER BY version DESC NULLS LAST,created_at DESC,id) AS rn FROM x WHERE compte OR (NOT reste AND rang=1))
  SELECT a.id, a.numero, a.nom, a.client, d.id, d.numero,
         coalesce((d.totaux_snapshot->>'net_ht')::numeric, d.montant_ht),
         x.ecart
  FROM d JOIN affaires a ON a.id=d.affaire_id
  CROSS JOIN LATERAL (VALUES
    (CASE WHEN a.phase='signe' AND d.rn=1 AND NOT EXISTS (SELECT 1 FROM devis s WHERE s.affaire_id=a.id AND s.statut_redaction='signe' AND s.supprime_le IS NULL AND NOT s.est_modele) THEN 'signe_sans_devis_signe' END),
    (CASE WHEN a.phase='opportunite' AND a.statut_opportunite='envoye' AND d.date_envoi IS NULL THEN 'envoye_sans_date' END),
    (CASE WHEN a.phase='opportunite' AND a.statut_opportunite='gagne' AND d.rn=1 THEN 'gagne_non_signe' END),
    (CASE WHEN a.phase='opportunite' AND a.statut_opportunite NOT IN ('perdu','gagne') AND d.statut_redaction='refuse' THEN 'refuse_opportunite_ouverte' END),
    (CASE WHEN (d.numero_progbat LIKE 'S%' OR d.numero_progbat_provisoire IS NOT NULL) AND coalesce(d.transfere_progbat_le, d.updated_at) < now()-interval '7 days' THEN 'progbat_provisoire' END)
  ) x(ecart)
  WHERE x.ecart IS NOT NULL
$function$;

-- Retour : extraire seulement les lignes préfixées --RETOUR.
--RETOUR CREATE OR REPLACE FUNCTION public.opportunites_planning_lire()
--RETOUR  RETURNS jsonb
--RETOUR  LANGUAGE plpgsql
--RETOUR  STABLE SECURITY DEFINER
--RETOUR  SET search_path TO 'public'
--RETOUR AS $function$
--RETOUR DECLARE v_couts boolean; v_params jsonb; v_rows jsonb;
--RETOUR BEGIN
--RETOUR   IF auth.uid() IS NULL OR NOT current_user_has_capability('opportunites.planning.view') THEN
--RETOUR     RAISE EXCEPTION 'forbidden' USING ERRCODE='42501';
--RETOUR   END IF;
--RETOUR   v_couts := current_user_has_capability('devis.couts');
--RETOUR 
--RETOUR   SELECT coalesce(jsonb_object_agg(cle, valeur),'{}'::jsonb) INTO v_params
--RETOUR     FROM v_devis_parametres_courants WHERE cle LIKE 'opp_plan_%' OR cle LIKE 'proba_%';
--RETOUR 
--RETOUR   WITH a AS (
--RETOUR     SELECT a.id, a.numero, a.nom, a.statut_opportunite::text st, a.taille::text taille,
--RETOUR            a.date_montage, a.date_demontage, a.date_evenement_debut, a.date_evenement_fin,
--RETOUR            a.charge_affaires_id, a.client_id
--RETOUR       FROM affaires a
--RETOUR      WHERE a.typologie = 'prototype' AND a.archived_at IS NULL
--RETOUR        AND a.statut_opportunite IN ('a_faire','envoye','a_l_etude','presque_gagne')
--RETOUR        AND coalesce(a.numero,'') NOT IN ('9440','9462')),
--RETOUR   d AS (
--RETOUR     SELECT DISTINCT ON (dv.affaire_id) dv.affaire_id, dv.id, dv.montant_ht, dv.redige_dans_staffing, dv.version
--RETOUR       FROM devis dv JOIN a ON a.id = dv.affaire_id
--RETOUR      WHERE dv.supprime_le IS NULL AND NOT coalesce(dv.est_modele,false)
--RETOUR      ORDER BY dv.affaire_id, dv.created_at DESC, dv.version DESC),
--RETOUR   c AS (SELECT d.*, CASE WHEN d.redige_dans_staffing THEN devis_calculer_interne(d.id) END calc FROM d),
--RETOUR   lt AS (
--RETOUR     WITH RECURSIVE t AS (
--RETOUR       SELECT l.id, l.devis_id, (l.type='option' AND NOT l.option_incluse) opt, l.quantite::numeric q
--RETOUR         FROM devis_lignes l JOIN d ON d.id=l.devis_id WHERE l.parent_id IS NULL AND l.supprime_le IS NULL
--RETOUR       UNION ALL
--RETOUR       SELECT l.id, t.devis_id, t.opt OR (l.type='option' AND NOT l.option_incluse), t.q*coalesce(l.quantite,1)
--RETOUR         FROM devis_lignes l JOIN t ON l.parent_id=t.id WHERE l.supprime_le IS NULL)
--RETOUR     SELECT * FROM t WHERE NOT opt),
--RETOUR   mat AS (
--RETOUR     SELECT lt.devis_id, jsonb_agg(jsonb_build_object(
--RETOUR              'materiau_id', m.materiau_id, 'designation', m.designation, 'unite', m.unite,
--RETOUR              'fournisseur', m.fournisseur,
--RETOUR              'quantite', round(m.quantite*coalesce(lt.q,1),3),
--RETOUR              'prix_achat', CASE WHEN v_couts THEN m.prix_achat END,
--RETOUR              'a_prix', coalesce(m.prix_achat,0) > 0) ORDER BY m.designation) j
--RETOUR       FROM devis_materiaux m JOIN lt ON lt.id=m.ligne_id
--RETOUR      WHERE m.supprime_le IS NULL AND coalesce(m.quantite,0) <> 0
--RETOUR      GROUP BY lt.devis_id),
--RETOUR   lib AS (
--RETOUR     SELECT lt.devis_id, jsonb_agg(jsonb_build_object(
--RETOUR              'designation', x.designation, 'unite', x.unite, 'categorie', x.categorie,
--RETOUR              'quantite', round(x.quantite*CASE WHEN x.par_unite THEN coalesce(lt.q,1) ELSE 1 END,3)) ORDER BY x.designation) j
--RETOUR       FROM devis_lignes_libres x JOIN lt ON lt.id=x.ligne_id
--RETOUR      WHERE x.supprime_le IS NULL
--RETOUR      GROUP BY lt.devis_id),
--RETOUR   act AS (
--RETOUR     SELECT DISTINCT ON (o.affaire_id) o.affaire_id, jsonb_build_object('type',o.type,'texte',left(o.texte,300),'due',o.prochaine_action_due_le,'date',o.date) j
--RETOUR       FROM opportunite_actions o JOIN a ON a.id=o.affaire_id
--RETOUR      ORDER BY o.affaire_id, (o.prochaine_action_due_le IS NULL OR o.prochaine_action_due_le < current_date), o.prochaine_action_due_le, o.date DESC)
--RETOUR   SELECT coalesce(jsonb_agg(jsonb_build_object(
--RETOUR       'affaire_id', a.id, 'numero', a.numero, 'nom', a.nom, 'statut', a.st, 'taille', a.taille,
--RETOUR       'date_montage', a.date_montage, 'date_demontage', a.date_demontage,
--RETOUR       'date_evenement_debut', a.date_evenement_debut, 'date_evenement_fin', a.date_evenement_fin,
--RETOUR       'charge_affaires_id', a.charge_affaires_id,
--RETOUR       'charge_affaires_nom', (SELECT pr.full_name FROM profiles pr WHERE pr.id=a.charge_affaires_id),
--RETOUR       'client_nom', (SELECT coalesce(cl.raison_sociale, cl.nom) FROM clients cl WHERE cl.id=a.client_id),
--RETOUR       'devis_id', c.id,
--RETOUR       'montant_ht', CASE WHEN v_couts THEN coalesce(c.montant_ht, (c.calc->>'net_ht')::numeric) END,
--RETOUR       'heures_fabrication', (SELECT coalesce(sum(value::numeric),0) FROM jsonb_each_text(coalesce(c.calc->'heures_metier','{}'::jsonb)) WHERE key IN ('1','2','3','4','5','9')),
--RETOUR       'materiaux', coalesce(mat.j,'[]'::jsonb),
--RETOUR       'autres_lignes', coalesce(lib.j,'[]'::jsonb),
--RETOUR       'prochaine_action', act.j) ORDER BY a.date_montage NULLS LAST, a.numero), '[]'::jsonb)
--RETOUR     INTO v_rows
--RETOUR     FROM a LEFT JOIN c ON c.affaire_id=a.id LEFT JOIN mat ON mat.devis_id=c.id
--RETOUR            LEFT JOIN lib ON lib.devis_id=c.id LEFT JOIN act ON act.affaire_id=a.id;
--RETOUR 
--RETOUR   RETURN jsonb_build_object('couts', v_couts, 'parametres', v_params, 'opportunites', v_rows);
--RETOUR END $function$;
--RETOUR CREATE OR REPLACE FUNCTION public.suivi_ecarts_lire()
--RETOUR  RETURNS TABLE(affaire_id uuid, numero text, nom text, client text, devis_id uuid, devis_numero text, montant_ht numeric, ecart text)
--RETOUR  LANGUAGE sql
--RETOUR  STABLE
--RETOUR  SET search_path TO 'public'
--RETOUR AS $function$
--RETOUR   WITH d AS (
--RETOUR     SELECT DISTINCT ON (affaire_id) * FROM devis
--RETOUR     WHERE affaire_id IS NOT NULL AND supprime_le IS NULL AND redige_dans_staffing AND NOT est_modele
--RETOUR     ORDER BY affaire_id, version DESC NULLS LAST, created_at DESC)
--RETOUR   SELECT a.id, a.numero, a.nom, a.client, d.id, d.numero,
--RETOUR          coalesce((d.totaux_snapshot->>'net_ht')::numeric, d.montant_ht),
--RETOUR          x.ecart
--RETOUR   FROM d JOIN affaires a ON a.id=d.affaire_id
--RETOUR   CROSS JOIN LATERAL (VALUES
--RETOUR     (CASE WHEN a.phase='signe' AND NOT EXISTS (SELECT 1 FROM devis s WHERE s.affaire_id=a.id AND s.statut_redaction='signe' AND s.supprime_le IS NULL) THEN 'signe_sans_devis_signe' END),
--RETOUR     (CASE WHEN a.phase='opportunite' AND a.statut_opportunite='envoye' AND d.date_envoi IS NULL THEN 'envoye_sans_date' END),
--RETOUR     (CASE WHEN a.phase='opportunite' AND a.statut_opportunite='gagne' THEN 'gagne_non_signe' END),
--RETOUR     (CASE WHEN a.phase='opportunite' AND a.statut_opportunite NOT IN ('perdu','gagne') AND d.statut_redaction='refuse' THEN 'refuse_opportunite_ouverte' END),
--RETOUR     (CASE WHEN (d.numero_progbat LIKE 'S%' OR d.numero_progbat_provisoire IS NOT NULL) AND coalesce(d.transfere_progbat_le, d.updated_at) < now()-interval '7 days' THEN 'progbat_provisoire' END)
--RETOUR   ) x(ecart)
--RETOUR   WHERE x.ecart IS NOT NULL
--RETOUR $function$;
--RETOUR DROP FUNCTION public.solidite_releve_etat(),public.solidite_releve_prendre(),public.solidite_releve_finir(uuid,boolean);
--RETOUR DROP TABLE public.solidite_releve;
