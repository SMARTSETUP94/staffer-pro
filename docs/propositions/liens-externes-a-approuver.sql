-- Lot 2.30 « Un lien, une question ». PROPOSITION : rien n'est appliqué sans l'accord de Gabin.
--
-- Additif : cinq tables fermées, des fonctions appelées par le seul serveur, la ligne d'interrupteur éteinte.
-- Aucune fonction, table ni règle existante n'est modifiée. Indépendant des propositions des lots 2.26 à 2.29.
-- UN DROIT NOUVEAU, à approuver : « Noter la date promise » (liens_srv_noter_date) écrit la seule date promise d'une
-- commande de comptabilité, même saisie par un collègue, depuis une demande de livraison que la personne peut lire.
-- Après application, créer le stockage privé « liens-externes » (15 Mo par fichier ; PDF, JPEG, PNG) avec l'outil de
-- stockage, sans aucune règle d'accès : seul le serveur y lit et y écrit.
--
-- La règle : un lien ne lit jamais la base. Il montre une copie figée et reçoit une réponse.

DO $garde$ BEGIN
 IF to_regclass('public.liens_demandes') IS NOT NULL THEN RAISE EXCEPTION 'Proposition déjà appliquée'; END IF;
END $garde$;

-- 1. Les tables.

-- Le sel des limites : l'adresse IP n'est jamais gardée en clair.
CREATE TABLE public.liens_options (
 seul boolean PRIMARY KEY DEFAULT true CHECK (seul),
 sel text NOT NULL DEFAULT gen_random_uuid()::text || gen_random_uuid()::text
);
INSERT INTO public.liens_options DEFAULT VALUES;

CREATE TABLE public.liens_demandes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 affaire_id uuid NOT NULL REFERENCES public.affaires(id),
 genre text NOT NULL CHECK (genre IN ('commande','accord','livraison')),
 langue text NOT NULL CHECK (langue IN ('fr','en')),
 jeton_empreinte text NOT NULL UNIQUE CHECK (jeton_empreinte ~ '^[0-9a-f]{64}$'),
 titre text NOT NULL CHECK (char_length(titre) BETWEEN 1 AND 240),
 copie jsonb NOT NULL, -- exactement ce que la page montre
 devis_id uuid,        -- commande : le devis montré
 piece_id uuid,        -- livraison : la commande de comptabilité, si elle existe
 date_voulue date,
 cree_par uuid NOT NULL,
 cree_le timestamptz NOT NULL DEFAULT now(),
 expire_le timestamptz NOT NULL,
 ouvert_le timestamptz,
 repondu_le timestamptz,
 ferme_le timestamptz,
 ferme_par uuid,
 enregistre_le timestamptz,
 enregistre_par uuid,
 enregistre jsonb
);
CREATE INDEX liens_demandes_affaire ON public.liens_demandes (affaire_id, cree_le DESC);

CREATE TABLE public.liens_reponses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 demande_id uuid NOT NULL REFERENCES public.liens_demandes(id),
 cle uuid NOT NULL, -- une par envoi : le même envoi reçu deux fois ne compte qu'une fois
 contenu jsonb NOT NULL,
 cree_le timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE (demande_id, cle)
);

CREATE TABLE public.liens_fichiers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 demande_id uuid NOT NULL REFERENCES public.liens_demandes(id),
 sens text NOT NULL CHECK (sens IN ('montre','recu')),
 chemin text NOT NULL UNIQUE,
 nom text NOT NULL CHECK (char_length(nom) BETWEEN 1 AND 200),
 mime text NOT NULL CHECK (mime IN ('application/pdf','image/jpeg','image/png')),
 taille integer NOT NULL CHECK (taille BETWEEN 1 AND 15728640),
 empreinte text NOT NULL CHECK (empreinte ~ '^[0-9a-f]{64}$'),
 ordre integer NOT NULL DEFAULT 0,
 source_document_id uuid,
 source_empreinte text CHECK (source_empreinte ~ '^[0-9a-f]{64}$'),
 cle uuid,
 reponse_id uuid REFERENCES public.liens_reponses(id),
 cree_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX liens_fichiers_demande ON public.liens_fichiers (demande_id);
CREATE INDEX liens_fichiers_reponse ON public.liens_fichiers (reponse_id);

CREATE TABLE public.liens_limites (cle text NOT NULL, fenetre timestamptz NOT NULL, nb integer NOT NULL DEFAULT 0, PRIMARY KEY (cle, fenetre));

ALTER TABLE public.liens_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.liens_demandes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.liens_reponses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.liens_fichiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.liens_limites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.liens_options, public.liens_demandes, public.liens_reponses, public.liens_fichiers, public.liens_limites
 FROM PUBLIC, anon, authenticated, service_role;

-- L'interrupteur, éteint. L'essai se limite à des comptes : enabled_for_user_ids.
INSERT INTO public.feature_flags (flag_key, description, enabled_globally, enabled_for_user_ids, enabled_for_roles)
VALUES ('liens_externes', 'Liens à envoyer au client ou au fournisseur (« Demandes et accords »). Essai : ajouter des comptes.', false, '{}', '{}')
ON CONFLICT (flag_key) DO NOTHING;

-- 2. Ce qui ne se modifie pas et ne se supprime pas.

CREATE FUNCTION public.liens_int_figer() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $fn$
DECLARE libres text[] := ARRAY['ouvert_le','repondu_le','ferme_le','ferme_par','enregistre_le','enregistre_par','enregistre'];
BEGIN
 IF TG_OP = 'TRUNCATE' THEN RAISE EXCEPTION 'Rien ne se supprime : on ferme' USING ERRCODE = '42501'; END IF;
 IF TG_TABLE_NAME = 'liens_reponses' THEN
  RAISE EXCEPTION 'Une réponse ne se modifie pas et ne se supprime pas' USING ERRCODE = '42501';
 ELSIF TG_TABLE_NAME = 'liens_demandes' THEN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Rien ne se supprime : on ferme' USING ERRCODE = '42501'; END IF;
  IF (to_jsonb(NEW) - libres) IS DISTINCT FROM (to_jsonb(OLD) - libres)
     OR (OLD.ouvert_le IS NOT NULL AND NEW.ouvert_le IS DISTINCT FROM OLD.ouvert_le)
     OR (OLD.repondu_le IS NOT NULL AND NEW.repondu_le IS DISTINCT FROM OLD.repondu_le)
     OR (OLD.ferme_le IS NOT NULL AND NEW.ferme_le IS DISTINCT FROM OLD.ferme_le)
  THEN RAISE EXCEPTION 'La copie d''un lien est figée' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
 ELSE
  -- Fichiers : seul un fichier reçu sans réponse s'efface ; seule la réponse qui le reprend s'ajoute.
  IF TG_OP = 'DELETE' THEN
   IF OLD.sens <> 'recu' OR OLD.reponse_id IS NOT NULL THEN RAISE EXCEPTION 'Ce fichier est gardé' USING ERRCODE = '42501'; END IF;
   RETURN OLD;
  END IF;
  IF OLD.reponse_id IS NOT NULL OR (to_jsonb(NEW) - 'reponse_id') IS DISTINCT FROM (to_jsonb(OLD) - 'reponse_id')
  THEN RAISE EXCEPTION 'Un fichier ne se remplace pas' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
 END IF;
 RETURN NULL;
