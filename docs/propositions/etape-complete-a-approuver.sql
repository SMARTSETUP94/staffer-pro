-- PROPOSITION (lot 2.36, « L'étape complète ») : à approuver par Gabin. NON APPLIQUÉE.
-- Sur chaque étape logistique : chauffeur, contact sur place, stationnement, choses à rendre, voyage de l'équipe, liste
-- « À emporter » cochée à plusieurs, et « Il manque : … ». Jamais un prix, un taux ni une heure vendue.
-- Ajoute : sept tables fermées, leurs fonctions, un déclencheur (étape déplacée : la liste repart de zéro), deux droits
-- d'écran, une tâche par jour (« à rendre » dans deux jours, dans Staffing, aucun mail).
-- Change deux choses à l'existant :
--  1. app_modifier_etape_logistique accepte en plus la clé « complet » (ces nouveaux champs), pour que l'aperçu et la
--     confirmation de Claude restent les mêmes. Sans cette clé, rien ne change.
--  2. Le carnet contacts_logistiques ne se lit plus directement que par qui peut modifier une étape (avant : tout le
--     planning, portables compris). Aucun écran ne le lisait directement ; « Mon planning » montre toujours le contact de
--     l'étape aux personnes placées.
-- Aucune donnée existante n'est modifiée ni déplacée : contact_id, acces, vehicule_id, responsable et
-- commentaire_equipe restent où ils sont. Ne dépend d'aucune proposition en attente, et aucune ne dépend d'elle.
-- Essais : src/lib/etape/__tests__/etape-sql.test.ts. Retour en arrière : la section « --RETOUR » à la fin ; tout ce qui
-- a été saisi ici est alors perdu, sauf les contacts ajoutés au carnet.

DO $garde$
BEGIN
  IF to_regprocedure('public.planning_int_affectations(date,date,uuid)') IS NULL OR to_regprocedure('public.heures_int_acces(text)') IS NULL THEN
    RAISE EXCEPTION 'Il faut d''abord « Mon planning » (lot 2.23) : rien n''est appliqué.';
  END IF;
  IF to_regclass('public.etape_complements') IS NOT NULL THEN RAISE EXCEPTION 'Cette proposition est déjà appliquée.'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.app_modifier_etape_logistique(uuid,jsonb)'::regprocedure) <> '6bf52297d3be3e72782ab16492cd114f' THEN
    RAISE EXCEPTION 'app_modifier_etape_logistique a changé depuis cette proposition : rien n''est appliqué.';
  END IF;
END $garde$;

-- ─── 1. Les tables : aucun accès direct ──────────────────────────────────────

-- Un seul complément par étape. Le contact reste dans affaire_etapes_logistiques.contact_id et le carnet.
CREATE TABLE public.etape_complements (
  etape_id uuid PRIMARY KEY REFERENCES public.affaire_etapes_logistiques(id) ON DELETE CASCADE,
  chauffeur_employe_id uuid REFERENCES public.employes(id) ON DELETE SET NULL,
  transporteur text CHECK (char_length(transporteur) <= 120),
  chauffeur_nom text CHECK (char_length(chauffeur_nom) <= 120),
  chauffeur_portable text CHECK (char_length(chauffeur_portable) <= 30),
  ouvre_a time,
  stationnement text CHECK (stationnement IN ('rien','demande','accorde','refuse')),
  demande_le date,
  accorde_du date,
  accorde_au date,
  stationnement_numero text CHECK (char_length(stationnement_numero) <= 80),
  stationnement_document_id uuid REFERENCES public.affaire_documents(id) ON DELETE SET NULL,
  contraintes text CHECK (char_length(contraintes) <= 300)
);
CREATE TABLE public.etape_a_rendre (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  etape_id uuid NOT NULL REFERENCES public.affaire_etapes_logistiques(id) ON DELETE CASCADE,
  quoi text NOT NULL CHECK (char_length(quoi) BETWEEN 2 AND 160),
  a_qui text CHECK (char_length(a_qui) <= 120),
  avant date NOT NULL,
  rendu_le date,
  alerte_le timestamptz,
  cree_le timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ON public.etape_a_rendre (etape_id);
CREATE TABLE public.etape_voyages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  etape_id uuid NOT NULL REFERENCES public.affaire_etapes_logistiques(id) ON DELETE CASCADE,
  genre text NOT NULL CHECK (genre IN ('hotel','train','repas')),
  reserve boolean NOT NULL DEFAULT false,
  par text CHECK (char_length(par) <= 80),
  lieu text CHECK (char_length(lieu) <= 160),
  adresse text CHECK (char_length(adresse) <= 240),
  numero text CHECK (char_length(numero) <= 80),
  document_id uuid REFERENCES public.affaire_documents(id) ON DELETE SET NULL,
  cree_le timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ON public.etape_voyages (etape_id);
-- Réglé par la logistique, par type d'étape. Vide au départ.
CREATE TABLE public.etape_modeles (
  type public.etape_logistique_type PRIMARY KEY,
  materiel jsonb NOT NULL DEFAULT '[]'::jsonb,
  criteres text[] NOT NULL DEFAULT '{}'
);
CREATE TABLE public.etape_listes (
  etape_id uuid PRIMARY KEY REFERENCES public.affaire_etapes_logistiques(id) ON DELETE CASCADE,
  generation integer NOT NULL DEFAULT 1,
  cree_le timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- Une case cochée garde un prénom, jamais l'heure.
CREATE TABLE public.etape_lignes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  etape_id uuid NOT NULL REFERENCES public.etape_listes(etape_id) ON DELETE CASCADE,
  genre text NOT NULL CHECK (genre IN ('piece','materiel')),
  piece_id uuid,
  repere text,
  nom text NOT NULL CHECK (char_length(nom) BETWEEN 1 AND 200),
  quantite numeric NOT NULL DEFAULT 1 CHECK (quantite > 0 AND quantite <= 100000),
  ordre numeric NOT NULL DEFAULT 0,
  charge_par text,
  decharge_par text,
  manque text CHECK (char_length(manque) <= 200),
  manque_par text
);
CREATE INDEX ON public.etape_lignes (etape_id);
-- Le même envoi deux fois ne compte qu'une fois.
CREATE TABLE public.etape_gestes (
  cle uuid PRIMARY KEY,
  ligne_id uuid NOT NULL REFERENCES public.etape_lignes(id) ON DELETE CASCADE
);
CREATE INDEX ON public.etape_gestes (ligne_id);

ALTER TABLE public.etape_complements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.etape_a_rendre ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.etape_voyages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.etape_modeles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.etape_listes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.etape_lignes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.etape_gestes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.etape_complements, public.etape_a_rendre, public.etape_voyages, public.etape_modeles, public.etape_listes, public.etape_lignes, public.etape_gestes FROM PUBLIC, anon, authenticated, service_role;

-- Les portables du carnet : « sans les portables pour les autres ».
ALTER POLICY contacts_log_select ON public.contacts_logistiques USING (public.user_has_cap('logistique.etape.edit'));

-- ─── 2. Les règles ───────────────────────────────────────────────────────────

-- Lire : ceux qui lisent déjà les étapes (planning logistique).
CREATE FUNCTION public.etape_int_lit() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT auth.uid() IS NOT NULL AND public.heures_int_compte_actif(auth.uid()) AND public.user_has_cap('logistique.planning.view')
    AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text = 'ecran_atelier') $f$;
-- Modifier : ceux qui modifient déjà l'étape (le droit, sa portée et la règle de la table).
CREATE FUNCTION public.etape_int_modifie(_affaire uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT auth.uid() IS NOT NULL AND public.heures_int_compte_actif(auth.uid()) AND public.user_can_write_affaire(_affaire, 'logistique.etape.edit')
    AND (public.user_cap_scope('logistique.etape.edit') = 'all' OR public.user_has_affaire_access(_affaire)) $f$;
CREATE FUNCTION public.etape_int_regle() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text IN ('admin','logistique') AND r.status::text <> 'desactive') $f$;
-- Placée sur l'étape : la même lecture que « Mon planning ».
CREATE FUNCTION public.etape_int_place(_etape uuid, _employe uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT _employe IS NOT NULL AND EXISTS (SELECT 1 FROM public.affaire_etapes_logistiques e,
    LATERAL public.planning_int_affectations(e.date_debut, coalesce(e.date_fin, e.date_debut), _employe) q WHERE e.id = _etape AND q.etape_id = e.id) $f$;

-- Qui coche ou lit depuis le terrain : le téléphone accepté, ou le compte. Jamais le connecteur.
CREATE FUNCTION public.etape_int_qui(_jeton text, OUT acces text, OUT employe uuid, OUT compte uuid, OUT prenom text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE a record;
BEGIN
  acces := 'non';
  IF _jeton IS NOT NULL THEN
    SELECT * INTO a FROM public.heures_int_acces(_jeton);
    IF a.etat <> 'ouvert' THEN RETURN; END IF;
    employe := a.employe;
  ELSE
    IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT public.heures_int_compte_actif(auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text = 'ecran_atelier') THEN RETURN; END IF;
    compte := auth.uid(); employe := public.heures_int_ma_fiche();
  END IF;
  SELECT x.prenom INTO prenom FROM public.employes x WHERE x.id = employe;
  IF prenom IS NULL AND compte IS NOT NULL THEN SELECT split_part(btrim(p.full_name), ' ', 1) INTO prenom FROM public.profiles p WHERE p.id = compte; END IF;
  prenom := left(coalesce(nullif(btrim(prenom), ''), 'Quelqu''un'), 40);
  acces := 'ouvert';
END $f$;

-- Un texte court, sans aucun montant.
CREATE FUNCTION public.etape_int_texte(_x jsonb, _cle text, _max integer) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE v text := nullif(btrim(coalesce(_x->>_cle, '')), '');
BEGIN
  IF char_length(v) > _max THEN RAISE EXCEPTION 'Texte trop long' USING ERRCODE = '22023'; END IF;
  IF v ~* '€|[0-9][ \u00a0\u202f]*(euros?|eur)\M|\m(euros?|eur)[ \u00a0\u202f]*[0-9]' THEN RAISE EXCEPTION 'Aucun montant ici : la dépense passe par la comptabilité ou une note de frais.' USING ERRCODE = '22023'; END IF;
  RETURN v;
END $f$;
CREATE FUNCTION public.etape_int_date(_v text) RETURNS date LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
BEGIN
  IF nullif(btrim(coalesce(_v, '')), '') IS NULL THEN RETURN NULL; END IF;
  IF _v !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'Date illisible' USING ERRCODE = '22023'; END IF;
  RETURN _v::date;
EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN RAISE EXCEPTION 'Date illisible' USING ERRCODE = '22023';
END $f$;
CREATE FUNCTION public.etape_int_document(_affaire uuid, _document uuid) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF _document IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.affaire_documents d WHERE d.id = _document AND d.affaire_id = _affaire AND d.deleted_at IS NULL AND coalesce(d.categorie, '') NOT IN ('devis_setup', 'offre_fournisseur')
      AND NOT EXISTS (SELECT 1 FROM public.affaire_documents p WHERE p.id = d.document_parent_id AND coalesce(p.categorie, '') IN ('devis_setup', 'offre_fournisseur'))) THEN
    RAISE EXCEPTION 'Ce document n''est pas dans les documents du chantier' USING ERRCODE = '22023'; END IF;
  RETURN _document;
END $f$;
CREATE FUNCTION public.etape_int_nom_document(_document uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object('id', d.id, 'nom', coalesce(nullif(btrim(d.nom_lisible), ''), d.filename)) FROM public.affaire_documents d WHERE d.id = _document AND d.deleted_at IS NULL AND coalesce(d.categorie, '') NOT IN ('devis_setup', 'offre_fournisseur')
      AND NOT EXISTS (SELECT 1 FROM public.affaire_documents p WHERE p.id = d.document_parent_id AND coalesce(p.categorie, '') IN ('devis_setup', 'offre_fournisseur')) $f$;

-- Ce qui manque, selon le réglage du type d'étape, et ce qui a été signalé. Ne bloque jamais rien.
CREATE FUNCTION public.etape_int_manque(_etape uuid) RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE e public.affaire_etapes_logistiques; a public.affaires; c public.etape_complements; k text[]; r text[] := '{}'; n integer;
BEGIN
  SELECT * INTO e FROM public.affaire_etapes_logistiques x WHERE x.id = _etape;
  IF e.id IS NULL OR e.statut::text IN ('annule','fait') THEN RETURN r; END IF;
  SELECT * INTO a FROM public.affaires x WHERE x.id = e.affaire_id;
  SELECT * INTO c FROM public.etape_complements x WHERE x.etape_id = e.id;
  SELECT m.criteres INTO k FROM public.etape_modeles m WHERE m.type = e.type;
  k := coalesce(k, '{}');
  IF 'chauffeur' = ANY (k) AND c.chauffeur_employe_id IS NULL AND c.chauffeur_nom IS NULL AND c.transporteur IS NULL THEN r := r || 'le chauffeur'::text; END IF;
  IF 'camion' = ANY (k) AND e.vehicule_id IS NULL AND coalesce(btrim(e.immatriculation_libre), '') = '' THEN r := r || 'le camion'::text; END IF;
  IF 'contact' = ANY (k) AND NOT EXISTS (SELECT 1 FROM public.contacts_logistiques o WHERE o.id = e.contact_id AND o.actif)
    AND coalesce(btrim(a.contact_site_nom), '') || coalesce(btrim(a.contact_site_tel), '') = '' THEN r := r || 'le contact sur place'::text; END IF;
  IF 'stationnement' = ANY (k) THEN
    IF c.stationnement IS NULL THEN r := r || 'le stationnement'::text;
    ELSIF c.stationnement = 'demande' THEN r := r || 'l''autorisation de stationnement'::text;
    ELSIF c.stationnement = 'refuse' THEN r := r || 'une autre solution pour se garer'::text;
    ELSIF c.stationnement = 'accorde' AND (c.accorde_du > e.date_debut OR c.accorde_au < coalesce(e.date_fin, e.date_debut)) THEN r := r || 'le stationnement sur ces dates'::text;
    END IF;
  END IF;
  IF 'voyage' = ANY (k) AND (NOT EXISTS (SELECT 1 FROM public.etape_voyages v WHERE v.etape_id = e.id)
    OR EXISTS (SELECT 1 FROM public.etape_voyages v WHERE v.etape_id = e.id AND NOT v.reserve)) THEN r := r || 'la réservation (hôtel, train ou repas)'::text; END IF;
  IF 'liste' = ANY (k) AND NOT EXISTS (SELECT 1 FROM public.etape_listes l WHERE l.etape_id = e.id) THEN r := r || 'la liste à emporter'::text; END IF;
  IF 'chargement' = ANY (k) THEN
    SELECT count(*) INTO n FROM public.etape_lignes l WHERE l.etape_id = e.id AND l.charge_par IS NULL AND l.manque IS NULL;
    IF n > 0 THEN r := r || format('%s ligne%s à charger', n, CASE WHEN n > 1 THEN 's' ELSE '' END); END IF;
  END IF;
  SELECT count(*) INTO n FROM public.etape_lignes l WHERE l.etape_id = e.id AND l.manque IS NOT NULL;
  IF n > 0 THEN r := r || format('%s chose%s signalée%s manquante%s', n, CASE WHEN n > 1 THEN 's' ELSE '' END, CASE WHEN n > 1 THEN 's' ELSE '' END, CASE WHEN n > 1 THEN 's' ELSE '' END); END IF;
  RETURN r;
END $f$;

-- Les nouveaux champs d'une étape. « _portables » : seulement pour qui peut la modifier. Vide : {}.
CREATE FUNCTION public.etape_int_complet(_etape uuid, _portables boolean) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'chauffeur', CASE WHEN c.chauffeur_employe_id IS NOT NULL OR c.transporteur IS NOT NULL OR c.chauffeur_nom IS NOT NULL THEN jsonb_build_object(
      'employe_id', c.chauffeur_employe_id, 'nom', coalesce((SELECT x.prenom || ' ' || x.nom FROM public.employes x WHERE x.id = c.chauffeur_employe_id), c.chauffeur_nom),
      'transporteur', c.transporteur, 'portable', CASE WHEN _portables THEN c.chauffeur_portable END) END,
    'sur_place', CASE WHEN o.id IS NOT NULL OR c.ouvre_a IS NOT NULL THEN jsonb_build_object('contact_id', o.id, 'nom', o.nom, 'role', o.fonction,
      'portable', CASE WHEN _portables THEN o.telephone END, 'ouvre_a', to_char(c.ouvre_a, 'HH24:MI')) END,
    'stationnement', CASE WHEN c.stationnement IS NOT NULL OR c.contraintes IS NOT NULL THEN jsonb_build_object('etat', c.stationnement, 'demande_le', c.demande_le,
      'du', c.accorde_du, 'au', c.accorde_au, 'numero', c.stationnement_numero, 'document', public.etape_int_nom_document(c.stationnement_document_id), 'contraintes', c.contraintes) END,
    'a_rendre', (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', r.id, 'quoi', r.quoi, 'a_qui', r.a_qui, 'avant', r.avant, 'rendu_le', r.rendu_le)) ORDER BY r.avant, r.cree_le)
      FROM public.etape_a_rendre r WHERE r.etape_id = e.id),
    'voyage', (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', v.id, 'genre', v.genre, 'reserve', v.reserve, 'par', v.par, 'lieu', v.lieu, 'adresse', v.adresse,
        'numero', v.numero, 'document', public.etape_int_nom_document(v.document_id))) ORDER BY array_position(ARRAY['train','hotel','repas'], v.genre), v.cree_le)
      FROM public.etape_voyages v WHERE v.etape_id = e.id)))
  FROM public.affaire_etapes_logistiques e LEFT JOIN public.etape_complements c ON c.etape_id = e.id
    LEFT JOIN public.contacts_logistiques o ON o.id = e.contact_id AND o.actif
  WHERE e.id = _etape $f$;

