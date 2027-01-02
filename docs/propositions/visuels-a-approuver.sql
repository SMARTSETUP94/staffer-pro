-- PROPOSITION À APPROUVER PAR GABIN — NON APPLIQUÉE. Lot 2.31, les visuels attendus.
--
-- ADDITIVE : deux tables, leurs fonctions, deux déclencheurs sur affaire_documents (un fichier retiré ou remplacé
-- fait revenir le visuel en arrière). Aucune fonction, policy, contrainte ou donnée existante n'est modifiée.
-- Ne dépend d'aucune autre proposition en attente (lots 2.26 à 2.30), et aucune ne dépend d'elle.
-- Tant que ce fichier n'est pas appliqué, les fonctions manquent (PGRST202) : aucun onglet, aucun bouton.
--
-- Le connecteur a ici son propre aperçu et sa propre confirmation (mcp_visuels_*), avec les mêmes règles que les autres
-- écritures : compte et connexion, 10 minutes, arguments et état initial figés, une seule exécution, journal d'audit.
-- La confirmation partagée n'est pas touchée : l'étendre obligeait à réécrire trois fonctions communes, dont l'ordre
-- d'application dépendrait des propositions en attente.
--
-- Ni prix, ni heure travaillée, ni durée par personne. Retour en arrière : section en fin de fichier.

DO $garde$
BEGIN
 IF to_regclass('public.fabrication_pieces') IS NULL OR to_regprocedure('public.fabrication_droit(uuid,text)') IS NULL
   OR to_regprocedure('public.fabrication_ecran_assert_interne(text,integer,uuid)') IS NULL
 THEN RAISE EXCEPTION 'La fabrication doit être en place avant les visuels'; END IF;
 IF to_regclass('public.visuels') IS NOT NULL THEN RAISE EXCEPTION 'Les visuels sont déjà en place : migration arrêtée'; END IF;
END $garde$;

-- 1. Une ligne par visuel. Rien ne se supprime : on retire (retire_le), la ligne reste dans l'historique.
CREATE TABLE public.visuels (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
 piece_id uuid REFERENCES public.fabrication_pieces(id) ON DELETE SET NULL,
 nom text NOT NULL CHECK (length(btrim(nom)) BETWEEN 1 AND 200),
 largeur_mm integer CHECK (largeur_mm BETWEEN 1 AND 100000),
 hauteur_mm integer CHECK (hauteur_mm BETWEEN 1 AND 100000),
 exemplaires integer NOT NULL DEFAULT 1 CHECK (exemplaires BETWEEN 1 AND 999),
 matiere text NOT NULL DEFAULT '' CHECK (length(matiere) <= 200),
 finition text NOT NULL DEFAULT '' CHECK (length(finition) <= 200),
 attendu_le date,
 imprimeur text NOT NULL DEFAULT 'atelier' CHECK (imprimeur IN ('atelier','smart_sery','autre')),
 imprimeur_nom text NOT NULL DEFAULT '' CHECK (length(imprimeur_nom) <= 120),
 promis_le date,
 mot text NOT NULL DEFAULT '' CHECK (length(mot) <= 1000),
 a_verifier boolean NOT NULL DEFAULT false,
 etat text NOT NULL DEFAULT 'attendu' CHECK (etat IN ('attendu','recu','bon','imprime','pose')),
 imprimes integer NOT NULL DEFAULT 0,
 document_id uuid REFERENCES public.affaire_documents(id) ON DELETE SET NULL,
 jalons jsonb NOT NULL DEFAULT '{}'::jsonb,        -- {"attendu":{"par":…,"le":…}, "recu":…, "bon":…, "imprime":…, "pose":…}
 alerte text,                                      -- ce qui a fait revenir la ligne en arrière
 controle jsonb,                                   -- résultat du contrôle du navigateur, avec l'empreinte du fichier
 vignette text CHECK (length(vignette) <= 60000 AND vignette LIKE 'data:image/jpeg;base64,%'),
 les jsonb,                                        -- {"bobine":…,"recouvrement":…,"sens":…}
 lien_demande uuid,                                -- demande « Votre accord » du lot 2.30, si elle existe
 operations uuid[] NOT NULL DEFAULT '{}',          -- vingt derniers envois des tablettes
 version integer NOT NULL DEFAULT 1,
 cree_le timestamptz NOT NULL DEFAULT clock_timestamp(),
 cree_par text NOT NULL,
 maj_le timestamptz NOT NULL DEFAULT clock_timestamp(),
 maj_par text NOT NULL,
 retire_le timestamptz,
 retire_par text,
 CONSTRAINT visuels_imprimes CHECK (imprimes BETWEEN 0 AND exemplaires),
 CONSTRAINT visuels_autre CHECK (imprimeur <> 'autre' OR btrim(imprimeur_nom) <> '')
);
CREATE INDEX visuels_affaire ON public.visuels (affaire_id) WHERE retire_le IS NULL;
CREATE INDEX visuels_document ON public.visuels (document_id);
CREATE INDEX visuels_piece ON public.visuels (piece_id);

