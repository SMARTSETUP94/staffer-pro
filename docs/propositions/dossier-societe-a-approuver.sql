-- PROPOSITION (lot 2.34, « Le dossier de la société ») : à approuver par Gabin. NON APPLIQUÉE.
-- Les papiers de la société et leurs dates, « Préparer un envoi », les garanties d'un chantier, les sinistres.
-- Jamais de RIB, d'IBAN, de mot de passe ni de pièce d'identité : la base refuse un nom de fichier ou un texte qui en
-- contient un. Le contenu des fichiers n'est pas lu.
-- Ajoute : huit tables fermées, leurs fonctions, un droit d'écran, une tâche par jour (les alertes dans Staffing, aucun
-- mail). Ne change rien à l'existant. Les fichiers vont dans le stockage privé « documents-fournisseurs », sous societe/.
-- Ne dépend d'aucune proposition en attente. Les photos « Reçu du chantier » (lot 2.28) ne sont proposées que si ce lot
-- est lui aussi appliqué.
-- Essais : src/lib/societe/__tests__/dossier-sql.test.ts, retour en arrière à l'identique.
-- Retour en arrière : la section « --RETOUR » à la fin. Tout ce qui a été saisi ici est alors perdu ; les fichiers
-- restent dans le stockage.

DO $garde$
BEGIN
  IF to_regclass('public.compta_fournisseurs') IS NULL OR to_regprocedure('public.compta_int_role(text[])') IS NULL
    OR to_regprocedure('public.heures_int_nom(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Il faut d''abord la comptabilité (lot 2.21) : rien n''est appliqué.';
  END IF;
  IF to_regclass('public.societe_papiers') IS NOT NULL THEN RAISE EXCEPTION 'Cette proposition est déjà appliquée.'; END IF;
END $garde$;

-- ─── 1. Les tables : aucun accès direct ──────────────────────────────────────

CREATE TABLE public.societe_papiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  genre text NOT NULL CHECK (genre IN ('kbis','vigilance','fiscale','rc','decennale','vehicules','risques','etrangers','autre')),
  societe text NOT NULL CHECK (char_length(societe) BETWEEN 2 AND 120),
  intitule text CHECK (char_length(intitule) <= 120),
  responsable uuid,
  mot text CHECK (char_length(mot) <= 500),
  cree_le timestamptz NOT NULL DEFAULT now(), cree_par uuid NOT NULL,
  retire_le timestamptz, retire_par uuid
);
CREATE UNIQUE INDEX societe_papiers_un ON public.societe_papiers (genre, lower(societe), lower(coalesce(intitule, ''))) WHERE retire_le IS NULL;

-- Un nouveau fichier remplace l'ancien : on n'efface ni ne récrit jamais une version.
CREATE TABLE public.societe_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  papier_id uuid NOT NULL REFERENCES public.societe_papiers(id) ON DELETE CASCADE,
  numero integer NOT NULL,
  cle uuid NOT NULL UNIQUE,
  chemin text NOT NULL CHECK (chemin ~ '^societe/papiers/[0-9a-f-]{36}-[0-9a-f]{16}\.(pdf|jpg|png)$'),
  fichier text NOT NULL CHECK (char_length(fichier) BETWEEN 1 AND 200),
  mime text NOT NULL CHECK (mime IN ('application/pdf','image/jpeg','image/png')),
  taille integer NOT NULL CHECK (taille BETWEEN 1 AND 10485760),
  empreinte text NOT NULL CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  valable_jusquau date,
  depose_le timestamptz NOT NULL DEFAULT now(), depose_par uuid NOT NULL,
  UNIQUE (papier_id, numero)
);

-- La trace d'un envoi : quoi, quelle version, à qui, par qui, quand. Staffing n'envoie rien.
CREATE TABLE public.societe_envois (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cle uuid NOT NULL UNIQUE,
  destinataire text NOT NULL CHECK (char_length(destinataire) BETWEEN 2 AND 200),
  affaire_id uuid REFERENCES public.affaires(id) ON DELETE SET NULL,
  chantier text,
  mot text CHECK (char_length(mot) <= 500),
  message text NOT NULL,
  par uuid NOT NULL,
  le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX societe_envois_le ON public.societe_envois (le DESC);
CREATE TABLE public.societe_envoi_pieces (
  envoi_id uuid NOT NULL REFERENCES public.societe_envois(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES public.societe_versions(id),
  nom text NOT NULL,
  perime boolean NOT NULL,
  PRIMARY KEY (envoi_id, version_id)
);

-- Une alerte par échéance, jamais deux.
CREATE TABLE public.societe_alertes (
  objet uuid NOT NULL,
  echeance date NOT NULL,
  stade text NOT NULL CHECK (stade IN ('mois','perime','garantie')),
  le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (objet, echeance, stade)
);

CREATE TABLE public.societe_garanties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cle uuid NOT NULL UNIQUE,
  genre text NOT NULL CHECK (genre IN ('caution_donnee','caution_recue','retenue','penalite')),
  affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.clients(id),
  fournisseur_id uuid REFERENCES public.compta_fournisseurs(id),
  montant numeric(12,2) NOT NULL CHECK (montant > 0),
  le date NOT NULL,
  motif text NOT NULL CHECK (char_length(motif) BETWEEN 2 AND 300),
  a_rendre_le date,
  rendue_le date,
  chemin text CHECK (chemin ~ '^societe/garanties/[0-9a-f-]{36}-[0-9a-f]{16}\.(pdf|jpg|png)$'),
  fichier text CHECK (char_length(fichier) <= 200),
  mime text, taille integer,
  cree_le timestamptz NOT NULL DEFAULT now(), cree_par uuid NOT NULL,
  retiree_le timestamptz, retiree_par uuid,
  CHECK (num_nonnulls(client_id, fournisseur_id) = 1)
);
CREATE INDEX societe_garanties_affaire ON public.societe_garanties (affaire_id);

-- Un sinistre : ce qui est abîmé, jamais la santé de quelqu'un.
CREATE TABLE public.societe_sinistres (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cle uuid NOT NULL UNIQUE,
  lieu_genre text NOT NULL CHECK (lieu_genre IN ('chantier','stockage')),
  affaire_id uuid REFERENCES public.affaires(id) ON DELETE SET NULL,
  survenu_le date NOT NULL,
  lieu text NOT NULL CHECK (char_length(lieu) BETWEEN 2 AND 200),
  degats text NOT NULL CHECK (char_length(degats) BETWEEN 2 AND 2000),
  circonstances text NOT NULL CHECK (char_length(circonstances) BETWEEN 2 AND 3000),
  tiers text CHECK (char_length(tiers) <= 1000),
  cree_le timestamptz NOT NULL DEFAULT now(), cree_par uuid NOT NULL,
  retire_le timestamptz, retire_par uuid
);
CREATE TABLE public.societe_sinistre_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sinistre_id uuid NOT NULL REFERENCES public.societe_sinistres(id) ON DELETE CASCADE,
  cle uuid NOT NULL UNIQUE,
  bucket text NOT NULL CHECK (bucket IN ('documents-fournisseurs','affaires-photos')),
  chemin text NOT NULL,
  envoi_id uuid,
  nom text NOT NULL CHECK (char_length(nom) <= 200),
  ajoute_le timestamptz NOT NULL DEFAULT now(), ajoute_par uuid NOT NULL
);
CREATE INDEX societe_sinistre_photos_s ON public.societe_sinistre_photos (sinistre_id);