-- La liste d'une étape, avec ce qui a changé depuis sa création. Aucune heure.
CREATE FUNCTION public.etape_int_liste(_etape uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object('etape_id', s.etape_id, 'generation', s.generation,
    'lignes', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', l.id, 'genre', l.genre, 'repere', l.repere, 'nom', l.nom, 'quantite', l.quantite,
        'charge', l.charge_par, 'decharge', l.decharge_par, 'manque', l.manque, 'manque_par', l.manque_par,
        'etat', CASE WHEN l.genre <> 'piece' THEN NULL WHEN p.id IS NULL OR p.supprime_le IS NOT NULL THEN 'supprimee' WHEN p.quantite <> l.quantite THEN 'quantite' END,
        'quantite_maintenant', CASE WHEN p.supprime_le IS NULL AND p.quantite <> l.quantite THEN p.quantite END))
        ORDER BY (l.genre = 'materiel'), l.ordre, l.repere, l.nom, l.id), '[]'::jsonb)
      FROM public.etape_lignes l LEFT JOIN public.fabrication_pieces p ON p.id = l.piece_id WHERE l.etape_id = s.etape_id),
    'nouvelles', (SELECT count(*) FROM public.fabrication_pieces p JOIN public.affaire_etapes_logistiques e ON e.affaire_id = p.affaire_id
      WHERE e.id = s.etape_id AND p.supprime_le IS NULL AND NOT p.est_groupe AND p.quantite > 0
        AND NOT EXISTS (SELECT 1 FROM public.etape_lignes l WHERE l.etape_id = s.etape_id AND l.piece_id = p.id)))
  FROM public.etape_listes s WHERE s.etape_id = _etape $f$;

