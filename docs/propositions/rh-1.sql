-- RH, partie 1 : tables et outils internes. Ajouts seulement : aucune table, fonction ni règle existante n'est modifiée.
-- Tout passe par des fonctions réservées à la RH et aux administrateurs ; les tables sont fermées à tous. Rien n'est ouvert au connecteur Claude.
CREATE TABLE public.rh_options (cle text PRIMARY KEY, valeur jsonb NOT NULL, maj_le timestamptz NOT NULL DEFAULT now(), maj_par uuid);
CREATE TABLE public.rh_modeles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), genre text NOT NULL DEFAULT 'contrat' CHECK (genre IN ('contrat','avenant')), nom text NOT NULL CHECK (char_length(nom) BETWEEN 2 AND 120),
  corps text NOT NULL CHECK (char_length(corps) BETWEEN 200 AND 60000), statut text NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon','actif','ancien')), note text,
  cree_le timestamptz NOT NULL DEFAULT now(), cree_par uuid, active_le timestamptz, active_par uuid);
CREATE UNIQUE INDEX rh_modeles_un_actif ON public.rh_modeles (genre) WHERE statut = 'actif';
CREATE TABLE public.rh_contrats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), numero text NOT NULL UNIQUE, genre text NOT NULL DEFAULT 'contrat' CHECK (genre IN ('contrat','avenant')),
  employe_id uuid NOT NULL REFERENCES public.employes(id) ON DELETE RESTRICT, date_debut date NOT NULL, date_fin date NOT NULL,
  poste text, cadre boolean NOT NULL DEFAULT false, classification text, taux numeric(8,2) CHECK (taux IS NULL OR taux > 0), forfait boolean NOT NULL DEFAULT false,
  numero_objet text, lieu text, chantier_texte text,
  source text NOT NULL DEFAULT 'main' CHECK (source IN ('planning','main','demande','reprise')), avenant_de uuid REFERENCES public.rh_contrats(id), remplace_par uuid REFERENCES public.rh_contrats(id),
  modele_id uuid REFERENCES public.rh_modeles(id), texte text, empreinte text, fige_le timestamptz, date_emission date,
  mode text CHECK (mode IN ('lien','adobe','papier')), envoye_le timestamptz, relances integer NOT NULL DEFAULT 0, relance_le timestamptz,
  jeton_hash text UNIQUE, jeton_expire timestamptz, essais integer NOT NULL DEFAULT 0, ouvert_le timestamptz,
  signature_salarie text, signe_salarie_le timestamptz, signe_salarie_ip text, signe_salarie_appareil text, refus_le timestamptz, refus_mot text,
  signature_employeur text, signe_employeur_le timestamptz, signe_employeur_par uuid, mention_employeur text, fichier_signe text,
  dpae_le date, dpae_ref text, dpae_par uuid, annule_le timestamptz, annule_par uuid, annule_motif text, note text,
  cree_le timestamptz NOT NULL DEFAULT now(), cree_par uuid, maj_le timestamptz NOT NULL DEFAULT now(),
  CHECK (date_fin >= date_debut), CHECK (date_fin - date_debut <= 366), CHECK (char_length(coalesce(signature_salarie,'')) <= 300000 AND char_length(coalesce(signature_employeur,'')) <= 300000));
CREATE INDEX rh_contrats_personne ON public.rh_contrats (employe_id, date_debut);
CREATE INDEX rh_contrats_dates ON public.rh_contrats (date_debut, date_fin);
CREATE TABLE public.rh_contrat_chantiers (contrat_id uuid NOT NULL REFERENCES public.rh_contrats(id) ON DELETE CASCADE, affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE RESTRICT, PRIMARY KEY (contrat_id, affaire_id));
CREATE INDEX rh_contrat_chantiers_affaire ON public.rh_contrat_chantiers (affaire_id);
CREATE TABLE public.rh_demandes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid NOT NULL REFERENCES public.employes(id), date_debut date NOT NULL, date_fin date NOT NULL, chantiers uuid[] NOT NULL DEFAULT '{}', mot text CHECK (char_length(mot) <= 500),
  statut text NOT NULL DEFAULT 'a_traiter' CHECK (statut IN ('a_traiter','faite','refusee')), reponse text, contrat_id uuid REFERENCES public.rh_contrats(id), demande_le timestamptz NOT NULL DEFAULT now(), demande_par uuid NOT NULL, traite_le timestamptz, traite_par uuid,
  CHECK (date_fin >= date_debut));
