-- PROPOSITION (lot 2.37, « La permanence ») : à approuver par Gabin. NON APPLIQUÉE.
-- À appliquer APRÈS « Hors ligne 2 » (hors-ligne-2-a-approuver.sql, lot 2.28) : même « Mon chantier », même interrupteur
-- « hors_ligne ». Sur une permanence : la ronde, le dépannage, le relais au collègue. Jamais un prix, jamais une durée
-- par personne : une ronde n'a qu'un prénom et un jour.
-- Ajoute : cinq tables fermées, leurs fonctions, un droit d'écran, deux déclencheurs sur les demandes de facture (les
-- dépannages « à facturer » s'ajoutent à la note, sans montant ; une demande annulée les remet en attente).
-- Change deux fonctions du lot 2.28 : chantier_lire et chantier_public_lire rendent en plus la clé « permanence ».
-- Essais : src/lib/permanence/__tests__/permanence-sql.test.ts.
-- Retour en arrière : la section « --RETOUR » à la fin, AVANT celui du lot 2.28. Tout ce qui a été saisi ici est alors
-- perdu (les notes déjà ajoutées aux demandes de facture restent) ; les photos restent dans le stockage (permanence/).

DO $garde$
DECLARE r record;
BEGIN
  IF to_regprocedure('public.chantier_int_droit(text,uuid,timestamp with time zone)') IS NULL THEN
    RAISE EXCEPTION 'Il faut d''abord appliquer hors-ligne-2-a-approuver.sql (« Mon chantier », lot 2.28) : rien n''est appliqué.';
  END IF;
  IF to_regclass('public.facturation_demandes') IS NULL THEN RAISE EXCEPTION 'Les demandes de facture manquent : rien n''est appliqué.'; END IF;
  IF to_regclass('public.permanence_rondes') IS NOT NULL THEN RAISE EXCEPTION 'Cette proposition est déjà appliquée.'; END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.chantier_lire(uuid)', 'c80e3f9c08d8424a48643a603e85250a'),
    ('public.chantier_public_lire(text,uuid)', 'fe29f72917ec7bdb3c1c67581858f30e')) v(f, attendu)
  LOOP
    IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = r.f::regprocedure) IS DISTINCT FROM r.attendu THEN
      RAISE EXCEPTION 'La fonction % a changé depuis cette proposition : rien n''est appliqué.', r.f;
    END IF;
  END LOOP;
END $garde$;

-- ─── 1. Les tables : aucun accès direct ──────────────────────────────────────

