-- PROPOSITION (lot 2.28, « Hors ligne 2 ») : à approuver par Gabin. NON APPLIQUÉE.
-- À appliquer APRÈS « Hors ligne 1 » (hors-ligne-1-a-approuver.sql) : même interrupteur « hors_ligne », fermé au départ.
-- Ajoute : trois tables sans accès direct, des fonctions, deux déclencheurs (documents rendus visibles).
-- Aucune colonne dans affaire_documents. Deux fonctions du lot 2.26 reçoivent en plus « chantier: true » quand le hors
-- ligne est ouvert pour la personne (rien d'autre ne change dans ces deux fonctions).
-- Essais : src/lib/chantier/__tests__/chantier-sql.test.ts (application, droits, puis retour en arrière à l'identique).
-- Retour en arrière : la section « --RETOUR » à la fin. Les fichiers déjà envoyés restent dans le stockage
-- (dossiers chantier-envois/ et chantier-visibles/ de affaires-photos).

-- 0. Garde : le lot 2.26 est là, et les deux fonctions reprises sont bien celles de sa proposition.
DO $$
DECLARE r record;
BEGIN
  IF to_regprocedure('public.heures_int_hors_ligne(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Appliquer d''abord hors-ligne-1-a-approuver.sql';
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.hors_ligne_moi()', 'd838a6db3b74114f8c6bc90997e6d42d'),
    ('public.heures_public_moi(text,date)', '28d40d742d9116cd9a6e5f9f045e2973')) v(f, attendu)
  LOOP
    IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = r.f::regprocedure) IS DISTINCT FROM r.attendu THEN
      RAISE EXCEPTION 'La fonction % a changé depuis la lecture : relire avant d''appliquer.', r.f;
    END IF;
  END LOOP;
END $$;

-- 1. Les documents rendus visibles sur le chantier. Absent d'ici : invisible. Rien n'est écrit dans affaire_documents.
CREATE TABLE public.chantier_documents_visibles (
  document_id uuid PRIMARY KEY REFERENCES public.affaire_documents(id) ON DELETE CASCADE,
  allume_par uuid NOT NULL,
  allume_le timestamptz NOT NULL DEFAULT now(),
  -- « J'ai regardé : il n'y a aucun prix dedans » (obligatoire sans catégorie).
  sans_prix boolean NOT NULL DEFAULT false,
  -- Le fichier tel qu'il était à l'allumage : remplacé au même endroit, il n'est plus visible.
  fichier text NOT NULL,
  -- La version JPEG d'un HEIC (Android ne lit pas le HEIC).
  jpeg_chemin text,
  jpeg_taille integer CHECK (jpeg_taille BETWEEN 1 AND 5242880)
);
-- 2. Ce qui arrive du chantier : photos et problèmes, comptes et téléphones sans compte.
CREATE TABLE public.chantier_envois (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cle uuid NOT NULL UNIQUE,
  contenu text NOT NULL,
  affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
  employe_id uuid REFERENCES public.employes(id) ON DELETE SET NULL,
  compte uuid,
  auteur text NOT NULL,
  etape_id uuid REFERENCES public.affaire_etapes_logistiques(id) ON DELETE SET NULL,
  genre text NOT NULL CHECK (genre IN ('photo', 'probleme')),
  moment text CHECK (moment IN ('avant', 'pendant', 'apres')),
  motif text CHECK (motif IN ('manque', 'casse', 'cote', 'acces', 'danger', 'autre')),
  texte text CHECK (char_length(texte) <= 500),
  fichier text,
  taille integer CHECK (taille BETWEEN 1 AND 5242880),
  pris_le timestamptz NOT NULL,
  recu_le timestamptz NOT NULL DEFAULT now(),
  reponse text CHECK (char_length(reponse) <= 1000),
  repondu_par uuid,
  repondu_le timestamptz,
  traite_par uuid,
  traite_le timestamptz,
  range_document_id uuid REFERENCES public.affaire_documents(id) ON DELETE SET NULL,
  CHECK ((genre = 'photo' AND fichier IS NOT NULL AND motif IS NULL) OR (genre = 'probleme' AND motif IS NOT NULL))
);
CREATE INDEX chantier_envois_affaire ON public.chantier_envois (affaire_id, recu_le DESC);
CREATE INDEX chantier_envois_auteur ON public.chantier_envois (employe_id, compte, recu_le);
-- 3. Les étapes marquées « Fait » depuis le chantier, avec l'heure du téléphone et la clé d'envoi.
CREATE TABLE public.chantier_etapes_faites (
  cle uuid PRIMARY KEY,
  etape_id uuid NOT NULL REFERENCES public.affaire_etapes_logistiques(id) ON DELETE CASCADE,
  fait_par uuid NOT NULL,
  fait_le timestamptz NOT NULL,
  recu_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chantier_etapes_faites_etape ON public.chantier_etapes_faites (etape_id, recu_le DESC);
ALTER TABLE public.chantier_documents_visibles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chantier_envois ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chantier_etapes_faites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chantier_documents_visibles, public.chantier_envois, public.chantier_etapes_faites FROM PUBLIC, anon, authenticated, service_role;

-- 4. Qui voit quoi : une seule fonction décide, pour un compte comme pour un téléphone.

-- Les mêmes conditions de lecture d'une affaire que ses règles d'aujourd'hui, pour auth.uid().
CREATE FUNCTION public.chantier_int_voit_affaire(_affaire uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND (
    public.is_chef_or_admin()
    OR (public.current_user_has_capability('logistique.planning.view') AND (public.has_role(auth.uid(), 'commercial'::public.app_role)
      OR public.has_role(auth.uid(), 'logistique'::public.app_role) OR public.has_role(auth.uid(), 'chef_pose'::public.app_role)))
    OR (a.phase::text = 'opportunite' AND public.current_user_has_capability('section.pipeline_opportunites'))
    OR public.user_cap_scope('section.affaires') = 'all'
    OR (public.user_cap_scope('section.affaires') = 'own' AND a.charge_affaires_id = auth.uid())
    OR (public.user_cap_scope('section.affaires') = 'metier' AND EXISTS (SELECT 1 FROM public.fabrication_objets o WHERE o.affaire_id = a.id AND o.respo_fab_id = auth.uid()))
    OR (public.user_cap_scope('section.affaires') = 'team' AND EXISTS (SELECT 1 FROM public.affaire_equipe q JOIN public.employes e ON e.id = q.employe_id
      WHERE q.affaire_id = a.id AND q.phase IN ('montage', 'demontage') AND q.removed_at IS NULL AND e.profile_id = auth.uid()))
    OR public.user_has_affaire_access(a.id)
    OR public.user_is_mentioned_on_affaire(a.id))) $f$;

-- La décision. Téléphone accepté : les chantiers où le planning l'affecte, de la veille de son premier jour au soir de
-- son dernier jour (un horaire qui passe minuit : jusqu'au lendemain midi). Compte : ses droits d'aujourd'hui sur l'affaire.
-- « _quand » : l'heure à laquelle la personne devait avoir l'accès (une photo prise le dernier jour part le lendemain).
CREATE FUNCTION public.chantier_int_droit(_jeton text, _affaire uuid, _quand timestamptz DEFAULT NULL,
  OUT etat text, OUT employe uuid, OUT compte uuid, OUT jusqu_au timestamptz)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r public.dispos_intervenants; t public.heures_telephones; v_premier date; v_dernier date; v_nuit date;
  v_quand timestamptz := coalesce(_quand, now());
BEGIN
  etat := 'non';
  IF NOT EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND a.archived_at IS NULL) THEN RETURN; END IF;
  IF _jeton IS NOT NULL THEN
    BEGIN r := public.dispos_intervenant_par_jeton(_jeton); EXCEPTION WHEN no_data_found THEN RETURN; END;
    PERFORM public.dispos_debit('chantier:' || r.id::text, 600);
    SELECT * INTO t FROM public.heures_telephones h WHERE h.intervenant_id = r.id AND h.jeton_hash = r.jeton_hash;
    IF t.intervenant_id IS NULL OR t.statut <> 'confirme' OR r.employe_id IS NULL
      OR NOT EXISTS (SELECT 1 FROM public.employes e WHERE e.id = r.employe_id AND e.actif AND e.fusionne_dans IS NULL) THEN RETURN; END IF;
    employe := r.employe_id;
  ELSE
    IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RETURN; END IF;
    compte := auth.uid(); employe := public.heures_int_ma_fiche();
  END IF;
  IF NOT public.heures_int_hors_ligne(employe) THEN RETURN; END IF;
  IF employe IS NOT NULL THEN
    SELECT min(q.jour), max(q.jour), max(q.jour + 1) FILTER (WHERE q.lendemain OR q.fin <= q.debut) INTO v_premier, v_dernier, v_nuit
      FROM public.planning_int_affectations(DATE '2000-01-01', public.heures_int_aujourdhui() + 400, employe) q WHERE q.affaire_id = _affaire;
  END IF;
  IF v_premier IS NOT NULL THEN
    jusqu_au := CASE WHEN v_nuit > v_dernier THEN (v_nuit + time '12:00') AT TIME ZONE 'Europe/Paris'
      ELSE ((v_dernier + 1)::timestamp) AT TIME ZONE 'Europe/Paris' END;
  END IF;
  IF _jeton IS NOT NULL THEN
    IF v_premier IS NULL OR v_quand < ((v_premier - 1)::timestamp AT TIME ZONE 'Europe/Paris') OR v_quand >= jusqu_au THEN RETURN; END IF;
  ELSIF NOT public.chantier_int_voit_affaire(_affaire) THEN RETURN;
  END IF;
  etat := 'ouvert';
END $f$;

-- Le bureau : ouvert dès que l'interrupteur n'est plus fermé (pour préparer pendant l'essai).
CREATE FUNCTION public.chantier_int_ouvert_bureau() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce((SELECT o.valeur <> 'ferme' FROM public.heures_options o WHERE o.cle = 'hors_ligne'), false)
    AND auth.uid() IS NOT NULL AND auth.jwt()->>'client_id' IS NULL AND public.heures_int_compte_actif(auth.uid()) $f$;
CREATE FUNCTION public.chantier_int_bureau(_affaire uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.chantier_int_ouvert_bureau() AND public.current_user_has_capability('section.affaires') AND public.chantier_int_voit_affaire(_affaire) $f$;
-- Allumer un document : le chef de projet (responsable projet), le bureau d'études et les administrateurs.
CREATE FUNCTION public.chantier_int_peut_allumer(_affaire uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.chantier_int_bureau(_affaire) AND (public.is_admin() OR public.has_role(auth.uid(), 'bureau_etude'::public.app_role)
    OR EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND a.chef_projet_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.affaire_roles x JOIN public.employes e ON e.id = x.employe_id
      WHERE x.affaire_id = _affaire AND x.role::text = 'responsable_projet' AND e.profile_id = auth.uid())) $f$;

-- 5. Les documents : jamais un devis ni une offre fournisseur, ni une page tirée d'un tel document.
CREATE FUNCTION public.chantier_int_document_permis(_document uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM public.affaire_documents d LEFT JOIN public.affaire_documents p ON p.id = d.document_parent_id
    WHERE d.id = _document AND d.deleted_at IS NULL AND coalesce(d.categorie, '') NOT IN ('devis_setup', 'offre_fournisseur')
      AND coalesce(p.categorie, '') NOT IN ('devis_setup', 'offre_fournisseur')) $f$;
-- Le fichier rangé au bout d'un chemin, tel qu'il est maintenant (null : absent).
CREATE FUNCTION public.chantier_int_fichier(_chemin text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT concat_ws(':', o.id, o.version, o.metadata->>'eTag', o.metadata->>'size') FROM storage.objects o WHERE o.bucket_id = 'affaires-photos' AND o.name = _chemin $f$;
CREATE FUNCTION public.chantier_int_heic(_mime text, _nom text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
  SELECT pg_catalog.lower(coalesce(_mime, '')) IN ('image/heic', 'image/heif') OR pg_catalog.lower(coalesce(_nom, '')) ~ '\.(heic|heif)$' $f$;
-- Ce qui est effectivement visible sur le chantier, à cet instant.
CREATE FUNCTION public.chantier_int_visibles(_affaire uuid)
 RETURNS TABLE (id uuid, nom text, mime text, categorie text, taille bigint, version text, chemin text, allume_par uuid, allume_le timestamptz, depose_le timestamptz, jpeg boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT d.id, coalesce(nullif(btrim(d.nom_lisible), ''), d.filename),
    CASE WHEN v.jpeg_chemin IS NOT NULL THEN 'image/jpeg' ELSE d.mime_type END, d.categorie,
    coalesce(v.jpeg_taille, d.taille_bytes)::bigint,
    md5(concat_ws('|', d.id, v.fichier, v.jpeg_chemin)),
    coalesce(v.jpeg_chemin, d.storage_path), v.allume_par, v.allume_le, d.uploaded_at, v.jpeg_chemin IS NOT NULL
  FROM public.affaire_documents d JOIN public.chantier_documents_visibles v ON v.document_id = d.id
  WHERE d.affaire_id = _affaire AND public.chantier_int_document_permis(d.id) AND (d.categorie IS NOT NULL OR v.sans_prix)
    AND v.fichier = public.chantier_int_fichier(d.storage_path)
    AND (v.jpeg_chemin IS NOT NULL OR NOT public.chantier_int_heic(d.mime_type, d.filename)) $f$;

-- La base refuse elle-même, quel que soit le chemin d'écriture.
CREATE FUNCTION public.chantier_documents_visibles_garde() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d public.affaire_documents;
BEGIN
  SELECT * INTO d FROM public.affaire_documents x WHERE x.id = NEW.document_id;
  IF NOT public.chantier_int_document_permis(NEW.document_id) THEN
    RAISE EXCEPTION 'Un devis ou une offre fournisseur ne se montre jamais sur le chantier' USING ERRCODE = '42501'; END IF;
  IF d.categorie IS NULL AND NOT NEW.sans_prix THEN RAISE EXCEPTION 'Confirmez d''abord qu''il n''y a aucun prix dans ce document' USING ERRCODE = '22023'; END IF;
  IF NEW.fichier IS DISTINCT FROM public.chantier_int_fichier(d.storage_path) THEN RAISE EXCEPTION 'Fichier introuvable' USING ERRCODE = '22023'; END IF;
  IF public.chantier_int_heic(d.mime_type, d.filename) AND NEW.jpeg_chemin IS NULL THEN
    RAISE EXCEPTION 'Un fichier HEIC doit d''abord devenir un JPEG' USING ERRCODE = '22023'; END IF;
  IF NEW.jpeg_chemin IS NOT NULL AND (NEW.jpeg_chemin NOT LIKE 'chantier-visibles/' || NEW.document_id::text || '/%' OR NEW.jpeg_taille IS NULL
      OR public.chantier_int_fichier(NEW.jpeg_chemin) IS NULL) THEN RAISE EXCEPTION 'Version JPEG introuvable' USING ERRCODE = '22023'; END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER chantier_documents_visibles_garde BEFORE INSERT OR UPDATE ON public.chantier_documents_visibles
  FOR EACH ROW EXECUTE FUNCTION public.chantier_documents_visibles_garde();

-- Un document qui change s'éteint : devis ou offre, retiré, autre fichier, autre affaire, ou catégorie retirée.
CREATE FUNCTION public.chantier_document_eteindre_suivi() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NEW.categorie IN ('devis_setup', 'offre_fournisseur') THEN
    DELETE FROM public.chantier_documents_visibles v USING public.affaire_documents x
      WHERE v.document_id = x.id AND (x.id = NEW.id OR x.document_parent_id = NEW.id);
  ELSIF NEW.deleted_at IS NOT NULL OR NEW.storage_path IS DISTINCT FROM OLD.storage_path OR NEW.mime_type IS DISTINCT FROM OLD.mime_type
    OR NEW.taille_bytes IS DISTINCT FROM OLD.taille_bytes OR NEW.empreinte_sha256 IS DISTINCT FROM OLD.empreinte_sha256
    OR NEW.affaire_id IS DISTINCT FROM OLD.affaire_id OR NEW.document_parent_id IS DISTINCT FROM OLD.document_parent_id THEN
    DELETE FROM public.chantier_documents_visibles v WHERE v.document_id = NEW.id;
  ELSIF NEW.categorie IS NULL AND OLD.categorie IS NOT NULL THEN
    DELETE FROM public.chantier_documents_visibles v WHERE v.document_id = NEW.id AND NOT v.sans_prix;
  END IF;
  RETURN NULL;
END $f$;
CREATE TRIGGER chantier_documents_visibles_suivi AFTER UPDATE ON public.affaire_documents FOR EACH ROW
  WHEN ((OLD.categorie, OLD.deleted_at, OLD.storage_path, OLD.mime_type, OLD.taille_bytes, OLD.empreinte_sha256, OLD.affaire_id, OLD.document_parent_id)
    IS DISTINCT FROM (NEW.categorie, NEW.deleted_at, NEW.storage_path, NEW.mime_type, NEW.taille_bytes, NEW.empreinte_sha256, NEW.affaire_id, NEW.document_parent_id))
  EXECUTE FUNCTION public.chantier_document_eteindre_suivi();

-- 6. Les étapes.
-- La version que la personne a sous les yeux : ce qu'elle voit, jamais la note interne.
CREATE FUNCTION public.chantier_int_etape_version(_etape uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT md5(jsonb_build_array(g.statut, g.type, g.date_debut, g.date_fin, g.heure_debut, g.heure_fin, g.horaire_libre, g.lieu_libre, g.acces,
    g.commentaire_equipe, g.vehicule_id, g.immatriculation_libre, g.responsable, g.contact_id)::text) FROM public.affaire_etapes_logistiques g WHERE g.id = _etape $f$;
-- Le même droit qu'aujourd'hui pour modifier une étape (capacité, portée et règle de la table).
CREATE FUNCTION public.chantier_int_peut_valider(_affaire uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT auth.uid() IS NOT NULL AND auth.jwt()->>'client_id' IS NULL AND public.user_can_write_affaire(_affaire, 'logistique.etape.edit')
    AND (public.user_cap_scope('logistique.etape.edit') = 'all' OR public.user_has_affaire_access(_affaire)) $f$;

-- 7. La page « Mon chantier ». Jamais : prix, devis, heures vendues, taux, portable d'un collègue, note interne.
CREATE FUNCTION public.chantier_int_page(_affaire uuid, _employe uuid, _compte uuid, _jusqu_au timestamptz) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $f$
  WITH a AS (SELECT * FROM public.affaires x WHERE x.id = _affaire),
  mes AS (SELECT DISTINCT q.jour, q.etape_id FROM public.planning_int_affectations(public.heures_int_aujourdhui() - 60, public.heures_int_aujourdhui() + 400, _employe) q
    WHERE _employe IS NOT NULL AND q.affaire_id = _affaire),
  g AS (SELECT e.* FROM public.affaire_etapes_logistiques e WHERE e.affaire_id = _affaire AND e.statut::text <> 'annule' AND
    CASE WHEN EXISTS (SELECT 1 FROM mes) THEN EXISTS (SELECT 1 FROM mes m WHERE m.etape_id = e.id OR m.jour BETWEEN e.date_debut AND coalesce(e.date_fin, e.date_debut))
      ELSE coalesce(e.date_fin, e.date_debut) >= public.heures_int_aujourdhui() - 7 AND e.date_debut <= public.heures_int_aujourdhui() + 30 END)
  SELECT jsonb_build_object('acces', 'ouvert', 'pour', CASE WHEN _compte IS NULL THEN 'telephone' ELSE 'compte' END, 'lu_le', now(), 'jusqu_au', _jusqu_au,
    'aujourdhui', public.heures_int_aujourdhui(),
    'affaire', (SELECT jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) FROM a),
    'adresse', (SELECT nullif(btrim(a.lieu), '') FROM a),
    'acces_site', (SELECT nullif(concat_ws(' · ', nullif(btrim(a.acces_livraison), ''), 'code ' || nullif(btrim(a.code_acces), '')), '') FROM a),
    'tenue', (SELECT nullif(btrim(a.consignes_tenue), '') FROM a),
    'contact', (SELECT CASE WHEN coalesce(btrim(a.contact_site_nom), '') || coalesce(btrim(a.contact_site_tel), '') <> ''
      THEN jsonb_build_object('nom', nullif(btrim(a.contact_site_nom), ''), 'tel', nullif(btrim(a.contact_site_tel), '')) END FROM a),
    'etapes', coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', g.id, 'type', g.type, 'statut', g.statut, 'version', public.chantier_int_etape_version(g.id),
        'du', g.date_debut, 'au', g.date_fin, 'debut', to_char(g.heure_debut, 'HH24:MI'), 'fin', to_char(g.heure_fin, 'HH24:MI'), 'horaires', nullif(btrim(g.horaire_libre), ''),
        'lieu', nullif(btrim(g.lieu_libre), ''), 'acces', nullif(btrim(g.acces), ''), 'consigne', nullif(btrim(g.commentaire_equipe), ''),
        'vehicule', coalesce(v.nom, nullif(btrim(g.immatriculation_libre), '')), 'responsable', nullif(btrim(g.responsable), ''),
        'contact', CASE WHEN o.id IS NOT NULL THEN jsonb_build_object('nom', o.nom, 'tel', o.telephone) END,
        'mes_jours', (SELECT jsonb_agg(DISTINCT m.jour ORDER BY m.jour) FROM mes m WHERE m.etape_id = g.id OR m.jour BETWEEN g.date_debut AND coalesce(g.date_fin, g.date_debut)),
        'peut_valider', CASE WHEN _compte IS NOT NULL AND public.chantier_int_peut_valider(_affaire) THEN true END,
        'fait', (SELECT jsonb_build_object('le', f.fait_le, 'par', public.heures_int_nom(f.fait_par)) FROM public.chantier_etapes_faites f
          WHERE f.etape_id = g.id AND g.statut::text = 'fait' ORDER BY f.recu_le DESC LIMIT 1)))
        ORDER BY g.date_debut, g.heure_debut NULLS LAST, g.id)
      FROM g LEFT JOIN public.vehicules v ON v.id = g.vehicule_id LEFT JOIN public.contacts_logistiques o ON o.id = g.contact_id AND o.actif), '[]'::jsonb),
    'documents', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'nom', x.nom, 'mime', x.mime, 'categorie', x.categorie, 'taille', x.taille,
        'version', x.version, 'le', x.depose_le) ORDER BY (x.categorie IS DISTINCT FROM 'plan'), x.nom, x.id) FROM public.chantier_int_visibles(_affaire) x), '[]'::jsonb),
    'envoyes', coalesce((SELECT jsonb_agg(y.j ORDER BY y.recu_le DESC) FROM (SELECT e.recu_le, jsonb_strip_nulls(jsonb_build_object('id', e.id, 'cle', e.cle, 'genre', e.genre,
        'moment', e.moment, 'motif', e.motif, 'texte', e.texte, 'etape_id', e.etape_id, 'photo', CASE WHEN e.fichier IS NOT NULL THEN true END, 'pris_le', e.pris_le,
        'recu_le', e.recu_le, 'traite_le', e.traite_le, 'reponse', e.reponse, 'repondu_par', public.heures_int_nom(e.repondu_par))) j
      FROM public.chantier_envois e WHERE e.affaire_id = _affaire AND ((_employe IS NOT NULL AND e.employe_id = _employe) OR (_compte IS NOT NULL AND e.compte = _compte))
      ORDER BY e.recu_le DESC LIMIT 30) y), '[]'::jsonb)) $f$;