CREATE TABLE public.rh_ecartes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid NOT NULL REFERENCES public.employes(id), date_debut date NOT NULL, date_fin date NOT NULL, motif text NOT NULL CHECK (char_length(motif) BETWEEN 3 AND 300), le timestamptz NOT NULL DEFAULT now(), par uuid, retire_le timestamptz);
CREATE TABLE public.rh_pieces (employe_id uuid NOT NULL REFERENCES public.employes(id) ON DELETE CASCADE, piece text NOT NULL CHECK (piece IN ('identite','titre_sejour','securite_sociale','conges_spectacles','coordonnees_bancaires','permis','caces')), recu_le date, expire_le date, maj_le timestamptz NOT NULL DEFAULT now(), maj_par uuid, PRIMARY KEY (employe_id, piece));
CREATE TABLE public.rh_paie (mois date NOT NULL CHECK (extract(day FROM mois) = 1), employe_id uuid NOT NULL REFERENCES public.employes(id) ON DELETE RESTRICT, etape text NOT NULL CHECK (etape IN ('controle','transmis','bulletin','paye','aem','conges')), le timestamptz NOT NULL DEFAULT now(), par uuid, PRIMARY KEY (mois, employe_id, etape));
CREATE TABLE public.rh_journal (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, le timestamptz NOT NULL DEFAULT now(), par uuid, action text NOT NULL, contrat_id uuid, employe_id uuid, detail jsonb NOT NULL DEFAULT '{}');
CREATE INDEX rh_journal_contrat ON public.rh_journal (contrat_id, id);
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['rh_options','rh_modeles','rh_contrats','rh_contrat_chantiers','rh_demandes','rh_ecartes','rh_pieces','rh_paie','rh_journal'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t); EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t); END LOOP; END $$;

INSERT INTO public.rh_options (cle, valeur) VALUES ('signature_lien', '"ferme"'), ('coupe_mois', 'true'), ('delai_signature', '2'), ('certification', '""'), ('mention_signataire', '"Monsieur Gabin CHAUSSEGROS, Directeur Général"'), ('mail_rh', '"edwige.a@setup.paris"'),
  ('signataires', (SELECT coalesce(jsonb_agg(p.id), '[]'::jsonb) FROM public.profiles p WHERE p.id = 'afcb9389-edb4-4ce0-b82c-e302a0aff71a'));