-- La ronde d'un chantier : écrite par le chef de projet, le bureau d'études ou un administrateur. Vide au départ.
CREATE TABLE public.permanence_listes (
  affaire_id uuid PRIMARY KEY REFERENCES public.affaires(id) ON DELETE CASCADE,
  points jsonb NOT NULL DEFAULT '[]'::jsonb,
  revision integer NOT NULL DEFAULT 1,
  ecrit_par uuid NOT NULL
);
-- Une ronde par personne, par chantier et par jour de permanence. Aucune heure, nulle part.
CREATE TABLE public.permanence_rondes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
  employe_id uuid NOT NULL REFERENCES public.employes(id) ON DELETE CASCADE,
  jour date NOT NULL,
  prenom text NOT NULL,
  -- Chaque point tel que la personne l'a vu : id, texte, « bon » ou « probleme », le mot et la clé du signalement.
  points jsonb NOT NULL,
  finie boolean NOT NULL DEFAULT false,
  UNIQUE (affaire_id, employe_id, jour)
);
CREATE INDEX permanence_rondes_affaire ON public.permanence_rondes (affaire_id, jour DESC);
CREATE TABLE public.permanence_depannages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cle uuid NOT NULL UNIQUE,
  contenu text NOT NULL,
  affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
  employe_id uuid NOT NULL REFERENCES public.employes(id) ON DELETE CASCADE,
  prenom text NOT NULL,
  jour date NOT NULL,
  quoi text NOT NULL CHECK (char_length(quoi) BETWEEN 2 AND 500),
  pourquoi text NOT NULL CHECK (pourquoi IN ('usure','casse','demande','defaut')),
  servi text CHECK (char_length(servi) <= 300),
  demande_par text CHECK (char_length(demande_par) <= 120),
  photos text[] NOT NULL DEFAULT '{}' CHECK (cardinality(photos) <= 2),
  signature text CHECK (char_length(signature) BETWEEN 120 AND 400000 AND signature ~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$'),
  reponse text CHECK (reponse IN ('a_facturer','compris','chez_nous')),
  repondu_par uuid,
  repondu_le timestamptz,
  facturation_id uuid REFERENCES public.facturation_demandes(id) ON DELETE SET NULL,
  recu_le timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX permanence_depannages_affaire ON public.permanence_depannages (affaire_id, jour DESC);
CREATE INDEX permanence_depannages_demande ON public.permanence_depannages (facturation_id);
CREATE TABLE public.permanence_relais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cle uuid NOT NULL UNIQUE,
  contenu text NOT NULL,
  affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
  employe_id uuid NOT NULL REFERENCES public.employes(id) ON DELETE CASCADE,
  prenom text NOT NULL,
  jour date NOT NULL,
  texte text NOT NULL CHECK (char_length(texte) BETWEEN 1 AND 500),
  photos text[] NOT NULL DEFAULT '{}' CHECK (cardinality(photos) <= 1),
  retire_le timestamptz,
  recu_le timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX permanence_relais_affaire ON public.permanence_relais (affaire_id, jour DESC);
-- « J'ai lu », par personne.
CREATE TABLE public.permanence_lus (
  relais_id uuid NOT NULL REFERENCES public.permanence_relais(id) ON DELETE CASCADE,
  personne uuid NOT NULL,
  PRIMARY KEY (relais_id, personne)
);

DO $fermer$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['permanence_listes','permanence_rondes','permanence_depannages','permanence_relais','permanence_lus'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role', t);
  END LOOP;
END $fermer$;

-- ─── 2. Quel jour, pour qui ──────────────────────────────────────────────────

-- Les jours de permanence d'une personne sur un chantier : elle y est placée ce jour-là, sur une étape « permanence »,
-- ou le chantier a son tournage (les dates d'événement de l'affaire) ce jour-là. Avec la fin d'un travail de nuit.
CREATE FUNCTION public.permanence_int_jours(_employe uuid, _affaire uuid, _du date, _au date)
 RETURNS TABLE (jour date, nuit boolean, fin time) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $f$
  SELECT q.jour, bool_or(q.lendemain OR coalesce(q.fin <= q.debut, false)),
    max(q.fin) FILTER (WHERE q.lendemain OR coalesce(q.fin <= q.debut, false))
  FROM public.planning_int_affectations(_du, _au, _employe) q JOIN public.affaires a ON a.id = q.affaire_id
  WHERE _employe IS NOT NULL AND q.affaire_id = _affaire AND (coalesce(q.type, '') = 'permanence'
    OR q.jour BETWEEN a.date_evenement_debut AND coalesce(a.date_evenement_fin, a.date_evenement_debut))
  GROUP BY q.jour $f$;

-- Le jour de permanence d'un instant (heure de Paris) : la nuit d'hier tant qu'elle dure, sinon aujourd'hui, sinon la
-- nuit d'hier jusqu'à midi. null : pas de permanence à cet instant.
CREATE FUNCTION public.permanence_int_jour(_employe uuid, _affaire uuid, _quand timestamptz)
 RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  WITH t AS (SELECT (_quand AT TIME ZONE 'Europe/Paris')::date AS d, (_quand AT TIME ZONE 'Europe/Paris')::time AS h),
  j AS (SELECT x.* FROM t, public.permanence_int_jours(_employe, _affaire, t.d - 1, t.d) x)
  SELECT coalesce(
    (SELECT j.jour FROM j, t WHERE j.jour = t.d - 1 AND j.nuit AND t.h < j.fin),
    (SELECT j.jour FROM j, t WHERE j.jour = t.d),
    (SELECT j.jour FROM j, t WHERE j.jour = t.d - 1 AND j.nuit AND t.h < time '12:00')) $f$;

-- ─── 3. La page « Mon chantier » ─────────────────────────────────────────────

-- Gardée avec la page du chantier : sans réseau, tout se lit. Jamais un montant, jamais la réponse du bureau.
CREATE FUNCTION public.permanence_int_page(_affaire uuid, _employe uuid, _compte uuid) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  WITH a AS (SELECT public.heures_int_aujourdhui() AS d, coalesce(_employe, _compte) AS moi),
  r AS (SELECT x.*, x.employe_id = a.moi AS mien, EXISTS (SELECT 1 FROM public.permanence_lus l WHERE l.relais_id = x.id AND l.personne = a.moi) AS lu,
      EXISTS (SELECT 1 FROM public.permanence_lus l WHERE l.relais_id = x.id) AS vu
    FROM public.permanence_relais x, a WHERE x.affaire_id = _affaire AND x.retire_le IS NULL
      AND (x.jour >= a.d - 7 OR NOT EXISTS (SELECT 1 FROM public.permanence_lus l WHERE l.relais_id = x.id))
    ORDER BY x.jour DESC, x.recu_le DESC LIMIT 30)
  SELECT jsonb_build_object(
    'jours', coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('jour', j.jour, 'nuit', CASE WHEN j.nuit THEN true END, 'fin', to_char(j.fin, 'HH24:MI'))) ORDER BY j.jour)
      FROM a, public.permanence_int_jours(_employe, _affaire, a.d - 1, a.d + 30) j), '[]'::jsonb),
    'points', coalesce((SELECT l.points FROM public.permanence_listes l WHERE l.affaire_id = _affaire), '[]'::jsonb),
    'rondes', coalesce((SELECT jsonb_agg(jsonb_build_object('jour', x.jour, 'points', x.points, 'finie', x.finie, 'prenom', x.prenom) ORDER BY x.jour)
      FROM public.permanence_rondes x, a WHERE x.affaire_id = _affaire AND x.employe_id = _employe AND x.jour >= a.d - 1), '[]'::jsonb),
    'depannages', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'cle', x.cle, 'jour', x.jour, 'quoi', x.quoi, 'pourquoi', x.pourquoi) ORDER BY x.recu_le DESC)
      FROM public.permanence_depannages x, a WHERE x.affaire_id = _affaire AND x.employe_id = _employe AND x.jour >= a.d - 7), '[]'::jsonb),
    'relais', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'cle', r.cle, 'jour', r.jour, 'prenom', r.prenom, 'texte', r.texte,
        'photo', cardinality(r.photos) > 0, 'mien', coalesce(r.mien, false), 'lu', r.lu, 'vu', r.vu) ORDER BY r.jour DESC, r.recu_le DESC) FROM r), '[]'::jsonb)) $f$;