END;
$fn$;
CREATE TRIGGER liens_reponses_figees BEFORE UPDATE OR DELETE ON public.liens_reponses FOR EACH ROW EXECUTE FUNCTION public.liens_int_figer();
CREATE TRIGGER liens_reponses_vidage BEFORE TRUNCATE ON public.liens_reponses FOR EACH STATEMENT EXECUTE FUNCTION public.liens_int_figer();
CREATE TRIGGER liens_demandes_figees BEFORE UPDATE OR DELETE ON public.liens_demandes FOR EACH ROW EXECUTE FUNCTION public.liens_int_figer();
CREATE TRIGGER liens_demandes_vidage BEFORE TRUNCATE ON public.liens_demandes FOR EACH STATEMENT EXECUTE FUNCTION public.liens_int_figer();
CREATE TRIGGER liens_fichiers_figes BEFORE UPDATE OR DELETE ON public.liens_fichiers FOR EACH ROW EXECUTE FUNCTION public.liens_int_figer();
CREATE TRIGGER liens_fichiers_vidage BEFORE TRUNCATE ON public.liens_fichiers FOR EACH STATEMENT EXECUTE FUNCTION public.liens_int_figer();

-- 3. Les textes : ni montant, ni IBAN, ni carte, ni balise, ni lien. En sortie, ni portable non plus.

