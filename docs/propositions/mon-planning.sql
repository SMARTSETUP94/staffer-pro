-- Lot 2.23 « Mon planning » : chacun lit son planning, à la même source que Planning logistique, Planning atelier et Planning bureau d'études.
-- Lecture seulement : rien n'est recopié. Changer une étape ou une équipe dans Staffing change « Mon planning » à la seconde.

-- 1. Qui est prévu, où et quand : une seule lecture pour « Mon planning », « Mes heures » et les contrats.
--    Les règles sont celles des plannings : l'heure et le lieu viennent de l'étape (l'affectation n'en garde qu'une copie, qui date du jour où la personne a été placée) ;
--    une étape annulée ou un refus ne comptent pas ; une personne planifiée depuis les dispos, puis reliée à sa fiche, est la même personne.
CREATE FUNCTION public.planning_int_affectations(_du date, _au date, _employe uuid DEFAULT NULL)
RETURNS TABLE (id uuid, employe_id uuid, jour date, affaire_id uuid, etape_id uuid, atelier boolean, metier_id integer, type text, debut time, fin time, lendemain boolean, chef boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT a.id, coalesce(a.employe_id, i.employe_id), a.date, a.affaire_id, a.etape_logistique_id, a.pole_planning IS NOT DISTINCT FROM 'atelier', a.metier_id, t.type::text,
    CASE WHEN t.id IS NULL THEN a.heure_debut ELSE t.heure_debut END, CASE WHEN t.id IS NULL THEN a.heure_fin ELSE t.heure_fin END, t.id IS NULL AND a.fin_jour_suivant,
    a.role_terrain = 'chef_equipe'
  FROM public.assignations a LEFT JOIN public.dispos_intervenants i ON i.id = a.dispos_intervenant_id LEFT JOIN public.affaire_etapes_logistiques t ON t.id = a.etape_logistique_id
  WHERE a.date BETWEEN _du AND _au AND NOT a.historique_terrain AND a.statut_confirmation::text <> 'refusee' AND (t.id IS NULL OR t.statut::text <> 'annule')
    AND coalesce(a.employe_id, i.employe_id) IS NOT NULL AND (_employe IS NULL OR coalesce(a.employe_id, i.employe_id) = _employe) $$;

-- 2. « Mes heures » lit la même chose : la journée déjà remplie a les horaires du planning, et ceux planifiés depuis les dispos sont attendus aussi.
CREATE OR REPLACE FUNCTION public.heures_int_prevu(_du date, _au date, _employe uuid DEFAULT NULL)
RETURNS TABLE(employe_id uuid, jour date, affaire_id uuid, code text, lieu text, etape text, debut time without time zone, fin time without time zone, pause integer, heures numeric, nuit numeric, sur boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH s AS (
    SELECT q.employe_id, q.jour, q.affaire_id, CASE WHEN q.atelier THEN 'atelier' ELSE 'terrain' END AS lieu, q.type,
      (extract(epoch FROM q.debut) / 60)::integer AS d, (extract(epoch FROM q.fin) / 60)::integer AS f, q.lendemain
    FROM public.planning_int_affectations(_du, _au, _employe) q),
  g AS (SELECT s.employe_id, s.jour, s.affaire_id, s.lieu, min(s.d) AS d, max(CASE WHEN s.f <= s.d OR s.lendemain THEN s.f + 1440 ELSE s.f END) AS f,
      (array_agg(s.type ORDER BY array_position(ARRAY['montage','demontage','rotation','permanence','finitions','tracage','chargement','dechargement'], s.type)))[1] AS type
    FROM s GROUP BY 1, 2, 3, 4),
  k AS (SELECT g.*, g.d IS NOT NULL AND g.f IS NOT NULL AND g.f - g.d BETWEEN 60 AND 900 AS ok FROM g),
  n AS (SELECT k.*, (round(coalesce(k.d, 480) / 15.0) * 15)::integer AS d2, (round((CASE WHEN k.ok THEN k.f ELSE coalesce(k.d, 480) + 540 END) / 15.0) * 15)::integer AS f2 FROM k),
  z AS (SELECT n.*, CASE WHEN f2 - d2 >= 480 THEN 60 WHEN f2 - d2 >= 300 THEN 30 ELSE 0 END AS pa, make_time((d2 % 1440) / 60, d2 % 60, 0) AS td, make_time((f2 % 1440) / 60, f2 % 60, 0) AS tf FROM n)
  SELECT z.employe_id, z.jour, z.affaire_id, NULL::text, z.lieu,
    CASE z.type WHEN 'montage' THEN 'Montage' WHEN 'demontage' THEN 'Démontage' WHEN 'rotation' THEN 'Rotation' WHEN 'permanence' THEN 'Permanence' WHEN 'finitions' THEN 'Finition'
      WHEN 'chargement' THEN 'Chargement' WHEN 'dechargement' THEN 'Déchargement' WHEN 'tracage' THEN 'Traçage' END,
    z.td, z.tf, z.pa, c.total, c.nuit, z.ok
  FROM z, LATERAL public.heures_int_calcul(z.td, z.tf, z.pa) c
  UNION ALL
  -- Absences déjà posées dans Staffing.
  SELECT DISTINCT ON (b.employe_id, j.jour) b.employe_id, j.jour, NULL::uuid, public.absences_int_code(b.id, b.type, false),
    NULL, NULL, NULL::time, NULL::time, 0, 0::numeric, 0::numeric, true
  FROM public.absences b, LATERAL (SELECT d::date AS jour FROM generate_series(greatest(b.date_debut, _du), least(b.date_fin, _au), interval '1 day') d) j
  WHERE b.valide AND b.date_debut <= _au AND b.date_fin >= _du AND (_employe IS NULL OR b.employe_id = _employe) $$;

-- 3. Le planning d'une personne : cette semaine et la suivante, comme le lien « Planning des équipes ».
--    Donné : le lieu, l'accès, le contact, le commentaire écrit pour l'équipe, le camion, les collègues. Jamais la note interne d'une étape, ni un prix, ni une heure de devis.
CREATE FUNCTION public.planning_int_moi(_employe uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
  WITH b AS (SELECT date_trunc('week', public.heures_int_aujourdhui())::date AS du),
  m AS (SELECT DISTINCT ON (q.jour, q.atelier, q.affaire_id, q.etape_id, CASE WHEN q.atelier THEN q.metier_id END) q.*
      FROM b, public.planning_int_affectations(b.du, b.du + 13, _employe) q ORDER BY q.jour, q.atelier, q.affaire_id, q.etape_id, CASE WHEN q.atelier THEN q.metier_id END, q.chef DESC, q.id),
  -- Tous ceux du même travail ce jour-là, qu'ils aient une fiche ou non : l'équipe que montre la case du planning.
  e AS (SELECT m.id AS mission, coalesce(p.id, i.id) AS qui, coalesce(p.prenom, i.prenom) || ' ' || coalesce(p.nom, i.nom) AS nom, bool_or(s.role_terrain = 'chef_equipe') AS chef
      FROM m JOIN public.assignations s ON s.date = m.jour AND s.affaire_id = m.affaire_id AND NOT s.historique_terrain AND s.statut_confirmation::text <> 'refusee'
        AND CASE WHEN m.atelier THEN s.pole_planning = 'atelier' AND s.metier_id IS NOT DISTINCT FROM m.metier_id ELSE s.pole_planning IS NULL AND s.etape_logistique_id IS NOT DISTINCT FROM m.etape_id END
      LEFT JOIN public.dispos_intervenants i ON i.id = s.dispos_intervenant_id LEFT JOIN public.employes p ON p.id = coalesce(s.employe_id, i.employe_id)
      WHERE coalesce(s.employe_id, i.employe_id) IS DISTINCT FROM _employe GROUP BY 1, 2, 3),
  -- Le référent du jour : un seul par chantier, par jour et par planning ; l'étoile vaut pour toutes ses étapes de ce chantier.
  r AS (SELECT DISTINCT ON (m.id) m.id AS mission, coalesce(p.id, i.id) AS qui, coalesce(p.prenom, i.prenom) || ' ' || coalesce(p.nom, i.nom) AS nom
      FROM m JOIN public.assignations s ON s.date = m.jour AND s.affaire_id = m.affaire_id AND s.est_chef_jour AND NOT s.historique_terrain AND (s.pole_planning IS NOT DISTINCT FROM 'atelier') = m.atelier
      LEFT JOIN public.dispos_intervenants i ON i.id = s.dispos_intervenant_id LEFT JOIN public.employes p ON p.id = coalesce(s.employe_id, i.employe_id) ORDER BY m.id, s.id)
  SELECT jsonb_build_object('prenom', x.prenom, 'intermittent', public.heures_int_regime(x.id) = 'intermittent', 'aujourdhui', public.heures_int_aujourdhui(), 'du', b.du, 'au', b.du + 13, 'lu_le', now(),
    'atelier', (SELECT l.adresse_complete FROM public.lieux l WHERE l.type::text = 'atelier' AND l.actif ORDER BY l.created_at LIMIT 1),
    'jours', (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('jour', d::date, 'ferie', CASE WHEN public.rh_int_ferie(d::date) THEN true END,
        'absence', (SELECT jsonb_build_object('code', public.absences_int_code(k.id, k.type, false), 'demi', nullif(k.demi_journee::text, 'JOURNEE')) FROM public.absences k WHERE k.employe_id = _employe AND k.valide AND d::date BETWEEN k.date_debut AND k.date_fin ORDER BY k.demi_journee IS NOT NULL, k.id LIMIT 1)))
        || jsonb_build_object('missions', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', coalesce(m.etape_id::text, m.affaire_id::text || ':' || coalesce(m.metier_id::text, '')), 'atelier', CASE WHEN m.atelier THEN true END, 'type', m.type, 'metier', CASE WHEN m.atelier THEN t.libelle END, 
            'affaire', jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom), 'debut', to_char(m.debut, 'HH24:MI'), 'fin', to_char(m.fin, 'HH24:MI'), 'horaires', nullif(btrim(g.horaire_libre), ''),
            'lieu', CASE WHEN NOT m.atelier THEN nullif(btrim(coalesce(g.lieu_libre, a.lieu)), '') END,
            'acces', CASE WHEN NOT m.atelier THEN nullif(concat_ws(' · ', nullif(btrim(g.acces), ''), nullif(btrim(a.acces_livraison), ''), 'code ' || nullif(btrim(a.code_acces), '')), '') END,
            'tenue', CASE WHEN NOT m.atelier THEN nullif(btrim(a.consignes_tenue), '') END,
            'contact', CASE WHEN m.atelier THEN NULL WHEN o.id IS NOT NULL THEN jsonb_build_object('nom', o.nom, 'tel', o.telephone) WHEN coalesce(btrim(a.contact_site_nom), '') || coalesce(btrim(a.contact_site_tel), '') <> '' THEN jsonb_build_object('nom', a.contact_site_nom, 'tel', a.contact_site_tel) END,
            'consigne', nullif(btrim(g.commentaire_equipe), ''), 'vehicule', coalesce(v.nom, nullif(btrim(g.immatriculation_libre), '')), 'responsable', nullif(btrim(g.responsable), ''),
            'chef', CASE WHEN m.chef THEN true END, 'referent', (SELECT CASE WHEN r.qui = _employe THEN jsonb_build_object('moi', true) ELSE jsonb_build_object('nom', r.nom) END FROM r
              WHERE r.mission = m.id AND NOT EXISTS (SELECT 1 FROM e WHERE e.mission = m.id AND e.qui = r.qui))))
            || jsonb_build_object('avec', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('nom', e.nom, 'chef', nullif(e.chef, false), 'referent', CASE WHEN EXISTS (SELECT 1 FROM r WHERE r.mission = m.id AND r.qui = e.qui) THEN true END)) ORDER BY e.chef DESC, e.nom, e.qui), '[]'::jsonb) FROM e WHERE e.mission = m.id))
            ORDER BY m.debut NULLS LAST, m.atelier, a.numero, m.id), '[]'::jsonb)
          FROM m JOIN public.affaires a ON a.id = m.affaire_id LEFT JOIN public.affaire_etapes_logistiques g ON g.id = m.etape_id LEFT JOIN public.metiers t ON t.id = m.metier_id
            LEFT JOIN public.vehicules v ON v.id = g.vehicule_id LEFT JOIN public.contacts_logistiques o ON o.id = g.contact_id AND o.actif WHERE m.jour = d::date)) ORDER BY d)
      FROM generate_series(b.du::timestamp, (b.du + 13)::timestamp, interval '1 day') d),
    -- Planning bureau d'études : les périodes de plans de la personne, sur les chantiers et pour les personnes que ce planning affiche.
    'etudes', (SELECT coalesce(jsonb_agg(jsonb_build_object('affaire', jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom), 'du', o.date_debut, 'au', o.date_fin) ORDER BY o.date_debut, a.numero), '[]'::jsonb)
      FROM public.affaire_roles o JOIN public.affaires a ON a.id = o.affaire_id AND a.archived_at IS NULL AND a.statut::text NOT IN ('termine','annule')
      WHERE o.employe_id = _employe AND o.role::text = 'concepteur' AND o.date_debut <= b.du + 13 AND o.date_fin >= b.du
        AND EXISTS (SELECT 1 FROM public.role_referents h WHERE h.employe_id = _employe AND h.role::text = 'concepteur' AND h.visible_planning_be)))
  FROM b, public.employes x WHERE x.id = _employe $$;