CREATE OR REPLACE FUNCTION public.chantier_lire(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d record;
BEGIN
  SELECT * INTO d FROM public.chantier_int_droit(NULL, _affaire);
  IF d.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', 'non'); END IF;
  RETURN public.chantier_int_page(_affaire, d.employe, d.compte, d.jusqu_au)
    || jsonb_build_object('permanence', public.permanence_int_page(_affaire, d.employe, d.compte));
END $f$;
CREATE OR REPLACE FUNCTION public.chantier_public_lire(_jeton text, _affaire uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d record;
BEGIN
  IF _jeton IS NULL THEN RETURN jsonb_build_object('acces', 'non'); END IF;
  SELECT * INTO d FROM public.chantier_int_droit(_jeton, _affaire);
  IF d.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', 'non'); END IF;
  RETURN public.chantier_int_page(_affaire, d.employe, NULL, d.jusqu_au)
    || jsonb_build_object('permanence', public.permanence_int_page(_affaire, d.employe, NULL));
END $f$;

-- ─── 4. Écrire, depuis le chantier ───────────────────────────────────────────

-- La ronde, « J'ai lu » et « Retirer ». « quand » : l'heure du téléphone au geste ; l'accès et le jour se jugent à cet
-- instant, même si l'envoi part le lendemain. { ok } ou { refus: "…" }.
CREATE FUNCTION public.permanence_ecrire(_jeton text, _geste jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d record; v_genre text; v_affaire uuid; v_relais public.permanence_relais; v_quand timestamptz; v_jour date;
  v_points jsonb; v_finie boolean; p jsonb; v_prenom text;
BEGIN
  BEGIN
    v_genre := _geste->>'genre';
    v_quand := least(coalesce((_geste->>'quand')::timestamptz, now()), now());
    IF v_genre = 'ronde' THEN v_affaire := (_geste->>'affaire_id')::uuid;
    ELSE SELECT * INTO v_relais FROM public.permanence_relais x WHERE x.id = (_geste->>'relais_id')::uuid FOR UPDATE; v_affaire := v_relais.affaire_id; END IF;
    v_points := coalesce(_geste->'points', '[]'::jsonb); v_finie := coalesce((_geste->>'finie')::boolean, false);
  EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow THEN
    RETURN jsonb_build_object('refus', 'Envoi illisible'); END;
  IF v_genre NOT IN ('ronde','lu','retirer') OR v_affaire IS NULL THEN
    RETURN jsonb_build_object('refus', CASE WHEN v_genre IN ('lu','retirer') THEN 'Ce relais n''existe plus.' ELSE 'Envoi illisible' END); END IF;
  IF v_quand < now() - interval '60 days' THEN RETURN jsonb_build_object('refus', 'Plus de deux mois d''attente : montre-le à ton chef.'); END IF;
  SELECT * INTO d FROM public.chantier_int_droit(_jeton, v_affaire, v_quand);
  IF d.etat <> 'ouvert' THEN RETURN jsonb_build_object('refus', 'Ce chantier n''est plus accessible. Montre-le à ton chef.'); END IF;

  IF v_genre = 'lu' THEN
    INSERT INTO public.permanence_lus (relais_id, personne) VALUES (v_relais.id, coalesce(d.employe, d.compte)) ON CONFLICT DO NOTHING;
    RETURN jsonb_build_object('ok', true);
  END IF;
  IF v_genre = 'retirer' THEN
    IF v_relais.employe_id IS DISTINCT FROM d.employe THEN RETURN jsonb_build_object('refus', 'Seule la personne qui l''a écrit le retire.'); END IF;
    IF v_relais.retire_le IS NULL AND EXISTS (SELECT 1 FROM public.permanence_lus l WHERE l.relais_id = v_relais.id AND l.personne IS DISTINCT FROM d.employe) THEN
      RETURN jsonb_build_object('refus', 'Déjà lu : il reste.'); END IF;
    UPDATE public.permanence_relais x SET retire_le = coalesce(x.retire_le, now()) WHERE x.id = v_relais.id;
    RETURN jsonb_build_object('ok', true);
  END IF;

  v_jour := public.permanence_int_jour(d.employe, v_affaire, v_quand);
  IF v_jour IS NULL THEN RETURN jsonb_build_object('refus', 'Pas de permanence pour toi ce jour-là sur ce chantier.'); END IF;
  IF jsonb_typeof(v_points) <> 'array' OR jsonb_array_length(v_points) > 60 OR (v_finie AND jsonb_array_length(v_points) = 0) THEN
    RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
  FOR p IN SELECT * FROM jsonb_array_elements(v_points) LOOP
    IF coalesce(p->>'id', '') !~ '^[0-9a-f-]{36}$' OR char_length(coalesce(p->>'texte', '')) NOT BETWEEN 1 AND 200
      OR coalesce(p->>'etat', '') NOT IN ('bon','probleme') OR (p->>'etat' = 'probleme' AND btrim(coalesce(p->>'mot', '')) = '')
      OR char_length(coalesce(p->>'mot', '')) > 500 OR coalesce(p->>'envoi', '00000000-0000-0000-0000-000000000000') !~ '^[0-9a-f-]{36}$' THEN
      RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
  END LOOP;
  IF (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(v_points) x) <> jsonb_array_length(v_points) THEN
    RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
  SELECT e.prenom INTO v_prenom FROM public.employes e WHERE e.id = d.employe;
  INSERT INTO public.permanence_rondes (affaire_id, employe_id, jour, prenom, points, finie)
    VALUES (v_affaire, d.employe, v_jour, coalesce(v_prenom, ''),
      coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x->>'id', 'texte', x->>'texte', 'etat', x->>'etat',
        'mot', CASE WHEN x->>'etat' = 'probleme' THEN btrim(x->>'mot') END, 'envoi', CASE WHEN x->>'etat' = 'probleme' THEN x->>'envoi' END)) ORDER BY n)
        FROM jsonb_array_elements(v_points) WITH ORDINALITY y(x, n)), '[]'::jsonb), v_finie)
    ON CONFLICT (affaire_id, employe_id, jour) DO UPDATE SET points = EXCLUDED.points, finie = EXCLUDED.finie, prenom = EXCLUDED.prenom;
  RETURN jsonb_build_object('ok', true, 'jour', v_jour);
