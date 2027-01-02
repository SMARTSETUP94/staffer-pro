-- PROPOSITION (lot 2.26, « Hors ligne 1 ») : à approuver par Gabin. NON APPLIQUÉE.
-- Interrupteur « hors_ligne » ajouté FERMÉ : rien ne change pour personne après application.
-- Ajoute : deux tables sans accès direct, des fonctions internes, hors_ligne_moi() et trois fonctions de réglages ;
-- recrée les trois fonctions d'envoi avec _cle et _vu facultatifs (mêmes droits), et rend l'empreinte des journées.
-- Le connecteur (mcp_heures_moi_confirme, mcp_heures_equipe_confirme) ne change pas.
-- Essais : src/lib/hors-ligne/__tests__/hors-ligne-sql.test.ts (application puis retour en arrière à l'identique).
-- Retour en arrière : la section « --RETOUR » à la fin (fermer d'abord l'interrupteur et laisser partir les envois en attente).

-- 0. Garde : les sept fonctions remplacées sont bien celles qui ont été lues le 1er janvier 2027.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.heures_moi_envoyer(date,jsonb,boolean,text,boolean)','3e52d59b51e9546d2f40be43c0df9dca'),
    ('public.heures_public_envoyer(text,date,jsonb,boolean,text)','46929169ce1f2a29697f6b2d2d180390'),
    ('public.heures_equipe_enregistrer(jsonb,boolean)','7d61b88120fa5bbb697a8b2e4d671f78'),
    ('public.heures_int_semaine(uuid,date)','6542f49b5f0c525dba6c152efb522f9f'),
    ('public.heures_equipe_jour(date)','ffc7f37f33d6b8bd385e184f13bcd0cd'),
    ('public.heures_public_moi(text,date)','ec45964bebfbe11ed0aed85b33bf0b9b'),
    ('public.planning_public_moi(text)','5abf56270450f07d5c0de26fd7dd81e1')) v(f, attendu)
  LOOP
    IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = r.f::regprocedure) IS DISTINCT FROM r.attendu THEN
      RAISE EXCEPTION 'La fonction % a changé depuis la lecture : relire avant d''appliquer.', r.f;
    END IF;
  END LOOP;
END $$;

-- 1. L'interrupteur : une ligne de heures_options, fermée au départ.
ALTER TABLE public.heures_options DROP CONSTRAINT heures_options_cle_check;
ALTER TABLE public.heures_options DROP CONSTRAINT heures_options_valeur_check;
ALTER TABLE public.heures_options ADD CONSTRAINT heures_options_cle_check CHECK (cle IN ('telephone', 'hors_ligne'));
ALTER TABLE public.heures_options ADD CONSTRAINT heures_options_valeur_check CHECK (valeur IN ('ferme', 'ouvert') OR (cle = 'hors_ligne' AND valeur = 'essai'));
INSERT INTO public.heures_options (cle, valeur) VALUES ('hors_ligne', 'ferme') ON CONFLICT (cle) DO NOTHING;