CREATE FUNCTION public.liens_int_iban(_t text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $fn$
DECLARE u text := upper(_t); i integer; n integer; c text; r integer; k text;
BEGIN
 FOR i IN 1..greatest(char_length(u) - 14, 0) LOOP
  CONTINUE WHEN substr(u, i, 4) !~ '^[A-Z]{2}[0-9]{2}$' OR (i > 1 AND substr(u, i - 1, 1) ~ '[A-Z0-9]');
  n := CASE substr(u, i, 2) WHEN 'FR' THEN 27 WHEN 'MC' THEN 27 WHEN 'DE' THEN 22 WHEN 'GB' THEN 22 WHEN 'IE' THEN 22
   WHEN 'BE' THEN 16 WHEN 'NL' THEN 18 WHEN 'DK' THEN 18 WHEN 'FI' THEN 18 WHEN 'NO' THEN 15 WHEN 'ES' THEN 24 WHEN 'SE' THEN 24
   WHEN 'CZ' THEN 24 WHEN 'RO' THEN 24 WHEN 'AD' THEN 24 WHEN 'SK' THEN 24 WHEN 'IT' THEN 27 WHEN 'SM' THEN 27 WHEN 'GR' THEN 27
   WHEN 'CH' THEN 21 WHEN 'LI' THEN 21 WHEN 'HR' THEN 21 WHEN 'LU' THEN 20 WHEN 'AT' THEN 20 WHEN 'EE' THEN 20 WHEN 'LT' THEN 20
   WHEN 'PT' THEN 25 WHEN 'PL' THEN 28 WHEN 'HU' THEN 28 WHEN 'CY' THEN 28 WHEN 'LV' THEN 21 WHEN 'BG' THEN 22 WHEN 'MT' THEN 31
   WHEN 'SI' THEN 19 WHEN 'IS' THEN 26 WHEN 'TR' THEN 26 WHEN 'MA' THEN 28 WHEN 'TN' THEN 24 WHEN 'AE' THEN 23 END;
  CONTINUE WHEN n IS NULL;
  c := left(regexp_replace(substr(u, i, 2 * n), '[[:space:]\u00a0\u202f./-]', '', 'g'), n);
  CONTINUE WHEN char_length(c) < n OR c !~ '^[A-Z0-9]+$';
  c := substr(c, 5) || left(c, 4); r := 0;
  FOREACH k IN ARRAY regexp_split_to_array(c, '') LOOP
   IF k ~ '[0-9]' THEN r := (r * 10 + k::integer) % 97; ELSE r := (r * 100 + ascii(k) - 55) % 97; END IF;
  END LOOP;
  IF r = 1 THEN RETURN true; END IF;
 END LOOP;
 RETURN false;
END;
$fn$;

-- Les préfixes de carte bancaire avec la clé de Luhn : un SIRET (14 chiffres) n'en est jamais une.
CREATE FUNCTION public.liens_int_carte(_t text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $fn$
DECLARE m text[]; g text[]; c text; i integer; j integer; k integer; s integer; d integer;
BEGIN
 FOR m IN SELECT regexp_matches(_t, '[0-9]+(?:[ \u00a0.-][0-9]+)*', 'g') LOOP
  g := regexp_split_to_array(m[1], '[ \u00a0.-]');
  FOR i IN 1..array_length(g, 1) LOOP
   c := '';
   FOR j IN i..array_length(g, 1) LOOP
    c := c || g[j];
    EXIT WHEN char_length(c) > 19;
    CONTINUE WHEN c !~ '^(4([0-9]{12}|[0-9]{15}|[0-9]{18})|5[1-5][0-9]{14}|2(22[1-9]|2[3-9][0-9]|[3-6][0-9]{2}|7[01][0-9]|720)[0-9]{12}|3[47][0-9]{13}|6(011|5[0-9]{2})[0-9]{12})$';
    s := 0;
    FOR k IN 1..char_length(c) LOOP
     d := substr(c, char_length(c) - k + 1, 1)::integer;
     IF k % 2 = 0 THEN d := d * 2; IF d > 9 THEN d := d - 9; END IF; END IF;
     s := s + d;
    END LOOP;
    IF s % 10 = 0 THEN RETURN true; END IF;
   END LOOP;
  END LOOP;
 END LOOP;
 RETURN false;
END;
$fn$;

-- NULL : le texte passe. Sinon le motif du refus.
CREATE FUNCTION public.liens_int_texte(_t text, _sortant boolean) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $fn$
 SELECT CASE
  WHEN _t IS NULL OR _t = '' THEN NULL
  WHEN _t ~* '[0-9][[:space:]\u00a0\u202f]*[km]?[[:space:]\u00a0\u202f]*(€|(eur|euros?|ttc|ht)(?![[:alnum:]])|h\.t\.?|t\.t\.c\.?)'
    OR _t ~* '(€|(?<![[:alnum:]])(eur|euros?|ttc|ht|h\.t\.|t\.t\.c\.))[[:space:]\u00a0\u202f]*[:=]?[[:space:]\u00a0\u202f]*[0-9]' THEN 'prix'
  WHEN public.liens_int_iban(_t) THEN 'iban'
  WHEN public.liens_int_carte(_t) THEN 'carte'
  WHEN _t ~ '<[[:space:]]*[/!?]?[[:alpha:]]' THEN 'balise'
  WHEN _t ~* '(https?:|ftp:|javascript:|data:|://|www\.)' THEN 'lien'
  WHEN _sortant AND _t ~ '(?<![0-9])(\+33[ \u00a0.-]?(\(0\))?|0033|0)[ \u00a0.-]?[67]([ \u00a0.-]?[0-9]{2}){4}(?![0-9])' THEN 'portable'
 END;
$fn$;

CREATE FUNCTION public.liens_int_refus_phrase(_motif text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $fn$
 SELECT CASE _motif
  WHEN 'prix' THEN 'Un montant ne passe jamais par un lien.'
  WHEN 'iban' THEN 'Un IBAN ne passe jamais par un lien.'
  WHEN 'carte' THEN 'Un numéro de carte ne passe jamais par un lien.'
  WHEN 'balise' THEN 'Le texte contient une balise (« < » suivi d’une lettre).'
  WHEN 'lien' THEN 'Le texte contient une adresse internet.'
  WHEN 'portable' THEN 'Un numéro de portable ne passe jamais par un lien.'
 END;
$fn$;

-- Tous les textes d'un objet ; rend le premier motif de refus.
CREATE FUNCTION public.liens_int_controle(_v jsonb, _sortant boolean) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $fn$
 SELECT public.liens_int_texte(x #>> '{}', _sortant) FROM jsonb_path_query(_v, 'strict $.**') x
 WHERE jsonb_typeof(x) = 'string' AND public.liens_int_texte(x #>> '{}', _sortant) IS NOT NULL LIMIT 1;
$fn$;

-- 4. Qui peut quoi.

CREATE FUNCTION public.liens_int_actif(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT EXISTS (SELECT 1 FROM public.feature_flags f WHERE f.flag_key = 'liens_externes' AND (
   f.enabled_globally OR _uid = ANY (f.enabled_for_user_ids)
   OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _uid AND r.role::text = ANY (f.enabled_for_roles))));
$fn$;

-- Les genres que ce compte peut créer et lire sur cette affaire. L'atelier, les intermittents et les écrans n'en ont aucun.
CREATE FUNCTION public.liens_int_genres(_uid uuid, _affaire uuid) RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 WITH a AS (SELECT x.* FROM public.affaires x WHERE x.id = _affaire),
 bureau AS (SELECT EXISTS (SELECT 1 FROM public.user_roles r JOIN public.role_capabilities c ON c.role = r.role
    WHERE r.user_id = _uid AND c.capability = 'section.affaires' AND c.granted)
   AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _uid AND r.role::text = 'ecran_atelier') AS oui)
 SELECT CASE
  WHEN NOT bureau.oui THEN '{}'::text[]
  WHEN EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _uid AND r.role::text = 'admin')
    OR a.charge_affaires_id = _uid OR a.chef_projet_id = _uid
    OR EXISTS (SELECT 1 FROM public.affaire_roles p JOIN public.employes e ON e.id = p.employe_id
       WHERE p.affaire_id = a.id AND p.role::text IN ('charge_affaires','responsable_projet') AND e.profile_id = _uid)
   THEN ARRAY['commande','accord','livraison']
  WHEN EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _uid AND r.role::text IN ('bureau_etude','comptable')) THEN ARRAY['livraison']
  ELSE '{}'::text[] END
 FROM a, bureau;
$fn$;

-- La demande, si ce compte peut la lire ; sinon une erreur sans détail.
CREATE FUNCTION public.liens_int_demande(_compte uuid, _id uuid) RETURNS public.liens_demandes LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE d public.liens_demandes;
BEGIN
 SELECT * INTO d FROM public.liens_demandes WHERE id = _id;
 IF d.id IS NULL OR NOT public.liens_int_actif(_compte) OR NOT coalesce(d.genre = ANY (public.liens_int_genres(_compte, d.affaire_id)), false)
 THEN RAISE EXCEPTION 'Demande introuvable ou droits insuffisants' USING ERRCODE = '42501'; END IF;
 RETURN d;
END;
$fn$;

-- 5. La copie montrée : construite ici, la même pour la relecture et pour le lien.

CREATE FUNCTION public.liens_int_champ(_j jsonb, _cle text, _nom text, _max integer, _obligatoire boolean) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $fn$
DECLARE t text := btrim(coalesce(_j ->> _cle, ''), E' \n\r\t');
BEGIN
 IF t = '' AND _obligatoire THEN RAISE EXCEPTION '% : à remplir', _nom USING ERRCODE = '22023'; END IF;
 IF char_length(t) > _max THEN RAISE EXCEPTION '% : % caractères au plus', _nom, _max USING ERRCODE = '22023'; END IF;
 RETURN t;
END;
$fn$;

-- Les documents qu'on peut montrer. Écartés d'office : devis Set Up, offres fournisseur, bons de commande et pièces de
-- comptabilité (ils portent des montants).
CREATE FUNCTION public.liens_int_documents(_affaire uuid)
RETURNS TABLE (id uuid, nom text, categorie text, mime text, taille bigint, chemin text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT d.id, left(coalesce(nullif(btrim(d.nom_lisible), ''), d.filename), 200), coalesce(d.categorie, p.categorie), d.mime_type, d.taille_bytes, d.storage_path
 FROM public.affaire_documents d LEFT JOIN public.affaire_documents p ON p.id = d.document_parent_id
 WHERE d.affaire_id = _affaire AND d.deleted_at IS NULL AND d.mime_type IN ('application/pdf','image/jpeg','image/png')
  AND d.taille_bytes BETWEEN 1 AND 15728640
  AND coalesce(d.categorie, '') NOT IN ('devis_setup','offre_fournisseur') AND coalesce(p.categorie, '') NOT IN ('devis_setup','offre_fournisseur')
  AND NOT EXISTS (SELECT 1 FROM public.affaire_bons_commande b WHERE b.document_id IN (d.id, d.document_parent_id))
  AND NOT EXISTS (SELECT 1 FROM public.compta_pieces c WHERE c.document_id IN (d.id, d.document_parent_id));
$fn$;

CREATE FUNCTION public.liens_int_copie(_affaire uuid, _genre text, _d jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE c jsonb; a public.affaires; num text; le date; v record; ids uuid[]; lignes jsonb := '[]'; l jsonb; motif text; fichiers jsonb := '[]'; i integer;
BEGIN
 IF jsonb_typeof(_d) IS DISTINCT FROM 'object' OR octet_length(_d::text) > 30000 THEN RAISE EXCEPTION 'Demande mal formée' USING ERRCODE = '22023'; END IF;
 SELECT * INTO a FROM public.affaires WHERE id = _affaire;
 IF _genre = 'commande' THEN
  IF nullif(_d ->> 'devis_id', '') IS NOT NULL THEN
   SELECT q.numero, coalesce(q.date_devis, q.date_envoi) INTO num, le FROM public.devis q
    WHERE q.id = (_d ->> 'devis_id')::uuid AND q.affaire_id = _affaire AND NOT q.est_modele AND q.supprime_le IS NULL;
   IF num IS NULL THEN RAISE EXCEPTION 'Devis absent de cette affaire' USING ERRCODE = '22023'; END IF;
  END IF;
  num := coalesce(num, public.liens_int_champ(_d, 'devis_numero', 'Numéro du devis', 40, true));
  le := coalesce(le, nullif(_d ->> 'devis_date', '')::date);
  IF le IS NULL THEN RAISE EXCEPTION 'Date du devis : à remplir' USING ERRCODE = '22023'; END IF;
  c := jsonb_build_object('projet', public.liens_int_champ(_d, 'projet', 'Nom du projet', 160, true), 'devis_numero', num, 'devis_date', le);
 ELSIF _genre = 'accord' THEN
  IF coalesce(_d ->> 'objet', '') NOT IN ('esquisse','teinte','bat','atelier','depart') THEN RAISE EXCEPTION 'Choisir de quoi il s''agit' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(_d -> 'documents') IS DISTINCT FROM 'array' OR jsonb_array_length(_d -> 'documents') NOT BETWEEN 1 AND 6
  THEN RAISE EXCEPTION 'Un à six documents' USING ERRCODE = '22023'; END IF;
  ids := ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(_d -> 'documents') WITH ORDINALITY t(x, o) ORDER BY o);
  IF (SELECT count(DISTINCT u) FROM unnest(ids) u) <> cardinality(ids) THEN RAISE EXCEPTION 'Le même document deux fois' USING ERRCODE = '22023'; END IF;
  FOR i IN 1..cardinality(ids) LOOP
   SELECT * INTO v FROM public.liens_int_documents(_affaire) q WHERE q.id = ids[i];
   IF v.id IS NULL THEN RAISE EXCEPTION 'Ce document ne peut pas être montré (absent, trop lourd, autre format, ou porteur d''un montant)' USING ERRCODE = '22023'; END IF;
   IF v.categorie IS NULL AND coalesce(_d ->> 'sans_prix', '') <> 'true'
   THEN RAISE EXCEPTION 'Un document n''a pas de catégorie : cocher « J’ai regardé : il n’y a aucun prix dedans »' USING ERRCODE = '22023'; END IF;
   fichiers := fichiers || jsonb_build_object('nom', v.nom);
  END LOOP;
  c := jsonb_build_object('objet', _d ->> 'objet', 'projet', public.liens_int_champ(_d, 'projet', 'Nom du projet', 160, true),
   'question', public.liens_int_champ(_d, 'question', 'La question', 200, true), 'fichiers', fichiers);
 ELSIF _genre = 'livraison' THEN
  IF nullif(_d ->> 'piece_id', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.compta_pieces p JOIN public.compta_ventilations q ON q.piece_id = p.id
     WHERE p.id = (_d ->> 'piece_id')::uuid AND q.affaire_id = _affaire AND p.genre = 'commande' AND p.annule_le IS NULL)
  THEN RAISE EXCEPTION 'Cette commande n''est pas sur ce chantier' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(_d -> 'lignes') IS DISTINCT FROM 'array' OR jsonb_array_length(_d -> 'lignes') NOT BETWEEN 1 AND 30
  THEN RAISE EXCEPTION 'Une à trente lignes' USING ERRCODE = '22023'; END IF;
  FOR l IN SELECT value FROM jsonb_array_elements(_d -> 'lignes') LOOP
   lignes := lignes || jsonb_build_object('designation', public.liens_int_champ(l, 'designation', 'Désignation', 200, true),
    'quantite', public.liens_int_champ(l, 'quantite', 'Quantité', 20, false), 'unite', public.liens_int_champ(l, 'unite', 'Unité', 20, false));
  END LOOP;
  le := nullif(_d ->> 'date_voulue', '')::date;
  IF le IS NULL THEN RAISE EXCEPTION 'Date voulue : à remplir' USING ERRCODE = '22023'; END IF;
  -- Quantité et unité se lisent ensemble : « 1200 » et « € » ne passent pas non plus.
  SELECT public.liens_int_texte(concat_ws(' ', x ->> 'quantite', x ->> 'unite'), true) INTO motif
   FROM jsonb_array_elements(lignes) x WHERE public.liens_int_texte(concat_ws(' ', x ->> 'quantite', x ->> 'unite'), true) IS NOT NULL LIMIT 1;
  IF motif IS NOT NULL THEN RAISE EXCEPTION '%', public.liens_int_refus_phrase(motif) USING ERRCODE = '22023'; END IF;
  c := jsonb_build_object('reference', public.liens_int_champ(_d, 'reference', 'Notre référence', 80, true), 'lignes', lignes, 'date_voulue', le,
   'adresse', public.liens_int_champ(_d, 'adresse', 'Adresse de livraison', 400, true), 'chantier', a.numero,
   'facturer', jsonb_build_object('societe', public.liens_int_champ(_d, 'societe', 'Société à facturer', 160, true),
    'adresse', public.liens_int_champ(_d, 'societe_adresse', 'Adresse de facturation', 400, false),
    'siret', public.liens_int_champ(_d, 'societe_siret', 'SIRET', 20, false),
    'tva', public.liens_int_champ(_d, 'societe_tva', 'Numéro de TVA', 20, false)));
 ELSE RAISE EXCEPTION 'Genre inconnu' USING ERRCODE = '22023';
 END IF;
 motif := public.liens_int_controle(c, true);
 IF motif IS NOT NULL THEN RAISE EXCEPTION '%', public.liens_int_refus_phrase(motif) USING ERRCODE = '22023'; END IF;
 RETURN c;
END;
$fn$;

CREATE FUNCTION public.liens_int_ouvrable(_compte uuid, _affaire uuid, _genre text) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 IF NOT public.liens_int_actif(_compte) OR NOT coalesce(_genre = ANY (public.liens_int_genres(_compte, _affaire)), false)
 THEN RAISE EXCEPTION 'Droits insuffisants sur cette affaire' USING ERRCODE = '42501'; END IF;
 IF EXISTS (SELECT 1 FROM public.affaires WHERE id = _affaire AND archived_at IS NOT NULL) THEN RAISE EXCEPTION 'Chantier archivé' USING ERRCODE = '42501'; END IF;
END;
$fn$;

-- 6. Le bureau. _compte est le compte dont le serveur vient de vérifier la session.

CREATE FUNCTION public.liens_srv_droits(_compte uuid, _affaire uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT CASE WHEN public.liens_int_actif(_compte) AND cardinality(g) > 0 THEN jsonb_build_object('genres', g) END
 FROM (SELECT coalesce(public.liens_int_genres(_compte, _affaire), '{}') AS g) x;
$fn$;

-- De quoi préremplir le formulaire. Aucun montant.
CREATE FUNCTION public.liens_srv_formulaire(_compte uuid, _affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE g text[] := coalesce(public.liens_int_genres(_compte, _affaire), '{}'); r jsonb;
BEGIN
 IF NOT public.liens_int_actif(_compte) OR cardinality(g) = 0 THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('genres', g,
  'affaire', jsonb_build_object('numero', a.numero, 'nom', a.nom, 'lieu', a.lieu),
  'devis', CASE WHEN 'commande' = ANY (g) THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id', q.id, 'numero', q.numero, 'version', q.version, 'le', coalesce(q.date_devis, q.date_envoi)) ORDER BY q.numero DESC, q.version DESC)
    FROM public.devis q WHERE q.affaire_id = a.id AND NOT q.est_modele AND q.supprime_le IS NULL), '[]') ELSE '[]' END,
  'documents', CASE WHEN 'accord' = ANY (g) THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id', d.id, 'nom', d.nom, 'categorie', d.categorie, 'mime', d.mime, 'taille', d.taille) ORDER BY d.nom, d.id)
    FROM public.liens_int_documents(a.id) d), '[]') ELSE '[]' END,
  'commandes', CASE WHEN 'livraison' = ANY (g) THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'objet', p.objet, 'fournisseur', f.nom, 'le', p.le, 'promis_le', p.promis_le) ORDER BY p.le DESC, p.id)
    FROM public.compta_pieces p JOIN public.compta_fournisseurs f ON f.id = p.fournisseur_id
    WHERE p.genre = 'commande' AND p.annule_le IS NULL AND EXISTS (SELECT 1 FROM public.compta_ventilations v WHERE v.piece_id = p.id AND v.affaire_id = a.id)), '[]') ELSE '[]' END,
  'emetteur', (SELECT jsonb_build_object('societe', e.raison_sociale, 'adresse', concat_ws(', ', e.adresse_ligne1, concat_ws(' ', e.code_postal, e.ville)), 'siret', e.siret, 'tva', e.tva_intracom)
    FROM public.parametres_entreprise e LIMIT 1))
 INTO r FROM public.affaires a WHERE a.id = _affaire;
 RETURN r;