END $f$;

-- Un dépannage ou un relais, par le serveur de l'application (les photos y sont vérifiées). « _controle » : tout
-- vérifier sans rien écrire, avant de ranger les fichiers. null : accès fermé ou interrupteur fermé.
CREATE FUNCTION public.permanence_srv_envoi(_jeton text, _compte uuid, _envoi jsonb, _fichiers text[], _controle boolean)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d record; v_genre text; v_cle uuid; v_affaire uuid; v_quand timestamptz; v_jour date; v_contenu text; v_empreintes text[];
  v_quoi text; v_pourquoi text; v_servi text; v_par text; v_signature text; v_texte text; v_prenom text; v_id uuid; v_deja text; r record;
BEGIN
  PERFORM public.chantier_int_comme(CASE WHEN _jeton IS NULL THEN _compte END);
  IF _jeton IS NULL AND _compte IS NULL THEN RETURN NULL; END IF;
  BEGIN
    v_genre := _envoi->>'genre'; v_cle := (_envoi->>'cle')::uuid; v_affaire := (_envoi->>'affaire_id')::uuid;
    v_quand := least(coalesce((_envoi->>'quand')::timestamptz, now()), now());
    v_empreintes := ARRAY(SELECT jsonb_array_elements_text(coalesce(_envoi->'empreintes', '[]'::jsonb)));
  EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow OR invalid_parameter_value THEN
    RETURN jsonb_build_object('refus', 'Envoi illisible'); END;
  v_quoi := btrim(coalesce(_envoi->>'quoi', '')); v_pourquoi := _envoi->>'pourquoi'; v_servi := nullif(btrim(coalesce(_envoi->>'servi', '')), '');
  v_par := nullif(btrim(coalesce(_envoi->>'demande_par', '')), ''); v_signature := nullif(_envoi->>'signature', ''); v_texte := btrim(coalesce(_envoi->>'texte', ''));
  IF v_genre IS NULL OR v_genre NOT IN ('depannage','relais') OR v_cle IS NULL OR v_affaire IS NULL
    OR cardinality(v_empreintes) > (CASE WHEN v_genre = 'depannage' THEN 2 ELSE 1 END)
    OR EXISTS (SELECT 1 FROM unnest(v_empreintes) e WHERE e !~ '^[0-9a-f]{64}$')
    OR (v_genre = 'depannage' AND (char_length(v_quoi) NOT BETWEEN 2 AND 500 OR coalesce(v_pourquoi, '') NOT IN ('usure','casse','demande','defaut')
      OR char_length(coalesce(v_servi, '')) > 300 OR char_length(coalesce(v_par, '')) > 120
      OR (v_signature IS NOT NULL AND (char_length(v_signature) NOT BETWEEN 120 AND 400000 OR v_signature !~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$'))))
    OR (v_genre = 'relais' AND char_length(v_texte) NOT BETWEEN 1 AND 500) THEN
    RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
  IF v_quand < now() - interval '60 days' THEN RETURN jsonb_build_object('refus', 'Plus de deux mois d''attente : montre-le à ton chef.'); END IF;
  SELECT * INTO d FROM public.chantier_int_droit(_jeton, v_affaire, v_quand);
  IF d.etat <> 'ouvert' THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('permanence:' || coalesce(d.employe, d.compte)::text, 0));
  v_contenu := md5(jsonb_build_array(v_genre, v_affaire, v_quoi, v_pourquoi, v_servi, v_par, md5(coalesce(v_signature, '')), v_texte, v_empreintes)::text);
  IF v_genre = 'depannage' THEN SELECT x.contenu || x.employe_id::text INTO v_deja FROM public.permanence_depannages x WHERE x.cle = v_cle;
  ELSE SELECT x.contenu || x.employe_id::text INTO v_deja FROM public.permanence_relais x WHERE x.cle = v_cle; END IF;
  IF v_deja IS NOT NULL THEN
    IF v_deja = v_contenu || d.employe::text THEN RETURN jsonb_build_object('ok', true, 'rejoue', true); END IF;
    RETURN jsonb_build_object('refus', 'Cet envoi ne correspond pas à celui déjà reçu.');
  END IF;
  v_jour := public.permanence_int_jour(d.employe, v_affaire, v_quand);
  IF v_jour IS NULL THEN RETURN jsonb_build_object('refus', 'Pas de permanence pour toi ce jour-là sur ce chantier.'); END IF;
  IF (SELECT count(*) FROM public.permanence_depannages x WHERE x.employe_id = d.employe AND x.jour = v_jour)
    + (SELECT count(*) FROM public.permanence_relais x WHERE x.employe_id = d.employe AND x.jour = v_jour) >= 40 THEN
    RETURN jsonb_build_object('refus', '40 messages aujourd''hui : c''est le maximum.'); END IF;
  IF _controle THEN RETURN jsonb_build_object('ok', true, 'controle', true, 'affaire_id', v_affaire); END IF;
  -- Chaque photo à son nom, qui porte son empreinte, et bien arrivée dans le stockage.
  IF cardinality(coalesce(_fichiers, '{}')) <> cardinality(v_empreintes) OR EXISTS (SELECT 1 FROM unnest(coalesce(_fichiers, '{}')) WITH ORDINALITY f(c, n)
      WHERE f.c <> 'permanence/' || v_affaire::text || '/' || v_cle::text || '-' || n || '-' || left(v_empreintes[n::int], 16) || '.jpg' OR public.chantier_int_fichier(f.c) IS NULL) THEN
    RETURN jsonb_build_object('refus', 'La photo n''est pas arrivée.'); END IF;
  SELECT e.prenom INTO v_prenom FROM public.employes e WHERE e.id = d.employe;
  IF v_genre = 'relais' THEN
    INSERT INTO public.permanence_relais (cle, contenu, affaire_id, employe_id, prenom, jour, texte, photos)
      VALUES (v_cle, v_contenu, v_affaire, d.employe, coalesce(v_prenom, ''), v_jour, v_texte, coalesce(_fichiers, '{}'));
    RETURN jsonb_build_object('ok', true);
  END IF;
  INSERT INTO public.permanence_depannages (cle, contenu, affaire_id, employe_id, prenom, jour, quoi, pourquoi, servi, demande_par, photos, signature)
    VALUES (v_cle, v_contenu, v_affaire, d.employe, coalesce(v_prenom, ''), v_jour, v_quoi, v_pourquoi, v_servi, v_par, coalesce(_fichiers, '{}'), v_signature)
    RETURNING id INTO v_id;
  -- Le chargé d'affaires est prévenu dans Staffing (à défaut, les administrateurs). Aucun mail.
  FOR r IN WITH c AS (SELECT u.uid FROM public.affaires a CROSS JOIN LATERAL (SELECT a.charge_affaires_id AS uid
        UNION SELECT e.profile_id FROM public.affaire_roles q JOIN public.employes e ON e.id = q.employe_id WHERE q.affaire_id = a.id AND q.role::text = 'charge_affaires') u
      WHERE a.id = v_affaire AND u.uid IS NOT NULL)
    SELECT a.numero, a.nom, x.uid FROM public.affaires a CROSS JOIN LATERAL (
      SELECT uid FROM c UNION SELECT ur.user_id FROM public.user_roles ur WHERE NOT EXISTS (SELECT 1 FROM c) AND ur.role::text = 'admin' AND ur.status::text <> 'desactive') x
    WHERE a.id = v_affaire AND x.uid IS DISTINCT FROM d.compte LOOP
    PERFORM public.create_notification(r.uid, 'system'::public.notification_type, 'Dépannage à regarder', r.numero || ' ' || r.nom || ' · ' || coalesce(v_prenom, ''),
      '/affaires/' || v_affaire::text, jsonb_build_object('permanence_depannage', v_id));
  END LOOP;
  RETURN jsonb_build_object('ok', true);
END $f$;

-- La photo d'un relais (les personnes du chantier et le bureau) ou d'un dépannage (le bureau). null : tout refus.
CREATE FUNCTION public.permanence_srv_photo(_jeton text, _compte uuid, _genre text, _id uuid, _n integer) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d record; v_affaire uuid; v_chemin text;
BEGIN
  PERFORM public.chantier_int_comme(CASE WHEN _jeton IS NULL THEN _compte END);
  IF _jeton IS NULL AND _compte IS NULL THEN RETURN NULL; END IF;
  IF _genre = 'relais' THEN SELECT x.affaire_id, x.photos[_n] INTO v_affaire, v_chemin FROM public.permanence_relais x WHERE x.id = _id AND x.retire_le IS NULL;
  ELSIF _genre = 'depannage' THEN SELECT x.affaire_id, x.photos[_n] INTO v_affaire, v_chemin FROM public.permanence_depannages x WHERE x.id = _id;
  END IF;
  IF v_chemin IS NULL THEN RETURN NULL; END IF;
  IF _jeton IS NULL AND public.chantier_int_bureau(v_affaire) THEN NULL;
  ELSIF _genre = 'relais' THEN
    SELECT * INTO d FROM public.chantier_int_droit(_jeton, v_affaire);
    IF d.etat <> 'ouvert' THEN RETURN NULL; END IF;
  ELSE RETURN NULL;
  END IF;
  RETURN jsonb_build_object('chemin', v_chemin, 'mime', 'image/jpeg', 'nom', 'photo.jpg');
END $f$;

-- ─── 5. La demande de facture ────────────────────────────────────────────────

CREATE FUNCTION public.permanence_int_pourquoi(_p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
  SELECT CASE _p WHEN 'usure' THEN 'usure' WHEN 'casse' THEN 'casse pendant le tournage' WHEN 'demande' THEN 'demande en plus' ELSE 'défaut de chez nous' END $f$;
-- Ajoute à la note d'une demande ouverte les dépannages « à facturer » pas encore notés ; chacun une seule fois. La note
-- est limitée à 1 000 signes : ce qui ne tient pas attend la demande suivante. Aucun montant.
CREATE FUNCTION public.permanence_int_noter(_demande uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE f public.facturation_demandes; x record; v_ligne text; v_note text;
BEGIN
  SELECT * INTO f FROM public.facturation_demandes q WHERE q.id = _demande AND q.annulee_le IS NULL AND q.facturee_le IS NULL FOR UPDATE;
  IF f.id IS NULL THEN RETURN; END IF;
  v_note := f.note;
  FOR x IN SELECT * FROM public.permanence_depannages q WHERE q.affaire_id = f.affaire_id AND q.reponse = 'a_facturer' AND q.facturation_id IS NULL
      ORDER BY q.jour, q.recu_le FOR UPDATE LOOP
    v_ligne := left('Dépannage du ' || to_char(x.jour, 'DD/MM') || ' : ' || regexp_replace(x.quoi, '\s+', ' ', 'g') || ' (' || public.permanence_int_pourquoi(x.pourquoi) || ')'
      || coalesce('. Servi : ' || regexp_replace(x.servi, '\s+', ' ', 'g'), '') || coalesce('. Demandé par : ' || x.demande_par, ''), 300);
    CONTINUE WHEN length(coalesce(v_note || E'\n', '') || v_ligne) > 1000;
    v_note := coalesce(v_note || E'\n', '') || v_ligne;
    UPDATE public.permanence_depannages q SET facturation_id = f.id WHERE q.id = x.id;
  END LOOP;
  IF v_note IS DISTINCT FROM f.note THEN UPDATE public.facturation_demandes q SET note = v_note WHERE q.id = f.id; END IF;
END $f$;
CREATE FUNCTION public.permanence_facture_creee() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN PERFORM public.permanence_int_noter(NEW.id); RETURN NULL; END $f$;
CREATE TRIGGER trg_permanence_facture_creee AFTER INSERT ON public.facturation_demandes
  FOR EACH ROW EXECUTE FUNCTION public.permanence_facture_creee();
-- Annulée : ses dépannages redeviennent à noter, sur une autre demande ouverte s'il y en a une.
CREATE FUNCTION public.permanence_facture_annulee() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  UPDATE public.permanence_depannages x SET facturation_id = NULL WHERE x.facturation_id = NEW.id;
  PERFORM public.permanence_int_noter(q.id) FROM public.facturation_demandes q
    WHERE q.affaire_id = NEW.affaire_id AND q.annulee_le IS NULL AND q.facturee_le IS NULL ORDER BY q.demandee_le DESC LIMIT 1;
  RETURN NULL;
END $f$;
CREATE TRIGGER trg_permanence_facture_annulee AFTER UPDATE OF annulee_le ON public.facturation_demandes
  FOR EACH ROW WHEN (OLD.annulee_le IS NULL AND NEW.annulee_le IS NOT NULL) EXECUTE FUNCTION public.permanence_facture_annulee();

-- ─── 6. Au bureau ────────────────────────────────────────────────────────────

-- Sur la fiche du chantier. null : fermé, ou pas le droit de lire « Reçu du chantier ».
CREATE FUNCTION public.permanence_bureau(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT public.chantier_int_bureau(_affaire) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'peut_liste', public.chantier_int_peut_allumer(_affaire),
    'points', coalesce((SELECT l.points FROM public.permanence_listes l WHERE l.affaire_id = _affaire), '[]'::jsonb),
    'revision', coalesce((SELECT l.revision FROM public.permanence_listes l WHERE l.affaire_id = _affaire), 0),
    'rondes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'jour', x.jour, 'prenom', x.prenom, 'finie', x.finie, 'points', x.points) ORDER BY x.jour DESC, x.prenom)
      FROM public.permanence_rondes x WHERE x.affaire_id = _affaire AND x.jour >= public.heures_int_aujourdhui() - 14), '[]'::jsonb),
    'depannages', coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', y.id, 'jour', y.jour, 'prenom', y.prenom, 'quoi', y.quoi, 'pourquoi', y.pourquoi,
        'servi', y.servi, 'demande_par', y.demande_par, 'photos', nullif(cardinality(y.photos), 0), 'signe', CASE WHEN y.signature IS NOT NULL THEN true END,
        'reponse', y.reponse, 'repondu_par', public.heures_int_nom(y.repondu_par), 'note', CASE WHEN y.facturation_id IS NOT NULL THEN true END)) ORDER BY y.jour DESC, y.recu_le DESC)
      FROM (SELECT * FROM public.permanence_depannages x WHERE x.affaire_id = _affaire ORDER BY x.jour DESC, x.recu_le DESC LIMIT 100) y), '[]'::jsonb),
    'relais', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'jour', x.jour, 'prenom', x.prenom, 'texte', x.texte, 'photo', cardinality(x.photos) > 0,
        'lu', EXISTS (SELECT 1 FROM public.permanence_lus l WHERE l.relais_id = x.id)) ORDER BY x.jour DESC, x.recu_le DESC)
      FROM public.permanence_relais x WHERE x.affaire_id = _affaire AND x.retire_le IS NULL AND x.jour >= public.heures_int_aujourdhui() - 7), '[]'::jsonb));