-- 4. Deux portes, les mêmes que pour les heures : le téléphone confirmé, ou le compte.
CREATE FUNCTION public.planning_public_moi(_jeton text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN public.heures_int_porte(a.etat, a.intervenant); END IF;
  RETURN jsonb_build_object('acces', 'ouvert') || public.planning_int_moi(a.employe);
END $$;
CREATE FUNCTION public.planning_moi() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_moi uuid := public.heures_int_ma_fiche();
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF v_moi IS NULL THEN RETURN jsonb_build_object('acces', 'sans_fiche'); END IF;
  RETURN jsonb_build_object('acces', 'ouvert') || public.planning_int_moi(v_moi);
END $$;

-- 5. Une personne planifiée avant d'avoir une fiche : quand la RH relie son téléphone, son planning passe sur sa fiche.
--    Sinon Planning logistique et Planning atelier affichent « À vérifier » à la place de son nom.
--    Un chantier clos n'est pas touché ; l'intervenant d'origine reste noté dans provenance_terrain ; rien n'est supprimé.
CREATE FUNCTION public.planning_int_rattacher(_intervenant uuid, _employe uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s record; n integer := 0;
BEGIN
  FOR s IN SELECT x.id, x.statut_confirmation, x.confirmee_le, x.refusee_le, x.motif_refus FROM public.assignations x JOIN public.affaires a ON a.id = x.affaire_id AND a.statut::text NOT IN ('termine','annule')
      WHERE x.dispos_intervenant_id = _intervenant AND NOT x.historique_terrain
        AND NOT EXISTS (SELECT 1 FROM public.assignations y WHERE y.employe_id = _employe AND y.date = x.date AND y.affaire_id = x.affaire_id AND y.pole_planning IS NOT DISTINCT FROM x.pole_planning AND y.etape_logistique_id IS NOT DISTINCT FROM x.etape_logistique_id AND y.metier_id IS NOT DISTINCT FROM x.metier_id)
      ORDER BY x.date, x.id FOR UPDATE OF x LOOP
    UPDATE public.assignations SET employe_id = _employe, dispos_intervenant_id = NULL, provenance_terrain = provenance_terrain || jsonb_build_object('dispos_intervenant_id', _intervenant) WHERE id = s.id;
    -- Changer la personne remet la réponse à zéro : elle a déjà répondu, on la garde.
    IF s.statut_confirmation::text IN ('confirmee','refusee') THEN UPDATE public.assignations SET statut_confirmation = s.statut_confirmation, confirmee_le = s.confirmee_le, refusee_le = s.refusee_le, motif_refus = s.motif_refus WHERE id = s.id; END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
CREATE FUNCTION public.planning_suivre_fiche() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.planning_int_rattacher(NEW.id, NEW.employe_id); RETURN NEW; END $$;
CREATE TRIGGER trg_planning_suivre_fiche AFTER UPDATE OF employe_id ON public.dispos_intervenants FOR EACH ROW
  WHEN (NEW.employe_id IS NOT NULL AND NEW.employe_id IS DISTINCT FROM OLD.employe_id) EXECUTE FUNCTION public.planning_suivre_fiche();

-- 6. Trois fonctions existantes changent d'une ligne. Le texte attendu est vérifié : s'il a bougé, rien ne s'applique.
DO $maj$
DECLARE v text; r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    -- La fiche avait déjà un ancien numéro : la nouvelle inscription est mise de côté, son planning suit la personne.
    ('public.heures_telephones_accepter(jsonb)', $q$      UPDATE public.dispos_intervenants SET telephone = v_libre WHERE id = d.id;$q$, $q$      UPDATE public.dispos_intervenants SET telephone = v_libre WHERE id = d.id;
      PERFORM public.planning_int_rattacher(d.id, v_emp);$q$),
    -- « Semaine prochaine » : quelqu'un planifié sans fiche était compté mais pas nommé.
    ('public.heures_equipe_prochaine(date)', $q$(SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', s.employe_id, 'personne', x.prenom || ' ' || x.nom) ORDER BY x.nom), '[]'::jsonb) FROM public.assignations s JOIN public.employes x ON x.id = s.employe_id WHERE s.etape_logistique_id = b.id AND s.date = b.jour AND s.statut_confirmation::text <> 'refusee')$q$,
      $q$(SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', x.id, 'personne', coalesce(x.prenom || ' ' || x.nom, i.prenom || ' ' || i.nom)) ORDER BY coalesce(x.nom, i.nom)), '[]'::jsonb) FROM public.assignations s LEFT JOIN public.dispos_intervenants i ON i.id = s.dispos_intervenant_id LEFT JOIN public.employes x ON x.id = coalesce(s.employe_id, i.employe_id) WHERE s.etape_logistique_id = b.id AND s.date = b.jour AND s.statut_confirmation::text <> 'refusee')$q$),
    -- Le connecteur : la même page, pour Claude et Ville Set Up.
    ('public.mcp_heures_suivi(text,date)', $q$  ELSIF _vue = 'mes_oublis' THEN RETURN public.heures_moi_contexte();$q$, $q$  ELSIF _vue = 'mes_oublis' THEN RETURN public.heures_moi_contexte();
  ELSIF _vue = 'mon_planning' THEN RETURN public.planning_moi();$q$)) q(f, avant, apres) LOOP
    v := pg_get_functiondef(r.f::regprocedure);
    IF (length(v) - length(replace(v, r.avant, ''))) <> length(r.avant) THEN RAISE EXCEPTION 'Texte attendu absent ou en double dans %', r.f; END IF;
    EXECUTE replace(v, r.avant, r.apres);
  END LOOP;
END $maj$;

-- 7. Personne n'appelle les fonctions internes.
REVOKE ALL ON FUNCTION public.planning_int_affectations(date, date, uuid), public.planning_int_moi(uuid), public.planning_int_rattacher(uuid, uuid), public.planning_suivre_fiche(), public.planning_public_moi(text), public.planning_moi() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planning_int_affectations(date, date, uuid), public.planning_int_moi(uuid), public.planning_int_rattacher(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.planning_public_moi(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.planning_moi() TO authenticated, service_role;