DO $fermer$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['societe_papiers','societe_versions','societe_envois','societe_envoi_pieces','societe_alertes',
    'societe_garanties','societe_sinistres','societe_sinistre_photos'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role', t);
  END LOOP;
END $fermer$;

-- ─── 2. Les refus ────────────────────────────────────────────────────────────

-- La clé d'un IBAN (modulo 97).
CREATE FUNCTION public.societe_int_mod97(_s text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $f$
DECLARE r integer := 0; c text; x text := substr(_s, 5) || substr(_s, 1, 4); i integer;
BEGIN
  FOR i IN 1..length(x) LOOP
    c := substr(x, i, 1);
    IF c BETWEEN '0' AND '9' THEN r := (r * 10 + c::integer) % 97;
    ELSIF c BETWEEN 'A' AND 'Z' THEN r := (r * 100 + ascii(c) - 55) % 97;
    ELSE RETURN false; END IF;
  END LOOP;
  RETURN r = 1;
END $f$;

-- Ce qui n'entre jamais dans le dossier. null : rien à redire. « etrangers » : la liste des salariés étrangers a le
-- droit de parler des titres de séjour, pas d'en joindre un.
CREATE FUNCTION public.societe_int_interdit(_texte text, _genre text DEFAULT NULL) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE t text; mots text; serre text; i integer; p text; n integer; m text; b bigint; g bigint; c numeric; k integer;
BEGIN
  IF _texte IS NULL OR btrim(_texte) = '' THEN RETURN NULL; END IF;
  t := translate(lower(_texte), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ’', 'aaaaaaceeeeiiiinooooouuuuyy''');
  mots := ' ' || regexp_replace(t, '[^a-z0-9]+', ' ', 'g') || ' ';
  IF mots ~ '[^a-z](iban|rib)[^a-z]' OR mots ~ ' releve d ?identite bancaire ' THEN
    RETURN 'Pas de RIB ni d''IBAN dans ce dossier.'; END IF;
  IF mots ~ '[^a-z](mot de passe|mots de passe|mdp|password|passwd|code secret)[^a-z]' THEN
    RETURN 'Pas de mot de passe dans ce dossier.'; END IF;
  IF mots ~ '[^a-z](cartes? d ?identite|cartes? nationales? d ?identite|pieces? d ?identite|cni|passeports?|permis de conduire|carte vitale)[^a-z]'
    OR (coalesce(_genre, '') <> 'etrangers' AND mots ~ '[^a-z](titres? de sejour|cartes? de sejour)[^a-z]') THEN
    RETURN 'Pas de pièce d''identité dans ce dossier.'; END IF;
  -- Un IBAN, même coupé par des espaces, des points ou des tirets.
  serre := upper(regexp_replace(t, '[^a-z0-9]+', '', 'g'));
  IF serre ~ '(FR|MC)[0-9]{12}[A-Z0-9]{11}[0-9]{2}' THEN RETURN 'Pas de RIB ni d''IBAN dans ce dossier.'; END IF;
  FOR i IN 1..greatest(0, length(serre) - 14) LOOP
    p := substr(serre, i, 4);
    IF p ~ '^[A-Z]{2}[0-9]{2}$' THEN
      n := CASE substr(p, 1, 2) WHEN 'FR' THEN 27 WHEN 'MC' THEN 27 WHEN 'IT' THEN 27 WHEN 'BE' THEN 16 WHEN 'DE' THEN 22 WHEN 'GB' THEN 22
        WHEN 'IE' THEN 22 WHEN 'ES' THEN 24 WHEN 'PT' THEN 25 WHEN 'LU' THEN 20 WHEN 'CH' THEN 21 WHEN 'NL' THEN 18 WHEN 'AT' THEN 20 WHEN 'PL' THEN 28 END;
      IF n IS NOT NULL AND length(substr(serre, i, n)) = n AND public.societe_int_mod97(substr(serre, i, n)) THEN
        RETURN 'Pas de RIB ni d''IBAN dans ce dossier.'; END IF;
    END IF;
  END LOOP;
  -- Un RIB français : banque, guichet, compte, clé.
  FOR m IN SELECT (regexp_matches(regexp_replace(t, '[ \u00a0\u202f\-]+', '', 'g'), '[0-9]{23}', 'g'))[1] LOOP
    b := substr(m, 1, 5)::bigint; g := substr(m, 6, 5)::bigint; c := substr(m, 11, 11)::numeric; k := substr(m, 22, 2)::integer;
    IF 97 - mod(89 * b + 15 * g + 3 * c, 97) = k THEN RETURN 'Pas de RIB ni d''IBAN dans ce dossier.'; END IF;
  END LOOP;
  RETURN NULL;
END $f$;

-- Dans un sinistre : ce qui est abîmé, jamais la santé d'une personne.
CREATE FUNCTION public.societe_int_sante(_texte text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
  SELECT ' ' || regexp_replace(translate(lower(coalesce(_texte, '')), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '[^a-z0-9]+', ' ', 'g') || ' '
    ~ ' (blesse|blessee|blesses|blessees|blessure|blessures|hopital|hospitalise[es]*|hospitalisation|medecin|arret de travail|arret maladie|samu|entorse|malaise) ' $f$;

CREATE FUNCTION public.societe_int_refuser(VARIADIC _textes text[]) RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE x text; r text;
BEGIN
  FOREACH x IN ARRAY _textes LOOP
    r := public.societe_int_interdit(x);
    IF r IS NOT NULL THEN RAISE EXCEPTION '%', r USING ERRCODE = '22023'; END IF;
  END LOOP;
END $f$;

-- Un chef de projet lit sans montant. Dans un texte libre, reconnaître « un montant » ne suffit pas (« 800 HT »,
-- « 1234.50 ») : tout nombre écrit seul est masqué. Les repères collés à des lettres restent (B12, 14h30).
CREATE FUNCTION public.societe_int_sans_montant(_t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
  SELECT regexp_replace(regexp_replace(_t, '(?:k€|€|\meur)[ \u00a0\u202f]*[0-9][0-9 .,\u00a0\u202f]*|[0-9](?:[0-9 .,\u00a0\u202f]*[0-9])?[ \u00a0\u202f]*(?:k€|€|euros?\M|eur\M|ht\M|ttc\M|k\M)', '…', 'gi'),
    '\m[0-9]+(?:[ .,''\u00a0\u202f][0-9]+)*\M', '…', 'g') $f$;

-- ─── 3. Les droits ───────────────────────────────────────────────────────────

-- Un compte de la personne elle-même, actif, jamais un écran d'atelier.
CREATE FUNCTION public.societe_int_compte() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT auth.uid() IS NOT NULL AND public.heures_int_compte_actif(auth.uid()) AND NOT public.compta_int_role('ecran_atelier') $f$;
CREATE FUNCTION public.societe_int_chef(_affaire uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND (a.chef_projet_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.affaire_roles r JOIN public.employes e ON e.id = r.employe_id WHERE r.affaire_id = a.id AND r.role::text = 'responsable_projet' AND e.profile_id = auth.uid()))) $f$;
CREATE FUNCTION public.societe_int_chef_quelque_part() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM public.affaires a WHERE a.chef_projet_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.affaire_roles r JOIN public.employes e ON e.id = r.employe_id WHERE r.role::text = 'responsable_projet' AND e.profile_id = auth.uid()) $f$;
-- Les papiers : la comptable, la RH, la direction ; les chargés d'affaires et les chefs de projet les consultent.
CREATE FUNCTION public.societe_int_depose() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.societe_int_compte() AND public.compta_int_role('comptable','rh','admin') $f$;
CREATE FUNCTION public.societe_int_papiers() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.societe_int_compte() AND (public.compta_int_role('comptable','rh','admin','commercial') OR public.societe_int_chef_quelque_part()
    OR EXISTS (SELECT 1 FROM public.affaires a WHERE a.charge_affaires_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.affaire_roles r JOIN public.employes e ON e.id = r.employe_id WHERE r.role::text = 'charge_affaires' AND e.profile_id = auth.uid())) $f$;
-- Les garanties et les sinistres, montants compris : la comptable et la direction.
CREATE FUNCTION public.societe_int_argent() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.societe_int_compte() AND public.compta_int_role('comptable','admin') $f$;

-- Tout sauf la lecture des papiers refuse un jeton du connecteur.
CREATE FUNCTION public.societe_int_exiger(_ok boolean, _connecteur boolean DEFAULT false) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT coalesce(_ok, false) OR (NOT _connecteur AND auth.jwt()->>'client_id' IS NOT NULL) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
END $f$;

-- ─── 4. Les petites briques ──────────────────────────────────────────────────

CREATE FUNCTION public.societe_int_genre(_g text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
  SELECT CASE _g WHEN 'kbis' THEN 'Kbis' WHEN 'vigilance' THEN 'Attestation de vigilance' WHEN 'fiscale' THEN 'Attestation fiscale'
    WHEN 'rc' THEN 'Assurance responsabilité civile' WHEN 'decennale' THEN 'Assurance décennale' WHEN 'vehicules' THEN 'Assurance des véhicules'
    WHEN 'risques' THEN 'Document unique des risques' WHEN 'etrangers' THEN 'Liste des salariés étrangers' ELSE 'Autre papier' END $f$;
CREATE FUNCTION public.societe_int_etat(_fin date) RETURNS text LANGUAGE sql STABLE SET search_path TO 'public' AS $f$
  SELECT CASE WHEN _fin IS NULL THEN 'sans_date' WHEN _fin < public.heures_int_aujourdhui() THEN 'perime'
    WHEN _fin <= (public.heures_int_aujourdhui() + interval '1 month')::date THEN 'bientot' ELSE 'bon' END $f$;
CREATE FUNCTION public.societe_int_date(_t text) RETURNS date LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $f$
BEGIN
  IF nullif(btrim(coalesce(_t, '')), '') IS NULL THEN RETURN NULL; END IF;
  IF _t !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Date illisible' USING ERRCODE = '22023'; END IF;
  RETURN _t::date;
EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN RAISE EXCEPTION 'Date illisible' USING ERRCODE = '22023';
END $f$;
CREATE FUNCTION public.societe_int_chantier(_affaire uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT CASE WHEN a.nom LIKE a.numero || '%' THEN a.nom ELSE a.numero || ' ' || a.nom END FROM public.affaires a WHERE a.id = _affaire $f$;
CREATE FUNCTION public.societe_int_personne(_uid uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT CASE WHEN _uid IS NOT NULL THEN jsonb_build_object('id', _uid, 'nom', public.heures_int_nom(_uid)) END $f$;
CREATE FUNCTION public.societe_int_propre(_t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
  SELECT btrim(regexp_replace(regexp_replace(coalesce(_t, ''), '[/\\:*?"<>|[:cntrl:]]+', ' ', 'g'), '\s+', ' ', 'g')) $f$;

-- Une notification dans Staffing, aucun mail.
CREATE FUNCTION public.societe_int_prevenir(_qui uuid[], _titre text, _message text, _lien text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  INSERT INTO public.notifications (user_id, type, titre, message, lien) SELECT DISTINCT q, 'system'::public.notification_type, left(_titre, 120), left(_message, 500), _lien
    FROM unnest(_qui) q WHERE q IS NOT NULL AND public.heures_int_compte_actif(q) $f$;

-- Chaque jour, et à chaque dépôt : une seule fois par échéance. Un papier sans responsable prévient la comptable.
CREATE FUNCTION public.societe_int_alerter() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE x record; auj date := public.heures_int_aujourdhui(); n integer := 0; v_qui uuid[];
BEGIN
  FOR x IN SELECT p.id, p.genre, p.societe, p.intitule, p.responsable, v.valable_jusquau AS fin, public.societe_int_etat(v.valable_jusquau) AS etat
      FROM public.societe_papiers p CROSS JOIN LATERAL (SELECT q.valable_jusquau FROM public.societe_versions q WHERE q.papier_id = p.id ORDER BY q.numero DESC LIMIT 1) v
      WHERE p.retire_le IS NULL AND v.valable_jusquau IS NOT NULL LOOP
    CONTINUE WHEN x.etat NOT IN ('perime', 'bientot');
    INSERT INTO public.societe_alertes (objet, echeance, stade) VALUES (x.id, x.fin, CASE x.etat WHEN 'perime' THEN 'perime' ELSE 'mois' END) ON CONFLICT DO NOTHING;
    IF FOUND THEN
      v_qui := CASE WHEN x.responsable IS NOT NULL AND public.heures_int_compte_actif(x.responsable) THEN ARRAY[x.responsable] ELSE public.compta_int_comptable() END;
      PERFORM public.societe_int_prevenir(v_qui, CASE x.etat WHEN 'perime' THEN 'Périmé : ' ELSE 'À renouveler dans un mois : ' END || public.societe_int_genre(x.genre),
        concat_ws(' · ', x.societe, x.intitule, 'valable jusqu''au ' || to_char(x.fin, 'DD/MM/YYYY')), '/compta?vue=dossier');
      n := n + 1;
    END IF;
  END LOOP;
  FOR x IN SELECT g.id, g.genre, g.affaire_id, g.a_rendre_le AS fin FROM public.societe_garanties g
      WHERE g.retiree_le IS NULL AND g.rendue_le IS NULL AND g.a_rendre_le IS NOT NULL AND g.a_rendre_le <= auj + 15 LOOP
    INSERT INTO public.societe_alertes (objet, echeance, stade) VALUES (x.id, x.fin, 'garantie') ON CONFLICT DO NOTHING;
    IF FOUND THEN
      PERFORM public.societe_int_prevenir(public.compta_int_comptable(), CASE x.genre WHEN 'retenue' THEN 'Retenue' WHEN 'penalite' THEN 'Pénalité' ELSE 'Caution' END || ' à rendre le ' || to_char(x.fin, 'DD/MM/YYYY'),
        public.societe_int_chantier(x.affaire_id), '/compta?vue=garanties');
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $f$;

-- ─── 5. Lire ─────────────────────────────────────────────────────────────────

-- Ce que l'écran montre à ce compte.
CREATE FUNCTION public.societe_moi() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT CASE WHEN auth.jwt()->>'client_id' IS NOT NULL THEN '{"papiers":false,"depose":false,"garanties":null}'::jsonb ELSE
    jsonb_build_object('papiers', public.societe_int_papiers(), 'depose', public.societe_int_depose(),
      'garanties', CASE WHEN public.societe_int_argent() THEN 'tout' WHEN public.societe_int_compte() AND public.societe_int_chef_quelque_part() THEN 'chef' END) END $f$;

CREATE FUNCTION public.societe_int_version(_v public.societe_versions) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object('id', _v.id, 'numero', _v.numero, 'fichier', _v.fichier, 'mime', _v.mime, 'taille', _v.taille, 'valable_jusquau', _v.valable_jusquau,
    'etat', public.societe_int_etat(_v.valable_jusquau), 'jours', _v.valable_jusquau - public.heures_int_aujourdhui(), 'depose_le', _v.depose_le, 'depose_par', public.heures_int_nom(_v.depose_par)) $f$;

CREATE FUNCTION public.societe_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE depose boolean := public.societe_int_depose();
BEGIN
  PERFORM public.societe_int_exiger(public.societe_int_papiers());
  RETURN jsonb_build_object('aujourdhui', public.heures_int_aujourdhui(), 'depose', depose,
    'papiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'genre', p.genre, 'societe', p.societe, 'intitule', p.intitule, 'mot', p.mot,
        'responsable', public.societe_int_personne(p.responsable),
        'versions', (SELECT coalesce(jsonb_agg(public.societe_int_version(v) ORDER BY v.numero DESC), '[]'::jsonb) FROM public.societe_versions v WHERE v.papier_id = p.id))
        ORDER BY array_position(ARRAY['kbis','vigilance','fiscale','rc','decennale','vehicules','risques','etrangers','autre'], p.genre), p.societe, p.intitule), '[]'::jsonb)
      FROM public.societe_papiers p WHERE p.retire_le IS NULL),
    -- L'assurance des véhicules, lue dans la flotte : rien n'est recopié.
    'vehicules', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'nom', v.nom, 'immatriculation', v.immatriculation, 'jusquau', v.date_expiration_assurance,
        'etat', public.societe_int_etat(v.date_expiration_assurance)) ORDER BY v.date_expiration_assurance NULLS LAST, v.nom), '[]'::jsonb)
      FROM public.vehicules v WHERE v.actif),
    'personnes', CASE WHEN depose THEN (SELECT coalesce(jsonb_agg(public.societe_int_personne(q.u) ORDER BY public.heures_int_nom(q.u)), '[]'::jsonb)
      FROM (SELECT DISTINCT r.user_id u FROM public.user_roles r WHERE r.status::text = 'actif' AND r.role::text IN ('comptable','rh','admin','commercial')) q) ELSE '[]'::jsonb END,
    'societes', (SELECT coalesce(jsonb_agg(q.s ORDER BY q.s), '[]'::jsonb) FROM (SELECT DISTINCT p.societe s FROM public.societe_papiers p WHERE p.retire_le IS NULL
      UNION SELECT e.raison_sociale FROM public.parametres_entreprise e) q),
    'chantiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'nom', public.societe_int_chantier(q.id))), '[]'::jsonb)
      FROM (SELECT a.id FROM public.affaires a WHERE a.archived_at IS NULL AND a.statut::text <> 'annule' ORDER BY a.numero DESC LIMIT 600) q),
    'envois', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'destinataire', e.destinataire, 'chantier', e.chantier, 'mot', e.mot, 'le', e.le, 'par', public.heures_int_nom(e.par), 'message', e.message,
        'pieces', (SELECT jsonb_agg(jsonb_build_object('version_id', x.version_id, 'nom', x.nom, 'perime', x.perime, 'numero', v.numero) ORDER BY x.nom)
          FROM public.societe_envoi_pieces x JOIN public.societe_versions v ON v.id = x.version_id WHERE x.envoi_id = e.id)) ORDER BY e.le DESC), '[]'::jsonb)
      FROM (SELECT * FROM public.societe_envois ORDER BY le DESC LIMIT 50) e));
END $f$;

CREATE FUNCTION public.societe_garanties_lire(_affaire uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE tout boolean := public.societe_int_argent();
BEGIN
  PERFORM public.societe_int_exiger(tout OR public.societe_int_compte() AND public.societe_int_chef_quelque_part());
  RETURN jsonb_build_object('aujourdhui', public.heures_int_aujourdhui(), 'tout', tout,
    'rows', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'genre', g.genre, 'affaire', jsonb_build_object('id', g.affaire_id, 'nom', public.societe_int_chantier(g.affaire_id), 'statut', a.statut),
        'tiers', jsonb_build_object('genre', CASE WHEN g.client_id IS NOT NULL THEN 'client' ELSE 'fournisseur' END, 'id', coalesce(g.client_id, g.fournisseur_id), 'nom', coalesce(c.nom, f.nom)),
        'le', g.le, 'a_rendre_le', g.a_rendre_le, 'rendue_le', g.rendue_le, 'jours', g.a_rendre_le - public.heures_int_aujourdhui(),
        'motif', CASE WHEN tout THEN g.motif END)
        || CASE WHEN tout THEN jsonb_build_object('montant', g.montant, 'fichier', g.fichier) ELSE '{}'::jsonb END
        ORDER BY (g.rendue_le IS NOT NULL), g.a_rendre_le NULLS LAST, g.le DESC), '[]'::jsonb)
      FROM public.societe_garanties g JOIN public.affaires a ON a.id = g.affaire_id LEFT JOIN public.clients c ON c.id = g.client_id LEFT JOIN public.compta_fournisseurs f ON f.id = g.fournisseur_id
      WHERE g.retiree_le IS NULL AND (_affaire IS NULL OR g.affaire_id = _affaire) AND (tout OR public.societe_int_chef(g.affaire_id))),
    'chantiers', CASE WHEN tout AND _affaire IS NULL THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'nom', public.societe_int_chantier(q.id), 'client_id', q.client_id)), '[]'::jsonb)
      FROM (SELECT a.id, a.client_id FROM public.affaires a WHERE a.archived_at IS NULL ORDER BY a.numero DESC LIMIT 1000) q) ELSE '[]'::jsonb END,
    'clients', CASE WHEN tout AND _affaire IS NULL THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nom', c.nom) ORDER BY c.nom), '[]'::jsonb) FROM public.clients c) ELSE '[]'::jsonb END,
    'fournisseurs', CASE WHEN tout AND _affaire IS NULL THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'nom', f.nom) ORDER BY f.nom), '[]'::jsonb) FROM public.compta_fournisseurs f WHERE f.actif) ELSE '[]'::jsonb END);
END $f$;

CREATE FUNCTION public.societe_sinistres_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE tout boolean := public.societe_int_argent();
BEGIN
  PERFORM public.societe_int_exiger(tout OR public.societe_int_compte() AND public.societe_int_chef_quelque_part());
  RETURN jsonb_build_object('aujourdhui', public.heures_int_aujourdhui(), 'tout', tout,
    'rows', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'lieu_genre', s.lieu_genre, 'affaire', CASE WHEN s.affaire_id IS NOT NULL THEN jsonb_build_object('id', s.affaire_id, 'nom', public.societe_int_chantier(s.affaire_id)) END,
        'survenu_le', s.survenu_le, 'lieu', s.lieu, 'cree_le', s.cree_le, 'par', public.heures_int_nom(s.cree_par),
        'degats', CASE WHEN tout THEN s.degats ELSE public.societe_int_sans_montant(s.degats) END,
        'circonstances', CASE WHEN tout THEN s.circonstances ELSE public.societe_int_sans_montant(s.circonstances) END,
        'tiers', CASE WHEN tout THEN s.tiers ELSE public.societe_int_sans_montant(s.tiers) END,
        'photos', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nom', CASE WHEN tout OR p.envoi_id IS NOT NULL THEN p.nom ELSE 'Photo' END, 'envoi_id', p.envoi_id) ORDER BY p.ajoute_le, p.id), '[]'::jsonb) FROM public.societe_sinistre_photos p WHERE p.sinistre_id = s.id))
        ORDER BY s.survenu_le DESC, s.cree_le DESC), '[]'::jsonb)
      FROM public.societe_sinistres s WHERE s.retire_le IS NULL AND (tout OR s.affaire_id IS NOT NULL AND public.societe_int_chef(s.affaire_id))),
    'chantiers', CASE WHEN tout THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'nom', public.societe_int_chantier(q.id))), '[]'::jsonb)
      FROM (SELECT a.id FROM public.affaires a WHERE a.archived_at IS NULL AND a.statut::text <> 'annule' ORDER BY a.numero DESC LIMIT 1000) q) ELSE '[]'::jsonb END);
END $f$;

-- Par le connecteur aussi : les papiers et leurs dates, sans lien ni chemin.
CREATE FUNCTION public.societe_documents_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.societe_int_exiger(public.societe_int_papiers(), true);
  RETURN jsonb_build_object('aujourdhui', public.heures_int_aujourdhui(),
    'papiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('type', public.societe_int_genre(p.genre), 'societe', p.societe, 'precision', p.intitule,
        'valable_jusquau', v.valable_jusquau, 'etat', public.societe_int_etat(v.valable_jusquau), 'version', v.numero, 'depose_le', (v.depose_le AT TIME ZONE 'Europe/Paris')::date,
        's_en_occupe', public.heures_int_nom(p.responsable)) ORDER BY v.valable_jusquau NULLS LAST, p.genre, p.societe), '[]'::jsonb)
      FROM public.societe_papiers p CROSS JOIN LATERAL (SELECT q.* FROM public.societe_versions q WHERE q.papier_id = p.id ORDER BY q.numero DESC LIMIT 1) v WHERE p.retire_le IS NULL),
    'vehicules', (SELECT coalesce(jsonb_agg(jsonb_build_object('vehicule', v.nom, 'assurance_jusquau', v.date_expiration_assurance, 'etat', public.societe_int_etat(v.date_expiration_assurance)) ORDER BY v.date_expiration_assurance NULLS LAST), '[]'::jsonb)
      FROM public.vehicules v WHERE v.actif));
END $f$;

-- ─── 6. Écrire ───────────────────────────────────────────────────────────────

CREATE FUNCTION public.societe_papier_modifier(_id uuid, _x jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE p public.societe_papiers; v_societe text; v_intitule text; v_mot text; v_resp uuid; x text;
BEGIN
  PERFORM public.societe_int_exiger(public.societe_int_depose());
  SELECT * INTO p FROM public.societe_papiers q WHERE q.id = _id AND q.retire_le IS NULL FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Ce papier n''existe plus' USING ERRCODE = '22023'; END IF;
  v_societe := CASE WHEN _x ? 'societe' THEN btrim(coalesce(_x->>'societe', '')) ELSE p.societe END;
  v_intitule := CASE WHEN _x ? 'intitule' THEN nullif(btrim(coalesce(_x->>'intitule', '')), '') ELSE p.intitule END;
  v_mot := CASE WHEN _x ? 'mot' THEN nullif(btrim(coalesce(_x->>'mot', '')), '') ELSE p.mot END;
  v_resp := CASE WHEN _x ? 'responsable' THEN nullif(_x->>'responsable', '')::uuid ELSE p.responsable END;
  IF char_length(v_societe) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Quelle société ?' USING ERRCODE = '22023'; END IF;
  IF char_length(coalesce(v_mot, '')) > 500 OR char_length(coalesce(v_intitule, '')) > 120 THEN RAISE EXCEPTION 'Texte trop long' USING ERRCODE = '22023'; END IF;
  IF v_resp IS NOT NULL AND NOT public.heures_int_compte_actif(v_resp) THEN RAISE EXCEPTION 'Ce compte n''est plus actif' USING ERRCODE = '22023'; END IF;
  -- Comme au dépôt, le type du papier compte : la liste des salariés étrangers peut parler des titres de séjour.
  FOREACH x IN ARRAY ARRAY[v_societe, v_intitule, v_mot] LOOP
    IF public.societe_int_interdit(x, p.genre) IS NOT NULL THEN RAISE EXCEPTION '%', public.societe_int_interdit(x, p.genre) USING ERRCODE = '22023'; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.societe_papiers q WHERE q.id <> p.id AND q.retire_le IS NULL AND q.genre = p.genre AND lower(q.societe) = lower(v_societe) AND lower(coalesce(q.intitule, '')) = lower(coalesce(v_intitule, ''))) THEN
    RAISE EXCEPTION 'Ce papier est déjà au dossier' USING ERRCODE = '22023'; END IF;
  UPDATE public.societe_papiers q SET societe = v_societe, intitule = v_intitule, mot = v_mot, responsable = v_resp WHERE q.id = p.id;
  -- La date se corrige sur le fichier en cours ; une nouvelle échéance a droit à sa propre alerte.
  IF _x ? 'valable_jusquau' THEN
    UPDATE public.societe_versions q SET valable_jusquau = public.societe_int_date(_x->>'valable_jusquau')
      WHERE q.id = (SELECT v.id FROM public.societe_versions v WHERE v.papier_id = p.id ORDER BY v.numero DESC LIMIT 1);
  END IF;
  PERFORM public.societe_int_alerter();
  RETURN jsonb_build_object('ok', true);
END $f$;

CREATE FUNCTION public.societe_papier_retirer(_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.societe_int_exiger(public.societe_int_depose());
  UPDATE public.societe_papiers q SET retire_le = now(), retire_par = auth.uid() WHERE q.id = _id AND q.retire_le IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ce papier n''existe plus' USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('ok', true);
END $f$;

-- « Préparer un envoi » : note quoi, quelle version, à qui, et rend les noms des fichiers et le message à copier.
-- « versions » : les fichiers vus à l'écran. Remplacé entre-temps : refusé, on relit la liste.
CREATE FUNCTION public.societe_envoyer(_cle uuid, _x jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_qui text; v_mot text; v_affaire uuid; v_chantier text; v_versions uuid[]; e public.societe_envois; r record;
  v_id uuid; v_noms text[] := '{}'; v_nom text; v_base text; v_ext text; i integer; v_lignes text := ''; v_societes text[] := '{}'; v_message text;
BEGIN
  PERFORM public.societe_int_exiger(public.societe_int_papiers());
  v_qui := btrim(coalesce(_x->>'destinataire', '')); v_mot := nullif(btrim(coalesce(_x->>'mot', '')), '');
  BEGIN
    v_affaire := nullif(_x->>'affaire_id', '')::uuid;
    SELECT coalesce(array_agg(DISTINCT y::uuid ORDER BY y::uuid), '{}') INTO v_versions FROM jsonb_array_elements_text(_x->'versions') y;
  EXCEPTION WHEN invalid_text_representation OR invalid_parameter_value THEN RAISE EXCEPTION 'Envoi illisible' USING ERRCODE = '22023'; END;
  IF _cle IS NULL THEN RAISE EXCEPTION 'Envoi illisible' USING ERRCODE = '22023'; END IF;
  IF char_length(v_qui) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'À qui envoyez-vous ?' USING ERRCODE = '22023'; END IF;
  IF cardinality(v_versions) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Cochez de un à vingt papiers' USING ERRCODE = '22023'; END IF;
  IF char_length(coalesce(v_mot, '')) > 500 THEN RAISE EXCEPTION 'Mot trop long' USING ERRCODE = '22023'; END IF;
  PERFORM public.societe_int_refuser(v_qui, v_mot);
  PERFORM pg_advisory_xact_lock(hashtextextended('societe-envoi:' || _cle::text, 0));
  SELECT * INTO e FROM public.societe_envois q WHERE q.cle = _cle;
  IF e.id IS NOT NULL THEN
    IF e.par <> auth.uid() OR e.destinataire <> v_qui OR e.mot IS DISTINCT FROM v_mot OR e.affaire_id IS DISTINCT FROM v_affaire
      OR v_versions <> (SELECT array_agg(x.version_id ORDER BY x.version_id) FROM public.societe_envoi_pieces x WHERE x.envoi_id = e.id) THEN
      RAISE EXCEPTION 'Cet envoi ne correspond pas à celui déjà noté' USING ERRCODE = '22023'; END IF;
    RETURN jsonb_build_object('id', e.id, 'rejoue', true, 'message', e.message,
      'fichiers', (SELECT jsonb_agg(jsonb_build_object('version_id', x.version_id, 'nom', x.nom) ORDER BY x.nom) FROM public.societe_envoi_pieces x WHERE x.envoi_id = e.id));
  END IF;
  IF v_affaire IS NOT NULL THEN
    v_chantier := public.societe_int_chantier(v_affaire);
    IF v_chantier IS NULL THEN RAISE EXCEPTION 'Chantier introuvable' USING ERRCODE = '22023'; END IF;
  END IF;
  -- Les lignes se figent : un dépôt en cours attend la fin de l'envoi.
  PERFORM 1 FROM public.societe_papiers p WHERE p.id IN (SELECT v.papier_id FROM public.societe_versions v WHERE v.id = ANY (v_versions)) ORDER BY p.id FOR UPDATE;
  IF (SELECT count(*) FROM public.societe_versions v JOIN public.societe_papiers p ON p.id = v.papier_id AND p.retire_le IS NULL WHERE v.id = ANY (v_versions)
      AND v.numero = (SELECT max(w.numero) FROM public.societe_versions w WHERE w.papier_id = v.papier_id)) <> cardinality(v_versions) THEN
    RAISE EXCEPTION 'Un papier a été remplacé ou retiré entre-temps : relisez la liste' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.societe_envois (cle, destinataire, affaire_id, chantier, mot, message, par) VALUES (_cle, v_qui, v_affaire, v_chantier, v_mot, '', auth.uid()) RETURNING id INTO v_id;
  FOR r IN SELECT v.id, v.chemin, v.valable_jusquau, p.genre, p.societe, p.intitule FROM public.societe_versions v JOIN public.societe_papiers p ON p.id = v.papier_id
      WHERE v.id = ANY (v_versions) ORDER BY array_position(ARRAY['kbis','vigilance','fiscale','rc','decennale','vehicules','risques','etrangers','autre'], p.genre), p.societe, p.intitule LOOP
    v_ext := substring(r.chemin FROM '\.([a-z]+)$');
    v_base := public.societe_int_propre(concat_ws(' - ', public.societe_int_genre(r.genre), r.intitule, r.societe,
      CASE WHEN r.valable_jusquau IS NOT NULL THEN 'jusqu''au ' || to_char(r.valable_jusquau, 'DD-MM-YYYY') END));
    v_nom := v_base || '.' || v_ext; i := 2;
    WHILE lower(v_nom) = ANY (v_noms) LOOP v_nom := v_base || ' (' || i || ').' || v_ext; i := i + 1; END LOOP;
    v_noms := v_noms || lower(v_nom);
    v_lignes := v_lignes || E'\n- ' || concat_ws(', ', public.societe_int_genre(r.genre), r.intitule) || ' de ' || r.societe
      || CASE WHEN r.valable_jusquau IS NOT NULL THEN ' (valable jusqu''au ' || to_char(r.valable_jusquau, 'DD/MM/YYYY') || ')' ELSE '' END;
    v_societes := v_societes || r.societe;
    INSERT INTO public.societe_envoi_pieces (envoi_id, version_id, nom, perime) VALUES (v_id, r.id, v_nom, public.societe_int_etat(r.valable_jusquau) = 'perime');
  END LOOP;
  v_message := 'Bonjour,' || E'\n\n' || 'Veuillez trouver ci-joint' || CASE WHEN v_chantier IS NOT NULL THEN ', pour le chantier ' || v_chantier || ',' ELSE '' END
    || CASE WHEN cardinality(v_versions) > 1 THEN ' les documents suivants :' ELSE ' le document suivant :' END || v_lignes
    || coalesce(E'\n\n' || v_mot, '') || E'\n\nCordialement,\n' || coalesce(public.heures_int_nom(auth.uid()), '');
  UPDATE public.societe_envois q SET message = v_message WHERE q.id = v_id;
  RETURN jsonb_build_object('id', v_id, 'rejoue', false, 'message', v_message,
    'fichiers', (SELECT jsonb_agg(jsonb_build_object('version_id', x.version_id, 'nom', x.nom) ORDER BY x.nom) FROM public.societe_envoi_pieces x WHERE x.envoi_id = v_id));
END $f$;

CREATE FUNCTION public.societe_garantie_rendue(_id uuid, _le date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.societe_int_exiger(public.societe_int_argent());
  IF _le > public.heures_int_aujourdhui() THEN RAISE EXCEPTION 'Une date passée ou aujourd''hui' USING ERRCODE = '22023'; END IF;
  UPDATE public.societe_garanties g SET rendue_le = _le WHERE g.id = _id AND g.retiree_le IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette ligne n''existe plus' USING ERRCODE = '22023'; END IF;
  PERFORM public.societe_int_alerter();
  RETURN jsonb_build_object('ok', true);
END $f$;
CREATE FUNCTION public.societe_garantie_retirer(_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.societe_int_exiger(public.societe_int_argent());
  UPDATE public.societe_garanties g SET retiree_le = now(), retiree_par = auth.uid() WHERE g.id = _id AND g.retiree_le IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette ligne n''existe plus' USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('ok', true);
END $f$;

CREATE FUNCTION public.societe_sinistre_declarer(_cle uuid, _x jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_genre text := _x->>'lieu_genre'; v_affaire uuid; v_le date; v_lieu text := btrim(coalesce(_x->>'lieu', '')); v_degats text := btrim(coalesce(_x->>'degats', ''));
  v_circ text := btrim(coalesce(_x->>'circonstances', '')); v_tiers text := nullif(btrim(coalesce(_x->>'tiers', '')), ''); s public.societe_sinistres; v_id uuid;
BEGIN
  PERFORM public.societe_int_exiger(public.societe_int_argent());
  BEGIN v_affaire := nullif(_x->>'affaire_id', '')::uuid; EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'Chantier introuvable' USING ERRCODE = '22023'; END;
  v_le := public.societe_int_date(_x->>'survenu_le');
  IF _cle IS NULL OR coalesce(v_genre, '') NOT IN ('chantier', 'stockage') THEN RAISE EXCEPTION 'Envoi illisible' USING ERRCODE = '22023'; END IF;
  IF v_le IS NULL OR v_le > public.heures_int_aujourdhui() THEN RAISE EXCEPTION 'Quel jour est-ce arrivé ?' USING ERRCODE = '22023'; END IF;
  IF v_genre = 'chantier' AND v_affaire IS NULL THEN RAISE EXCEPTION 'Quel chantier ?' USING ERRCODE = '22023'; END IF;
  IF v_affaire IS NOT NULL AND public.societe_int_chantier(v_affaire) IS NULL THEN RAISE EXCEPTION 'Chantier introuvable' USING ERRCODE = '22023'; END IF;
  IF char_length(v_lieu) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'Où est-ce arrivé ?' USING ERRCODE = '22023'; END IF;
  IF char_length(v_degats) NOT BETWEEN 2 AND 2000 THEN RAISE EXCEPTION 'Qu''est-ce qui est abîmé ?' USING ERRCODE = '22023'; END IF;
  IF char_length(v_circ) NOT BETWEEN 2 AND 3000 THEN RAISE EXCEPTION 'Comment est-ce arrivé ?' USING ERRCODE = '22023'; END IF;
  IF char_length(coalesce(v_tiers, '')) > 1000 THEN RAISE EXCEPTION 'Texte trop long' USING ERRCODE = '22023'; END IF;
  PERFORM public.societe_int_refuser(v_lieu, v_degats, v_circ, v_tiers);
  IF public.societe_int_sante(concat_ws(' ', v_lieu, v_degats, v_circ, v_tiers)) THEN
    RAISE EXCEPTION 'Rien sur la santé d''une personne ici : pour un blessé, préviens la RH.' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('societe-sinistre:' || _cle::text, 0));
  SELECT * INTO s FROM public.societe_sinistres q WHERE q.cle = _cle;
  IF s.id IS NOT NULL THEN
    IF s.cree_par = auth.uid() AND s.lieu_genre = v_genre AND s.affaire_id IS NOT DISTINCT FROM v_affaire AND s.survenu_le = v_le AND s.lieu = v_lieu
      AND s.degats = v_degats AND s.circonstances = v_circ AND s.tiers IS NOT DISTINCT FROM v_tiers THEN RETURN jsonb_build_object('id', s.id, 'rejoue', true); END IF;
    RAISE EXCEPTION 'Cet envoi ne correspond pas à celui déjà noté' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.societe_sinistres (cle, lieu_genre, affaire_id, survenu_le, lieu, degats, circonstances, tiers, cree_par)
    VALUES (_cle, v_genre, v_affaire, v_le, v_lieu, v_degats, v_circ, v_tiers, auth.uid()) RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'rejoue', false);
END $f$;
CREATE FUNCTION public.societe_sinistre_retirer(_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.societe_int_exiger(public.societe_int_argent());
  UPDATE public.societe_sinistres s SET retire_le = now(), retire_par = auth.uid() WHERE s.id = _id AND s.retire_le IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ce sinistre n''existe plus' USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('ok', true);
END $f$;

-- Les photos « Reçu du chantier » (lot 2.28), si elles existent : on les désigne, on ne les recopie pas.
CREATE FUNCTION public.societe_photos_chantier(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r jsonb;
BEGIN
  PERFORM public.societe_int_exiger(public.societe_int_argent());
  IF to_regclass('public.chantier_envois') IS NULL THEN RETURN '[]'::jsonb; END IF;
  EXECUTE 'SELECT coalesce(jsonb_agg(jsonb_build_object(''id'', q.id, ''auteur'', q.auteur, ''pris_le'', q.pris_le, ''texte'', q.texte) ORDER BY q.pris_le DESC), ''[]''::jsonb)
    FROM (SELECT e.id, e.auteur, e.pris_le, e.texte FROM public.chantier_envois e WHERE e.affaire_id = $1 AND e.fichier IS NOT NULL ORDER BY e.pris_le DESC LIMIT 60) q' INTO r USING _affaire;
  RETURN r;
END $f$;
CREATE FUNCTION public.societe_sinistre_reprendre(_sinistre uuid, _envois uuid[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE s public.societe_sinistres; n integer := 0;
BEGIN
  PERFORM public.societe_int_exiger(public.societe_int_argent());
  SELECT * INTO s FROM public.societe_sinistres q WHERE q.id = _sinistre AND q.retire_le IS NULL FOR UPDATE;
  IF s.id IS NULL OR s.affaire_id IS NULL OR to_regclass('public.chantier_envois') IS NULL THEN RAISE EXCEPTION 'Pas de photos du chantier à reprendre' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM public.societe_sinistre_photos p WHERE p.sinistre_id = s.id) + coalesce(cardinality(_envois), 0) > 20 THEN
    RAISE EXCEPTION '20 photos au plus par sinistre' USING ERRCODE = '22023'; END IF;
  EXECUTE 'INSERT INTO public.societe_sinistre_photos (sinistre_id, cle, bucket, chemin, envoi_id, nom, ajoute_par)
    SELECT $1, md5($1::text || e.id::text)::uuid, ''affaires-photos'', e.fichier, e.id, ''Photo du chantier, '' || e.auteur || '', '' || to_char(e.pris_le AT TIME ZONE ''Europe/Paris'', ''DD/MM/YYYY HH24:MI''), $4
    FROM public.chantier_envois e WHERE e.id = ANY ($2) AND e.affaire_id = $3 AND e.fichier IS NOT NULL ON CONFLICT (cle) DO NOTHING' USING s.id, _envois, s.affaire_id, auth.uid();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN jsonb_build_object('ok', true, 'ajoutees', n);
END $f$;
CREATE FUNCTION public.societe_photo_retirer(_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.societe_int_exiger(public.societe_int_argent());
  DELETE FROM public.societe_sinistre_photos p WHERE p.id = _id;
  RETURN jsonb_build_object('ok', true);
END $f$;

-- ─── 7. Pour le serveur seulement : les fichiers ─────────────────────────────
-- Le serveur a vérifié la session, puis le contenu du fichier ; la base décide du droit et des mots interdits.

CREATE FUNCTION public.societe_int_comme(_compte uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(_compte::text, ''), true),
    set_config('request.jwt.claims', CASE WHEN _compte IS NULL THEN '{}' ELSE jsonb_build_object('sub', _compte, 'role', 'authenticated')::text END, true);
END $f$;

-- « _controle » : tout vérifier sans rien écrire, avant de ranger le fichier.
CREATE FUNCTION public.societe_srv_deposer(_compte uuid, _quoi text, _x jsonb, _fichier jsonb, _controle boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_cle uuid; v_id uuid; v_nom text; v_chemin text; v_taille integer; v_mime text; v_empreinte text;
  p public.societe_papiers; v public.societe_versions; g public.societe_garanties; s public.societe_sinistres; ph public.societe_sinistre_photos;
  v_genre text; v_societe text; v_intitule text; v_mot text; v_resp uuid; v_fin date; v_affaire uuid; v_client uuid; v_fournisseur uuid; v_montant numeric; v_le date; v_motif text; v_rendre date; v_n integer;
BEGIN
  PERFORM public.societe_int_comme(_compte);
  PERFORM public.societe_int_exiger(CASE WHEN _quoi = 'papier' THEN public.societe_int_depose() ELSE public.societe_int_argent() END);
  BEGIN
    v_cle := (_x->>'cle')::uuid;
    v_id := nullif(_x->>CASE _quoi WHEN 'papier' THEN 'papier_id' WHEN 'photo' THEN 'sinistre_id' ELSE 'id' END, '')::uuid;
    v_resp := nullif(_x->>'responsable', '')::uuid; v_affaire := nullif(_x->>'affaire_id', '')::uuid;
    v_client := nullif(_x->>'client_id', '')::uuid; v_fournisseur := nullif(_x->>'fournisseur_id', '')::uuid;
    v_montant := nullif(_x->>'montant', '')::numeric;
  EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RAISE EXCEPTION 'Envoi illisible' USING ERRCODE = '22023'; END;
  IF v_cle IS NULL OR coalesce(_quoi, '') NOT IN ('papier', 'garantie', 'photo') THEN RAISE EXCEPTION 'Envoi illisible' USING ERRCODE = '22023'; END IF;
  v_nom := nullif(btrim(coalesce(_fichier->>'nom', '')), '');
  IF char_length(coalesce(v_nom, '')) > 200 THEN RAISE EXCEPTION 'Nom de fichier trop long' USING ERRCODE = '22023'; END IF;
  v_empreinte := _fichier->>'empreinte';
  IF NOT _controle AND _fichier IS NOT NULL THEN
    v_chemin := _fichier->>'chemin'; v_mime := _fichier->>'mime'; v_taille := (_fichier->>'taille')::integer;
    IF v_nom IS NULL OR coalesce(v_mime, '') NOT IN ('application/pdf', 'image/jpeg', 'image/png') OR coalesce(v_empreinte, '') !~ '^[0-9a-f]{64}$'
      OR coalesce(v_taille, 0) NOT BETWEEN 1 AND 10485760 OR coalesce(v_chemin, '') !~ ('^societe/' || _quoi || 's/' || v_cle::text || '-' || left(v_empreinte, 16) || '\.(pdf|jpg|png)$') THEN
      RAISE EXCEPTION 'Le fichier n''est pas arrivé' USING ERRCODE = '22023'; END IF;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('societe-depot', 0));

  IF _quoi = 'papier' THEN
    IF _fichier IS NULL OR v_nom IS NULL THEN RAISE EXCEPTION 'Choisissez le fichier' USING ERRCODE = '22023'; END IF;
    v_fin := public.societe_int_date(_x->>'valable_jusquau');
    SELECT * INTO v FROM public.societe_versions q WHERE q.cle = v_cle;
    IF v.id IS NOT NULL THEN
      SELECT * INTO p FROM public.societe_papiers q WHERE q.id = v.papier_id;
      IF v.depose_par = auth.uid() AND v.fichier = v_nom AND v.valable_jusquau IS NOT DISTINCT FROM v_fin AND (v_empreinte IS NULL OR v.empreinte = v_empreinte)
        AND (v_id IS NULL AND p.genre = _x->>'genre' AND p.societe = btrim(_x->>'societe') OR v_id = p.id) THEN
        RETURN jsonb_build_object('ok', true, 'rejoue', true, 'id', p.id, 'version', v.numero); END IF;
      RAISE EXCEPTION 'Cet envoi ne correspond pas à celui déjà reçu' USING ERRCODE = '22023';
    END IF;
    IF v_id IS NOT NULL THEN
      SELECT * INTO p FROM public.societe_papiers q WHERE q.id = v_id AND q.retire_le IS NULL FOR UPDATE;
      IF p.id IS NULL THEN RAISE EXCEPTION 'Ce papier n''existe plus' USING ERRCODE = '22023'; END IF;
      IF public.societe_int_interdit(v_nom, p.genre) IS NOT NULL THEN RAISE EXCEPTION '%', public.societe_int_interdit(v_nom, p.genre) USING ERRCODE = '22023'; END IF;
    ELSE
      v_genre := _x->>'genre'; v_societe := btrim(coalesce(_x->>'societe', '')); v_intitule := nullif(btrim(coalesce(_x->>'intitule', '')), ''); v_mot := nullif(btrim(coalesce(_x->>'mot', '')), '');
      IF coalesce(v_genre, '') NOT IN ('kbis','vigilance','fiscale','rc','decennale','vehicules','risques','etrangers','autre') THEN RAISE EXCEPTION 'Quel papier ?' USING ERRCODE = '22023'; END IF;
      IF char_length(v_societe) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Quelle société ?' USING ERRCODE = '22023'; END IF;
      IF v_genre = 'autre' AND v_intitule IS NULL THEN RAISE EXCEPTION 'Donnez un nom à ce papier' USING ERRCODE = '22023'; END IF;
      IF char_length(coalesce(v_mot, '')) > 500 OR char_length(coalesce(v_intitule, '')) > 120 THEN RAISE EXCEPTION 'Texte trop long' USING ERRCODE = '22023'; END IF;
      IF v_resp IS NOT NULL AND NOT public.heures_int_compte_actif(v_resp) THEN RAISE EXCEPTION 'Ce compte n''est plus actif' USING ERRCODE = '22023'; END IF;
      FOREACH v_motif IN ARRAY ARRAY[v_societe, v_intitule, v_mot, v_nom] LOOP
        IF public.societe_int_interdit(v_motif, v_genre) IS NOT NULL THEN RAISE EXCEPTION '%', public.societe_int_interdit(v_motif, v_genre) USING ERRCODE = '22023'; END IF;
      END LOOP;
      IF EXISTS (SELECT 1 FROM public.societe_papiers q WHERE q.retire_le IS NULL AND q.genre = v_genre AND lower(q.societe) = lower(v_societe) AND lower(coalesce(q.intitule, '')) = lower(coalesce(v_intitule, ''))) THEN
        RAISE EXCEPTION 'Ce papier est déjà au dossier : remplacez son fichier' USING ERRCODE = '22023'; END IF;
    END IF;
    IF _controle THEN RETURN jsonb_build_object('ok', true, 'controle', true); END IF;
    IF p.id IS NULL THEN
      INSERT INTO public.societe_papiers (genre, societe, intitule, responsable, mot, cree_par) VALUES (v_genre, v_societe, v_intitule, coalesce(v_resp, auth.uid()), v_mot, auth.uid()) RETURNING * INTO p;
    END IF;
    SELECT coalesce(max(q.numero), 0) + 1 INTO v_n FROM public.societe_versions q WHERE q.papier_id = p.id;
    INSERT INTO public.societe_versions (papier_id, numero, cle, chemin, fichier, mime, taille, empreinte, valable_jusquau, depose_par)
      VALUES (p.id, v_n, v_cle, v_chemin, v_nom, v_mime, v_taille, v_empreinte, v_fin, auth.uid());
    PERFORM public.societe_int_alerter();
    RETURN jsonb_build_object('ok', true, 'id', p.id, 'version', v_n);

  ELSIF _quoi = 'garantie' THEN
    v_genre := _x->>'genre'; v_le := public.societe_int_date(_x->>'le'); v_rendre := public.societe_int_date(_x->>'a_rendre_le'); v_motif := btrim(coalesce(_x->>'motif', ''));
    SELECT * INTO g FROM public.societe_garanties q WHERE q.cle = v_cle;
    IF v_id IS NULL AND g.id IS NOT NULL THEN
      IF g.cree_par = auth.uid() AND g.genre = v_genre AND g.affaire_id = v_affaire AND g.montant = round(v_montant, 2) AND g.le = v_le AND g.motif = v_motif THEN
        RETURN jsonb_build_object('ok', true, 'rejoue', true, 'id', g.id); END IF;
      RAISE EXCEPTION 'Cet envoi ne correspond pas à celui déjà reçu' USING ERRCODE = '22023';
    END IF;
    IF coalesce(v_genre, '') NOT IN ('caution_donnee','caution_recue','retenue','penalite') THEN RAISE EXCEPTION 'Caution, retenue ou pénalité ?' USING ERRCODE = '22023'; END IF;
    IF v_affaire IS NULL OR public.societe_int_chantier(v_affaire) IS NULL THEN RAISE EXCEPTION 'Quel chantier ?' USING ERRCODE = '22023'; END IF;
    IF num_nonnulls(v_client, v_fournisseur) <> 1 OR v_client IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clients c WHERE c.id = v_client)
      OR v_fournisseur IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.compta_fournisseurs f WHERE f.id = v_fournisseur) THEN RAISE EXCEPTION 'Un client ou un fournisseur' USING ERRCODE = '22023'; END IF;
    IF v_montant IS NULL OR v_montant <= 0 OR v_montant >= 100000000 THEN RAISE EXCEPTION 'Quel montant ?' USING ERRCODE = '22023'; END IF;
    IF v_le IS NULL THEN RAISE EXCEPTION 'Quelle date ?' USING ERRCODE = '22023'; END IF;
    IF v_rendre < v_le THEN RAISE EXCEPTION '« À rendre le » est avant la date' USING ERRCODE = '22023'; END IF;
    IF char_length(v_motif) NOT BETWEEN 2 AND 300 THEN RAISE EXCEPTION 'Quel motif ?' USING ERRCODE = '22023'; END IF;
    PERFORM public.societe_int_refuser(v_motif, v_nom);
    IF v_id IS NOT NULL THEN
      SELECT * INTO g FROM public.societe_garanties q WHERE q.id = v_id AND q.retiree_le IS NULL FOR UPDATE;
      IF g.id IS NULL THEN RAISE EXCEPTION 'Cette ligne n''existe plus' USING ERRCODE = '22023'; END IF;
    END IF;
    IF _controle THEN RETURN jsonb_build_object('ok', true, 'controle', true); END IF;
    IF v_id IS NULL THEN
      INSERT INTO public.societe_garanties (cle, genre, affaire_id, client_id, fournisseur_id, montant, le, motif, a_rendre_le, chemin, fichier, mime, taille, cree_par)
        VALUES (v_cle, v_genre, v_affaire, v_client, v_fournisseur, v_montant, v_le, v_motif, v_rendre, v_chemin, CASE WHEN v_chemin IS NOT NULL THEN v_nom END, v_mime, v_taille, auth.uid()) RETURNING id INTO v_id;
    ELSE
      UPDATE public.societe_garanties q SET genre = v_genre, affaire_id = v_affaire, client_id = v_client, fournisseur_id = v_fournisseur, montant = v_montant, le = v_le, motif = v_motif, a_rendre_le = v_rendre,
        chemin = coalesce(v_chemin, q.chemin), fichier = CASE WHEN v_chemin IS NOT NULL THEN v_nom ELSE q.fichier END, mime = coalesce(v_mime, q.mime), taille = coalesce(v_taille, q.taille) WHERE q.id = v_id;
    END IF;
    PERFORM public.societe_int_alerter();
    RETURN jsonb_build_object('ok', true, 'id', v_id);

  ELSE
    IF _fichier IS NULL OR v_nom IS NULL THEN RAISE EXCEPTION 'Choisissez la photo' USING ERRCODE = '22023'; END IF;
    SELECT * INTO s FROM public.societe_sinistres q WHERE q.id = v_id AND q.retire_le IS NULL FOR UPDATE;
    IF s.id IS NULL THEN RAISE EXCEPTION 'Ce sinistre n''existe plus' USING ERRCODE = '22023'; END IF;
    PERFORM public.societe_int_refuser(v_nom);
    SELECT * INTO ph FROM public.societe_sinistre_photos q WHERE q.cle = v_cle;
    IF ph.id IS NOT NULL THEN
      IF ph.sinistre_id = s.id AND ph.nom = v_nom THEN RETURN jsonb_build_object('ok', true, 'rejoue', true, 'id', ph.id); END IF;
      RAISE EXCEPTION 'Cet envoi ne correspond pas à celui déjà reçu' USING ERRCODE = '22023';
    END IF;
    IF (SELECT count(*) FROM public.societe_sinistre_photos q WHERE q.sinistre_id = s.id) >= 20 THEN RAISE EXCEPTION '20 photos au plus par sinistre' USING ERRCODE = '22023'; END IF;
    IF _controle THEN RETURN jsonb_build_object('ok', true, 'controle', true); END IF;
    IF v_mime = 'application/pdf' THEN RAISE EXCEPTION 'Une photo JPG ou PNG' USING ERRCODE = '22023'; END IF;
    INSERT INTO public.societe_sinistre_photos (sinistre_id, cle, bucket, chemin, nom, ajoute_par) VALUES (s.id, v_cle, 'documents-fournisseurs', v_chemin, v_nom, auth.uid()) RETURNING id INTO v_id;
    RETURN jsonb_build_object('ok', true, 'id', v_id);
  END IF;
END $f$;

-- Où est le fichier, si ce compte y a droit. null : tout refus, sans distinction.
CREATE FUNCTION public.societe_srv_fichier(_compte uuid, _genre text, _id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r jsonb; ph record;
BEGIN
  PERFORM public.societe_int_comme(_compte);
  IF _compte IS NULL THEN RETURN NULL; END IF;
  IF _genre = 'papier' AND public.societe_int_papiers() THEN
    SELECT jsonb_build_object('bucket', 'documents-fournisseurs', 'chemin', v.chemin, 'mime', v.mime, 'nom', v.fichier) INTO r
      FROM public.societe_versions v JOIN public.societe_papiers p ON p.id = v.papier_id WHERE v.id = _id AND p.retire_le IS NULL;
  ELSIF _genre = 'garantie' AND public.societe_int_argent() THEN
    SELECT jsonb_build_object('bucket', 'documents-fournisseurs', 'chemin', g.chemin, 'mime', g.mime, 'nom', g.fichier) INTO r
      FROM public.societe_garanties g WHERE g.id = _id AND g.retiree_le IS NULL AND g.chemin IS NOT NULL;
  ELSIF _genre = 'photo' AND public.societe_int_compte() THEN
    SELECT p.bucket, p.chemin, CASE WHEN public.societe_int_argent() THEN p.nom ELSE 'photo' END AS nom, s.affaire_id INTO ph FROM public.societe_sinistre_photos p JOIN public.societe_sinistres s ON s.id = p.sinistre_id WHERE p.id = _id AND s.retire_le IS NULL;
    IF ph.chemin IS NOT NULL AND (public.societe_int_argent() OR public.societe_int_chef(ph.affaire_id)) THEN
      r := jsonb_build_object('bucket', ph.bucket, 'chemin', ph.chemin, 'mime', CASE WHEN ph.chemin ~ '\.png$' THEN 'image/png' ELSE 'image/jpeg' END, 'nom', ph.nom);
    END IF;
  END IF;
  RETURN r;
END $f$;

-- ─── 8. Qui appelle quoi ─────────────────────────────────────────────────────

DO $droits$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS s, p.proname AS n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'societe\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f.s);
    IF f.n LIKE 'societe\_srv\_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.s);
    ELSIF f.n NOT LIKE 'societe\_int\_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.s);
    END IF;
  END LOOP;
END $droits$;

-- L'écran sait que tout est en place par ce droit, lu au démarrage avec les autres : aucun appel de plus sinon.
INSERT INTO public.capabilities (key, label, description, category, sort_order) VALUES
  ('societe.dossier', 'Dossier de la société', 'Papiers, envois, garanties et sinistres ; la base décide de ce que chacun voit.', 'compta', 60)
  ON CONFLICT (key) DO NOTHING;
INSERT INTO public.role_capabilities (role, capability, granted) VALUES
  ('admin', 'societe.dossier', true), ('comptable', 'societe.dossier', true), ('rh', 'societe.dossier', true), ('commercial', 'societe.dossier', true),
  ('chef_chantier', 'societe.dossier', true), ('bureau_etude', 'societe.dossier', true), ('logistique', 'societe.dossier', true)
  ON CONFLICT (role, capability) DO UPDATE SET granted = true;

-- Une fois par jour, vers 7 h à Paris.
DO $tache$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('societe-alertes', '20 5 * * *', 'SELECT public.societe_int_alerter()');
  END IF;
END $tache$;

--RETOUR DO $r$ BEGIN IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN PERFORM cron.unschedule('societe-alertes'); END IF; END $r$;
--RETOUR DELETE FROM public.role_capabilities WHERE capability = 'societe.dossier';
--RETOUR DELETE FROM public.capabilities WHERE key = 'societe.dossier';
--RETOUR DO $r$ DECLARE f record; BEGIN FOR f IN SELECT p.oid::regprocedure AS s FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'societe\_%' AND p.proname <> 'societe_int_version' LOOP EXECUTE 'DROP FUNCTION ' || f.s; END LOOP; END $r$;
--RETOUR DROP FUNCTION public.societe_int_version(public.societe_versions);
--RETOUR DROP TABLE public.societe_sinistre_photos, public.societe_sinistres, public.societe_garanties, public.societe_alertes, public.societe_envoi_pieces, public.societe_envois, public.societe_versions, public.societe_papiers;