END $f$;

-- La liste de la ronde. Un point gardé garde son identifiant. « _revision » : la liste vue.
CREATE FUNCTION public.permanence_liste_ecrire(_affaire uuid, _points jsonb, _revision integer) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE l public.permanence_listes; v_points jsonb;
BEGIN
  IF NOT public.chantier_int_peut_allumer(_affaire) THEN
    RAISE EXCEPTION 'Réservé au chef de projet, au bureau d''études et aux administrateurs' USING ERRCODE = '42501'; END IF;
  IF _points IS NULL OR jsonb_typeof(_points) <> 'array' OR jsonb_array_length(_points) > 60 OR EXISTS (SELECT 1 FROM jsonb_array_elements(_points) x
      WHERE char_length(btrim(coalesce(x->>'texte', ''))) NOT BETWEEN 1 AND 200 OR coalesce(x->>'id', '00000000-0000-0000-0000-000000000000') !~ '^[0-9a-f-]{36}$') THEN
    RAISE EXCEPTION 'Chaque point tient en une ligne (200 signes), 60 au plus' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('permanence-liste:' || _affaire::text, 0));
  SELECT * INTO l FROM public.permanence_listes x WHERE x.affaire_id = _affaire;
  IF coalesce(l.revision, 0) IS DISTINCT FROM _revision THEN RAISE EXCEPTION 'La liste a changé entre-temps : relisez-la' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', coalesce(x->>'id', gen_random_uuid()::text), 'texte', btrim(x->>'texte')) ORDER BY n), '[]'::jsonb)
    INTO v_points FROM jsonb_array_elements(_points) WITH ORDINALITY y(x, n);
  INSERT INTO public.permanence_listes (affaire_id, points, revision, ecrit_par) VALUES (_affaire, v_points, 1, auth.uid())
    ON CONFLICT (affaire_id) DO UPDATE SET points = EXCLUDED.points, revision = permanence_listes.revision + 1, ecrit_par = EXCLUDED.ecrit_par;
  RETURN public.permanence_bureau(_affaire);