-- Une étape déplacée : la liste suit, ce qui était coché repart de zéro.
CREATE FUNCTION public.etape_int_deplacee() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  UPDATE public.etape_listes SET generation = generation + 1 WHERE etape_id = NEW.id;
  IF FOUND THEN UPDATE public.etape_lignes SET charge_par = NULL, decharge_par = NULL, manque = NULL, manque_par = NULL WHERE etape_id = NEW.id; END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER trg_etape_liste_deplacee AFTER UPDATE OF date_debut ON public.affaire_etapes_logistiques FOR EACH ROW
  WHEN (OLD.date_debut IS DISTINCT FROM NEW.date_debut) EXECUTE FUNCTION public.etape_int_deplacee();

-- ─── 3. Écrire les champs de l'étape (fiche et connecteur) ───────────────────

CREATE FUNCTION public.etape_complet_enregistrer(_etape uuid, _x jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE e public.affaire_etapes_logistiques; c public.etape_complements; v jsonb; i uuid; v_nom text; v_tel text; v_role text; v_contact uuid;
BEGIN
  PERFORM public.mcp_assert_legacy_oauth_write('etape_complet_enregistrer');
  SELECT * INTO e FROM public.affaire_etapes_logistiques x WHERE x.id = _etape FOR UPDATE;
  IF e.id IS NULL OR NOT public.etape_int_modifie(e.affaire_id) THEN RAISE EXCEPTION 'Accès affaire refusé' USING ERRCODE = '42501'; END IF;
  IF e.statut::text = 'annule' THEN RAISE EXCEPTION 'Cette étape est annulée' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(_x) IS DISTINCT FROM 'object' OR _x = '{}'::jsonb THEN RAISE EXCEPTION 'Modification vide' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(_x) k WHERE k NOT IN ('chauffeur_employe_id','transporteur','chauffeur_nom','chauffeur_portable','contact_id','contact_nouveau','ouvre_a',
      'stationnement','demande_le','accorde_du','accorde_au','stationnement_numero','stationnement_document_id','contraintes','a_rendre_ajouter','a_rendre_rendu','a_rendre_retirer',
      'voyage_ajouter','voyage_modifier','voyage_retirer')) THEN RAISE EXCEPTION 'Champ interdit' USING ERRCODE = '22023'; END IF;

  INSERT INTO public.etape_complements (etape_id) VALUES (e.id) ON CONFLICT DO NOTHING;
  SELECT * INTO c FROM public.etape_complements x WHERE x.etape_id = e.id;
  IF _x ? 'chauffeur_employe_id' THEN
    c.chauffeur_employe_id := nullif(_x->>'chauffeur_employe_id', '')::uuid;
    IF c.chauffeur_employe_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.employes x WHERE x.id = c.chauffeur_employe_id AND x.actif) THEN RAISE EXCEPTION 'Cette personne n''est plus active' USING ERRCODE = '22023'; END IF;
      c.transporteur := NULL; c.chauffeur_nom := NULL; c.chauffeur_portable := NULL;
    END IF;
  END IF;
  IF _x ? 'transporteur' THEN c.transporteur := public.etape_int_texte(_x, 'transporteur', 120); END IF;
  IF _x ? 'chauffeur_nom' THEN c.chauffeur_nom := public.etape_int_texte(_x, 'chauffeur_nom', 120); END IF;
  IF _x ? 'chauffeur_portable' THEN c.chauffeur_portable := public.etape_int_texte(_x, 'chauffeur_portable', 30); END IF;
  IF (_x ? 'transporteur' OR _x ? 'chauffeur_nom' OR _x ? 'chauffeur_portable') AND coalesce(c.transporteur, c.chauffeur_nom, c.chauffeur_portable) IS NOT NULL
    AND NOT _x ? 'chauffeur_employe_id' THEN c.chauffeur_employe_id := NULL; END IF;
  IF _x ? 'ouvre_a' THEN
    IF coalesce(_x->>'ouvre_a', '') !~ '^(|([01]\d|2[0-3]):[0-5]\d)$' THEN RAISE EXCEPTION 'Heure illisible' USING ERRCODE = '22023'; END IF;
    c.ouvre_a := nullif(_x->>'ouvre_a', '')::time;
  END IF;
  IF _x ? 'stationnement' THEN
    c.stationnement := nullif(_x->>'stationnement', '');
    IF c.stationnement NOT IN ('rien','demande','accorde','refuse') THEN RAISE EXCEPTION 'Stationnement inconnu' USING ERRCODE = '22023'; END IF;
  END IF;
  IF _x ? 'demande_le' THEN c.demande_le := public.etape_int_date(_x->>'demande_le'); END IF;
  IF _x ? 'accorde_du' THEN c.accorde_du := public.etape_int_date(_x->>'accorde_du'); END IF;
  IF _x ? 'accorde_au' THEN c.accorde_au := public.etape_int_date(_x->>'accorde_au'); END IF;
  IF c.accorde_au < c.accorde_du THEN RAISE EXCEPTION 'La fin de l''autorisation est avant son début' USING ERRCODE = '22023'; END IF;
  IF _x ? 'stationnement_numero' THEN c.stationnement_numero := public.etape_int_texte(_x, 'stationnement_numero', 80); END IF;
  IF _x ? 'stationnement_document_id' THEN c.stationnement_document_id := public.etape_int_document(e.affaire_id, nullif(_x->>'stationnement_document_id', '')::uuid); END IF;
  IF _x ? 'contraintes' THEN c.contraintes := public.etape_int_texte(_x, 'contraintes', 300); END IF;
  UPDATE public.etape_complements x SET chauffeur_employe_id = c.chauffeur_employe_id, transporteur = c.transporteur, chauffeur_nom = c.chauffeur_nom,
    chauffeur_portable = c.chauffeur_portable, ouvre_a = c.ouvre_a, stationnement = c.stationnement, demande_le = c.demande_le, accorde_du = c.accorde_du,
    accorde_au = c.accorde_au, stationnement_numero = c.stationnement_numero, stationnement_document_id = c.stationnement_document_id, contraintes = c.contraintes
    WHERE x.etape_id = e.id;

  -- Le contact : choisi dans le carnet, ou ajouté là (le même nom et le même numéro sont repris, sans doublon).
  IF _x ? 'contact_nouveau' AND jsonb_typeof(_x->'contact_nouveau') = 'object' THEN
    v_nom := public.etape_int_texte(_x->'contact_nouveau', 'nom', 120); v_tel := public.etape_int_texte(_x->'contact_nouveau', 'portable', 30);
    v_role := public.etape_int_texte(_x->'contact_nouveau', 'role', 80);
    IF v_nom IS NULL THEN RAISE EXCEPTION 'Le nom du contact manque' USING ERRCODE = '22023'; END IF;
    SELECT o.id INTO v_contact FROM public.contacts_logistiques o WHERE o.actif AND lower(btrim(o.nom)) = lower(v_nom)
      AND regexp_replace(coalesce(o.telephone, ''), '\D', '', 'g') = regexp_replace(coalesce(v_tel, ''), '\D', '', 'g') ORDER BY o.created_at LIMIT 1;
    IF v_contact IS NULL THEN INSERT INTO public.contacts_logistiques (nom, telephone, fonction) VALUES (v_nom, v_tel, v_role) RETURNING id INTO v_contact; END IF;
    UPDATE public.affaire_etapes_logistiques x SET contact_id = v_contact WHERE x.id = e.id;
  ELSIF _x ? 'contact_id' THEN
    v_contact := nullif(_x->>'contact_id', '')::uuid;
    IF v_contact IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.contacts_logistiques o WHERE o.id = v_contact AND o.actif) THEN RAISE EXCEPTION 'Contact introuvable' USING ERRCODE = '22023'; END IF;
    UPDATE public.affaire_etapes_logistiques x SET contact_id = v_contact WHERE x.id = e.id;
  END IF;

  FOR v IN SELECT * FROM jsonb_array_elements(coalesce(_x->'a_rendre_ajouter', '[]'::jsonb)) LOOP
    v_nom := public.etape_int_texte(v, 'quoi', 160);
    IF v_nom IS NULL OR char_length(v_nom) < 2 OR public.etape_int_date(v->>'avant') IS NULL THEN RAISE EXCEPTION 'À rendre : quoi, et avant quand ?' USING ERRCODE = '22023'; END IF;
    -- La même ligne envoyée deux fois n'est pas doublée.
    INSERT INTO public.etape_a_rendre (etape_id, quoi, a_qui, avant) SELECT e.id, v_nom, public.etape_int_texte(v, 'a_qui', 120), public.etape_int_date(v->>'avant')
      WHERE NOT EXISTS (SELECT 1 FROM public.etape_a_rendre r WHERE r.etape_id = e.id AND r.quoi = v_nom AND r.avant = public.etape_int_date(v->>'avant') AND r.rendu_le IS NULL);
  END LOOP;
  FOR v IN SELECT * FROM jsonb_array_elements(coalesce(_x->'a_rendre_rendu', '[]'::jsonb)) LOOP
    UPDATE public.etape_a_rendre r SET rendu_le = public.etape_int_date(v->>'rendu_le') WHERE r.id = (v->>'id')::uuid AND r.etape_id = e.id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cette ligne à rendre n''existe plus' USING ERRCODE = '22023'; END IF;
  END LOOP;
  DELETE FROM public.etape_a_rendre r WHERE r.etape_id = e.id AND r.id IN (SELECT y::uuid FROM jsonb_array_elements_text(coalesce(_x->'a_rendre_retirer', '[]'::jsonb)) y);

  IF jsonb_array_length(coalesce(_x->'voyage_ajouter', '[]'::jsonb)) + (SELECT count(*) FROM public.etape_voyages y WHERE y.etape_id = e.id) > 20 THEN
    RAISE EXCEPTION 'Vingt réservations au plus' USING ERRCODE = '22023'; END IF;
  FOR v IN SELECT * FROM jsonb_array_elements(coalesce(_x->'voyage_ajouter', '[]'::jsonb) || coalesce(_x->'voyage_modifier', '[]'::jsonb)) LOOP
    IF coalesce(v->>'genre', '') NOT IN ('hotel','train','repas') THEN RAISE EXCEPTION 'Hôtel, train ou repas ?' USING ERRCODE = '22023'; END IF;
    i := nullif(v->>'id', '')::uuid;
    IF i IS NULL THEN INSERT INTO public.etape_voyages (etape_id, genre) VALUES (e.id, v->>'genre') RETURNING id INTO i; END IF;
    UPDATE public.etape_voyages y SET genre = v->>'genre', reserve = coalesce((v->>'reserve')::boolean, false), par = public.etape_int_texte(v, 'par', 80),
      lieu = public.etape_int_texte(v, 'lieu', 160), adresse = public.etape_int_texte(v, 'adresse', 240), numero = public.etape_int_texte(v, 'numero', 80),
      document_id = public.etape_int_document(e.affaire_id, nullif(v->>'document_id', '')::uuid)
      WHERE y.id = i AND y.etape_id = e.id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cette réservation n''existe plus' USING ERRCODE = '22023'; END IF;
  END LOOP;
  DELETE FROM public.etape_voyages y WHERE y.etape_id = e.id AND y.id IN (SELECT z::uuid FROM jsonb_array_elements_text(coalesce(_x->'voyage_retirer', '[]'::jsonb)) z);

  UPDATE public.affaire_etapes_logistiques x SET updated_at = now() WHERE x.id = e.id;
  PERFORM public.etape_int_alerter();
  RETURN jsonb_build_object('id', e.id);
EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'Valeur illisible' USING ERRCODE = '22023';
END $f$;

-- Le même chemin que la fiche et que Claude : la clé « complet » en plus, le reste inchangé.
CREATE OR REPLACE FUNCTION public.app_modifier_etape_logistique(_id uuid, _patch jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ DECLARE k text; sets text:=''; result jsonb; e public.affaire_etapes_logistiques; d date; f date; BEGIN IF _patch->>'statut'='annule' AND length(trim(COALESCE(_patch->>'commentaire_equipe',''))) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Motif annulation obligatoire'; END IF; SELECT * INTO e FROM affaire_etapes_logistiques WHERE id=_id; PERFORM public.app_assert_affaire_write(e.affaire_id,'logistique.etape.edit'); IF _patch ? 'complet' THEN PERFORM public.etape_complet_enregistrer(_id,_patch->'complet'); _patch:=_patch-'complet'; IF _patch='{}'::jsonb THEN RETURN jsonb_build_object('id',_id); END IF; END IF; d:=CASE WHEN _patch ? 'date_debut' THEN (_patch->>'date_debut')::date ELSE e.date_debut END; f:=CASE WHEN _patch ? 'date_fin' THEN (_patch->>'date_fin')::date ELSE e.date_fin END; IF d IS NULL OR f<d THEN RAISE EXCEPTION 'Dates invalides'; END IF; IF jsonb_typeof(_patch)<>'object' OR _patch='{}'::jsonb THEN RAISE EXCEPTION 'Modification vide'; END IF; FOR k IN SELECT jsonb_object_keys(_patch) LOOP IF k NOT IN ('type','sens','date_debut','date_fin','heure_debut','heure_fin','horaire_libre','lieu_libre','nb_personnes','responsable','vehicule_id','immatriculation_libre','acces','note','commentaire_equipe','statut','nb_chefs_equipe','nb_vehicules','permis_requis','caces_requis','caces_autre_requis') THEN RAISE EXCEPTION 'Champ interdit: %',k; END IF; sets:=sets || CASE WHEN sets='' THEN '' ELSE ',' END || format('%I=p.%I',k,k); END LOOP; EXECUTE format('UPDATE public.affaire_etapes_logistiques t SET %s FROM jsonb_populate_record(NULL::public.affaire_etapes_logistiques,$1) p WHERE t.id=$2 RETURNING jsonb_build_object(''id'',t.id)',sets) INTO result USING _patch,_id; IF result IS NULL THEN RAISE EXCEPTION 'Modification refusée par les droits'; END IF; RETURN result; END $function$;

-- ─── 4. Lire ─────────────────────────────────────────────────────────────────

-- Par étape : les champs, « manque », le réglage, la liste. Une étape sans rien de nouveau n'est pas rendue.
CREATE FUNCTION public.etape_depart_lire(_etapes uuid[]) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT public.etape_int_lit() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF cardinality(_etapes) > 600 THEN RAISE EXCEPTION 'Trop d''étapes' USING ERRCODE = '22023'; END IF;
  RETURN (SELECT coalesce(jsonb_object_agg(z.id, z.j), '{}'::jsonb) FROM (
    SELECT e.id, jsonb_strip_nulls(jsonb_build_object(
        'complet', nullif(public.etape_int_complet(e.id, m.modifie), '{}'::jsonb),
        'manque', (SELECT to_jsonb(q.t) FROM (SELECT public.etape_int_manque(e.id) t) q WHERE cardinality(q.t) > 0),
        'regle', CASE WHEN e.statut::text NOT IN ('annule','fait') AND EXISTS (SELECT 1 FROM public.etape_modeles r WHERE r.type = e.type AND cardinality(r.criteres) > 0) THEN true END,
        'liste', (SELECT jsonb_build_object('total', count(l.id), 'charges', count(l.charge_par), 'decharges', count(l.decharge_par), 'manques', count(l.manque))
          FROM public.etape_listes s LEFT JOIN public.etape_lignes l ON l.etape_id = s.etape_id WHERE s.etape_id = e.id GROUP BY s.etape_id))) j
    FROM public.affaire_etapes_logistiques e CROSS JOIN LATERAL (SELECT public.etape_int_modifie(e.affaire_id) modifie) m
    WHERE e.id = ANY (_etapes)) z WHERE z.j <> '{}'::jsonb);
END $f$;

-- Ce que la fiche propose : les personnes, le carnet, les documents du chantier. Pour qui peut modifier.
CREATE FUNCTION public.etape_choix(_etape uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_affaire uuid;
BEGIN
  SELECT x.affaire_id INTO v_affaire FROM public.affaire_etapes_logistiques x WHERE x.id = _etape;
  IF v_affaire IS NULL OR NOT public.etape_int_modifie(v_affaire) THEN RAISE EXCEPTION 'Accès affaire refusé' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'personnes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nom', x.prenom || ' ' || x.nom) ORDER BY x.nom, x.prenom), '[]'::jsonb) FROM public.employes x WHERE x.actif AND x.fusionne_dans IS NULL),
    'contacts', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', o.id, 'nom', o.nom, 'role', o.fonction, 'societe', o.societe, 'portable', o.telephone)) ORDER BY o.nom), '[]'::jsonb) FROM public.contacts_logistiques o WHERE o.actif),
    'documents', (SELECT coalesce(jsonb_agg(public.etape_int_nom_document(d.id) ORDER BY d.uploaded_at DESC), '[]'::jsonb) FROM public.affaire_documents d WHERE d.affaire_id = v_affaire AND d.deleted_at IS NULL AND coalesce(d.categorie, '') NOT IN ('devis_setup', 'offre_fournisseur')
      AND NOT EXISTS (SELECT 1 FROM public.affaire_documents p WHERE p.id = d.document_parent_id AND coalesce(p.categorie, '') IN ('devis_setup', 'offre_fournisseur'))));