CREATE TABLE public.visuels_historique (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 visuel_id uuid NOT NULL REFERENCES public.visuels(id) ON DELETE CASCADE,
 affaire_id uuid NOT NULL,
 geste text NOT NULL,
 par text NOT NULL,
 compte uuid,
 le timestamptz NOT NULL DEFAULT clock_timestamp(),
 detail jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX visuels_historique_affaire ON public.visuels_historique (affaire_id, id DESC);
CREATE INDEX visuels_historique_visuel ON public.visuels_historique (visuel_id);

ALTER TABLE public.visuels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visuels_historique ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.visuels, public.visuels_historique FROM PUBLIC, anon, authenticated, service_role;
-- Aucune policy et aucun droit : seules les fonctions ci-dessous lisent et écrivent.

-- 2. Fonctions internes, appelables par personne.
CREATE FUNCTION public.visuels_int_prenom(_compte uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT left(coalesce(
  (SELECT nullif(btrim(e.prenom),'') FROM public.employes e WHERE e.profile_id = _compte ORDER BY e.actif DESC NULLS LAST, e.created_at LIMIT 1),
  (SELECT nullif(split_part(btrim(p.full_name),' ',1),'') FROM public.profiles p WHERE p.id = _compte),
  'Compte'), 40);
$fn$;

CREATE FUNCTION public.visuels_int_noter(_visuel uuid, _geste text, _par text, _detail jsonb DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $fn$
 INSERT INTO public.visuels_historique (visuel_id, affaire_id, geste, par, compte, detail)
 SELECT v.id, v.affaire_id, _geste, _par, auth.uid(), _detail || jsonb_build_object('nom', v.nom) FROM public.visuels v WHERE v.id = _visuel;
$fn$;

-- La ligne telle que le bureau la lit. Aucun chemin de fichier.
CREATE FUNCTION public.visuels_int_ligne(_v public.visuels) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT jsonb_build_object('id',(_v).id,'affaire_id',(_v).affaire_id,'piece_id',(_v).piece_id,
  'piece_code',p.code,'piece_nom',p.nom,'nom',(_v).nom,'largeur_mm',(_v).largeur_mm,'hauteur_mm',(_v).hauteur_mm,
  'exemplaires',(_v).exemplaires,'matiere',(_v).matiere,'finition',(_v).finition,'attendu_le',(_v).attendu_le,
  'imprimeur',(_v).imprimeur,'imprimeur_nom',(_v).imprimeur_nom,'promis_le',(_v).promis_le,'mot',(_v).mot,
  'a_verifier',(_v).a_verifier,'etat',(_v).etat,'imprimes',(_v).imprimes,'jalons',(_v).jalons,'alerte',(_v).alerte,
  'fichier',(SELECT jsonb_build_object('id',d.id,'nom',d.filename,'mime',d.mime_type,'taille',d.taille_bytes)
     FROM public.affaire_documents d WHERE d.id = (_v).document_id AND d.deleted_at IS NULL),
  'controle',(_v).controle,'vignette',(_v).vignette,'les',(_v).les,'lien_demande',(_v).lien_demande,
  'version',(_v).version,'maj_le',(_v).maj_le,'maj_par',(_v).maj_par)
 FROM (SELECT 1) x LEFT JOIN public.fabrication_pieces p ON p.id = (_v).piece_id;
$fn$;

-- Écrire des lignes : ajout (sans id) ou modification des seuls champs fournis (avec id et version).
-- Une ligne changée entre-temps n'est pas écrite : elle revient dans « conflits » avec sa version actuelle.
CREATE FUNCTION public.visuels_int_ecrire(_affaire uuid, _lignes jsonb, _par text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE l jsonb; k text; v public.visuels; n public.visuels; ajoutes jsonb := '[]'; modifies jsonb := '[]'; conflits jsonb := '[]';
 avant jsonb; apres jsonb; d jsonb;
BEGIN
 IF jsonb_typeof(_lignes) IS DISTINCT FROM 'array' OR jsonb_array_length(_lignes) NOT BETWEEN 1 AND 200
 THEN RAISE EXCEPTION 'De 1 à 200 lignes par envoi'; END IF;
 FOR l IN SELECT value FROM jsonb_array_elements(_lignes) LOOP
  IF jsonb_typeof(l) <> 'object' THEN RAISE EXCEPTION 'Ligne invalide'; END IF;
  FOR k IN SELECT jsonb_object_keys(l) LOOP
   IF k NOT IN ('id','version','piece_id','nom','largeur_mm','hauteur_mm','exemplaires','matiere','finition','attendu_le',
     'imprimeur','imprimeur_nom','promis_le','mot','a_verifier')
   THEN RAISE EXCEPTION 'Champ refusé : %', k; END IF;
  END LOOP;
  IF l ? 'piece_id' AND l->>'piece_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.fabrication_pieces p
     WHERE p.id = (l->>'piece_id')::uuid AND p.affaire_id = _affaire AND p.supprime_le IS NULL)
  THEN RAISE EXCEPTION 'Pièce absente de ce chantier'; END IF;
  IF l->>'id' IS NULL THEN
   IF btrim(coalesce(l->>'nom','')) = '' THEN RAISE EXCEPTION 'Nom du visuel obligatoire'; END IF;
   INSERT INTO public.visuels (affaire_id, piece_id, nom, largeur_mm, hauteur_mm, exemplaires, matiere, finition, attendu_le,
     imprimeur, imprimeur_nom, promis_le, mot, a_verifier, cree_par, maj_par, jalons)
   VALUES (_affaire, (l->>'piece_id')::uuid, btrim(l->>'nom'), (l->>'largeur_mm')::integer, (l->>'hauteur_mm')::integer,
     coalesce((l->>'exemplaires')::integer, 1), btrim(coalesce(l->>'matiere','')), btrim(coalesce(l->>'finition','')),
     (l->>'attendu_le')::date, coalesce(l->>'imprimeur','atelier'), btrim(coalesce(l->>'imprimeur_nom','')),
     (l->>'promis_le')::date, btrim(coalesce(l->>'mot','')), coalesce((l->>'a_verifier')::boolean, false), _par, _par,
     jsonb_build_object('attendu', jsonb_build_object('par', _par, 'le', clock_timestamp())))
   RETURNING * INTO n;
   PERFORM public.visuels_int_noter(n.id, 'ajout', _par);
   ajoutes := ajoutes || to_jsonb(n.id);
  ELSE
   SELECT * INTO v FROM public.visuels WHERE id = (l->>'id')::uuid AND affaire_id = _affaire FOR UPDATE;
   IF v.id IS NULL THEN RAISE EXCEPTION 'Visuel absent de ce chantier'; END IF;
   IF l->>'version' IS NULL THEN RAISE EXCEPTION 'Version de la ligne requise'; END IF;
   IF v.retire_le IS NOT NULL OR (l->>'version')::integer <> v.version THEN
    conflits := conflits || jsonb_build_object('id', v.id, 'voulu', l, 'actuel', public.visuels_int_ligne(v),
      'retire_par', v.retire_par);
    CONTINUE;
   END IF;
   n := v;
   IF l ? 'piece_id' THEN n.piece_id := (l->>'piece_id')::uuid; END IF;
   IF l ? 'nom' THEN n.nom := btrim(l->>'nom'); END IF;
   IF l ? 'largeur_mm' THEN n.largeur_mm := (l->>'largeur_mm')::integer; END IF;
   IF l ? 'hauteur_mm' THEN n.hauteur_mm := (l->>'hauteur_mm')::integer; END IF;
   IF l ? 'exemplaires' THEN n.exemplaires := (l->>'exemplaires')::integer; END IF;
   IF l ? 'matiere' THEN n.matiere := btrim(coalesce(l->>'matiere','')); END IF;
   IF l ? 'finition' THEN n.finition := btrim(coalesce(l->>'finition','')); END IF;
   IF l ? 'attendu_le' THEN n.attendu_le := (l->>'attendu_le')::date; END IF;
   IF l ? 'imprimeur' THEN n.imprimeur := l->>'imprimeur'; END IF;
   IF l ? 'imprimeur_nom' THEN n.imprimeur_nom := btrim(coalesce(l->>'imprimeur_nom','')); END IF;
   IF l ? 'promis_le' THEN n.promis_le := (l->>'promis_le')::date; END IF;
   IF l ? 'mot' THEN n.mot := btrim(coalesce(l->>'mot','')); END IF;
   IF l ? 'a_verifier' THEN n.a_verifier := coalesce((l->>'a_verifier')::boolean, false);
   ELSIF l ? 'largeur_mm' OR l ? 'hauteur_mm' THEN n.a_verifier := false; END IF;
   -- Le nombre d'exemplaires change : le compte imprimé et l'état restent cohérents.
   n.imprimes := least(n.imprimes, n.exemplaires);
   IF n.etat = 'imprime' AND n.imprimes = 0 THEN n.etat := 'bon'; END IF;
   IF n.etat = 'pose' AND n.imprimes < n.exemplaires THEN n.etat := 'imprime'; n.jalons := n.jalons - 'pose'; END IF;
   avant := to_jsonb(v) - ARRAY['vignette','controle','operations','jalons'];
   apres := to_jsonb(n) - ARRAY['vignette','controle','operations','jalons'];
   SELECT coalesce(jsonb_object_agg(key, avant->key), '{}') INTO d FROM jsonb_each(apres) WHERE apres->key IS DISTINCT FROM avant->key;
   IF d = '{}'::jsonb THEN CONTINUE; END IF;
   UPDATE public.visuels SET piece_id = n.piece_id, nom = n.nom, largeur_mm = n.largeur_mm, hauteur_mm = n.hauteur_mm,
     exemplaires = n.exemplaires, matiere = n.matiere, finition = n.finition, attendu_le = n.attendu_le, imprimeur = n.imprimeur,
     imprimeur_nom = n.imprimeur_nom, promis_le = n.promis_le, mot = n.mot, a_verifier = n.a_verifier, imprimes = n.imprimes,
     etat = n.etat, jalons = n.jalons, version = v.version + 1, maj_le = clock_timestamp(), maj_par = _par
   WHERE id = v.id;
   PERFORM public.visuels_int_noter(v.id, 'modification', _par, jsonb_build_object('avant', d));
   modifies := modifies || to_jsonb(v.id);
  END IF;
 END LOOP;
 RETURN jsonb_build_object('ajoutes', ajoutes, 'modifies', modifies, 'conflits', conflits);
END;
$fn$;

-- Relier un fichier du chantier : « Reçu ». Un autre fichier après « Bon à imprimer » fait revenir à « Reçu ».
CREATE FUNCTION public.visuels_int_relier(_visuel uuid, _document uuid, _par text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v public.visuels; apres boolean;
BEGIN
 SELECT * INTO v FROM public.visuels WHERE id = _visuel FOR UPDATE;
 IF NOT EXISTS (SELECT 1 FROM public.affaire_documents d WHERE d.id = _document AND d.affaire_id = v.affaire_id AND d.deleted_at IS NULL)
 THEN RAISE EXCEPTION 'Document absent de ce chantier'; END IF;
 IF v.document_id IS NOT DISTINCT FROM _document THEN RETURN; END IF;
 apres := v.etat IN ('bon','imprime','pose');
 UPDATE public.visuels SET document_id = _document, controle = NULL, vignette = NULL,
   etat = 'recu', imprimes = CASE WHEN apres THEN 0 ELSE imprimes END,
   alerte = CASE WHEN apres THEN 'Le fichier a changé après « Bon à imprimer »' END,
   jalons = (jalons - ARRAY['bon','imprime','pose']) || jsonb_build_object('recu', jsonb_build_object('par', _par, 'le', clock_timestamp())),
   version = version + 1, maj_le = clock_timestamp(), maj_par = _par
 WHERE id = v.id;
 PERFORM public.visuels_int_noter(v.id, CASE WHEN apres THEN 'fichier_change' ELSE 'fichier' END, _par,
   jsonb_build_object('etat_avant', v.etat, 'imprimes_avant', v.imprimes, 'document_avant', v.document_id));
END;
$fn$;

-- Avancer ou revenir d'un pas. _cible : bon, imprime (avec _imprimes), pose, retour.
CREATE FUNCTION public.visuels_int_etat(_visuel uuid, _cible text, _mot text, _imprimes integer, _par text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v public.visuels; e text; i integer; j jsonb; doc uuid; motif text := btrim(coalesce(_mot,''));
BEGIN
 SELECT * INTO v FROM public.visuels WHERE id = _visuel FOR UPDATE;
 e := v.etat; i := v.imprimes; j := v.jalons; doc := v.document_id;
 IF length(motif) > 500 THEN RAISE EXCEPTION 'Mot trop long'; END IF;
 IF _cible = 'bon' THEN
  IF v.etat <> 'recu' OR NOT EXISTS (SELECT 1 FROM public.affaire_documents d WHERE d.id = v.document_id AND d.deleted_at IS NULL)
  THEN RAISE EXCEPTION '« Bon à imprimer » se dit sur un visuel reçu, avec son fichier'; END IF;
  e := 'bon'; j := j || jsonb_build_object('bon', jsonb_build_object('par', _par, 'le', clock_timestamp()));
 ELSIF _cible = 'imprime' THEN
  IF v.etat NOT IN ('bon','imprime') THEN RAISE EXCEPTION 'Le visuel doit d''abord être « Bon à imprimer »'; END IF;
  IF _imprimes IS NULL OR _imprimes NOT BETWEEN 0 AND v.exemplaires THEN RAISE EXCEPTION 'Compte d''exemplaires invalide'; END IF;
  i := _imprimes; e := CASE WHEN i = 0 THEN 'bon' ELSE 'imprime' END;
  j := CASE WHEN i = 0 THEN j - 'imprime' ELSE j || jsonb_build_object('imprime', jsonb_build_object('par', _par, 'le', clock_timestamp())) END;
 ELSIF _cible = 'pose' THEN
  IF v.etat <> 'imprime' OR v.imprimes <> v.exemplaires THEN RAISE EXCEPTION 'Tous les exemplaires doivent être imprimés avant « Posé »'; END IF;
  e := 'pose'; j := j || jsonb_build_object('pose', jsonb_build_object('par', _par, 'le', clock_timestamp()));
 ELSIF _cible = 'retour' THEN
  IF v.etat = 'pose' THEN e := 'imprime'; j := j - 'pose';
  ELSIF v.etat = 'imprime' THEN e := 'bon'; i := 0; j := j - 'imprime';
  ELSIF v.etat = 'bon' THEN
   IF length(motif) < 3 THEN RAISE EXCEPTION 'Un mot est obligatoire pour revenir depuis « Bon à imprimer »'; END IF;
   e := 'recu'; j := j - 'bon';
  ELSIF v.etat = 'recu' THEN e := 'attendu'; doc := NULL; j := j - 'recu';
  ELSE RAISE EXCEPTION 'La ligne est déjà au premier état'; END IF;
 ELSE RAISE EXCEPTION 'Geste inconnu'; END IF;
 UPDATE public.visuels SET etat = e, imprimes = i, jalons = j, document_id = doc, alerte = NULL,
   controle = CASE WHEN doc IS NULL THEN NULL ELSE controle END, vignette = CASE WHEN doc IS NULL THEN NULL ELSE vignette END,
   version = version + 1, maj_le = clock_timestamp(), maj_par = _par WHERE id = v.id;
 PERFORM public.visuels_int_noter(v.id, CASE WHEN _cible = 'retour' THEN 'retour' ELSE _cible END, _par,
   jsonb_strip_nulls(jsonb_build_object('etat_avant', v.etat, 'etat', e, 'imprimes', i, 'mot', nullif(motif,''))));
END;
$fn$;

-- Droit d'écrire sur un chantier : la fabrication décide ; un chantier archivé ne se modifie plus.
CREATE FUNCTION public.visuels_int_droit(_affaire uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT public.fabrication_droit(_affaire,'modifier')
 THEN RAISE EXCEPTION 'Fabrication : modification refusée pour ce chantier' USING ERRCODE = '42501'; END IF;
 IF EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND a.archived_at IS NOT NULL)
 THEN RAISE EXCEPTION 'Chantier archivé : ses visuels ne se modifient plus'; END IF;
END;
$fn$;

-- La ligne visée par un geste du bureau : droit contrôlé, version vérifiée. NULL : changée entre-temps.
CREATE FUNCTION public.visuels_int_cible(_visuel uuid, _version integer) RETURNS public.visuels
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v public.visuels;
BEGIN
 SELECT * INTO v FROM public.visuels WHERE id = _visuel;
 IF v.id IS NULL THEN RAISE EXCEPTION 'Fabrication : modification refusée pour ce chantier' USING ERRCODE = '42501'; END IF;
 PERFORM public.visuels_int_droit(v.affaire_id);
 SELECT * INTO v FROM public.visuels WHERE id = _visuel FOR UPDATE;
 IF v.retire_le IS NOT NULL OR _version IS DISTINCT FROM v.version THEN RETURN NULL; END IF;
 RETURN v;
END;
$fn$;

CREATE FUNCTION public.visuels_int_retour(_visuel uuid, _conflit boolean) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT jsonb_build_object('conflit', _conflit, 'retire_par', v.retire_par, 'ligne', public.visuels_int_ligne(v))
 FROM public.visuels v WHERE v.id = _visuel;
$fn$;

-- 3. Au bureau.
-- Sonde : l'écran et le connecteur ne montrent rien tant qu'elle manque.
CREATE FUNCTION public.visuels_pret() RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $fn$ SELECT true $fn$;

CREATE FUNCTION public.visuels_lire(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR NOT public.fabrication_droit(_affaire,'lire')
 THEN RAISE EXCEPTION 'Fabrication : lecture refusée pour ce chantier' USING ERRCODE = '42501'; END IF;
 RETURN (SELECT jsonb_build_object('modifier', a.archived_at IS NULL AND auth.jwt()->>'client_id' IS NULL AND public.fabrication_droit(a.id,'modifier'),
   'affaire', jsonb_build_object('id',a.id,'numero',a.numero,'nom',a.nom,'date_montage',a.date_montage),
   'lignes', (SELECT coalesce(jsonb_agg(public.visuels_int_ligne(v) ORDER BY v.cree_le, v.id), '[]') FROM public.visuels v
      WHERE v.affaire_id = a.id AND v.retire_le IS NULL))
  FROM public.affaires a WHERE a.id = _affaire);
END;
$fn$;

CREATE FUNCTION public.visuels_historique_lire(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR NOT public.fabrication_droit(_affaire,'lire')
 THEN RAISE EXCEPTION 'Fabrication : lecture refusée pour ce chantier' USING ERRCODE = '42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',h.id,'visuel_id',h.visuel_id,'geste',h.geste,'par',h.par,'le',h.le,'detail',h.detail) ORDER BY h.id DESC), '[]')
  FROM (SELECT * FROM public.visuels_historique WHERE affaire_id = _affaire ORDER BY id DESC LIMIT 300) h);
END;
$fn$;

-- Ce qui manque (ou n'est pas encore bon) sur les chantiers montés dans les _jours prochains jours, lisibles par ce compte.
CREATE FUNCTION public.visuels_manquants(_jours integer DEFAULT 21) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE auj date := (current_timestamp AT TIME ZONE 'Europe/Paris')::date;
BEGIN
 IF auth.uid() IS NULL OR _jours IS NULL OR _jours NOT BETWEEN 1 AND 90 THEN RAISE EXCEPTION 'Période invalide' USING ERRCODE = '42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('affaire', jsonb_build_object('id',a.id,'numero',a.numero,'nom',a.nom,'date_montage',a.date_montage),
    'lignes', (SELECT jsonb_agg(public.visuels_int_ligne(v) ORDER BY v.cree_le, v.id) FROM public.visuels v
       WHERE v.affaire_id = a.id AND v.retire_le IS NULL AND v.etat IN ('attendu','recu'))) ORDER BY a.date_montage, a.numero), '[]')
  FROM public.affaires a
  WHERE a.archived_at IS NULL AND a.date_montage BETWEEN auj AND auj + _jours
   AND EXISTS (SELECT 1 FROM public.visuels v WHERE v.affaire_id = a.id AND v.retire_le IS NULL AND v.etat IN ('attendu','recu'))
   AND public.fabrication_droit(a.id,'lire'));