END $f$;
-- Partir de la liste d'un autre chantier.
CREATE FUNCTION public.permanence_listes_autres(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT public.chantier_int_peut_allumer(_affaire) THEN
    RAISE EXCEPTION 'Réservé au chef de projet, au bureau d''études et aux administrateurs' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('affaire_id', a.id, 'numero', a.numero, 'nom', a.nom,
      'points', (SELECT jsonb_agg(x->>'texte' ORDER BY n) FROM jsonb_array_elements(l.points) WITH ORDINALITY y(x, n))) ORDER BY a.numero DESC)
    FROM public.permanence_listes l JOIN public.affaires a ON a.id = l.affaire_id
    WHERE l.affaire_id <> _affaire AND jsonb_array_length(l.points) > 0 AND public.chantier_int_voit_affaire(a.id)), '[]'::jsonb);
END $f$;

-- « À facturer », « Compris » ou « Chez nous ». Une fois noté dans une demande de facture, la réponse ne change plus.
CREATE FUNCTION public.permanence_repondre(_depannage uuid, _reponse text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE x public.permanence_depannages;
BEGIN
  SELECT * INTO x FROM public.permanence_depannages q WHERE q.id = _depannage FOR UPDATE;
  IF x.id IS NULL OR NOT public.chantier_int_bureau(x.affaire_id) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF _reponse IS NULL OR _reponse NOT IN ('a_facturer','compris','chez_nous') THEN RAISE EXCEPTION 'Réponse inconnue' USING ERRCODE = '22023'; END IF;
  IF x.facturation_id IS NOT NULL AND _reponse <> x.reponse THEN
    RAISE EXCEPTION 'Déjà noté dans une demande de facture : annulez la demande pour changer la réponse' USING ERRCODE = '22023'; END IF;
  UPDATE public.permanence_depannages q SET reponse = _reponse, repondu_par = auth.uid(), repondu_le = now() WHERE q.id = x.id;
  IF _reponse = 'a_facturer' THEN
    PERFORM public.permanence_int_noter(q.id) FROM public.facturation_demandes q
      WHERE q.affaire_id = x.affaire_id AND q.annulee_le IS NULL AND q.facturee_le IS NULL ORDER BY q.demandee_le DESC LIMIT 1;
  END IF;
  RETURN public.permanence_bureau(x.affaire_id);
END $f$;
CREATE FUNCTION public.permanence_signature(_depannage uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE x public.permanence_depannages;
BEGIN
  SELECT * INTO x FROM public.permanence_depannages q WHERE q.id = _depannage;
  IF x.id IS NULL OR NOT public.chantier_int_bureau(x.affaire_id) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN x.signature;
END $f$;
-- « Dépannages à regarder » : les chantiers dont on est chargé d'affaires ; tous pour un administrateur.
CREATE FUNCTION public.permanence_a_regarder() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'affaire', jsonb_build_object('id', y.affaire_id, 'numero', y.numero, 'nom', y.nom),
      'jour', y.jour, 'prenom', y.prenom, 'quoi', y.quoi, 'pourquoi', y.pourquoi) ORDER BY y.jour, y.recu_le), '[]'::jsonb)
  FROM (SELECT x.*, a.numero, a.nom FROM public.permanence_depannages x JOIN public.affaires a ON a.id = x.affaire_id
    WHERE x.reponse IS NULL AND public.chantier_int_ouvert_bureau() AND public.chantier_int_bureau(x.affaire_id)
      AND (public.is_admin() OR a.charge_affaires_id = auth.uid() OR EXISTS (SELECT 1 FROM public.affaire_roles q JOIN public.employes e ON e.id = q.employe_id
        WHERE q.affaire_id = a.id AND q.role::text = 'charge_affaires' AND e.profile_id = auth.uid()))
    ORDER BY x.jour, x.recu_le LIMIT 100) y $f$;

