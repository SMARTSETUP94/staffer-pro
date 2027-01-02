-- PROPOSITION À APPROUVER PAR GABIN — NON APPLIQUÉE. Lot 2.32, le carnet de teintes.
--
-- À appliquer APRÈS docs/propositions/debit-peinture-a-approuver.sql (lot 2.29) : elle reprend les teintes du chantier
-- (fabrication_teintes) et les étapes de peinture (fabrication_gammes). Sinon elle s'arrête.
-- ADDITIVE : huit tables, leurs fonctions, et UNE colonne de plus sur les cases cochées du lot 2.27
-- (fabrication_fiche_coches.le : l'instant où une étape est cochée, pour dire quand elle sera sèche ; vide pour les cases
-- cochées avant). Aucune fonction, policy, contrainte ou donnée existante n'est modifiée.
-- Tant que ce fichier n'est pas appliqué, les fonctions manquent (PGRST202) : aucun onglet, aucun bouton.
-- Les photos vont dans le stockage privé existant « affaires-photos », sous carnet-teintes/ : aucun accès direct, elles
-- passent par une adresse du serveur qui vérifie la tablette ou le compte.
--
-- Ni prix, ni heure de travail, ni durée par personne : un temps de séchage est celui du produit. Aucun stock.
-- Retour en arrière : section en fin de fichier.

DO $garde$
BEGIN
 IF to_regclass('public.fabrication_teintes') IS NULL OR to_regclass('public.fabrication_gammes') IS NULL
   OR to_regclass('public.fabrication_fiche_coches') IS NULL
 THEN RAISE EXCEPTION 'Appliquer d''abord la proposition du lot 2.29 (debit-peinture-a-approuver.sql)'; END IF;
 IF to_regclass('public.carnet_teintes') IS NOT NULL THEN RAISE EXCEPTION 'Proposition déjà appliquée'; END IF;
END $garde$;

-- 1. Les tables. Rien ne se supprime : une fiche ou une photo se retire.
CREATE TABLE public.carnet_teintes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 version integer NOT NULL DEFAULT 1,
 fiche jsonb NOT NULL,                     -- les champs de la fiche, filtrés un par un par carnet_int_propre
 cree_par text NOT NULL,
 cree_le timestamptz NOT NULL DEFAULT clock_timestamp(),
 maj_par text NOT NULL,
 maj_le timestamptz NOT NULL DEFAULT clock_timestamp(),
 retiree_le timestamptz,
 retiree_par text
);
-- Une correction garde la version d'avant, avec qui l'avait écrite et quand.
CREATE TABLE public.carnet_versions (
 teinte_id uuid NOT NULL REFERENCES public.carnet_teintes(id),
 version integer NOT NULL,
 fiche jsonb NOT NULL,
 par text NOT NULL,
 le timestamptz NOT NULL,
 PRIMARY KEY (teinte_id, version)
);
-- Les chantiers où une teinte a servi. cle : la teinte du chantier (vide si dite sans elle).
CREATE TABLE public.carnet_chantiers (
 teinte_id uuid NOT NULL REFERENCES public.carnet_teintes(id),
 affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
 cle text NOT NULL DEFAULT '' CHECK (cle = '' OR cle ~ '^[0-9a-f]{16}$'),
 par text NOT NULL,
 le timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (teinte_id, affaire_id, cle)
);
CREATE INDEX carnet_chantiers_affaire ON public.carnet_chantiers (affaire_id, cle);
-- Un échantillon par teinte et par chantier ; son histoire est gardée à part.
CREATE TABLE public.carnet_echantillons (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
 cle text NOT NULL CHECK (cle ~ '^[0-9a-f]{16}$'),
 nom text NOT NULL,
 couleur text,
 etat text NOT NULL CHECK (etat IN ('demande','fait','envoye','accepte','refuse','annule')),
 voulu_le date,
 a_qui text NOT NULL DEFAULT '' CHECK (length(a_qui) <= 120),
 mot text NOT NULL DEFAULT '' CHECK (length(mot) <= 500),
 jalons jsonb NOT NULL DEFAULT '{}'::jsonb,  -- {"demande":{"par":…,"le":…}, "fait":…, "envoye":…, "accepte":…, "refuse":…}
 lien_demande uuid,                          -- demande « Votre accord » du lot 2.30, si elle existe
 version integer NOT NULL DEFAULT 1,
 maj_le timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE (affaire_id, cle)
);
CREATE TABLE public.carnet_historique (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 echantillon_id uuid NOT NULL REFERENCES public.carnet_echantillons(id) ON DELETE CASCADE,
 geste text NOT NULL,
 avant jsonb NOT NULL,
 par text NOT NULL,
 le timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX carnet_historique_echantillon ON public.carnet_historique (echantillon_id, id DESC);
CREATE TABLE public.carnet_photos (
 id uuid PRIMARY KEY,
 teinte_id uuid REFERENCES public.carnet_teintes(id),
 echantillon_id uuid REFERENCES public.carnet_echantillons(id) ON DELETE CASCADE,
 chemin text NOT NULL UNIQUE,
 taille integer NOT NULL CHECK (taille BETWEEN 1 AND 5242880),
 par text NOT NULL,
 le timestamptz NOT NULL DEFAULT clock_timestamp(),
 retiree_le timestamptz,
 CHECK (num_nonnulls(teinte_id, echantillon_id) = 1)
);
CREATE INDEX carnet_photos_teinte ON public.carnet_photos (teinte_id);
CREATE INDEX carnet_photos_echantillon ON public.carnet_photos (echantillon_id);
-- Un envoi déjà reçu n'agit pas deux fois : sa réponse est gardée.
CREATE TABLE public.carnet_envois (
 operation uuid PRIMARY KEY,
 resultat jsonb NOT NULL,
 le timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- « Attendre … heures avant la suite », par étape de peinture. Pas de ligne : rien ne change.
CREATE TABLE public.carnet_sechages (
 etape_cle text PRIMARY KEY CHECK (etape_cle ~ '^[a-z0-9]{1,12}$'),
 heures numeric(6,2) NOT NULL CHECK (heures > 0 AND heures <= 720),
 maj_par uuid NOT NULL,
 maj_le timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- L'instant où une case est cochée. Ajouté sans valeur pour les cases existantes, rempli pour les suivantes.
ALTER TABLE public.fabrication_fiche_coches ADD COLUMN le timestamptz;
ALTER TABLE public.fabrication_fiche_coches ALTER COLUMN le SET DEFAULT clock_timestamp();

ALTER TABLE public.carnet_teintes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carnet_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carnet_chantiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carnet_echantillons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carnet_historique ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carnet_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carnet_envois ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carnet_sechages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.carnet_teintes, public.carnet_versions, public.carnet_chantiers, public.carnet_echantillons,
 public.carnet_historique, public.carnet_photos, public.carnet_envois, public.carnet_sechages
 FROM PUBLIC, anon, authenticated, service_role;
-- Aucune policy et aucun droit : seules les fonctions ci-dessous lisent et écrivent.

-- 2. Qui peut. Lire : ceux qui lisent la fabrication (et le chef d'atelier). Écrire une fiche : le chef d'atelier et ceux
-- qui peuvent modifier la fabrication. Jamais le compte d'un écran ni un compte d'atelier « métier ».
CREATE FUNCTION public.carnet_int_droit_lire() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT auth.uid() IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = auth.uid() AND u.role::text IN ('ecran_atelier','atelier_metier'))
  AND (EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = auth.uid() AND u.role::text IN ('admin','atelier_chef'))
   OR (EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = auth.uid() AND u.role::text = 'bureau_etude') AND public.user_has_cap('section.fabrication'))
   OR (public.user_has_cap('section.affaires') AND (EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = auth.uid() AND u.role::text = 'commercial')
     OR EXISTS (SELECT 1 FROM public.affaire_roles r JOIN public.employes e ON e.id = r.employe_id
        WHERE e.profile_id = auth.uid() AND e.actif AND r.role::text IN ('responsable_projet','charge_affaires')))));
$fn$;
CREATE FUNCTION public.carnet_int_droit_ecrire() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT auth.uid() IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = auth.uid() AND u.role::text IN ('ecran_atelier','atelier_metier'))
  AND (EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = auth.uid() AND u.role::text IN ('admin','atelier_chef'))
   OR (EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = auth.uid() AND u.role::text = 'bureau_etude') AND public.user_has_cap('section.fabrication'))
   OR (public.user_has_cap('section.affaires') AND EXISTS (SELECT 1 FROM public.affaire_roles r JOIN public.employes e ON e.id = r.employe_id
        WHERE e.profile_id = auth.uid() AND e.actif AND r.role::text = 'responsable_projet')));