CREATE FUNCTION public.chantier_lire(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d record;
BEGIN
  SELECT * INTO d FROM public.chantier_int_droit(NULL, _affaire);
  IF d.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', 'non'); END IF;
  RETURN public.chantier_int_page(_affaire, d.employe, d.compte, d.jusqu_au);
END $f$;
CREATE FUNCTION public.chantier_public_lire(_jeton text, _affaire uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d record;
BEGIN
  IF _jeton IS NULL THEN RETURN jsonb_build_object('acces', 'non'); END IF;
  SELECT * INTO d FROM public.chantier_int_droit(_jeton, _affaire);
  IF d.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', 'non'); END IF;
  RETURN public.chantier_int_page(_affaire, d.employe, NULL, d.jusqu_au);
END $f$;

-- « Fait », par un compte qui peut déjà modifier l'étape. Une fois par clé ; changée entre-temps : les deux versions.
CREATE FUNCTION public.chantier_etape_faire(_etape uuid, _cle uuid, _vu text, _fait_le timestamptz) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE g public.affaire_etapes_logistiques; d record; c public.chantier_etapes_faites; v_vu text;
BEGIN
  IF _cle IS NULL THEN RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
  SELECT * INTO g FROM public.affaire_etapes_logistiques x WHERE x.id = _etape FOR UPDATE;
  IF g.id IS NULL THEN RETURN jsonb_build_object('refus', 'Cette étape n''existe plus.'); END IF;
  SELECT * INTO d FROM public.chantier_int_droit(NULL, g.affaire_id);
  IF d.etat <> 'ouvert' THEN RETURN jsonb_build_object('refus', 'Ce chantier n''est plus accessible. Montre-le à ton chef.'); END IF;
  IF NOT public.chantier_int_peut_valider(g.affaire_id) THEN RETURN jsonb_build_object('refus', 'Tu n''as pas le droit de valider cette étape.'); END IF;
  v_vu := public.chantier_int_etape_version(g.id);
  SELECT * INTO c FROM public.chantier_etapes_faites x WHERE x.cle = _cle;
  IF c.cle IS NOT NULL THEN
    IF c.etape_id <> _etape OR c.fait_par <> d.compte THEN RETURN jsonb_build_object('refus', 'Cet envoi ne correspond pas à celui déjà reçu.'); END IF;
    RETURN jsonb_build_object('ok', true, 'rejoue', true, 'vu', v_vu);
  END IF;
  -- Déjà faite : il n'y a rien à écraser.
  IF g.statut::text = 'fait' THEN RETURN jsonb_build_object('ok', true, 'deja', true, 'vu', v_vu); END IF;
  IF _vu IS DISTINCT FROM v_vu THEN
    RETURN jsonb_build_object('conflit', true, 'vu', v_vu, 'leur', jsonb_strip_nulls(jsonb_build_object('statut', g.statut, 'le', g.updated_at,
      'du', g.date_debut, 'au', g.date_fin, 'debut', to_char(g.heure_debut, 'HH24:MI'), 'fin', to_char(g.heure_fin, 'HH24:MI'))));
  END IF;
  UPDATE public.affaire_etapes_logistiques x SET statut = 'fait' WHERE x.id = g.id;
  INSERT INTO public.chantier_etapes_faites (cle, etape_id, fait_par, fait_le) VALUES (_cle, g.id, d.compte, least(coalesce(_fait_le, now()), now()));
  RETURN jsonb_build_object('ok', true, 'vu', public.chantier_int_etape_version(g.id));
END $f$;

-- 8. Les fonctions du serveur de l'application (service_role seulement) : il a vérifié la session du compte, ou passe
-- le jeton du téléphone. Les chemins des fichiers ne sortent que vers lui.
CREATE FUNCTION public.chantier_int_comme(_compte uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(_compte::text, ''), true),
    set_config('request.jwt.claims', CASE WHEN _compte IS NULL THEN '{}' ELSE jsonb_build_object('sub', _compte, 'role', 'authenticated')::text END, true);
END $f$;

-- Une photo ou un problème. « _controle » : tout vérifier sans rien écrire, avant de ranger le fichier.
-- null : accès fermé, inconnu ou interrupteur fermé (le serveur répond « introuvable »).
CREATE FUNCTION public.chantier_srv_envoi(_jeton text, _compte uuid, _envoi jsonb, _fichier text, _taille integer, _controle boolean)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d record; x public.chantier_envois; v_cle uuid; v_affaire uuid; v_etape uuid; v_genre text; v_moment text; v_motif text; v_texte text;
  v_pris timestamptz; v_empreinte text; v_contenu text; v_id uuid; v_auteur text; v_debut timestamptz; r record;
BEGIN
  PERFORM public.chantier_int_comme(CASE WHEN _jeton IS NULL THEN _compte END);
  IF _jeton IS NULL AND _compte IS NULL THEN RETURN NULL; END IF;
  BEGIN
    v_cle := (_envoi->>'cle')::uuid; v_affaire := (_envoi->>'affaire_id')::uuid; v_etape := nullif(_envoi->>'etape_id', '')::uuid;
    v_genre := _envoi->>'genre'; v_moment := nullif(_envoi->>'moment', ''); v_motif := nullif(_envoi->>'motif', '');
    v_texte := nullif(btrim(coalesce(_envoi->>'texte', '')), ''); v_empreinte := nullif(_envoi->>'empreinte', '');
    v_pris := least(coalesce((_envoi->>'pris_le')::timestamptz, now()), now());
  EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow THEN
    RETURN jsonb_build_object('refus', 'Envoi illisible'); END;
  IF v_cle IS NULL OR v_affaire IS NULL THEN RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
  IF v_pris < now() - interval '60 days' THEN RETURN jsonb_build_object('refus', 'Plus de deux mois d''attente : montre-le à ton chef.'); END IF;
  -- L'accès se juge au moment de la prise : la photo du dernier soir part encore le lendemain.
  SELECT * INTO d FROM public.chantier_int_droit(_jeton, v_affaire, v_pris);
  IF d.etat <> 'ouvert' THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('chantier:' || coalesce(d.employe, d.compte)::text, 0));
  v_contenu := md5(jsonb_build_array(v_affaire, v_etape, v_genre, v_moment, v_motif, v_texte, v_empreinte)::text);
  SELECT * INTO x FROM public.chantier_envois e WHERE e.cle = v_cle;
  IF x.id IS NOT NULL THEN
    IF x.contenu = v_contenu AND x.employe_id IS NOT DISTINCT FROM d.employe AND x.compte IS NOT DISTINCT FROM d.compte THEN
      RETURN jsonb_build_object('ok', true, 'rejoue', true, 'id', x.id); END IF;
    RETURN jsonb_build_object('refus', 'Cet envoi ne correspond pas à celui déjà reçu.');
  END IF;
  IF coalesce(v_genre, '') NOT IN ('photo', 'probleme') OR (v_genre = 'photo' AND (v_empreinte IS NULL OR v_motif IS NOT NULL))
    OR (v_genre = 'probleme' AND coalesce(v_motif, '') NOT IN ('manque', 'casse', 'cote', 'acces', 'danger', 'autre'))
    OR (v_moment IS NOT NULL AND v_moment NOT IN ('avant', 'pendant', 'apres')) OR char_length(coalesce(v_texte, '')) > 500
    OR (v_empreinte IS NOT NULL AND v_empreinte !~ '^[0-9a-f]{64}$') THEN RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
  IF v_etape IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.affaire_etapes_logistiques g WHERE g.id = v_etape AND g.affaire_id <> v_affaire) THEN RETURN jsonb_build_object('refus', 'Envoi illisible'); END IF;
    SELECT g.id INTO v_etape FROM public.affaire_etapes_logistiques g WHERE g.id = v_etape;
  END IF;
  -- 60 photos par personne et par jour (et autant de messages sans photo).
  v_debut := (public.heures_int_aujourdhui()::timestamp) AT TIME ZONE 'Europe/Paris';
  IF (SELECT count(*) FROM public.chantier_envois e WHERE e.recu_le >= v_debut AND (e.fichier IS NOT NULL) = (v_empreinte IS NOT NULL)
      AND ((d.employe IS NOT NULL AND e.employe_id = d.employe) OR (d.compte IS NOT NULL AND e.compte = d.compte))) >= 60 THEN
    RETURN jsonb_build_object('refus', CASE WHEN v_empreinte IS NULL THEN '60 messages aujourd''hui : c''est le maximum.' ELSE '60 photos aujourd''hui : c''est le maximum.' END);
  END IF;
  IF _controle THEN RETURN jsonb_build_object('ok', true, 'controle', true, 'affaire_id', v_affaire); END IF;
  IF v_empreinte IS NOT NULL THEN
    IF _fichier IS DISTINCT FROM 'chantier-envois/' || v_affaire::text || '/' || v_cle::text || '-' || left(v_empreinte, 16) || '.jpg'
      OR coalesce(_taille, 0) NOT BETWEEN 1 AND 5242880 OR public.chantier_int_fichier(_fichier) IS NULL THEN
      RETURN jsonb_build_object('refus', 'La photo n''est pas arrivée.'); END IF;
  ELSIF _fichier IS NOT NULL THEN RETURN jsonb_build_object('refus', 'Envoi illisible');
  END IF;
  v_auteur := coalesce((SELECT e.prenom || ' ' || e.nom FROM public.employes e WHERE e.id = d.employe), public.heures_int_nom(d.compte), 'Inconnu');
  INSERT INTO public.chantier_envois (cle, contenu, affaire_id, employe_id, compte, auteur, etape_id, genre, moment, motif, texte, fichier, taille, pris_le)
    VALUES (v_cle, v_contenu, v_affaire, d.employe, d.compte, v_auteur, v_etape, v_genre, v_moment, v_motif, v_texte, _fichier, CASE WHEN _fichier IS NOT NULL THEN _taille END, v_pris)
    RETURNING id INTO v_id;
  -- Un problème prévient le chef de projet et les administrateurs, dans Staffing.
  IF v_genre = 'probleme' THEN
    FOR r IN SELECT DISTINCT u.uid, a.numero, a.nom FROM public.affaires a
        CROSS JOIN LATERAL (SELECT a.chef_projet_id AS uid
          UNION SELECT e.profile_id FROM public.affaire_roles q JOIN public.employes e ON e.id = q.employe_id WHERE q.affaire_id = a.id AND q.role::text = 'responsable_projet'
          UNION SELECT ur.user_id FROM public.user_roles ur WHERE ur.role::text = 'admin' AND ur.status::text <> 'desactive') u
        WHERE a.id = v_affaire AND u.uid IS NOT NULL AND u.uid IS DISTINCT FROM d.compte LOOP
      PERFORM public.create_notification(r.uid, 'mission_probleme'::public.notification_type,
        CASE WHEN v_motif = 'danger' THEN 'DANGER sur ' ELSE 'Problème sur ' END || r.numero || ' ' || r.nom,
        concat_ws(' · ', v_auteur, CASE v_motif WHEN 'manque' THEN 'Il manque quelque chose' WHEN 'casse' THEN 'C''est cassé' WHEN 'cote' THEN 'La cote ne va pas'
          WHEN 'acces' THEN 'L''accès est fermé' WHEN 'danger' THEN 'Un danger' ELSE 'Autre' END, v_texte),
        '/affaires/' || v_affaire::text, jsonb_build_object('chantier_envoi', v_id));
    END LOOP;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END $f$;