END;
$fn$;

-- La page telle que l'autre la verra, et les chemins des documents à copier (ils ne sortent pas du serveur).
CREATE FUNCTION public.liens_srv_preparer(_compte uuid, _affaire uuid, _genre text, _donnees jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE c jsonb;
BEGIN
 PERFORM public.liens_int_ouvrable(_compte, _affaire, _genre);
 c := public.liens_int_copie(_affaire, _genre, _donnees);
 RETURN jsonb_build_object('copie', c, 'documents', CASE WHEN _genre = 'accord' THEN
  (SELECT jsonb_agg(jsonb_build_object('id', d.id, 'chemin', d.chemin, 'mime', d.mime, 'nom', d.nom, 'taille', d.taille) ORDER BY x.o)
   FROM jsonb_array_elements_text(_donnees -> 'documents') WITH ORDINALITY x(v, o) JOIN public.liens_int_documents(_affaire) d ON d.id = x.v::uuid)
  ELSE '[]'::jsonb END);
END;
$fn$;

CREATE FUNCTION public.liens_srv_creer(_compte uuid, _affaire uuid, _genre text, _langue text, _jours integer, _donnees jsonb, _vu jsonb, _empreinte text, _fichiers jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE c jsonb; n uuid; t text; e timestamptz; f jsonb; i integer := 0;
BEGIN
 PERFORM public.liens_int_ouvrable(_compte, _affaire, _genre);
 IF _langue IS NULL OR _langue NOT IN ('fr','en') OR _jours IS NULL OR _jours NOT IN (7, 21, 60) THEN RAISE EXCEPTION 'Langue ou durée refusée' USING ERRCODE = '22023'; END IF;
 c := public.liens_int_copie(_affaire, _genre, _donnees);
 -- On ne crée que ce qui a été relu.
 IF _vu IS DISTINCT FROM c THEN RAISE EXCEPTION 'Les informations ont changé depuis la relecture : relisez la page' USING ERRCODE = '22023'; END IF;
 t := CASE _genre WHEN 'commande' THEN 'Commande · ' || (c ->> 'projet')
   WHEN 'accord' THEN CASE c ->> 'objet' WHEN 'esquisse' THEN 'Esquisse' WHEN 'teinte' THEN 'Teinte' WHEN 'bat' THEN 'Bon à tirer'
      WHEN 'atelier' THEN 'Visite à l’atelier' ELSE 'Départ de l’atelier' END || ' · ' || (c ->> 'projet')
   ELSE 'Livraison · ' || (c ->> 'reference') END;
 e := now() + make_interval(days => _jours);
 INSERT INTO public.liens_demandes (affaire_id, genre, langue, jeton_empreinte, titre, copie, devis_id, piece_id, date_voulue, cree_par, expire_le)
 VALUES (_affaire, _genre, _langue, _empreinte, left(t, 240), c,
  CASE WHEN _genre = 'commande' THEN nullif(_donnees ->> 'devis_id', '')::uuid END,
  CASE WHEN _genre = 'livraison' THEN nullif(_donnees ->> 'piece_id', '')::uuid END,
  CASE WHEN _genre = 'livraison' THEN (c ->> 'date_voulue')::date END, _compte, e)
 RETURNING id INTO n;
 IF _genre = 'accord' THEN
  IF jsonb_typeof(_fichiers) IS DISTINCT FROM 'array' OR jsonb_array_length(_fichiers) <> jsonb_array_length(_donnees -> 'documents')
  THEN RAISE EXCEPTION 'Copie des documents incomplète' USING ERRCODE = '22023'; END IF;
  FOR f IN SELECT value FROM jsonb_array_elements(_fichiers) LOOP
   IF f ->> 'document_id' IS DISTINCT FROM (_donnees -> 'documents' ->> i) OR coalesce(f ->> 'chemin', '') !~ '^montre/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png)$'
   THEN RAISE EXCEPTION 'Copie des documents incohérente' USING ERRCODE = '22023'; END IF;
   INSERT INTO public.liens_fichiers (demande_id, sens, chemin, nom, mime, taille, empreinte, ordre, source_document_id, source_empreinte)
   VALUES (n, 'montre', f ->> 'chemin', c -> 'fichiers' -> i ->> 'nom', f ->> 'mime', (f ->> 'taille')::integer, f ->> 'empreinte', i,
    (f ->> 'document_id')::uuid, f ->> 'source_empreinte');
   i := i + 1;
  END LOOP;
 ELSIF coalesce(jsonb_array_length(_fichiers), 0) <> 0 THEN RAISE EXCEPTION 'Aucun document pour cette demande' USING ERRCODE = '22023';
 END IF;
 RETURN jsonb_build_object('id', n, 'expire_le', e);
END;
$fn$;

-- Une demande et tout ce qu'elle a reçu, pour le bureau.
CREATE FUNCTION public.liens_int_vue(_d public.liens_demandes) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT jsonb_build_object('id', _d.id, 'affaire_id', _d.affaire_id, 'genre', _d.genre, 'langue', _d.langue, 'titre', _d.titre, 'copie', _d.copie,
  'devis_id', _d.devis_id, 'piece_id', _d.piece_id, 'date_voulue', _d.date_voulue,
  'cree_le', _d.cree_le, 'cree_par', (SELECT p.full_name FROM public.profiles p WHERE p.id = _d.cree_par),
  'expire_le', _d.expire_le, 'expire', _d.expire_le <= now(), 'ouvert_le', _d.ouvert_le, 'repondu_le', _d.repondu_le, 'ferme_le', _d.ferme_le,
  'enregistre_le', _d.enregistre_le, 'enregistre', _d.enregistre,
  'reponses', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'contenu', r.contenu, 'cree_le', r.cree_le) ORDER BY r.cree_le, r.id)
     FROM public.liens_reponses r WHERE r.demande_id = _d.id), '[]'),
  'fichiers', coalesce((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'sens', f.sens, 'nom', f.nom, 'mime', f.mime, 'taille', f.taille,
     'source_document_id', f.source_document_id, 'reponse_id', f.reponse_id) ORDER BY f.sens, f.ordre, f.cree_le, f.id)
     FROM public.liens_fichiers f WHERE f.demande_id = _d.id AND (f.sens = 'montre' OR f.reponse_id IS NOT NULL)), '[]'));
