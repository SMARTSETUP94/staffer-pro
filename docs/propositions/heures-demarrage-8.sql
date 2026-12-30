-- Lot 2.22 : une seule porte pour les heures de 2027, et une heure notée ne s'efface pas.
-- Aucune donnée touchée, aucun droit élargi. Deux déclencheurs et deux fonctions nouvelles ; deux fonctions internes gardent leur signature et leurs droits ; la fusion de fiches reçoit une ligne de plus.

-- 1. « Mes missions » et d'anciennes pages écrivaient directement dans la table des heures, sans contrôle ni journal : la même heure pouvait y être notée une deuxième fois, et une nuit y valait 0 h.
--    Les fonctions du module écrivent sous leur propre rôle : seul un écran ou un appel direct arrive ici sous celui du compte.
CREATE FUNCTION public.heures_porte_unique() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_libres text[] := ARRAY['devis_id','fabrication_objet_id','fabrication_etape_type','commentaire','updated_at'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- Une maintenance faite hors de l'application, sans compte connecté, reste possible.
    IF OLD.date < public.heures_int_debut() OR auth.uid() IS NULL THEN RETURN OLD; END IF;
    IF pg_trigger_depth() > 1 THEN RAISE EXCEPTION 'Des heures y sont déjà notées, et elles ne s''effacent pas : fermez le chantier, ou rendez la fiche inactive, au lieu de supprimer'; END IF;
    RAISE EXCEPTION 'Une heure notée ne s''efface pas : « Retirer », dans « Heures de l''équipe », la sort des totaux et garde la trace';
  END IF;
  IF NEW.date < public.heures_int_debut() AND (TG_OP = 'INSERT' OR OLD.date < public.heures_int_debut()) THEN RETURN NEW; END IF;
  -- Rattacher une ligne à un devis ou à un objet, ou la commenter, ne change aucune heure.
  IF TG_OP = 'UPDATE' AND to_jsonb(NEW) - v_libres = to_jsonb(OLD) - v_libres THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Les heures se notent dans « Mes heures » et se valident dans « Heures de l''équipe »';
END $$;
REVOKE ALL ON FUNCTION public.heures_porte_unique() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_heures_porte_ecrire BEFORE INSERT OR UPDATE ON public.heures_saisies FOR EACH ROW WHEN (current_user IN ('authenticated', 'anon')) EXECUTE FUNCTION public.heures_porte_unique();
CREATE TRIGGER trg_heures_porte_effacer BEFORE DELETE ON public.heures_saisies FOR EACH ROW EXECUTE FUNCTION public.heures_porte_unique();
-- Première version de la saisie par le connecteur, jamais branchée : plus personne ne l'appelle, et elle ne contrôle pas les chevauchements.
REVOKE EXECUTE ON FUNCTION public.mcp_heures_enregistrer_confirme(uuid, jsonb) FROM authenticated;

-- 2. La feuille du chef et l'envoi de la personne : une personne à la fois (et non plus une personne et un jour), et un « pas travaillé » remplacé se lit au journal.
-- Posé par remplacements contrôlés sur le texte en service : si un seul passage n'y est pas exactement une fois, rien n'est appliqué.
DO $maj$
DECLARE d text; r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    (1, 'public.heures_int_appliquer(jsonb)', $a$      PERFORM pg_advisory_xact_lock(hashtextextended('heures:' || coalesce((SELECT e.profile_id FROM public.employes e WHERE e.id = r.employe_id), r.employe_id)::text || ':' || r.jour, 0));
$a$, $b$$b$),
    (2, 'public.heures_int_appliquer(jsonb)', $a$      PERFORM pg_advisory_xact_lock(hashtextextended('heures:' || coalesce((SELECT e.profile_id FROM public.employes e WHERE e.id = v_emp), v_emp)::text || ':' || v_jour, 0));
$a$, $b$$b$),
    (3, 'public.heures_int_appliquer(jsonb)', $a$  PERFORM set_config('app.heures_groupees', 'oui', true);
$a$, $b$  -- Une personne à la fois, toujours dans le même ordre : deux enregistrements au même instant ne notent pas deux fois la même heure, même de part et d'autre de minuit, et ne se bloquent pas l'un l'autre.
  PERFORM pg_advisory_xact_lock(hashtextextended('heures:' || q.k, 0)) FROM (SELECT DISTINCT coalesce(e.profile_id, e.id)::text AS k FROM public.employes e WHERE e.id IN (
    SELECT (z.value->>'employe_id')::uuid FROM jsonb_array_elements(_actions) z WHERE z.value ? 'employe_id'
    UNION SELECT l.employe_id FROM public.heures_int_toutes l WHERE l.id IN (SELECT (z.value->>'id')::uuid FROM jsonb_array_elements(_actions) z WHERE z.value ? 'id')) ORDER BY 1) q;
  PERFORM set_config('app.heures_groupees', 'oui', true);
$b$),
    (4, 'public.heures_int_appliquer(jsonb)', $a$la ligne sort des écrans et reste en base.
      IF (v->>'heures')::numeric > 0 THEN UPDATE public.heures_hors_chantier SET retire_le = now(), statut = 'brouillon', valide_par = NULL, valide_le = NULL, motif_rejet = NULL, maj_le = clock_timestamp() WHERE employe_id = v_emp AND jour = v_jour AND code = 'non_travaille' AND retire_le IS NULL; END IF;$a$, $b$la ligne sort des écrans et reste en base. Le journal le dit, la personne le lit.
      IF (v->>'heures')::numeric > 0 THEN
        WITH z AS (UPDATE public.heures_hors_chantier SET retire_le = now(), statut = 'brouillon', valide_par = NULL, valide_le = NULL, motif_rejet = NULL, maj_le = clock_timestamp() WHERE employe_id = v_emp AND jour = v_jour AND code = 'non_travaille' AND retire_le IS NULL RETURNING id)
        INSERT INTO public.heures_journal (par, par_connecteur, action, employe_id, jour, ligne_id, detail)
        SELECT auth.uid(), auth.jwt()->>'client_id' IS NOT NULL, 'retirer', v_emp, v_jour, z.id, jsonb_build_object('ou', 'pas travaillé', 'effet', 'retiré', 'motif', 'Des heures ont été notées ce jour-là') FROM z;
      END IF;$b$),
    (5, 'public.heures_int_envoyer(uuid,date,jsonb,boolean,text,text)', $a$PERFORM pg_advisory_xact_lock(hashtextextended('heures:' || coalesce((SELECT e.profile_id FROM public.employes e WHERE e.id = _employe), _employe)::text || ':' || _jour, 0));$a$, $b$PERFORM pg_advisory_xact_lock(hashtextextended('heures:' || coalesce((SELECT e.profile_id FROM public.employes e WHERE e.id = _employe), _employe)::text, 0));$b$)
  ) v(n, f, a, b) ORDER BY n LOOP
    d := pg_get_functiondef(r.f::regprocedure);
    IF (length(d) - length(replace(d, r.a, ''))) / length(r.a) <> 1 THEN RAISE EXCEPTION '% a changé depuis (passage %) : relire avant d''appliquer', r.f, r.n; END IF;
    EXECUTE replace(d, r.a, r.b);
  END LOOP;