-- Le fichier d'un document visible, ou la photo d'un envoi. null : tout refus, sans distinction.
CREATE FUNCTION public.chantier_srv_fichier(_jeton text, _compte uuid, _document uuid, _envoi uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d record; x record; v_affaire uuid; e public.chantier_envois;
BEGIN
  PERFORM public.chantier_int_comme(CASE WHEN _jeton IS NULL THEN _compte END);
  IF _jeton IS NULL AND _compte IS NULL THEN RETURN NULL; END IF;
  IF _document IS NOT NULL THEN
    SELECT q.affaire_id INTO v_affaire FROM public.affaire_documents q WHERE q.id = _document;
    IF v_affaire IS NULL THEN RETURN NULL; END IF;
    SELECT * INTO d FROM public.chantier_int_droit(_jeton, v_affaire);
    IF d.etat <> 'ouvert' THEN RETURN NULL; END IF;
    SELECT * INTO x FROM public.chantier_int_visibles(v_affaire) q WHERE q.id = _document;
    IF x.id IS NULL THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('chemin', x.chemin, 'mime', x.mime, 'nom', x.nom);
  END IF;
  -- Les photos reçues se voient au bureau.
  IF _jeton IS NOT NULL OR _envoi IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO e FROM public.chantier_envois q WHERE q.id = _envoi;
  IF e.id IS NULL OR e.fichier IS NULL OR NOT public.chantier_int_bureau(e.affaire_id) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('chemin', e.fichier, 'mime', 'image/jpeg', 'nom', 'photo.jpg');
END $f$;

-- Les fichiers sans ligne depuis plus de 24 heures : le serveur les efface du stockage.
CREATE FUNCTION public.chantier_srv_orphelins() RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce(array_agg(q.name), '{}') FROM (SELECT o.name FROM storage.objects o WHERE o.bucket_id = 'affaires-photos'
      AND (o.name LIKE 'chantier-envois/%' OR o.name LIKE 'chantier-visibles/%') AND o.created_at < now() - interval '24 hours'
      AND NOT EXISTS (SELECT 1 FROM public.chantier_envois e WHERE e.fichier = o.name)
      AND NOT EXISTS (SELECT 1 FROM public.chantier_documents_visibles v WHERE v.jpeg_chemin = o.name)
      AND NOT EXISTS (SELECT 1 FROM public.affaire_documents d WHERE d.storage_path = o.name)
    ORDER BY o.created_at LIMIT 100) q $f$;

-- 9. Au bureau.
CREATE FUNCTION public.chantier_bureau_ouvert() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.chantier_int_ouvert_bureau() $f$;

-- Les documents visibles d'une affaire, avec le nom et la date de qui les a allumés. null : rien à montrer.
CREATE FUNCTION public.chantier_documents_lire(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT public.chantier_int_bureau(_affaire) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('peut', public.chantier_int_peut_allumer(_affaire), 'visibles',
    coalesce((SELECT jsonb_object_agg(v.id, jsonb_build_object('par', public.heures_int_nom(v.allume_par), 'le', v.allume_le, 'jpeg', v.jpeg))
      FROM public.chantier_int_visibles(_affaire) v), '{}'::jsonb));
END $f$;

CREATE FUNCTION public.chantier_int_allumer(_document uuid, _sans_prix boolean, _jpeg_chemin text, _jpeg_taille integer) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d public.affaire_documents;
BEGIN
  SELECT * INTO d FROM public.affaire_documents x WHERE x.id = _document AND x.deleted_at IS NULL FOR UPDATE;
  IF d.id IS NULL OR NOT public.chantier_int_peut_allumer(d.affaire_id) THEN
    RAISE EXCEPTION 'Réservé au chef de projet, au bureau d''études et aux administrateurs' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.chantier_documents_visibles (document_id, allume_par, sans_prix, fichier, jpeg_chemin, jpeg_taille)
    VALUES (d.id, auth.uid(), coalesce(_sans_prix, false), coalesce(public.chantier_int_fichier(d.storage_path), ''), _jpeg_chemin, _jpeg_taille)
    ON CONFLICT (document_id) DO UPDATE SET allume_par = EXCLUDED.allume_par, allume_le = now(), sans_prix = EXCLUDED.sans_prix,
      fichier = EXCLUDED.fichier, jpeg_chemin = EXCLUDED.jpeg_chemin, jpeg_taille = EXCLUDED.jpeg_taille;
  RETURN public.chantier_documents_lire(d.affaire_id);
END $f$;
CREATE FUNCTION public.chantier_document_allumer(_document uuid, _sans_prix boolean DEFAULT false) RETURNS jsonb
 LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.chantier_int_allumer(_document, _sans_prix, NULL, NULL) $f$;
-- HEIC : le serveur vérifie d'abord (chemin null), range le JPEG, puis allume.
CREATE FUNCTION public.chantier_srv_document_allumer(_compte uuid, _document uuid, _sans_prix boolean, _jpeg_chemin text, _jpeg_taille integer) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d public.affaire_documents;
BEGIN
  PERFORM public.chantier_int_comme(_compte);
  SELECT * INTO d FROM public.affaire_documents x WHERE x.id = _document AND x.deleted_at IS NULL;
  IF _compte IS NULL OR d.id IS NULL OR NOT public.chantier_int_peut_allumer(d.affaire_id) OR NOT public.chantier_int_heic(d.mime_type, d.filename) THEN RETURN NULL; END IF;
  IF _jpeg_chemin IS NULL THEN
    IF NOT public.chantier_int_document_permis(d.id) THEN RAISE EXCEPTION 'Un devis ou une offre fournisseur ne se montre jamais sur le chantier' USING ERRCODE = '42501'; END IF;
    IF d.categorie IS NULL AND NOT coalesce(_sans_prix, false) THEN RAISE EXCEPTION 'Confirmez d''abord qu''il n''y a aucun prix dans ce document' USING ERRCODE = '22023'; END IF;
    RETURN jsonb_build_object('controle', true);
  END IF;
  RETURN public.chantier_int_allumer(_document, _sans_prix, _jpeg_chemin, _jpeg_taille);
END $f$;
CREATE FUNCTION public.chantier_document_eteindre(_document uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_affaire uuid;
BEGIN
  SELECT d.affaire_id INTO v_affaire FROM public.affaire_documents d WHERE d.id = _document;
  IF v_affaire IS NULL OR NOT public.chantier_int_peut_allumer(v_affaire) THEN
    RAISE EXCEPTION 'Réservé au chef de projet, au bureau d''études et aux administrateurs' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.chantier_documents_visibles v WHERE v.document_id = _document;
  RETURN public.chantier_documents_lire(v_affaire);
END $f$;

-- « Reçu du chantier ». null : fermé, ou pas le droit.
CREATE FUNCTION public.chantier_recus(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT public.chantier_int_bureau(_affaire) THEN RETURN NULL; END IF;
  RETURN coalesce((SELECT jsonb_agg(y.j ORDER BY y.traite, y.recu_le DESC) FROM (SELECT e.traite_le IS NOT NULL AS traite, e.recu_le, jsonb_strip_nulls(jsonb_build_object(
      'id', e.id, 'genre', e.genre, 'moment', e.moment, 'motif', e.motif, 'texte', e.texte, 'auteur', e.auteur,
      'etape', CASE WHEN g.id IS NOT NULL THEN jsonb_build_object('type', g.type, 'du', g.date_debut) END,
      'photo', CASE WHEN e.fichier IS NOT NULL THEN true END, 'pris_le', e.pris_le, 'recu_le', e.recu_le,
      'reponse', e.reponse, 'repondu_par', public.heures_int_nom(e.repondu_par), 'repondu_le', e.repondu_le,
      'traite_par', public.heures_int_nom(e.traite_par), 'traite_le', e.traite_le,
      'range', CASE WHEN e.range_document_id IS NOT NULL THEN true END)) j
    FROM public.chantier_envois e LEFT JOIN public.affaire_etapes_logistiques g ON g.id = e.etape_id
    WHERE e.affaire_id = _affaire ORDER BY (e.traite_le IS NOT NULL), e.recu_le DESC LIMIT 200) y), '[]'::jsonb);
END $f$;
CREATE FUNCTION public.chantier_int_envoi_bureau(_envoi uuid) RETURNS public.chantier_envois LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE e public.chantier_envois;
BEGIN
  SELECT * INTO e FROM public.chantier_envois x WHERE x.id = _envoi FOR UPDATE;
  IF e.id IS NULL OR NOT public.chantier_int_bureau(e.affaire_id) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN e;
END $f$;
CREATE FUNCTION public.chantier_envoi_repondre(_envoi uuid, _texte text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE e public.chantier_envois;
BEGIN
  e := public.chantier_int_envoi_bureau(_envoi);
  IF char_length(btrim(coalesce(_texte, ''))) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Réponse vide ou trop longue'; END IF;
  UPDATE public.chantier_envois x SET reponse = btrim(_texte), repondu_par = auth.uid(), repondu_le = now() WHERE x.id = e.id;
  RETURN public.chantier_recus(e.affaire_id);
END $f$;
CREATE FUNCTION public.chantier_envoi_traiter(_envoi uuid, _traite boolean DEFAULT true) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE e public.chantier_envois;
BEGIN
  e := public.chantier_int_envoi_bureau(_envoi);
  UPDATE public.chantier_envois x SET traite_par = CASE WHEN _traite THEN auth.uid() END, traite_le = CASE WHEN _traite THEN now() END WHERE x.id = e.id;
  RETURN public.chantier_recus(e.affaire_id);
END $f$;
-- Ranger une photo : le serveur copie le fichier dans l'affaire ; le compte ajoute le document avec ses droits habituels.
CREATE FUNCTION public.chantier_srv_ranger(_compte uuid, _envoi uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE e public.chantier_envois; g public.affaire_etapes_logistiques; v_categorie text;
BEGIN
  PERFORM public.chantier_int_comme(_compte);
  SELECT * INTO e FROM public.chantier_envois x WHERE x.id = _envoi;
  IF _compte IS NULL OR e.id IS NULL OR e.fichier IS NULL OR e.range_document_id IS NOT NULL OR NOT public.chantier_int_bureau(e.affaire_id) THEN RETURN NULL; END IF;
  SELECT * INTO g FROM public.affaire_etapes_logistiques x WHERE x.id = e.etape_id;
  v_categorie := CASE WHEN e.genre = 'probleme' THEN 'incident'
    WHEN e.moment IS NOT NULL THEN e.moment || CASE WHEN g.type::text = 'demontage' THEN '_demontage' ELSE '_montage' END END;
  RETURN jsonb_build_object('affaire_id', e.affaire_id, 'fichier', e.fichier, 'taille', e.taille, 'categorie', v_categorie,
    'nom', 'Chantier ' || to_char(e.pris_le AT TIME ZONE 'Europe/Paris', 'DD-MM HH24hMI') || ' ' || e.auteur || '.jpg', 'description', e.texte);
END $f$;
CREATE FUNCTION public.chantier_envoi_ranger(_envoi uuid, _document uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE e public.chantier_envois;
BEGIN
  e := public.chantier_int_envoi_bureau(_envoi);
  IF e.range_document_id IS NOT NULL THEN RAISE EXCEPTION 'Cette photo est déjà rangée'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.affaire_documents d WHERE d.id = _document AND d.affaire_id = e.affaire_id AND d.uploaded_by = auth.uid()) THEN
    RAISE EXCEPTION 'Document introuvable'; END IF;
  UPDATE public.chantier_envois x SET range_document_id = _document WHERE x.id = e.id;
  RETURN public.chantier_recus(e.affaire_id);
END $f$;

-- 10. Les droits. Les fonctions internes ne sont appelées par personne directement.
REVOKE ALL ON FUNCTION public.chantier_int_voit_affaire(uuid), public.chantier_int_droit(text, uuid, timestamptz), public.chantier_int_ouvert_bureau(),
  public.chantier_int_bureau(uuid), public.chantier_int_peut_allumer(uuid), public.chantier_int_document_permis(uuid), public.chantier_int_fichier(text),
  public.chantier_int_heic(text, text), public.chantier_int_visibles(uuid), public.chantier_documents_visibles_garde(), public.chantier_document_eteindre_suivi(),
  public.chantier_int_etape_version(uuid), public.chantier_int_peut_valider(uuid), public.chantier_int_page(uuid, uuid, uuid, timestamptz),
  public.chantier_lire(uuid), public.chantier_public_lire(text, uuid), public.chantier_etape_faire(uuid, uuid, text, timestamptz), public.chantier_int_comme(uuid),
  public.chantier_srv_envoi(text, uuid, jsonb, text, integer, boolean), public.chantier_srv_fichier(text, uuid, uuid, uuid), public.chantier_srv_orphelins(),
  public.chantier_bureau_ouvert(), public.chantier_documents_lire(uuid), public.chantier_int_allumer(uuid, boolean, text, integer),
  public.chantier_document_allumer(uuid, boolean), public.chantier_srv_document_allumer(uuid, uuid, boolean, text, integer), public.chantier_document_eteindre(uuid),
  public.chantier_recus(uuid), public.chantier_int_envoi_bureau(uuid), public.chantier_envoi_repondre(uuid, text), public.chantier_envoi_traiter(uuid, boolean),
  public.chantier_srv_ranger(uuid, uuid), public.chantier_envoi_ranger(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chantier_public_lire(text, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chantier_lire(uuid), public.chantier_etape_faire(uuid, uuid, text, timestamptz), public.chantier_bureau_ouvert(),
  public.chantier_documents_lire(uuid), public.chantier_document_allumer(uuid, boolean), public.chantier_document_eteindre(uuid), public.chantier_recus(uuid),
  public.chantier_envoi_repondre(uuid, text), public.chantier_envoi_traiter(uuid, boolean), public.chantier_envoi_ranger(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.chantier_srv_envoi(text, uuid, jsonb, text, integer, boolean), public.chantier_srv_fichier(text, uuid, uuid, uuid),
  public.chantier_srv_orphelins(), public.chantier_srv_document_allumer(uuid, uuid, boolean, text, integer), public.chantier_srv_ranger(uuid, uuid) TO service_role;

-- 11. Le hors ligne dit aussi que « Mon chantier » existe : sans cette proposition, aucun appel de plus.
CREATE OR REPLACE FUNCTION public.hors_ligne_moi() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('ouvert', coalesce((SELECT o.valeur = 'ouvert' FROM public.heures_options o WHERE o.cle = 'hors_ligne'), false)); END IF;
  IF NOT public.heures_int_compte_actif(auth.uid()) THEN RETURN jsonb_build_object('ouvert', false); END IF;
  RETURN jsonb_build_object('ouvert', public.heures_int_hors_ligne(public.heures_int_ma_fiche()))
    || CASE WHEN public.heures_int_hors_ligne(public.heures_int_ma_fiche()) THEN jsonb_build_object('chantier', true) ELSE '{}'::jsonb END;
END $f$;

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
    || jsonb_build_object('hors_ligne', public.heures_int_hors_ligne(a.employe)) || CASE WHEN public.heures_int_hors_ligne(a.employe) THEN jsonb_build_object('fiche', a.employe, 'chantier', true) ELSE '{}'::jsonb END;
END $function$;

-- Retour en arrière : retirer « --RETOUR » au début de chaque ligne ci-dessous et exécuter en une fois.
--RETOUR CREATE OR REPLACE FUNCTION public.hors_ligne_moi() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
--RETOUR BEGIN
--RETOUR   IF auth.uid() IS NULL THEN
--RETOUR     RETURN jsonb_build_object('ouvert', coalesce((SELECT o.valeur = 'ouvert' FROM public.heures_options o WHERE o.cle = 'hors_ligne'), false)); END IF;
--RETOUR   IF NOT public.heures_int_compte_actif(auth.uid()) THEN RETURN jsonb_build_object('ouvert', false); END IF;
--RETOUR   RETURN jsonb_build_object('ouvert', public.heures_int_hors_ligne(public.heures_int_ma_fiche()));
--RETOUR END $f$;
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
--RETOUR   RETURN jsonb_build_object('acces', 'ouvert', 'prenom', (SELECT e.prenom FROM public.employes e WHERE e.id = a.employe), 'semaine', public.heures_int_semaine(a.employe, v_jour))
--RETOUR     || jsonb_build_object('hors_ligne', public.heures_int_hors_ligne(a.employe)) || CASE WHEN public.heures_int_hors_ligne(a.employe) THEN jsonb_build_object('fiche', a.employe) ELSE '{}'::jsonb END;
--RETOUR END $function$;
--RETOUR DROP TRIGGER chantier_documents_visibles_suivi ON public.affaire_documents;
--RETOUR DROP FUNCTION public.chantier_envoi_ranger(uuid, uuid), public.chantier_srv_ranger(uuid, uuid), public.chantier_envoi_traiter(uuid, boolean),
--RETOUR   public.chantier_envoi_repondre(uuid, text), public.chantier_int_envoi_bureau(uuid), public.chantier_recus(uuid), public.chantier_document_eteindre(uuid),
--RETOUR   public.chantier_srv_document_allumer(uuid, uuid, boolean, text, integer), public.chantier_document_allumer(uuid, boolean),
--RETOUR   public.chantier_int_allumer(uuid, boolean, text, integer), public.chantier_documents_lire(uuid), public.chantier_bureau_ouvert(), public.chantier_srv_orphelins(),
--RETOUR   public.chantier_srv_fichier(text, uuid, uuid, uuid), public.chantier_srv_envoi(text, uuid, jsonb, text, integer, boolean), public.chantier_int_comme(uuid),
--RETOUR   public.chantier_etape_faire(uuid, uuid, text, timestamptz), public.chantier_public_lire(text, uuid), public.chantier_lire(uuid),
--RETOUR   public.chantier_int_page(uuid, uuid, uuid, timestamptz), public.chantier_int_peut_valider(uuid), public.chantier_int_etape_version(uuid);
--RETOUR DROP TABLE public.chantier_etapes_faites, public.chantier_envois, public.chantier_documents_visibles;
--RETOUR DROP FUNCTION public.chantier_document_eteindre_suivi(), public.chantier_documents_visibles_garde(), public.chantier_int_visibles(uuid), public.chantier_int_heic(text, text),
--RETOUR   public.chantier_int_fichier(text), public.chantier_int_document_permis(uuid), public.chantier_int_peut_allumer(uuid), public.chantier_int_bureau(uuid),
--RETOUR   public.chantier_int_ouvert_bureau(), public.chantier_int_droit(text, uuid, timestamptz), public.chantier_int_voit_affaire(uuid);