$fn$;
CREATE FUNCTION public.carnet_int_prenom(_compte uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT left(coalesce(
  (SELECT nullif(btrim(e.prenom),'') FROM public.employes e WHERE e.profile_id = _compte ORDER BY e.actif DESC NULLS LAST, e.created_at LIMIT 1),
  (SELECT nullif(split_part(btrim(p.full_name),' ',1),'') FROM public.profiles p WHERE p.id = _compte),
  'Compte'), 40);
$fn$;
-- Recherche sans majuscules ni accents.
CREATE FUNCTION public.carnet_int_plat(_t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $fn$
 SELECT translate(lower(coalesce(_t,'')), 'àâäáéèêëíîïóôöúùûüçñ', 'aaaaeeeeiiiooouuuucn');
$fn$;
-- « RAL 9005 », « ral9005 » et « 9005 » en RAL sont la même référence.
CREATE FUNCTION public.carnet_int_reference(_nuancier text, _code text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $fn$
 SELECT CASE WHEN _nuancier IS NULL OR nullif(btrim(coalesce(_code,'')),'') IS NULL THEN NULL
  ELSE upper(_nuancier) || ':' || regexp_replace(regexp_replace(upper(btrim(_code)), '^(RAL|NCS|PANTONE)\s*', ''), '\s+', '', 'g') END;
$fn$;

-- Les champs d'une fiche : seuls ceux-ci, chacun borné. Une référence n'est jamais devinée : sans code, « Sans référence ».
CREATE FUNCTION public.carnet_int_propre(_base jsonb, _f jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $fn$
DECLARE k text; v text; n jsonb; lim record; l jsonb; recette jsonb := '[]'; x numeric;
BEGIN
 IF jsonb_typeof(_f) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Fiche invalide'; END IF;
 FOR k IN SELECT jsonb_object_keys(_f) LOOP
  IF k NOT IN ('nom','nuancier','code','produit','brillance','support','application','couches','sechage_couches_h','sechage_manip_h','recette','effet','mot','couleur')
  THEN RAISE EXCEPTION 'Champ refusé : %', k; END IF;
 END LOOP;
 n := coalesce(_base, '{"nom":"","nuancier":null,"code":null,"produit":"","brillance":"","support":"","application":"","couches":null,
   "sechage_couches_h":null,"sechage_manip_h":null,"recette":[],"effet":null,"mot":"","couleur":null}'::jsonb) || _f;
 FOR lim IN SELECT * FROM (VALUES ('nom',120),('produit',160),('brillance',60),('support',120),('application',120),('mot',1000)) t(champ,maxi) LOOP
  v := btrim(coalesce(n->>lim.champ,''));
  IF length(v) > lim.maxi THEN RAISE EXCEPTION 'Texte trop long : %', lim.champ; END IF;
  n := jsonb_set(n, ARRAY[lim.champ], to_jsonb(v));
 END LOOP;
 IF n->>'nom' = '' THEN RAISE EXCEPTION 'Nom de la teinte obligatoire'; END IF;
 v := nullif(btrim(coalesce(n->>'code','')), '');
 IF v IS NULL THEN n := n || '{"code":null,"nuancier":null}'::jsonb;
 ELSE
  IF n->>'nuancier' IS NULL OR n->>'nuancier' NOT IN ('RAL','NCS','Pantone','libre') THEN RAISE EXCEPTION 'Nuancier inconnu'; END IF;
  IF length(v) > 60 THEN RAISE EXCEPTION 'Référence trop longue'; END IF;
  IF n->>'nuancier' = 'RAL' AND v !~* '^(RAL\s*)?(DESIGN\s*)?\d{3,4}([\s-]?\d{2}[\s-]?\d{2})?$' THEN RAISE EXCEPTION 'Une référence RAL a quatre chiffres'; END IF;
  n := jsonb_set(n, '{code}', to_jsonb(v));
 END IF;
 IF jsonb_typeof(n->'couches') NOT IN ('number','null') OR (jsonb_typeof(n->'couches') = 'number'
   AND ((n->>'couches')::numeric NOT BETWEEN 1 AND 20 OR (n->>'couches')::numeric % 1 <> 0))
 THEN RAISE EXCEPTION 'Nombre de couches : de 1 à 20'; END IF;
 FOREACH k IN ARRAY ARRAY['sechage_couches_h','sechage_manip_h'] LOOP
  IF jsonb_typeof(n->k) NOT IN ('number','null') THEN RAISE EXCEPTION 'Temps de séchage invalide'; END IF;
  IF jsonb_typeof(n->k) = 'number' THEN
   x := round((n->>k)::numeric, 2);
   IF x <= 0 OR x > 720 THEN RAISE EXCEPTION 'Temps de séchage : plus de 0 et 720 heures au plus'; END IF;
   n := jsonb_set(n, ARRAY[k], to_jsonb(x));
  END IF;
 END LOOP;
 IF n->>'effet' IS NOT NULL AND n->>'effet' NOT IN ('patine','faux_bois','faux_marbre','beton') THEN RAISE EXCEPTION 'Effet inconnu'; END IF;
 IF n->>'couleur' IS NOT NULL THEN
  IF lower(n->>'couleur') !~ '^#[0-9a-f]{6}$' THEN RAISE EXCEPTION 'Couleur invalide'; END IF;
  n := jsonb_set(n, '{couleur}', to_jsonb(lower(n->>'couleur')));
 END IF;
 IF jsonb_typeof(n->'recette') IS DISTINCT FROM 'array' OR jsonb_array_length(n->'recette') > 30 THEN RAISE EXCEPTION 'Recette : 30 lignes au plus'; END IF;
 FOR l IN SELECT value FROM jsonb_array_elements(n->'recette') LOOP
  IF jsonb_typeof(l) <> 'object' OR l - ARRAY['nom','quantite','unite'] <> '{}'::jsonb
   OR length(btrim(coalesce(l->>'nom',''))) NOT BETWEEN 1 AND 120 OR length(coalesce(l->>'quantite','')) > 20 OR length(coalesce(l->>'unite','')) > 20
  THEN RAISE EXCEPTION 'Recette : chaque ligne a un nom, et au plus une quantité et une unité courtes'; END IF;
  recette := recette || jsonb_build_object('nom', btrim(l->>'nom'), 'quantite', btrim(coalesce(l->>'quantite','')), 'unite', btrim(coalesce(l->>'unite','')));
 END LOOP;
 n := jsonb_set(n, '{recette}', recette);
 IF n::text ~* '[<>€]|https?:|www\.|[0-9]\s*(euros?|eur|ttc|ht)\M' THEN RAISE EXCEPTION 'Ni prix, ni lien, ni balise dans une fiche'; END IF;
 RETURN n;
END;
$fn$;

-- La fiche telle qu'on la lit. Jamais de chemin de fichier.
CREATE FUNCTION public.carnet_int_ligne(_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT t.fiche || jsonb_build_object('id',t.id,'version',t.version,'cree_par',t.cree_par,'cree_le',t.cree_le,'maj_par',t.maj_par,'maj_le',t.maj_le,
  'retiree',t.retiree_le IS NOT NULL,
  'photos',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'par',p.par,'le',p.le) ORDER BY p.le, p.id),'[]'::jsonb)
     FROM public.carnet_photos p WHERE p.teinte_id = t.id AND p.retiree_le IS NULL),
  'chantiers',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'numero',a.numero,'nom',a.nom) ORDER BY a.numero, a.id),'[]'::jsonb)
     FROM public.affaires a WHERE a.id IN (SELECT c.affaire_id FROM public.carnet_chantiers c WHERE c.teinte_id = t.id)))
 FROM public.carnet_teintes t WHERE t.id = _id;
$fn$;

-- Chercher par nom, référence, produit, effet ou chantier ; les plus récentes d'abord, 30 au plus.
CREATE FUNCTION public.carnet_int_chercher(_q text, _debut integer) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 WITH q AS (SELECT public.carnet_int_plat(btrim(coalesce(_q,''))) AS q),
 trouvees AS (SELECT t.id, t.maj_le FROM public.carnet_teintes t, q WHERE t.retiree_le IS NULL AND (q.q = '' OR position(q.q IN public.carnet_int_plat(concat_ws(' ',
    t.fiche->>'nom', t.fiche->>'nuancier', t.fiche->>'code', t.fiche->>'produit', t.fiche->>'brillance',
    CASE t.fiche->>'effet' WHEN 'patine' THEN 'patine' WHEN 'faux_bois' THEN 'faux bois' WHEN 'faux_marbre' THEN 'faux marbre' WHEN 'beton' THEN 'béton' END,
    (SELECT string_agg(concat_ws(' ', a.numero, a.nom), ' ') FROM public.carnet_chantiers c JOIN public.affaires a ON a.id = c.affaire_id WHERE c.teinte_id = t.id)))) > 0)),
 page AS (SELECT * FROM trouvees ORDER BY maj_le DESC, id LIMIT 30 OFFSET greatest(coalesce(_debut,0), 0))
 SELECT jsonb_build_object('total', (SELECT count(*) FROM trouvees),
  'lignes', (SELECT coalesce(jsonb_agg(public.carnet_int_ligne(p.id) ORDER BY p.maj_le DESC, p.id),'[]'::jsonb) FROM page p));