-- ===== Outils internes =====
CREATE FUNCTION public.rh_module_version() RETURNS integer LANGUAGE sql STABLE SET search_path TO 'public' AS $$ SELECT 1 $$;
CREATE FUNCTION public.rh_int_garde() RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'Les contrats et la paie ne passent pas par le connecteur' USING ERRCODE = '42501'; END IF;
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé à la RH et aux administrateurs' USING ERRCODE = '42501'; END IF;
END $$;
CREATE FUNCTION public.rh_int_option(_cle text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ SELECT valeur FROM public.rh_options WHERE cle = _cle $$;
CREATE FUNCTION public.rh_int_signataire() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND public.is_admin() AND coalesce(public.rh_int_option('signataires') @> to_jsonb(auth.uid()), false) $$;
CREATE FUNCTION public.rh_int_noter(_action text, _contrat uuid, _employe uuid, _detail jsonb DEFAULT '{}') RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  INSERT INTO public.rh_journal (par, action, contrat_id, employe_id, detail) VALUES (auth.uid(), _action, _contrat, _employe, coalesce(_detail, '{}')) $$;
CREATE FUNCTION public.rh_int_ferie(_d date) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
DECLARE a int := extract(year FROM _d)::int; g int := a % 19; c int := a / 100; h int; i int; j int; l int; m int; p date;
BEGIN
  IF to_char(_d, 'MM-DD') IN ('01-01','05-01','05-08','07-14','08-15','11-01','11-11','12-25') THEN RETURN true; END IF;
  h := (c - c / 4 - (8 * c + 13) / 25 + 19 * g + 15) % 30; i := h - (h / 28) * (1 - (29 / (h + 1)) * ((21 - g) / 11));
  j := (a + a / 4 + i + 2 - c + c / 4) % 7; l := i - j; m := 3 + (l + 40) / 44; p := make_date(a, m, l + 28 - 31 * (m / 4));
  RETURN _d IN (p + 1, p + 39, p + 50);
END $$;
-- Jours ouvrés entre deux jours travaillés, le second compris : la même règle que le calcul des heures (nouveau contrat au-delà de trois).
CREATE FUNCTION public.rh_int_ecart(_a date, _b date) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT count(*)::int FROM generate_series(_a + 1, _b, interval '1 day') d WHERE extract(isodow FROM d) < 6 AND NOT public.rh_int_ferie(d::date) $$;
CREATE FUNCTION public.rh_int_ouvres_apres(_d date, _n integer) RETURNS date LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
DECLARE d date := _d; k integer := abs(_n); s integer := sign(_n)::int; BEGIN WHILE k > 0 LOOP d := d + s; IF extract(isodow FROM d) < 6 AND NOT public.rh_int_ferie(d) THEN k := k - 1; END IF; END LOOP; RETURN d; END $$;

-- Qui relève d'un contrat d'intermittent. « a_preciser » : prévu sur un chantier, mais le statut de la fiche ne le dit pas.
CREATE FUNCTION public.rh_int_statut_personne(_e public.employes) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN r.regime = 'intermittent' THEN 'intermittent' WHEN r.regime IS NOT NULL THEN 'autre'
    WHEN _e.statut_contrat::text IN ('CDDU intermittent','Intermittent') THEN 'intermittent'
    WHEN _e.statut_contrat::text = 'Intérim' AND nullif(btrim(_e.agence_interim), '') IS NOT NULL THEN 'autre'
    WHEN _e.statut_contrat IS NULL AND _e.type_contrat::text = 'Interim' OR _e.statut_contrat::text = 'Intérim' THEN 'a_preciser' ELSE 'autre' END
  FROM (SELECT 1) z LEFT JOIN public.heures_regimes r ON r.employe_id = _e.id $$;
CREATE FUNCTION public.rh_int_statut(_c public.rh_contrats) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN _c.annule_le IS NOT NULL THEN 'annule' WHEN _c.remplace_par IS NOT NULL THEN 'remplace' WHEN _c.source = 'reprise' AND _c.signe_salarie_le IS NULL THEN 'reprise'
    WHEN _c.signe_salarie_le IS NOT NULL AND _c.signe_employeur_le IS NOT NULL THEN 'signe' WHEN _c.signe_salarie_le IS NOT NULL THEN 'a_contresigner' WHEN _c.refus_le IS NOT NULL THEN 'refuse'
    WHEN _c.envoye_le IS NOT NULL THEN 'envoye' WHEN _c.fige_le IS NOT NULL THEN 'pret' ELSE 'brouillon' END $$;

-- Les journées de travail : ce qui est saisi quand il y en a, sinon le planning. Aujourd'hui et après : les deux réunis.
CREATE FUNCTION public.rh_int_journees(_du date, _au date) RETURNS TABLE (employe_id uuid, jour date, affaire_id uuid, faites numeric, validees numeric, prevues numeric) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH l AS MATERIALIZED (SELECT t.employe_id, t.jour, t.affaire_id, sum(t.heures) AS h, coalesce(sum(t.heures) FILTER (WHERE t.statut = 'valide'), 0) AS v FROM public.heures_int_toutes t
      WHERE t.jour BETWEEN _du AND _au AND t.statut IN ('soumis','valide') AND t.heures > 0 AND (t.code IS NULL OR t.code IN ('atelier','bureau','ecole')) GROUP BY 1, 2, 3),
    s AS MATERIALIZED (SELECT DISTINCT l.employe_id, l.jour FROM l),
    p AS MATERIALIZED (SELECT q.employe_id, q.jour, q.affaire_id, sum(q.heures) AS h FROM public.heures_int_prevu(_du, _au) q WHERE q.code IS NULL AND q.affaire_id IS NOT NULL
      AND (q.jour >= public.heures_int_aujourdhui() OR NOT EXISTS (SELECT 1 FROM s WHERE s.employe_id = q.employe_id AND s.jour = q.jour)) GROUP BY 1, 2, 3)
  SELECT coalesce(l.employe_id, p.employe_id), coalesce(l.jour, p.jour), coalesce(l.affaire_id, p.affaire_id), coalesce(l.h, 0), coalesce(l.v, 0), CASE WHEN l.employe_id IS NULL THEN coalesce(p.h, 0) ELSE 0 END
  FROM l FULL JOIN p ON p.employe_id = l.employe_id AND p.jour = l.jour AND p.affaire_id = l.affaire_id $$;

CREATE FUNCTION public.rh_int_chantiers(_ids uuid[]) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) ORDER BY a.numero), '[]'::jsonb) FROM public.affaires a WHERE a.id = ANY (_ids) $$;
CREATE FUNCTION public.rh_int_adresse(_e public.employes) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN nullif(btrim(_e.adresse), '') IS NULL THEN NULL WHEN btrim(_e.adresse) ~ '\d{5}' THEN btrim(regexp_replace(_e.adresse, '\s+', ' ', 'g'))
    WHEN nullif(btrim(_e.code_postal), '') IS NULL OR nullif(btrim(_e.ville), '') IS NULL THEN NULL ELSE btrim(regexp_replace(_e.adresse, '\s+', ' ', 'g')) || ', ' || btrim(_e.code_postal) || ' ' || btrim(_e.ville) END $$;