-- 2. Les personnes à l'essai et les envois déjà reçus : aucun accès direct.
CREATE TABLE public.heures_hors_ligne_essai (
  employe_id uuid PRIMARY KEY REFERENCES public.employes(id) ON DELETE CASCADE,
  ajoute_par uuid,
  ajoute_le timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.heures_envois_recus (
  cle uuid PRIMARY KEY,
  employe_id uuid NOT NULL,
  fonction text NOT NULL,
  jour date NOT NULL,
  empreinte text NOT NULL,
  recu_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX heures_envois_recus_le ON public.heures_envois_recus (recu_le);
COMMENT ON TABLE public.heures_envois_recus IS 'Clés des envois du mode hors ligne : ni la réponse, ni aucune heure. Effacées après 120 jours.';
ALTER TABLE public.heures_hors_ligne_essai ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.heures_envois_recus ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.heures_hors_ligne_essai, public.heures_envois_recus FROM PUBLIC, anon, authenticated, service_role;

-- 3. Fonctions internes (personne ne les appelle directement).
CREATE FUNCTION public.heures_int_hors_ligne(_employe uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce((SELECT CASE o.valeur WHEN 'ouvert' THEN true
      WHEN 'essai' THEN EXISTS (SELECT 1 FROM public.heures_hors_ligne_essai e WHERE e.employe_id = _employe) ELSE false END
    FROM public.heures_options o WHERE o.cle = 'hors_ligne'), false) $f$;

-- L'empreinte d'une journée, calculée ici et nulle part ailleurs. « vide » : aucune ligne.
CREATE FUNCTION public.heures_int_empreinte_jour(_employe uuid, _jour date) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT CASE WHEN l.n = 0 THEN 'vide' ELSE md5(l.lignes || '|' || coalesce((SELECT concat_ws(':', w.repas_non_fourni, coalesce(w.mot, ''), extract(epoch FROM w.maj_le), extract(epoch FROM w.envoye_le))
      FROM public.heures_journees w WHERE w.employe_id = _employe AND w.jour = _jour), '')) END
  FROM (SELECT count(*) AS n, coalesce(string_agg(concat_ws(':', t.id, t.statut, extract(epoch FROM t.maj), t.affaire_id, t.code, t.debut, t.fin, t.pause), ',' ORDER BY t.id), '') AS lignes
    FROM public.heures_int_toutes t WHERE t.employe_id = _employe AND t.jour = _jour) l $f$;

-- Le même verrou que l'enregistrement des heures : deux envois de la même personne passent l'un après l'autre.
CREATE FUNCTION public.heures_int_verrou(_employe uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('heures:' || coalesce((SELECT e.profile_id FROM public.employes e WHERE e.id = _employe), _employe)::text, 0));
END $f$;

-- Vrai : cette clé a déjà été reçue avec ce contenu. Même clé, autre contenu : refus.
CREATE FUNCTION public.heures_int_cle_connue(_cle uuid, _fonction text, _employe uuid, _jour date, _empreinte text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r public.heures_envois_recus;
BEGIN
  SELECT * INTO r FROM public.heures_envois_recus x WHERE x.cle = _cle;
  IF r.cle IS NULL THEN RETURN false; END IF;
  IF r.fonction IS DISTINCT FROM _fonction OR r.employe_id IS DISTINCT FROM _employe OR r.jour IS DISTINCT FROM _jour OR r.empreinte IS DISTINCT FROM _empreinte THEN
    RAISE EXCEPTION 'Cet envoi ne correspond pas à celui déjà reçu : rien n''a été écrit' USING ERRCODE = '22023'; END IF;
  RETURN true;
END $f$;

CREATE FUNCTION public.heures_int_cle_garder(_cle uuid, _fonction text, _employe uuid, _jour date, _empreinte text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  DELETE FROM public.heures_envois_recus x WHERE x.recu_le < now() - interval '120 days';
  INSERT INTO public.heures_envois_recus (cle, employe_id, fonction, jour, empreinte) VALUES (_cle, _employe, _fonction, _jour, _empreinte);
END $f$;

CREATE FUNCTION public.heures_int_contenu(_lignes jsonb, _repas boolean, _mot text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
  SELECT pg_catalog.md5(pg_catalog.jsonb_build_object('lignes', _lignes, 'repas', coalesce(_repas, false), 'mot', nullif(pg_catalog.btrim(coalesce(_mot, '')), ''))::text) $f$;

-- La base contient-elle déjà ce que la personne envoie ? (même lignes, mêmes horaires, même repas, même mot)
CREATE FUNCTION public.heures_int_meme_journee(_employe uuid, _jour date, _lignes jsonb, _repas boolean, _mot text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v jsonb;
BEGIN
  IF jsonb_typeof(_lignes) IS DISTINCT FROM 'array' OR jsonb_array_length(_lignes) NOT BETWEEN 1 AND 6 THEN RETURN false; END IF;
  SELECT jsonb_agg(public.heures_int_verifier(x.value, _jour, _employe)) INTO v FROM jsonb_array_elements(_lignes) x;
  RETURN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v) s WHERE NOT EXISTS (SELECT 1 FROM public.heures_int_toutes t
        WHERE t.employe_id = _employe AND t.jour = _jour AND t.statut <> 'rejete' AND coalesce(t.affaire_id::text, t.code) = coalesce(s.value->>'affaire_id', s.value->>'code')
          AND to_char(t.debut, 'HH24:MI') IS NOT DISTINCT FROM s.value->>'debut' AND to_char(t.fin, 'HH24:MI') IS NOT DISTINCT FROM s.value->>'fin'
          AND coalesce(t.pause, 0) = coalesce((s.value->>'pause')::integer, 0) AND (t.affaire_id IS NULL OR t.lieu IS NOT DISTINCT FROM s.value->>'lieu')))
    AND NOT EXISTS (SELECT 1 FROM public.heures_int_toutes t WHERE t.employe_id = _employe AND t.jour = _jour AND t.statut <> 'valide'
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v) s WHERE coalesce(t.affaire_id::text, t.code) = coalesce(s.value->>'affaire_id', s.value->>'code')
          AND to_char(t.debut, 'HH24:MI') IS NOT DISTINCT FROM s.value->>'debut' AND to_char(t.fin, 'HH24:MI') IS NOT DISTINCT FROM s.value->>'fin'))
    AND coalesce((SELECT w.repas_non_fourni FROM public.heures_journees w WHERE w.employe_id = _employe AND w.jour = _jour), false) = coalesce(_repas, false)
    AND (SELECT w.mot FROM public.heures_journees w WHERE w.employe_id = _employe AND w.jour = _jour) IS NOT DISTINCT FROM nullif(btrim(coalesce(_mot, '')), '');
EXCEPTION WHEN raise_exception OR invalid_parameter_value OR check_violation OR invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow OR numeric_value_out_of_range THEN
  RETURN false;
END $f$;

-- Qui a changé cette journée en dernier, et quand : « Celle de Nina, à 14 h 05 ».
CREATE FUNCTION public.heures_int_leur(_employe uuid, _jour date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce((SELECT jsonb_build_object('par', coalesce(public.heures_int_nom(g.par), (SELECT e.prenom FROM public.employes e WHERE e.id = _employe)), 'le', g.le)
      FROM public.heures_journal g WHERE g.employe_id = _employe AND g.jour = _jour AND g.action IN ('envoi','valider','corriger','demander','retirer','saisir','repas') ORDER BY g.id DESC LIMIT 1),
    '{}'::jsonb) $f$;

-- Les gestes d'un chef portent-ils tous sur une même personne et un même jour ? Les lignes retirées comptent aussi.
CREATE FUNCTION public.heures_int_gestes_cible(_actions jsonb, OUT employe uuid, OUT jour date) RETURNS record LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE n integer; n_inconnu integer;
BEGIN
  IF jsonb_typeof(_actions) IS DISTINCT FROM 'array' OR jsonb_array_length(_actions) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'De 1 à 120 gestes à la fois'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_actions) x WHERE x.value->>'type' NOT IN ('valider','corriger','demander','retirer','saisir','repas')) THEN
    RAISE EXCEPTION 'Ce geste demande du réseau : envoyez-le seul'; END IF;
  WITH lignes AS (SELECT s.id, s.employe_id, s.date AS j FROM public.heures_saisies s UNION ALL SELECT h.id, h.employe_id, h.jour FROM public.heures_hors_chantier h),
  c AS (SELECT CASE WHEN x.value ? 'id' THEN l.employe_id ELSE (x.value->>'employe_id')::uuid END AS e, CASE WHEN x.value ? 'id' THEN l.j ELSE (x.value->>'jour')::date END AS j
      FROM jsonb_array_elements(_actions) x LEFT JOIN lignes l ON l.id::text = x.value->>'id')
  SELECT count(DISTINCT (c.e, c.j)), count(*) FILTER (WHERE c.e IS NULL OR c.j IS NULL), (array_agg(c.e))[1], min(c.j) INTO n, n_inconnu, employe, jour FROM c;
  IF n_inconnu > 0 THEN RAISE EXCEPTION 'Ligne introuvable ou retirée : relire la page'; END IF;
  IF n <> 1 THEN RAISE EXCEPTION 'Un envoi porte sur une seule personne et un seul jour'; END IF;
END $f$;

-- Ce compte a-t-il le droit de chacun de ces gestes ? (la règle reste celle de heures_int_appliquer)
CREATE FUNCTION public.heures_int_gestes_permis(_actions jsonb) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE x jsonb; r record; v jsonb;
BEGIN
  FOR x IN SELECT q.value FROM jsonb_array_elements(_actions) q LOOP
    IF x->>'type' = 'saisir' THEN
      v := public.heures_int_verifier(x, (x->>'jour')::date, (x->>'employe_id')::uuid);
      IF NOT public.heures_int_peut_valider((x->>'employe_id')::uuid, (x->>'jour')::date, (v->>'affaire_id')::uuid, v->>'lieu', v->>'etape') THEN RETURN false; END IF;
    ELSIF x->>'type' = 'repas' THEN
      IF NOT EXISTS (SELECT 1 FROM public.heures_int_toutes l WHERE l.employe_id = (x->>'employe_id')::uuid AND l.jour = (x->>'jour')::date AND public.heures_int_peut_valider(l.employe_id, l.jour, l.affaire_id, l.lieu, l.etape)) THEN RETURN false; END IF;
    ELSE
      SELECT * INTO r FROM (SELECT s.id, s.employe_id, s.date AS jour, s.affaire_id, s.lieu, s.etape_chantier AS etape FROM public.heures_saisies s
        UNION ALL SELECT h.id, h.employe_id, h.jour, NULL::uuid, NULL::text, NULL::text FROM public.heures_hors_chantier h) z WHERE z.id::text = x->>'id';
      IF r.id IS NULL OR NOT public.heures_int_peut_valider(r.employe_id, r.jour, r.affaire_id, r.lieu, r.etape) THEN RETURN false; END IF;
    END IF;
  END LOOP;
  RETURN true;
EXCEPTION WHEN raise_exception OR invalid_parameter_value OR check_violation OR invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow OR numeric_value_out_of_range THEN
  RETURN false;
END $f$;

-- La base contient-elle déjà le résultat de tous ces gestes ?
CREATE FUNCTION public.heures_int_gestes_faits(_actions jsonb) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE x jsonb; v jsonb; r record;
BEGIN
  FOR x IN SELECT q.value FROM jsonb_array_elements(_actions) q LOOP
    IF x->>'type' = 'saisir' THEN
      v := public.heures_int_verifier(x, (x->>'jour')::date, (x->>'employe_id')::uuid);
      IF NOT EXISTS (SELECT 1 FROM public.heures_int_toutes t WHERE t.employe_id = (x->>'employe_id')::uuid AND t.jour = (x->>'jour')::date
          AND coalesce(t.affaire_id::text, t.code) = coalesce(v->>'affaire_id', v->>'code') AND to_char(t.debut, 'HH24:MI') IS NOT DISTINCT FROM v->>'debut'
          AND to_char(t.fin, 'HH24:MI') IS NOT DISTINCT FROM v->>'fin' AND coalesce(t.pause, 0) = coalesce((v->>'pause')::integer, 0)) THEN RETURN false; END IF;
    ELSIF x->>'type' = 'repas' THEN
      IF coalesce((SELECT w.repas_non_fourni FROM public.heures_journees w WHERE w.employe_id = (x->>'employe_id')::uuid AND w.jour = (x->>'jour')::date), false) IS DISTINCT FROM (x->>'valeur')::boolean THEN RETURN false; END IF;
    ELSE
      SELECT t.* INTO r FROM public.heures_int_toutes t WHERE t.id::text = x->>'id';
      IF x->>'type' = 'retirer' THEN
        IF r.id IS NOT NULL THEN RETURN false; END IF;
      ELSIF r.id IS NULL THEN RETURN false;
      ELSIF x->>'type' = 'valider' THEN
        IF r.statut <> 'valide' THEN RETURN false; END IF;
      ELSIF x->>'type' = 'demander' THEN
        IF r.statut <> 'rejete' OR r.motif IS DISTINCT FROM nullif(btrim(coalesce(x->>'motif', '')), '') THEN RETURN false; END IF;
      ELSIF r.statut <> 'valide' OR to_char(r.debut, 'HH24:MI') IS DISTINCT FROM x->>'debut' OR to_char(r.fin, 'HH24:MI') IS DISTINCT FROM x->>'fin'
          OR coalesce(r.pause, 0) <> coalesce((x->>'pause')::integer, 0) THEN RETURN false;
      END IF;
    END IF;
  END LOOP;
  RETURN true;
EXCEPTION WHEN raise_exception OR invalid_parameter_value OR check_violation OR invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow OR numeric_value_out_of_range THEN
  RETURN false;
END $f$;

REVOKE ALL ON FUNCTION public.heures_int_hors_ligne(uuid), public.heures_int_empreinte_jour(uuid, date), public.heures_int_verrou(uuid),
  public.heures_int_cle_connue(uuid, text, uuid, date, text), public.heures_int_cle_garder(uuid, text, uuid, date, text), public.heures_int_contenu(jsonb, boolean, text),
  public.heures_int_meme_journee(uuid, date, jsonb, boolean, text), public.heures_int_leur(uuid, date), public.heures_int_gestes_cible(jsonb),
  public.heures_int_gestes_permis(jsonb), public.heures_int_gestes_faits(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.heures_int_hors_ligne(uuid), public.heures_int_empreinte_jour(uuid, date), public.heures_int_verrou(uuid),
  public.heures_int_cle_connue(uuid, text, uuid, date, text), public.heures_int_cle_garder(uuid, text, uuid, date, text), public.heures_int_contenu(jsonb, boolean, text),
  public.heures_int_meme_journee(uuid, date, jsonb, boolean, text), public.heures_int_leur(uuid, date), public.heures_int_gestes_cible(jsonb),
  public.heures_int_gestes_permis(jsonb), public.heures_int_gestes_faits(jsonb) TO service_role;

-- 4. L'interrupteur vu par un compte. Sans compte (un téléphone pas encore reconnu), seul « ouvert à tous » se lit :
-- c'est ce qui permet de montrer l'ajout de l'icône avant de s'identifier.
CREATE FUNCTION public.hors_ligne_moi() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('ouvert', coalesce((SELECT o.valeur = 'ouvert' FROM public.heures_options o WHERE o.cle = 'hors_ligne'), false)); END IF;
  IF NOT public.heures_int_compte_actif(auth.uid()) THEN RETURN jsonb_build_object('ouvert', false); END IF;
  RETURN jsonb_build_object('ouvert', public.heures_int_hors_ligne(public.heures_int_ma_fiche()));
END $f$;

-- Réglages : mêmes droits que les autres (administrateurs et RH).
CREATE FUNCTION public.heures_hors_ligne_reglages() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('mode', (SELECT o.valeur FROM public.heures_options o WHERE o.cle = 'hors_ligne'),
    'essai', (SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', e.id, 'personne', e.prenom || ' ' || e.nom, 'par', public.heures_int_nom(x.ajoute_par), 'le', x.ajoute_le) ORDER BY e.prenom, e.nom), '[]'::jsonb)
      FROM public.heures_hors_ligne_essai x JOIN public.employes e ON e.id = x.employe_id));
END $f$;

CREATE FUNCTION public.heures_hors_ligne_essai_ajouter(_employe uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.heures_int_ecriture('heures_hors_ligne_essai_ajouter', false);
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.employes e WHERE e.id = _employe AND e.actif AND e.fusionne_dans IS NULL) THEN RAISE EXCEPTION 'Personne inconnue ou inactive'; END IF;
  INSERT INTO public.heures_hors_ligne_essai (employe_id, ajoute_par) VALUES (_employe, auth.uid()) ON CONFLICT (employe_id) DO NOTHING;
  INSERT INTO public.heures_journal (par, action, employe_id, detail) VALUES (auth.uid(), 'option', _employe, jsonb_build_object('cle', 'hors_ligne_essai', 'valeur', 'ajoute'));
  RETURN public.heures_hors_ligne_reglages();
END $f$;

CREATE FUNCTION public.heures_hors_ligne_essai_retirer(_employe uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.heures_int_ecriture('heures_hors_ligne_essai_retirer', false);
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.heures_hors_ligne_essai x WHERE x.employe_id = _employe;
  IF FOUND THEN INSERT INTO public.heures_journal (par, action, employe_id, detail) VALUES (auth.uid(), 'option', _employe, jsonb_build_object('cle', 'hors_ligne_essai', 'valeur', 'retire')); END IF;
  RETURN public.heures_hors_ligne_reglages();
END $f$;

REVOKE ALL ON FUNCTION public.hors_ligne_moi(), public.heures_hors_ligne_reglages(), public.heures_hors_ligne_essai_ajouter(uuid), public.heures_hors_ligne_essai_retirer(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hors_ligne_moi(), public.heures_hors_ligne_reglages(), public.heures_hors_ligne_essai_ajouter(uuid), public.heures_hors_ligne_essai_retirer(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hors_ligne_moi() TO anon;

-- 5. Les envois : deux réglages facultatifs à la fin. Supprimées puis recréées : deux versions du même nom casseraient les anciens appels.
DROP FUNCTION public.heures_moi_envoyer(date, jsonb, boolean, text, boolean);
CREATE FUNCTION public.heures_moi_envoyer(_jour date, _lignes jsonb, _repas boolean DEFAULT false, _mot text DEFAULT NULL::text, _essai boolean DEFAULT false, _cle uuid DEFAULT NULL::uuid, _vu text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_moi uuid := public.heures_int_ma_fiche(); r jsonb; v_contenu text;
  v_garde boolean := NOT coalesce(_essai, false) AND (_cle IS NOT NULL OR _vu IS NOT NULL);
BEGIN
  PERFORM public.heures_int_ecriture('heures_moi_envoyer', _essai);
  IF v_moi IS NULL THEN RAISE EXCEPTION 'Aucune fiche salarié n''est reliée à votre compte'; END IF;
  IF v_garde THEN
    PERFORM public.heures_int_verrou(v_moi);
    v_contenu := public.heures_int_contenu(_lignes, _repas, _mot);
    -- Déjà reçu : rien n'est réécrit, la journée se relit. Changée depuis par quelqu'un d'autre : la correction qui attend sera proposée au choix.
    IF _cle IS NOT NULL AND public.heures_int_cle_connue(_cle, 'heures_moi_envoyer', v_moi, _jour, v_contenu) THEN
      RETURN public.heures_moi(_jour) || jsonb_build_object('rejoue', true, 'vu', CASE WHEN public.heures_int_meme_journee(v_moi, _jour, _lignes, _repas, _mot) THEN public.heures_int_empreinte_jour(v_moi, _jour) ELSE 'change' END);
    END IF;
    IF _vu IS NOT NULL AND _vu IS DISTINCT FROM public.heures_int_empreinte_jour(v_moi, _jour) THEN
      IF NOT public.heures_int_meme_journee(v_moi, _jour, _lignes, _repas, _mot) THEN
        RETURN public.heures_moi(_jour) || jsonb_build_object('conflit', true, 'vu', public.heures_int_empreinte_jour(v_moi, _jour), 'leur', public.heures_int_leur(v_moi, _jour));
      END IF;
      IF _cle IS NOT NULL THEN PERFORM public.heures_int_cle_garder(_cle, 'heures_moi_envoyer', v_moi, _jour, v_contenu); END IF;
      RETURN public.heures_moi(_jour) || jsonb_build_object('vu', public.heures_int_empreinte_jour(v_moi, _jour));
    END IF;
  END IF;
  BEGIN
    PERFORM public.heures_int_envoyer(v_moi, _jour, _lignes, _repas, _mot, 'compte');
    r := public.heures_moi(_jour);
    IF coalesce(_essai, false) THEN RAISE EXCEPTION USING ERRCODE = 'HX001', MESSAGE = 'essai'; END IF;
  EXCEPTION WHEN SQLSTATE 'HX001' THEN r := r || jsonb_build_object('essai', true); END;
  IF v_garde THEN
    IF _cle IS NOT NULL THEN PERFORM public.heures_int_cle_garder(_cle, 'heures_moi_envoyer', v_moi, _jour, v_contenu); END IF;
    r := r || jsonb_build_object('vu', public.heures_int_empreinte_jour(v_moi, _jour));
  END IF;
  RETURN r;
END $function$;

DROP FUNCTION public.heures_public_envoyer(text, date, jsonb, boolean, text);
CREATE FUNCTION public.heures_public_envoyer(_jeton text, _jour date, _lignes jsonb, _repas boolean DEFAULT false, _mot text DEFAULT NULL::text, _cle uuid DEFAULT NULL::uuid, _vu text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a record; v_contenu text; v_rejoue boolean := false; v_conflit boolean := false;
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', a.etat); END IF;
  -- Un refus se rend en clair, sans rien garder de la tentative : la clé s'écrit avec les heures, dans ce bloc.
  BEGIN
    IF _cle IS NOT NULL OR _vu IS NOT NULL THEN
      PERFORM public.heures_int_verrou(a.employe);
      v_contenu := public.heures_int_contenu(_lignes, _repas, _mot);
      IF _cle IS NOT NULL THEN v_rejoue := public.heures_int_cle_connue(_cle, 'heures_public_envoyer', a.employe, _jour, v_contenu); END IF;
      IF NOT v_rejoue AND _vu IS NOT NULL AND _vu IS DISTINCT FROM public.heures_int_empreinte_jour(a.employe, _jour) THEN
        IF public.heures_int_meme_journee(a.employe, _jour, _lignes, _repas, _mot) THEN
          v_rejoue := true;
          IF _cle IS NOT NULL THEN PERFORM public.heures_int_cle_garder(_cle, 'heures_public_envoyer', a.employe, _jour, v_contenu); END IF;
        ELSE v_conflit := true; END IF;
      END IF;
    END IF;
    IF NOT v_rejoue AND NOT v_conflit THEN
      PERFORM public.heures_int_envoyer(a.employe, _jour, _lignes, _repas, _mot, 'telephone');
      IF _cle IS NOT NULL THEN PERFORM public.heures_int_cle_garder(_cle, 'heures_public_envoyer', a.employe, _jour, v_contenu); END IF;
    END IF;
  EXCEPTION WHEN raise_exception OR invalid_parameter_value OR check_violation OR invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow OR numeric_value_out_of_range THEN
    RETURN jsonb_build_object('acces', 'ouvert', 'erreur', CASE WHEN SQLSTATE IN ('P0001','22023') THEN SQLERRM ELSE 'Saisie illisible' END); END;
  IF v_conflit THEN
    RETURN public.heures_public_moi(_jeton, _jour) || jsonb_build_object('conflit', true, 'vu', public.heures_int_empreinte_jour(a.employe, _jour), 'leur', public.heures_int_leur(a.employe, _jour));
  END IF;
  IF v_rejoue THEN
    RETURN public.heures_public_moi(_jeton, _jour) || jsonb_build_object('rejoue', true, 'vu', CASE WHEN public.heures_int_meme_journee(a.employe, _jour, _lignes, _repas, _mot) THEN public.heures_int_empreinte_jour(a.employe, _jour) ELSE 'change' END);
  END IF;
  IF _cle IS NOT NULL OR _vu IS NOT NULL THEN
    RETURN public.heures_public_moi(_jeton, _jour) || jsonb_build_object('vu', public.heures_int_empreinte_jour(a.employe, _jour));
  END IF;
  RETURN public.heures_public_moi(_jeton, _jour);
END $function$;

DROP FUNCTION public.heures_equipe_enregistrer(jsonb, boolean);
CREATE FUNCTION public.heures_equipe_enregistrer(_actions jsonb, _essai boolean DEFAULT false, _cle uuid DEFAULT NULL::uuid, _vu text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r jsonb; c record; v_contenu text; v_rejoue boolean := false; v_vu text;
BEGIN
  PERFORM public.heures_int_ecriture('heures_equipe_enregistrer', _essai);
  IF NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF coalesce(_essai, false) THEN
    BEGIN
      r := public.heures_int_appliquer(_actions);
      RAISE EXCEPTION USING ERRCODE = 'HX001', MESSAGE = 'essai';
    EXCEPTION WHEN SQLSTATE 'HX001' THEN RETURN r || jsonb_build_object('essai', true); END;
  END IF;
  IF _cle IS NULL AND _vu IS NULL THEN RETURN public.heures_int_appliquer(_actions); END IF;
  -- Hors ligne : une seule personne et un seul jour par envoi.
  SELECT * INTO c FROM public.heures_int_gestes_cible(_actions);
  -- Sans le droit, rien ne se compare : la règle habituelle refuse, avec sa phrase.
  IF NOT public.heures_int_gestes_permis(_actions) THEN RETURN public.heures_int_appliquer(_actions); END IF;
  PERFORM public.heures_int_verrou(c.employe);
  v_contenu := md5(_actions::text);
  IF _cle IS NOT NULL THEN v_rejoue := public.heures_int_cle_connue(_cle, 'heures_equipe_enregistrer', c.employe, c.jour, v_contenu); END IF;
  v_vu := public.heures_int_empreinte_jour(c.employe, c.jour);
  IF v_rejoue THEN
    RETURN jsonb_build_object('rejoue', true, 'employe_id', c.employe, 'jour', c.jour, 'vu', CASE WHEN public.heures_int_gestes_faits(_actions) THEN v_vu ELSE 'change' END);
  END IF;
  IF _vu IS NOT NULL AND _vu IS DISTINCT FROM v_vu THEN
    IF NOT public.heures_int_gestes_faits(_actions) THEN
      RETURN jsonb_build_object('conflit', true, 'employe_id', c.employe, 'jour', c.jour, 'vu', v_vu, 'leur', public.heures_int_leur(c.employe, c.jour) || jsonb_build_object('lignes',
        (SELECT coalesce(jsonb_agg(x.value), '[]'::jsonb) FROM jsonb_array_elements(public.heures_equipe_jour(c.jour)->'lignes') x WHERE x.value->>'employe_id' = c.employe::text)));
    END IF;
    IF _cle IS NOT NULL THEN PERFORM public.heures_int_cle_garder(_cle, 'heures_equipe_enregistrer', c.employe, c.jour, v_contenu); END IF;
    RETURN jsonb_build_object('validees', 0, 'corrigees', 0, 'demandees', 0, 'saisies', 0, 'retirees', 0, 'repas', 0, 'equipe', 0, 'renforts', 0, 'phrases', '[]'::jsonb, 'employe_id', c.employe, 'jour', c.jour, 'vu', v_vu);
  END IF;
  r := public.heures_int_appliquer(_actions);
  IF _cle IS NOT NULL THEN PERFORM public.heures_int_cle_garder(_cle, 'heures_equipe_enregistrer', c.employe, c.jour, v_contenu); END IF;
  RETURN r || jsonb_build_object('employe_id', c.employe, 'jour', c.jour, 'vu', public.heures_int_empreinte_jour(c.employe, c.jour));
END $function$;

REVOKE ALL ON FUNCTION public.heures_moi_envoyer(date, jsonb, boolean, text, boolean, uuid, text), public.heures_public_envoyer(text, date, jsonb, boolean, text, uuid, text),
  public.heures_equipe_enregistrer(jsonb, boolean, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.heures_moi_envoyer(date, jsonb, boolean, text, boolean, uuid, text), public.heures_equipe_enregistrer(jsonb, boolean, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.heures_public_envoyer(text, date, jsonb, boolean, text, uuid, text) TO anon, authenticated, service_role;

-- 6. Les lectures rendent l'empreinte de chaque journée et, pour un téléphone, l'interrupteur (droits inchangés).
CREATE OR REPLACE FUNCTION public.heures_int_semaine(_employe uuid, _jour date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH b AS (SELECT date_trunc('week', _jour)::date AS lundi, public.heures_int_aujourdhui() AS auj),
  l AS (SELECT x.*, a.numero, a.nom FROM b, public.heures_int_lignes(b.lundi, b.lundi + 6, _employe) x LEFT JOIN public.affaires a ON a.id = x.affaire_id)
  SELECT jsonb_build_object('lundi', b.lundi, 'aujourdhui', b.auj,
    'total', (SELECT coalesce(trim_scale(sum(l.heures)), 0) FROM l WHERE l.statut IN ('soumis','valide')),
    'jours', (SELECT jsonb_agg(jsonb_build_object('jour', j.d::date, 'ferme', j.d::date > b.auj OR j.d::date < b.auj - 45 OR EXISTS (SELECT 1 FROM public.heures_mois m WHERE m.mois = date_trunc('month', j.d)::date AND m.arrete),
        'repas_non_fourni', coalesce(w.repas_non_fourni, false), 'mot', w.mot, 'envoye_le', w.envoye_le, 'vu', public.heures_int_empreinte_jour(_employe, j.d::date),
        -- Ce qu'un chef ou la RH a changé depuis l'envoi : la personne le voit, avec la raison.
        'suivi', coalesce((SELECT jsonb_agg(jsonb_build_object('geste', g.action, 'ou', g.detail->>'ou', 'effet', g.detail->>'effet', 'motif', g.detail->>'motif', 'par', public.heures_int_nom(g.par)) ORDER BY g.id)
          FROM public.heures_journal g WHERE g.employe_id = _employe AND g.jour = j.d::date AND g.action IN ('corriger', 'saisir', 'retirer') AND (w.envoye_le IS NULL OR g.le > w.envoye_le)), '[]'::jsonb),
        'lignes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'genre', l.genre, 'affaire', CASE WHEN l.affaire_id IS NOT NULL THEN jsonb_build_object('id', l.affaire_id, 'numero', l.numero, 'nom', l.nom) END,
            'code', l.code, 'lieu', l.lieu, 'etape', l.etape, 'debut', to_char(l.debut, 'HH24:MI'), 'fin', to_char(l.fin, 'HH24:MI'), 'pause', l.pause, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit),
            'statut', l.statut, 'motif', CASE WHEN l.statut = 'rejete' THEN l.motif END, 'chef', l.chef_nom) ORDER BY l.debut NULLS LAST, l.numero) FROM l WHERE l.jour = j.d::date AND l.id IS NOT NULL), '[]'::jsonb),
        'prevu', coalesce((SELECT jsonb_agg(jsonb_build_object('affaire', CASE WHEN l.affaire_id IS NOT NULL THEN jsonb_build_object('id', l.affaire_id, 'numero', l.numero, 'nom', l.nom) END,
            'code', l.code, 'lieu', l.lieu, 'etape', l.etape, 'chef', l.chef_nom) || coalesce(l.prevu, '{}'::jsonb) ORDER BY l.prevu->>'debut', l.numero) FROM l WHERE l.jour = j.d::date AND l.id IS NULL), '[]'::jsonb)) ORDER BY j.d)
      FROM generate_series(b.lundi, b.lundi + 6, interval '1 day') j(d) LEFT JOIN public.heures_journees w ON w.employe_id = _employe AND w.jour = j.d::date))
  FROM b $function$;

CREATE OR REPLACE FUNCTION public.heures_equipe_jour(_jour date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET jit TO 'off'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF _jour IS NULL OR _jour NOT BETWEEN public.heures_int_aujourdhui() - 400 AND public.heures_int_aujourdhui() + 60 THEN RAISE EXCEPTION 'Jour hors période'; END IF;
  RETURN (WITH l AS MATERIALIZED (SELECT * FROM public.heures_int_lignes(_jour, _jour)),
    s AS (SELECT x.employe_id, bool_or(x.id IS NOT NULL) AS envoye, public.heures_int_empreinte_jour(x.employe_id, _jour) AS vu FROM l x GROUP BY 1)
    SELECT jsonb_build_object('jour', _jour, 'aujourdhui', public.heures_int_aujourdhui(), 'total', public.heures_int_total(),
      'arrete', EXISTS (SELECT 1 FROM public.heures_mois m WHERE m.mois = date_trunc('month', _jour)::date AND m.arrete),
      'renforts', public.heures_int_renforts(_jour),
      'lignes', coalesce(jsonb_agg(public.heures_int_personne(l.employe_id) || jsonb_build_object('id', l.id, 'genre', l.genre, 'affaire', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) END,
        'code', CASE WHEN l.code = 'maladie' AND NOT public.heures_int_total() THEN 'absent' ELSE l.code END, 'lieu', l.lieu, 'etape', l.etape, 'debut', to_char(l.debut, 'HH24:MI'), 'fin', to_char(l.fin, 'HH24:MI'), 'pause', l.pause, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit),
        'statut', l.statut, 'motif', l.motif, 'source', l.source, 'prevu', l.prevu, 'chef', l.chef_nom, 'chef_titre', l.chef_titre, 'droit', l.droit,
        'ailleurs', l.id IS NULL AND s.envoye, 'repas_non_fourni', coalesce(j.repas_non_fourni, false), 'mot', j.mot, 'dispo', public.heures_int_dispo(l.employe_id, _jour), 'vu', s.vu)
        ORDER BY a.numero NULLS LAST, l.lieu, l.employe_id), '[]'::jsonb))
    FROM l JOIN s ON s.employe_id = l.employe_id LEFT JOIN public.affaires a ON a.id = l.affaire_id LEFT JOIN public.heures_journees j ON j.employe_id = l.employe_id AND j.jour = l.jour
    WHERE l.droit IN ('valider','voir'));
END $function$;

CREATE OR REPLACE FUNCTION public.heures_public_moi(_jeton text, _jour date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a record; v_auj date := public.heures_int_aujourdhui(); v_jour date := coalesce(_jour, public.heures_int_aujourdhui());
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN public.heures_int_porte(a.etat, a.intervenant); END IF;
  IF v_jour NOT BETWEEN v_auj - 60 AND v_auj + 21 THEN v_jour := v_auj; END IF;
  RETURN jsonb_build_object('acces', 'ouvert', 'prenom', (SELECT e.prenom FROM public.employes e WHERE e.id = a.employe), 'semaine', public.heures_int_semaine(a.employe, v_jour))
    || jsonb_build_object('hors_ligne', public.heures_int_hors_ligne(a.employe)) || CASE WHEN public.heures_int_hors_ligne(a.employe) THEN jsonb_build_object('fiche', a.employe) ELSE '{}'::jsonb END;
END $function$;

CREATE OR REPLACE FUNCTION public.planning_public_moi(_jeton text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN public.heures_int_porte(a.etat, a.intervenant); END IF;
  RETURN jsonb_build_object('acces', 'ouvert') || public.planning_int_moi(a.employe)
    || jsonb_build_object('hors_ligne', public.heures_int_hors_ligne(a.employe)) || CASE WHEN public.heures_int_hors_ligne(a.employe) THEN jsonb_build_object('fiche', a.employe) ELSE '{}'::jsonb END;
END $function$;

-- Retour en arrière : retirer « --RETOUR » au début de chaque ligne ci-dessous et exécuter en une fois.
--RETOUR DROP FUNCTION public.heures_moi_envoyer(date, jsonb, boolean, text, boolean, uuid, text);
--RETOUR DROP FUNCTION public.heures_public_envoyer(text, date, jsonb, boolean, text, uuid, text);
--RETOUR DROP FUNCTION public.heures_equipe_enregistrer(jsonb, boolean, uuid, text);
--RETOUR CREATE OR REPLACE FUNCTION public.heures_int_semaine(_employe uuid, _jour date)
--RETOUR  RETURNS jsonb
--RETOUR  LANGUAGE sql
--RETOUR  STABLE SECURITY DEFINER
--RETOUR  SET search_path TO 'public'
--RETOUR AS $function$
--RETOUR   WITH b AS (SELECT date_trunc('week', _jour)::date AS lundi, public.heures_int_aujourdhui() AS auj),
--RETOUR   l AS (SELECT x.*, a.numero, a.nom FROM b, public.heures_int_lignes(b.lundi, b.lundi + 6, _employe) x LEFT JOIN public.affaires a ON a.id = x.affaire_id)
--RETOUR   SELECT jsonb_build_object('lundi', b.lundi, 'aujourdhui', b.auj,
--RETOUR     'total', (SELECT coalesce(trim_scale(sum(l.heures)), 0) FROM l WHERE l.statut IN ('soumis','valide')),
--RETOUR     'jours', (SELECT jsonb_agg(jsonb_build_object('jour', j.d::date, 'ferme', j.d::date > b.auj OR j.d::date < b.auj - 45 OR EXISTS (SELECT 1 FROM public.heures_mois m WHERE m.mois = date_trunc('month', j.d)::date AND m.arrete),
--RETOUR         'repas_non_fourni', coalesce(w.repas_non_fourni, false), 'mot', w.mot, 'envoye_le', w.envoye_le,
--RETOUR         -- Ce qu'un chef ou la RH a changé depuis l'envoi : la personne le voit, avec la raison.
--RETOUR         'suivi', coalesce((SELECT jsonb_agg(jsonb_build_object('geste', g.action, 'ou', g.detail->>'ou', 'effet', g.detail->>'effet', 'motif', g.detail->>'motif', 'par', public.heures_int_nom(g.par)) ORDER BY g.id)
--RETOUR           FROM public.heures_journal g WHERE g.employe_id = _employe AND g.jour = j.d::date AND g.action IN ('corriger', 'saisir', 'retirer') AND (w.envoye_le IS NULL OR g.le > w.envoye_le)), '[]'::jsonb),
--RETOUR         'lignes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'genre', l.genre, 'affaire', CASE WHEN l.affaire_id IS NOT NULL THEN jsonb_build_object('id', l.affaire_id, 'numero', l.numero, 'nom', l.nom) END,
--RETOUR             'code', l.code, 'lieu', l.lieu, 'etape', l.etape, 'debut', to_char(l.debut, 'HH24:MI'), 'fin', to_char(l.fin, 'HH24:MI'), 'pause', l.pause, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit),
--RETOUR             'statut', l.statut, 'motif', CASE WHEN l.statut = 'rejete' THEN l.motif END, 'chef', l.chef_nom) ORDER BY l.debut NULLS LAST, l.numero) FROM l WHERE l.jour = j.d::date AND l.id IS NOT NULL), '[]'::jsonb),
--RETOUR         'prevu', coalesce((SELECT jsonb_agg(jsonb_build_object('affaire', CASE WHEN l.affaire_id IS NOT NULL THEN jsonb_build_object('id', l.affaire_id, 'numero', l.numero, 'nom', l.nom) END,
--RETOUR             'code', l.code, 'lieu', l.lieu, 'etape', l.etape, 'chef', l.chef_nom) || coalesce(l.prevu, '{}'::jsonb) ORDER BY l.prevu->>'debut', l.numero) FROM l WHERE l.jour = j.d::date AND l.id IS NULL), '[]'::jsonb)) ORDER BY j.d)
--RETOUR       FROM generate_series(b.lundi, b.lundi + 6, interval '1 day') j(d) LEFT JOIN public.heures_journees w ON w.employe_id = _employe AND w.jour = j.d::date))
--RETOUR   FROM b $function$;
--RETOUR CREATE OR REPLACE FUNCTION public.heures_equipe_jour(_jour date)
--RETOUR  RETURNS jsonb
--RETOUR  LANGUAGE plpgsql
--RETOUR  STABLE SECURITY DEFINER
--RETOUR  SET search_path TO 'public'
--RETOUR  SET jit TO 'off'
--RETOUR AS $function$
--RETOUR BEGIN
--RETOUR   IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
--RETOUR   IF _jour IS NULL OR _jour NOT BETWEEN public.heures_int_aujourdhui() - 400 AND public.heures_int_aujourdhui() + 60 THEN RAISE EXCEPTION 'Jour hors période'; END IF;
--RETOUR   RETURN (WITH l AS MATERIALIZED (SELECT * FROM public.heures_int_lignes(_jour, _jour)),
--RETOUR     s AS (SELECT x.employe_id, bool_or(x.id IS NOT NULL) AS envoye FROM l x GROUP BY 1)
--RETOUR     SELECT jsonb_build_object('jour', _jour, 'aujourdhui', public.heures_int_aujourdhui(), 'total', public.heures_int_total(),
--RETOUR       'arrete', EXISTS (SELECT 1 FROM public.heures_mois m WHERE m.mois = date_trunc('month', _jour)::date AND m.arrete),
--RETOUR       'renforts', public.heures_int_renforts(_jour),
--RETOUR       'lignes', coalesce(jsonb_agg(public.heures_int_personne(l.employe_id) || jsonb_build_object('id', l.id, 'genre', l.genre, 'affaire', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) END,
--RETOUR         'code', CASE WHEN l.code = 'maladie' AND NOT public.heures_int_total() THEN 'absent' ELSE l.code END, 'lieu', l.lieu, 'etape', l.etape, 'debut', to_char(l.debut, 'HH24:MI'), 'fin', to_char(l.fin, 'HH24:MI'), 'pause', l.pause, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit),
--RETOUR         'statut', l.statut, 'motif', l.motif, 'source', l.source, 'prevu', l.prevu, 'chef', l.chef_nom, 'chef_titre', l.chef_titre, 'droit', l.droit,
--RETOUR         'ailleurs', l.id IS NULL AND s.envoye, 'repas_non_fourni', coalesce(j.repas_non_fourni, false), 'mot', j.mot, 'dispo', public.heures_int_dispo(l.employe_id, _jour))
--RETOUR         ORDER BY a.numero NULLS LAST, l.lieu, l.employe_id), '[]'::jsonb))
--RETOUR     FROM l JOIN s ON s.employe_id = l.employe_id LEFT JOIN public.affaires a ON a.id = l.affaire_id LEFT JOIN public.heures_journees j ON j.employe_id = l.employe_id AND j.jour = l.jour
--RETOUR     WHERE l.droit IN ('valider','voir'));
--RETOUR END $function$;
--RETOUR CREATE OR REPLACE FUNCTION public.heures_public_moi(_jeton text, _jour date DEFAULT NULL::date)
--RETOUR  RETURNS jsonb
--RETOUR  LANGUAGE plpgsql
--RETOUR  SECURITY DEFINER
--RETOUR  SET search_path TO 'public'
--RETOUR AS $function$
--RETOUR DECLARE a record; v_auj date := public.heures_int_aujourdhui(); v_jour date := coalesce(_jour, public.heures_int_aujourdhui());
--RETOUR BEGIN
--RETOUR   SELECT * INTO a FROM public.heures_int_acces(_jeton);
--RETOUR   IF a.etat <> 'ouvert' THEN RETURN public.heures_int_porte(a.etat, a.intervenant); END IF;
--RETOUR   IF v_jour NOT BETWEEN v_auj - 60 AND v_auj + 21 THEN v_jour := v_auj; END IF;
--RETOUR   RETURN jsonb_build_object('acces', 'ouvert', 'prenom', (SELECT e.prenom FROM public.employes e WHERE e.id = a.employe), 'semaine', public.heures_int_semaine(a.employe, v_jour));
--RETOUR END $function$;
--RETOUR CREATE OR REPLACE FUNCTION public.planning_public_moi(_jeton text)
--RETOUR  RETURNS jsonb
--RETOUR  LANGUAGE plpgsql
--RETOUR  SECURITY DEFINER
--RETOUR  SET search_path TO 'public'
--RETOUR AS $function$
--RETOUR DECLARE a record;
--RETOUR BEGIN
--RETOUR   SELECT * INTO a FROM public.heures_int_acces(_jeton);
--RETOUR   IF a.etat <> 'ouvert' THEN RETURN public.heures_int_porte(a.etat, a.intervenant); END IF;
--RETOUR   RETURN jsonb_build_object('acces', 'ouvert') || public.planning_int_moi(a.employe);
--RETOUR END $function$;
--RETOUR CREATE OR REPLACE FUNCTION public.heures_moi_envoyer(_jour date, _lignes jsonb, _repas boolean DEFAULT false, _mot text DEFAULT NULL::text, _essai boolean DEFAULT false)
--RETOUR  RETURNS jsonb
--RETOUR  LANGUAGE plpgsql
--RETOUR  SECURITY DEFINER
--RETOUR  SET search_path TO 'public'
--RETOUR AS $function$
--RETOUR DECLARE v_moi uuid := public.heures_int_ma_fiche(); r jsonb;
--RETOUR BEGIN
--RETOUR   PERFORM public.heures_int_ecriture('heures_moi_envoyer', _essai);
--RETOUR   IF v_moi IS NULL THEN RAISE EXCEPTION 'Aucune fiche salarié n''est reliée à votre compte'; END IF;
--RETOUR   BEGIN
--RETOUR     PERFORM public.heures_int_envoyer(v_moi, _jour, _lignes, _repas, _mot, 'compte');
--RETOUR     r := public.heures_moi(_jour);
--RETOUR     IF coalesce(_essai, false) THEN RAISE EXCEPTION USING ERRCODE = 'HX001', MESSAGE = 'essai'; END IF;
--RETOUR   EXCEPTION WHEN SQLSTATE 'HX001' THEN r := r || jsonb_build_object('essai', true); END;
--RETOUR   RETURN r;
--RETOUR END $function$;
--RETOUR CREATE OR REPLACE FUNCTION public.heures_public_envoyer(_jeton text, _jour date, _lignes jsonb, _repas boolean DEFAULT false, _mot text DEFAULT NULL::text)
--RETOUR  RETURNS jsonb
--RETOUR  LANGUAGE plpgsql
--RETOUR  SECURITY DEFINER
--RETOUR  SET search_path TO 'public'
--RETOUR AS $function$
--RETOUR DECLARE a record;
--RETOUR BEGIN
--RETOUR   SELECT * INTO a FROM public.heures_int_acces(_jeton);
--RETOUR   IF a.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', a.etat); END IF;
--RETOUR   -- Un refus se rend en clair, sans rien garder de la tentative.
--RETOUR   BEGIN PERFORM public.heures_int_envoyer(a.employe, _jour, _lignes, _repas, _mot, 'telephone');
--RETOUR   EXCEPTION WHEN raise_exception OR invalid_parameter_value OR check_violation OR invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow OR numeric_value_out_of_range THEN
--RETOUR     RETURN jsonb_build_object('acces', 'ouvert', 'erreur', CASE WHEN SQLSTATE IN ('P0001','22023') THEN SQLERRM ELSE 'Saisie illisible' END); END;
--RETOUR   RETURN public.heures_public_moi(_jeton, _jour);
--RETOUR END $function$;
--RETOUR CREATE OR REPLACE FUNCTION public.heures_equipe_enregistrer(_actions jsonb, _essai boolean DEFAULT false)
--RETOUR  RETURNS jsonb
--RETOUR  LANGUAGE plpgsql
--RETOUR  SECURITY DEFINER
--RETOUR  SET search_path TO 'public'
--RETOUR AS $function$
--RETOUR DECLARE r jsonb;
--RETOUR BEGIN
--RETOUR   PERFORM public.heures_int_ecriture('heures_equipe_enregistrer', _essai);
--RETOUR   IF NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
--RETOUR   IF NOT coalesce(_essai, false) THEN RETURN public.heures_int_appliquer(_actions); END IF;
--RETOUR   BEGIN
--RETOUR     r := public.heures_int_appliquer(_actions);
--RETOUR     RAISE EXCEPTION USING ERRCODE = 'HX001', MESSAGE = 'essai';
--RETOUR   EXCEPTION WHEN SQLSTATE 'HX001' THEN RETURN r || jsonb_build_object('essai', true); END;
--RETOUR END $function$;
--RETOUR REVOKE ALL ON FUNCTION public.heures_moi_envoyer(date, jsonb, boolean, text, boolean), public.heures_public_envoyer(text, date, jsonb, boolean, text),
--RETOUR   public.heures_equipe_enregistrer(jsonb, boolean) FROM PUBLIC, anon, authenticated;
--RETOUR GRANT EXECUTE ON FUNCTION public.heures_moi_envoyer(date, jsonb, boolean, text, boolean), public.heures_equipe_enregistrer(jsonb, boolean) TO authenticated, service_role;
--RETOUR GRANT EXECUTE ON FUNCTION public.heures_public_envoyer(text, date, jsonb, boolean, text) TO anon, authenticated, service_role;
--RETOUR DROP FUNCTION public.hors_ligne_moi();
--RETOUR DROP FUNCTION public.heures_hors_ligne_essai_ajouter(uuid);
--RETOUR DROP FUNCTION public.heures_hors_ligne_essai_retirer(uuid);
--RETOUR DROP FUNCTION public.heures_hors_ligne_reglages();
--RETOUR DROP FUNCTION public.heures_int_gestes_faits(jsonb);
--RETOUR DROP FUNCTION public.heures_int_gestes_permis(jsonb);
--RETOUR DROP FUNCTION public.heures_int_gestes_cible(jsonb);
--RETOUR DROP FUNCTION public.heures_int_leur(uuid, date);
--RETOUR DROP FUNCTION public.heures_int_meme_journee(uuid, date, jsonb, boolean, text);
--RETOUR DROP FUNCTION public.heures_int_contenu(jsonb, boolean, text);
--RETOUR DROP FUNCTION public.heures_int_cle_garder(uuid, text, uuid, date, text);
--RETOUR DROP FUNCTION public.heures_int_cle_connue(uuid, text, uuid, date, text);
--RETOUR DROP FUNCTION public.heures_int_verrou(uuid);
--RETOUR DROP FUNCTION public.heures_int_empreinte_jour(uuid, date);
--RETOUR DROP FUNCTION public.heures_int_hors_ligne(uuid);
--RETOUR DROP TABLE public.heures_envois_recus;
--RETOUR DROP TABLE public.heures_hors_ligne_essai;
--RETOUR DELETE FROM public.heures_options WHERE cle = 'hors_ligne';
--RETOUR ALTER TABLE public.heures_options DROP CONSTRAINT heures_options_cle_check;
--RETOUR ALTER TABLE public.heures_options DROP CONSTRAINT heures_options_valeur_check;
--RETOUR ALTER TABLE public.heures_options ADD CONSTRAINT heures_options_cle_check CHECK (cle = 'telephone');
--RETOUR ALTER TABLE public.heures_options ADD CONSTRAINT heures_options_valeur_check CHECK (valeur IN ('ferme', 'ouvert'));