$fn$;
-- Pour « Les plus proches » : la couleur de chaque fiche, les plus récentes d'abord.
CREATE FUNCTION public.carnet_int_couleurs() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'nom',x.fiche->>'nom','nuancier',x.fiche->>'nuancier','code',x.fiche->>'code',
   'brillance',x.fiche->>'brillance','couleur',x.fiche->>'couleur') ORDER BY x.maj_le DESC, x.id),'[]'::jsonb)
 FROM (SELECT * FROM public.carnet_teintes WHERE retiree_le IS NULL AND fiche->>'couleur' IS NOT NULL ORDER BY maj_le DESC, id LIMIT 2000) x;
$fn$;
-- Les fiches d'une teinte d'un chantier : reliées à elle, sinon de même référence.
CREATE FUNCTION public.carnet_int_correspondances(_affaire uuid, _cle text, _reference text) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT coalesce(array_agg(x.id ORDER BY x.liee DESC, x.maj_le DESC, x.id), '{}') FROM (
  SELECT t.id, t.maj_le, EXISTS (SELECT 1 FROM public.carnet_chantiers c WHERE c.teinte_id = t.id AND c.affaire_id = _affaire AND c.cle = _cle) liee
  FROM public.carnet_teintes t WHERE t.retiree_le IS NULL AND (
    EXISTS (SELECT 1 FROM public.carnet_chantiers c WHERE c.teinte_id = t.id AND c.affaire_id = _affaire AND c.cle = _cle)
    OR (_reference IS NOT NULL AND public.carnet_int_reference(t.fiche->>'nuancier', t.fiche->>'code') = _reference))
  ORDER BY liee DESC, t.maj_le DESC, t.id LIMIT 3) x;
$fn$;

-- Écrire une fiche : nouvelle (sans id) ou corrigée (avec id et la version lue). Une version dépassée n'écrit rien.
CREATE FUNCTION public.carnet_int_ecrire(_operation uuid, _id uuid, _version integer, _fiche jsonb, _affaire uuid, _cle text, _par text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE t public.carnet_teintes; n jsonb; r jsonb; cible uuid;
BEGIN
 IF _operation IS NULL THEN RAISE EXCEPTION 'Envoi sans identifiant'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('carnet:' || _operation::text, 0));
 SELECT e.resultat INTO r FROM public.carnet_envois e WHERE e.operation = _operation;
 IF FOUND THEN RETURN r; END IF;
 IF _id IS NULL THEN
  n := public.carnet_int_propre(NULL, _fiche);
  INSERT INTO public.carnet_teintes (fiche, cree_par, maj_par) VALUES (n, _par, _par) RETURNING id INTO cible;
 ELSE
  SELECT * INTO t FROM public.carnet_teintes WHERE id = _id FOR UPDATE;
  IF t.id IS NULL THEN RAISE EXCEPTION 'Fiche introuvable'; END IF;
  IF t.retiree_le IS NOT NULL THEN RAISE EXCEPTION 'Fiche retirée : elle ne se modifie plus'; END IF;
  IF _version IS DISTINCT FROM t.version THEN RETURN jsonb_build_object('conflit', true, 'ligne', public.carnet_int_ligne(t.id)); END IF;
  cible := t.id;
  n := public.carnet_int_propre(t.fiche, _fiche);
  IF n <> t.fiche THEN
   INSERT INTO public.carnet_versions (teinte_id, version, fiche, par, le) VALUES (t.id, t.version, t.fiche, t.maj_par, t.maj_le);
   UPDATE public.carnet_teintes SET fiche = n, version = version + 1, maj_par = _par, maj_le = clock_timestamp() WHERE id = t.id;
  END IF;
 END IF;
 IF _affaire IS NOT NULL THEN
  INSERT INTO public.carnet_chantiers (teinte_id, affaire_id, cle, par) VALUES (cible, _affaire, coalesce(_cle, ''), _par) ON CONFLICT DO NOTHING;
 END IF;
 r := jsonb_build_object('conflit', false, 'ligne', public.carnet_int_ligne(cible));
 INSERT INTO public.carnet_envois (operation, resultat) VALUES (_operation, r);
 RETURN r;
END;
$fn$;

-- Une photo : son chemin est imposé (carnet-teintes/<fiche ou échantillon>/<photo>.jpg) ; quatre au plus.
CREATE FUNCTION public.carnet_int_photo(_id uuid, _teinte uuid, _echantillon uuid, _chemin text, _taille integer, _par text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.carnet_photos;
BEGIN
 IF _id IS NULL OR num_nonnulls(_teinte, _echantillon) <> 1 THEN RAISE EXCEPTION 'Photo invalide'; END IF;
 IF _chemin IS DISTINCT FROM 'carnet-teintes/' || coalesce(_teinte, _echantillon)::text || '/' || _id::text || '.jpg'
   OR _taille IS NULL OR _taille NOT BETWEEN 1 AND 5242880 THEN RAISE EXCEPTION 'Photo invalide'; END IF;
 IF _teinte IS NOT NULL THEN
  PERFORM 1 FROM public.carnet_teintes WHERE id = _teinte AND retiree_le IS NULL FOR UPDATE;
 ELSE
  PERFORM 1 FROM public.carnet_echantillons WHERE id = _echantillon FOR UPDATE;
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Fiche introuvable ou retirée'; END IF;
 SELECT * INTO p FROM public.carnet_photos WHERE id = _id;
 IF p.id IS NOT NULL THEN
  IF p.chemin <> _chemin THEN RAISE EXCEPTION 'Photo invalide'; END IF;
  RETURN jsonb_build_object('id', p.id, 'deja', true);
 END IF;
 IF (SELECT count(*) FROM public.carnet_photos WHERE retiree_le IS NULL AND (teinte_id = _teinte OR echantillon_id = _echantillon)) >= 4
 THEN RAISE EXCEPTION 'Quatre photos au plus'; END IF;
 INSERT INTO public.carnet_photos (id, teinte_id, echantillon_id, chemin, taille, par) VALUES (_id, _teinte, _echantillon, _chemin, _taille, _par);
 IF _teinte IS NOT NULL THEN UPDATE public.carnet_teintes SET maj_le = clock_timestamp() WHERE id = _teinte; END IF;
 RETURN jsonb_build_object('id', _id, 'deja', false);
END;
$fn$;

CREATE FUNCTION public.carnet_int_echantillon(_e public.carnet_echantillons) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT jsonb_build_object('id',(_e).id,'affaire_id',(_e).affaire_id,'cle',(_e).cle,'nom',(_e).nom,'couleur',(_e).couleur,'etat',(_e).etat,
  'voulu_le',(_e).voulu_le,'a_qui',(_e).a_qui,'mot',(_e).mot,'jalons',(_e).jalons,'version',(_e).version,'lien_demande',(_e).lien_demande,
  'photos',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'par',p.par,'le',p.le) ORDER BY p.le, p.id),'[]'::jsonb)
     FROM public.carnet_photos p WHERE p.echantillon_id = (_e).id AND p.retiree_le IS NULL));
$fn$;