-- Pour le connecteur (chantier_suivi_lire) : les mêmes droits de lecture que « Reçu du chantier », sans photo, sans
-- signature, sans lien. null : fermé.
CREATE FUNCTION public.permanence_connecteur_lire(_affaires uuid[]) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) OR NOT public.current_user_has_capability('section.affaires')
    OR NOT coalesce((SELECT o.valeur <> 'ferme' FROM public.heures_options o WHERE o.cle = 'hors_ligne'), false) THEN RETURN NULL; END IF;
  RETURN coalesce((SELECT jsonb_object_agg(a.id, jsonb_build_object(
    'rondes', coalesce((SELECT jsonb_agg(jsonb_build_object('jour', x.jour, 'prenom', x.prenom, 'finie', x.finie,
        'problemes', coalesce((SELECT jsonb_agg(jsonb_build_object('point', p->>'texte', 'mot', p->>'mot')) FROM jsonb_array_elements(x.points) p WHERE p->>'etat' = 'probleme'), '[]'::jsonb)) ORDER BY x.jour DESC)
      FROM public.permanence_rondes x WHERE x.affaire_id = a.id AND x.jour >= public.heures_int_aujourdhui() - 14), '[]'::jsonb),
    'depannages', coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('jour', y.jour, 'prenom', y.prenom, 'quoi', y.quoi,
        'pourquoi', public.permanence_int_pourquoi(y.pourquoi), 'servi', y.servi, 'demande_par', y.demande_par, 'signe', y.signature IS NOT NULL, 'reponse', y.reponse)) ORDER BY y.jour DESC)
      FROM (SELECT * FROM public.permanence_depannages q WHERE q.affaire_id = a.id ORDER BY q.jour DESC LIMIT 20) y), '[]'::jsonb),
    'relais', coalesce((SELECT jsonb_agg(jsonb_build_object('jour', x.jour, 'prenom', x.prenom, 'texte', x.texte) ORDER BY x.jour DESC)
      FROM public.permanence_relais x WHERE x.affaire_id = a.id AND x.retire_le IS NULL AND x.jour >= public.heures_int_aujourdhui() - 7), '[]'::jsonb)))
    FROM public.affaires a WHERE a.id = ANY (_affaires[1:100]) AND public.chantier_int_voit_affaire(a.id)), '{}'::jsonb);
