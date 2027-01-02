-- PROPOSITION (lot 2.35, « Sécurité ») : à approuver par Gabin. NON APPLIQUÉE.
-- « En cas d'accident », les contrôles à l'heure, le permis de feu, l'encadré « Sécurité » d'un chantier.
-- Aucune donnée de santé : un signalement d'accident n'a AUCUN champ libre (ni nom, ni blessure, ni arrêt). Les seuls
-- champs libres sont ceux du permis et du contrôle (qui refusent les mots de santé) et les textes écrits par la RH.
-- Aucune consigne n'est écrite ici : les réglages partent vides, le bouton reste caché tant que la RH ne les a pas remplis.
-- Ajoute : sept tables fermées, leurs fonctions, deux droits d'écran, une tâche par jour (alertes des contrôles dans
-- Staffing, aucun mail). Ne change aucune table ni fonction existante. Ne dépend d'aucune proposition en attente.
-- Essais : src/lib/securite/__tests__/securite-sql.test.ts, retour en arrière à l'identique.
-- Retour en arrière : la section « --RETOUR » à la fin. Tout ce qui a été saisi ici est alors perdu ; les PDF des permis
-- restent dans les documents des chantiers et les photos des bordereaux dans le stockage.

DO $garde$
BEGIN
  IF to_regprocedure('public.planning_int_affectations(date,date,uuid)') IS NULL OR to_regprocedure('public.heures_int_acces(text)') IS NULL
    OR to_regprocedure('public.atelier_int_mes_metiers()') IS NULL OR to_regprocedure('public.fabrication_ecran_session(text)') IS NULL THEN
    RAISE EXCEPTION 'Il faut d''abord « Mon planning », « Mon atelier » et les écrans d''atelier : rien n''est appliqué.';
  END IF;
  IF to_regclass('public.securite_accidents') IS NOT NULL OR EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'securite\_%') THEN
    RAISE EXCEPTION 'Cette proposition est déjà appliquée.';
  END IF;
END $garde$;

-- ─── 1. Les tables : aucun accès direct ──────────────────────────────────────

-- Une signature est une image, jamais un texte.
CREATE FUNCTION public.securite_int_signature(_s text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
  SELECT pg_catalog.char_length(_s) BETWEEN 120 AND 400000 AND _s ~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' $f$;

-- Écrits par la RH et les administrateurs, dans « Réglages › Sécurité ». Vides au départ.
CREATE TABLE public.securite_reglages (
  cle text PRIMARY KEY CHECK (cle IN ('etapes','personnes','rappel','points_permis')),
  valeur jsonb NOT NULL,
  modifie_le timestamptz NOT NULL DEFAULT now(),
  modifie_par uuid NOT NULL
);

-- Un accident signalé : quand, où (un chantier ou l'atelier), qui a appuyé. Rien d'autre, et aucun texte.
CREATE TABLE public.securite_accidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cle uuid NOT NULL UNIQUE,
  affaire_id uuid REFERENCES public.affaires(id) ON DELETE SET NULL,
  lieu text NOT NULL CHECK (lieu IN ('chantier','atelier','inconnu')),
  signale_le timestamptz NOT NULL,
  recu_le timestamptz NOT NULL DEFAULT now(),
  compte uuid,
  employe_id uuid REFERENCES public.employes(id) ON DELETE SET NULL,
  poste_id uuid,
  traite_le timestamptz,
  traite_par uuid
);

CREATE TABLE public.securite_controles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cle uuid NOT NULL UNIQUE,
  nom text NOT NULL CHECK (char_length(nom) BETWEEN 2 AND 120),
  endroit text CHECK (char_length(endroit) <= 120),
  famille text NOT NULL CHECK (famille IN ('extincteur','masque_filtre','gaz_soudure','lame_fraise','levage_nacelle','echelle_harnais','dechets','autre')),
  metier_id integer REFERENCES public.metiers(id),
  periodicite integer CHECK (periodicite BETWEEN 1 AND 3660),
  mot text CHECK (char_length(mot) <= 300),
  cree_le timestamptz NOT NULL DEFAULT now(), cree_par uuid NOT NULL,
  retire_le timestamptz, retire_par uuid
);
-- Chaque « C'est fait ». Un seul par jour et par contrôle.
CREATE TABLE public.securite_controle_faits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  controle_id uuid NOT NULL REFERENCES public.securite_controles(id) ON DELETE CASCADE,
  cle uuid NOT NULL UNIQUE,
  fait_le date NOT NULL,
  par_qui text CHECK (char_length(par_qui) <= 120),
  chemin text CHECK (chemin ~ '^securite/controles/[0-9a-f-]{36}/[0-9a-f-]{36}-[0-9a-f]{16}\.(pdf|jpg|png)$'),
  mime text CHECK (mime IN ('application/pdf','image/jpeg','image/png')),
  saisi_le timestamptz NOT NULL DEFAULT now(), saisi_par uuid NOT NULL,
  UNIQUE (controle_id, fait_le)
);
-- Une alerte par échéance, jamais deux.
CREATE TABLE public.securite_alertes (
  controle_id uuid NOT NULL REFERENCES public.securite_controles(id) ON DELETE CASCADE,
  echeance date NOT NULL,
  le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (controle_id, echeance)
);

CREATE TABLE public.securite_permis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cle uuid NOT NULL UNIQUE,
  affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
  etape_id uuid REFERENCES public.affaire_etapes_logistiques(id) ON DELETE SET NULL,
  jour date NOT NULL,
  debut time, fin time,
  lieu text CHECK (char_length(lieu) <= 200),
  travail text CHECK (char_length(travail) <= 1000),
  qui_fait text CHECK (char_length(qui_fait) <= 120),
  autorise_par text CHECK (char_length(autorise_par) <= 120),
  points jsonb NOT NULL DEFAULT '[]'::jsonb,
  signature_fait text CHECK (public.securite_int_signature(signature_fait)),
  signature_autorise text CHECK (public.securite_int_signature(signature_autorise)),
  signe_le timestamptz,
  ronde_heure time,
  ronde_par text CHECK (char_length(ronde_par) <= 120),
  ronde_le timestamptz,
  document_id uuid REFERENCES public.affaire_documents(id) ON DELETE SET NULL,
  document_ronde_id uuid REFERENCES public.affaire_documents(id) ON DELETE SET NULL,
  cree_le timestamptz NOT NULL DEFAULT now(), cree_par uuid, cree_employe uuid,
  modifie_le timestamptz NOT NULL DEFAULT now(),
  retire_le timestamptz,
  CHECK (signe_le IS NULL OR (signature_fait IS NOT NULL AND signature_autorise IS NOT NULL))
);
CREATE INDEX securite_permis_affaire ON public.securite_permis (affaire_id, jour DESC);

-- Les documents marqués « nécessaire sur ce chantier ».
CREATE TABLE public.securite_attendus (
  affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
  genre text NOT NULL CHECK (genre IN ('plan_prevention','permis_feu','note_calcul','pv_feu')),
  marque_le timestamptz NOT NULL DEFAULT now(), marque_par uuid NOT NULL,
  PRIMARY KEY (affaire_id, genre)
);