-- Les teintes à peindre d'un chantier (fiches de finition du lot 2.29), avec leur référence et leurs faces, pièce par pièce.
CREATE FUNCTION public.carnet_int_teintes(_affaire uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 WITH lignes AS (
  SELECT p.nom AS objet, p.code, t.value AS t, t.ordinality - 1 AS rang, x.contenu
  FROM public.fabrication_fiches x JOIN public.fabrication_pieces p ON p.id = x.piece_id AND p.supprime_le IS NULL,
   jsonb_array_elements(x.contenu->'teintes') WITH ORDINALITY t
  WHERE x.affaire_id = _affaire AND x.genre = 'finition' AND x.retire_le IS NULL AND (t.value->>'peinture')::boolean),
 groupes AS (
  SELECT l.t->>'cle' AS cle, min(l.t->>'demande') AS demande, min(l.t->>'ecran') AS ecran, min(l.t->>'finition') AS finition,
   min(l.t->>'aspect') AS aspect, round(sum((l.t->>'m2')::numeric), 1) AS m2,
   (array_agg(l.t->'reference') FILTER (WHERE jsonb_typeof(l.t->'reference') = 'object'))[1] AS decor,
   jsonb_agg(jsonb_build_object('nom', l.objet, 'code', l.code, 'faces', (SELECT coalesce(jsonb_agg(jsonb_build_object('r', q->>'r', 'n', q->>'n', 'q', (q->>'q')::integer, 'faces', (q->>'faces')::integer)
      ORDER BY q->>'r'), '[]'::jsonb) FROM jsonb_array_elements(l.contenu->'pieces') q WHERE q->>'t' = l.rang::text AND (q->>'faces')::integer > 0)) ORDER BY l.objet, l.code) AS objets
  FROM lignes l GROUP BY l.t->>'cle')
 SELECT coalesce(jsonb_agg(jsonb_build_object('cle', g.cle, 'demande', g.demande, 'ecran', g.ecran, 'finition', g.finition, 'aspect', g.aspect, 'm2', g.m2,
   'nuancier', coalesce(c.nuancier, g.decor->>'nuancier'), 'code', coalesce(c.code, g.decor->>'code'), 'choisie_par', c.par, 'objets', g.objets) ORDER BY g.m2 DESC, g.cle), '[]'::jsonb)
 FROM groupes g LEFT JOIN public.fabrication_teintes c ON c.affaire_id = _affaire AND c.cle = g.cle;
$fn$;

-- Avancer un échantillon (demandé → fait → envoyé → accepté ou refusé), revenir d'un pas, ou noter date, destinataire, mot.
CREATE FUNCTION public.carnet_int_noter(_affaire uuid, _cle text, _version integer, _etat text, _champs jsonb, _par text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE e public.carnet_echantillons; n public.carnet_echantillons; teinte jsonb; k text; j jsonb;
BEGIN
 IF _cle IS NULL OR _cle !~ '^[0-9a-f]{16}$' THEN RAISE EXCEPTION 'Teinte inconnue'; END IF;
 IF _etat IS NOT NULL AND _etat NOT IN ('demande','fait','envoye','accepte','refuse','retour') THEN RAISE EXCEPTION 'État inconnu'; END IF;
 IF jsonb_typeof(coalesce(_champs,'{}')) <> 'object' THEN RAISE EXCEPTION 'Échantillon invalide'; END IF;
 FOR k IN SELECT jsonb_object_keys(coalesce(_champs,'{}')) LOOP
  IF k NOT IN ('voulu_le','a_qui','mot') THEN RAISE EXCEPTION 'Champ refusé : %', k; END IF;
 END LOOP;
 IF coalesce(_champs::text,'') ~* '[<>€]|https?:|www\.|[0-9]\s*(euros?|eur|ttc|ht)\M' THEN RAISE EXCEPTION 'Ni prix, ni lien, ni balise'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('echantillon:' || _affaire::text || _cle, 0));
 SELECT * INTO e FROM public.carnet_echantillons WHERE affaire_id = _affaire AND cle = _cle FOR UPDATE;
 IF coalesce(e.version, 0) IS DISTINCT FROM coalesce(_version, 0) THEN
  RETURN jsonb_build_object('conflit', true, 'echantillon', CASE WHEN e.id IS NULL THEN NULL ELSE public.carnet_int_echantillon(e) END);
 END IF;
 IF e.id IS NULL THEN
  IF _etat IS DISTINCT FROM 'demande' THEN RAISE EXCEPTION 'Un échantillon commence par « Demandé »'; END IF;
  SELECT x INTO teinte FROM jsonb_array_elements(public.carnet_int_teintes(_affaire)) x WHERE x->>'cle' = _cle;
  IF teinte IS NULL THEN RAISE EXCEPTION 'Teinte absente de ce chantier'; END IF;
  INSERT INTO public.carnet_echantillons (affaire_id, cle, nom, couleur, etat, voulu_le, a_qui, mot, jalons)
  VALUES (_affaire, _cle, left(coalesce(nullif(teinte->>'demande',''), nullif(teinte->>'code',''), teinte->>'finition'), 120), teinte->>'ecran', 'demande',
    (_champs->>'voulu_le')::date, btrim(coalesce(_champs->>'a_qui','')), btrim(coalesce(_champs->>'mot','')),
    jsonb_build_object('demande', jsonb_build_object('par', _par, 'le', clock_timestamp()))) RETURNING * INTO n;
  INSERT INTO public.carnet_historique (echantillon_id, geste, avant, par) VALUES (n.id, 'demande', '{}', _par);
  RETURN jsonb_build_object('conflit', false, 'echantillon', public.carnet_int_echantillon(n));
 END IF;
 n := e; j := e.jalons;
 IF coalesce(_champs,'{}') ? 'voulu_le' THEN n.voulu_le := (_champs->>'voulu_le')::date; END IF;
 IF coalesce(_champs,'{}') ? 'a_qui' THEN n.a_qui := btrim(coalesce(_champs->>'a_qui','')); END IF;
 IF coalesce(_champs,'{}') ? 'mot' THEN n.mot := btrim(coalesce(_champs->>'mot','')); END IF;
 IF _etat = 'retour' THEN
  IF e.etat IN ('accepte','refuse') THEN n.etat := CASE WHEN j ? 'envoye' THEN 'envoye' ELSE 'fait' END;
  ELSIF e.etat = 'envoye' THEN n.etat := 'fait';
  ELSIF e.etat = 'fait' THEN n.etat := 'demande';
  ELSIF e.etat = 'demande' THEN n.etat := 'annule';
  ELSE RAISE EXCEPTION 'Rien à annuler'; END IF;
  j := j - e.etat;
 ELSIF _etat IS NOT NULL AND _etat <> e.etat THEN
  IF NOT ((_etat = 'demande' AND e.etat IN ('accepte','refuse','annule')) OR (_etat = 'fait' AND e.etat = 'demande')
    OR (_etat = 'envoye' AND e.etat = 'fait') OR (_etat IN ('accepte','refuse') AND e.etat IN ('fait','envoye')))
  THEN RAISE EXCEPTION 'Demandé, puis fait, envoyé, et enfin accepté ou refusé'; END IF;
  n.etat := _etat;
  IF _etat = 'demande' THEN j := '{}'; n.lien_demande := NULL; END IF;
  j := j || jsonb_build_object(_etat, jsonb_build_object('par', _par, 'le', clock_timestamp()));
 END IF;
 IF ROW(n.etat, n.voulu_le, n.a_qui, n.mot) IS NOT DISTINCT FROM ROW(e.etat, e.voulu_le, e.a_qui, e.mot) THEN
  RETURN jsonb_build_object('conflit', false, 'echantillon', public.carnet_int_echantillon(e));
 END IF;
 UPDATE public.carnet_echantillons SET etat = n.etat, voulu_le = n.voulu_le, a_qui = n.a_qui, mot = n.mot, jalons = j,
   lien_demande = n.lien_demande, version = version + 1, maj_le = clock_timestamp() WHERE id = e.id RETURNING * INTO n;
 INSERT INTO public.carnet_historique (echantillon_id, geste, avant, par)
 VALUES (e.id, coalesce(_etat, 'modification'), jsonb_build_object('etat', e.etat, 'voulu_le', e.voulu_le, 'a_qui', e.a_qui, 'mot', e.mot), _par);
 RETURN jsonb_build_object('conflit', false, 'echantillon', public.carnet_int_echantillon(n));
END;
$fn$;

-- Quand chaque étape cochée d'une pièce sera sèche (seulement celles qui ont une durée).
CREATE FUNCTION public.carnet_int_sechage(_piece uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT coalesce(jsonb_agg(jsonb_build_object('cle', c.cle, 'fin', c.le + s.heures * interval '1 hour') ORDER BY c.cle), '[]'::jsonb)
 FROM public.fabrication_fiches f JOIN public.fabrication_fiche_coches c ON c.fiche_id = f.id AND c.le IS NOT NULL
  JOIN public.carnet_sechages s ON 'e:' || s.etape_cle = c.cle
 WHERE f.piece_id = _piece AND f.genre = 'finition' AND f.retire_le IS NULL;
$fn$;

-- 3. Le bureau : sous le compte connecté. Le connecteur lit mais n'écrit que par aperçu puis confirmation.
CREATE FUNCTION public.carnet_int_bureau(_ecrire boolean) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE c text := auth.jwt()->>'client_id';
BEGIN
 IF NOT public.carnet_int_droit_lire() OR (_ecrire AND (c IS NOT NULL OR NOT public.carnet_int_droit_ecrire()))
 THEN RAISE EXCEPTION 'Carnet de teintes : accès refusé' USING ERRCODE = '42501'; END IF;
 IF c IS NOT NULL AND (NOT public.user_has_cap('api.mcp') OR NOT EXISTS (SELECT 1 FROM public.mcp_connections x WHERE x.user_id = auth.uid() AND x.client_id = c AND x.revoked_at IS NULL))
 THEN RAISE EXCEPTION 'Carnet de teintes : accès refusé' USING ERRCODE = '42501'; END IF;
END;
$fn$;
CREATE FUNCTION public.carnet_pret() RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $fn$ SELECT true $fn$;

CREATE FUNCTION public.carnet_lire(_q text DEFAULT '', _debut integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.carnet_int_bureau(false);
 RETURN public.carnet_int_chercher(_q, _debut) || jsonb_build_object('ecrire', auth.jwt()->>'client_id' IS NULL AND public.carnet_int_droit_ecrire());
END;
$fn$;
CREATE FUNCTION public.carnet_fiche_lire(_teinte uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.carnet_int_bureau(false);
 RETURN (SELECT jsonb_build_object('ligne', public.carnet_int_ligne(t.id), 'versions', (SELECT coalesce(jsonb_agg(jsonb_build_object('version', v.version, 'fiche', v.fiche, 'par', v.par, 'le', v.le) ORDER BY v.version DESC), '[]'::jsonb)
   FROM public.carnet_versions v WHERE v.teinte_id = t.id)) FROM public.carnet_teintes t WHERE t.id = _teinte);
END;
$fn$;
CREATE FUNCTION public.carnet_couleurs() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.carnet_int_bureau(false);
 RETURN public.carnet_int_couleurs();
END;
$fn$;
CREATE FUNCTION public.carnet_enregistrer(_operation uuid, _teinte uuid, _version integer, _fiche jsonb, _affaire uuid DEFAULT NULL, _cle text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.carnet_int_bureau(true);
 IF _affaire IS NOT NULL AND NOT public.fabrication_droit(_affaire, 'lire') AND NOT EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = auth.uid() AND u.role::text = 'atelier_chef')
 THEN RAISE EXCEPTION 'Fabrication : accès refusé pour ce chantier' USING ERRCODE = '42501'; END IF;
 RETURN public.carnet_int_ecrire(_operation, _teinte, _version, _fiche, _affaire, _cle, public.carnet_int_prenom(auth.uid()));
END;
$fn$;
CREATE FUNCTION public.carnet_retirer(_teinte uuid, _version integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE t public.carnet_teintes;
BEGIN
 PERFORM public.carnet_int_bureau(true);
 SELECT * INTO t FROM public.carnet_teintes WHERE id = _teinte FOR UPDATE;
 IF t.id IS NULL THEN RAISE EXCEPTION 'Fiche introuvable'; END IF;
 IF t.retiree_le IS NULL THEN
  IF _version IS DISTINCT FROM t.version THEN RETURN jsonb_build_object('conflit', true, 'ligne', public.carnet_int_ligne(t.id)); END IF;
  UPDATE public.carnet_teintes SET retiree_le = clock_timestamp(), retiree_par = public.carnet_int_prenom(auth.uid()), version = version + 1 WHERE id = t.id;
 END IF;
 RETURN jsonb_build_object('conflit', false, 'ligne', public.carnet_int_ligne(t.id));
END;
$fn$;
CREATE FUNCTION public.carnet_photo_ajouter(_photo uuid, _teinte uuid, _echantillon uuid, _chemin text, _taille integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE a uuid;
BEGIN
 PERFORM public.carnet_int_bureau(false);
 IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'Carnet de teintes : accès refusé' USING ERRCODE = '42501'; END IF;
 IF _echantillon IS NOT NULL THEN
  SELECT e.affaire_id INTO a FROM public.carnet_echantillons e WHERE e.id = _echantillon;
  IF a IS NULL OR NOT public.fabrication_droit(a, 'modifier') THEN RAISE EXCEPTION 'Carnet de teintes : accès refusé' USING ERRCODE = '42501'; END IF;
 ELSIF NOT public.carnet_int_droit_ecrire() THEN RAISE EXCEPTION 'Carnet de teintes : accès refusé' USING ERRCODE = '42501';
 END IF;
 RETURN public.carnet_int_photo(_photo, _teinte, _echantillon, _chemin, _taille, public.carnet_int_prenom(auth.uid()));
END;
$fn$;
CREATE FUNCTION public.carnet_photo_retirer(_photo uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.carnet_int_bureau(true);
 UPDATE public.carnet_photos SET retiree_le = clock_timestamp() WHERE id = _photo AND retiree_le IS NULL AND teinte_id IS NOT NULL;
 RETURN FOUND;
END;
$fn$;
-- Le chemin d'une photo, pour le relais du serveur seulement utile avec la clé du serveur : le stockage ne l'ouvre pas.
CREATE FUNCTION public.carnet_photo_chemin(_photo uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.carnet_int_bureau(false);
 IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'Carnet de teintes : accès refusé' USING ERRCODE = '42501'; END IF;
 RETURN (SELECT p.chemin FROM public.carnet_photos p LEFT JOIN public.carnet_echantillons e ON e.id = p.echantillon_id
  WHERE p.id = _photo AND p.retiree_le IS NULL AND (p.echantillon_id IS NULL OR public.fabrication_droit(e.affaire_id, 'lire')));
END;
$fn$;

-- Les teintes d'un chantier au bureau : référence, faces, fiches du carnet, échantillon.
CREATE FUNCTION public.carnet_chantier_lire(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR NOT public.fabrication_droit(_affaire, 'lire')
 THEN RAISE EXCEPTION 'Fabrication : lecture refusée pour ce chantier' USING ERRCODE = '42501'; END IF;
 RETURN (SELECT jsonb_build_object(
  'modifier', a.archived_at IS NULL AND auth.jwt()->>'client_id' IS NULL AND public.fabrication_droit(a.id, 'modifier'),
  'ecrire', auth.jwt()->>'client_id' IS NULL AND public.carnet_int_droit_ecrire(),
  'affaire', jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom),
  'teintes', (SELECT coalesce(jsonb_agg(t.value || jsonb_build_object(
      'carnet', (SELECT coalesce(jsonb_agg(public.carnet_int_ligne(i.id) ORDER BY i.ordinality), '[]'::jsonb)
         FROM unnest(public.carnet_int_correspondances(a.id, t.value->>'cle', public.carnet_int_reference(t.value->>'nuancier', t.value->>'code'))) WITH ORDINALITY i(id, ordinality)),
      'echantillon', (SELECT public.carnet_int_echantillon(e) FROM public.carnet_echantillons e WHERE e.affaire_id = a.id AND e.cle = t.value->>'cle' AND e.etat <> 'annule')) ORDER BY t.ordinality), '[]'::jsonb)
    FROM jsonb_array_elements(public.carnet_int_teintes(a.id)) WITH ORDINALITY t),
  'versions', (SELECT coalesce(jsonb_object_agg(e.cle, e.version), '{}'::jsonb) FROM public.carnet_echantillons e WHERE e.affaire_id = a.id))
 FROM public.affaires a WHERE a.id = _affaire);
END;
$fn$;
-- « Elle sert sur ce chantier » : relie une fiche existante à une teinte du chantier.
CREATE FUNCTION public.carnet_servir(_teinte uuid, _affaire uuid, _cle text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.carnet_int_bureau(true);
 IF NOT public.fabrication_droit(_affaire, 'lire') THEN RAISE EXCEPTION 'Fabrication : accès refusé pour ce chantier' USING ERRCODE = '42501'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.carnet_teintes WHERE id = _teinte AND retiree_le IS NULL) THEN RAISE EXCEPTION 'Fiche introuvable ou retirée'; END IF;
 INSERT INTO public.carnet_chantiers (teinte_id, affaire_id, cle, par) VALUES (_teinte, _affaire, coalesce(_cle, ''), public.carnet_int_prenom(auth.uid())) ON CONFLICT DO NOTHING;
 RETURN true;
END;
$fn$;
CREATE FUNCTION public.carnet_echantillon_noter(_affaire uuid, _cle text, _version integer, _etat text, _champs jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT public.fabrication_droit(_affaire, 'modifier')
 THEN RAISE EXCEPTION 'Fabrication : modification refusée pour ce chantier' USING ERRCODE = '42501'; END IF;
 IF EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND a.archived_at IS NOT NULL) THEN RAISE EXCEPTION 'Chantier archivé'; END IF;
 RETURN public.carnet_int_noter(_affaire, _cle, _version, _etat, _champs, public.carnet_int_prenom(auth.uid()));
END;
$fn$;
CREATE FUNCTION public.carnet_echantillon_lien(_echantillon uuid, _demande uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE a uuid;
BEGIN
 SELECT e.affaire_id INTO a FROM public.carnet_echantillons e WHERE e.id = _echantillon;
 IF a IS NULL OR auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT public.fabrication_droit(a, 'modifier')
 THEN RAISE EXCEPTION 'Fabrication : modification refusée pour ce chantier' USING ERRCODE = '42501'; END IF;
 UPDATE public.carnet_echantillons SET lien_demande = _demande, version = version + 1, maj_le = clock_timestamp() WHERE id = _echantillon;
 INSERT INTO public.carnet_historique (echantillon_id, geste, avant, par) VALUES (_echantillon, 'accord_demande', '{}', public.carnet_int_prenom(auth.uid()));
 RETURN true;
END;
$fn$;

CREATE FUNCTION public.carnet_sechages_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text IN ('admin','chef_chantier','atelier_chef','bureau_etude'))
 THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
 RETURN (SELECT coalesce(jsonb_object_agg(s.etape_cle, s.heures), '{}'::jsonb) FROM public.carnet_sechages s);
END;
$fn$;
CREATE FUNCTION public.carnet_sechages_ecrire(_sechages jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE l record;
BEGIN
 IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text IN ('admin','atelier_chef'))
 THEN RAISE EXCEPTION 'Réservé au chef d''atelier et aux administrateurs' USING ERRCODE = '42501'; END IF;
 IF jsonb_typeof(_sechages) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(_sechages)) > 40 THEN RAISE EXCEPTION 'Durées invalides'; END IF;
 FOR l IN SELECT key, value FROM jsonb_each(_sechages) LOOP
  IF l.key !~ '^[a-z0-9]{1,12}$' OR jsonb_typeof(l.value) NOT IN ('number','null') THEN RAISE EXCEPTION 'Durées invalides'; END IF;
  IF jsonb_typeof(l.value) = 'null' THEN DELETE FROM public.carnet_sechages WHERE etape_cle = l.key;
  ELSE
   IF (l.value#>>'{}')::numeric <= 0 OR (l.value#>>'{}')::numeric > 720 THEN RAISE EXCEPTION 'Séchage : plus de 0 et 720 heures au plus'; END IF;
   INSERT INTO public.carnet_sechages (etape_cle, heures, maj_par) VALUES (l.key, (l.value#>>'{}')::numeric, auth.uid())
    ON CONFLICT (etape_cle) DO UPDATE SET heures = EXCLUDED.heures, maj_par = EXCLUDED.maj_par, maj_le = clock_timestamp();
  END IF;
 END LOOP;
 RETURN public.carnet_sechages_lire();
END;
$fn$;

-- 4. La tablette, au métier Peinture (3) seulement. La session et la pièce affichée sont revérifiées à chaque appel.
CREATE FUNCTION public.carnet_int_peinture(_empreinte text, _metier integer, _piece uuid DEFAULT NULL)
RETURNS public.fabrication_ecran_sessions LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 IF _metier IS DISTINCT FROM 3 THEN
  PERFORM public.fabrication_ecran_session_interne(_empreinte);
  RAISE EXCEPTION 'Le carnet se lit au métier Peinture' USING ERRCODE = '42501';
 END IF;
 RETURN public.fabrication_ecran_assert_interne(_empreinte, _metier, _piece);
END;
$fn$;
CREATE FUNCTION public.carnet_int_signature(_s public.fabrication_ecran_sessions, _prenom text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT coalesce(public.fabrication_ecran_prenom_interne(_prenom), (SELECT left(btrim(libelle), 40) FROM public.fabrication_ecran_postes WHERE id = (_s).poste_id));
$fn$;
-- Le chantier est-il affiché aux écrans ?
CREATE FUNCTION public.carnet_int_affiche(_affaire uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT EXISTS (SELECT 1 FROM public.fabrication_affichages f JOIN public.affaires a ON a.id = f.affaire_id AND a.phase = 'signe' AND a.archived_at IS NULL
   WHERE f.affaire_id = _affaire AND f.affiche);
$fn$;

-- L'onglet « Teintes » d'une pièce : ce qui est dans le carnet, les échantillons demandés du chantier, le séchage.
CREATE FUNCTION public.carnet_ecran_teintes(_empreinte text, _metier integer, _piece uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE a uuid;
BEGIN
 PERFORM public.carnet_int_peinture(_empreinte, _metier, _piece);
 IF _piece IS NULL THEN RETURN jsonb_build_object('teintes', '[]'::jsonb, 'demandes', '[]'::jsonb, 'sechage', '[]'::jsonb); END IF;
 SELECT p.affaire_id INTO a FROM public.fabrication_pieces p WHERE p.id = _piece;
 RETURN jsonb_build_object(
  'teintes', (SELECT coalesce(jsonb_agg(jsonb_build_object('cle', t->>'cle', 'carnet', (SELECT coalesce(jsonb_agg(public.carnet_int_ligne(i.id) ORDER BY i.ordinality), '[]'::jsonb)
       FROM unnest(public.carnet_int_correspondances(a, t->>'cle', public.carnet_int_reference(coalesce(c.nuancier, t#>>'{reference,nuancier}'), coalesce(c.code, t#>>'{reference,code}')))) WITH ORDINALITY i(id, ordinality)))), '[]'::jsonb)
     FROM public.fabrication_fiches f CROSS JOIN LATERAL jsonb_array_elements(f.contenu->'teintes') t
      LEFT JOIN public.fabrication_teintes c ON c.affaire_id = a AND c.cle = t->>'cle'
     WHERE f.piece_id = _piece AND f.genre = 'finition' AND f.retire_le IS NULL AND (t->>'peinture')::boolean),
  'demandes', (SELECT coalesce(jsonb_agg(public.carnet_int_echantillon(e) ORDER BY e.voulu_le NULLS LAST, e.maj_le, e.id), '[]'::jsonb)
     FROM public.carnet_echantillons e WHERE e.affaire_id = a AND e.etat = 'demande'),
  'sechage', public.carnet_int_sechage(_piece));
END;
$fn$;
CREATE FUNCTION public.carnet_ecran_lire(_empreinte text, _metier integer, _q text DEFAULT '', _debut integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.carnet_int_peinture(_empreinte, _metier);
 RETURN public.carnet_int_chercher(_q, _debut);
END;
$fn$;
CREATE FUNCTION public.carnet_ecran_couleurs(_empreinte text, _metier integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.carnet_int_peinture(_empreinte, _metier);
 RETURN public.carnet_int_couleurs();
END;
$fn$;
CREATE FUNCTION public.carnet_ecran_enregistrer(_empreinte text, _metier integer, _piece uuid, _operation uuid, _teinte uuid, _version integer, _fiche jsonb, _cle text, _prenom text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE s public.fabrication_ecran_sessions; a uuid;
BEGIN
 s := public.carnet_int_peinture(_empreinte, _metier, _piece);
 IF _piece IS NOT NULL THEN SELECT p.affaire_id INTO a FROM public.fabrication_pieces p WHERE p.id = _piece; END IF;
 RETURN public.carnet_int_ecrire(_operation, _teinte, _version, _fiche, a, _cle, public.carnet_int_signature(s, _prenom));
END;
$fn$;
CREATE FUNCTION public.carnet_ecran_servir(_empreinte text, _metier integer, _piece uuid, _teinte uuid, _cle text, _prenom text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE s public.fabrication_ecran_sessions;
BEGIN
 IF _piece IS NULL THEN RAISE EXCEPTION 'Pièce requise'; END IF;
 s := public.carnet_int_peinture(_empreinte, _metier, _piece);
 IF NOT EXISTS (SELECT 1 FROM public.carnet_teintes WHERE id = _teinte AND retiree_le IS NULL) THEN RAISE EXCEPTION 'Fiche introuvable ou retirée'; END IF;
 INSERT INTO public.carnet_chantiers (teinte_id, affaire_id, cle, par)
  SELECT _teinte, p.affaire_id, coalesce(_cle, ''), public.carnet_int_signature(s, _prenom) FROM public.fabrication_pieces p WHERE p.id = _piece ON CONFLICT DO NOTHING;
 RETURN true;
END;
$fn$;
CREATE FUNCTION public.carnet_ecran_echantillon_fait(_empreinte text, _metier integer, _echantillon uuid, _prenom text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE s public.fabrication_ecran_sessions; e public.carnet_echantillons; qui text;
BEGIN
 s := public.carnet_int_peinture(_empreinte, _metier);
 SELECT * INTO e FROM public.carnet_echantillons WHERE id = _echantillon FOR UPDATE;
 IF e.id IS NULL OR NOT public.carnet_int_affiche(e.affaire_id) THEN RAISE EXCEPTION 'Échantillon absent ou chantier non affiché' USING ERRCODE = '42501'; END IF;
 -- Déjà dit (le même envoi, une autre tablette, ou le bureau) : rien ne change.
 IF e.etat <> 'demande' THEN RETURN jsonb_build_object('fait', e.etat <> 'annule', 'echantillon', public.carnet_int_echantillon(e)); END IF;
 qui := public.carnet_int_signature(s, _prenom);
 UPDATE public.carnet_echantillons SET etat = 'fait', jalons = jalons || jsonb_build_object('fait', jsonb_build_object('par', qui, 'le', clock_timestamp())),
   version = version + 1, maj_le = clock_timestamp() WHERE id = e.id RETURNING * INTO e;
 INSERT INTO public.carnet_historique (echantillon_id, geste, avant, par) VALUES (e.id, 'fait', jsonb_build_object('etat', 'demande'), qui);
 RETURN jsonb_build_object('fait', true, 'echantillon', public.carnet_int_echantillon(e));
END;
$fn$;
-- La photo d'une fiche (ou d'un échantillon d'un chantier affiché), après dépôt du fichier par le serveur.
CREATE FUNCTION public.carnet_ecran_photo(_empreinte text, _metier integer, _photo uuid, _teinte uuid, _echantillon uuid, _chemin text, _taille integer, _prenom text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE s public.fabrication_ecran_sessions;
BEGIN
 s := public.carnet_int_peinture(_empreinte, _metier);
 IF _echantillon IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.carnet_echantillons e WHERE e.id = _echantillon AND public.carnet_int_affiche(e.affaire_id))
 THEN RAISE EXCEPTION 'Échantillon absent ou chantier non affiché' USING ERRCODE = '42501'; END IF;
 RETURN public.carnet_int_photo(_photo, _teinte, _echantillon, _chemin, _taille, public.carnet_int_signature(s, _prenom));
END;
$fn$;
CREATE FUNCTION public.carnet_ecran_photo_chemin(_empreinte text, _metier integer, _photo uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.carnet_int_peinture(_empreinte, _metier);
 RETURN (SELECT p.chemin FROM public.carnet_photos p LEFT JOIN public.carnet_teintes t ON t.id = p.teinte_id
   LEFT JOIN public.carnet_echantillons e ON e.id = p.echantillon_id
  WHERE p.id = _photo AND p.retiree_le IS NULL AND (t.id IS NOT NULL AND t.retiree_le IS NULL OR e.id IS NOT NULL AND public.carnet_int_affiche(e.affaire_id)));
END;
$fn$;
-- « Ça sèche » : les pièces en cours de séchage de tous les chantiers affichés, la prochaine prête d'abord. Ni nom, ni début.
CREATE FUNCTION public.carnet_ecran_ca_seche(_empreinte text, _metier integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.carnet_int_peinture(_empreinte, _metier);
 RETURN (WITH sec AS (
   SELECT p.id AS piece_id, p.code, p.nom AS piece, a.numero, a.nom AS chantier, x.value->>'t' AS etape, c.le + s.heures * interval '1 hour' AS fin
   FROM public.fabrication_fiches f
   JOIN public.fabrication_fiche_coches c ON c.fiche_id = f.id AND c.le IS NOT NULL
   JOIN public.carnet_sechages s ON 'e:' || s.etape_cle = c.cle
   JOIN public.fabrication_gammes g ON g.metier_id = 3
   CROSS JOIN LATERAL jsonb_array_elements(g.etapes) x
   JOIN public.fabrication_pieces p ON p.id = f.piece_id AND p.supprime_le IS NULL AND NOT p.est_groupe
   JOIN public.fabrication_piece_metiers m ON m.piece_id = p.id AND m.metier_id = 3 AND m.actif
   JOIN public.affaires a ON a.id = p.affaire_id
   WHERE f.genre = 'finition' AND f.retire_le IS NULL AND x.value->>'cle' = s.etape_cle AND public.carnet_int_affiche(a.id)),
  une AS (SELECT DISTINCT ON (piece_id) * FROM sec WHERE fin > clock_timestamp() ORDER BY piece_id, fin DESC)
  SELECT coalesce(jsonb_agg(jsonb_build_object('piece_id', u.piece_id, 'code', u.code, 'piece', u.piece, 'numero', u.numero, 'chantier', u.chantier, 'etape', u.etape, 'fin', u.fin)
    ORDER BY u.fin, u.numero, u.code), '[]'::jsonb) FROM une u);
END;
$fn$;

-- 5. Le connecteur : aperçu puis confirmation, mêmes règles. Il n'invente rien et ne retire rien.
CREATE FUNCTION public.mcp_carnet_assert() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE c text := auth.jwt()->>'client_id';
BEGIN
 IF auth.uid() IS NULL OR c IS NULL OR NOT public.user_has_cap('api.mcp') OR NOT public.user_has_cap('api.mcp.write')
   OR NOT public.user_has_cap('section.affaires') OR public.user_cap_scope('section.affaires') IS DISTINCT FROM 'all'
   OR NOT public.is_feature_flag_enabled('mcp_v1') OR NOT public.is_feature_flag_enabled('mcp_v2_write')
   OR NOT EXISTS (SELECT 1 FROM public.mcp_connections x WHERE x.user_id = auth.uid() AND x.client_id = c AND x.revoked_at IS NULL)
 THEN RAISE EXCEPTION 'Écriture MCP refusée' USING ERRCODE = '42501'; END IF;
END;
$fn$;
-- _p : {affaire_id?, fiches: [{id?, version?, cle?, champs de la fiche}], echantillons: [{cle, version, etat?, voulu_le?, a_qui?, mot?}]}
CREATE FUNCTION public.mcp_carnet_int_appliquer(_p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE l jsonb; a uuid; par text; r jsonb; avant jsonb; fiches jsonb := '[]'; echs jsonb := '[]';
BEGIN
 IF jsonb_typeof(_p) IS DISTINCT FROM 'object' OR _p - ARRAY['affaire_id','fiches','echantillons'] <> '{}'::jsonb THEN RAISE EXCEPTION 'Demande invalide'; END IF;
 IF jsonb_array_length(coalesce(_p->'fiches','[]')) > 10 OR jsonb_array_length(coalesce(_p->'echantillons','[]')) > 20
   OR jsonb_array_length(coalesce(_p->'fiches','[]')) + jsonb_array_length(coalesce(_p->'echantillons','[]')) = 0
 THEN RAISE EXCEPTION 'De 1 à 10 fiches et 20 échantillons par appel'; END IF;
 a := (_p->>'affaire_id')::uuid;
 IF a IS NOT NULL AND NOT public.fabrication_droit_interne(a, 'lire') THEN RAISE EXCEPTION 'Fabrication : accès refusé pour ce chantier' USING ERRCODE = '42501'; END IF;
 par := left(public.carnet_int_prenom(auth.uid()) || ' · Claude', 40);
 FOR l IN SELECT value FROM jsonb_array_elements(coalesce(_p->'fiches','[]')) LOOP
  IF NOT public.carnet_int_droit_ecrire() THEN RAISE EXCEPTION 'Carnet de teintes : écriture refusée' USING ERRCODE = '42501'; END IF;
  IF l->>'cle' IS NOT NULL AND a IS NULL THEN RAISE EXCEPTION 'Une teinte de chantier demande affaire_id'; END IF;
  avant := CASE WHEN l->>'id' IS NULL THEN NULL ELSE public.carnet_int_ligne((l->>'id')::uuid) END;
  r := public.carnet_int_ecrire(gen_random_uuid(), (l->>'id')::uuid, (l->>'version')::integer, l - ARRAY['id','version','cle'],
    CASE WHEN l->>'cle' IS NULL THEN NULL ELSE a END, l->>'cle', par);
  IF (r->>'conflit')::boolean THEN RAISE EXCEPTION '« % » a changé entre-temps : relire le carnet', r#>>'{ligne,nom}'; END IF;
  fiches := fiches || jsonb_build_object('nouveau', l->>'id' IS NULL, 'avant', avant, 'apres', r->'ligne');
 END LOOP;
 FOR l IN SELECT value FROM jsonb_array_elements(coalesce(_p->'echantillons','[]')) LOOP
  IF a IS NULL THEN RAISE EXCEPTION 'Un échantillon demande affaire_id'; END IF;
  IF NOT public.fabrication_droit_interne(a, 'modifier') OR EXISTS (SELECT 1 FROM public.affaires x WHERE x.id = a AND x.archived_at IS NOT NULL)
  THEN RAISE EXCEPTION 'Fabrication : modification refusée pour ce chantier' USING ERRCODE = '42501'; END IF;
  IF l->>'etat' = 'retour' THEN RAISE EXCEPTION 'Revenir en arrière se fait au bureau'; END IF;
  SELECT public.carnet_int_echantillon(e) INTO avant FROM public.carnet_echantillons e WHERE e.affaire_id = a AND e.cle = l->>'cle';
  r := public.carnet_int_noter(a, l->>'cle', (l->>'version')::integer, l->>'etat', l - ARRAY['cle','version','etat'], par);
  IF (r->>'conflit')::boolean THEN RAISE EXCEPTION 'Un échantillon a changé entre-temps : relire les teintes du chantier'; END IF;
  echs := echs || jsonb_build_object('avant', avant, 'apres', r->'echantillon');
 END LOOP;
 RETURN jsonb_build_object('fiches', fiches, 'echantillons', echs);
END;
$fn$;
CREATE FUNCTION public.mcp_carnet_apercu(_arguments_hash text, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE simule jsonb; cid uuid;
BEGIN
 PERFORM public.mcp_carnet_assert();
 -- Écrit pour voir, puis tout est annulé : l'aperçu passe par les mêmes règles que la confirmation.
 BEGIN
  simule := public.mcp_carnet_int_appliquer(_p);
  RAISE EXCEPTION USING ERRCODE = 'P0C01', MESSAGE = 'aperçu';
 EXCEPTION WHEN SQLSTATE 'P0C01' THEN NULL;
 END;
 INSERT INTO public.mcp_write_confirmations (user_id, client_id, tool, arguments_hash, payload_hash, affaire_id)
 VALUES (auth.uid(), auth.jwt()->>'client_id', 'teintes_enregistrer', _arguments_hash,
   encode(sha256(convert_to(_p::text, 'UTF8')), 'hex'), (_p->>'affaire_id')::uuid) RETURNING id INTO cid;
 INSERT INTO public.mcp_audit_log (user_id, client_id, tool, statut, confirmation_id, affaire_id)
 VALUES (auth.uid(), auth.jwt()->>'client_id', 'teintes_enregistrer', 'preview', cid, (_p->>'affaire_id')::uuid);
 RETURN simule || jsonb_build_object('confirmation_id', cid, 'expires_at', now() + interval '10 minutes');
END;
$fn$;
CREATE FUNCTION public.mcp_carnet_confirmer(_confirmation_id uuid, _arguments_hash text, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE c public.mcp_write_confirmations; out jsonb;
BEGIN
 BEGIN
  PERFORM public.mcp_carnet_assert();
  SELECT * INTO c FROM public.mcp_write_confirmations WHERE id = _confirmation_id AND user_id = auth.uid()
    AND client_id = auth.jwt()->>'client_id' AND tool = 'teintes_enregistrer' FOR UPDATE;
  IF c.id IS NULL OR c.arguments_hash <> _arguments_hash OR c.payload_hash <> encode(sha256(convert_to(_p::text, 'UTF8')), 'hex')
  THEN RAISE EXCEPTION 'Confirmation inconnue ou arguments différents de l''aperçu'; END IF;
  IF c.executed_at IS NOT NULL THEN RETURN c.result || jsonb_build_object('idempotent', true); END IF;
  IF c.expires_at < now() THEN RAISE EXCEPTION 'Confirmation expirée : refaire l''aperçu'; END IF;
  out := public.mcp_carnet_int_appliquer(_p) || jsonb_build_object('statut', 'executed');
  UPDATE public.mcp_write_confirmations SET executed_at = now(), result = out WHERE id = c.id;
  INSERT INTO public.mcp_audit_log (user_id, client_id, tool, statut, confirmation_id, affaire_id, nb_lignes)
  VALUES (auth.uid(), auth.jwt()->>'client_id', 'teintes_enregistrer', 'executed', c.id, c.affaire_id,
    jsonb_array_length(out->'fiches') + jsonb_array_length(out->'echantillons'));
  RETURN out;
 EXCEPTION WHEN OTHERS THEN
  INSERT INTO public.mcp_audit_log (user_id, client_id, tool, statut, confirmation_id)
  VALUES (auth.uid(), coalesce(auth.jwt()->>'client_id',''), 'teintes_enregistrer', 'refused', _confirmation_id);
  RETURN jsonb_build_object('error', SQLERRM, 'statut', 'refused');
 END;
END;
$fn$;

-- 6. Droits : fonction par fonction.
DO $droits$
DECLARE f regprocedure;
BEGIN
 FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
   AND (p.proname LIKE 'carnet\_%' OR p.proname LIKE 'mcp\_carnet\_%') LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f);
 END LOOP;
END $droits$;
GRANT EXECUTE ON FUNCTION
 public.carnet_pret(),
 public.carnet_lire(text,integer),
 public.carnet_fiche_lire(uuid),
 public.carnet_couleurs(),
 public.carnet_enregistrer(uuid,uuid,integer,jsonb,uuid,text),
 public.carnet_retirer(uuid,integer),
 public.carnet_photo_ajouter(uuid,uuid,uuid,text,integer),
 public.carnet_photo_retirer(uuid),
 public.carnet_photo_chemin(uuid),
 public.carnet_chantier_lire(uuid),
 public.carnet_servir(uuid,uuid,text),
 public.carnet_echantillon_noter(uuid,text,integer,text,jsonb),
 public.carnet_echantillon_lien(uuid,uuid),
 public.carnet_sechages_lire(),
 public.carnet_sechages_ecrire(jsonb),
 public.mcp_carnet_apercu(text,jsonb),
 public.mcp_carnet_confirmer(uuid,text,jsonb)
 TO authenticated;
GRANT EXECUTE ON FUNCTION
 public.carnet_ecran_teintes(text,integer,uuid),
 public.carnet_ecran_lire(text,integer,text,integer),
 public.carnet_ecran_couleurs(text,integer),
 public.carnet_ecran_enregistrer(text,integer,uuid,uuid,uuid,integer,jsonb,text,text),
 public.carnet_ecran_servir(text,integer,uuid,uuid,text,text),
 public.carnet_ecran_echantillon_fait(text,integer,uuid,text),
 public.carnet_ecran_photo(text,integer,uuid,uuid,uuid,text,integer,text),
 public.carnet_ecran_photo_chemin(text,integer,uuid),
 public.carnet_ecran_ca_seche(text,integer)
 TO service_role;

-- FIN PROPOSITION.

-- ═══════════ RETOUR EN ARRIÈRE (sur décision seulement) ═══════════
-- Retirer « --RETOUR » au début de chaque ligne et exécuter en une fois, AVANT tout retour du lot 2.29. Les fiches, leurs
-- versions, les échantillons et les durées de séchage sont perdus. Les fiches de teintes rangées dans les documents des
-- chantiers restent ; les photos du dossier carnet-teintes/ du stockage se suppriment ensuite à part.
--RETOUR DROP FUNCTION public.mcp_carnet_confirmer(uuid,text,jsonb), public.mcp_carnet_apercu(text,jsonb), public.mcp_carnet_int_appliquer(jsonb), public.mcp_carnet_assert();
--RETOUR DROP FUNCTION public.carnet_ecran_ca_seche(text,integer), public.carnet_ecran_photo_chemin(text,integer,uuid), public.carnet_ecran_photo(text,integer,uuid,uuid,uuid,text,integer,text), public.carnet_ecran_echantillon_fait(text,integer,uuid,text), public.carnet_ecran_servir(text,integer,uuid,uuid,text,text), public.carnet_ecran_enregistrer(text,integer,uuid,uuid,uuid,integer,jsonb,text,text), public.carnet_ecran_couleurs(text,integer), public.carnet_ecran_lire(text,integer,text,integer), public.carnet_ecran_teintes(text,integer,uuid), public.carnet_int_affiche(uuid), public.carnet_int_signature(public.fabrication_ecran_sessions,text), public.carnet_int_peinture(text,integer,uuid);
--RETOUR DROP FUNCTION public.carnet_sechages_ecrire(jsonb), public.carnet_sechages_lire(), public.carnet_echantillon_lien(uuid,uuid), public.carnet_echantillon_noter(uuid,text,integer,text,jsonb), public.carnet_servir(uuid,uuid,text), public.carnet_chantier_lire(uuid), public.carnet_photo_chemin(uuid), public.carnet_photo_retirer(uuid), public.carnet_photo_ajouter(uuid,uuid,uuid,text,integer), public.carnet_retirer(uuid,integer), public.carnet_enregistrer(uuid,uuid,integer,jsonb,uuid,text), public.carnet_couleurs(), public.carnet_fiche_lire(uuid), public.carnet_lire(text,integer), public.carnet_pret(), public.carnet_int_bureau(boolean);
--RETOUR DROP FUNCTION public.carnet_int_sechage(uuid), public.carnet_int_noter(uuid,text,integer,text,jsonb,text), public.carnet_int_teintes(uuid), public.carnet_int_echantillon(public.carnet_echantillons), public.carnet_int_photo(uuid,uuid,uuid,text,integer,text), public.carnet_int_ecrire(uuid,uuid,integer,jsonb,uuid,text,text), public.carnet_int_correspondances(uuid,text,text), public.carnet_int_couleurs(), public.carnet_int_chercher(text,integer), public.carnet_int_ligne(uuid), public.carnet_int_propre(jsonb,jsonb), public.carnet_int_reference(text,text), public.carnet_int_plat(text), public.carnet_int_prenom(uuid), public.carnet_int_droit_ecrire(), public.carnet_int_droit_lire();
--RETOUR ALTER TABLE public.fabrication_fiche_coches DROP COLUMN le;
--RETOUR DROP TABLE public.carnet_sechages, public.carnet_envois, public.carnet_photos, public.carnet_historique, public.carnet_echantillons, public.carnet_chantiers, public.carnet_versions, public.carnet_teintes;