END $f$;

-- ─── 7. Les droits ───────────────────────────────────────────────────────────

REVOKE ALL ON FUNCTION public.permanence_int_jours(uuid, uuid, date, date), public.permanence_int_jour(uuid, uuid, timestamptz),
  public.permanence_int_page(uuid, uuid, uuid), public.permanence_ecrire(text, jsonb), public.permanence_srv_envoi(text, uuid, jsonb, text[], boolean),
  public.permanence_srv_photo(text, uuid, text, uuid, integer), public.permanence_int_pourquoi(text), public.permanence_int_noter(uuid),
  public.permanence_facture_creee(), public.permanence_facture_annulee(), public.permanence_bureau(uuid), public.permanence_liste_ecrire(uuid, jsonb, integer),
  public.permanence_listes_autres(uuid), public.permanence_repondre(uuid, text), public.permanence_signature(uuid), public.permanence_a_regarder(),
  public.permanence_connecteur_lire(uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.permanence_ecrire(text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.permanence_bureau(uuid), public.permanence_liste_ecrire(uuid, jsonb, integer), public.permanence_listes_autres(uuid),
  public.permanence_repondre(uuid, text), public.permanence_signature(uuid), public.permanence_a_regarder(), public.permanence_connecteur_lire(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.permanence_srv_envoi(text, uuid, jsonb, text[], boolean), public.permanence_srv_photo(text, uuid, text, uuid, integer) TO service_role;

-- Le droit d'écran : sans lui, les écrans du bureau n'appellent rien. La base décide de ce qu'ils montrent.
INSERT INTO public.capabilities (key, label, description, category, sort_order) VALUES
  ('permanence.bureau', 'La permanence', 'Rondes, dépannages à regarder et relais, sur la fiche des chantiers.', 'affaires', 930);
INSERT INTO public.role_capabilities (role, capability, granted)
  SELECT r.role, 'permanence.bureau', true FROM unnest(enum_range(NULL::public.app_role)) r(role) WHERE r.role::text <> 'ecran_atelier';

-- ─── Retour en arrière ───────────────────────────────────────────────────────
--RETOUR DELETE FROM public.role_capabilities WHERE capability = 'permanence.bureau';
--RETOUR DELETE FROM public.capabilities WHERE key = 'permanence.bureau';
--RETOUR DROP TRIGGER trg_permanence_facture_creee ON public.facturation_demandes;
--RETOUR DROP TRIGGER trg_permanence_facture_annulee ON public.facturation_demandes;
--RETOUR CREATE OR REPLACE FUNCTION public.chantier_lire(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
--RETOUR DECLARE d record;
--RETOUR BEGIN
--RETOUR   SELECT * INTO d FROM public.chantier_int_droit(NULL, _affaire);
--RETOUR   IF d.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', 'non'); END IF;
--RETOUR   RETURN public.chantier_int_page(_affaire, d.employe, d.compte, d.jusqu_au);
--RETOUR END $f$;
--RETOUR CREATE OR REPLACE FUNCTION public.chantier_public_lire(_jeton text, _affaire uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
--RETOUR DECLARE d record;
--RETOUR BEGIN
--RETOUR   IF _jeton IS NULL THEN RETURN jsonb_build_object('acces', 'non'); END IF;
--RETOUR   SELECT * INTO d FROM public.chantier_int_droit(_jeton, _affaire);
--RETOUR   IF d.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', 'non'); END IF;
--RETOUR   RETURN public.chantier_int_page(_affaire, d.employe, NULL, d.jusqu_au);
--RETOUR END $f$;
--RETOUR DO $r$ DECLARE f record; BEGIN FOR f IN SELECT p.oid::regprocedure AS s FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('permanence_int_jours','permanence_int_jour','permanence_int_page','permanence_ecrire','permanence_srv_envoi','permanence_srv_photo','permanence_int_pourquoi','permanence_int_noter','permanence_facture_creee','permanence_facture_annulee','permanence_bureau','permanence_liste_ecrire','permanence_listes_autres','permanence_repondre','permanence_signature','permanence_a_regarder','permanence_connecteur_lire') LOOP EXECUTE 'DROP FUNCTION ' || f.s; END LOOP; END $r$;
--RETOUR DROP TABLE public.permanence_lus, public.permanence_relais, public.permanence_depannages, public.permanence_rondes, public.permanence_listes;