END $maj$;

-- 3. Deux fiches pour la même personne : la fusion emporte aussi le hors chantier, les repas, le régime et les rôles de chef, et refuse si les deux fiches ont des heures au même moment.
CREATE FUNCTION public.heures_int_fusionner(_garder uuid, _fusionner uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer; k record;
BEGIN
  UPDATE public.heures_hors_chantier SET employe_id = _garder, maj_le = clock_timestamp() WHERE employe_id = _fusionner; GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE public.heures_journees g SET repas_non_fourni = g.repas_non_fourni OR f.repas_non_fourni, mot = coalesce(g.mot, f.mot), maj_le = clock_timestamp() FROM public.heures_journees f WHERE g.employe_id = _garder AND f.employe_id = _fusionner AND f.jour = g.jour;
  UPDATE public.heures_journees f SET employe_id = _garder, maj_le = clock_timestamp() WHERE f.employe_id = _fusionner AND NOT EXISTS (SELECT 1 FROM public.heures_journees g WHERE g.employe_id = _garder AND g.jour = f.jour);
  UPDATE public.heures_regimes f SET employe_id = _garder, maj_le = now() WHERE f.employe_id = _fusionner AND NOT EXISTS (SELECT 1 FROM public.heures_regimes g WHERE g.employe_id = _garder);
  UPDATE public.heures_chefs SET employe_id = _garder, remplacant_id = nullif(remplacant_id, _garder), maj_le = now() WHERE employe_id = _fusionner;
  UPDATE public.heures_chefs SET remplacant_id = nullif(_garder, employe_id), maj_le = now() WHERE remplacant_id = _fusionner;
  SELECT d.jour, x.texte AS l1, y.texte AS l2 INTO k FROM (SELECT DISTINCT l.jour FROM public.heures_int_toutes l WHERE l.employe_id = _garder AND l.jour >= public.heures_int_debut()) d
    JOIN LATERAL public.heures_int_creneaux(_garder, d.jour) x ON x.jour = d.jour JOIN LATERAL public.heures_int_creneaux(_garder, d.jour) y ON y.id <> x.id AND y.creneau && x.creneau ORDER BY 1, lower(x.creneau), 2 LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Fusion refusée : les deux fiches ont des heures au même moment le %, % et %. Retirez d''abord l''une des deux lignes', to_char(k.jour, 'DD/MM'), k.l1, k.l2; END IF;
  -- Le journal ne se modifie pas : il garde les deux fiches, et note la fusion.
  INSERT INTO public.heures_journal (par, par_connecteur, action, employe_id, detail) VALUES (auth.uid(), auth.jwt()->>'client_id' IS NOT NULL, 'fusion', _garder, jsonb_build_object('fiche', _fusionner, 'lignes', n));
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.heures_int_fusionner(uuid, uuid) FROM PUBLIC, anon, authenticated;
-- La fusion en service reçoit cette seule ligne, juste après le déplacement des heures de chantier. Si son texte a changé, rien n'est appliqué.
DO $maj$
DECLARE d text := pg_get_functiondef('public.qualite_fusionner_employes(uuid,uuid)'::regprocedure); a text := $a$r:=r||jsonb_build_object('heures',n);$a$;
BEGIN
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 OR d LIKE '%heures_int_fusionner%' THEN RAISE EXCEPTION 'qualite_fusionner_employes a changé depuis : relire avant d''appliquer'; END IF;
  EXECUTE replace(d, a, a || E'
n := heures_int_fusionner(_garder, _fusionner); r:=r||jsonb_build_object(''hors_chantier'',n);');
END $maj$;

-- 4. « Heures », sur la fiche du chantier : ce que les équipes ont noté face au devis signé, métier par métier. Des heures seulement, jamais un montant.
--    Les totaux : mêmes personnes que « Heures par métier ». Les noms : la RH, les administrateurs, le chef de projet, et le chargé d'affaires s'il n'y a pas de chef de projet.
-- Heures du devis par métier : les devis signés dans Staffing (même total que « RH » et « Comptabilité »), sinon les anciens devis importés.
CREATE FUNCTION public.heures_int_devis_metiers(_affaire uuid) RETURNS TABLE(metier_id integer, heures numeric, source text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH s AS (SELECT DISTINCT ON (coalesce(d.famille_id, d.id)) d.totaux_snapshot AS t FROM public.devis d
      WHERE d.affaire_id = _affaire AND d.statut_redaction::text = 'signe' AND d.supprime_le IS NULL AND NOT coalesce(d.est_modele, false) ORDER BY coalesce(d.famille_id, d.id), d.version DESC, d.created_at DESC),
    r AS (SELECT CASE WHEN h.key ~ '^\d{1,6}$' THEN h.key::integer END AS mid, sum(h.value::numeric) AS n FROM s, jsonb_each_text(coalesce(s.t->'heures_metier', '{}'::jsonb)) h WHERE h.value ~ '^\d+(\.\d+)?$' GROUP BY 1 HAVING sum(h.value::numeric) > 0),
    i AS (SELECT p.metier_id AS mid, sum(p.heures_prevues) AS n FROM public.devis d JOIN public.devis_postes p ON p.devis_id = d.id WHERE d.affaire_id = _affaire AND NOT EXISTS (SELECT 1 FROM r) GROUP BY 1 HAVING sum(p.heures_prevues) > 0)
  SELECT r.mid, r.n, 'devis' FROM r UNION ALL SELECT i.mid, i.n, 'import' FROM i $$;
REVOKE ALL ON FUNCTION public.heures_int_devis_metiers(uuid) FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.heures_affaire_suivi(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE a record; v_moi uuid := auth.uid(); v_total boolean := public.heures_int_total(); v_noms boolean;
BEGIN
  SELECT f.id, f.chef_projet_id AS cp, f.charge_affaires_id AS ca INTO a FROM public.affaires f WHERE f.id = _affaire;
  IF v_moi IS NULL OR a.id IS NULL OR NOT public.heures_int_compte_actif(v_moi) OR NOT coalesce(v_total OR public.has_role(v_moi, 'bureau_etude') OR v_moi IN (a.cp, a.ca), false) THEN
    RAISE EXCEPTION 'Heures de ce chantier : réservé au chef de projet, au chargé d''affaires et au bureau d''études' USING ERRCODE = '42501'; END IF;
  v_noms := coalesce(v_total OR v_moi = a.cp OR (a.cp IS NULL AND v_moi = a.ca), false);
  RETURN (WITH l AS MATERIALIZED (SELECT t.employe_id, t.jour, t.heures, t.statut, e.metier_principal_id AS mid, e.prenom || ' ' || e.nom AS qui FROM public.heures_int_toutes t JOIN public.employes e ON e.id = t.employe_id WHERE t.affaire_id = _affaire AND t.statut IN ('valide','soumis')),
      f AS (SELECT l.mid, coalesce(sum(l.heures) FILTER (WHERE l.statut = 'valide'), 0) AS v, coalesce(sum(l.heures) FILTER (WHERE l.statut = 'soumis'), 0) AS s, count(DISTINCT l.employe_id) AS n, max(l.jour) AS d FROM l GROUP BY 1),
      p AS MATERIALIZED (SELECT q.metier_id AS mid, q.heures AS h, q.source FROM public.heures_int_devis_metiers(_affaire) q),
      z AS (SELECT coalesce(f.mid, p.mid) AS mid, p.h, coalesce(f.v, 0) AS v, coalesce(f.s, 0) AS s, coalesce(f.n, 0) AS n, f.d FROM f FULL JOIN p ON coalesce(p.mid, 0) = coalesce(f.mid, 0))
    SELECT jsonb_build_object('affaire_id', _affaire, 'source', (SELECT min(p.source) FROM p), 'prevues', (SELECT trim_scale(sum(p.h)) FROM p), 'validees', trim_scale(coalesce(sum(z.v), 0)), 'a_valider', trim_scale(coalesce(sum(z.s), 0)), 'personnes', (SELECT count(DISTINCT l.employe_id) FROM l), 'derniere', max(z.d),
      'metiers', coalesce(jsonb_agg(jsonb_build_object('metier_id', z.mid, 'metier', coalesce(m.libelle, 'Sans métier'), 'couleur', m.couleur, 'prevues', trim_scale(z.h), 'validees', trim_scale(z.v), 'a_valider', trim_scale(z.s), 'personnes', z.n, 'derniere', z.d) ORDER BY z.h IS NULL, m.ordre, m.id), '[]'::jsonb),
      'noms', v_noms,
      'detail', CASE WHEN v_noms THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', x.employe_id, 'personne', x.qui, 'metier', w.libelle, 'validees', trim_scale(x.v), 'a_valider', trim_scale(x.s), 'jours', x.j, 'derniere', x.d) ORDER BY x.v + x.s DESC, x.qui), '[]'::jsonb)
        FROM (SELECT l.employe_id, l.qui, l.mid, coalesce(sum(l.heures) FILTER (WHERE l.statut = 'valide'), 0) AS v, coalesce(sum(l.heures) FILTER (WHERE l.statut = 'soumis'), 0) AS s, count(DISTINCT l.jour) AS j, max(l.jour) AS d FROM l GROUP BY 1, 2, 3) x LEFT JOIN public.metiers w ON w.id = x.mid) END)
    FROM z LEFT JOIN public.metiers m ON m.id = z.mid);
END $$;
REVOKE ALL ON FUNCTION public.heures_affaire_suivi(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.heures_affaire_suivi(uuid) TO authenticated, service_role;