END $f$;

-- « Les départs des sept jours », le plus proche d'abord, et les choses à rendre dans les deux jours.
CREATE FUNCTION public.etape_departs_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE j date := public.heures_int_aujourdhui();
BEGIN
  IF NOT public.etape_int_lit() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('aujourdhui', j, 'regle', public.etape_int_regle(),
    'departs', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', e.id, 'date', e.date_debut, 'fin', e.date_fin, 'heure', to_char(e.heure_debut, 'HH24:MI'), 'type', e.type,
          'affaire_id', a.id, 'numero', a.numero, 'nom', a.nom, 'lieu', nullif(btrim(coalesce(e.lieu_libre, a.lieu)), ''),
          'manque', (SELECT to_jsonb(q.t) FROM (SELECT public.etape_int_manque(e.id) t) q WHERE cardinality(q.t) > 0),
          'regle', CASE WHEN EXISTS (SELECT 1 FROM public.etape_modeles r WHERE r.type = e.type AND cardinality(r.criteres) > 0) THEN true END,
          'liste', CASE WHEN EXISTS (SELECT 1 FROM public.etape_listes s WHERE s.etape_id = e.id) THEN true END))
        ORDER BY e.date_debut, e.heure_debut NULLS LAST, a.numero, e.id), '[]'::jsonb)
      FROM public.affaire_etapes_logistiques e JOIN public.affaires a ON a.id = e.affaire_id AND a.archived_at IS NULL
      WHERE e.statut::text NOT IN ('annule','fait') AND e.date_debut BETWEEN j AND j + 6),
    'a_rendre', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', r.id, 'etape_id', e.id, 'quoi', r.quoi, 'a_qui', r.a_qui, 'avant', r.avant, 'numero', a.numero, 'nom', a.nom))
        ORDER BY r.avant, a.numero), '[]'::jsonb)
      FROM public.etape_a_rendre r JOIN public.affaire_etapes_logistiques e ON e.id = r.etape_id JOIN public.affaires a ON a.id = e.affaire_id AND a.archived_at IS NULL
      WHERE r.rendu_le IS NULL AND e.statut::text <> 'annule' AND r.avant <= j + 2));
END $f$;