-- Ce qui empêche d'établir un contrat ou de l'envoyer, en mots simples.
CREATE FUNCTION public.rh_int_manques(_e public.employes) RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT coalesce(jsonb_agg(x.m ORDER BY x.o) FILTER (WHERE x.ko), '[]'::jsonb) FROM (VALUES (1, 'adresse', public.rh_int_adresse(_e) IS NULL), (2, 'date de naissance', _e.date_naissance IS NULL), (3, 'poste', nullif(btrim(_e.poste_principal), '') IS NULL),
    (4, 'taux horaire', coalesce(_e.taux_horaire_brut, 0) <= 0), (5, 'téléphone ou e-mail', nullif(btrim(coalesce(_e.telephone, '')), '') IS NULL AND nullif(btrim(coalesce(_e.mobile, '')), '') IS NULL AND nullif(btrim(coalesce(_e.email, '')), '') IS NULL)) x(o, m, ko) $$;
CREATE FUNCTION public.rh_int_personne(_e public.employes) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('employe_id', _e.id, 'nom', upper(_e.nom), 'prenom', _e.prenom, 'poste', nullif(btrim(_e.poste_principal), ''), 'cadre', _e.est_cadre, 'taux', trim_scale(_e.taux_horaire_brut), 'forfait', _e.forfait, 'matricule', _e.matricule_silae,
    'telephone', coalesce(nullif(btrim(_e.telephone), ''), nullif(btrim(_e.mobile), '')), 'email', nullif(btrim(_e.email), ''), 'manques', public.rh_int_manques(_e), 'statut', public.rh_int_statut_personne(_e)) $$;
CREATE FUNCTION public.rh_int_numero(_d date) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p text := 'C' || to_char(_d, 'YY') || '-'; n integer; BEGIN PERFORM pg_advisory_xact_lock(hashtext('rh_numero'));
  SELECT coalesce(max(substr(c.numero, 5)::integer), 0) + 1 INTO n FROM public.rh_contrats c WHERE c.numero ~ ('^' || p || '\d+$'); RETURN p || lpad(n::text, 4, '0'); END $$;