$fn$;

CREATE FUNCTION public.liens_srv_liste(_compte uuid, _affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE g text[] := coalesce(public.liens_int_genres(_compte, _affaire), '{}');
BEGIN
 IF NOT public.liens_int_actif(_compte) OR cardinality(g) = 0 THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('genres', g, 'demandes', coalesce((SELECT jsonb_agg(public.liens_int_vue(d) ORDER BY d.cree_le DESC, d.id)
   FROM (SELECT * FROM public.liens_demandes x WHERE x.affaire_id = _affaire AND x.genre = ANY (g) ORDER BY x.cree_le DESC, x.id LIMIT 200) d), '[]'));
END;
$fn$;

CREATE FUNCTION public.liens_srv_une(_compte uuid, _id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE d public.liens_demandes;
BEGIN
 d := public.liens_int_demande(_compte, _id);
 -- Les documents d'origine : de quoi dire « Le fichier a changé depuis cet accord ».
 RETURN public.liens_int_vue(d) || jsonb_build_object('sources', coalesce((SELECT jsonb_agg(jsonb_build_object('fichier_id', f.id,
    'empreinte', f.source_empreinte, 'chemin', a.storage_path, 'supprime', a.id IS NULL OR a.deleted_at IS NOT NULL) ORDER BY f.ordre)
   FROM public.liens_fichiers f LEFT JOIN public.affaire_documents a ON a.id = f.source_document_id WHERE f.demande_id = d.id AND f.sens = 'montre'), '[]'));
END;
$fn$;

CREATE FUNCTION public.liens_srv_fermer(_compte uuid, _id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE d public.liens_demandes;
BEGIN
 d := public.liens_int_demande(_compte, _id);
 UPDATE public.liens_demandes SET ferme_le = clock_timestamp(), ferme_par = _compte WHERE id = d.id AND ferme_le IS NULL;
 RETURN jsonb_build_object('ok', true);
END;
$fn$;

-- Noté par le bureau, après que le serveur a fait l'écriture métier avec les droits de la personne.
CREATE FUNCTION public.liens_srv_enregistrer(_compte uuid, _id uuid, _quoi jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE d public.liens_demandes;
BEGIN
 d := public.liens_int_demande(_compte, _id);
 IF d.repondu_le IS NULL THEN RAISE EXCEPTION 'Aucune réponse à enregistrer' USING ERRCODE = '22023'; END IF;
 IF d.genre <> 'livraison' AND d.enregistre_le IS NOT NULL THEN RAISE EXCEPTION 'Déjà enregistré' USING ERRCODE = '22023'; END IF;
 UPDATE public.liens_demandes SET enregistre_le = clock_timestamp(), enregistre_par = _compte, enregistre = _quoi WHERE id = d.id;
 RETURN jsonb_build_object('ok', true);
END;
$fn$;

-- « Noter la date promise ». La comptabilité ne laisse corriger une commande qu'à la comptable, à la direction ou à qui
-- l'a saisie : cette fonction n'écrit que la date promise, celle de la dernière réponse, sur la commande de la demande.
CREATE FUNCTION public.liens_srv_noter_date(_compte uuid, _id uuid, _reponse uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE d public.liens_demandes; r public.liens_reponses; p public.compta_pieces; jour date;
BEGIN
 d := public.liens_int_demande(_compte, _id);
 -- Verrouillée : une réponse du fournisseur ne peut pas s'intercaler.
 PERFORM 1 FROM public.liens_demandes WHERE id = d.id FOR UPDATE;
 IF d.genre <> 'livraison' OR d.piece_id IS NULL THEN RAISE EXCEPTION 'Aucune date à noter pour cette demande' USING ERRCODE = '22023'; END IF;
 SELECT * INTO r FROM public.liens_reponses WHERE demande_id = d.id ORDER BY cree_le DESC, id DESC LIMIT 1;
 IF r.id IS NULL OR r.id IS DISTINCT FROM _reponse THEN RAISE EXCEPTION 'Le fournisseur a répondu entre-temps : relisez' USING ERRCODE = '22023'; END IF;
 SELECT * INTO p FROM public.compta_pieces WHERE id = d.piece_id FOR UPDATE;
 IF p.id IS NULL OR p.genre <> 'commande' OR p.annule_le IS NOT NULL OR p.statut IN ('lot','payee')
    OR NOT EXISTS (SELECT 1 FROM public.compta_ventilations v WHERE v.piece_id = p.id AND v.affaire_id = d.affaire_id)
 THEN RAISE EXCEPTION 'Cette commande n''est plus modifiable sur ce chantier' USING ERRCODE = '22023'; END IF;
 jour := (r.contenu ->> 'date')::date;
 UPDATE public.compta_pieces SET promis_le = jour, maj_le = now() WHERE id = p.id;
 INSERT INTO public.compta_journal (par, geste, phrase, affaire_id, piece_id, detail)
 VALUES (_compte, 'piece_modifier', left(format('Commande %s : date promise notée au %s, d''après la réponse du fournisseur', coalesce(p.numero, p.objet, ''), to_char(jour, 'DD/MM/YYYY')), 500),
  d.affaire_id, p.id, jsonb_build_object('promis_le', jour, 'lien_demande', d.id, 'avant', p.promis_le));
 UPDATE public.liens_demandes SET enregistre_le = clock_timestamp(), enregistre_par = _compte,
  enregistre = jsonb_build_object('reponse_id', r.id, 'promis_le', jour) WHERE id = d.id;
 RETURN jsonb_build_object('ok', true);
END;
$fn$;

CREATE FUNCTION public.liens_srv_bureau_fichier(_compte uuid, _fichier uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE f public.liens_fichiers; d public.liens_demandes;
BEGIN
 SELECT * INTO f FROM public.liens_fichiers WHERE id = _fichier AND (sens = 'montre' OR reponse_id IS NOT NULL);
 IF f.id IS NULL THEN RETURN NULL; END IF;
 d := public.liens_int_demande(_compte, f.demande_id);
 RETURN jsonb_build_object('chemin', f.chemin, 'mime', f.mime, 'nom', f.nom, 'sens', f.sens);
END;
$fn$;

-- 7. La page publique. Le serveur passe l'empreinte du jeton ; rien d'autre n'identifie le lien.

CREATE FUNCTION public.liens_int_limite(_cle text, _max integer, _minutes integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE f timestamptz := to_timestamp(floor(extract(epoch FROM now()) / (_minutes * 60)) * _minutes * 60); n integer;
BEGIN
 INSERT INTO public.liens_limites AS l (cle, fenetre, nb) VALUES (_cle, f, 1) ON CONFLICT (cle, fenetre) DO UPDATE SET nb = l.nb + 1 RETURNING nb INTO n;
 DELETE FROM public.liens_limites WHERE fenetre < now() - interval '2 days';
 RETURN n <= _max;
END;
$fn$;

CREATE FUNCTION public.liens_int_adresse(_ip text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT 'ip:' || encode(sha256(convert_to(o.sel || coalesce(_ip, 'inconnue'), 'UTF8')), 'hex') FROM public.liens_options o;
$fn$;

CREATE FUNCTION public.liens_int_valide(_d public.liens_demandes) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT _d.id IS NOT NULL AND _d.ferme_le IS NULL AND _d.expire_le > now() AND public.liens_int_actif(_d.cree_par)
  AND (_d.genre = 'livraison' OR _d.repondu_le IS NULL);
$fn$;

CREATE FUNCTION public.liens_srv_ouvrir(_empreinte text, _ip text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE d public.liens_demandes;
BEGIN
 IF NOT public.liens_int_limite(public.liens_int_adresse(_ip) || ':voir', 120, 10) THEN RETURN jsonb_build_object('trop', true); END IF;
 SELECT * INTO d FROM public.liens_demandes WHERE jeton_empreinte = _empreinte;
 IF NOT coalesce(public.liens_int_valide(d), false) THEN RETURN jsonb_build_object('ok', false); END IF;
 UPDATE public.liens_demandes SET ouvert_le = clock_timestamp() WHERE id = d.id AND ouvert_le IS NULL;
 RETURN jsonb_build_object('ok', true, 'genre', d.genre, 'langue', d.langue, 'copie', d.copie, 'expire_le', d.expire_le,
  'fichiers', coalesce((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'nom', f.nom, 'mime', f.mime, 'taille', f.taille) ORDER BY f.ordre, f.id)
    FROM public.liens_fichiers f WHERE f.demande_id = d.id AND f.sens = 'montre'), '[]'),
  'derniere', (SELECT jsonb_build_object('type', r.contenu ->> 'type', 'date', r.contenu ->> 'date') FROM public.liens_reponses r
    WHERE r.demande_id = d.id AND d.genre = 'livraison' ORDER BY r.cree_le DESC, r.id DESC LIMIT 1));
END;
$fn$;

-- La réponse contrôlée : {contenu} ou {refus, champ}. N'écrit rien.
CREATE FUNCTION public.liens_int_reponse(_d public.liens_demandes, _c jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE r jsonb := '{}'; k text; v text; champs jsonb; motif text; ids uuid[]; f jsonb; le date; auj date := (now() AT TIME ZONE 'Europe/Paris')::date;
BEGIN
 IF jsonb_typeof(_c) IS DISTINCT FROM 'object' OR octet_length(_c::text) > 8000 THEN RETURN jsonb_build_object('refus', 'forme'); END IF;
 -- Les champs attendus, leur longueur et s'ils sont obligatoires.
 champs := CASE _d.genre
  WHEN 'commande' THEN '{"numero":[80,0],"mentions":[500,0],"societe":[160,1],"adresse":[200,0],"code_postal":[12,0],"ville":[80,0],"siren":[20,0],"tva":[20,0],"nom":[100,1],"fonction":[100,1]}'
  WHEN 'accord' THEN '{"mot":[1000,0],"nom":[100,1],"fonction":[100,1]}'
  ELSE '{"raison":[500,0],"nom":[100,0]}' END::jsonb;
 FOR k IN SELECT jsonb_object_keys(_c) LOOP
  IF NOT (champs ? k OR (_d.genre = 'commande' AND k IN ('sans_bon','fichiers','emails')) OR (_d.genre = 'accord' AND k = 'decision')
     OR (_d.genre = 'livraison' AND k IN ('type','date'))) THEN RETURN jsonb_build_object('refus', 'forme'); END IF;
 END LOOP;
 FOR k IN SELECT jsonb_object_keys(champs) LOOP
  v := btrim(coalesce(_c ->> k, ''), E' \n\r\t');
  IF v = '' AND (champs -> k ->> 1) = '1' THEN RETURN jsonb_build_object('refus', 'obligatoire', 'champ', k); END IF;
  IF char_length(v) > (champs -> k ->> 0)::integer THEN RETURN jsonb_build_object('refus', 'long', 'champ', k); END IF;
  r := r || jsonb_build_object(k, v);
 END LOOP;
 IF _d.genre = 'commande' THEN
  IF coalesce(jsonb_typeof(_c -> 'fichiers'), 'array') <> 'array' OR coalesce(jsonb_typeof(_c -> 'emails'), 'array') <> 'array'
  THEN RETURN jsonb_build_object('refus', 'forme'); END IF;
  IF jsonb_array_length(coalesce(_c -> 'emails', '[]')) > 5 OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(_c -> 'emails', '[]')) e
     WHERE char_length(e) > 254 OR e !~ '^[^@[:space:],;<>]+@[^@[:space:],;<>]+\.[^@[:space:],;<>]{2,}$') THEN RETURN jsonb_build_object('refus', 'email', 'champ', 'emails'); END IF;
  IF jsonb_array_length(coalesce(_c -> 'fichiers', '[]')) > 5 THEN RETURN jsonb_build_object('refus', 'nombre', 'champ', 'fichiers'); END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(_c -> 'fichiers', '[]')) x WHERE x !~ '^[0-9a-f-]{36}$') THEN RETURN jsonb_build_object('refus', 'forme'); END IF;
  ids := ARRAY(SELECT DISTINCT x::uuid FROM jsonb_array_elements_text(coalesce(_c -> 'fichiers', '[]')) x);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'nom', q.nom, 'empreinte', q.empreinte) ORDER BY q.cree_le, q.id), '[]') INTO f
   FROM public.liens_fichiers q WHERE q.id = ANY (ids) AND q.demande_id = _d.id AND q.sens = 'recu' AND q.reponse_id IS NULL;
  IF jsonb_array_length(f) <> cardinality(ids) THEN RETURN jsonb_build_object('refus', 'fichier', 'champ', 'fichiers'); END IF;
  IF coalesce(_c ->> 'sans_bon', '') = 'true' THEN
   IF cardinality(ids) > 0 THEN RETURN jsonb_build_object('refus', 'sans_bon', 'champ', 'fichiers'); END IF;
  ELSIF cardinality(ids) = 0 THEN RETURN jsonb_build_object('refus', 'bon', 'champ', 'fichiers');
  END IF;
  r := r || jsonb_build_object('sans_bon', coalesce(_c ->> 'sans_bon', '') = 'true', 'emails', coalesce(_c -> 'emails', '[]'), 'fichiers', f);
 ELSIF _d.genre = 'accord' THEN
  IF coalesce(_c ->> 'decision', '') NOT IN ('valide','changement') THEN RETURN jsonb_build_object('refus', 'obligatoire', 'champ', 'decision'); END IF;
  IF _c ->> 'decision' = 'changement' AND r ->> 'mot' = '' THEN RETURN jsonb_build_object('refus', 'obligatoire', 'champ', 'mot'); END IF;
 ELSE
  IF coalesce(_c ->> 'type', '') NOT IN ('confirme','propose','retard') THEN RETURN jsonb_build_object('refus', 'obligatoire', 'champ', 'type'); END IF;
  IF coalesce(_c ->> 'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RETURN jsonb_build_object('refus', 'date', 'champ', 'date'); END IF;
  BEGIN le := (_c ->> 'date')::date; EXCEPTION WHEN others THEN RETURN jsonb_build_object('refus', 'date', 'champ', 'date'); END;
  IF le < auj - 1 OR le > auj + 730 THEN RETURN jsonb_build_object('refus', 'date', 'champ', 'date'); END IF;
  IF _c ->> 'type' = 'retard' AND r ->> 'raison' = '' THEN RETURN jsonb_build_object('refus', 'obligatoire', 'champ', 'raison'); END IF;
  IF _c ->> 'type' = 'retard' AND _d.repondu_le IS NULL THEN RETURN jsonb_build_object('refus', 'forme'); END IF;
 END IF;
 -- Les textes saisis (le nom des fichiers reçus est écrit par nous).
 motif := public.liens_int_controle(r - 'fichiers', false);
 IF motif IS NOT NULL THEN RETURN jsonb_build_object('refus', motif); END IF;
 IF _d.genre = 'accord' THEN
  -- Ce qui a été validé : la question et l'empreinte de chaque fichier montré.
  r := r || jsonb_build_object('decision', _c ->> 'decision', 'question', _d.copie ->> 'question', 'fichiers',
   (SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'nom', q.nom, 'empreinte', q.empreinte) ORDER BY q.ordre, q.id), '[]')
    FROM public.liens_fichiers q WHERE q.demande_id = _d.id AND q.sens = 'montre'));
 ELSIF _d.genre = 'livraison' THEN
  r := r || jsonb_build_object('type', _c ->> 'type', 'date', le);
 END IF;
 RETURN jsonb_build_object('contenu', r);