END;
$fn$;

CREATE FUNCTION public.visuels_enregistrer(_affaire uuid, _lignes jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.visuels_int_droit(_affaire);
 RETURN public.visuels_int_ecrire(_affaire, _lignes, public.visuels_int_prenom(auth.uid()));
END;
$fn$;

CREATE FUNCTION public.visuels_relier(_visuel uuid, _version integer, _document uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v public.visuels;
BEGIN
 v := public.visuels_int_cible(_visuel, _version);
 IF v.id IS NULL THEN RETURN public.visuels_int_retour(_visuel, true); END IF;
 PERFORM public.visuels_int_relier(v.id, _document, public.visuels_int_prenom(auth.uid()));
 RETURN public.visuels_int_retour(_visuel, false);
END;
$fn$;

CREATE FUNCTION public.visuels_etat(_visuel uuid, _version integer, _cible text, _mot text DEFAULT NULL, _imprimes integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v public.visuels;
BEGIN
 v := public.visuels_int_cible(_visuel, _version);
 IF v.id IS NULL THEN RETURN public.visuels_int_retour(_visuel, true); END IF;
 PERFORM public.visuels_int_etat(v.id, _cible, _mot, _imprimes, public.visuels_int_prenom(auth.uid()));
 RETURN public.visuels_int_retour(_visuel, false);
END;
$fn$;

CREATE FUNCTION public.visuels_retirer(_visuel uuid, _version integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v public.visuels; par text;
BEGIN
 v := public.visuels_int_cible(_visuel, _version);
 IF v.id IS NULL THEN RETURN public.visuels_int_retour(_visuel, true); END IF;
 par := public.visuels_int_prenom(auth.uid());
 UPDATE public.visuels SET retire_le = clock_timestamp(), retire_par = par, version = version + 1, maj_le = clock_timestamp(), maj_par = par
  WHERE id = v.id;
 PERFORM public.visuels_int_noter(v.id, 'retrait', par, jsonb_build_object('etat', v.etat));
 RETURN public.visuels_int_retour(_visuel, false);
END;
$fn$;

-- Le contrôle fait par le navigateur. Il ne change pas l'état, sauf si le contenu du même fichier n'est plus le même.
CREATE FUNCTION public.visuels_controle(_visuel uuid, _document uuid, _controle jsonb, _vignette text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v public.visuels; par text; change boolean;
BEGIN
 SELECT * INTO v FROM public.visuels WHERE id = _visuel;
 IF v.id IS NULL THEN RAISE EXCEPTION 'Fabrication : modification refusée pour ce chantier' USING ERRCODE = '42501'; END IF;
 PERFORM public.visuels_int_droit(v.affaire_id);
 SELECT * INTO v FROM public.visuels WHERE id = _visuel FOR UPDATE;
 IF v.retire_le IS NOT NULL OR v.document_id IS DISTINCT FROM _document THEN RETURN public.visuels_int_retour(_visuel, true); END IF;
 IF jsonb_typeof(_controle) IS DISTINCT FROM 'object' OR octet_length(_controle::text) > 8000
   OR coalesce(_controle->>'niveau','') NOT IN ('ok','a_verifier','illisible','manuel')
   OR coalesce(_controle->>'empreinte','') !~ '^([0-9a-f]{64})?$'
 THEN RAISE EXCEPTION 'Contrôle invalide'; END IF;
 change := coalesce(v.controle->>'empreinte','') <> '' AND coalesce(_controle->>'empreinte','') <> ''
   AND v.controle->>'empreinte' <> _controle->>'empreinte' AND v.etat IN ('bon','imprime','pose');
 par := public.visuels_int_prenom(auth.uid());
 UPDATE public.visuels SET controle = _controle || jsonb_build_object('le', clock_timestamp()), vignette = coalesce(_vignette, vignette)
  WHERE id = v.id;
 IF change THEN
  UPDATE public.visuels SET etat = 'recu', imprimes = 0, jalons = jalons - ARRAY['bon','imprime','pose'],
    alerte = 'Le fichier a changé après « Bon à imprimer »', version = version + 1, maj_le = clock_timestamp(), maj_par = par
   WHERE id = v.id;
  PERFORM public.visuels_int_noter(v.id, 'fichier_change', par, jsonb_build_object('etat_avant', v.etat));
 END IF;
 RETURN public.visuels_int_retour(_visuel, false);
END;
$fn$;

CREATE FUNCTION public.visuels_int_les(_visuel uuid, _les jsonb, _par text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 IF _les IS NOT NULL AND (jsonb_typeof(_les) <> 'object'
   OR coalesce((_les->>'bobine')::numeric, 0) NOT BETWEEN 100 AND 10000
   OR coalesce((_les->>'recouvrement')::numeric, -1) NOT BETWEEN 0 AND 500
   OR (_les->>'recouvrement')::numeric >= (_les->>'bobine')::numeric
   OR coalesce(_les->>'sens','') NOT IN ('vertical','horizontal'))
 THEN RAISE EXCEPTION 'Réglage des lés invalide'; END IF;
 UPDATE public.visuels SET les = CASE WHEN _les IS NOT NULL THEN jsonb_build_object('bobine', (_les->>'bobine')::numeric,
     'recouvrement', (_les->>'recouvrement')::numeric, 'sens', _les->>'sens') END,
   version = version + 1, maj_le = clock_timestamp(), maj_par = _par WHERE id = _visuel;
 PERFORM public.visuels_int_noter(_visuel, 'les', _par, jsonb_build_object('les', _les));
END;
$fn$;

CREATE FUNCTION public.visuels_les(_visuel uuid, _version integer, _les jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v public.visuels;
BEGIN
 v := public.visuels_int_cible(_visuel, _version);
 IF v.id IS NULL THEN RETURN public.visuels_int_retour(_visuel, true); END IF;
 PERFORM public.visuels_int_les(v.id, _les, public.visuels_int_prenom(auth.uid()));
 RETURN public.visuels_int_retour(_visuel, false);
END;
$fn$;

-- La demande « Votre accord » créée depuis la ligne (lot 2.30). Un simple repère : la réponse ne change rien toute seule.
CREATE FUNCTION public.visuels_lien(_visuel uuid, _demande uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v public.visuels;
BEGIN
 SELECT * INTO v FROM public.visuels WHERE id = _visuel;
 IF v.id IS NULL THEN RAISE EXCEPTION 'Fabrication : modification refusée pour ce chantier' USING ERRCODE = '42501'; END IF;
 PERFORM public.visuels_int_droit(v.affaire_id);
 UPDATE public.visuels SET lien_demande = _demande WHERE id = v.id AND retire_le IS NULL;
 PERFORM public.visuels_int_noter(v.id, 'bon_a_tirer_demande', public.visuels_int_prenom(auth.uid()));
 RETURN public.visuels_int_retour(_visuel, false);
END;
$fn$;

-- 4. Sur la tablette, au métier Impression UV (9). Une pièce : tous ses visuels. Sans pièce : « La file » de l'atelier
-- (imprimés ici, des chantiers affichés aux écrans, pas encore finis ; un visuel fini du jour reste, pour pouvoir annuler
-- le dernier). Jamais d'heure ni de chemin de fichier.
CREATE FUNCTION public.visuels_int_ecran(_piece uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 WITH cible AS (SELECT p.id, p.groupe_id FROM public.fabrication_pieces p WHERE p.id = _piece),
 lignes AS (
  SELECT v.*, a.numero, a.nom chantier, a.date_montage, p.code piece_code, p.nom piece_nom, d.filename, d.mime_type, d.id doc
  FROM public.visuels v
  JOIN public.affaires a ON a.id = v.affaire_id AND a.phase = 'signe' AND a.archived_at IS NULL
  JOIN public.fabrication_affichages f ON f.affaire_id = a.id AND f.affiche
  LEFT JOIN public.fabrication_pieces p ON p.id = v.piece_id AND p.supprime_le IS NULL
  LEFT JOIN public.affaire_documents d ON d.id = v.document_id AND d.deleted_at IS NULL
  WHERE v.retire_le IS NULL AND CASE WHEN _piece IS NULL
    THEN v.imprimeur = 'atelier' AND v.etat <> 'pose' AND NOT (v.etat = 'imprime' AND v.imprimes >= v.exemplaires
      AND ((v.jalons->'imprime'->>'le')::timestamptz AT TIME ZONE 'Europe/Paris')::date < (current_timestamp AT TIME ZONE 'Europe/Paris')::date)
    ELSE v.piece_id IN (SELECT x FROM cible c, unnest(ARRAY[c.id, c.groupe_id]) x WHERE x IS NOT NULL) END
  ORDER BY a.date_montage NULLS LAST, a.numero, v.cree_le, v.id LIMIT 500)
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',l.id,'affaire_id',l.affaire_id,'numero',l.numero,'chantier',l.chantier,
   'date_montage',l.date_montage,'piece_code',l.piece_code,'piece_nom',l.piece_nom,'nom',l.nom,'largeur_mm',l.largeur_mm,
   'hauteur_mm',l.hauteur_mm,'exemplaires',l.exemplaires,'matiere',l.matiere,'finition',l.finition,'mot',l.mot,
   'imprimeur',l.imprimeur,'imprimeur_nom',l.imprimeur_nom,'a_verifier',l.a_verifier,'etat',l.etat,'imprimes',l.imprimes,
   'par',l.jalons->'imprime'->>'par',
   'fichier',CASE WHEN l.doc IS NOT NULL THEN jsonb_build_object('id',l.doc,'nom',l.filename,'mime',l.mime_type,'vignette',l.vignette IS NOT NULL) END,
   'les',l.les) ORDER BY l.date_montage NULLS LAST, l.numero, l.cree_le, l.id), '[]')
 FROM lignes l;
$fn$;

CREATE FUNCTION public.visuels_int_impression(_empreinte text, _metier integer, _piece uuid DEFAULT NULL)
RETURNS public.fabrication_ecran_sessions LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 IF _metier IS DISTINCT FROM 9 THEN
  PERFORM public.fabrication_ecran_session_interne(_empreinte);
  RAISE EXCEPTION 'Les visuels se lisent au métier Impression UV' USING ERRCODE = '42501';
 END IF;
 RETURN public.fabrication_ecran_assert_interne(_empreinte, _metier, _piece);
END;
$fn$;

CREATE FUNCTION public.visuels_ecran(_empreinte text, _metier integer, _piece uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.visuels_int_impression(_empreinte, _metier, _piece);
 RETURN public.visuels_int_ecran(_piece);
END;
$fn$;

-- Le fichier ou la vignette d'un visuel, pour le relais du serveur (chantier affiché seulement).
CREATE FUNCTION public.visuels_ecran_fichier(_empreinte text, _metier integer, _visuel uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.visuels_int_impression(_empreinte, _metier);
 RETURN (SELECT jsonb_build_object('storage_path',d.storage_path,'mime_type',d.mime_type,'filename',d.filename,'vignette',v.vignette)
  FROM public.visuels v
  JOIN public.affaires a ON a.id = v.affaire_id AND a.phase = 'signe' AND a.archived_at IS NULL
  JOIN public.fabrication_affichages f ON f.affaire_id = a.id AND f.affiche
  JOIN public.affaire_documents d ON d.id = v.document_id AND d.affaire_id = v.affaire_id AND d.deleted_at IS NULL
  WHERE v.id = _visuel AND v.retire_le IS NULL);
END;
$fn$;

-- « C'est imprimé », un exemplaire de plus ou de moins. _de : le compte vu par la personne ; _fichier : le fichier vu.
-- Le même envoi deux fois ne compte qu'une fois ; si quelque chose a changé entre-temps, rien n'est écrit.
CREATE FUNCTION public.visuels_ecran_imprimer(_empreinte text, _metier integer, _visuel uuid, _fichier uuid, _de integer, _a integer, _operation uuid, _prenom text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE s public.fabrication_ecran_sessions; v public.visuels; qui text; fait boolean := false;
BEGIN
 s := public.visuels_int_impression(_empreinte, _metier);
 IF _visuel IS NULL OR _operation IS NULL OR _de IS NULL OR _a IS NULL OR abs(_a - _de) <> 1 THEN RAISE EXCEPTION 'Geste invalide'; END IF;
 SELECT x.* INTO v FROM public.visuels x
  JOIN public.affaires a ON a.id = x.affaire_id AND a.phase = 'signe' AND a.archived_at IS NULL
  JOIN public.fabrication_affichages f ON f.affaire_id = a.id AND f.affiche
  WHERE x.id = _visuel AND x.retire_le IS NULL FOR UPDATE OF x;
 IF v.id IS NULL THEN RAISE EXCEPTION 'Visuel absent ou non affiché' USING ERRCODE = '42501'; END IF;
 IF _operation = ANY (v.operations) THEN fait := true;
 ELSIF v.etat IN ('bon','imprime') AND v.imprimes = _de AND _a BETWEEN 0 AND v.exemplaires AND v.document_id IS NOT DISTINCT FROM _fichier THEN
  fait := true;
  qui := coalesce(nullif(btrim(left(regexp_replace(coalesce(_prenom,''), '[^[:alpha:] ''’-]', '', 'g'), 40)), ''),
    (SELECT left(btrim(libelle), 40) FROM public.fabrication_ecran_postes WHERE id = s.poste_id));
  UPDATE public.visuels SET imprimes = _a, etat = CASE WHEN _a = 0 THEN 'bon' ELSE 'imprime' END,
    jalons = CASE WHEN _a = 0 THEN jalons - 'imprime' ELSE jalons || jsonb_build_object('imprime', jsonb_build_object('par', qui, 'le', clock_timestamp())) END,
    operations = (ARRAY[_operation] || operations)[1:20], version = version + 1, maj_le = clock_timestamp(), maj_par = qui
   WHERE id = v.id RETURNING * INTO v;
  INSERT INTO public.visuels_historique (visuel_id, affaire_id, geste, par, detail)
  VALUES (v.id, v.affaire_id, CASE WHEN _a > _de THEN 'imprime' ELSE 'retour' END, qui,
    jsonb_build_object('nom', v.nom, 'imprimes', _a, 'poste', s.poste_id));
 END IF;
 RETURN jsonb_build_object('ecrit', fait, 'etat', v.etat, 'imprimes', v.imprimes, 'exemplaires', v.exemplaires,
   'par', v.jalons->'imprime'->>'par');
END;
$fn$;

-- Aperçu du bureau : la même lecture, sous le compte connecté, sans rien écrire ni ouvrir de fichier.
CREATE FUNCTION public.visuels_apercu_ecran(_piece uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid()
   AND r.role::text IN ('admin','chef_chantier','atelier_chef','bureau_etude'))
 THEN RAISE EXCEPTION 'Aperçu réservé aux admins, chefs et bureau d''études' USING ERRCODE = '42501'; END IF;
 RETURN public.visuels_int_ecran(_piece);
END;
$fn$;

-- 5. Un fichier du chantier retiré ou remplacé : les visuels reliés reviennent en arrière et le disent.
CREATE FUNCTION public.visuels_int_document() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v public.visuels; retire boolean;
BEGIN
 retire := TG_OP = 'DELETE' OR (NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL);
 IF NOT retire AND NEW.storage_path IS NOT DISTINCT FROM OLD.storage_path AND NEW.taille_bytes IS NOT DISTINCT FROM OLD.taille_bytes
 THEN RETURN NEW; END IF;
 FOR v IN SELECT * FROM public.visuels WHERE document_id = OLD.id AND (retire OR etat IN ('bon','imprime','pose')) FOR UPDATE LOOP
  UPDATE public.visuels SET etat = CASE WHEN retire THEN 'attendu' ELSE 'recu' END, imprimes = 0,
    document_id = CASE WHEN retire THEN NULL ELSE document_id END, controle = NULL, vignette = NULL,
    jalons = jalons - CASE WHEN retire THEN ARRAY['recu','bon','imprime','pose'] ELSE ARRAY['bon','imprime','pose'] END,
    alerte = CASE WHEN retire THEN 'Le fichier a été retiré des documents' ELSE 'Le fichier a changé après « Bon à imprimer »' END,
    version = version + 1, maj_le = clock_timestamp()
   WHERE id = v.id;
  INSERT INTO public.visuels_historique (visuel_id, affaire_id, geste, par, compte, detail)
  VALUES (v.id, v.affaire_id, CASE WHEN retire THEN 'fichier_retire' ELSE 'fichier_change' END,
    public.visuels_int_prenom(auth.uid()), auth.uid(), jsonb_build_object('nom', v.nom, 'etat_avant', v.etat));
 END LOOP;
 IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$fn$;
CREATE TRIGGER visuels_document_change AFTER UPDATE OF deleted_at, storage_path, taille_bytes ON public.affaire_documents
 FOR EACH ROW EXECUTE FUNCTION public.visuels_int_document();
CREATE TRIGGER visuels_document_supprime BEFORE DELETE ON public.affaire_documents
 FOR EACH ROW EXECUTE FUNCTION public.visuels_int_document();

-- 6. Le connecteur : aperçu puis confirmation, propres aux visuels.
CREATE FUNCTION public.mcp_visuels_assert() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE c text := auth.jwt()->>'client_id';
BEGIN
 IF auth.uid() IS NULL OR c IS NULL OR NOT public.user_has_cap('api.mcp') OR NOT public.user_has_cap('api.mcp.write')
   OR NOT public.user_has_cap('section.affaires') OR public.user_cap_scope('section.affaires') IS DISTINCT FROM 'all'
   OR NOT public.is_feature_flag_enabled('mcp_v1') OR NOT public.is_feature_flag_enabled('mcp_v2_write')
   OR NOT EXISTS (SELECT 1 FROM public.mcp_connections x WHERE x.user_id = auth.uid() AND x.client_id = c AND x.revoked_at IS NULL)
 THEN RAISE EXCEPTION 'Écriture MCP refusée' USING ERRCODE = '42501'; END IF;
END;
$fn$;

-- Les lignes du connecteur : les champs d'une ligne, plus document_id, imprimes, geste (pose, retour), mot_retour et les.
-- Il ne dit jamais « Bon à imprimer » et ne retire rien.
CREATE FUNCTION public.mcp_visuels_int_appliquer(_affaire uuid, _lignes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE l jsonb; champs jsonb; r jsonb; cible uuid; v public.visuels; n public.visuels; par text; out jsonb := '[]';
BEGIN
 IF jsonb_typeof(_lignes) IS DISTINCT FROM 'array' OR jsonb_array_length(_lignes) NOT BETWEEN 1 AND 60
 THEN RAISE EXCEPTION 'De 1 à 60 lignes par appel'; END IF;
 par := left(public.visuels_int_prenom(auth.uid()) || ' · Claude', 40);
 FOR l IN SELECT value FROM jsonb_array_elements(_lignes) LOOP
  IF l->>'geste' IS NOT NULL AND l->>'geste' NOT IN ('pose','retour') THEN
   RAISE EXCEPTION 'Claude ne dit jamais « Bon à imprimer » : geste pose ou retour seulement'; END IF;
  champs := l - ARRAY['document_id','imprimes','geste','mot_retour','les'];
  cible := (l->>'id')::uuid;
  v := NULL;
  IF cible IS NOT NULL THEN
   SELECT * INTO v FROM public.visuels WHERE id = cible AND affaire_id = _affaire FOR UPDATE;
   IF v.id IS NULL OR v.retire_le IS NOT NULL THEN RAISE EXCEPTION 'Visuel absent de ce chantier ou retiré'; END IF;
   IF (l->>'version')::integer IS DISTINCT FROM v.version THEN RAISE EXCEPTION '« % » a changé entre-temps : relire la liste', v.nom; END IF;
  END IF;
  IF cible IS NULL OR champs - ARRAY['id','version'] <> '{}'::jsonb THEN
   r := public.visuels_int_ecrire(_affaire, jsonb_build_array(champs), par);
   IF cible IS NULL THEN cible := (r->'ajoutes'->>0)::uuid; END IF;
  END IF;
  IF l->>'document_id' IS NOT NULL THEN PERFORM public.visuels_int_relier(cible, (l->>'document_id')::uuid, par); END IF;
  IF l->>'imprimes' IS NOT NULL THEN PERFORM public.visuels_int_etat(cible, 'imprime', NULL, (l->>'imprimes')::integer, par); END IF;
  IF l->>'geste' IS NOT NULL THEN PERFORM public.visuels_int_etat(cible, l->>'geste', l->>'mot_retour', NULL, par); END IF;
  IF l ? 'les' THEN PERFORM public.visuels_int_les(cible, nullif(l->'les', 'null'::jsonb), par); END IF;
  SELECT * INTO n FROM public.visuels WHERE id = cible;
  IF n.etat = 'bon' AND v.etat IS DISTINCT FROM 'bon' THEN RAISE EXCEPTION 'Claude ne dit jamais « Bon à imprimer »'; END IF;
  out := out || jsonb_build_object('nouveau', v.id IS NULL, 'avant', CASE WHEN v.id IS NOT NULL THEN public.visuels_int_ligne(v) - 'vignette' - 'controle' END,
    'apres', public.visuels_int_ligne(n) - 'vignette' - 'controle');
 END LOOP;
 RETURN out;
END;
$fn$;

CREATE FUNCTION public.mcp_visuels_apercu(_affaire uuid, _arguments_hash text, _lignes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE simule jsonb; cid uuid;
BEGIN
 PERFORM public.mcp_visuels_assert();
 IF NOT public.fabrication_droit_interne(_affaire,'modifier') OR NOT EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND a.archived_at IS NULL)
 THEN RAISE EXCEPTION 'Fabrication : modification refusée pour ce chantier' USING ERRCODE = '42501'; END IF;
 -- Écrit pour voir, puis tout est annulé : l'aperçu passe par les mêmes règles que la confirmation.
 BEGIN
  simule := public.mcp_visuels_int_appliquer(_affaire, _lignes);
  RAISE EXCEPTION USING ERRCODE = 'P0V01', MESSAGE = 'aperçu';
 EXCEPTION WHEN SQLSTATE 'P0V01' THEN NULL;
 END;
 INSERT INTO public.mcp_write_confirmations (user_id, client_id, tool, arguments_hash, payload_hash, affaire_id)
 VALUES (auth.uid(), auth.jwt()->>'client_id', 'visuels_enregistrer', _arguments_hash,
   encode(sha256(convert_to(_lignes::text, 'UTF8')), 'hex'), _affaire) RETURNING id INTO cid;
 INSERT INTO public.mcp_audit_log (user_id, client_id, tool, statut, confirmation_id, affaire_id)
 VALUES (auth.uid(), auth.jwt()->>'client_id', 'visuels_enregistrer', 'preview', cid, _affaire);
 RETURN jsonb_build_object('confirmation_id', cid, 'expires_at', now() + interval '10 minutes', 'lignes', simule);
END;
$fn$;

CREATE FUNCTION public.mcp_visuels_confirmer(_confirmation_id uuid, _arguments_hash text, _lignes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE c public.mcp_write_confirmations; out jsonb;
BEGIN
 BEGIN
  PERFORM public.mcp_visuels_assert();
  SELECT * INTO c FROM public.mcp_write_confirmations WHERE id = _confirmation_id AND user_id = auth.uid()
    AND client_id = auth.jwt()->>'client_id' AND tool = 'visuels_enregistrer' FOR UPDATE;
  IF c.id IS NULL OR c.arguments_hash <> _arguments_hash OR c.payload_hash <> encode(sha256(convert_to(_lignes::text, 'UTF8')), 'hex')
  THEN RAISE EXCEPTION 'Confirmation invalide ou arguments modifiés'; END IF;
  IF c.executed_at IS NOT NULL THEN RETURN c.result || jsonb_build_object('idempotent', true); END IF;
  IF c.expires_at <= now() THEN RAISE EXCEPTION 'Confirmation expirée'; END IF;
  IF NOT public.fabrication_droit_interne(c.affaire_id,'modifier') OR NOT EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = c.affaire_id AND a.archived_at IS NULL)
  THEN RAISE EXCEPTION 'Fabrication : modification refusée pour ce chantier'; END IF;
  -- Les versions des lignes modifiées font partie des arguments confirmés : une ligne changée entre-temps refuse tout.
  out := jsonb_build_object('statut', 'executed', 'lignes', public.mcp_visuels_int_appliquer(c.affaire_id, _lignes), 'affaire_id', c.affaire_id);
  UPDATE public.mcp_write_confirmations SET executed_at = now(), result = out WHERE id = c.id;
  INSERT INTO public.mcp_audit_log (user_id, client_id, tool, statut, confirmation_id, affaire_id, nb_lignes)
  VALUES (auth.uid(), auth.jwt()->>'client_id', 'visuels_enregistrer', 'executed', c.id, c.affaire_id, jsonb_array_length(_lignes));
  RETURN out;
 EXCEPTION WHEN OTHERS THEN
  INSERT INTO public.mcp_audit_log (user_id, client_id, tool, statut, confirmation_id)
  VALUES (auth.uid(), coalesce(auth.jwt()->>'client_id',''), 'visuels_enregistrer', 'refused', _confirmation_id);
  RETURN jsonb_build_object('error', SQLERRM, 'statut', 'refused');
 END;
END;
$fn$;

-- 7. Droits : fonction par fonction.
DO $droits$
DECLARE f regprocedure;
BEGIN
 FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
   AND (p.proname LIKE 'visuels\_%' OR p.proname LIKE 'mcp\_visuels\_%') LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f);
 END LOOP;
END $droits$;
GRANT EXECUTE ON FUNCTION
 public.visuels_pret(),
 public.visuels_lire(uuid),
 public.visuels_historique_lire(uuid),
 public.visuels_manquants(integer),
 public.visuels_enregistrer(uuid,jsonb),
 public.visuels_relier(uuid,integer,uuid),
 public.visuels_etat(uuid,integer,text,text,integer),
 public.visuels_retirer(uuid,integer),
 public.visuels_controle(uuid,uuid,jsonb,text),
 public.visuels_les(uuid,integer,jsonb),
 public.visuels_lien(uuid,uuid),
 public.visuels_apercu_ecran(uuid),
 public.mcp_visuels_apercu(uuid,text,jsonb),
 public.mcp_visuels_confirmer(uuid,text,jsonb)
 TO authenticated;
GRANT EXECUTE ON FUNCTION
 public.visuels_ecran(text,integer,uuid),
 public.visuels_ecran_fichier(text,integer,uuid),
 public.visuels_ecran_imprimer(text,integer,uuid,uuid,integer,integer,uuid,text)
 TO service_role;

-- FIN PROPOSITION.

-- ═══════════ RETOUR EN ARRIÈRE (sur décision seulement) ═══════════
-- Retirer « --RETOUR » au début de chaque ligne et exécuter en une fois. Les listes de visuels et leur historique sont perdus ;
-- les fichiers déposés restent dans les documents de leurs chantiers.
--RETOUR DROP TRIGGER visuels_document_change ON public.affaire_documents;
--RETOUR DROP TRIGGER visuels_document_supprime ON public.affaire_documents;
--RETOUR DROP FUNCTION public.mcp_visuels_confirmer(uuid,text,jsonb), public.mcp_visuels_apercu(uuid,text,jsonb), public.mcp_visuels_int_appliquer(uuid,jsonb), public.mcp_visuels_assert();
--RETOUR DROP FUNCTION public.visuels_int_document(), public.visuels_apercu_ecran(uuid), public.visuels_ecran_imprimer(text,integer,uuid,uuid,integer,integer,uuid,text), public.visuels_ecran_fichier(text,integer,uuid), public.visuels_ecran(text,integer,uuid), public.visuels_int_impression(text,integer,uuid), public.visuels_int_ecran(uuid);
--RETOUR DROP FUNCTION public.visuels_lien(uuid,uuid), public.visuels_les(uuid,integer,jsonb), public.visuels_controle(uuid,uuid,jsonb,text), public.visuels_retirer(uuid,integer), public.visuels_etat(uuid,integer,text,text,integer), public.visuels_relier(uuid,integer,uuid), public.visuels_enregistrer(uuid,jsonb), public.visuels_manquants(integer), public.visuels_historique_lire(uuid), public.visuels_lire(uuid), public.visuels_pret();
--RETOUR DROP FUNCTION public.visuels_int_les(uuid,jsonb,text), public.visuels_int_retour(uuid,boolean), public.visuels_int_cible(uuid,integer), public.visuels_int_droit(uuid), public.visuels_int_etat(uuid,text,text,integer,text), public.visuels_int_relier(uuid,uuid,text), public.visuels_int_ecrire(uuid,jsonb,text), public.visuels_int_ligne(public.visuels), public.visuels_int_noter(uuid,text,text,jsonb), public.visuels_int_prenom(uuid);
--RETOUR DROP TABLE public.visuels_historique;
--RETOUR DROP TABLE public.visuels;