CREATE FUNCTION public.rh_int_dates(_d date) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT to_char(_d, 'DD/MM/YYYY') $$;
CREATE FUNCTION public.rh_int_nombre(_n numeric) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT replace(CASE WHEN _n = trunc(_n) THEN trunc(_n)::text ELSE to_char(_n, 'FM999990.00') END, '.', ',') $$;

-- Valeurs d'un contrat, puis texte du modèle rempli. « manques » : les valeurs que ce modèle demande et qui sont vides.
CREATE FUNCTION public.rh_int_valeurs(_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('numero', c.numero, 'salarie', upper(e.nom) || ' ' || e.prenom, 'adresse', public.rh_int_adresse(e), 'naissance', public.rh_int_dates(e.date_naissance), 'poste', nullif(btrim(c.poste), ''),
    'categorie', CASE WHEN c.cadre THEN 'Cadre' ELSE 'Non-cadre' END, 'classification', nullif(btrim(c.classification), ''), 'chantiers', coalesce(nullif(btrim(c.chantier_texte), ''), z.t), 'numero_objet', nullif(btrim(c.numero_objet), ''),
    'lieu', nullif(btrim(c.lieu), ''), 'debut', public.rh_int_dates(c.date_debut), 'fin', public.rh_int_dates(c.date_fin), 'taux', public.rh_int_nombre(c.taux), 'emission', public.rh_int_dates(coalesce(c.date_emission, public.heures_int_aujourdhui())),
    'duree_travail', CASE WHEN c.date_fin - c.date_debut < 6 THEN 'Elle s''entend sur la base de 7 heures par jour travaillé, dans la limite de 35 heures par semaine.' ELSE 'Elle s''entend sur la base d''une durée hebdomadaire de 35 heures.' END,
    'certification', nullif(public.rh_int_option('certification') #>> '{}', ''), 'mail_rh', nullif(public.rh_int_option('mail_rh') #>> '{}', ''),
    'contrat_initial', (SELECT i.numero || ' du ' || public.rh_int_dates(i.date_debut) || ' au ' || public.rh_int_dates(i.date_fin) FROM public.rh_contrats i WHERE i.id = c.avenant_de))
  FROM public.rh_contrats c JOIN public.employes e ON e.id = c.employe_id, LATERAL (SELECT string_agg(CASE WHEN strpos(a.nom, a.numero) = 1 THEN a.nom ELSE a.numero || ' ' || a.nom END, ', ' ORDER BY a.numero) AS t FROM public.rh_contrat_chantiers k JOIN public.affaires a ON a.id = k.affaire_id WHERE k.contrat_id = c.id) z
  WHERE c.id = _id $$;
CREATE FUNCTION public.rh_int_remplir(_id uuid, OUT texte text, OUT manques jsonb, OUT modele uuid) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v jsonb := public.rh_int_valeurs(_id); m record; k text;
BEGIN
  SELECT o.id, o.corps INTO m FROM public.rh_modeles o JOIN public.rh_contrats c ON c.genre = o.genre WHERE c.id = _id AND o.statut = 'actif';
  IF m.id IS NULL THEN RAISE EXCEPTION 'Aucun modèle actif pour ce document'; END IF;
  texte := m.corps; modele := m.id; manques := '[]';
  FOR k IN SELECT DISTINCT r[1] FROM regexp_matches(m.corps, '\{\{([a-z_]+)\}\}', 'g') r LOOP
    IF v->>k IS NULL THEN manques := manques || to_jsonb(CASE k WHEN 'numero_objet' THEN 'numéro d''objet' WHEN 'certification' THEN 'numéro de certification (Réglages)' WHEN 'taux' THEN 'taux horaire' WHEN 'naissance' THEN 'date de naissance' WHEN 'lieu' THEN 'lieu de travail' WHEN 'chantiers' THEN 'chantier' ELSE replace(k, '_', ' ') END); END IF;
    texte := replace(texte, '{{' || k || '}}', coalesce(v->>k, '………………'));
  END LOOP;
END $$;
