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
-- Les textes. « Contrat actuel » reprend les phrases du générateur Excel ; « Contrat proposé » est un brouillon à faire valider avant tout usage.
INSERT INTO public.rh_modeles (genre, nom, corps, statut, note, active_le) VALUES
('contrat', 'Contrat actuel (générateur Excel)', $modele$# CONTRAT DE TRAVAIL A DUREE DETERMINEE D'USAGE : TECHNICIEN DU SPECTACLE

Entre les soussignés :

SMART RESTRUCTURING / SET UP, 8, avenue du Président Salvador Allende, 94405 Vitry sur Seine Cedex, SIRET 95311689400015, NAF 9002Z, label n° 425 « Prestataire de service du spectacle vivant », Ci-après dénommé « l'employeur » d'une part,

et {{salarie}}, {{adresse}}, Ci-après dénommé « le salarié », d'autre part.

Le présent engagement constitue un contrat de travail à durée déterminée d’usage constant conclu dans le cadre des dispositions des articles L 1242-2, D. 1242-1 et D. 1243-1 du Code du Travail (Secteur d’activité dans lequel il est d’usage constant de ne pas recourir à des contrats à durée indéterminée à raison de la nature de l’activité exercée) et de l’accord interbranche du 12 octobre 1998. Il est régi par les dispositions de la Convention collective des entreprises techniques au service de la création et de l’évènement (brochure n° 3365), dont un exemplaire est tenu à sa disposition au siège de l’entreprise et peut par ailleurs être téléchargé notamment sur le site Légifrance.fr, et par son Règlement intérieur.

## Engagement et objet

Sous réserve de la présentation d'une attestation d'aptitude au travail à jour délivrée par le Centre Médical de la Bourse (26 rue Notre-Dame des Victoires - 75086 Paris Cedex 02) ou, à défaut, de la visite médicale d'embauche, l'employeur engage le Salarié en qualité de {{poste}} pour la fabrication du (des) décors de (des) l'émission(s) dénommé (s) à ce jour {{chantiers}}, catégorie {{categorie}}.

## Durée du contrat

Le contrat est conclu à durée déterminée pour une durée minimale d'1 jour.

Il prendra effet le {{debut}} et prendra fin le {{fin}}.

## Durée du travail

Elle s'entend sur la base d'une durée hebdomadaire de 35 heures. Il est précisé que le présent contrat ne peut avoir pour effet de porter la durée de travail du salarié au-delà des temps de travail maxima prévus à l’article 5 de la convention collective précitée.

## Rémunération

Le Salarié percevra une rémunération brute calculée sur la base de {{taux}} € de l'heure.

## Règlement intérieur

Le Salarié s’engage à se conformer au règlement intérieur de l’entreprise et aux instructions de la direction concernant les conditions d’exécution du travail. De même, il devra respecter les règlements intérieurs des établissements dans lesquels il sera amené à travailler pour le compte de l’employeur.

Le Salarié est informé que l'entreprise est équipée, pour des raisons de sécurité et protection de ses locaux et matériels, d'un dispositif de vidéosurveillance dont les enregistrements pourraient, le cas échéant, être utilisés dans le cadre d’une éventuelle procédure disciplinaire.

## Cotisations

L’employeur cotisera aux différents organismes sociaux dont la caisse de retraite AUDIENS - 74, rue Jean BLEUZEN 92170 Vanves et la caisse des congés spectacles.

## Modification du contrat

Le présent contrat peut être modifié par avenant, soumis à l’accord des deux parties.

Sauf dérogation expresse donnée par toute personne habilitée à représenter Set Up, la présente offre d’emploi sera considérée comme nulle et non avenue à défaut de réception par l’employeur, soit 1ex de son exemplaire signé par le salarié au plus tard 2 jours ouvrés avant la date de prise d’effet prévue, ou, si la présente offre a été effectuée dans ce délai, 2ex d’un mail du salarié adressé à {{mail_rh}} confirmant la bonne réception de la présente et son acceptation au plus tard la veille du jour prévu pour la prise d’effet du contrat.

Fait en deux exemplaires à Vitry sur Seine, le {{emission}}.

===

# CONDITIONS GÉNÉRALES D’ENGAGEMENT DU SALARIÉ

Le présent engagement constitue un contrat de travail à durée et objet déterminés dit d’usage. Il n’est donc en aucun cas renouvelable par tacite reconduction et cesse de plein droit au terme fixé pour son expiration sans préavis ni indemnité. Une déclaration unique d’embauche sera effectuée en temps utile auprès de l’URSSAF de Créteil, 3 rue des Archives 94046 CRETEIL CEDEX, sur laquelle le Salarié pourra exercer le droit d'accès et de rectification que lui confère la Loi du 6 janvier 1978.

Le Salarié est tenu de se conformer strictement aux instructions de la Société ou de ses représentants en ce qui concerne le lieu, l’horaire, le programme et les conditions de travail. Compte tenu du contexte professionnel particulier du secteur d’activité de la Société et des impératifs de ponctualité liés notamment au tournage, toute absence injustifiée ou retard significatif pourra être constitutif d’une faute grave, pouvant engendrer la rupture anticipée du présent contrat. En cas de maladie, le Salarié doit prévenir immédiatement le service du personnel par téléphone ou à défaut de toute personne habilitée puis produire un certificat médical dans les 48 heures. A défaut, l’absence sera considérée comme injustifiée. La société se réserve le droit de faire effectuer un contrôle médical.

Le Salarié déclare connaître le règlement intérieur en vigueur dans la Société et s’engage à en respecter les clauses.

Le Salarié déclare qu’il est et restera libre de tout engagement, soit à l’égard de la Société, soit à l’égard de tiers, qui serait incompatible avec l’accomplissement des obligations résultant du présent contrat.

Le Salarié reconnaît avoir été informé qu’il n’a et ne doit effectuer aucune heure supplémentaire sans avoir obtenu l’accord préalable et écrit de la Société ou d’un de ses représentants, sauf circonstance exceptionnelle, et que toute heure supplémentaire le cas échéant effectuée devra être immédiatement déclarée et compensée. Le Salarié ayant plusieurs employeurs s’oblige à respecter les durées maximales de travail et de repos quotidiens et hebdomadaires.

Sauf autorisation préalable de la Société, le Salarié ne peut utiliser ou laisser utiliser à des fins de publicité personnelle ou commerciale sa collaboration avec la Société.

Le Salarié reconnaît que la prestation qui lui est demandée ne comporte aucune activité de création ouvrant droit à un quelconque droit d’auteur et reconnaît à la Société tous droits de propriété sur le résultat de sa prestation emportant, sans limitation de durée et pour tout pays et notamment tout droit de cession, fixation, reproduction, représentation, diffusion, exploitation commerciale ou non, par tous les moyens et procédés connus ou inconnus à ce jour. Il garantit que les travaux ou prestations effectués par lui ne porteront atteinte en aucune manière à de quelconques droits privatifs détenus par des tiers et notamment aux droits des auteurs des œuvres protégées.

Le Salarié s'engage formellement à observer la discrétion la plus stricte sur tous documents et informations se rapportant aux moyens, activités ou partenaires de la Société (notamment croquis, dessins projets, notes, maquettes ou enregistrements), en intégralité ou en extraits, auxquels il aura accès à l'occasion ou dans le cadre de ses fonctions, ce tant pendant l’exécution du présent contrat qu’après sa cessation.

Le Salarié s'engage à restituer à la Société dès que la demande lui en sera faite et au plus tard spontanément le jour de la cessation de ses fonctions dans la Société, quelle qu’en soit la cause, tout bien ou matériel mis à sa disposition par la Société, ainsi que tout document écrit ou enregistré contenant des informations confidentielles telles que définies ci-dessus, et à n’en conserver aucune copie ou enregistrement sur quelque support que ce soit.

## Affiliations

- AUDIENS – 74 rue Bleuzen, 92177 Vanves. Cedex – Caisse de retraite complémentaire (cadre et non cadre) et de Prévoyance (cadre)
- LES CONGES SPECTACLES – 7 rue du Helder, 75440 PARIS Cedex 09
- CMB - 26 rue Notre-Dame des Victoires - 75086 Paris Cedex 02

La périodicité du paiement des salaires est mensuelle.

Le présent contrat est conclu, sous réserve que le Salarié :

- Remplisse une fiche de renseignements, si cette formalité n’a jamais été accomplie ou en cas de changement de situation ;
- Soit en possession des autorisations professionnelles nécessaires à l’exercice de son emploi et les communique à son employeur sur simple demande ;
- Soit en possession d’une carte de contrôle médical à jour et ne comportant aucune opposition de la médecine du travail. En sus, si la Société jugeait nécessaire de prendre une assurance complémentaire à son bénéfice ou à celui du Salarié, ce dernier s’engage à se prêter à tous les examens médicaux éventuellement exigés par les compagnies d’assurances ;
- Soit en règle vis-à-vis des différents organismes sociaux auxquels il est tenu d’adhérer du fait de sa profession. Une information incomplète ou inexacte serait de nature à justifier la rupture anticipée du présent contrat.
- En cas d’utilisation d’un véhicule personnel, ait souscrit une assurance permettant l’utilisation de son véhicule personnel à des fins professionnelles.

## Hygiène et sécurité

Le Salarié s’engage à respecter l’ensemble des règles d’hygiène et de sécurité et notamment à porter les équipements de sécurité requis selon sa mission tenus à sa disposition (lunettes de protection, chaussures, protections d'oreille, masques anti-poussières, etc.) et à ne pas porter atteinte ou désactiver les systèmes de protection : il ne pourra utiliser des équipements personnels que pour autant que ceux-ci sont homologués et en bon état. L'utilisation de téléphones portables et/ou le port de casques musicaux sont interdits durant les heures de travail en raison des conséquences dangereuses (isolement sonore, perte d’attention, perte d’équilibre…) qu'ils peuvent engendrer pour le Salarié lui-même et/ou d’autres personnels.

Conformément au Code du travail, à la loi Évin et au Règlement intérieur, fumer est strictement interdit dans les locaux de l'entreprise ainsi que dans ceux des clients de la Société. L’introduction d’alcool ou de substances illicites est pareillement interdite.

Toute violation ou refus de se conformer aux règles précitées et à toutes autres directives émanant d’un responsable de la Société pourra entrainer la rupture anticipée du contrat pour faute grave.

1. Dans le cadre de la gestion de la crise sanitaire du COVID-19 (ex 2019-nCoV) la Société a mis en place un ensemble de mesures pour protéger la santé de chaque personne intervenant sur le tournage des émissions conformément aux recommandations gouvernementales.

L’ensemble des mesures mises en place par la Société seront rappelées sur place, y compris par voie d’affichage approprié le cas échéant.

2. Compte tenu du contexte sanitaire actuel, j’ai donc pleinement conscience que certaines mesures d’hygiène, de prévention et de protection sont requises afin de préserver la santé de chacun et déclare :
- Avoir été informé(e) des mesures mises en place à cet effet par la Société et obtenu toutes précisions souhaitées sur celles-ci ;
- Avoir été informé(e) et sensibilisé(e) de la nécessité de respecter strictement les gestes barrières et toutes les mesures d’hygiène, de prévention et de protection décidées par la Société dans le cadre de l’Émission ;
- Ne pas ressentir et ne pas avoir ressenti au cours des 15 (quinze) jours précédents aucun des symptômes du COVID-19 tels qu’ils ressortent du test proposé sur le site https://maladiecoronavirus.fr/ ou via le service Allo COVID – assistant vocal – au 0806 800 540
- M’engager, en cas de suspicion d’infection, à me rendre chez mon médecin traitant et/ou à effectuer un test et à prévenir la Société en cas de contamination avérée ;
- Ne pas avoir été, à ma connaissance, en contact avec une personne atteinte du COVID-19 ou en présentant les symptômes.$modele$, 'actif', 'Phrases du générateur Excel, avec les blancs à remplir.', now()),
('contrat', 'Contrat proposé 2027, à valider', $modele$# CONTRAT DE TRAVAIL À DURÉE DÉTERMINÉE D’USAGE : TECHNICIEN DU SPECTACLE

Contrat n° {{numero}}

Entre les soussignés :

SMART RESTRUCTURING / SET UP, 8, avenue du Président Salvador Allende, 94405 Vitry sur Seine Cedex, SIRET 95311689400015, NAF 9002Z, label n° 425 « Prestataire de service du spectacle vivant », certification professionnelle n° {{certification}}, Ci-après dénommé « l'employeur » d'une part,

et {{salarie}}, demeurant {{adresse}}, Ci-après dénommé « le salarié », d'autre part.

Le présent engagement est un contrat à durée déterminée d’usage, conclu en application du 3° de l’article L. 1242-2 et de l’article D. 1242-1 du Code du travail. Il est régi par la convention collective nationale des entreprises au service de la création et de l’événement du 27 juin 2024 (IDCC 3252) et par son annexe sectorielle, consultables au siège et sur Légifrance, et par le règlement intérieur de l’entreprise.

## Engagement et objet

L’employeur engage le Salarié en qualité de {{poste}}, catégorie {{categorie}}, classification {{classification}}, pour la fabrication, le montage ou le démontage des décors de : {{chantiers}} (numéro d’objet {{numero_objet}}). Le recours au contrat d’usage est justifié par le caractère temporaire de cet objet. L’engagement est pris sous réserve des formalités de médecine du travail auprès du Centre Médical de la Bourse, 26 rue Notre-Dame des Victoires, 75086 Paris Cedex 02.

## Durée du contrat

Il prend effet le {{debut}} et prend fin le {{fin}}. Il ne comporte pas de période d’essai.

## Lieu et durée du travail

Lieu de travail : {{lieu}}.

{{duree_travail}} Le contrat ne peut avoir pour effet de porter la durée du travail au-delà des maxima prévus par la convention collective.

## Rémunération

Le Salarié perçoit une rémunération brute de {{taux}} € de l’heure travaillée. Les majorations pour heures supplémentaires, nuit et jours fériés s’appliquent selon la convention collective. Les congés payés sont versés par la caisse Les Congés Spectacles.

## Règlement intérieur

Le Salarié s’engage à se conformer au règlement intérieur de l’entreprise et aux instructions de la direction concernant les conditions d’exécution du travail. De même, il devra respecter les règlements intérieurs des établissements dans lesquels il sera amené à travailler pour le compte de l’employeur.

Le Salarié est informé que l'entreprise est équipée, pour des raisons de sécurité et protection de ses locaux et matériels, d'un dispositif de vidéosurveillance dont les enregistrements pourraient, le cas échéant, être utilisés dans le cadre d’une éventuelle procédure disciplinaire.

## Cotisations

Retraite complémentaire et prévoyance : AUDIENS, 74 rue Jean Bleuzen, 92170 Vanves. Congés : Les Congés Spectacles, 7 rue du Helder, 75440 Paris Cedex 09.

## Modification du contrat

Le présent contrat peut être modifié par avenant, soumis à l’accord des deux parties.

Le Salarié confirme son accord en signant le présent contrat, au plus tard deux jours ouvrés avant la prise d’effet quand il lui a été remis assez tôt, et dans tous les cas dans les deux jours ouvrables qui suivent l’embauche.

Fait à Vitry sur Seine, le {{emission}}, un exemplaire pour chaque partie.

===

# CONDITIONS GÉNÉRALES D’ENGAGEMENT DU SALARIÉ

Le présent engagement constitue un contrat de travail à durée et objet déterminés dit d’usage. Il n’est donc en aucun cas renouvelable par tacite reconduction et cesse de plein droit au terme fixé pour son expiration sans préavis ni indemnité. La déclaration préalable à l’embauche est faite auprès de l’URSSAF avant la prise de poste. Le Salarié dispose d’un droit d’accès et de rectification sur les données qui le concernent, auprès de {{mail_rh}}.

Le Salarié est tenu de se conformer strictement aux instructions de la Société ou de ses représentants en ce qui concerne le lieu, l’horaire, le programme et les conditions de travail. Compte tenu du contexte professionnel particulier du secteur d’activité de la Société et des impératifs de ponctualité liés notamment au tournage, toute absence injustifiée ou retard significatif pourra être constitutif d’une faute grave, pouvant engendrer la rupture anticipée du présent contrat. En cas de maladie, le Salarié doit prévenir immédiatement le service du personnel par téléphone ou à défaut de toute personne habilitée puis produire un certificat médical dans les 48 heures. A défaut, l’absence sera considérée comme injustifiée. La société se réserve le droit de faire effectuer un contrôle médical.

Le Salarié déclare connaître le règlement intérieur en vigueur dans la Société et s’engage à en respecter les clauses.

Le Salarié déclare qu’il est et restera libre de tout engagement, soit à l’égard de la Société, soit à l’égard de tiers, qui serait incompatible avec l’accomplissement des obligations résultant du présent contrat.

Le Salarié reconnaît avoir été informé qu’il n’a et ne doit effectuer aucune heure supplémentaire sans avoir obtenu l’accord préalable et écrit de la Société ou d’un de ses représentants, sauf circonstance exceptionnelle, et que toute heure supplémentaire le cas échéant effectuée devra être immédiatement déclarée et compensée. Le Salarié ayant plusieurs employeurs s’oblige à respecter les durées maximales de travail et de repos quotidiens et hebdomadaires.

Sauf autorisation préalable de la Société, le Salarié ne peut utiliser ou laisser utiliser à des fins de publicité personnelle ou commerciale sa collaboration avec la Société.

Le Salarié reconnaît que la prestation qui lui est demandée ne comporte aucune activité de création ouvrant droit à un quelconque droit d’auteur et reconnaît à la Société tous droits de propriété sur le résultat de sa prestation emportant, sans limitation de durée et pour tout pays et notamment tout droit de cession, fixation, reproduction, représentation, diffusion, exploitation commerciale ou non, par tous les moyens et procédés connus ou inconnus à ce jour. Il garantit que les travaux ou prestations effectués par lui ne porteront atteinte en aucune manière à de quelconques droits privatifs détenus par des tiers et notamment aux droits des auteurs des œuvres protégées.

Le Salarié s'engage formellement à observer la discrétion la plus stricte sur tous documents et informations se rapportant aux moyens, activités ou partenaires de la Société (notamment croquis, dessins projets, notes, maquettes ou enregistrements), en intégralité ou en extraits, auxquels il aura accès à l'occasion ou dans le cadre de ses fonctions, ce tant pendant l’exécution du présent contrat qu’après sa cessation.

Le Salarié s'engage à restituer à la Société dès que la demande lui en sera faite et au plus tard spontanément le jour de la cessation de ses fonctions dans la Société, quelle qu’en soit la cause, tout bien ou matériel mis à sa disposition par la Société, ainsi que tout document écrit ou enregistré contenant des informations confidentielles telles que définies ci-dessus, et à n’en conserver aucune copie ou enregistrement sur quelque support que ce soit.

La périodicité du paiement des salaires est mensuelle.

Le présent contrat est conclu, sous réserve que le Salarié :

- Remplisse une fiche de renseignements, si cette formalité n’a jamais été accomplie ou en cas de changement de situation ;
- Soit en possession des autorisations professionnelles nécessaires à l’exercice de son emploi et les communique à son employeur sur simple demande ;
- Soit en possession d’une carte de contrôle médical à jour et ne comportant aucune opposition de la médecine du travail. En sus, si la Société jugeait nécessaire de prendre une assurance complémentaire à son bénéfice ou à celui du Salarié, ce dernier s’engage à se prêter à tous les examens médicaux éventuellement exigés par les compagnies d’assurances ;
- Soit en règle vis-à-vis des différents organismes sociaux auxquels il est tenu d’adhérer du fait de sa profession. Une information incomplète ou inexacte serait de nature à justifier la rupture anticipée du présent contrat.
- En cas d’utilisation d’un véhicule personnel, ait souscrit une assurance permettant l’utilisation de son véhicule personnel à des fins professionnelles.

## Hygiène et sécurité

Le Salarié s’engage à respecter l’ensemble des règles d’hygiène et de sécurité et notamment à porter les équipements de sécurité requis selon sa mission tenus à sa disposition (lunettes de protection, chaussures, protections d'oreille, masques anti-poussières, etc.) et à ne pas porter atteinte ou désactiver les systèmes de protection : il ne pourra utiliser des équipements personnels que pour autant que ceux-ci sont homologués et en bon état. L'utilisation de téléphones portables et/ou le port de casques musicaux sont interdits durant les heures de travail en raison des conséquences dangereuses (isolement sonore, perte d’attention, perte d’équilibre…) qu'ils peuvent engendrer pour le Salarié lui-même et/ou d’autres personnels.

Conformément au Code du travail, à la loi Évin et au Règlement intérieur, fumer est strictement interdit dans les locaux de l'entreprise ainsi que dans ceux des clients de la Société. L’introduction d’alcool ou de substances illicites est pareillement interdite.

Toute violation ou refus de se conformer aux règles précitées et à toutes autres directives émanant d’un responsable de la Société pourra entrainer la rupture anticipée du contrat pour faute grave.

Le Salarié respecte les consignes sanitaires en vigueur sur les sites où il travaille.$modele$, 'brouillon', 'À faire valider par la RH ou un conseil. Corrige la convention citée (IDCC 3252 au lieu de l''ancienne), ajoute la certification, le numéro d''objet, la classification et le lieu, retire les clauses Covid.', NULL),
('avenant', 'Avenant, à valider', $modele$# AVENANT AU CONTRAT DE TRAVAIL À DURÉE DÉTERMINÉE D’USAGE

Avenant n° {{numero}} au contrat {{contrat_initial}}

SMART RESTRUCTURING / SET UP, 8, avenue du Président Salvador Allende, 94405 Vitry sur Seine Cedex, SIRET 95311689400015, NAF 9002Z, label n° 425 « Prestataire de service du spectacle vivant », Ci-après dénommé « l'employeur » d'une part,

et {{salarie}}, {{adresse}}, Ci-après dénommé « le salarié », d'autre part.

## Objet de l’avenant

Les parties conviennent de modifier le contrat cité ci-dessus. Le Salarié est engagé en qualité de {{poste}}, catégorie {{categorie}}, pour : {{chantiers}}.

## Durée

Le contrat, ainsi modifié, court du {{debut}} au {{fin}}.

## Rémunération

La rémunération brute est de {{taux}} € de l’heure.

Les autres clauses du contrat sont inchangées.

Fait en deux exemplaires à Vitry sur Seine, le {{emission}}.$modele$, 'brouillon', 'Texte court écrit pour l''outil : à faire valider, puis à activer, avant le premier usage.', NULL);
-- RH, partie 3 : du planning au contrat, puis à la signature.
CREATE FUNCTION public.rh_int_contrat(_c public.rh_contrats) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('id', _c.id, 'numero', _c.numero, 'genre', _c.genre, 'statut', public.rh_int_statut(_c), 'personne', public.rh_int_personne(e), 'du', _c.date_debut, 'au', _c.date_fin, 'poste', _c.poste, 'cadre', _c.cadre, 'classification', _c.classification,
    'taux', trim_scale(_c.taux), 'forfait', _c.forfait, 'numero_objet', _c.numero_objet, 'lieu', _c.lieu, 'chantier_texte', _c.chantier_texte, 'source', _c.source, 'mode', _c.mode,
    'chantiers', public.rh_int_chantiers(ARRAY(SELECT k.affaire_id FROM public.rh_contrat_chantiers k WHERE k.contrat_id = _c.id)),
    'fige_le', _c.fige_le, 'emission', _c.date_emission, 'envoye_le', _c.envoye_le, 'ouvert_le', _c.ouvert_le, 'relances', _c.relances, 'relance_le', _c.relance_le, 'signe_salarie_le', _c.signe_salarie_le, 'signe_employeur_le', _c.signe_employeur_le,
    'refus_le', _c.refus_le, 'refus_mot', _c.refus_mot, 'fichier', _c.fichier_signe, 'dpae_le', _c.dpae_le, 'dpae_ref', _c.dpae_ref, 'annule_le', _c.annule_le, 'annule_motif', _c.annule_motif, 'note', _c.note, 'avenant_de', _c.avenant_de, 'cree_le', _c.cree_le)
  FROM public.employes e WHERE e.id = _c.employe_id $$;

-- Ce que le planning demande et qu'aucun contrat ne couvre. Calculé à chaque lecture : une personne posée au planning apparaît tout de suite, déjà remplie ; un planning qui bouge change la proposition.
CREATE FUNCTION public.rh_int_propositions(_du date, _au date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui(); v_coupe boolean := coalesce((public.rh_int_option('coupe_mois'))::text::boolean, true); r jsonb; v_limite date := public.rh_int_ouvres_apres(v_auj, 2);
BEGIN
  WITH j AS MATERIALIZED (SELECT x.employe_id, x.jour, array_agg(DISTINCT x.affaire_id) FILTER (WHERE x.affaire_id IS NOT NULL) AS aff FROM public.rh_int_journees(_du, _au) x JOIN public.employes e ON e.id = x.employe_id WHERE public.rh_int_statut_personne(e) = 'intermittent' GROUP BY 1, 2),
  c AS MATERIALIZED (SELECT c.*, public.rh_int_statut(c) AS st FROM public.rh_contrats c WHERE c.annule_le IS NULL AND c.remplace_par IS NULL AND c.refus_le IS NULL AND c.date_fin >= _du AND c.date_debut <= _au),
  k AS (SELECT j.*, (SELECT c.id FROM c WHERE c.employe_id = j.employe_id AND j.jour BETWEEN c.date_debut AND c.date_fin ORDER BY c.date_debut LIMIT 1) AS contrat FROM j
    WHERE NOT EXISTS (SELECT 1 FROM public.rh_ecartes z WHERE z.employe_id = j.employe_id AND z.retire_le IS NULL AND j.jour BETWEEN z.date_debut AND z.date_fin)),
  -- une coupure : plus de trois jours ouvrés, un changement de mois (réglable), ou une journée déjà sous contrat entre les deux
  o AS (SELECT k.*, lag(k.jour) OVER w AS avant, lag(k.contrat) OVER w AS contrat_avant FROM k WINDOW w AS (PARTITION BY k.employe_id ORDER BY k.jour)),
  g AS (SELECT o.*, sum(CASE WHEN o.avant IS NULL OR o.contrat IS DISTINCT FROM o.contrat_avant OR public.rh_int_ecart(o.avant, o.jour) > 3 OR (v_coupe AND date_trunc('month', o.avant) <> date_trunc('month', o.jour)) THEN 1 ELSE 0 END) OVER (PARTITION BY o.employe_id ORDER BY o.jour) AS n FROM o),
  t AS (SELECT g.employe_id, g.n, g.contrat, min(g.jour) AS du, max(g.jour) AS au, count(*)::int AS jours, (SELECT array_agg(DISTINCT u) FROM g g2, unnest(g2.aff) u WHERE g2.employe_id = g.employe_id AND g2.n = g.n) AS aff FROM g GROUP BY 1, 2, 3),
  -- journées sans contrat : un brouillon tout proche s'allonge, sinon un nouveau contrat
  sans AS (SELECT t.*, (SELECT c.id FROM c WHERE c.employe_id = t.employe_id AND c.st = 'brouillon' AND (NOT v_coupe OR date_trunc('month', c.date_debut) = date_trunc('month', t.du))
      AND (CASE WHEN c.date_fin < t.du THEN public.rh_int_ecart(c.date_fin, t.du) WHEN c.date_debut > t.au THEN public.rh_int_ecart(t.au, c.date_debut) ELSE 0 END) <= 3
      AND NOT EXISTS (SELECT 1 FROM c c2 WHERE c2.employe_id = t.employe_id AND c2.id <> c.id AND c2.date_debut <= greatest(c.date_fin, t.au) AND c2.date_fin >= least(c.date_debut, t.du)) ORDER BY c.date_debut LIMIT 1) AS proche FROM t WHERE t.contrat IS NULL),
  oublis AS (SELECT t.contrat, t.employe_id, min(t.du) AS du, max(t.au) AS au, sum(t.jours)::int AS jours, array_agg(DISTINCT u) AS aff FROM t, unnest(t.aff) u JOIN LATERAL (SELECT 1) q ON true
      WHERE t.contrat IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.rh_contrat_chantiers h WHERE h.contrat_id = t.contrat AND h.affaire_id = u) AND EXISTS (SELECT 1 FROM c WHERE c.id = t.contrat AND c.st <> 'reprise') GROUP BY 1, 2),
  s AS (
    SELECT 'creer' AS genre, s.employe_id, NULL::uuid AS contrat, s.du, s.au, s.jours, s.aff FROM sans s WHERE s.proche IS NULL
    UNION ALL SELECT 'allonger', s.employe_id, s.proche, least(min(s.du), c.date_debut), greatest(max(s.au), c.date_fin), sum(s.jours)::int, (SELECT array_agg(DISTINCT u) FROM sans s2, unnest(s2.aff) u WHERE s2.proche = s.proche) FROM sans s JOIN c ON c.id = s.proche GROUP BY s.employe_id, s.proche, c.date_debut, c.date_fin
    UNION ALL SELECT 'chantier', o.employe_id, o.contrat, o.du, o.au, o.jours, o.aff FROM oublis o WHERE NOT EXISTS (SELECT 1 FROM sans z WHERE z.proche = o.contrat)
    UNION ALL SELECT 'inutile', c.employe_id, c.id, c.date_debut, c.date_fin, 0, NULL FROM c WHERE c.source = 'planning' AND c.date_debut > v_auj AND c.date_debut >= _du AND c.date_fin <= _au AND NOT EXISTS (SELECT 1 FROM j WHERE j.employe_id = c.employe_id AND j.jour BETWEEN c.date_debut AND c.date_fin)
    UNION ALL SELECT 'raccourcir', c.employe_id, c.id, q.du, q.au, q.n, NULL FROM c, LATERAL (SELECT min(j.jour) AS du, max(j.jour) AS au, count(*)::int AS n FROM j WHERE j.employe_id = c.employe_id AND j.jour BETWEEN c.date_debut AND c.date_fin) q
      WHERE c.source = 'planning' AND c.st = 'brouillon' AND c.date_debut >= _du AND c.date_fin <= _au AND q.n > 0 AND (q.du > c.date_debut OR q.au < c.date_fin) AND NOT EXISTS (SELECT 1 FROM sans z WHERE z.proche = c.id))
  SELECT coalesce(jsonb_agg(jsonb_build_object('genre', s.genre, 'personne', public.rh_int_personne(e), 'contrat_id', s.contrat, 'contrat', c.numero, 'contrat_statut', c.st, 'contrat_du', c.date_debut, 'contrat_au', c.date_fin, 'du', s.du, 'au', s.au, 'jours', s.jours, 'chantiers', public.rh_int_chantiers(s.aff),
      'urgence', CASE WHEN s.genre IN ('inutile','raccourcir') THEN 'normal' WHEN s.du <= v_auj THEN 'retard' WHEN s.du <= v_limite THEN 'urgent' ELSE 'normal' END) ORDER BY s.du, e.nom, e.prenom), '[]'::jsonb) INTO r
  FROM s JOIN public.employes e ON e.id = s.employe_id LEFT JOIN c ON c.id = s.contrat;
  RETURN r;
END $$;

CREATE FUNCTION public.rh_contrats_lire(_du date, _au date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
BEGIN
  PERFORM public.rh_int_garde(); IF _du IS NULL OR _au IS NULL OR _au < _du OR _au - _du > 400 THEN RAISE EXCEPTION 'Période invalide'; END IF;
  RETURN jsonb_build_object('du', _du, 'au', _au, 'aujourdhui', public.heures_int_aujourdhui(), 'signataire', public.rh_int_signataire(), 'signature_lien', public.rh_int_option('signature_lien') #>> '{}', 'delai', (public.rh_int_option('delai_signature'))::text::int,
    'a_faire', public.rh_int_propositions(_du, _au),
    'contrats', (SELECT coalesce(jsonb_agg(public.rh_int_contrat(c) ORDER BY c.date_debut DESC, c.numero DESC), '[]'::jsonb) FROM public.rh_contrats c WHERE c.date_fin >= _du AND c.date_debut <= _au),
    'demandes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'personne', public.rh_int_personne(e), 'du', d.date_debut, 'au', d.date_fin, 'chantiers', public.rh_int_chantiers(d.chantiers), 'mot', d.mot, 'par', public.heures_int_nom(d.demande_par), 'le', d.demande_le) ORDER BY d.date_debut), '[]'::jsonb) FROM public.rh_demandes d JOIN public.employes e ON e.id = d.employe_id WHERE d.statut = 'a_traiter'));
END $$;
CREATE FUNCTION public.rh_contrat_lire(_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats; r record; x jsonb;
BEGIN
  PERFORM public.rh_int_garde(); SELECT * INTO c FROM public.rh_contrats WHERE id = _id; IF c.id IS NULL THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  x := public.rh_int_contrat(c);
  IF c.texte IS NULL AND c.source <> 'reprise' THEN SELECT * INTO r FROM public.rh_int_remplir(_id); x := x || jsonb_build_object('texte', r.texte, 'manques', r.manques); ELSE x := x || jsonb_build_object('texte', c.texte, 'manques', '[]'::jsonb); END IF;
  RETURN x || jsonb_build_object('empreinte', c.empreinte, 'signature_salarie', c.signature_salarie, 'signature_employeur', c.signature_employeur, 'signe_salarie_ip', c.signe_salarie_ip, 'signe_salarie_appareil', c.signe_salarie_appareil, 'signe_employeur_nom', public.heures_int_nom(c.signe_employeur_par), 'mention_employeur', CASE WHEN c.signe_employeur_le IS NULL THEN public.rh_int_option('mention_signataire') #>> '{}' ELSE c.mention_employeur END, 'naissance', (SELECT e.date_naissance FROM public.employes e WHERE e.id = c.employe_id),
    'journal', (SELECT coalesce(jsonb_agg(jsonb_build_object('le', j.le, 'par', public.heures_int_nom(j.par), 'action', j.action, 'detail', j.detail) ORDER BY j.id), '[]'::jsonb) FROM public.rh_journal j WHERE j.contrat_id = _id));
END $$;

CREATE FUNCTION public.rh_int_chevauche(_employe uuid, _du date, _au date, _sauf uuid[]) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n text; BEGIN
  SELECT c.numero || ' (' || public.rh_int_dates(c.date_debut) || ' au ' || public.rh_int_dates(c.date_fin) || ')' INTO n FROM public.rh_contrats c WHERE c.employe_id = _employe AND c.annule_le IS NULL AND c.remplace_par IS NULL AND c.refus_le IS NULL AND NOT (c.id = ANY (coalesce(_sauf, '{}'))) AND c.date_debut <= _au AND c.date_fin >= _du LIMIT 1;
  IF n IS NOT NULL THEN RAISE EXCEPTION '% : ces dates chevauchent le contrat %', (SELECT e.prenom || ' ' || e.nom FROM public.employes e WHERE e.id = _employe), n; END IF; END $$;
-- Prépare un ou plusieurs contrats, en brouillon, à partir de la fiche. [{employe_id, du, au, chantiers:[uuid], source?, demande_id?}] : tout ou rien.
CREATE FUNCTION public.rh_contrats_preparer(_lignes jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE x jsonb; e public.employes; v_id uuid; v_ids uuid[] := '{}'; du date; au date; ch uuid[]; v_lieu text;
BEGIN
  PERFORM public.rh_int_garde(); IF jsonb_typeof(_lignes) IS DISTINCT FROM 'array' OR jsonb_array_length(_lignes) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Entre 1 et 100 contrats à la fois'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(_lignes) LOOP
    SELECT * INTO e FROM public.employes WHERE id = (x->>'employe_id')::uuid AND fusionne_dans IS NULL FOR UPDATE; IF e.id IS NULL THEN RAISE EXCEPTION 'Personne introuvable'; END IF;
    du := (x->>'du')::date; au := (x->>'au')::date; IF du IS NULL OR au IS NULL OR au < du THEN RAISE EXCEPTION '% % : dates invalides', e.prenom, e.nom; END IF;
    PERFORM public.rh_int_chevauche(e.id, du, au, NULL);
    SELECT coalesce(array_agg(DISTINCT a.id), '{}') INTO ch FROM jsonb_array_elements_text(coalesce(x->'chantiers', '[]')) t JOIN public.affaires a ON a.id = t::uuid;
    SELECT CASE WHEN count(*) FILTER (WHERE q.lieu = 'terrain') > 0 THEN (SELECT string_agg(DISTINCT nullif(btrim(a.lieu), ''), ', ') FROM public.affaires a WHERE a.id = ANY (ch)) END INTO v_lieu FROM public.heures_int_prevu(du, au, e.id) q WHERE q.code IS NULL;
    INSERT INTO public.rh_contrats (numero, employe_id, date_debut, date_fin, poste, cadre, taux, forfait, lieu, source, modele_id, cree_par)
      VALUES (public.rh_int_numero(du), e.id, du, au, nullif(btrim(e.poste_principal), ''), e.est_cadre, nullif(e.taux_horaire_brut, 0), e.forfait, coalesce('Atelier de Vitry sur Seine et ' || v_lieu, 'Atelier de Vitry sur Seine et lieux de montage des chantiers cités'), coalesce(nullif(x->>'source', ''), 'main'), NULL, auth.uid()) RETURNING id INTO v_id;
    INSERT INTO public.rh_contrat_chantiers SELECT v_id, u FROM unnest(ch) u;
    IF x->>'demande_id' IS NOT NULL THEN UPDATE public.rh_demandes SET statut = 'faite', contrat_id = v_id, traite_le = now(), traite_par = auth.uid() WHERE id = (x->>'demande_id')::uuid AND statut = 'a_traiter'; END IF;
    PERFORM public.rh_int_noter('prepare', v_id, e.id, jsonb_build_object('source', coalesce(x->>'source', 'main'))); v_ids := v_ids || v_id;
  END LOOP;
  RETURN jsonb_build_object('ids', to_jsonb(v_ids), 'nombre', cardinality(v_ids));
END $$;
-- Corrige un brouillon. Un contrat figé, envoyé ou signé ne se corrige pas : on le rouvre (non signé) ou on fait un avenant (signé).
CREATE FUNCTION public.rh_contrat_modifier(_id uuid, _champs jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats; du date; au date; k text;
BEGIN
  PERFORM public.rh_int_garde(); SELECT * INTO c FROM public.rh_contrats WHERE id = _id FOR UPDATE; IF c.id IS NULL THEN RAISE EXCEPTION 'Contrat introuvable'; END IF;
  FOR k IN SELECT jsonb_object_keys(_champs) LOOP IF k NOT IN ('du','au','poste','cadre','classification','taux','forfait','numero_objet','lieu','chantier_texte','chantiers','note') THEN RAISE EXCEPTION 'Champ inconnu : %', k; END IF; END LOOP;
  IF public.rh_int_statut(c) <> 'brouillon' AND EXISTS (SELECT 1 FROM jsonb_object_keys(_champs) q WHERE q <> 'note') THEN RAISE EXCEPTION 'Ce contrat est figé : rouvrez-le, ou faites un avenant s''il est signé'; END IF;
  du := coalesce((_champs->>'du')::date, c.date_debut); au := coalesce((_champs->>'au')::date, c.date_fin); IF au < du THEN RAISE EXCEPTION 'La fin est avant le début'; END IF;
  IF (du, au) IS DISTINCT FROM (c.date_debut, c.date_fin) THEN PERFORM public.rh_int_chevauche(c.employe_id, du, au, ARRAY[_id, c.avenant_de]); END IF;
  UPDATE public.rh_contrats SET date_debut = du, date_fin = au, poste = CASE WHEN _champs ? 'poste' THEN nullif(btrim(_champs->>'poste'), '') ELSE poste END, cadre = coalesce((_champs->>'cadre')::boolean, cadre), classification = CASE WHEN _champs ? 'classification' THEN nullif(btrim(_champs->>'classification'), '') ELSE classification END,
    taux = CASE WHEN _champs ? 'taux' THEN (_champs->>'taux')::numeric ELSE taux END, forfait = coalesce((_champs->>'forfait')::boolean, forfait), numero_objet = CASE WHEN _champs ? 'numero_objet' THEN nullif(btrim(_champs->>'numero_objet'), '') ELSE numero_objet END,
    lieu = CASE WHEN _champs ? 'lieu' THEN nullif(btrim(_champs->>'lieu'), '') ELSE lieu END, chantier_texte = CASE WHEN _champs ? 'chantier_texte' THEN nullif(btrim(_champs->>'chantier_texte'), '') ELSE chantier_texte END, note = CASE WHEN _champs ? 'note' THEN nullif(btrim(_champs->>'note'), '') ELSE note END, maj_le = now() WHERE id = _id;
  IF _champs ? 'chantiers' THEN DELETE FROM public.rh_contrat_chantiers WHERE contrat_id = _id; INSERT INTO public.rh_contrat_chantiers SELECT DISTINCT _id, a.id FROM jsonb_array_elements_text(_champs->'chantiers') t JOIN public.affaires a ON a.id = t::uuid; END IF;
  -- Le journal dit quels champs ont changé, jamais les valeurs.
  PERFORM public.rh_int_noter('modifie', _id, c.employe_id, jsonb_build_object('champs', (SELECT jsonb_agg(q) FROM jsonb_object_keys(_champs) q)));
  RETURN public.rh_contrat_lire(_id);
END $$;
-- Applique une proposition à un contrat existant : ajuster un brouillon, ou annuler un contrat sans jour prévu.
CREATE FUNCTION public.rh_contrat_ajuster(_id uuid, _du date, _au date, _ajouter uuid[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN RETURN public.rh_contrat_modifier(_id, jsonb_build_object('du', _du, 'au', _au, 'chantiers', (SELECT coalesce(jsonb_agg(DISTINCT z.u), '[]') FROM (SELECT affaire_id AS u FROM public.rh_contrat_chantiers WHERE contrat_id = _id UNION SELECT unnest(coalesce(_ajouter, '{}'))) z))); END $$;

-- Figer : le texte est rempli, daté, et son empreinte gardée. C'est ce texte, et lui seul, qui sera signé.
CREATE FUNCTION public.rh_contrats_figer(_ids uuid[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats; r record; n integer := 0; x jsonb := '[]'; v_manques jsonb;
BEGIN
  PERFORM public.rh_int_garde();
  FOR c IN SELECT * FROM public.rh_contrats WHERE id = ANY (_ids) ORDER BY date_debut, id FOR UPDATE LOOP
    CONTINUE WHEN public.rh_int_statut(c) <> 'brouillon';
    UPDATE public.rh_contrats SET date_emission = public.heures_int_aujourdhui() WHERE id = c.id;
    SELECT * INTO r FROM public.rh_int_remplir(c.id); v_manques := r.manques;
    IF jsonb_array_length(v_manques) > 0 THEN x := x || jsonb_build_object('id', c.id, 'numero', c.numero, 'personne', public.heures_int_personne(c.employe_id)->>'personne', 'manques', v_manques); UPDATE public.rh_contrats SET date_emission = NULL WHERE id = c.id; CONTINUE; END IF;
    UPDATE public.rh_contrats SET texte = r.texte, modele_id = r.modele, empreinte = encode(extensions.digest(convert_to(r.texte, 'UTF8'), 'sha256'), 'hex'), fige_le = now(), maj_le = now() WHERE id = c.id;
    PERFORM public.rh_int_noter('fige', c.id, c.employe_id); n := n + 1;
  END LOOP;
  RETURN jsonb_build_object('figes', n, 'bloques', x);
END $$;
CREATE FUNCTION public.rh_contrat_rouvrir(_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats;
BEGIN
  PERFORM public.rh_int_garde(); SELECT * INTO c FROM public.rh_contrats WHERE id = _id FOR UPDATE;
  IF c.id IS NULL OR public.rh_int_statut(c) NOT IN ('pret','envoye','refuse') THEN RAISE EXCEPTION 'Ce contrat ne peut pas être rouvert'; END IF;
  IF c.refus_le IS NOT NULL THEN PERFORM public.rh_int_chevauche(c.employe_id, c.date_debut, c.date_fin, ARRAY[_id, c.avenant_de]); END IF;
  UPDATE public.rh_contrats SET texte = NULL, empreinte = NULL, fige_le = NULL, date_emission = NULL, envoye_le = NULL, mode = NULL, jeton_hash = NULL, jeton_expire = NULL, essais = 0, ouvert_le = NULL, refus_le = NULL, refus_mot = NULL, signature_employeur = NULL, signe_employeur_le = NULL, signe_employeur_par = NULL, maj_le = now() WHERE id = _id;
  PERFORM public.rh_int_noter('rouvert', _id, c.employe_id); RETURN public.rh_contrat_lire(_id);
END $$;
-- Signature de l'employeur : seulement la personne désignée dans les réglages, sur des contrats figés.
CREATE FUNCTION public.rh_contrats_signer_employeur(_ids uuid[], _signature text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats; n integer := 0;
BEGIN
  PERFORM public.rh_int_garde(); IF NOT public.rh_int_signataire() THEN RAISE EXCEPTION 'Seule la personne désignée pour signer au nom de Set Up peut le faire' USING ERRCODE = '42501'; END IF;
  IF _signature IS NULL OR _signature !~ '^data:image/png;base64,[A-Za-z0-9+/=]{200,}$' OR char_length(_signature) > 200000 THEN RAISE EXCEPTION 'Signature illisible, recommencez'; END IF;
  FOR c IN SELECT * FROM public.rh_contrats WHERE id = ANY (_ids) FOR UPDATE LOOP
    CONTINUE WHEN public.rh_int_statut(c) NOT IN ('pret','envoye','a_contresigner') OR c.signe_employeur_le IS NOT NULL;
    UPDATE public.rh_contrats SET signature_employeur = _signature, signe_employeur_le = now(), signe_employeur_par = auth.uid(), mention_employeur = public.rh_int_option('mention_signataire') #>> '{}', maj_le = now() WHERE id = c.id; PERFORM public.rh_int_noter('signe_employeur', c.id, c.employe_id); PERFORM public.rh_int_apres_signature(c.id); n := n + 1;
  END LOOP; RETURN jsonb_build_object('signes', n);
END $$;
CREATE FUNCTION public.rh_int_apres_signature(_id uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  UPDATE public.rh_contrats p SET remplace_par = c.id, maj_le = now() FROM public.rh_contrats c WHERE c.id = _id AND c.avenant_de = p.id AND c.signe_salarie_le IS NOT NULL AND c.signe_employeur_le IS NOT NULL AND p.remplace_par IS NULL $$;
-- Envoi : rien ne part tout seul. « lien » rend un lien personnel par contrat, à copier dans un SMS ou un mail ; « adobe » et « papier » notent l'envoi fait ailleurs.
CREATE FUNCTION public.rh_contrats_envoyer(_ids uuid[], _mode text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats; e public.employes; j text; x jsonb := '[]';
BEGIN
  PERFORM public.rh_int_garde(); IF _mode NOT IN ('lien','adobe','papier') THEN RAISE EXCEPTION 'Mode inconnu'; END IF;
  IF _mode = 'lien' AND public.rh_int_option('signature_lien') #>> '{}' <> 'ouvert' THEN RAISE EXCEPTION 'La signature par lien est fermée dans les réglages'; END IF;
  FOR c IN SELECT * FROM public.rh_contrats WHERE id = ANY (_ids) ORDER BY date_debut FOR UPDATE LOOP
    CONTINUE WHEN public.rh_int_statut(c) NOT IN ('pret','envoye'); SELECT * INTO e FROM public.employes WHERE id = c.employe_id; j := NULL;
    IF _mode = 'lien' THEN IF e.date_naissance IS NULL THEN RAISE EXCEPTION '% % : la date de naissance manque, elle ouvre le lien', e.prenom, e.nom; END IF; j := encode(extensions.gen_random_bytes(24), 'hex'); END IF;
    UPDATE public.rh_contrats SET mode = _mode, relances = CASE WHEN envoye_le IS NULL THEN 0 ELSE relances + 1 END, relance_le = CASE WHEN envoye_le IS NULL THEN NULL ELSE now() END, envoye_le = coalesce(envoye_le, now()), jeton_hash = CASE WHEN j IS NULL THEN NULL ELSE encode(extensions.digest(j, 'sha256'), 'hex') END, jeton_expire = CASE WHEN j IS NULL THEN NULL ELSE now() + interval '45 days' END, essais = 0, maj_le = now() WHERE id = c.id;
    PERFORM public.rh_int_noter(CASE WHEN c.envoye_le IS NULL THEN 'envoye' ELSE 'relance' END, c.id, c.employe_id, jsonb_build_object('mode', _mode));
    x := x || jsonb_build_object('id', c.id, 'numero', c.numero, 'prenom', e.prenom, 'nom', upper(e.nom), 'du', c.date_debut, 'au', c.date_fin, 'jeton', j, 'telephone', coalesce(nullif(btrim(e.telephone), ''), nullif(btrim(e.mobile), '')), 'email', nullif(btrim(e.email), ''));
  END LOOP; RETURN jsonb_build_object('envois', x);
END $$;
-- Signé ailleurs (Adobe Sign, papier) : la RH note la date et range le fichier signé.
CREATE FUNCTION public.rh_contrat_note_signe(_id uuid, _le date, _fichier text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats;
BEGIN
  PERFORM public.rh_int_garde(); SELECT * INTO c FROM public.rh_contrats WHERE id = _id FOR UPDATE;
  IF c.id IS NULL OR public.rh_int_statut(c) NOT IN ('pret','envoye','reprise','signe') OR c.signature_salarie IS NOT NULL THEN RAISE EXCEPTION 'Ce contrat ne peut pas être noté signé'; END IF;
  IF _le IS NULL OR _le > public.heures_int_aujourdhui() THEN RAISE EXCEPTION 'Date de signature invalide'; END IF;
  IF _fichier IS NOT NULL AND _fichier !~ ('^rh/' || _id::text || '/[A-Za-z0-9._-]{1,120}$') THEN RAISE EXCEPTION 'Fichier invalide'; END IF;
  UPDATE public.rh_contrats SET mode = coalesce(CASE WHEN mode = 'lien' THEN 'papier' ELSE mode END, 'adobe'), envoye_le = coalesce(envoye_le, _le::timestamptz), signe_salarie_le = (_le + time '12:00') AT TIME ZONE 'Europe/Paris', signe_employeur_le = coalesce(signe_employeur_le, (_le + time '12:00') AT TIME ZONE 'Europe/Paris'), fichier_signe = coalesce(_fichier, fichier_signe), jeton_hash = NULL, maj_le = now() WHERE id = _id;
  PERFORM public.rh_int_apres_signature(_id); PERFORM public.rh_int_noter('note_signe', _id, c.employe_id, jsonb_build_object('fichier', _fichier IS NOT NULL)); RETURN public.rh_contrat_lire(_id);
END $$;
CREATE FUNCTION public.rh_contrat_annuler(_id uuid, _motif text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats;
BEGIN
  PERFORM public.rh_int_garde(); IF char_length(btrim(coalesce(_motif, ''))) < 3 THEN RAISE EXCEPTION 'Dites pourquoi en quelques mots'; END IF; SELECT * INTO c FROM public.rh_contrats WHERE id = _id FOR UPDATE;
  IF c.id IS NULL OR c.annule_le IS NOT NULL OR c.remplace_par IS NOT NULL THEN RAISE EXCEPTION 'Ce contrat ne peut pas être annulé'; END IF;
  UPDATE public.rh_contrats SET annule_le = now(), annule_par = auth.uid(), annule_motif = btrim(_motif), jeton_hash = NULL, maj_le = now() WHERE id = _id; UPDATE public.rh_contrats SET remplace_par = NULL WHERE remplace_par = _id;
  PERFORM public.rh_int_noter('annule', _id, c.employe_id); RETURN public.rh_contrat_lire(_id);
END $$;
CREATE FUNCTION public.rh_contrat_avenant(_id uuid, _du date, _au date, _ajouter uuid[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.rh_contrats; v_id uuid; v_du date; v_au date;
BEGIN
  PERFORM public.rh_int_garde(); SELECT * INTO c FROM public.rh_contrats WHERE id = _id; IF c.id IS NULL OR public.rh_int_statut(c) <> 'signe' THEN RAISE EXCEPTION 'Un avenant se fait sur un contrat signé'; END IF;
  IF EXISTS (SELECT 1 FROM public.rh_contrats a WHERE a.avenant_de = _id AND a.annule_le IS NULL AND a.refus_le IS NULL) THEN RAISE EXCEPTION 'Un avenant est déjà en cours pour ce contrat'; END IF;
  v_du := coalesce(_du, c.date_debut); v_au := coalesce(_au, c.date_fin); PERFORM public.rh_int_chevauche(c.employe_id, v_du, v_au, ARRAY[_id]);
  INSERT INTO public.rh_contrats (numero, genre, employe_id, date_debut, date_fin, poste, cadre, classification, taux, forfait, numero_objet, lieu, source, avenant_de, dpae_le, dpae_ref, dpae_par, cree_par)
    VALUES (public.rh_int_numero(v_du), 'avenant', c.employe_id, v_du, v_au, c.poste, c.cadre, c.classification, c.taux, c.forfait, c.numero_objet, c.lieu, 'main', _id, c.dpae_le, c.dpae_ref, c.dpae_par, auth.uid()) RETURNING id INTO v_id;
  INSERT INTO public.rh_contrat_chantiers SELECT v_id, z.u FROM (SELECT affaire_id AS u FROM public.rh_contrat_chantiers WHERE contrat_id = _id UNION SELECT unnest(coalesce(_ajouter, '{}'))) z;
  PERFORM public.rh_int_noter('avenant', v_id, c.employe_id, jsonb_build_object('de', c.numero)); RETURN public.rh_contrat_lire(v_id);
END $$;
CREATE FUNCTION public.rh_dpae_noter(_ids uuid[], _le date, _ref text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer; BEGIN PERFORM public.rh_int_garde(); IF _le > public.heures_int_aujourdhui() THEN RAISE EXCEPTION 'Date à venir'; END IF;
  WITH u AS (UPDATE public.rh_contrats SET dpae_le = _le, dpae_ref = CASE WHEN _le IS NULL THEN NULL ELSE coalesce(nullif(btrim(_ref), ''), dpae_ref) END, dpae_par = auth.uid(), maj_le = now() WHERE id = ANY (_ids) AND annule_le IS NULL RETURNING id, employe_id), z AS (INSERT INTO public.rh_journal (par, action, contrat_id, employe_id) SELECT auth.uid(), CASE WHEN _le IS NULL THEN 'dpae_retiree' ELSE 'dpae' END, u.id, u.employe_id FROM u RETURNING 1) SELECT count(*) INTO n FROM z;
  RETURN jsonb_build_object('notes', n); END $$;
CREATE FUNCTION public.rh_ecarter(_employe uuid, _du date, _au date, _motif text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.rh_int_garde(); IF _du IS NULL OR _au < _du THEN RAISE EXCEPTION 'Dates invalides'; END IF; INSERT INTO public.rh_ecartes (employe_id, date_debut, date_fin, motif, par) VALUES (_employe, _du, _au, btrim(_motif), auth.uid()); PERFORM public.rh_int_noter('ecarte', NULL, _employe, jsonb_build_object('du', _du, 'au', _au)); END $$;

-- ===== La personne, avec son lien : sans compte. Le lien seul ne montre rien, il faut la date de naissance ; cinq erreurs le ferment. =====
CREATE FUNCTION public.rh_int_lien(_jeton text, _naissance date, OUT c public.rh_contrats, OUT etat text, OUT prenom text) LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e public.employes;
BEGIN
  PERFORM public.dispos_debit('contrat-ip:' || public.dispos_ip(), 120);
  IF _jeton IS NULL OR _jeton !~ '^[0-9a-f]{48}$' THEN etat := 'inconnu'; RETURN; END IF;
  SELECT * INTO c FROM public.rh_contrats x WHERE x.jeton_hash = encode(extensions.digest(_jeton, 'sha256'), 'hex') FOR UPDATE;
  IF c.id IS NULL OR c.annule_le IS NOT NULL THEN etat := 'inconnu'; c := NULL; RETURN; END IF;
  IF c.jeton_expire < now() THEN etat := 'expire'; c := NULL; RETURN; END IF; IF c.essais >= 5 THEN etat := 'bloque'; c := NULL; RETURN; END IF;
  SELECT * INTO e FROM public.employes WHERE id = c.employe_id; prenom := e.prenom;
  IF _naissance IS NULL THEN etat := 'naissance'; c := NULL; RETURN; END IF;
  IF e.date_naissance IS DISTINCT FROM _naissance THEN UPDATE public.rh_contrats SET essais = essais + 1 WHERE id = c.id; etat := CASE WHEN c.essais >= 4 THEN 'bloque' ELSE 'erreur' END; c := NULL; RETURN; END IF;
  UPDATE public.rh_contrats SET essais = 0, ouvert_le = coalesce(ouvert_le, now()) WHERE id = c.id; etat := 'ouvert';
END $$;
CREATE FUNCTION public.contrat_public_lire(_jeton text, _naissance date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; c public.rh_contrats;
BEGIN
  SELECT * INTO r FROM public.rh_int_lien(_jeton, _naissance); c := r.c; IF r.etat <> 'ouvert' THEN RETURN jsonb_build_object('etat', r.etat, 'prenom', CASE WHEN r.etat IN ('naissance','erreur') THEN r.prenom END); END IF;
  SELECT * INTO c FROM public.rh_contrats WHERE id = c.id;
  RETURN jsonb_build_object('etat', CASE WHEN c.refus_le IS NOT NULL THEN 'refuse' WHEN c.signe_salarie_le IS NOT NULL THEN 'signe' ELSE 'a_signer' END, 'prenom', r.prenom, 'nom', (SELECT upper(e.nom) || ' ' || e.prenom FROM public.employes e WHERE e.id = c.employe_id), 'numero', c.numero, 'du', c.date_debut, 'au', c.date_fin, 'texte', c.texte, 'empreinte', c.empreinte,
    'signature_salarie', c.signature_salarie, 'signe_salarie_le', c.signe_salarie_le, 'signature_employeur', c.signature_employeur, 'signe_employeur_le', c.signe_employeur_le, 'mention_employeur', CASE WHEN c.signe_employeur_le IS NULL THEN public.rh_int_option('mention_signataire') #>> '{}' ELSE c.mention_employeur END);
END $$;
CREATE FUNCTION public.contrat_public_signer(_jeton text, _naissance date, _signature text, _empreinte text, _lu boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; c public.rh_contrats; v_ap text;
BEGIN
  SELECT * INTO r FROM public.rh_int_lien(_jeton, _naissance); IF r.etat <> 'ouvert' THEN RETURN jsonb_build_object('etat', r.etat); END IF; c := r.c;
  IF public.rh_int_statut(c) <> 'envoye' THEN RETURN public.contrat_public_lire(_jeton, _naissance); END IF;
  IF _lu IS NOT TRUE THEN RETURN jsonb_build_object('etat', 'a_signer', 'erreur', 'Cochez « Lu et approuvé » avant de signer.'); END IF;
  IF _empreinte IS DISTINCT FROM c.empreinte THEN RETURN jsonb_build_object('etat', 'a_signer', 'erreur', 'Le contrat a changé : rechargez la page.'); END IF;
  IF _signature IS NULL OR _signature !~ '^data:image/png;base64,[A-Za-z0-9+/=]{200,}$' OR char_length(_signature) > 200000 THEN RETURN jsonb_build_object('etat', 'a_signer', 'erreur', 'Signature illisible, recommencez.'); END IF;
  BEGIN v_ap := left((current_setting('request.headers', true))::json->>'user-agent', 300); EXCEPTION WHEN others THEN v_ap := NULL; END;
  UPDATE public.rh_contrats SET signature_salarie = _signature, signe_salarie_le = now(), signe_salarie_ip = public.dispos_ip(), signe_salarie_appareil = v_ap, maj_le = now() WHERE id = c.id;
  INSERT INTO public.rh_journal (action, contrat_id, employe_id) VALUES ('signe_salarie', c.id, c.employe_id); PERFORM public.rh_int_apres_signature(c.id);
  INSERT INTO public.notifications (user_id, type, titre, message, lien) SELECT DISTINCT u.user_id, 'system'::public.notification_type, CASE WHEN c.signe_employeur_le IS NULL THEN 'Contrat à contresigner' ELSE 'Contrat signé' END, r.prenom || ' a signé le contrat ' || c.numero || '.', '/rh/contrats'
    FROM public.user_roles u WHERE u.status::text = 'actif' AND (u.role::text = 'rh' OR c.signe_employeur_le IS NULL AND public.rh_int_option('signataires') @> to_jsonb(u.user_id));
  RETURN public.contrat_public_lire(_jeton, _naissance);
END $$;
CREATE FUNCTION public.contrat_public_refuser(_jeton text, _naissance date, _mot text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; c public.rh_contrats;
BEGIN
  SELECT * INTO r FROM public.rh_int_lien(_jeton, _naissance); IF r.etat <> 'ouvert' THEN RETURN jsonb_build_object('etat', r.etat); END IF; c := r.c; IF public.rh_int_statut(c) <> 'envoye' THEN RETURN public.contrat_public_lire(_jeton, _naissance); END IF;
  UPDATE public.rh_contrats SET refus_le = now(), refus_mot = left(btrim(_mot), 500), maj_le = now() WHERE id = c.id; INSERT INTO public.rh_journal (action, contrat_id, employe_id) VALUES ('refuse', c.id, c.employe_id);
  INSERT INTO public.notifications (user_id, type, titre, message, lien) SELECT DISTINCT u.user_id, 'system'::public.notification_type, 'Contrat à revoir', r.prenom || ' demande une correction sur le contrat ' || c.numero || '.', '/rh/contrats' FROM public.user_roles u WHERE u.status::text = 'actif' AND u.role::text = 'rh';
  RETURN public.contrat_public_lire(_jeton, _naissance);
END $$;
-- RH, partie 4 : demandes des chefs, personnes sans contrat, paie, heures par chantier, fiches, reprise, réglages, accueil.
CREATE FUNCTION public.rh_int_peut_demander() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND auth.jwt()->>'client_id' IS NULL AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.status::text <> 'desactive' AND r.role::text IN ('admin','rh','chef_chantier','chef_metier_scoped','commercial','bureau_etude','atelier_chef','logistique','chef_pose')) $$;
-- État des contrats, sans taux ni date de naissance : pour les chefs aussi.
CREATE FUNCTION public.rh_int_couverture(_employe uuid, _jour date) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce((SELECT public.rh_int_statut(c) FROM public.rh_contrats c WHERE c.employe_id = _employe AND c.annule_le IS NULL AND c.remplace_par IS NULL AND _jour BETWEEN c.date_debut AND c.date_fin
    ORDER BY array_position(ARRAY['signe','a_contresigner','envoye','pret','brouillon','reprise','refuse'], public.rh_int_statut(c)) LIMIT 1), 'aucun') $$;
CREATE FUNCTION public.rh_demandes_lire(_du date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE d date := coalesce(_du, public.heures_int_aujourdhui()); f date := d + 14; t boolean := public.heures_int_total();
BEGIN
  IF NOT public.rh_int_peut_demander() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('du', d, 'au', f,
    'demandes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'personne', e.prenom || ' ' || e.nom, 'du', q.date_debut, 'au', q.date_fin, 'chantiers', public.rh_int_chantiers(q.chantiers), 'mot', q.mot, 'statut', q.statut, 'reponse', q.reponse, 'le', q.demande_le, 'par', public.heures_int_nom(q.demande_par), 'contrat', CASE WHEN c.id IS NULL THEN NULL ELSE public.rh_int_statut(c) END) ORDER BY q.demande_le DESC), '[]'::jsonb)
      FROM (SELECT * FROM public.rh_demandes z WHERE (t OR z.demande_par = auth.uid()) AND z.demande_le > now() - interval '60 days' ORDER BY z.demande_le DESC LIMIT 60) q JOIN public.employes e ON e.id = q.employe_id LEFT JOIN public.rh_contrats c ON c.id = q.contrat_id),
    'prevus', (SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', z.id, 'personne', z.nom, 'du', z.du, 'au', z.au, 'jours', z.n, 'chantiers', public.rh_int_chantiers(z.aff), 'etat', z.etat) ORDER BY z.du, z.nom), '[]'::jsonb) FROM (
      SELECT e.id, e.prenom || ' ' || e.nom AS nom, min(j.jour) AS du, max(j.jour) AS au, count(DISTINCT j.jour)::int AS n, array_agg(DISTINCT j.affaire_id) AS aff, (array_agg(j.etat ORDER BY array_position(ARRAY['aucun','refuse','brouillon','pret','reprise','envoye','a_contresigner','signe'], j.etat)))[1] AS etat
      FROM (SELECT x.*, public.rh_int_couverture(x.employe_id, x.jour) AS etat FROM public.rh_int_journees(d, f) x) j JOIN public.employes e ON e.id = j.employe_id WHERE public.rh_int_statut_personne(e) = 'intermittent' GROUP BY e.id) z));
END $$;
CREATE FUNCTION public.rh_demande_chercher(_recherche text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.rh_int_peut_demander() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('personnes', (SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', e.id, 'prenom', e.prenom, 'nom', e.nom, 'poste', e.poste_principal) ORDER BY e.nom, e.prenom), '[]'::jsonb) FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND public.rh_int_statut_personne(e) <> 'autre'
      AND (coalesce(btrim(_recherche), '') = '' OR extensions.unaccent(lower(e.prenom || ' ' || e.nom || ' ' || e.prenom)) LIKE '%' || extensions.unaccent(lower(btrim(_recherche))) || '%')),
    'chantiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) ORDER BY a.numero DESC), '[]'::jsonb) FROM (SELECT * FROM public.affaires a WHERE a.phase::text = 'signe' AND a.archived_at IS NULL AND (coalesce(btrim(_recherche), '') = '' OR strpos(lower(a.numero || ' ' || a.nom), lower(btrim(_recherche))) > 0) ORDER BY a.numero DESC LIMIT 200) a));
END $$;
CREATE FUNCTION public.rh_demander(_lignes jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE x jsonb; e public.employes; n integer := 0; du date; au date;
BEGIN
  IF NOT public.rh_int_peut_demander() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF; IF jsonb_typeof(_lignes) IS DISTINCT FROM 'array' OR jsonb_array_length(_lignes) NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Entre 1 et 40 personnes à la fois'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(_lignes) LOOP
    SELECT * INTO e FROM public.employes WHERE id = (x->>'employe_id')::uuid AND actif; IF e.id IS NULL OR public.rh_int_statut_personne(e) = 'autre' THEN RAISE EXCEPTION 'Cette personne n''est pas intermittente'; END IF;
    du := (x->>'du')::date; au := coalesce((x->>'au')::date, du); IF du IS NULL OR au < du OR au - du > 366 THEN RAISE EXCEPTION '% % : dates invalides', e.prenom, e.nom; END IF;
    IF EXISTS (SELECT 1 FROM public.rh_demandes d WHERE d.employe_id = e.id AND d.statut = 'a_traiter' AND d.date_debut <= au AND d.date_fin >= du) THEN RAISE EXCEPTION '% % : une demande est déjà en attente sur ces dates', e.prenom, e.nom; END IF;
    INSERT INTO public.rh_demandes (employe_id, date_debut, date_fin, chantiers, mot, demande_par) VALUES (e.id, du, au, ARRAY(SELECT DISTINCT a.id FROM jsonb_array_elements_text(coalesce(x->'chantiers', '[]')) t JOIN public.affaires a ON a.id = t::uuid), nullif(btrim(x->>'mot'), ''), auth.uid()); n := n + 1;
  END LOOP;
  INSERT INTO public.notifications (user_id, type, titre, message, lien) SELECT DISTINCT r.user_id, 'system'::public.notification_type, 'Contrats demandés', n || CASE WHEN n > 1 THEN ' contrats demandés par ' ELSE ' contrat demandé par ' END || coalesce(public.heures_int_nom(auth.uid()), 'un chef') || '.', '/rh/contrats' FROM public.user_roles r WHERE r.role::text = 'rh' AND r.status::text = 'actif' AND r.user_id <> auth.uid();
  RETURN jsonb_build_object('demandes', n);
END $$;
CREATE FUNCTION public.rh_demande_refuser(_id uuid, _reponse text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.rh_int_garde(); IF char_length(btrim(coalesce(_reponse, ''))) < 3 THEN RAISE EXCEPTION 'Dites pourquoi en quelques mots'; END IF; UPDATE public.rh_demandes SET statut = 'refusee', reponse = left(btrim(_reponse), 300), traite_le = now(), traite_par = auth.uid() WHERE id = _id AND statut = 'a_traiter'; IF NOT FOUND THEN RAISE EXCEPTION 'Demande déjà traitée'; END IF; END $$;

-- Heures et personnes sans contrat signé, jour par jour. Un contrat envoyé ou en brouillon ne compte pas comme signé.
CREATE FUNCTION public.rh_int_sans_contrat(_du date, _au date) RETURNS TABLE (employe_id uuid, jour date, affaire_id uuid, faites numeric, prevues numeric, etat text, statut text, dpae boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH j AS MATERIALIZED (SELECT x.*, public.rh_int_statut_personne(e) AS st FROM public.rh_int_journees(_du, _au) x JOIN public.employes e ON e.id = x.employe_id), k AS MATERIALIZED (SELECT DISTINCT j.employe_id, j.jour FROM j WHERE j.st <> 'autre'),
  v AS MATERIALIZED (SELECT k.*, public.rh_int_couverture(k.employe_id, k.jour) AS etat, EXISTS (SELECT 1 FROM public.rh_contrats c WHERE c.employe_id = k.employe_id AND c.annule_le IS NULL AND k.jour BETWEEN c.date_debut AND c.date_fin AND c.dpae_le IS NOT NULL) AS dpae FROM k)
  SELECT j.employe_id, j.jour, j.affaire_id, j.faites, j.prevues, v.etat, j.st, v.dpae FROM j JOIN v ON v.employe_id = j.employe_id AND v.jour = j.jour $$;
CREATE FUNCTION public.rh_sans_contrat(_du date, _au date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
BEGIN
  PERFORM public.rh_int_garde(); IF _du IS NULL OR _au < _du OR _au - _du > 400 THEN RAISE EXCEPTION 'Période invalide'; END IF;
  RETURN (WITH s AS MATERIALIZED (SELECT * FROM public.rh_int_sans_contrat(_du, _au)), m AS (SELECT * FROM s WHERE s.etat <> 'signe')
    SELECT jsonb_build_object('du', _du, 'au', _au, 'aujourdhui', public.heures_int_aujourdhui(), 'personnes_total', (SELECT count(DISTINCT s.employe_id) FROM s), 'heures_total', (SELECT coalesce(trim_scale(sum(s.faites + s.prevues)), 0) FROM s),
      'heures_sans', (SELECT coalesce(trim_scale(sum(m.faites + m.prevues)), 0) FROM m), 'jours_sans', (SELECT count(DISTINCT (m.employe_id, m.jour)) FROM m), 'sans_dpae', (SELECT count(DISTINCT s.employe_id) FROM s WHERE NOT s.dpae AND s.jour <= public.heures_int_aujourdhui() AND s.statut = 'intermittent'),
      'personnes', (SELECT coalesce(jsonb_agg(z.x ORDER BY z.du, z.nom), '[]'::jsonb) FROM (SELECT min(m.jour) AS du, e.nom, jsonb_build_object('personne', public.rh_int_personne(e), 'du', min(m.jour), 'au', max(m.jour), 'jours', count(DISTINCT m.jour), 'passes', count(DISTINCT m.jour) FILTER (WHERE m.jour <= public.heures_int_aujourdhui()), 'faites', trim_scale(sum(m.faites)), 'prevues', trim_scale(sum(m.prevues)),
          'etat', (array_agg(m.etat ORDER BY array_position(ARRAY['aucun','refuse','brouillon','pret','reprise','envoye','a_contresigner'], m.etat)))[1], 'chantiers', public.rh_int_chantiers(array_agg(DISTINCT m.affaire_id))) AS x FROM m JOIN public.employes e ON e.id = m.employe_id GROUP BY e.id, e.*) z)));
END $$;

-- La paie du mois : contrats, étapes faites, et de quoi contrôler. Les heures viennent de heures_mois_lire, le calcul de la règle commune.
CREATE FUNCTION public.rh_paie_lire(_mois date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE m date := date_trunc('month', _mois)::date; f date := (date_trunc('month', _mois) + interval '1 month - 1 day')::date;
BEGIN
  PERFORM public.rh_int_garde(); IF m IS NULL THEN RAISE EXCEPTION 'Mois obligatoire'; END IF;
  RETURN jsonb_build_object('mois', m, 'aujourdhui', public.heures_int_aujourdhui(), 'aem_avant', (f + 15),
    'personnes', (SELECT coalesce(jsonb_agg(public.rh_int_personne(e) || jsonb_build_object('etapes', (SELECT coalesce(jsonb_object_agg(p.etape, p.le), '{}'::jsonb) FROM public.rh_paie p WHERE p.mois = m AND p.employe_id = e.id),
      'contrats', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'numero', c.numero, 'du', c.date_debut, 'au', c.date_fin, 'statut', public.rh_int_statut(c), 'taux', trim_scale(c.taux), 'forfait', c.forfait, 'poste', c.poste, 'numero_objet', c.numero_objet, 'dpae', c.dpae_le IS NOT NULL, 'chantiers', public.rh_int_chantiers(ARRAY(SELECT k.affaire_id FROM public.rh_contrat_chantiers k WHERE k.contrat_id = c.id))) ORDER BY c.date_debut), '[]'::jsonb)
        FROM public.rh_contrats c WHERE c.employe_id = e.id AND c.annule_le IS NULL AND c.remplace_par IS NULL AND c.date_debut <= f AND c.date_fin >= m)) ORDER BY e.nom, e.prenom), '[]'::jsonb)
      FROM public.employes e WHERE EXISTS (SELECT 1 FROM public.rh_contrats c WHERE c.employe_id = e.id AND c.annule_le IS NULL AND c.date_debut <= f AND c.date_fin >= m) OR EXISTS (SELECT 1 FROM public.heures_int_toutes l WHERE l.employe_id = e.id AND l.jour BETWEEN m AND f) OR EXISTS (SELECT 1 FROM public.rh_paie p WHERE p.mois = m AND p.employe_id = e.id)
        OR EXISTS (SELECT 1 FROM public.assignations a WHERE a.employe_id = e.id AND a.date BETWEEN m AND least(f, public.heures_int_aujourdhui()) AND a.statut_confirmation::text <> 'refusee')));
END $$;
CREATE FUNCTION public.rh_paie_noter(_mois date, _employes uuid[], _etape text, _fait boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m date := date_trunc('month', _mois)::date;
BEGIN
  PERFORM public.rh_int_garde(); IF m > public.heures_int_aujourdhui() THEN RAISE EXCEPTION 'Mois à venir'; END IF; IF cardinality(_employes) NOT BETWEEN 1 AND 400 THEN RAISE EXCEPTION 'Personne choisie : aucune, ou trop'; END IF;
  IF _fait THEN INSERT INTO public.rh_paie (mois, employe_id, etape, par) SELECT m, e.id, _etape, auth.uid() FROM public.employes e WHERE e.id = ANY (_employes) ON CONFLICT DO NOTHING; ELSE DELETE FROM public.rh_paie WHERE mois = m AND etape = _etape AND employe_id = ANY (_employes); END IF;
  INSERT INTO public.rh_journal (par, action, employe_id, detail) SELECT auth.uid(), CASE WHEN _fait THEN 'paie' ELSE 'paie_retiree' END, u, jsonb_build_object('mois', m, 'etape', _etape) FROM unnest(_employes) u;
  RETURN jsonb_build_object('notes', cardinality(_employes));
END $$;

-- Heures par chantier, dans le mois et depuis le début, à côté du devis ; avec ce qui est sans contrat signé.
CREATE FUNCTION public.rh_heures_chantiers(_mois date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE m date := date_trunc('month', _mois)::date; f date := (date_trunc('month', _mois) + interval '1 month - 1 day')::date;
BEGIN
  PERFORM public.rh_int_garde(); IF m IS NULL THEN RAISE EXCEPTION 'Mois obligatoire'; END IF;
  RETURN (WITH j AS MATERIALIZED (SELECT x.*, mt.libelle AS metier FROM public.rh_int_journees(m, f) x JOIN public.employes e ON e.id = x.employe_id LEFT JOIN public.metiers mt ON mt.id = e.metier_principal_id), s AS MATERIALIZED (SELECT * FROM public.rh_int_sans_contrat(m, f) q WHERE q.etat <> 'signe'),
    t AS MATERIALIZED (SELECT j.affaire_id, sum(j.validees) AS v, sum(j.faites - j.validees) AS a, sum(j.prevues) AS p, count(DISTINCT j.employe_id) AS n FROM j GROUP BY 1)
    SELECT jsonb_build_object('mois', m, 'chantiers', coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom, 'validees', trim_scale(t.v), 'a_valider', trim_scale(t.a), 'prevues', trim_scale(t.p), 'personnes', t.n,
      'metiers', (SELECT jsonb_agg(jsonb_build_object('metier', coalesce(z.metier, 'Sans métier'), 'heures', trim_scale(z.h), 'personnes', z.n) ORDER BY z.h DESC) FROM (SELECT j.metier, sum(j.faites + j.prevues) AS h, count(DISTINCT j.employe_id) AS n FROM j WHERE j.affaire_id = t.affaire_id GROUP BY 1) z),
      'detail', (SELECT jsonb_agg(jsonb_build_object('personne', e.prenom || ' ' || e.nom, 'metier', z.metier, 'validees', trim_scale(z.v), 'a_valider', trim_scale(z.a), 'prevues', trim_scale(z.p), 'jours', z.n) ORDER BY e.nom, e.prenom) FROM (SELECT j.employe_id, max(j.metier) AS metier, sum(j.validees) AS v, sum(j.faites - j.validees) AS a, sum(j.prevues) AS p, count(DISTINCT j.jour) AS n FROM j WHERE j.affaire_id = t.affaire_id GROUP BY 1) z JOIN public.employes e ON e.id = z.employe_id),
      'cumul', (SELECT coalesce(trim_scale(sum(l.heures)), 0) FROM public.heures_int_toutes l WHERE l.affaire_id = a.id AND l.statut = 'valide'), 'devis', (SELECT trim_scale(sum(dp.heures_prevues)) FROM public.devis d JOIN public.devis_postes dp ON dp.devis_id = d.id WHERE d.affaire_id = a.id),
      'sans_contrat_personnes', (SELECT count(DISTINCT s.employe_id) FROM s WHERE s.affaire_id = a.id), 'sans_contrat_heures', (SELECT coalesce(trim_scale(sum(s.faites + s.prevues)), 0) FROM s WHERE s.affaire_id = a.id)) ORDER BY t.v + t.a + t.p DESC, a.numero) FILTER (WHERE a.id IS NOT NULL), '[]'::jsonb),
      'hors_chantier', (SELECT coalesce(trim_scale(sum(j.faites)), 0) FROM j WHERE j.affaire_id IS NULL)) FROM t LEFT JOIN public.affaires a ON a.id = t.affaire_id);
END $$;

-- Jours de contrat par année civile, du premier au dernier jour de chaque contrat (article 4.3.3) : alerte de proposition de CDI.
CREATE FUNCTION public.rh_int_jours_an(_employe uuid, _an integer) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT count(DISTINCT d)::int FROM public.rh_contrats c, generate_series(greatest(c.date_debut, make_date(_an, 1, 1)), least(c.date_fin, make_date(_an, 12, 31)), interval '1 day') d WHERE c.employe_id = _employe AND c.annule_le IS NULL AND c.remplace_par IS NULL AND public.rh_int_statut(c) IN ('signe','reprise','a_contresigner') $$;
CREATE FUNCTION public.rh_personnes(_toutes boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui(); v_an integer := extract(year FROM v_auj);
BEGIN
  PERFORM public.rh_int_garde();
  RETURN jsonb_build_object('an', v_an, 'aujourdhui', v_auj, 'personnes', (SELECT coalesce(jsonb_agg(public.rh_int_personne(e) || jsonb_build_object('naissance', e.date_naissance, 'adresse', e.adresse, 'code_postal', e.code_postal, 'ville', e.ville, 'regime', public.heures_int_regime(e.id),
      'jours_an', public.rh_int_jours_an(e.id, v_an), 'jours_avant', public.rh_int_jours_an(e.id, v_an - 1), 'dernier', (SELECT max(c.date_fin) FROM public.rh_contrats c WHERE c.employe_id = e.id AND c.annule_le IS NULL), 'prochain', (SELECT min(a.date) FROM public.assignations a WHERE a.employe_id = e.id AND a.date >= v_auj AND a.statut_confirmation::text <> 'refusee'),
      'pieces', (SELECT coalesce(jsonb_object_agg(p.piece, jsonb_build_object('recu_le', p.recu_le, 'expire_le', p.expire_le)), '{}'::jsonb) FROM public.rh_pieces p WHERE p.employe_id = e.id)) ORDER BY e.nom, e.prenom), '[]'::jsonb)
    FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND (_toutes OR public.rh_int_statut_personne(e) <> 'autre')));
END $$;
CREATE FUNCTION public.rh_fiche_completer(_employe uuid, _champs jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e public.employes; k text;
BEGIN
  PERFORM public.rh_int_garde(); SELECT * INTO e FROM public.employes WHERE id = _employe FOR UPDATE; IF e.id IS NULL THEN RAISE EXCEPTION 'Personne introuvable'; END IF;
  FOR k IN SELECT jsonb_object_keys(_champs) LOOP IF k NOT IN ('adresse','code_postal','ville','naissance','poste','cadre','taux','forfait','telephone','email','matricule','statut') THEN RAISE EXCEPTION 'Champ inconnu : %', k; END IF; END LOOP;
  IF _champs ? 'code_postal' AND coalesce(_champs->>'code_postal', '') !~ '^(\d{5})?$' THEN RAISE EXCEPTION 'Code postal invalide'; END IF; IF (_champs->>'taux')::numeric NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Taux horaire invalide'; END IF;
  IF (_champs->>'naissance')::date NOT BETWEEN date '1930-01-01' AND public.heures_int_aujourdhui() - 5475 THEN RAISE EXCEPTION 'Date de naissance invalide'; END IF; IF _champs ? 'statut' AND _champs->>'statut' NOT IN ('CDDU intermittent','CDI','CDD chantier','Intérim','Auto-entrepreneur') THEN RAISE EXCEPTION 'Statut inconnu'; END IF;
  UPDATE public.employes SET adresse = CASE WHEN _champs ? 'adresse' THEN nullif(btrim(_champs->>'adresse'), '') ELSE adresse END, code_postal = CASE WHEN _champs ? 'code_postal' THEN nullif(_champs->>'code_postal', '') ELSE code_postal END, ville = CASE WHEN _champs ? 'ville' THEN nullif(btrim(_champs->>'ville'), '') ELSE ville END,
    date_naissance = CASE WHEN _champs ? 'naissance' THEN (_champs->>'naissance')::date ELSE date_naissance END, poste_principal = CASE WHEN _champs ? 'poste' THEN nullif(btrim(_champs->>'poste'), '') ELSE poste_principal END, est_cadre = coalesce((_champs->>'cadre')::boolean, est_cadre), taux_horaire_brut = CASE WHEN _champs ? 'taux' THEN (_champs->>'taux')::numeric ELSE taux_horaire_brut END,
    forfait = coalesce((_champs->>'forfait')::boolean, forfait), telephone = CASE WHEN _champs ? 'telephone' THEN nullif(btrim(_champs->>'telephone'), '') ELSE telephone END, email = CASE WHEN _champs ? 'email' THEN nullif(btrim(_champs->>'email'), '') ELSE email END, matricule_silae = CASE WHEN _champs ? 'matricule' THEN nullif(btrim(_champs->>'matricule'), '') ELSE matricule_silae END,
    statut_contrat = CASE WHEN _champs ? 'statut' THEN (_champs->>'statut')::public.statut_contrat_type ELSE statut_contrat END WHERE id = _employe RETURNING * INTO e;
  PERFORM public.rh_int_noter('fiche', NULL, _employe, jsonb_build_object('champs', (SELECT jsonb_agg(q) FROM jsonb_object_keys(_champs) q))); RETURN public.rh_int_personne(e);
END $$;
CREATE FUNCTION public.rh_piece_noter(_employe uuid, _piece text, _recu date, _expire date) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.rh_int_garde(); IF _recu IS NULL AND _expire IS NULL THEN DELETE FROM public.rh_pieces WHERE employe_id = _employe AND piece = _piece; ELSE INSERT INTO public.rh_pieces (employe_id, piece, recu_le, expire_le, maj_par) VALUES (_employe, _piece, _recu, _expire, auth.uid()) ON CONFLICT (employe_id, piece) DO UPDATE SET recu_le = EXCLUDED.recu_le, expire_le = EXCLUDED.expire_le, maj_le = now(), maj_par = auth.uid(); END IF; PERFORM public.rh_int_noter('piece', NULL, _employe, jsonb_build_object('piece', _piece)); END $$;

-- Reprise de l'historique du générateur Excel : aperçu, puis écriture. Un contrat repris est « reprise » : on ne sait pas s'il a été signé.
CREATE FUNCTION public.rh_reprise(_lignes jsonb, _essai boolean DEFAULT true) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE x jsonb; e public.employes; n integer := 0; deja integer := 0; chev integer := 0; v_id uuid; du date; au date; v_an text;
BEGIN
  PERFORM public.rh_int_garde(); IF jsonb_typeof(_lignes) IS DISTINCT FROM 'array' OR jsonb_array_length(_lignes) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Entre 1 et 1000 lignes'; END IF;
  FOR x IN SELECT t.v FROM jsonb_array_elements(_lignes) t(v) ORDER BY t.v->>'du' LOOP
    SELECT * INTO e FROM public.employes WHERE id = (x->>'employe_id')::uuid; IF e.id IS NULL THEN RAISE EXCEPTION 'Personne introuvable'; END IF; du := (x->>'du')::date; au := (x->>'au')::date;
    IF du IS NULL OR au IS NULL OR au < du OR au - du > 366 THEN RAISE EXCEPTION '% % : dates invalides', e.prenom, e.nom; END IF;
    IF EXISTS (SELECT 1 FROM public.rh_contrats c WHERE c.employe_id = e.id AND c.annule_le IS NULL AND c.date_debut = du AND c.date_fin = au) THEN deja := deja + 1; CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM public.rh_contrats c WHERE c.employe_id = e.id AND c.annule_le IS NULL AND c.source <> 'reprise' AND c.date_debut <= au AND c.date_fin >= du) THEN chev := chev + 1; CONTINUE; END IF;
    n := n + 1; CONTINUE WHEN _essai;
    INSERT INTO public.rh_contrats (numero, employe_id, date_debut, date_fin, poste, cadre, taux, chantier_texte, source, date_emission, mode, cree_par) VALUES (public.rh_int_numero(du), e.id, du, au, nullif(btrim(x->>'poste'), ''), e.est_cadre, nullif((x->>'taux')::numeric, 0), left(nullif(btrim(x->>'chantier'), ''), 200), 'reprise', (x->>'emis')::date, 'adobe', auth.uid()) RETURNING id INTO v_id;
    INSERT INTO public.rh_contrat_chantiers SELECT DISTINCT v_id, a.id FROM regexp_matches(coalesce(x->>'chantier', ''), '(?:^|\D)(\d{4})(?!\d)', 'g') r JOIN public.affaires a ON a.numero = r[1];
  END LOOP;
  IF NOT _essai THEN PERFORM public.rh_int_noter('reprise', NULL, NULL, jsonb_build_object('contrats', n)); END IF;
  RETURN jsonb_build_object('contrats', n, 'deja', deja, 'chevauchent', chev, 'essai', _essai);
END $$;

CREATE FUNCTION public.rh_reglages() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.rh_int_garde(); RETURN jsonb_build_object('options', (SELECT jsonb_object_agg(o.cle, o.valeur) FROM public.rh_options o), 'admin', public.is_admin(), 'signataires', (SELECT coalesce(jsonb_agg(public.heures_int_nom(t::uuid)), '[]'::jsonb) FROM jsonb_array_elements_text(public.rh_int_option('signataires')) t),
  'administrateurs', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nom', coalesce(p.full_name, split_part(p.email, '@', 1))) ORDER BY p.full_name), '[]'::jsonb) FROM public.profiles p JOIN public.user_roles r ON r.user_id = p.id AND r.role::text = 'admin' AND r.status::text <> 'desactive'),
  'modeles', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'genre', m.genre, 'nom', m.nom, 'corps', m.corps, 'statut', m.statut, 'note', m.note, 'cree_le', m.cree_le, 'active_le', m.active_le, 'active_par', public.heures_int_nom(m.active_par)) ORDER BY m.genre DESC, m.statut = 'actif' DESC, m.cree_le DESC), '[]'::jsonb) FROM public.rh_modeles m)); END $$;
CREATE FUNCTION public.rh_option_definir(_cle text, _valeur jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.rh_int_garde();
  IF NOT (CASE _cle WHEN 'signature_lien' THEN _valeur IN ('"ouvert"', '"ferme"') WHEN 'coupe_mois' THEN jsonb_typeof(_valeur) = 'boolean' WHEN 'delai_signature' THEN jsonb_typeof(_valeur) = 'number' AND _valeur::text::numeric BETWEEN 0 AND 15 WHEN 'certification' THEN jsonb_typeof(_valeur) = 'string' AND char_length(_valeur #>> '{}') <= 60 WHEN 'mail_rh' THEN jsonb_typeof(_valeur) = 'string' AND _valeur #>> '{}' ~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' WHEN 'mention_signataire' THEN jsonb_typeof(_valeur) = 'string' AND char_length(btrim(_valeur #>> '{}')) BETWEEN 5 AND 90 WHEN 'signataires' THEN jsonb_typeof(_valeur) = 'array' ELSE false END) THEN RAISE EXCEPTION 'Réglage invalide'; END IF;
  IF _cle IN ('signataires','signature_lien','mention_signataire') AND NOT public.is_admin() THEN RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501'; END IF;
  IF _cle = 'signataires' AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(_valeur) t WHERE NOT public.has_role(t::uuid, 'admin')) THEN RAISE EXCEPTION 'Un signataire doit être administrateur'; END IF;
  UPDATE public.rh_options SET valeur = _valeur, maj_le = now(), maj_par = auth.uid() WHERE cle = _cle; PERFORM public.rh_int_noter('reglage', NULL, NULL, jsonb_build_object('cle', _cle)); END $$;
CREATE FUNCTION public.rh_modele_enregistrer(_id uuid, _genre text, _nom text, _corps text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v uuid; b text; BEGIN PERFORM public.rh_int_garde();
  SELECT string_agg(DISTINCT r[1], ', ') INTO b FROM regexp_matches(_corps, '\{\{([^}]*)\}\}', 'g') r WHERE r[1] NOT IN ('numero','salarie','adresse','naissance','poste','categorie','classification','chantiers','numero_objet','lieu','debut','fin','taux','emission','duree_travail','certification','mail_rh','contrat_initial'); IF b IS NOT NULL THEN RAISE EXCEPTION 'Blanc inconnu dans le texte : %', b; END IF;
  -- Un modèle actif ou ancien ne se réécrit pas : l'enregistrer crée une nouvelle version, en brouillon.
  UPDATE public.rh_modeles SET nom = btrim(_nom), corps = _corps WHERE id = _id AND statut = 'brouillon' RETURNING id INTO v; IF v IS NULL THEN INSERT INTO public.rh_modeles (genre, nom, corps, cree_par) VALUES (_genre, btrim(_nom), _corps, auth.uid()) RETURNING id INTO v; END IF; PERFORM public.rh_int_noter('modele', NULL, NULL, jsonb_build_object('modele', v)); RETURN v; END $$;
CREATE FUNCTION public.rh_modele_activer(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m public.rh_modeles; BEGIN PERFORM public.rh_int_garde(); IF NOT public.is_admin() THEN RAISE EXCEPTION 'Un administrateur active le modèle, après la relecture de la RH' USING ERRCODE = '42501'; END IF; SELECT * INTO m FROM public.rh_modeles WHERE id = _id; IF m.id IS NULL THEN RAISE EXCEPTION 'Modèle introuvable'; END IF;
  IF m.genre = 'contrat' AND (SELECT count(*) FROM unnest(ARRAY['salarie','poste','chantiers','debut','fin','taux']) k WHERE strpos(m.corps, '{{' || k || '}}') = 0) > 0 THEN RAISE EXCEPTION 'Il manque un blanc obligatoire : salarié, poste, chantiers, début, fin ou taux'; END IF;
  UPDATE public.rh_modeles SET statut = 'ancien' WHERE genre = m.genre AND statut = 'actif' AND id <> _id; UPDATE public.rh_modeles SET statut = 'actif', active_le = now(), active_par = auth.uid() WHERE id = _id; PERFORM public.rh_int_noter('modele_actif', NULL, NULL, jsonb_build_object('modele', _id)); END $$;

-- L'accueil de la RH : ce qui attend, tout de suite. Des nombres et des noms, jamais un montant.
CREATE FUNCTION public.rh_accueil() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE d date := public.heures_int_aujourdhui(); p jsonb; mp date := (date_trunc('month', d) - interval '1 month')::date; v_an integer := extract(year FROM d);
BEGIN
  PERFORM public.rh_int_garde(); p := public.rh_int_propositions(d - 14, d + 45);
  RETURN (WITH s AS MATERIALIZED (SELECT * FROM public.rh_int_sans_contrat(least(date_trunc('month', d)::date, d - 6), d + 7)), c AS MATERIALIZED (SELECT c.*, public.rh_int_statut(c) AS st FROM public.rh_contrats c WHERE c.date_fin >= d - 60)
    SELECT jsonb_build_object('aujourdhui', d, 'signataire', public.rh_int_signataire(),
      'a_preparer', (SELECT count(*) FROM jsonb_array_elements(p) x WHERE x->>'genre' = 'creer'), 'a_ajuster', (SELECT count(*) FROM jsonb_array_elements(p) x WHERE x->>'genre' <> 'creer'), 'urgents', (SELECT count(*) FROM jsonb_array_elements(p) x WHERE x->>'genre' = 'creer' AND x->>'urgence' <> 'normal'),
      'demandes', (SELECT count(*) FROM public.rh_demandes q WHERE q.statut = 'a_traiter'), 'a_figer', (SELECT count(*) FROM c WHERE c.st = 'brouillon'), 'a_envoyer', (SELECT count(*) FROM c WHERE c.st = 'pret'), 'en_attente', (SELECT count(*) FROM c WHERE c.st = 'envoye'), 'refuses', (SELECT count(*) FROM c WHERE c.st = 'refuse'),
      'en_retard', (SELECT count(*) FROM c WHERE c.st IN ('envoye','pret','brouillon') AND c.date_debut <= d), 'a_signer_employeur', (SELECT count(*) FROM c WHERE c.st IN ('pret','envoye','a_contresigner') AND c.signe_employeur_le IS NULL),
      'dpae', (SELECT count(*) FROM c WHERE c.dpae_le IS NULL AND c.st NOT IN ('annule','remplace','reprise','refuse') AND c.date_debut <= public.rh_int_ouvres_apres(d, 2)), 'dpae_retard', (SELECT count(*) FROM c WHERE c.dpae_le IS NULL AND c.st NOT IN ('annule','remplace','reprise','refuse') AND c.date_debut <= d),
      'sur_place_sans', (SELECT coalesce(jsonb_agg(z.n ORDER BY z.n), '[]'::jsonb) FROM (SELECT DISTINCT e.prenom || ' ' || e.nom AS n FROM s JOIN public.employes e ON e.id = s.employe_id WHERE s.jour = d AND s.etat <> 'signe') z), 'mois_sans_personnes', (SELECT count(DISTINCT s.employe_id) FROM s WHERE s.jour BETWEEN date_trunc('month', d)::date AND d AND s.etat <> 'signe'), 'mois_sans_heures', (SELECT coalesce(trim_scale(sum(s.faites + s.prevues)), 0) FROM s WHERE s.jour BETWEEN date_trunc('month', d)::date AND d AND s.etat <> 'signe'),
      'fiches', (SELECT count(*) FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND public.rh_int_statut_personne(e) = 'intermittent' AND jsonb_array_length(public.rh_int_manques(e)) > 0), 'a_preciser', (SELECT count(*) FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND public.rh_int_statut_personne(e) = 'a_preciser'),
      'pieces', (SELECT coalesce(jsonb_agg(jsonb_build_object('personne', e.prenom || ' ' || e.nom, 'piece', q.piece, 'expire_le', q.expire_le) ORDER BY q.expire_le), '[]'::jsonb) FROM public.rh_pieces q JOIN public.employes e ON e.id = q.employe_id AND e.actif WHERE q.expire_le <= d + 30),
      -- Article 4.3.3 : 152 jours par an sur les deux dernières années civiles. Exact seulement si l'historique des contrats est complet.
      'cdi', (SELECT coalesce(jsonb_agg(jsonb_build_object('personne', z.n, 'avant', z.a, 'an', z.b) ORDER BY z.b DESC), '[]'::jsonb) FROM (SELECT e.prenom || ' ' || e.nom AS n, public.rh_int_jours_an(e.id, v_an - 1) AS a, public.rh_int_jours_an(e.id, v_an) AS b FROM public.employes e WHERE e.actif AND EXISTS (SELECT 1 FROM public.rh_contrats q WHERE q.employe_id = e.id)) z WHERE z.b >= 130 OR z.a >= 152),
      'paie', (SELECT jsonb_build_object('mois', mp, 'arrete', EXISTS (SELECT 1 FROM public.heures_mois h WHERE h.mois = mp AND h.arrete), 'personnes', count(DISTINCT l.employe_id), 'transmis', (SELECT count(*) FROM public.rh_paie r WHERE r.mois = mp AND r.etape = 'transmis'), 'aem', (SELECT count(*) FROM public.rh_paie r WHERE r.mois = mp AND r.etape = 'aem'), 'aem_avant', (date_trunc('month', d)::date + 14)) FROM public.heures_int_toutes l WHERE l.jour >= mp AND l.jour < date_trunc('month', d)::date)));
END $$;
CREATE FUNCTION public.rh_compte() RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE d date := public.heures_int_aujourdhui(); BEGIN PERFORM public.rh_int_garde(); RETURN (SELECT count(*) FROM jsonb_array_elements(public.rh_int_propositions(d - 14, d + 14)) x WHERE x->>'genre' = 'creer') + (SELECT count(*) FROM public.rh_demandes q WHERE q.statut = 'a_traiter'); END $$;

-- Droits : les outils internes à personne, les fonctions de la RH aux comptes connectés (elles vérifient le rôle), les trois du lien à tous.
DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS s, p.proname AS n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND (p.proname LIKE 'rh\_%' OR p.proname LIKE 'contrat\_public\_%') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.s);
    IF f.n LIKE 'contrat\_public\_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated', f.s); ELSIF f.n NOT LIKE 'rh\_int\_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.s); END IF;
  END LOOP; END $$;