END;
$fn$;

CREATE FUNCTION public.liens_srv_repondre(_empreinte text, _cle uuid, _contenu jsonb, _ip text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE d public.liens_demandes; a public.affaires; r jsonb; n uuid; u uuid;
BEGIN
 IF _cle IS NULL OR NOT public.liens_int_limite(public.liens_int_adresse(_ip) || ':envoi', 40, 10) THEN RETURN jsonb_build_object('trop', true); END IF;
 -- La ligne est verrouillée : deux réponses au même instant passent l'une après l'autre.
 SELECT * INTO d FROM public.liens_demandes WHERE jeton_empreinte = _empreinte FOR UPDATE;
 IF d.id IS NULL OR NOT public.liens_int_actif(d.cree_par) THEN RETURN jsonb_build_object('ok', false); END IF;
 IF EXISTS (SELECT 1 FROM public.liens_reponses WHERE demande_id = d.id AND cle = _cle) THEN RETURN jsonb_build_object('ok', true, 'deja', true); END IF;
 IF NOT public.liens_int_valide(d) THEN RETURN jsonb_build_object('ok', false); END IF;
 IF NOT public.liens_int_limite('lien:' || d.id, 40, 60) THEN RETURN jsonb_build_object('trop', true); END IF;
 r := public.liens_int_reponse(d, _contenu);
 IF r ? 'refus' THEN RETURN r; END IF;
 INSERT INTO public.liens_reponses (demande_id, cle, contenu) VALUES (d.id, _cle, r -> 'contenu') RETURNING id INTO n;
 IF d.genre = 'commande' THEN
  UPDATE public.liens_fichiers SET reponse_id = n WHERE demande_id = d.id AND id IN (SELECT (x ->> 'id')::uuid FROM jsonb_array_elements(r -> 'contenu' -> 'fichiers') x);
 END IF;
 UPDATE public.liens_demandes SET repondu_le = clock_timestamp() WHERE id = d.id AND repondu_le IS NULL;
 -- Prévenir qui a créé le lien et le chargé d'affaires. Aucun mail.
 SELECT * INTO a FROM public.affaires WHERE id = d.affaire_id;
 FOR u IN SELECT DISTINCT x FROM unnest(ARRAY[d.cree_par, a.charge_affaires_id]) x WHERE x IS NOT NULL LOOP
  PERFORM public.create_notification(u, 'system'::public.notification_type, left('Réponse reçue : ' || d.titre, 200),
   a.numero || ' · à relire dans « Demandes et accords »', '/affaires/' || a.id || '/demandes', jsonb_build_object('lien_demande', d.id));
 END LOOP;
 RETURN jsonb_build_object('ok', true);
END;
$fn$;

-- Un fichier reçu : réservé ici, rangé par le serveur.
CREATE FUNCTION public.liens_srv_fichier_reserver(_empreinte text, _cle uuid, _mime text, _taille integer, _sha text, _ip text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE d public.liens_demandes; f public.liens_fichiers; n uuid := gen_random_uuid(); ext text; nb integer;
BEGIN
 IF NOT public.liens_int_limite(public.liens_int_adresse(_ip) || ':fichier', 40, 60) THEN RETURN jsonb_build_object('trop', true); END IF;
 SELECT * INTO d FROM public.liens_demandes WHERE jeton_empreinte = _empreinte FOR UPDATE;
 IF NOT coalesce(public.liens_int_valide(d), false) OR d.genre <> 'commande' THEN RETURN jsonb_build_object('ok', false); END IF;
 ext := CASE _mime WHEN 'application/pdf' THEN 'pdf' WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' END;
 IF ext IS NULL THEN RETURN jsonb_build_object('refus', 'type'); END IF;
 IF _taille IS NULL OR _taille NOT BETWEEN 1 AND 15728640 THEN RETURN jsonb_build_object('refus', 'taille'); END IF;
 SELECT * INTO f FROM public.liens_fichiers WHERE demande_id = d.id AND sens = 'recu' AND reponse_id IS NULL AND (cle = _cle OR empreinte = _sha) LIMIT 1;
 IF f.id IS NOT NULL THEN RETURN jsonb_build_object('ok', true, 'id', f.id, 'chemin', f.chemin, 'nom', f.nom, 'deja', true); END IF;
 IF NOT public.liens_int_limite('depot:' || d.id, 20, 1440) THEN RETURN jsonb_build_object('trop', true); END IF;
 SELECT count(*) INTO nb FROM public.liens_fichiers WHERE demande_id = d.id AND sens = 'recu';
 IF nb >= 5 THEN RETURN jsonb_build_object('refus', 'nombre'); END IF;
 INSERT INTO public.liens_fichiers (id, demande_id, sens, chemin, nom, mime, taille, empreinte, cle)
 VALUES (n, d.id, 'recu', 'recu/' || d.id || '/' || n || '.' || ext,
  'recu-' || (SELECT a.numero FROM public.affaires a WHERE a.id = d.affaire_id) || '-' || left(n::text, 4) || '.' || ext, _mime, _taille, _sha, _cle);
 RETURN jsonb_build_object('ok', true, 'id', n, 'chemin', 'recu/' || d.id || '/' || n || '.' || ext, 'deja', false);
END;
$fn$;

-- Retirer un fichier pas encore envoyé avec une réponse (choix changé, ou rangement raté).
CREATE FUNCTION public.liens_srv_fichier_retirer(_empreinte text, _fichier uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE c text;
BEGIN
 DELETE FROM public.liens_fichiers f USING public.liens_demandes d
 WHERE f.id = _fichier AND f.demande_id = d.id AND d.jeton_empreinte = _empreinte AND f.sens = 'recu' AND f.reponse_id IS NULL
 RETURNING f.chemin INTO c;
 RETURN jsonb_build_object('chemin', c);
END;
$fn$;

CREATE FUNCTION public.liens_srv_piece(_empreinte text, _fichier uuid, _ip text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE d public.liens_demandes; f public.liens_fichiers;
BEGIN
 IF NOT public.liens_int_limite(public.liens_int_adresse(_ip) || ':piece', 300, 10) THEN RETURN NULL; END IF;
 SELECT * INTO d FROM public.liens_demandes WHERE jeton_empreinte = _empreinte;
 IF NOT coalesce(public.liens_int_valide(d), false) THEN RETURN NULL; END IF;
 SELECT * INTO f FROM public.liens_fichiers WHERE id = _fichier AND demande_id = d.id AND sens = 'montre';
 RETURN CASE WHEN f.id IS NOT NULL THEN jsonb_build_object('chemin', f.chemin, 'mime', f.mime, 'nom', f.nom) END;
END;
$fn$;

-- Les fichiers reçus sans réponse depuis 24 heures : la ligne s'efface, le serveur efface l'objet.
CREATE FUNCTION public.liens_srv_orphelins() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $fn$
 WITH x AS (DELETE FROM public.liens_fichiers WHERE sens = 'recu' AND reponse_id IS NULL AND cree_le < now() - interval '24 hours' RETURNING chemin)
 SELECT coalesce(jsonb_agg(chemin), '[]') FROM x;
$fn$;

-- 8. Les droits : rien pour personne, sauf les fonctions « srv » pour le serveur.
DO $droits$ DECLARE r record; BEGIN
 FOR r IN SELECT p.oid::regprocedure AS f, p.proname LIKE 'liens\_srv\_%' AS serveur FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'liens\_%' LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', r.f);
  IF r.serveur THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.f); END IF;
 END LOOP;
END $droits$;

-- FIN PROPOSITION.

-- ═══════════ RETOUR EN ARRIÈRE (sur décision seulement) ═══════════
-- Retirer « --RETOUR » au début de chaque ligne et exécuter en une fois. Les liens, les réponses (donc les accords
-- donnés) et les listes de fichiers sont perdus ; vider puis supprimer ensuite le stockage « liens-externes ».
-- Éteindre l'interrupteur suffit à tout cacher sans rien perdre.
--RETOUR DROP TABLE public.liens_fichiers;
--RETOUR DROP TABLE public.liens_reponses;
--RETOUR DROP FUNCTION public.liens_int_vue(public.liens_demandes);
--RETOUR DROP FUNCTION public.liens_int_valide(public.liens_demandes);
--RETOUR DROP FUNCTION public.liens_int_reponse(public.liens_demandes, jsonb);
--RETOUR DROP FUNCTION public.liens_int_demande(uuid, uuid);
--RETOUR DROP TABLE public.liens_demandes;
--RETOUR DROP TABLE public.liens_limites;
--RETOUR DROP TABLE public.liens_options;
--RETOUR DO $retour$ DECLARE r record; BEGIN
--RETOUR  FOR r IN SELECT p.oid::regprocedure AS f FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'liens\_%' LOOP
--RETOUR   EXECUTE format('DROP FUNCTION %s', r.f);
--RETOUR  END LOOP;
--RETOUR END $retour$;
--RETOUR DELETE FROM public.feature_flags WHERE flag_key = 'liens_externes';