DO $fermer$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['securite_reglages','securite_accidents','securite_controles','securite_controle_faits','securite_alertes',
    'securite_permis','securite_attendus'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role', t);
  END LOOP;
END $fermer$;

-- ─── 2. Qui ──────────────────────────────────────────────────────────────────

-- Un compte actif, jamais le connecteur.
CREATE FUNCTION public.securite_int_actif() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT auth.uid() IS NOT NULL AND auth.jwt()->>'client_id' IS NULL AND public.heures_int_compte_actif(auth.uid()) $f$;
CREATE FUNCTION public.securite_int_role(VARIADIC _roles text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.securite_int_actif() AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.status::text <> 'desactive' AND r.role::text = ANY (_roles)) $f$;
-- Les textes, les numéros, les accidents : RH et administrateurs.
CREATE FUNCTION public.securite_int_regler() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.securite_int_role('admin','rh') $f$;
-- Les contrôles : chefs d'atelier, logistique, administrateurs.
CREATE FUNCTION public.securite_int_controles() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.securite_int_role('admin','logistique','atelier_chef')
    OR (public.securite_int_actif() AND NOT public.securite_int_role('ecran_atelier') AND cardinality(public.atelier_int_mes_metiers()) > 0) $f$;
CREATE FUNCTION public.securite_int_exiger(_oui boolean) RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $f$
BEGIN IF _oui IS NOT TRUE THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF; END $f$;

-- Un mot de santé dans un champ libre : refusé. Aucune donnée de santé, nulle part.
CREATE FUNCTION public.securite_int_sans_sante(VARIADIC _textes text[]) RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $f$
DECLARE x text;
BEGIN
  FOREACH x IN ARRAY _textes LOOP
    IF ' ' || pg_catalog.regexp_replace(pg_catalog.translate(pg_catalog.lower(coalesce(x, '')), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '[^a-z0-9]+', ' ', 'g') || ' '
      ~ ' (blesse|blessee|blesses|blessees|blessure|blessures|accidente|accidentee|victime|victimes|hopital|hospitalise|hospitalisee|hospitalisation|medecin|arret de travail|arret maladie|fracture|entorse|malaise) ' THEN
      RAISE EXCEPTION 'Aucune donnée de santé ici : pour une personne blessée, voir la RH.' USING ERRCODE = '22023';
    END IF;
  END LOOP;
END $f$;

CREATE FUNCTION public.securite_int_voit_affaire(_affaire uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.securite_int_actif() AND public.current_user_has_capability('section.affaires') AND EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND (
    public.is_chef_or_admin() OR public.has_role(auth.uid(), 'logistique'::public.app_role)
    OR public.user_cap_scope('section.affaires') = 'all'
    OR (public.user_cap_scope('section.affaires') = 'own' AND a.charge_affaires_id = auth.uid())
    OR public.user_has_affaire_access(a.id) OR public.user_is_mentioned_on_affaire(a.id))) $f$;

-- ─── 3. Les textes et le bouton « En cas d'accident » ────────────────────────

CREATE FUNCTION public.securite_int_reglage(_cle text, _vide jsonb) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce((SELECT r.valeur FROM public.securite_reglages r WHERE r.cle = _cle), _vide) $f$;
-- Le bouton n'apparaît que si les étapes, les personnes à prévenir et le rappel de la RH sont écrits.
CREATE FUNCTION public.securite_int_pret() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT pg_catalog.jsonb_array_length(public.securite_int_reglage('etapes', '[]')) > 0
    AND pg_catalog.jsonb_array_length(public.securite_int_reglage('personnes', '[]')) > 0
    AND btrim(coalesce(public.securite_int_reglage('rappel', '""') #>> '{}', '')) <> '' $f$;
CREATE FUNCTION public.securite_int_atelier() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT nullif(btrim(l.adresse_complete), '') FROM public.lieux l WHERE l.type::text = 'atelier' AND l.actif ORDER BY l.created_at LIMIT 1 $f$;

-- Les chantiers de la personne, de la veille (un travail de nuit) à dans sept jours : le téléphone les garde pour
-- s'en servir sans réseau. Mêmes lignes et mêmes adresses que « Mon planning ». Chaque ligne dit son premier début, sa
-- dernière fin (« HH:MM ») et le type de l'étape commencée la première : le téléphone choisit ainsi l'adresse du moment.
CREATE FUNCTION public.securite_int_jours(_employe uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $f$
  WITH q AS (SELECT * FROM public.planning_int_affectations(public.heures_int_aujourdhui() - 1, public.heures_int_aujourdhui() + 7, _employe) WHERE _employe IS NOT NULL),
  l AS (SELECT q.jour, q.atelier, a.id AS affaire_id, a.numero, a.nom,
      CASE WHEN NOT q.atelier THEN nullif(btrim(coalesce(g.lieu_libre, a.lieu)), '') END AS adresse,
      CASE WHEN NOT q.atelier THEN nullif(concat_ws(' · ', nullif(btrim(g.acces), ''), nullif(btrim(a.acces_livraison), '')), '') END AS acces,
      CASE WHEN NOT q.atelier THEN nullif(btrim(a.code_acces), '') END AS code,
      bool_or(q.lendemain OR coalesce(q.fin <= q.debut, false)) AS nuit, min(q.debut) AS debut,
      -- En minutes, une fin avant le début comptée le lendemain : la plus tardive est bien la dernière.
      max((extract(epoch FROM q.fin) / 60)::integer + CASE WHEN q.lendemain OR coalesce(q.fin <= q.debut, false) THEN 1440 ELSE 0 END) AS fin,
      (array_agg(q.type ORDER BY q.debut NULLS LAST) FILTER (WHERE q.type IS NOT NULL))[1] AS etape
    FROM q JOIN public.affaires a ON a.id = q.affaire_id LEFT JOIN public.affaire_etapes_logistiques g ON g.id = q.etape_id
    GROUP BY 1, 2, 3, 4, 5, 6, 7, 8)
  SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('jour', l.jour, 'atelier', CASE WHEN l.atelier THEN true END, 'affaire_id', l.affaire_id,
    'numero', l.numero, 'nom', l.nom, 'adresse', l.adresse, 'acces', l.acces, 'code', l.code, 'nuit', CASE WHEN l.nuit THEN true END,
    'debut', to_char(l.debut, 'HH24:MI'), 'fin', to_char(make_time((l.fin % 1440) / 60, l.fin % 60, 0), 'HH24:MI'), 'etape', l.etape))
    ORDER BY l.jour, l.debut NULLS LAST, l.atelier, l.numero), '[]'::jsonb) FROM l $f$;

CREATE FUNCTION public.securite_int_urgence(_employe uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT CASE WHEN NOT public.securite_int_pret() THEN jsonb_build_object('pret', false) ELSE jsonb_build_object('pret', true,
    'etapes', public.securite_int_reglage('etapes', '[]'), 'personnes', public.securite_int_reglage('personnes', '[]'),
    'atelier', public.securite_int_atelier(), 'lu_le', now(), 'jours', public.securite_int_jours(_employe)) END $f$;

CREATE FUNCTION public.securite_urgence() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.securite_int_exiger(public.securite_int_actif());
  RETURN public.securite_int_urgence(public.heures_int_ma_fiche());
END $f$;
-- Un téléphone accepté (le même que pour « Mon planning »). Sinon : rien, et le téléphone efface ce qu'il gardait.
CREATE FUNCTION public.securite_public_urgence(_jeton text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN jsonb_build_object('pret', false, 'refuse', true); END IF;
  RETURN public.securite_int_urgence(a.employe);
END $f$;
-- Un écran d'atelier : la session du poste est vérifiée ; il n'a que l'adresse de l'atelier.
CREATE FUNCTION public.securite_srv_ecran(_empreinte text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.fabrication_ecran_session(_empreinte);
  RETURN public.securite_int_urgence(NULL) - 'jours';
END $f$;

-- La phrase du signalement, et rien d'autre.
CREATE FUNCTION public.securite_int_prenom(_compte uuid, _employe uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce((SELECT nullif(btrim(e.prenom), '') FROM public.employes e WHERE e.id = _employe),
    (SELECT nullif(split_part(btrim(coalesce(p.full_name, '')), ' ', 1), '') FROM public.profiles p WHERE p.id = _compte AND position('@' IN coalesce(p.full_name, '')) = 0)) $f$;
CREATE FUNCTION public.securite_int_phrase(a public.securite_accidents) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT 'Un accident a été signalé'
    || coalesce(CASE a.lieu WHEN 'chantier' THEN ' sur ' || (SELECT x.numero FROM public.affaires x WHERE x.id = a.affaire_id) WHEN 'atelier' THEN ' à l''atelier' END, '')
    || CASE WHEN (a.signale_le AT TIME ZONE 'Europe/Paris')::date <> public.heures_int_aujourdhui() THEN ' le ' || to_char(a.signale_le AT TIME ZONE 'Europe/Paris', 'DD/MM') ELSE '' END
    || ' à ' || to_char(a.signale_le AT TIME ZONE 'Europe/Paris', 'FMHH24" h "MI')
    || CASE WHEN a.poste_id IS NOT NULL THEN coalesce(' depuis l''écran « ' || (SELECT p.libelle FROM public.fabrication_ecran_postes p WHERE p.id = a.poste_id) || ' »', '') || '. Appelle l''atelier.'
       ELSE coalesce(' par ' || public.securite_int_prenom(a.compte, a.employe_id) || '. Appelle ' || public.securite_int_prenom(a.compte, a.employe_id) || '.', '.') END $f$;

-- Un seul envoi par clé : le même, deux fois, compte une fois. Prévient les administrateurs et la RH.
CREATE FUNCTION public.securite_int_signaler(_cle uuid, _affaire uuid, _lieu text, _le timestamptz, _compte uuid, _employe uuid, _poste uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE x public.securite_accidents; v_lieu text := coalesce(_lieu, 'inconnu'); r record; v_phrase text;
BEGIN
  IF _cle IS NULL OR v_lieu NOT IN ('chantier','atelier','inconnu') THEN RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('securite:' || _cle::text, 0));
  SELECT * INTO x FROM public.securite_accidents q WHERE q.cle = _cle;
  IF x.id IS NOT NULL THEN
    IF x.compte IS DISTINCT FROM _compte OR x.employe_id IS DISTINCT FROM _employe OR x.poste_id IS DISTINCT FROM _poste THEN
      RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
    RETURN jsonb_build_object('ok', true, 'rejoue', true, 'le', x.signale_le);
  END IF;
  IF v_lieu = 'chantier' AND NOT EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire) THEN v_lieu := 'inconnu'; END IF;
  INSERT INTO public.securite_accidents (cle, affaire_id, lieu, signale_le, compte, employe_id, poste_id)
    VALUES (_cle, CASE WHEN v_lieu = 'chantier' THEN _affaire END, v_lieu, greatest(least(coalesce(_le, now()), now()), now() - interval '30 days'), _compte, _employe, _poste)
    RETURNING * INTO x;
  v_phrase := public.securite_int_phrase(x);
  FOR r IN SELECT DISTINCT u.user_id FROM public.user_roles u WHERE u.role::text IN ('admin','rh') AND u.status::text <> 'desactive' AND u.user_id IS DISTINCT FROM _compte LOOP
    PERFORM public.create_notification(r.user_id, 'system'::public.notification_type, 'Accident signalé', v_phrase, '/', jsonb_build_object('securite_accident', x.id));
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'le', x.signale_le);
END $f$;
CREATE FUNCTION public.securite_signaler(_cle uuid, _affaire uuid, _lieu text, _le timestamptz) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.securite_int_exiger(public.securite_int_actif());
  RETURN public.securite_int_signaler(_cle, _affaire, _lieu, _le, auth.uid(), public.heures_int_ma_fiche(), NULL);
END $f$;
CREATE FUNCTION public.securite_public_signaler(_jeton text, _cle uuid, _affaire uuid, _lieu text, _le timestamptz) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN jsonb_build_object('refus', 'Ce téléphone n''est plus accepté : appelle directement.'); END IF;
  RETURN public.securite_int_signaler(_cle, _affaire, _lieu, _le, NULL, a.employe, NULL);
END $f$;
CREATE FUNCTION public.securite_srv_ecran_signaler(_empreinte text, _cle uuid, _le timestamptz) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE s jsonb;
BEGIN
  s := public.fabrication_ecran_session(_empreinte);
  RETURN public.securite_int_signaler(_cle, NULL, 'atelier', _le, NULL, NULL, (s->>'poste_id')::uuid);
END $f$;

-- Chez la RH : en tête jusqu'à « C'est traité », avec le rappel qu'elle a écrit.
CREATE FUNCTION public.securite_accidents_ouverts() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.securite_int_exiger(public.securite_int_regler());
  RETURN jsonb_build_object('rappel', public.securite_int_reglage('rappel', '""') #>> '{}',
    'lignes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'phrase', public.securite_int_phrase(a), 'le', a.signale_le) ORDER BY a.signale_le), '[]'::jsonb)
      FROM public.securite_accidents a WHERE a.traite_le IS NULL));
END $f$;
CREATE FUNCTION public.securite_accident_traiter(_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.securite_int_exiger(public.securite_int_regler());
  UPDATE public.securite_accidents a SET traite_le = now(), traite_par = auth.uid() WHERE a.id = _id AND a.traite_le IS NULL;
  RETURN public.securite_accidents_ouverts();
END $f$;

CREATE FUNCTION public.securite_moi() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object('regler', public.securite_int_regler(), 'controles', public.securite_int_controles()) $f$;

CREATE FUNCTION public.securite_reglages_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.securite_int_exiger(public.securite_int_regler());
  RETURN jsonb_build_object('etapes', public.securite_int_reglage('etapes', '[]'), 'personnes', public.securite_int_reglage('personnes', '[]'),
    'rappel', public.securite_int_reglage('rappel', '""'), 'points_permis', public.securite_int_reglage('points_permis', '[]'),
    'pret', public.securite_int_pret(), 'atelier', public.securite_int_atelier());
END $f$;
CREATE FUNCTION public.securite_reglages_ecrire(_cle text, _valeur jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE x jsonb; v jsonb; n integer := 0;
BEGIN
  PERFORM public.securite_int_exiger(public.securite_int_regler());
  IF _cle = 'rappel' THEN
    IF jsonb_typeof(_valeur) IS DISTINCT FROM 'string' OR char_length(_valeur #>> '{}') > 2000 THEN RAISE EXCEPTION 'Texte trop long' USING ERRCODE = '22023'; END IF;
    v := to_jsonb(btrim(_valeur #>> '{}'));
  ELSIF _cle IN ('etapes','points_permis') THEN
    IF jsonb_typeof(_valeur) IS DISTINCT FROM 'array' OR jsonb_array_length(_valeur) > 40 THEN RAISE EXCEPTION '40 lignes au plus' USING ERRCODE = '22023'; END IF;
    v := '[]';
    FOR x IN SELECT * FROM jsonb_array_elements(_valeur) LOOP
      IF jsonb_typeof(x) <> 'string' OR char_length(x #>> '{}') > 300 THEN RAISE EXCEPTION 'Une ligne fait 300 caractères au plus' USING ERRCODE = '22023'; END IF;
      IF btrim(x #>> '{}') <> '' AND NOT v ? btrim(x #>> '{}') THEN v := v || to_jsonb(btrim(x #>> '{}')); END IF;
    END LOOP;
  ELSIF _cle = 'personnes' THEN
    IF jsonb_typeof(_valeur) IS DISTINCT FROM 'array' OR jsonb_array_length(_valeur) > 12 THEN RAISE EXCEPTION '12 personnes au plus' USING ERRCODE = '22023'; END IF;
    v := '[]';
    FOR x IN SELECT * FROM jsonb_array_elements(_valeur) LOOP
      n := n + 1;
      IF char_length(btrim(coalesce(x->>'nom', ''))) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'Il manque un nom (ligne %)', n USING ERRCODE = '22023'; END IF;
      IF btrim(coalesce(x->>'numero', '')) !~ '^[+0-9][0-9 .()-]{1,19}$' THEN RAISE EXCEPTION 'Numéro illisible (ligne %)', n USING ERRCODE = '22023'; END IF;
      v := v || jsonb_build_object('nom', btrim(x->>'nom'), 'numero', btrim(x->>'numero'));
    END LOOP;
  ELSE RAISE EXCEPTION 'Réglage inconnu' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.securite_reglages (cle, valeur, modifie_par) VALUES (_cle, v, auth.uid())
    ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur, modifie_le = now(), modifie_par = EXCLUDED.modifie_par;
  RETURN public.securite_reglages_lire();
END $f$;

-- ─── 4. Les contrôles à l'heure ──────────────────────────────────────────────

CREATE FUNCTION public.securite_controles_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_auj date := public.heures_int_aujourdhui();
BEGIN
  PERFORM public.securite_int_exiger(public.securite_int_controles());
  RETURN jsonb_build_object('aujourdhui', v_auj, 'lignes', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', c.id, 'nom', c.nom, 'endroit', c.endroit, 'famille', c.famille, 'metier_id', c.metier_id, 'periodicite', c.periodicite, 'mot', c.mot,
      'fait_id', f.id, 'fait_le', f.fait_le, 'par_qui', f.par_qui, 'document', CASE WHEN f.chemin IS NOT NULL THEN true END,
      'echeance', f.fait_le + c.periodicite)) ORDER BY (f.fait_le + c.periodicite) NULLS LAST, c.nom, c.id), '[]'::jsonb)
    FROM public.securite_controles c LEFT JOIN LATERAL (SELECT * FROM public.securite_controle_faits f WHERE f.controle_id = c.id ORDER BY f.fait_le DESC LIMIT 1) f ON true
    WHERE c.retire_le IS NULL));
END $f$;

CREATE FUNCTION public.securite_controle_enregistrer(_id uuid, _cle uuid, _x jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_id uuid; v_nom text := btrim(coalesce(_x->>'nom', '')); v_endroit text := nullif(btrim(coalesce(_x->>'endroit', '')), '');
  v_mot text := nullif(btrim(coalesce(_x->>'mot', '')), ''); v_famille text := _x->>'famille'; v_metier integer := nullif(_x->>'metier_id', '')::integer;
  v_jours integer := nullif(_x->>'periodicite', '')::integer;
BEGIN
  PERFORM public.securite_int_exiger(public.securite_int_controles());
  IF char_length(v_nom) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Donnez un nom' USING ERRCODE = '22023'; END IF;
  IF coalesce(v_famille, '') NOT IN ('extincteur','masque_filtre','gaz_soudure','lame_fraise','levage_nacelle','echelle_harnais','dechets','autre') THEN
    RAISE EXCEPTION 'Choisissez une famille' USING ERRCODE = '22023'; END IF;
  IF v_jours IS NOT NULL AND v_jours NOT BETWEEN 1 AND 3660 THEN RAISE EXCEPTION 'Entre 1 et 3 660 jours' USING ERRCODE = '22023'; END IF;
  PERFORM public.securite_int_sans_sante(v_nom, v_endroit, v_mot);
  IF _id IS NULL THEN
    IF _cle IS NULL THEN RAISE EXCEPTION 'Envoi illisible' USING ERRCODE = '22023'; END IF;
    INSERT INTO public.securite_controles (cle, nom, endroit, famille, metier_id, periodicite, mot, cree_par)
      VALUES (_cle, v_nom, v_endroit, v_famille, v_metier, v_jours, v_mot, auth.uid()) ON CONFLICT (cle) DO NOTHING RETURNING id INTO v_id;
    IF v_id IS NULL THEN SELECT c.id INTO v_id FROM public.securite_controles c WHERE c.cle = _cle; END IF;
  ELSE
    UPDATE public.securite_controles c SET nom = v_nom, endroit = v_endroit, famille = v_famille, metier_id = v_metier, periodicite = v_jours, mot = v_mot
      WHERE c.id = _id AND c.retire_le IS NULL RETURNING c.id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Ce contrôle n''existe plus' USING ERRCODE = '22023'; END IF;
  END IF;
  RETURN jsonb_build_object('id', v_id);
END $f$;
CREATE FUNCTION public.securite_controle_retirer(_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.securite_int_exiger(public.securite_int_controles());
  UPDATE public.securite_controles c SET retire_le = now(), retire_par = auth.uid() WHERE c.id = _id AND c.retire_le IS NULL;
  RETURN jsonb_build_object('ok', true);
END $f$;
-- « C'est fait ». Deux fois le même jour : une seule ligne ; le second complète ce qui manque, sans rien écraser.
CREATE FUNCTION public.securite_controle_faire(_controle uuid, _cle uuid, _fait_le date, _par_qui text, _chemin text, _mime text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE f public.securite_controle_faits; v_par text := nullif(btrim(coalesce(_par_qui, '')), '');
BEGIN
  PERFORM public.securite_int_exiger(public.securite_int_controles());
  PERFORM 1 FROM public.securite_controles c WHERE c.id = _controle AND c.retire_le IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ce contrôle n''existe plus' USING ERRCODE = '22023'; END IF;
  IF _fait_le IS NULL OR _fait_le > public.heures_int_aujourdhui() OR _fait_le < DATE '2000-01-01' THEN
    RAISE EXCEPTION 'Donnez la date, aujourd''hui au plus tard' USING ERRCODE = '22023'; END IF;
  PERFORM public.securite_int_sans_sante(v_par);
  IF _chemin IS NOT NULL AND (_chemin NOT LIKE 'securite/controles/' || _controle::text || '/%' OR _mime IS NULL
      OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'documents-fournisseurs' AND o.name = _chemin)) THEN
    RAISE EXCEPTION 'La photo n''est pas arrivée' USING ERRCODE = '22023'; END IF;
  SELECT * INTO f FROM public.securite_controle_faits x WHERE x.controle_id = _controle AND x.fait_le = _fait_le;
  IF f.id IS NOT NULL THEN
    UPDATE public.securite_controle_faits x SET par_qui = coalesce(x.par_qui, v_par), chemin = coalesce(x.chemin, _chemin),
      mime = coalesce(x.mime, CASE WHEN x.chemin IS NULL THEN _mime END) WHERE x.id = f.id;
    RETURN jsonb_build_object('ok', true, 'deja', true, 'id', f.id, 'garde', f.chemin IS NULL AND _chemin IS NOT NULL);
  END IF;
  INSERT INTO public.securite_controle_faits (controle_id, cle, fait_le, par_qui, chemin, mime, saisi_par)
    VALUES (_controle, _cle, _fait_le, v_par, _chemin, CASE WHEN _chemin IS NOT NULL THEN _mime END, auth.uid()) RETURNING * INTO f;
  RETURN jsonb_build_object('ok', true, 'id', f.id, 'garde', _chemin IS NOT NULL);
END $f$;
-- Pour le serveur : le droit de déposer, puis le chemin d'un bordereau (jamais rendu au navigateur).
CREATE FUNCTION public.securite_controle_droit() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.securite_int_controles() $f$;
CREATE FUNCTION public.securite_int_comme(_compte uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(_compte::text, ''), true),
    set_config('request.jwt.claims', CASE WHEN _compte IS NULL THEN '{}' ELSE jsonb_build_object('sub', _compte, 'role', 'authenticated')::text END, true);
END $f$;
CREATE FUNCTION public.securite_srv_controle_fichier(_compte uuid, _fait uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.securite_int_comme(_compte);
  IF _compte IS NULL OR NOT public.securite_int_controles() THEN RETURN NULL; END IF;
  RETURN (SELECT jsonb_build_object('chemin', f.chemin, 'mime', f.mime, 'nom', c.nom || ' ' || to_char(f.fait_le, 'DD-MM-YYYY'))
    FROM public.securite_controle_faits f JOIN public.securite_controles c ON c.id = f.controle_id WHERE f.id = _fait AND f.chemin IS NOT NULL);
END $f$;

-- Une fois par jour : une notification par échéance, au chef du métier (sinon aux chefs d'atelier ; sinon aux
-- administrateurs et à la logistique). Aucun mail.
CREATE FUNCTION public.securite_int_alerter() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE c record; v_auj date := public.heures_int_aujourdhui(); v_qui uuid[]; u uuid; n integer := 0;
BEGIN
  FOR c IN SELECT k.id, k.nom, k.metier_id, f.fait_le + k.periodicite AS echeance FROM public.securite_controles k
      JOIN LATERAL (SELECT max(x.fait_le) AS fait_le FROM public.securite_controle_faits x WHERE x.controle_id = k.id) f ON f.fait_le IS NOT NULL
      WHERE k.retire_le IS NULL AND k.periodicite IS NOT NULL AND f.fait_le + k.periodicite <= v_auj + 14 LOOP
    INSERT INTO public.securite_alertes (controle_id, echeance) VALUES (c.id, c.echeance) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN CONTINUE; END IF;
    v_qui := CASE WHEN c.metier_id IS NOT NULL THEN public.atelier_int_chefs(c.metier_id) ELSE '{}'::uuid[] END;
    IF cardinality(v_qui) = 0 THEN
      SELECT coalesce(array_agg(DISTINCT e.profile_id) FILTER (WHERE e.profile_id IS NOT NULL), '{}') INTO v_qui
        FROM public.heures_chefs h JOIN public.employes e ON e.id IN (h.employe_id, h.remplacant_id) WHERE h.perimetre = 'atelier';
    END IF;
    IF cardinality(v_qui) = 0 THEN
      SELECT coalesce(array_agg(DISTINCT r.user_id), '{}') INTO v_qui FROM public.user_roles r WHERE r.role::text IN ('admin','logistique') AND r.status::text <> 'desactive';
    END IF;
    FOREACH u IN ARRAY v_qui LOOP
      PERFORM public.create_notification(u, 'system'::public.notification_type,
        CASE WHEN c.echeance < v_auj THEN 'Contrôle en retard' ELSE 'Contrôle à faire dans deux semaines' END,
        c.nom || ' : ' || CASE WHEN c.echeance < v_auj THEN 'prévu le ' ELSE 'à faire avant le ' END || to_char(c.echeance, 'DD/MM/YYYY') || '.',
        '/mon-atelier?vue=machines&onglet=controles', jsonb_build_object('securite_controle', c.id));
      n := n + 1;
    END LOOP;
  END LOOP;
  RETURN n;
END $f$;

-- ─── 5. Le permis de feu ─────────────────────────────────────────────────────

-- Le même droit qu'aujourd'hui pour modifier une étape du chantier.
CREATE FUNCTION public.securite_int_etape_droit(_affaire uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.securite_int_actif() AND public.user_can_write_affaire(_affaire, 'logistique.etape.edit')
    AND (public.user_cap_scope('logistique.etape.edit') = 'all' OR public.user_has_affaire_access(_affaire)) $f$;
-- Chef d'équipe (ou référent du jour) sur ce chantier ce jour-là, au planning.
CREATE FUNCTION public.securite_int_chef(_employe uuid, _affaire uuid, _du date, _au date) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT _employe IS NOT NULL AND EXISTS (SELECT 1 FROM public.planning_int_affectations(_du, _au, _employe) q JOIN public.assignations s ON s.id = q.id
    WHERE q.affaire_id = _affaire AND (q.chef OR s.est_chef_jour)) $f$;
-- Qui demande : un téléphone accepté, ou un compte actif. Rien sinon.
CREATE FUNCTION public.securite_int_qui(_jeton text, OUT ok boolean, OUT compte uuid, OUT employe uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE a record;
BEGIN
  ok := false;
  IF _jeton IS NOT NULL THEN
    SELECT * INTO a FROM public.heures_int_acces(_jeton);
    IF a.etat = 'ouvert' THEN ok := true; employe := a.employe; END IF;
  ELSIF public.securite_int_actif() THEN ok := true; compte := auth.uid(); employe := public.heures_int_ma_fiche();
  END IF;
END $f$;
CREATE FUNCTION public.securite_int_permis_droit(_compte uuid, _employe uuid, _affaire uuid, _jour date) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND a.archived_at IS NULL) AND _jour IS NOT NULL
    AND ((_compte IS NOT NULL AND public.securite_int_etape_droit(_affaire)) OR public.securite_int_chef(_employe, _affaire, _jour, _jour)) $f$;
CREATE FUNCTION public.securite_int_permis_voir(_compte uuid, _employe uuid, _affaire uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT (_compte IS NOT NULL AND (public.securite_int_voit_affaire(_affaire) OR public.securite_int_etape_droit(_affaire)))
    OR public.securite_int_chef(_employe, _affaire, public.heures_int_aujourdhui() - 7, public.heures_int_aujourdhui() + 14) $f$;
CREATE FUNCTION public.securite_int_version(p public.securite_permis) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
  SELECT pg_catalog.md5(pg_catalog.jsonb_build_array(p.jour, p.debut, p.fin, p.lieu, p.travail, p.qui_fait, p.autorise_par, p.points, p.etape_id)::text) $f$;
CREATE FUNCTION public.securite_int_ligne(p public.securite_permis, _compte uuid, _employe uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_strip_nulls(jsonb_build_object('id', p.id, 'jour', p.jour, 'debut', to_char(p.debut, 'HH24:MI'), 'fin', to_char(p.fin, 'HH24:MI'), 'etape_id', p.etape_id,
    'lieu', p.lieu, 'travail', p.travail, 'qui_fait', p.qui_fait, 'autorise_par', p.autorise_par, 'signe_le', p.signe_le,
    'ronde_heure', to_char(p.ronde_heure, 'HH24:MI'), 'ronde_par', p.ronde_par,
    'pdf', CASE WHEN EXISTS (SELECT 1 FROM public.affaire_documents d WHERE d.id = p.document_id AND d.deleted_at IS NULL) THEN true END,
    'pdf_ronde', CASE WHEN EXISTS (SELECT 1 FROM public.affaire_documents d WHERE d.id = p.document_ronde_id AND d.deleted_at IS NULL) THEN true END,
    'peut', CASE WHEN public.securite_int_permis_droit(_compte, _employe, p.affaire_id, p.jour) THEN true END,
    'version', public.securite_int_version(p)))
    || jsonb_build_object('points', p.points) $f$;

-- Les permis d'un chantier. null : pas le droit de les voir.
CREATE FUNCTION public.securite_permis_lire(_jeton text, _affaire uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q record;
BEGIN
  SELECT * INTO q FROM public.securite_int_qui(_jeton);
  IF NOT q.ok OR NOT public.securite_int_permis_voir(q.compte, q.employe, _affaire) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('aujourdhui', public.heures_int_aujourdhui(),
    'affaire', (SELECT jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom, 'lieu', a.lieu) FROM public.affaires a WHERE a.id = _affaire),
    'points', public.securite_int_reglage('points_permis', '[]'),
    'peut', public.securite_int_permis_droit(q.compte, q.employe, _affaire, public.heures_int_aujourdhui()),
    'etapes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'type', g.type, 'jour', g.date_debut) ORDER BY g.date_debut, g.id), '[]'::jsonb)
      FROM public.affaire_etapes_logistiques g WHERE g.affaire_id = _affaire AND g.statut::text <> 'annule'
        AND coalesce(g.date_fin, g.date_debut) >= public.heures_int_aujourdhui() - 7),
    'lignes', (SELECT coalesce(jsonb_agg(public.securite_int_ligne(p, q.compte, q.employe) ORDER BY p.jour DESC, p.cree_le DESC), '[]'::jsonb)
      FROM public.securite_permis p WHERE p.affaire_id = _affaire AND p.retire_le IS NULL));
END $f$;
-- Un permis avec ses signatures, pour faire le PDF.
CREATE FUNCTION public.securite_permis_un(_jeton text, _id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q record; p public.securite_permis;
BEGIN
  SELECT * INTO q FROM public.securite_int_qui(_jeton);
  SELECT * INTO p FROM public.securite_permis x WHERE x.id = _id AND x.retire_le IS NULL;
  IF p.id IS NULL OR NOT q.ok OR NOT public.securite_int_permis_voir(q.compte, q.employe, p.affaire_id) THEN RETURN NULL; END IF;
  RETURN public.securite_int_ligne(p, q.compte, q.employe) || jsonb_build_object('signature_fait', p.signature_fait, 'signature_autorise', p.signature_autorise,
    'affaire', (SELECT jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) FROM public.affaires a WHERE a.id = p.affaire_id));
END $f$;

CREATE FUNCTION public.securite_permis_enregistrer(_jeton text, _cle uuid, _id uuid, _affaire uuid, _x jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q record; p public.securite_permis; v_jour date; v_debut time; v_fin time; v_lieu text; v_travail text; v_qui text; v_autorise text;
  v_etape uuid; v_points jsonb := '[]'; x jsonb; v_liste jsonb;
BEGIN
  SELECT * INTO q FROM public.securite_int_qui(_jeton);
  IF NOT q.ok THEN RETURN jsonb_build_object('refus', 'Accès refusé'); END IF;
  BEGIN
    v_jour := (_x->>'jour')::date; v_debut := nullif(_x->>'debut', '')::time; v_fin := nullif(_x->>'fin', '')::time; v_etape := nullif(_x->>'etape_id', '')::uuid;
  EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow THEN RETURN jsonb_build_object('refus', 'Date ou heure illisible'); END;
  v_lieu := nullif(btrim(coalesce(_x->>'lieu', '')), ''); v_travail := nullif(btrim(coalesce(_x->>'travail', '')), '');
  v_qui := nullif(btrim(coalesce(_x->>'qui_fait', '')), ''); v_autorise := nullif(btrim(coalesce(_x->>'autorise_par', '')), '');
  IF _id IS NOT NULL THEN
    SELECT * INTO p FROM public.securite_permis k WHERE k.id = _id AND k.retire_le IS NULL FOR UPDATE;
    IF p.id IS NULL THEN RETURN jsonb_build_object('refus', 'Ce permis n''existe plus'); END IF;
    IF p.signe_le IS NOT NULL THEN RETURN jsonb_build_object('refus', 'Un permis signé ne se change plus'); END IF;
    _affaire := p.affaire_id;
    IF NOT public.securite_int_permis_droit(q.compte, q.employe, _affaire, p.jour) THEN RETURN jsonb_build_object('refus', 'Réservé à qui modifie les étapes et au chef d''équipe du jour'); END IF;
  END IF;
  IF NOT public.securite_int_permis_droit(q.compte, q.employe, _affaire, v_jour) THEN
    RETURN jsonb_build_object('refus', 'Réservé à qui modifie les étapes et au chef d''équipe du jour'); END IF;
  IF v_etape IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.affaire_etapes_logistiques g WHERE g.id = v_etape AND g.affaire_id = _affaire) THEN v_etape := NULL; END IF;
  -- Les points viennent de la liste de la RH (ou de ceux déjà posés sur ce permis) : on ne peut pas en écrire d'autres.
  v_liste := public.securite_int_reglage('points_permis', '[]');
  IF p.id IS NOT NULL THEN v_liste := v_liste || coalesce((SELECT jsonb_agg(y->>'texte') FROM jsonb_array_elements(p.points) y), '[]'::jsonb); END IF;
  IF jsonb_typeof(coalesce(_x->'points', '[]'::jsonb)) <> 'array' OR jsonb_array_length(coalesce(_x->'points', '[]'::jsonb)) > 40 THEN RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(_x->'points', '[]'::jsonb)) LOOP
    IF NOT v_liste ? coalesce(x->>'texte', '') OR coalesce(x->>'etat', '') NOT IN ('', 'oui', 'non', 'sans_objet') THEN
      RETURN jsonb_build_object('refus', 'La liste des points a changé : rouvre le permis'); END IF;
    v_points := v_points || jsonb_strip_nulls(jsonb_build_object('texte', x->>'texte', 'etat', nullif(x->>'etat', '')));
  END LOOP;
  BEGIN PERFORM public.securite_int_sans_sante(v_lieu, v_travail, v_qui, v_autorise);
  EXCEPTION WHEN invalid_parameter_value THEN RETURN jsonb_build_object('refus', SQLERRM); END;
  IF p.id IS NULL THEN
    IF _cle IS NULL THEN RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('securite-permis:' || _cle::text, 0));
    SELECT * INTO p FROM public.securite_permis k WHERE k.cle = _cle;
    IF p.id IS NOT NULL THEN
      IF p.affaire_id <> _affaire OR p.cree_par IS DISTINCT FROM q.compte OR p.cree_employe IS DISTINCT FROM q.employe THEN RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
      RETURN jsonb_build_object('id', p.id, 'version', public.securite_int_version(p), 'rejoue', true);
    END IF;
    INSERT INTO public.securite_permis (cle, affaire_id, etape_id, jour, debut, fin, lieu, travail, qui_fait, autorise_par, points, cree_par, cree_employe)
      VALUES (_cle, _affaire, v_etape, v_jour, v_debut, v_fin, v_lieu, v_travail, v_qui, v_autorise, v_points, q.compte, q.employe) RETURNING * INTO p;
  ELSE
    UPDATE public.securite_permis k SET etape_id = v_etape, jour = v_jour, debut = v_debut, fin = v_fin, lieu = v_lieu, travail = v_travail,
      qui_fait = v_qui, autorise_par = v_autorise, points = v_points, modifie_le = now() WHERE k.id = p.id RETURNING * INTO p;
  END IF;
  RETURN jsonb_build_object('id', p.id, 'version', public.securite_int_version(p));
END $f$;

-- Signer : tout doit être rempli, chaque point coché, les deux signatures. Après, plus rien ne change.
CREATE FUNCTION public.securite_permis_signer(_jeton text, _id uuid, _version text, _fait text, _autorise text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q record; p public.securite_permis;
BEGIN
  SELECT * INTO q FROM public.securite_int_qui(_jeton);
  SELECT * INTO p FROM public.securite_permis k WHERE k.id = _id AND k.retire_le IS NULL FOR UPDATE;
  IF p.id IS NULL OR NOT q.ok OR NOT public.securite_int_permis_droit(q.compte, q.employe, p.affaire_id, p.jour) THEN
    RETURN jsonb_build_object('refus', 'Réservé à qui modifie les étapes et au chef d''équipe du jour'); END IF;
  IF p.signe_le IS NOT NULL THEN RETURN jsonb_build_object('ok', true, 'deja', true); END IF;
  IF _version IS DISTINCT FROM public.securite_int_version(p) THEN RETURN jsonb_build_object('refus', 'Le permis a changé : relis-le avant de signer'); END IF;
  IF p.debut IS NULL OR p.fin IS NULL OR p.lieu IS NULL OR p.travail IS NULL OR p.qui_fait IS NULL OR p.autorise_par IS NULL THEN
    RETURN jsonb_build_object('refus', 'Remplis les heures, le lieu, le travail et les deux personnes avant de signer'); END IF;
  IF jsonb_array_length(public.securite_int_reglage('points_permis', '[]')) = 0 AND jsonb_array_length(p.points) = 0 THEN
    RETURN jsonb_build_object('refus', 'La RH n''a pas encore écrit les points à vérifier'); END IF;
  IF jsonb_array_length(p.points) = 0 OR EXISTS (SELECT 1 FROM jsonb_array_elements(p.points) x WHERE NOT x ? 'etat') THEN
    RETURN jsonb_build_object('refus', 'Réponds à chaque point à vérifier'); END IF;
  IF public.securite_int_signature(_fait) IS NOT TRUE OR public.securite_int_signature(_autorise) IS NOT TRUE THEN
    RETURN jsonb_build_object('refus', 'Il faut les deux signatures'); END IF;
  UPDATE public.securite_permis k SET signature_fait = _fait, signature_autorise = _autorise, signe_le = now() WHERE k.id = p.id;
  RETURN jsonb_build_object('ok', true);
END $f$;
-- La ronde après le travail, notée une fois.
CREATE FUNCTION public.securite_permis_ronde(_jeton text, _id uuid, _heure time, _par text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q record; p public.securite_permis; v_par text := nullif(btrim(coalesce(_par, '')), '');
BEGIN
  SELECT * INTO q FROM public.securite_int_qui(_jeton);
  SELECT * INTO p FROM public.securite_permis k WHERE k.id = _id AND k.retire_le IS NULL FOR UPDATE;
  IF p.id IS NULL OR NOT q.ok OR NOT public.securite_int_permis_droit(q.compte, q.employe, p.affaire_id, p.jour) THEN
    RETURN jsonb_build_object('refus', 'Réservé à qui modifie les étapes et au chef d''équipe du jour'); END IF;
  IF p.signe_le IS NULL THEN RETURN jsonb_build_object('refus', 'Le permis n''est pas encore signé'); END IF;
  IF p.ronde_le IS NOT NULL THEN RETURN jsonb_build_object('ok', true, 'deja', true); END IF;
  IF _heure IS NULL OR v_par IS NULL THEN RETURN jsonb_build_object('refus', 'Donne l''heure de la ronde et qui l''a faite'); END IF;
  BEGIN PERFORM public.securite_int_sans_sante(v_par); EXCEPTION WHEN invalid_parameter_value THEN RETURN jsonb_build_object('refus', SQLERRM); END;
  UPDATE public.securite_permis k SET ronde_heure = _heure, ronde_par = v_par, ronde_le = now() WHERE k.id = p.id;
  RETURN jsonb_build_object('ok', true);
END $f$;
CREATE FUNCTION public.securite_permis_retirer(_jeton text, _id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q record; p public.securite_permis;
BEGIN
  SELECT * INTO q FROM public.securite_int_qui(_jeton);
  SELECT * INTO p FROM public.securite_permis k WHERE k.id = _id AND k.retire_le IS NULL FOR UPDATE;
  IF p.id IS NULL OR NOT q.ok OR NOT public.securite_int_permis_droit(q.compte, q.employe, p.affaire_id, p.jour) THEN RETURN jsonb_build_object('refus', 'Accès refusé'); END IF;
  IF p.signe_le IS NOT NULL THEN RETURN jsonb_build_object('refus', 'Un permis signé ne se retire pas'); END IF;
  UPDATE public.securite_permis k SET retire_le = now() WHERE k.id = p.id;
  RETURN jsonb_build_object('ok', true);
END $f$;

-- Le serveur range le PDF : d'abord le droit (et le chantier), puis le fichier, puis le document.
CREATE FUNCTION public.securite_srv_permis_droit(_jeton text, _compte uuid, _id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q record; p public.securite_permis;
BEGIN
  PERFORM public.securite_int_comme(CASE WHEN _jeton IS NULL THEN _compte END);
  SELECT * INTO q FROM public.securite_int_qui(_jeton);
  SELECT * INTO p FROM public.securite_permis k WHERE k.id = _id AND k.retire_le IS NULL;
  IF p.id IS NULL OR NOT q.ok OR p.signe_le IS NULL OR NOT public.securite_int_permis_droit(q.compte, q.employe, p.affaire_id, p.jour) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('affaire_id', p.affaire_id, 'ronde', p.ronde_le IS NOT NULL);
END $f$;
-- Rangé dans les documents du chantier, catégorie « securite » si elle existe, sinon sans catégorie.
CREATE FUNCTION public.securite_srv_permis_ranger(_jeton text, _compte uuid, _id uuid, _ronde boolean, _chemin text, _taille integer) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q record; p public.securite_permis; v_deja uuid; v_doc uuid; v_par uuid; v_nom text;
BEGIN
  PERFORM public.securite_int_comme(CASE WHEN _jeton IS NULL THEN _compte END);
  SELECT * INTO q FROM public.securite_int_qui(_jeton);
  SELECT * INTO p FROM public.securite_permis k WHERE k.id = _id AND k.retire_le IS NULL FOR UPDATE;
  IF p.id IS NULL OR NOT q.ok OR p.signe_le IS NULL OR NOT public.securite_int_permis_droit(q.compte, q.employe, p.affaire_id, p.jour)
    OR (_ronde AND p.ronde_le IS NULL) THEN RETURN NULL; END IF;
  v_deja := CASE WHEN _ronde THEN p.document_ronde_id ELSE p.document_id END;
  IF v_deja IS NOT NULL AND EXISTS (SELECT 1 FROM public.affaire_documents d WHERE d.id = v_deja AND d.deleted_at IS NULL) THEN
    RETURN jsonb_build_object('id', v_deja, 'deja', true); END IF;
  IF _chemin !~ ('^' || p.affaire_id::text || '/securite/permis-' || p.id::text || CASE WHEN _ronde THEN '-ronde' ELSE '' END || '-[0-9a-f]{16}\.pdf$')
    OR coalesce(_taille, 0) NOT BETWEEN 1 AND 5242880
    OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'affaires-photos' AND o.name = _chemin) THEN RETURN NULL; END IF;
  v_par := coalesce(q.compte, (SELECT e.profile_id FROM public.employes e WHERE e.id = q.employe), '00000000-0000-0000-0000-000000000000'::uuid);
  v_nom := 'Permis de feu ' || (SELECT a.numero FROM public.affaires a WHERE a.id = p.affaire_id) || ' du ' || to_char(p.jour, 'DD-MM-YYYY')
    || ' ' || to_char(p.debut, 'HH24"h"MI') || CASE WHEN _ronde THEN ' avec ronde' ELSE '' END || '.pdf';
  BEGIN
    INSERT INTO public.affaire_documents (affaire_id, storage_path, filename, mime_type, taille_bytes, description, uploaded_by, categorie)
      VALUES (p.affaire_id, _chemin, v_nom, 'application/pdf', _taille, 'Permis de feu signé le ' || to_char(p.signe_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY'), v_par, 'securite')
      RETURNING id INTO v_doc;
  EXCEPTION WHEN check_violation THEN
    INSERT INTO public.affaire_documents (affaire_id, storage_path, filename, mime_type, taille_bytes, description, uploaded_by)
      VALUES (p.affaire_id, _chemin, v_nom, 'application/pdf', _taille, 'Permis de feu signé le ' || to_char(p.signe_le AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY'), v_par)
      RETURNING id INTO v_doc;
  END;
  IF _ronde THEN UPDATE public.securite_permis k SET document_ronde_id = v_doc WHERE k.id = p.id;
  ELSE UPDATE public.securite_permis k SET document_id = v_doc WHERE k.id = p.id; END IF;
  RETURN jsonb_build_object('id', v_doc);
END $f$;

-- ─── 6. L'encadré « Sécurité » d'un chantier ─────────────────────────────────

CREATE FUNCTION public.securite_int_marquer_droit(_affaire uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.securite_int_etape_droit(_affaire) OR (public.securite_int_actif() AND public.user_can_write_affaire(_affaire, 'affaires.edit')) $f$;
CREATE FUNCTION public.securite_chantier(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT (public.securite_int_voit_affaire(_affaire) OR public.securite_int_etape_droit(_affaire)) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('peut_marquer', public.securite_int_marquer_droit(_affaire),
    'attendus', (SELECT coalesce(jsonb_agg(x.genre ORDER BY x.genre), '[]'::jsonb) FROM public.securite_attendus x WHERE x.affaire_id = _affaire));
END $f$;
CREATE FUNCTION public.securite_attendu(_affaire uuid, _genre text, _oui boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.securite_int_exiger(public.securite_int_marquer_droit(_affaire));
  IF _oui THEN INSERT INTO public.securite_attendus (affaire_id, genre, marque_par) VALUES (_affaire, _genre, auth.uid()) ON CONFLICT DO NOTHING;
  ELSE DELETE FROM public.securite_attendus x WHERE x.affaire_id = _affaire AND x.genre = _genre; END IF;
  RETURN public.securite_chantier(_affaire);
END $f$;

-- ─── 7. Les droits ───────────────────────────────────────────────────────────

DO $droits$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS s, p.proname AS n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'securite\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f.s);
    IF f.n LIKE 'securite\_srv\_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.s);
    ELSIF f.n NOT LIKE 'securite\_int\_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.s);
    END IF;
  END LOOP;
END $droits$;
-- Les téléphones sans compte : la base vérifie le jeton à chaque fois.
GRANT EXECUTE ON FUNCTION public.securite_public_urgence(text), public.securite_public_signaler(text, uuid, uuid, text, timestamptz),
  public.securite_permis_lire(text, uuid), public.securite_permis_un(text, uuid), public.securite_permis_enregistrer(text, uuid, uuid, uuid, jsonb),
  public.securite_permis_signer(text, uuid, text, text, text), public.securite_permis_ronde(text, uuid, time, text), public.securite_permis_retirer(text, uuid) TO anon;

-- L'écran sait que tout est en place par ce droit, lu au démarrage avec les autres : aucun appel de plus sinon.
INSERT INTO public.capabilities (key, label, description, category, sort_order) VALUES
  ('securite.urgence', 'Bouton « En cas d''accident »', 'Numéros d''urgence, adresse du chantier du jour, étapes écrites par la RH.', 'securite', 1),
  ('securite.regler', 'Régler la sécurité', 'Textes, numéros et accidents signalés ; RH et administrateurs.', 'securite', 2);
INSERT INTO public.role_capabilities (role, capability, granted)
  SELECT r.role, 'securite.urgence', true FROM unnest(enum_range(NULL::public.app_role)) r(role) WHERE r.role::text <> 'ecran_atelier';
INSERT INTO public.role_capabilities (role, capability, granted) VALUES ('admin', 'securite.regler', true), ('rh', 'securite.regler', true);

-- Une fois par jour, vers 7 h à Paris.
DO $tache$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('securite-controles', '30 5 * * *', 'SELECT public.securite_int_alerter()');
  END IF;
END $tache$;

--RETOUR DO $r$ BEGIN IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN PERFORM cron.unschedule('securite-controles'); END IF; END $r$;
--RETOUR DELETE FROM public.role_capabilities WHERE capability IN ('securite.urgence', 'securite.regler');
--RETOUR DELETE FROM public.capabilities WHERE key IN ('securite.urgence', 'securite.regler');
--RETOUR DO $r$ DECLARE f record; BEGIN FOR f IN SELECT p.oid::regprocedure AS s FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'securite\_%' AND p.proname NOT IN ('securite_int_phrase', 'securite_int_version', 'securite_int_ligne', 'securite_int_signature') LOOP EXECUTE 'DROP FUNCTION ' || f.s; END LOOP; END $r$;
--RETOUR DROP FUNCTION public.securite_int_phrase(public.securite_accidents), public.securite_int_version(public.securite_permis), public.securite_int_ligne(public.securite_permis, uuid, uuid);
--RETOUR DROP TABLE public.securite_attendus, public.securite_permis, public.securite_alertes, public.securite_controle_faits, public.securite_controles, public.securite_accidents, public.securite_reglages;
--RETOUR DROP FUNCTION public.securite_int_signature(text);