CREATE FUNCTION public.etape_reglages_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT public.etape_int_regle() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT coalesce(jsonb_object_agg(m.type, jsonb_build_object('materiel', m.materiel, 'criteres', to_jsonb(m.criteres))), '{}'::jsonb) FROM public.etape_modeles m);
END $f$;
CREATE FUNCTION public.etape_reglages_ecrire(_type text, _materiel jsonb, _criteres text[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_type public.etape_logistique_type; v_materiel jsonb := '[]'::jsonb; v jsonb; v_nom text; v_q numeric;
BEGIN
  IF NOT public.etape_int_regle() OR auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'Réservé à la logistique et aux administrateurs' USING ERRCODE = '42501'; END IF;
  v_type := _type::public.etape_logistique_type;
  IF jsonb_typeof(_materiel) IS DISTINCT FROM 'array' OR jsonb_array_length(_materiel) > 100 THEN RAISE EXCEPTION 'Cent lignes de matériel au plus' USING ERRCODE = '22023'; END IF;
  IF NOT coalesce(_criteres, '{}') <@ ARRAY['chauffeur','camion','contact','stationnement','voyage','liste','chargement'] THEN RAISE EXCEPTION 'Réglage inconnu' USING ERRCODE = '22023'; END IF;
  FOR v IN SELECT * FROM jsonb_array_elements(_materiel) LOOP
    v_nom := public.etape_int_texte(v, 'nom', 200); v_q := coalesce(nullif(v->>'quantite', '')::numeric, 1);
    IF v_nom IS NULL OR v_q <= 0 OR v_q > 100000 THEN RAISE EXCEPTION 'Une ligne de matériel : un nom et une quantité' USING ERRCODE = '22023'; END IF;
    v_materiel := v_materiel || jsonb_build_object('nom', v_nom, 'quantite', v_q);
  END LOOP;
  INSERT INTO public.etape_modeles (type, materiel, criteres) VALUES (v_type, v_materiel, ARRAY(SELECT DISTINCT unnest(coalesce(_criteres, '{}')) ORDER BY 1))
    ON CONFLICT (type) DO UPDATE SET materiel = EXCLUDED.materiel, criteres = EXCLUDED.criteres;
  RETURN public.etape_reglages_lire();
EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'Valeur illisible' USING ERRCODE = '22023';
END $f$;

-- ─── 5. « À emporter » ───────────────────────────────────────────────────────

-- Créer la liste (pièces du chantier puis matériel du modèle), ou y ajouter les pièces arrivées depuis.
CREATE FUNCTION public.etape_liste_preparer(_etape uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE e public.affaire_etapes_logistiques; neuve boolean;
BEGIN
  IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'À faire dans Staffing' USING ERRCODE = '42501'; END IF;
  SELECT * INTO e FROM public.affaire_etapes_logistiques x WHERE x.id = _etape FOR UPDATE;
  IF e.id IS NULL OR NOT public.etape_int_modifie(e.affaire_id) THEN RAISE EXCEPTION 'Accès affaire refusé' USING ERRCODE = '42501'; END IF;
  IF e.statut::text = 'annule' THEN RAISE EXCEPTION 'Cette étape est annulée' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.etape_listes (etape_id) VALUES (e.id) ON CONFLICT DO NOTHING;
  neuve := FOUND;
  -- Une pièce supprimée et pas chargée s'en va ; chargée, elle reste et le dit.
  DELETE FROM public.etape_lignes l WHERE l.etape_id = e.id AND l.genre = 'piece' AND l.charge_par IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.fabrication_pieces p WHERE p.id = l.piece_id AND p.supprime_le IS NULL);
  -- Une quantité qui change : la ligne prend la nouvelle, et se recoche.
  UPDATE public.etape_lignes l SET quantite = p.quantite, charge_par = NULL, decharge_par = NULL, manque = NULL, manque_par = NULL
    FROM public.fabrication_pieces p WHERE l.etape_id = e.id AND p.id = l.piece_id AND p.supprime_le IS NULL AND p.quantite > 0 AND p.quantite <> l.quantite;
  UPDATE public.etape_lignes l SET nom = left(p.nom, 200), repere = p.code, ordre = p.ordre FROM public.fabrication_pieces p WHERE l.etape_id = e.id AND p.id = l.piece_id;
  INSERT INTO public.etape_lignes (etape_id, genre, piece_id, repere, nom, quantite, ordre)
    SELECT e.id, 'piece', p.id, p.code, left(p.nom, 200), p.quantite, p.ordre FROM public.fabrication_pieces p
      WHERE p.affaire_id = e.affaire_id AND p.supprime_le IS NULL AND NOT p.est_groupe AND p.quantite > 0
        AND NOT EXISTS (SELECT 1 FROM public.etape_lignes l WHERE l.etape_id = e.id AND l.piece_id = p.id);
  IF neuve THEN
    INSERT INTO public.etape_lignes (etape_id, genre, nom, quantite, ordre)
      SELECT e.id, 'materiel', x.v->>'nom', (x.v->>'quantite')::numeric, x.n FROM public.etape_modeles m,
        LATERAL jsonb_array_elements(m.materiel) WITH ORDINALITY x(v, n) WHERE m.type = e.type;
  END IF;
  RETURN public.etape_int_liste(e.id);
END $f$;

-- Ajouter ou retirer une ligne de matériel sur cette liste seulement.
CREATE FUNCTION public.etape_liste_materiel(_etape uuid, _x jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_affaire uuid; v_nom text; v_q numeric;
BEGIN
  IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'À faire dans Staffing' USING ERRCODE = '42501'; END IF;
  SELECT x.affaire_id INTO v_affaire FROM public.affaire_etapes_logistiques x WHERE x.id = _etape AND x.statut::text <> 'annule';
  IF v_affaire IS NULL OR NOT public.etape_int_modifie(v_affaire) THEN RAISE EXCEPTION 'Accès affaire refusé' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.etape_listes l WHERE l.etape_id = _etape) THEN RAISE EXCEPTION 'Créez d''abord la liste' USING ERRCODE = '22023'; END IF;
  IF _x ? 'retirer' THEN
    DELETE FROM public.etape_lignes l WHERE l.id = (_x->>'retirer')::uuid AND l.etape_id = _etape AND (l.genre = 'materiel'
      OR NOT EXISTS (SELECT 1 FROM public.fabrication_pieces p WHERE p.id = l.piece_id AND p.supprime_le IS NULL));
  ELSE
    v_nom := public.etape_int_texte(_x, 'nom', 200); v_q := coalesce(nullif(_x->>'quantite', '')::numeric, 1);
    IF v_nom IS NULL OR v_q <= 0 OR v_q > 100000 THEN RAISE EXCEPTION 'Un nom et une quantité' USING ERRCODE = '22023'; END IF;
    IF (SELECT count(*) FROM public.etape_lignes l WHERE l.etape_id = _etape) >= 1000 THEN RAISE EXCEPTION 'Liste trop longue' USING ERRCODE = '22023'; END IF;
    INSERT INTO public.etape_lignes (etape_id, genre, nom, quantite, ordre) SELECT _etape, 'materiel', v_nom, v_q, coalesce(max(l.ordre), 0) + 1 FROM public.etape_lignes l WHERE l.etape_id = _etape AND l.genre = 'materiel'
      HAVING NOT EXISTS (SELECT 1 FROM public.etape_lignes y WHERE y.etape_id = _etape AND y.genre = 'materiel' AND y.nom = v_nom AND y.quantite = v_q);
  END IF;
  RETURN public.etape_int_liste(_etape);
EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'Valeur illisible' USING ERRCODE = '22023';
END $f$;

-- La liste d'une étape, pour qui la lit : ceux du planning, ceux qui la modifient, les personnes placées.
CREATE FUNCTION public.etape_emporter_lire(_jeton text, _etape uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q record; e public.affaire_etapes_logistiques; v_coche boolean;
BEGIN
  SELECT * INTO q FROM public.etape_int_qui(_jeton);
  IF q.acces <> 'ouvert' THEN RETURN jsonb_build_object('acces', 'non'); END IF;
  SELECT * INTO e FROM public.affaire_etapes_logistiques x WHERE x.id = _etape;
  v_coche := e.id IS NOT NULL AND e.statut::text <> 'annule' AND (public.etape_int_place(e.id, q.employe) OR (q.compte IS NOT NULL AND public.etape_int_modifie(e.affaire_id)));
  IF e.id IS NULL OR NOT (v_coche OR (q.compte IS NOT NULL AND public.etape_int_lit())) THEN RETURN jsonb_build_object('acces', 'non'); END IF;
  RETURN jsonb_build_object('acces', 'ouvert', 'coche', v_coche, 'liste', public.etape_int_liste(e.id));
END $f$;

-- « Mon chantier » : les listes des étapes où la personne peut cocher.
CREATE FUNCTION public.etape_emporter_chantier(_jeton text, _affaire uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q record;
BEGIN
  SELECT * INTO q FROM public.etape_int_qui(_jeton);
  IF q.acces <> 'ouvert' THEN RETURN '[]'::jsonb; END IF;
  RETURN (SELECT coalesce(jsonb_agg(public.etape_int_liste(e.id) ORDER BY e.date_debut, e.id), '[]'::jsonb)
    FROM public.affaire_etapes_logistiques e JOIN public.etape_listes s ON s.etape_id = e.id
    WHERE e.affaire_id = _affaire AND e.statut::text <> 'annule' AND coalesce(e.date_fin, e.date_debut) >= public.heures_int_aujourdhui() - 7
      AND (public.etape_int_place(e.id, q.employe) OR (q.compte IS NOT NULL AND public.etape_int_modifie(e.affaire_id))));
END $f$;

-- Cocher ou signaler. À plusieurs au même instant : chaque geste ne change que sa case. Une fois par clé.
CREATE FUNCTION public.etape_cocher(_jeton text, _cle uuid, _ligne uuid, _quoi text, _valeur boolean, _mot text, _generation integer) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q record; l public.etape_lignes; s public.etape_listes; e public.affaire_etapes_logistiques; v_mot text; deja uuid;
BEGIN
  IF _cle IS NULL OR _quoi IS NULL OR _quoi NOT IN ('charge','decharge','manque') OR _valeur IS NULL THEN RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
  SELECT * INTO q FROM public.etape_int_qui(_jeton);
  IF q.acces <> 'ouvert' THEN RETURN jsonb_build_object('refus', 'L''accès est fermé. Montre-le à ton chef.'); END IF;
  SELECT * INTO l FROM public.etape_lignes x WHERE x.id = _ligne;
  IF l.id IS NULL THEN RETURN jsonb_build_object('refus', 'Cette ligne n''est plus sur la liste.'); END IF;
  SELECT * INTO s FROM public.etape_listes x WHERE x.etape_id = l.etape_id FOR UPDATE;
  SELECT * INTO e FROM public.affaire_etapes_logistiques x WHERE x.id = l.etape_id;
  IF NOT (public.etape_int_place(e.id, q.employe) OR (q.compte IS NOT NULL AND public.etape_int_modifie(e.affaire_id))) THEN
    RETURN jsonb_build_object('refus', 'Tu n''es pas placé sur cette étape.'); END IF;
  IF e.statut::text = 'annule' THEN RETURN jsonb_build_object('refus', 'Cette étape est annulée.'); END IF;
  SELECT g.ligne_id INTO deja FROM public.etape_gestes g WHERE g.cle = _cle;
  IF deja IS NOT NULL THEN
    IF deja <> _ligne THEN RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
    RETURN jsonb_build_object('ok', true, 'rejoue', true, 'liste', public.etape_int_liste(e.id));
  END IF;
  IF _generation IS DISTINCT FROM s.generation THEN
    RETURN jsonb_build_object('refus', 'L''étape a été déplacée : la liste repart de zéro. Coche de nouveau.'); END IF;
  IF _quoi = 'manque' AND _valeur THEN
    v_mot := left(nullif(btrim(coalesce(_mot, '')), ''), 200);
    IF v_mot IS NULL THEN RETURN jsonb_build_object('refus', 'Écris un mot sur ce qui manque.'); END IF;
  END IF;
  -- Déjà cochée par quelqu'un : son prénom reste.
  UPDATE public.etape_lignes x SET
    charge_par = CASE WHEN _quoi = 'charge' THEN CASE WHEN _valeur THEN coalesce(x.charge_par, q.prenom) END ELSE x.charge_par END,
    decharge_par = CASE WHEN _quoi = 'decharge' THEN CASE WHEN _valeur THEN coalesce(x.decharge_par, q.prenom) END ELSE x.decharge_par END,
    manque = CASE WHEN _quoi = 'manque' THEN v_mot ELSE x.manque END,
    manque_par = CASE WHEN _quoi = 'manque' THEN CASE WHEN _valeur THEN q.prenom END ELSE x.manque_par END
    WHERE x.id = l.id;
  INSERT INTO public.etape_gestes (cle, ligne_id) VALUES (_cle, l.id);
  RETURN jsonb_build_object('ok', true, 'liste', public.etape_int_liste(e.id));
END $f$;

-- ─── 6. « Mon planning » : le voyage, la veille et le jour même ──────────────

CREATE FUNCTION public.etape_moi(_jeton text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q record; j date := public.heures_int_aujourdhui();
BEGIN
  SELECT * INTO q FROM public.etape_int_qui(_jeton);
  IF q.acces <> 'ouvert' OR q.employe IS NULL THEN RETURN jsonb_build_object('etapes', '{}'::jsonb); END IF;
  RETURN jsonb_build_object('etapes', (SELECT coalesce(jsonb_object_agg(z.id, z.x), '{}'::jsonb) FROM (
    SELECT p.etape_id id, jsonb_strip_nulls(jsonb_build_object(
        'voyage', public.etape_int_complet(p.etape_id, false)->'voyage',
        'liste', CASE WHEN EXISTS (SELECT 1 FROM public.etape_listes s WHERE s.etape_id = p.etape_id) THEN true END)) x
    FROM (SELECT DISTINCT a.etape_id FROM public.planning_int_affectations(j, j + 1, q.employe) a WHERE a.etape_id IS NOT NULL) p) z WHERE z.x <> '{}'::jsonb));
END $f$;

-- Le serveur de l'application ouvre le document d'un voyage ou d'un stationnement à la personne placée (ou qui modifie).
CREATE FUNCTION public.etape_srv_document(_jeton text, _compte uuid, _document uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q record; d public.affaire_documents;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(_compte::text, ''), true),
    set_config('request.jwt.claims', CASE WHEN _compte IS NULL THEN '{}' ELSE jsonb_build_object('sub', _compte, 'role', 'authenticated')::text END, true);
  SELECT * INTO q FROM public.etape_int_qui(_jeton);
  IF q.acces <> 'ouvert' THEN RETURN NULL; END IF;
  SELECT * INTO d FROM public.affaire_documents x WHERE x.id = _document AND x.deleted_at IS NULL AND coalesce(x.categorie, '') NOT IN ('devis_setup', 'offre_fournisseur')
    AND NOT EXISTS (SELECT 1 FROM public.affaire_documents p WHERE p.id = x.document_parent_id AND coalesce(p.categorie, '') IN ('devis_setup', 'offre_fournisseur'));
  IF d.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.affaire_etapes_logistiques e WHERE e.affaire_id = d.affaire_id AND e.statut::text <> 'annule'
      AND (EXISTS (SELECT 1 FROM public.etape_voyages v WHERE v.etape_id = e.id AND v.document_id = d.id)
        OR EXISTS (SELECT 1 FROM public.etape_complements c WHERE c.etape_id = e.id AND c.stationnement_document_id = d.id))
      AND ((q.compte IS NOT NULL AND public.etape_int_modifie(e.affaire_id))
        OR (public.etape_int_place(e.id, q.employe) AND coalesce(e.date_fin, e.date_debut) >= public.heures_int_aujourdhui() - 1))) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('chemin', d.storage_path, 'mime', d.mime_type, 'nom', coalesce(nullif(btrim(d.nom_lisible), ''), d.filename));
END $f$;

-- ─── 7. « À rendre » : une alerte deux jours avant, dans Staffing, une fois ──

CREATE FUNCTION public.etape_int_alerter() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r record; u uuid; n integer;
BEGIN
  FOR r IN SELECT x.id, x.quoi, x.avant, e.affaire_id, a.numero, a.chef_projet_id FROM public.etape_a_rendre x JOIN public.affaire_etapes_logistiques e ON e.id = x.etape_id
      JOIN public.affaires a ON a.id = e.affaire_id AND a.archived_at IS NULL
      WHERE x.rendu_le IS NULL AND x.alerte_le IS NULL AND e.statut::text <> 'annule' AND x.avant <= public.heures_int_aujourdhui() + 2 FOR UPDATE OF x SKIP LOCKED LOOP
    n := 0;
    FOR u IN SELECT DISTINCT q.uid FROM (SELECT r.chef_projet_id uid UNION SELECT ur.user_id FROM public.user_roles ur WHERE ur.role::text = 'logistique' AND ur.status::text <> 'desactive') q
        WHERE q.uid IS NOT NULL AND public.heures_int_compte_actif(q.uid) LOOP
      n := n + 1;
      INSERT INTO public.notifications (user_id, type, titre, message, lien) VALUES (u, 'system'::public.notification_type, 'À rendre',
        left(format('%s, chantier %s : à rendre avant le %s.', r.quoi, r.numero, to_char(r.avant, 'DD/MM')), 500), '/logistique?vue=departs');
    END LOOP;
    IF n = 0 THEN
      INSERT INTO public.notifications (user_id, type, titre, message, lien) SELECT DISTINCT ur.user_id, 'system'::public.notification_type, 'À rendre',
        left(format('%s, chantier %s : à rendre avant le %s.', r.quoi, r.numero, to_char(r.avant, 'DD/MM')), 500), '/logistique?vue=departs'
        FROM public.user_roles ur WHERE ur.role::text = 'admin' AND ur.status::text <> 'desactive';
    END IF;
    UPDATE public.etape_a_rendre x SET alerte_le = clock_timestamp() WHERE x.id = r.id;
  END LOOP;
END $f$;

-- ─── 8. Les droits, fonction par fonction ────────────────────────────────────

DO $droits$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS s, p.proname AS n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'etape\_%'
      AND p.proname IN ('etape_int_lit','etape_int_modifie','etape_int_regle','etape_int_place','etape_int_qui','etape_int_texte','etape_int_date','etape_int_document','etape_int_nom_document',
        'etape_int_manque','etape_int_complet','etape_int_liste','etape_int_deplacee','etape_int_alerter','etape_complet_enregistrer','etape_depart_lire','etape_choix','etape_departs_lire',
        'etape_reglages_lire','etape_reglages_ecrire','etape_liste_preparer','etape_liste_materiel','etape_emporter_lire','etape_emporter_chantier','etape_cocher','etape_moi','etape_srv_document') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f.s);
    IF f.n IN ('etape_complet_enregistrer','etape_depart_lire','etape_choix','etape_departs_lire','etape_reglages_lire','etape_reglages_ecrire','etape_liste_preparer',
        'etape_liste_materiel','etape_emporter_lire','etape_emporter_chantier','etape_cocher','etape_moi') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.s);
    END IF;
    -- Le téléphone accepté n'a pas de compte : son jeton le désigne.
    IF f.n IN ('etape_emporter_lire','etape_emporter_chantier','etape_cocher','etape_moi') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon', f.s); END IF;
    IF f.n = 'etape_srv_document' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.s); END IF;
  END LOOP;
END $droits$;

-- L'écran sait que tout est en place par ces droits, lus au démarrage avec les autres : aucun appel de plus sinon.
INSERT INTO public.capabilities (key, label, description, category, sort_order) VALUES
  ('logistique.depart.voir', 'L''étape complète', 'Chauffeur, contact sur place, stationnement, « À emporter » et « Il manque ».', 'logistique', 920),
  ('logistique.depart.regler', 'Régler les départs', 'Le matériel et ce qui compte comme manquant, par type d''étape.', 'logistique', 921);
INSERT INTO public.role_capabilities (role, capability, granted)
  SELECT r.role, 'logistique.depart.voir', true FROM unnest(enum_range(NULL::public.app_role)) r(role) WHERE r.role::text <> 'ecran_atelier';
INSERT INTO public.role_capabilities (role, capability, granted) VALUES ('admin', 'logistique.depart.regler', true), ('logistique', 'logistique.depart.regler', true);

DO $tache$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('etape-a-rendre', '40 5 * * *', 'SELECT public.etape_int_alerter()');
  END IF;
END $tache$;

--RETOUR DO $r$ BEGIN IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN PERFORM cron.unschedule('etape-a-rendre'); END IF; END $r$;
--RETOUR DELETE FROM public.role_capabilities WHERE capability IN ('logistique.depart.voir', 'logistique.depart.regler');
--RETOUR DELETE FROM public.capabilities WHERE key IN ('logistique.depart.voir', 'logistique.depart.regler');
--RETOUR DROP TRIGGER trg_etape_liste_deplacee ON public.affaire_etapes_logistiques;
--RETOUR ALTER POLICY contacts_log_select ON public.contacts_logistiques USING (public.user_has_cap('logistique.planning.view'));
--RETOUR CREATE OR REPLACE FUNCTION public.app_modifier_etape_logistique(_id uuid, _patch jsonb)
--RETOUR  RETURNS jsonb
--RETOUR  LANGUAGE plpgsql
--RETOUR  SET search_path TO 'public'
--RETOUR AS $function$ DECLARE k text; sets text:=''; result jsonb; e public.affaire_etapes_logistiques; d date; f date; BEGIN IF _patch->>'statut'='annule' AND length(trim(COALESCE(_patch->>'commentaire_equipe',''))) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Motif annulation obligatoire'; END IF; SELECT * INTO e FROM affaire_etapes_logistiques WHERE id=_id; PERFORM public.app_assert_affaire_write(e.affaire_id,'logistique.etape.edit'); d:=CASE WHEN _patch ? 'date_debut' THEN (_patch->>'date_debut')::date ELSE e.date_debut END; f:=CASE WHEN _patch ? 'date_fin' THEN (_patch->>'date_fin')::date ELSE e.date_fin END; IF d IS NULL OR f<d THEN RAISE EXCEPTION 'Dates invalides'; END IF; IF jsonb_typeof(_patch)<>'object' OR _patch='{}'::jsonb THEN RAISE EXCEPTION 'Modification vide'; END IF; FOR k IN SELECT jsonb_object_keys(_patch) LOOP IF k NOT IN ('type','sens','date_debut','date_fin','heure_debut','heure_fin','horaire_libre','lieu_libre','nb_personnes','responsable','vehicule_id','immatriculation_libre','acces','note','commentaire_equipe','statut','nb_chefs_equipe','nb_vehicules','permis_requis','caces_requis','caces_autre_requis') THEN RAISE EXCEPTION 'Champ interdit: %',k; END IF; sets:=sets || CASE WHEN sets='' THEN '' ELSE ',' END || format('%I=p.%I',k,k); END LOOP; EXECUTE format('UPDATE public.affaire_etapes_logistiques t SET %s FROM jsonb_populate_record(NULL::public.affaire_etapes_logistiques,$1) p WHERE t.id=$2 RETURNING jsonb_build_object(''id'',t.id)',sets) INTO result USING _patch,_id; IF result IS NULL THEN RAISE EXCEPTION 'Modification refusée par les droits'; END IF; RETURN result; END $function$;
--RETOUR DO $r$ DECLARE f record; BEGIN FOR f IN SELECT p.oid::regprocedure AS s FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('etape_int_lit','etape_int_modifie','etape_int_regle','etape_int_place','etape_int_qui','etape_int_texte','etape_int_date','etape_int_document','etape_int_nom_document','etape_int_manque','etape_int_complet','etape_int_liste','etape_int_deplacee','etape_int_alerter','etape_complet_enregistrer','etape_depart_lire','etape_choix','etape_departs_lire','etape_reglages_lire','etape_reglages_ecrire','etape_liste_preparer','etape_liste_materiel','etape_emporter_lire','etape_emporter_chantier','etape_cocher','etape_moi','etape_srv_document') LOOP EXECUTE 'DROP FUNCTION ' || f.s; END LOOP; END $r$;
--RETOUR DROP TABLE public.etape_gestes, public.etape_lignes, public.etape_listes, public.etape_modeles, public.etape_voyages, public.etape_a_rendre, public.etape_complements;
