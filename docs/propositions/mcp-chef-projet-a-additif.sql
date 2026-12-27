-- PROPOSITION — NON APPLIQUÉE
-- Connecteur Claude, lot « chef de projet » et socle « collègues IA » (version 2.15.0).
-- PARTIE A — UNIQUEMENT DES AJOUTS : 6 tables, leurs index, politiques et déclencheurs, fonctions nouvelles, 1 drapeau éteint.
-- Aucune fonction existante redéfinie, aucune table existante modifiée, aucune ligne existante touchée.
-- Peut s'appliquer seule : les lectures du connecteur et l'écran « Collègues IA » fonctionnent alors ; les écritures du connecteur attendent la partie B.

-- ------------------------------------------------------------------ A0. Drapeau (créé éteint) et témoins

INSERT INTO public.feature_flags (flag_key, description, enabled_globally)
VALUES ('agents_ia_v1', 'Collègues IA : dépôt de travaux et décisions. Éteint : ni dépôt ni décision.', false)
ON CONFLICT (flag_key) DO NOTHING;

-- Témoin des lectures : présent dès que la partie A est appliquée.
CREATE FUNCTION public.chef_projet_lectures_pretes() RETURNS boolean
LANGUAGE sql STABLE SET search_path TO '' AS $function$ SELECT true $function$;

-- Témoin des écritures : vrai seulement quand la partie B a ouvert les nouveaux outils.
CREATE FUNCTION public.mcp_chef_projet_pret() RETURNS boolean
LANGUAGE sql STABLE SET search_path TO '' AS $function$
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid = 'public.mcp_assert_write(text)'::regprocedure AND p.prosrc LIKE '%travail_ia_decider%');
$function$;

-- ------------------------------------------------------------------ A1. Avancement à l'atelier (lecture)

-- Mêmes droits que la lecture d'atelier existante. Heures PRÉVUES seulement (heures par unité × quantité) :
-- jamais de coût, de taux, d'heure saisie ni de nom de personne. Groupes et pièces supprimées exclus.
CREATE FUNCTION public.fabrication_avancement_lire(_affaire uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
BEGIN
  PERFORM public.fabrication_assert(_affaire, 'lire');
  RETURN jsonb_build_object(
    'metiers', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.metier_id) FROM (
      SELECT m.metier_id,
        sum(p.quantite) AS pieces_concernees,
        coalesce(sum(p.quantite) FILTER (WHERE m.statut = 'termine'), 0) AS pieces_terminees,
        coalesce(sum(p.quantite) FILTER (WHERE m.statut <> 'termine'), 0) AS pieces_a_faire,
        coalesce(sum(h.heures_unite * p.quantite), 0) AS heures_prevues,
        coalesce(sum(h.heures_unite * p.quantite) FILTER (WHERE m.statut = 'termine'), 0) AS heures_prevues_terminees,
        (max(m.termine_le) FILTER (WHERE m.statut = 'termine') AT TIME ZONE 'Europe/Paris')::date AS derniere_validation
      FROM public.fabrication_pieces p
      JOIN public.fabrication_piece_metiers m ON m.piece_id = p.id AND m.actif
      LEFT JOIN public.fabrication_piece_heures h ON h.piece_id = m.piece_id AND h.metier_id = m.metier_id
      WHERE p.affaire_id = _affaire AND p.supprime_le IS NULL AND NOT p.est_groupe
      GROUP BY m.metier_id) x), '[]'::jsonb),
    'signalements', coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'piece_id', p.id, 'piece_code', p.code, 'piece_nom', p.nom,
        'motif', s.motif, 'note', s.note, 'date', (s.cree_le AT TIME ZONE 'Europe/Paris')::date) ORDER BY s.cree_le, s.id)
      FROM public.fabrication_signalements s JOIN public.fabrication_pieces p ON p.id = s.piece_id
      WHERE s.affaire_id = _affaire AND s.traite_le IS NULL AND p.supprime_le IS NULL), '[]'::jsonb));
END $function$;

-- ------------------------------------------------------------------ A2. Suivi partagé d'un chantier

CREATE TABLE public.chantier_suivis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affaire_id uuid REFERENCES public.affaires(id) ON DELETE CASCADE,
  sujet text NOT NULL CHECK (sujet IN ('retro','plans','achats','acces','montage','demandes','lance','atelier','heures','soustraitance','organisateur','delais')),
  -- 90 000 caractères au plus ; la limite en octets garde chaque sujet lisible en une réponse.
  contenu jsonb NOT NULL CHECK (jsonb_typeof(contenu) = 'object' AND length(contenu::text) <= 90000 AND octet_length(contenu::text) <= 180000),
  revision integer NOT NULL CHECK (revision >= 1),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  modifie_par uuid NOT NULL,
  -- 'delais' est la seule ligne sans affaire ; NULLS NOT DISTINCT garantit qu'il n'y en a qu'une.
  CONSTRAINT chantier_suivis_delais_sans_affaire CHECK ((sujet = 'delais') = (affaire_id IS NULL)),
  CONSTRAINT chantier_suivis_affaire_sujet_unique UNIQUE NULLS NOT DISTINCT (affaire_id, sujet)
);

-- Sans clé étrangère : l'historique reste, même si l'affaire ou le suivi disparaît (il devient alors illisible).
CREATE TABLE public.chantier_suivis_historique (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  suivi_id uuid NOT NULL,
  affaire_id uuid,
  sujet text NOT NULL,
  revision integer NOT NULL,
  contenu jsonb NOT NULL,
  modifie_le timestamptz NOT NULL,
  modifie_par uuid NOT NULL,
  CONSTRAINT chantier_suivis_historique_revision_unique UNIQUE (suivi_id, revision)
);

REVOKE ALL ON TABLE public.chantier_suivis, public.chantier_suivis_historique FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.chantier_suivis, public.chantier_suivis_historique TO authenticated;
GRANT ALL ON TABLE public.chantier_suivis, public.chantier_suivis_historique TO service_role;
ALTER TABLE public.chantier_suivis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chantier_suivis_historique ENABLE ROW LEVEL SECURITY;

-- Lecture à qui voit l'affaire (ses propres droits sur les affaires s'appliquent) ; la ligne « delais » avec la section Affaires.
CREATE POLICY chantier_suivis_lire ON public.chantier_suivis FOR SELECT TO authenticated USING (
  CASE WHEN affaire_id IS NULL THEN (SELECT public.current_user_has_capability('section.affaires'))
       ELSE EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = chantier_suivis.affaire_id) END);
-- Les 50 dernières révisions d'un suivi visible.
CREATE POLICY chantier_suivis_historique_lire ON public.chantier_suivis_historique FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.chantier_suivis s WHERE s.id = chantier_suivis_historique.suivi_id AND chantier_suivis_historique.revision > s.revision - 50));

CREATE FUNCTION public.chantier_suivis_historique_immuable() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $function$
BEGIN RAISE EXCEPTION 'Historique du suivi : ajout seulement'; END $function$;
CREATE TRIGGER chantier_suivis_historique_sans_effacement BEFORE UPDATE OR DELETE ON public.chantier_suivis_historique
  FOR EACH ROW EXECUTE FUNCTION public.chantier_suivis_historique_immuable();
CREATE TRIGGER chantier_suivis_historique_sans_truncate BEFORE TRUNCATE ON public.chantier_suivis_historique
  FOR EACH STATEMENT EXECUTE FUNCTION public.chantier_suivis_historique_immuable();

-- Refus des montants : clé commençant par prix, montant, taux, cout ou tarif (mots d'une clé composée compris), texte avec € / EUR / euro(s), ou nombre suivi de HT / TTC.
CREATE FUNCTION public.suivi_contenu_refus(_j jsonb) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $function$
DECLARE k text; v jsonb; r text; t text;
BEGIN
  IF jsonb_typeof(_j) = 'object' THEN
    FOR k, v IN SELECT e.key, e.value FROM jsonb_each(_j) e LOOP
      t := translate(lower(regexp_replace(regexp_replace(k, '([a-z0-9])([A-Z])', '\1 \2', 'g'), '[^[:alpha:]]+', ' ', 'g')), 'àâäçéèêëîïôöûùü', 'aaaceeeeiioouuu');
      IF t ~ '(^| )(prix|montant|taux|cout|tarif)' THEN RETURN 'clé interdite « ' || left(k, 60) || ' »'; END IF;
      r := public.suivi_contenu_refus(to_jsonb(k));
      IF r IS NULL THEN r := public.suivi_contenu_refus(v); END IF;
      IF r IS NOT NULL THEN RETURN r; END IF;
    END LOOP;
  ELSIF jsonb_typeof(_j) = 'array' THEN
    FOR v IN SELECT e.value FROM jsonb_array_elements(_j) e LOOP
      r := public.suivi_contenu_refus(v);
      IF r IS NOT NULL THEN RETURN r; END IF;
    END LOOP;
  ELSIF jsonb_typeof(_j) = 'string' THEN
    t := _j #>> '{}';
    IF strpos(t, '€') > 0 OR t ~* '(^|[^[:alpha:]])(eur|euros?)($|[^[:alpha:]])' THEN RETURN 'texte contenant « € » ou « EUR »'; END IF;
    IF t ~* '[0-9][\s\u00a0\u202f]*([km][\s\u00a0\u202f]*)?(h\.?t|t\.?t\.?c)($|[^[:alpha:]])' THEN RETURN 'nombre suivi de « HT » ou « TTC »'; END IF;
  END IF;
  RETURN NULL;
END $function$;

-- Qui écrit le suivi : section Affaires (périmètre global), ou chef de projet / chargé d'affaires de CETTE affaire. Jamais un écran d'atelier.
CREATE FUNCTION public.chantier_suivi_droit(_affaire uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT auth.uid() IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = auth.uid() AND u.role::text = 'ecran_atelier')
    AND CASE WHEN _affaire IS NULL
      THEN public.user_has_cap('section.affaires') AND public.user_cap_scope('section.affaires') = 'all'
      ELSE EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND a.archived_at IS NULL) AND (
        (public.user_has_cap('section.affaires') AND public.user_cap_scope('section.affaires') = 'all')
        OR EXISTS (SELECT 1 FROM public.affaire_roles r JOIN public.employes e ON e.id = r.employe_id
          WHERE r.affaire_id = _affaire AND r.role::text IN ('responsable_projet', 'charge_affaires') AND e.profile_id = auth.uid() AND e.actif))
      END;
$function$;

CREATE FUNCTION public.chantier_suivi_etat(_affaire uuid, _sujet text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE s public.chantier_suivis;
BEGIN
  IF NOT public.chantier_suivi_droit(_affaire) THEN RAISE EXCEPTION 'Suivi : écriture refusée sur cette affaire' USING ERRCODE = '42501'; END IF;
  SELECT * INTO s FROM public.chantier_suivis WHERE affaire_id IS NOT DISTINCT FROM _affaire AND sujet = _sujet;
  RETURN jsonb_build_object('revision', coalesce(s.revision, 0), 'modifie_le', s.modifie_le, 'contenu', s.contenu);
END $function$;

CREATE FUNCTION public.chantier_suivi_enregistrer(_affaire uuid, _sujet text, _contenu jsonb, _revision_attendue integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE s public.chantier_suivis; refus text; maintenant timestamptz := clock_timestamp();
BEGIN
  PERFORM public.mcp_assert_legacy_oauth_write('chantier_suivi_enregistrer');
  IF NOT public.chantier_suivi_droit(_affaire) THEN RAISE EXCEPTION 'Suivi : écriture refusée sur cette affaire' USING ERRCODE = '42501'; END IF;
  IF (_sujet = 'delais') IS DISTINCT FROM (_affaire IS NULL) THEN RAISE EXCEPTION '« delais » est le seul sujet sans affaire'; END IF;
  IF _contenu IS NULL OR jsonb_typeof(_contenu) <> 'object' THEN RAISE EXCEPTION 'Contenu : un objet est attendu'; END IF;
  IF length(_contenu::text) > 90000 OR octet_length(_contenu::text) > 180000 THEN RAISE EXCEPTION 'Contenu trop long (90 000 caractères au plus)'; END IF;
  refus := public.suivi_contenu_refus(_contenu);
  IF refus IS NOT NULL THEN RAISE EXCEPTION 'Aucun montant dans le suivi : %', refus; END IF;
  -- Verrou par affaire et sujet : deux écritures simultanées ne peuvent pas passer toutes les deux.
  PERFORM pg_advisory_xact_lock(hashtextextended('suivi:' || coalesce(_affaire::text, '-') || ':' || _sujet, 0));
  SELECT * INTO s FROM public.chantier_suivis WHERE affaire_id IS NOT DISTINCT FROM _affaire AND sujet = _sujet FOR UPDATE;
  IF coalesce(s.revision, 0) IS DISTINCT FROM _revision_attendue THEN
    RAISE EXCEPTION 'Modifié entre-temps : la révision actuelle est %', coalesce(s.revision, 0); END IF;
  IF s.id IS NULL THEN
    INSERT INTO public.chantier_suivis (affaire_id, sujet, contenu, revision, modifie_le, modifie_par)
    VALUES (_affaire, _sujet, _contenu, 1, maintenant, auth.uid()) RETURNING * INTO s;
  ELSE
    UPDATE public.chantier_suivis SET contenu = _contenu, revision = s.revision + 1, modifie_le = maintenant, modifie_par = auth.uid()
    WHERE id = s.id RETURNING * INTO s;
  END IF;
  INSERT INTO public.chantier_suivis_historique (suivi_id, affaire_id, sujet, revision, contenu, modifie_le, modifie_par)
  VALUES (s.id, s.affaire_id, s.sujet, s.revision, s.contenu, s.modifie_le, s.modifie_par);
  RETURN jsonb_build_object('id', s.id, 'sujet', s.sujet, 'revision', s.revision, 'modifie_le', s.modifie_le);
END $function$;

-- ------------------------------------------------------------------ A3. Socle « collègues IA » : tables

CREATE TABLE public.agents_ia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z_]+$' AND length(code) BETWEEN 2 AND 40),
  nom text NOT NULL CHECK (length(btrim(nom)) BETWEEN 1 AND 80),
  metier text NOT NULL DEFAULT '' CHECK (length(metier) <= 80),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  responsable_id uuid,
  statut text NOT NULL DEFAULT 'projet' CHECK (statut IN ('projet', 'en_service', 'suspendu')),
  compte_user_id uuid UNIQUE,
  adresse_mail text CHECK (adresse_mail IS NULL OR (length(adresse_mail) <= 200 AND adresse_mail ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')),
  cree_le timestamptz NOT NULL DEFAULT now(),
  cree_par uuid,
  modifie_le timestamptz NOT NULL DEFAULT now(),
  modifie_par uuid,
  CONSTRAINT agents_ia_responsable_en_service CHECK (statut <> 'en_service' OR responsable_id IS NOT NULL),
  CONSTRAINT agents_ia_responsable_distinct CHECK (compte_user_id IS NULL OR compte_user_id IS DISTINCT FROM responsable_id)
);

CREATE TABLE public.agents_ia_taches (
  agent_id uuid NOT NULL REFERENCES public.agents_ia(id),
  tache text NOT NULL CHECK (tache = btrim(tache) AND length(tache) BETWEEN 2 AND 80),
  niveau smallint NOT NULL DEFAULT 1 CHECK (niveau BETWEEN 0 AND 3),
  plafond_jour integer NOT NULL DEFAULT 20 CHECK (plafond_jour BETWEEN 0 AND 500),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  modifie_par uuid,
  CONSTRAINT agents_ia_taches_unique UNIQUE (agent_id, tache),
  -- « Fait seul » : liste fermée.
  CONSTRAINT agents_ia_taches_seul CHECK (niveau < 3 OR tache IN ('trier_demandes', 'relever_confirmations', 'rappeler_echeances', 'mettre_a_jour_suivi'))
);

-- affaire_id sans clé étrangère : la trace d'un travail ne doit ni bloquer ni suivre la suppression d'une opportunité.
CREATE TABLE public.agents_ia_travaux (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.agents_ia(id),
  affaire_id uuid,
  tache text NOT NULL,
  titre text NOT NULL CHECK (length(btrim(titre)) BETWEEN 1 AND 200),
  resume text NOT NULL CHECK (length(resume) <= 2000),
  contenu jsonb NOT NULL CHECK (jsonb_typeof(contenu) = 'object' AND length(contenu::text) <= 60000),
  actions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (CASE WHEN jsonb_typeof(actions) = 'array' THEN jsonb_array_length(actions) <= 20 AND length(actions::text) <= 60000 ELSE false END),
  statut text NOT NULL DEFAULT 'a_valider' CHECK (statut IN ('a_valider', 'accepte', 'corrige', 'refuse', 'expire')),
  prepare_par uuid NOT NULL,
  prepare_le timestamptz NOT NULL DEFAULT now(),
  expire_le timestamptz NOT NULL DEFAULT now() + interval '14 days',
  decide_par uuid,
  decide_le timestamptz,
  motif text CHECK (motif IS NULL OR length(motif) <= 1000),
  CONSTRAINT agents_ia_travaux_refus_motive CHECK (statut <> 'refuse' OR length(btrim(coalesce(motif, ''))) >= 3)
);
CREATE INDEX agents_ia_travaux_agent_idx ON public.agents_ia_travaux (agent_id, tache, prepare_le DESC);
CREATE INDEX agents_ia_travaux_affaire_idx ON public.agents_ia_travaux (affaire_id);
CREATE INDEX agents_ia_travaux_statut_idx ON public.agents_ia_travaux (statut, prepare_le DESC);

-- Trace des réglages, ajout seulement. agent_id vide : « Tout suspendre », qui concerne tous les agents.
CREATE TABLE public.agents_ia_journal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid REFERENCES public.agents_ia(id),
  evenement text NOT NULL CHECK (evenement IN ('cree', 'modifie', 'statut', 'niveau', 'tout_suspendre')),
  avant jsonb,
  apres jsonb,
  fait_par uuid NOT NULL,
  fait_le timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT agents_ia_journal_agent CHECK ((evenement = 'tout_suspendre') = (agent_id IS NULL))
);
CREATE INDEX agents_ia_journal_agent_idx ON public.agents_ia_journal (agent_id, fait_le DESC);

REVOKE ALL ON TABLE public.agents_ia, public.agents_ia_taches, public.agents_ia_travaux, public.agents_ia_journal FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.agents_ia, public.agents_ia_taches, public.agents_ia_travaux, public.agents_ia_journal TO authenticated;
GRANT ALL ON TABLE public.agents_ia, public.agents_ia_taches, public.agents_ia_travaux, public.agents_ia_journal TO service_role;
ALTER TABLE public.agents_ia ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agents_ia_taches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agents_ia_travaux ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agents_ia_journal ENABLE ROW LEVEL SECURITY;

-- Agents et niveaux : tout compte connecté ayant un rôle non désactivé.
CREATE POLICY agents_ia_lire ON public.agents_ia FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (SELECT auth.uid()) AND ur.status IS DISTINCT FROM 'desactive'));
CREATE POLICY agents_ia_taches_lire ON public.agents_ia_taches FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (SELECT auth.uid()) AND ur.status IS DISTINCT FROM 'desactive'));
-- Travaux : à qui voit l'affaire ; sans affaire, aux administrateurs.
CREATE POLICY agents_ia_travaux_lire ON public.agents_ia_travaux FOR SELECT TO authenticated USING (
  CASE WHEN affaire_id IS NULL THEN (SELECT public.is_admin())
       ELSE EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = agents_ia_travaux.affaire_id) END);
CREATE POLICY agents_ia_journal_lire ON public.agents_ia_journal FOR SELECT TO authenticated USING ((SELECT public.is_admin()));

-- ------------------------------------------------------------------ A4. Socle « collègues IA » : règles en base

CREATE FUNCTION public.agents_ia_actifs() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
  -- Activation globale seulement : un ciblage par rôle ou par personne ne suffit pas.
  SELECT coalesce((SELECT f.enabled_globally FROM public.feature_flags f WHERE f.flag_key = 'agents_ia_v1'), false);
$function$;

CREATE FUNCTION public.agents_ia_compte_agent() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
  SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.agents_ia a WHERE a.compte_user_id = auth.uid());
$function$;

-- Créer un agent, le mettre en service, le suspendre, changer ses niveaux : un administrateur, en personne, depuis l'application.
CREATE FUNCTION public.agents_ia_assert_admin() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR public.agents_ia_compte_agent() OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Réservé à un administrateur, en personne, depuis l''application' USING ERRCODE = '42501'; END IF;
END $function$;

CREATE FUNCTION public.agents_ia_sans_suppression() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $function$
BEGIN RAISE EXCEPTION 'Collègues IA : aucune suppression'; END $function$;

CREATE FUNCTION public.agents_ia_journal_immuable() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $function$
BEGIN RAISE EXCEPTION 'Journal des collègues IA : ajout seulement'; END $function$;

CREATE FUNCTION public.agents_ia_reglage_garde() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  -- Sans personne connectée (maintenance de la base) : pas de contrôle d'identité.
  IF auth.uid() IS NOT NULL THEN PERFORM public.agents_ia_assert_admin(); END IF;
  IF TG_TABLE_NAME = 'agents_ia' THEN
    IF NEW.responsable_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.agents_ia a WHERE a.compte_user_id = NEW.responsable_id) THEN
      RAISE EXCEPTION 'Le responsable doit être une personne, pas un compte d''agent'; END IF;
    IF NEW.compte_user_id IS NOT NULL AND (public.has_role(NEW.compte_user_id, 'admin'::public.app_role)
        OR EXISTS (SELECT 1 FROM public.agents_ia a WHERE a.responsable_id = NEW.compte_user_id)) THEN
      RAISE EXCEPTION 'Un compte d''agent n''est ni administrateur ni responsable d''un agent'; END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE FUNCTION public.agents_ia_travaux_garde() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.statut <> 'a_valider' OR NEW.decide_par IS NOT NULL OR NEW.decide_le IS NOT NULL THEN RAISE EXCEPTION 'Un travail se dépose à valider'; END IF;
    IF NOT public.agents_ia_actifs() THEN RAISE EXCEPTION 'Les collègues IA sont désactivés : aucun dépôt'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.agents_ia a WHERE a.id = NEW.agent_id AND a.statut = 'en_service') THEN RAISE EXCEPTION 'Cet agent n''est pas en service'; END IF;
    RETURN NEW;
  END IF;
  IF OLD.statut <> 'a_valider' THEN RAISE EXCEPTION 'Travail déjà décidé : la trace ne se modifie pas'; END IF;
  IF (to_jsonb(NEW) - ARRAY['statut', 'decide_par', 'decide_le', 'motif']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['statut', 'decide_par', 'decide_le', 'motif']) THEN
    RAISE EXCEPTION 'Seule la décision s''ajoute à un travail'; END IF;
  IF NEW.statut = 'expire' THEN
    IF NEW.expire_le > now() OR NEW.decide_par IS NOT NULL THEN RAISE EXCEPTION 'Travail pas encore expiré'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.statut NOT IN ('accepte', 'corrige', 'refuse') THEN RAISE EXCEPTION 'Décision inconnue'; END IF;
  IF public.agents_ia_compte_agent() THEN RAISE EXCEPTION 'Un compte d''agent ne décide jamais d''un travail' USING ERRCODE = '42501'; END IF;
  IF auth.uid() IS NULL OR NEW.decide_par IS DISTINCT FROM auth.uid() OR NEW.decide_le IS NULL THEN RAISE EXCEPTION 'Une décision porte le nom de la personne qui la prend'; END IF;
  IF NOT public.agents_ia_actifs() THEN RAISE EXCEPTION 'Les collègues IA sont désactivés : aucune décision'; END IF;
  RETURN NEW;
END $function$;

CREATE TRIGGER agents_ia_garde BEFORE INSERT OR UPDATE ON public.agents_ia FOR EACH ROW EXECUTE FUNCTION public.agents_ia_reglage_garde();
CREATE TRIGGER agents_ia_taches_garde BEFORE INSERT OR UPDATE ON public.agents_ia_taches FOR EACH ROW EXECUTE FUNCTION public.agents_ia_reglage_garde();
CREATE TRIGGER agents_ia_travaux_garde BEFORE INSERT OR UPDATE ON public.agents_ia_travaux FOR EACH ROW EXECUTE FUNCTION public.agents_ia_travaux_garde();
CREATE TRIGGER agents_ia_sans_effacement BEFORE DELETE ON public.agents_ia FOR EACH ROW EXECUTE FUNCTION public.agents_ia_sans_suppression();
CREATE TRIGGER agents_ia_taches_sans_effacement BEFORE DELETE ON public.agents_ia_taches FOR EACH ROW EXECUTE FUNCTION public.agents_ia_sans_suppression();
CREATE TRIGGER agents_ia_travaux_sans_effacement BEFORE DELETE ON public.agents_ia_travaux FOR EACH ROW EXECUTE FUNCTION public.agents_ia_sans_suppression();
CREATE TRIGGER agents_ia_sans_truncate BEFORE TRUNCATE ON public.agents_ia FOR EACH STATEMENT EXECUTE FUNCTION public.agents_ia_sans_suppression();
CREATE TRIGGER agents_ia_taches_sans_truncate BEFORE TRUNCATE ON public.agents_ia_taches FOR EACH STATEMENT EXECUTE FUNCTION public.agents_ia_sans_suppression();
CREATE TRIGGER agents_ia_travaux_sans_truncate BEFORE TRUNCATE ON public.agents_ia_travaux FOR EACH STATEMENT EXECUTE FUNCTION public.agents_ia_sans_suppression();
CREATE TRIGGER agents_ia_journal_sans_effacement BEFORE UPDATE OR DELETE ON public.agents_ia_journal FOR EACH ROW EXECUTE FUNCTION public.agents_ia_journal_immuable();
CREATE TRIGGER agents_ia_journal_sans_truncate BEFORE TRUNCATE ON public.agents_ia_journal FOR EACH STATEMENT EXECUTE FUNCTION public.agents_ia_journal_immuable();

-- ------------------------------------------------------------------ A5. Socle « collègues IA » : réglages (écran Paramètres)

CREATE FUNCTION public.agent_ia_enregistrer(_id uuid, _code text, _nom text, _metier text, _description text, _responsable_id uuid, _adresse_mail text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_id uuid; v_avant jsonb; v_apres jsonb;
BEGIN
  PERFORM public.agents_ia_assert_admin();
  IF _responsable_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = _responsable_id AND ur.status IS DISTINCT FROM 'desactive') THEN
    RAISE EXCEPTION 'Responsable inconnu ou désactivé'; END IF;
  IF _id IS NULL THEN
    INSERT INTO public.agents_ia (code, nom, metier, description, responsable_id, adresse_mail, cree_par, modifie_par)
    VALUES (btrim(_code), btrim(_nom), btrim(coalesce(_metier, '')), btrim(coalesce(_description, '')), _responsable_id, nullif(btrim(coalesce(_adresse_mail, '')), ''), auth.uid(), auth.uid())
    RETURNING id INTO v_id;
  ELSE
    SELECT jsonb_build_object('code', x.code, 'nom', x.nom, 'metier', x.metier, 'description', x.description, 'responsable_id', x.responsable_id, 'adresse_mail', x.adresse_mail)
    INTO v_avant FROM public.agents_ia x WHERE x.id = _id FOR UPDATE;
    UPDATE public.agents_ia SET nom = btrim(_nom), metier = btrim(coalesce(_metier, '')), description = btrim(coalesce(_description, '')),
      responsable_id = _responsable_id, adresse_mail = nullif(btrim(coalesce(_adresse_mail, '')), ''), modifie_le = now(), modifie_par = auth.uid()
    WHERE id = _id AND code = btrim(_code) RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Agent introuvable (le code ne se change pas)'; END IF;
  END IF;
  SELECT jsonb_build_object('code', x.code, 'nom', x.nom, 'metier', x.metier, 'description', x.description, 'responsable_id', x.responsable_id, 'adresse_mail', x.adresse_mail)
  INTO v_apres FROM public.agents_ia x WHERE x.id = v_id;
  IF v_avant IS DISTINCT FROM v_apres THEN
    INSERT INTO public.agents_ia_journal (agent_id, evenement, avant, apres, fait_par)
    VALUES (v_id, CASE WHEN _id IS NULL THEN 'cree' ELSE 'modifie' END, v_avant, v_apres, auth.uid());
  END IF;
  RETURN v_id;
END $function$;

CREATE FUNCTION public.agent_ia_statut(_id uuid, _statut text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE a public.agents_ia;
BEGIN
  PERFORM public.agents_ia_assert_admin();
  SELECT * INTO a FROM public.agents_ia WHERE id = _id FOR UPDATE;
  IF a.id IS NULL THEN RAISE EXCEPTION 'Agent introuvable'; END IF;
  IF _statut = 'en_service' AND a.responsable_id IS NULL THEN RAISE EXCEPTION 'Choisir d''abord la personne qui en répond'; END IF;
  UPDATE public.agents_ia SET statut = _statut, modifie_le = now(), modifie_par = auth.uid() WHERE id = _id;
  IF a.statut IS DISTINCT FROM _statut THEN
    INSERT INTO public.agents_ia_journal (agent_id, evenement, avant, apres, fait_par)
    VALUES (_id, 'statut', jsonb_build_object('statut', a.statut), jsonb_build_object('statut', _statut), auth.uid());
  END IF;
END $function$;

CREATE FUNCTION public.agent_ia_tache_regler(_agent uuid, _tache text, _niveau integer, _plafond integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_avant jsonb; v_apres jsonb;
BEGIN
  PERFORM public.agents_ia_assert_admin();
  IF NOT EXISTS (SELECT 1 FROM public.agents_ia WHERE id = _agent) THEN RAISE EXCEPTION 'Agent introuvable'; END IF;
  IF _niveau = 3 AND btrim(_tache) NOT IN ('trier_demandes', 'relever_confirmations', 'rappeler_echeances', 'mettre_a_jour_suivi') THEN
    RAISE EXCEPTION 'Cette tâche ne peut pas être faite sans accord d''une personne'; END IF;
  SELECT jsonb_build_object('tache', t.tache, 'niveau', t.niveau, 'plafond_jour', t.plafond_jour)
  INTO v_avant FROM public.agents_ia_taches t WHERE t.agent_id = _agent AND t.tache = btrim(_tache) FOR UPDATE;
  INSERT INTO public.agents_ia_taches (agent_id, tache, niveau, plafond_jour, modifie_par)
  VALUES (_agent, btrim(_tache), _niveau, _plafond, auth.uid())
  ON CONFLICT (agent_id, tache) DO UPDATE SET niveau = excluded.niveau, plafond_jour = excluded.plafond_jour, modifie_le = now(), modifie_par = auth.uid();
  v_apres := jsonb_build_object('tache', btrim(_tache), 'niveau', _niveau, 'plafond_jour', _plafond);
  IF v_avant IS DISTINCT FROM v_apres THEN
    INSERT INTO public.agents_ia_journal (agent_id, evenement, avant, apres, fait_par)
    VALUES (_agent, 'niveau', v_avant, v_apres, auth.uid());
  END IF;
END $function$;

-- « Tout suspendre » : coupe le drapeau (et tout ciblage). Aucun agent ni travail modifié.
CREATE FUNCTION public.agents_ia_tout_suspendre() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_avant jsonb;
BEGIN
  PERFORM public.agents_ia_assert_admin();
  SELECT jsonb_build_object('allume', f.enabled_globally, 'personnes_ciblees', to_jsonb(f.enabled_for_user_ids), 'roles_cibles', to_jsonb(f.enabled_for_roles))
  INTO v_avant FROM public.feature_flags f WHERE f.flag_key = 'agents_ia_v1' FOR UPDATE;
  UPDATE public.feature_flags SET enabled_globally = false, enabled_for_user_ids = '{}', enabled_for_roles = '{}' WHERE flag_key = 'agents_ia_v1';
  INSERT INTO public.agents_ia_journal (agent_id, evenement, avant, apres, fait_par)
  VALUES (NULL, 'tout_suspendre', v_avant, jsonb_build_object('allume', false, 'personnes_ciblees', '[]'::jsonb, 'roles_cibles', '[]'::jsonb), auth.uid());
END $function$;

-- ------------------------------------------------------------------ A6. Socle « collègues IA » : dépôt et décision

-- Visibilité d'une affaire pour les écritures (les fonctions à droits élevés ne passent pas par les politiques) : jamais plus large qu'elles.
CREATE FUNCTION public.agents_ia_voit_affaire(_affaire uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND (
    public.user_cap_scope('section.affaires') = 'all'
    OR (public.user_cap_scope('section.affaires') = 'own' AND a.charge_affaires_id = auth.uid())
    OR public.user_has_affaire_access(a.id)
    OR (a.phase = 'opportunite' AND public.current_user_has_capability('section.pipeline_opportunites'))
    OR public.chantier_suivi_droit(a.id)));
$function$;

-- Qui dépose : le compte de l'agent pour lui-même ; une personne : son responsable, un administrateur ou un compte autorisé à écrire par Claude.
CREATE FUNCTION public.agents_ia_peut_deposer(_agent uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT auth.uid() IS NOT NULL AND CASE WHEN public.agents_ia_compte_agent()
    THEN EXISTS (SELECT 1 FROM public.agents_ia a WHERE a.id = _agent AND a.compte_user_id = auth.uid())
    ELSE public.is_admin() OR public.user_has_cap('api.mcp.write') OR EXISTS (SELECT 1 FROM public.agents_ia a WHERE a.id = _agent AND a.responsable_id = auth.uid()) END;
$function$;

CREATE FUNCTION public.travail_ia_depot_etat(_agent text, _tache text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE a public.agents_ia; t public.agents_ia_taches;
BEGIN
  SELECT * INTO a FROM public.agents_ia WHERE code = _agent;
  IF a.id IS NULL THEN RAISE EXCEPTION 'Agent inconnu'; END IF;
  IF NOT public.agents_ia_peut_deposer(a.id) THEN RAISE EXCEPTION 'Dépôt refusé pour ce compte' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agents_ia_taches WHERE agent_id = a.id AND tache = btrim(_tache);
  RETURN jsonb_build_object('actifs', public.agents_ia_actifs(), 'nom', a.nom, 'statut', a.statut, 'niveau', t.niveau, 'plafond', t.plafond_jour,
    'deposes_aujourdhui', (SELECT count(*) FROM public.agents_ia_travaux w WHERE w.agent_id = a.id AND w.tache = btrim(_tache)
      AND w.prepare_le >= (date_trunc('day', now() AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'Europe/Paris')));
END $function$;

CREATE FUNCTION public.travail_ia_deposer(_agent text, _affaire uuid, _tache text, _titre text, _resume text, _contenu jsonb, _actions jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE a public.agents_ia; t public.agents_ia_taches; e jsonb; w public.agents_ia_travaux; n integer; liste jsonb := coalesce(_actions, '[]'::jsonb); refus text;
BEGIN
  PERFORM public.mcp_assert_legacy_oauth_write('travail_ia_deposer');
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur connecté requis' USING ERRCODE = '42501'; END IF;
  IF NOT public.agents_ia_actifs() THEN RAISE EXCEPTION 'Les collègues IA sont désactivés : aucun dépôt'; END IF;
  SELECT * INTO a FROM public.agents_ia WHERE code = _agent FOR SHARE;
  IF a.id IS NULL THEN RAISE EXCEPTION 'Agent inconnu'; END IF;
  IF NOT public.agents_ia_peut_deposer(a.id) THEN RAISE EXCEPTION 'Dépôt refusé pour ce compte' USING ERRCODE = '42501'; END IF;
  IF a.statut <> 'en_service' THEN RAISE EXCEPTION 'Cet agent n''est pas en service'; END IF;
  IF _affaire IS NOT NULL AND NOT public.agents_ia_voit_affaire(_affaire) THEN RAISE EXCEPTION 'Affaire introuvable ou accès refusé' USING ERRCODE = '42501'; END IF;
  -- Verrou de la tâche : deux dépôts simultanés ne dépassent pas le plafond.
  SELECT * INTO t FROM public.agents_ia_taches WHERE agent_id = a.id AND tache = btrim(_tache) FOR UPDATE;
  IF t.agent_id IS NULL THEN RAISE EXCEPTION 'Tâche non prévue pour cet agent'; END IF;
  IF t.niveau = 0 THEN RAISE EXCEPTION 'Cet agent ne fait pas cette tâche (niveau 0)'; END IF;
  SELECT count(*) INTO n FROM public.agents_ia_travaux x WHERE x.agent_id = a.id AND x.tache = t.tache
    AND x.prepare_le >= (date_trunc('day', now() AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'Europe/Paris');
  IF n >= t.plafond_jour THEN RAISE EXCEPTION 'Plafond du jour atteint pour cette tâche (%)', t.plafond_jour; END IF;
  IF jsonb_typeof(liste) <> 'array' THEN RAISE EXCEPTION 'Actions : une liste est attendue'; END IF;
  FOR e IN SELECT x.value FROM jsonb_array_elements(liste) x LOOP
    IF jsonb_typeof(e) <> 'object' OR coalesce(e->>'outil', '') !~ '^[a-z0-9_]{2,60}$' OR jsonb_typeof(e->'arguments') IS DISTINCT FROM 'object'
      OR EXISTS (SELECT 1 FROM jsonb_object_keys(e) k WHERE k NOT IN ('outil', 'arguments')) THEN RAISE EXCEPTION 'Action mal formée : { outil, arguments }'; END IF;
    IF e->'arguments' ? 'confirmation_id' THEN RAISE EXCEPTION 'Une action proposée ne porte jamais de confirmation'; END IF;
    refus := public.suivi_contenu_refus(e->'arguments');
    IF refus IS NOT NULL THEN RAISE EXCEPTION 'Aucun montant dans un travail IA : %', refus; END IF;
  END LOOP;
  -- Un travail est lisible par qui voit l'affaire, atelier compris : aucun montant.
  refus := coalesce(public.suivi_contenu_refus(to_jsonb(_titre)), public.suivi_contenu_refus(to_jsonb(_resume)), public.suivi_contenu_refus(_contenu));
  IF refus IS NOT NULL THEN RAISE EXCEPTION 'Aucun montant dans un travail IA : %', refus; END IF;
  INSERT INTO public.agents_ia_travaux (agent_id, affaire_id, tache, titre, resume, contenu, actions, prepare_par)
  VALUES (a.id, _affaire, t.tache, btrim(_titre), btrim(_resume), _contenu, liste, auth.uid()) RETURNING * INTO w;
  RETURN jsonb_build_object('travail_id', w.id, 'statut', w.statut, 'expire_le', w.expire_le);
END $function$;

CREATE FUNCTION public.travail_ia_decider(_travail uuid, _decision text, _motif text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE w public.agents_ia_travaux; v_motif text := nullif(btrim(coalesce(_motif, '')), ''); refus text;
BEGIN
  PERFORM public.mcp_assert_legacy_oauth_write('travail_ia_decider');
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur connecté requis' USING ERRCODE = '42501'; END IF;
  IF public.agents_ia_compte_agent() THEN RAISE EXCEPTION 'Un compte d''agent ne décide jamais d''un travail' USING ERRCODE = '42501'; END IF;
  IF NOT public.agents_ia_actifs() THEN RAISE EXCEPTION 'Les collègues IA sont désactivés : aucune décision'; END IF;
  SELECT * INTO w FROM public.agents_ia_travaux WHERE id = _travail FOR UPDATE;
  IF w.id IS NULL THEN RAISE EXCEPTION 'Travail introuvable'; END IF;
  -- Qui décide : un administrateur ; sur une affaire qu'il voit, le responsable de l'agent ou une personne qui peut écrire sur cette affaire.
  -- Parenthèses obligatoires : sans elles, le THEN du CASE fermerait le IF.
  IF (CASE WHEN w.affaire_id IS NULL THEN NOT public.is_admin()
          ELSE NOT public.agents_ia_voit_affaire(w.affaire_id) OR NOT (public.is_admin() OR public.chantier_suivi_droit(w.affaire_id)
            OR EXISTS (SELECT 1 FROM public.agents_ia a WHERE a.id = w.agent_id AND a.responsable_id = auth.uid())) END) THEN
    RAISE EXCEPTION 'Décision refusée pour ce compte' USING ERRCODE = '42501'; END IF;
  IF w.statut <> 'a_valider' THEN RAISE EXCEPTION 'Travail déjà décidé'; END IF;
  IF w.expire_le <= now() THEN RAISE EXCEPTION 'Travail expiré : il ne se décide plus'; END IF;
  IF _decision NOT IN ('accepte', 'corrige', 'refuse') THEN RAISE EXCEPTION 'Décision : accepte, corrige ou refuse'; END IF;
  IF _decision = 'refuse' AND (v_motif IS NULL OR length(v_motif) < 3) THEN RAISE EXCEPTION 'Motif obligatoire pour refuser'; END IF;
  refus := public.suivi_contenu_refus(to_jsonb(v_motif));
  IF refus IS NOT NULL THEN RAISE EXCEPTION 'Aucun montant dans un travail IA : %', refus; END IF;
  UPDATE public.agents_ia_travaux SET statut = _decision, decide_par = auth.uid(), decide_le = now(), motif = v_motif WHERE id = w.id;
  RETURN jsonb_build_object('travail_id', w.id, 'statut', _decision, 'execute', false);
END $function$;

-- ------------------------------------------------------------------ A7. Connecteur : fonctions appelées par la partie B

CREATE FUNCTION public.mcp_fabrication_metiers_terminer_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE e jsonb; r jsonb; v_piece uuid; faits integer := 0; deja integer := 0;
BEGIN
  PERFORM mcp_charge_affaires_garde('fabrication_metiers_terminer', _p, ARRAY['mode', 'elements']);
  IF _affaire_id IS NULL THEN RAISE EXCEPTION 'Chantier obligatoire'; END IF;
  IF jsonb_typeof(_p->'elements') IS DISTINCT FROM 'array' OR jsonb_array_length(_p->'elements') NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'De 1 à 60 éléments'; END IF;
  PERFORM fabrication_assert(_affaire_id, 'modifier');
  -- Tout ou rien : la première erreur annule l'ensemble.
  FOR e IN SELECT x.value FROM jsonb_array_elements(_p->'elements') x LOOP
    v_piece := (e->>'piece_id')::uuid;
    IF NOT EXISTS (SELECT 1 FROM fabrication_pieces p WHERE p.id = v_piece AND p.affaire_id = _affaire_id AND p.supprime_le IS NULL) THEN
      RAISE EXCEPTION 'Pièce absente de ce chantier : rien n''a été écrit'; END IF;
    r := fabrication_terminer(v_piece, (e->>'metier_id')::integer);
    IF coalesce((r->>'deja_termine')::boolean, false) THEN deja := deja + 1; ELSE faits := faits + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('termines', faits, 'deja_termines', deja);
END $function$;

CREATE FUNCTION public.mcp_fabrication_metier_rouvrir_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE v_piece uuid := (_p->>'piece_id')::uuid; v_motif text := btrim(coalesce(_p->>'motif', ''));
BEGIN
  PERFORM mcp_charge_affaires_garde('fabrication_metier_rouvrir', _p, ARRAY['mode', 'piece_id', 'metier_id', 'validation_id', 'motif']);
  IF length(v_motif) NOT BETWEEN 3 AND 300 THEN RAISE EXCEPTION 'Motif de 3 à 300 caractères'; END IF;
  IF _affaire_id IS NULL OR NOT EXISTS (SELECT 1 FROM fabrication_pieces p WHERE p.id = v_piece AND p.affaire_id = _affaire_id AND p.supprime_le IS NULL) THEN
    RAISE EXCEPTION 'Pièce absente de ce chantier'; END IF;
  PERFORM fabrication_rouvrir(v_piece, (_p->>'metier_id')::integer, (_p->>'validation_id')::uuid, v_motif, false);
  RETURN jsonb_build_object('rouvert', true, 'piece_id', v_piece, 'metier_id', (_p->>'metier_id')::integer);
END $function$;

CREATE FUNCTION public.mcp_fabrication_signalement_traiter_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE v_id uuid := (_p->>'signalement_id')::uuid; v_reponse text := btrim(coalesce(_p->>'reponse', '')); s public.fabrication_signalements;
BEGIN
  PERFORM mcp_charge_affaires_garde('fabrication_signalement_traiter', _p, ARRAY['mode', 'signalement_id', 'reponse']);
  IF length(v_reponse) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Réponse de 3 à 1000 caractères'; END IF;
  SELECT * INTO s FROM fabrication_signalements WHERE id = v_id AND affaire_id = _affaire_id;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Signalement absent de ce chantier'; END IF;
  IF s.traite_le IS NOT NULL THEN RAISE EXCEPTION 'Signalement déjà traité'; END IF;
  PERFORM fabrication_signalement_traiter(v_id, v_reponse);
  RETURN jsonb_build_object('traite', true, 'signalement_id', v_id);
END $function$;

-- Mêmes droits que l'écran (chefs d'équipe et administrateurs, par les politiques existantes). Les tarifs ne sont ni lus ni écrits.
CREATE FUNCTION public.mcp_sous_traitant_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE champs jsonb := _p->'champs'; k text; v_id uuid := (_p->>'sous_traitant_id')::uuid; v_maj timestamptz;
BEGIN
  PERFORM mcp_charge_affaires_garde('sous_traitant_enregistrer', _p, ARRAY['mode', 'sous_traitant_id', 'champs', 'attendu']);
  IF _affaire_id IS NOT NULL THEN RAISE EXCEPTION 'Cible incohérente'; END IF;
  IF NOT is_chef_or_admin() THEN RAISE EXCEPTION 'Carnet des sous-traitants réservé aux chefs d''équipe et aux administrateurs' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(champs) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Champs obligatoires'; END IF;
  FOR k IN SELECT jsonb_object_keys(champs) LOOP
    IF k NOT IN ('nom', 'type', 'contact_nom', 'email', 'telephone', 'adresse', 'siret', 'notes') THEN RAISE EXCEPTION 'Champ interdit : %', k; END IF;
    -- null vide un champ facultatif d'une fiche existante ; jamais le nom ni le type.
    IF jsonb_typeof(champs->k) = 'null' AND v_id IS NOT NULL AND k NOT IN ('nom', 'type') THEN CONTINUE; END IF;
    IF jsonb_typeof(champs->k) <> 'string' OR btrim(champs->>k) = '' THEN RAISE EXCEPTION 'Valeur vide refusée pour %', k; END IF;
  END LOOP;
  -- « [montant] » est le masque de la lecture : l'écrire effacerait le vrai montant de la fiche.
  IF strpos(coalesce(champs->>'notes', ''), '[montant]') > 0 THEN RAISE EXCEPTION 'Les notes contiennent « [montant] » : les corriger depuis l''écran'; END IF;
  IF NOT champs ? 'nom' OR NOT champs ? 'type' THEN RAISE EXCEPTION 'Nom et type obligatoires'; END IF;
  IF champs ? 'email' AND champs->>'email' !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN RAISE EXCEPTION 'E-mail invalide'; END IF;
  IF champs ? 'siret' AND champs->>'siret' !~ '^[0-9]{14}$' THEN RAISE EXCEPTION 'SIRET invalide (14 chiffres attendus)'; END IF;
  IF v_id IS NULL THEN
    INSERT INTO sous_traitants (nom, type, contact_nom, email, telephone, adresse, siret, notes, created_by)
    VALUES (champs->>'nom', (champs->>'type')::public.sous_traitant_type, champs->>'contact_nom', champs->>'email', champs->>'telephone',
      champs->>'adresse', champs->>'siret', champs->>'notes', auth.uid()) RETURNING id INTO v_id;
    RETURN jsonb_build_object('sous_traitant_id', v_id, 'cree', true);
  END IF;
  SELECT updated_at INTO v_maj FROM sous_traitants WHERE id = v_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sous-traitant introuvable'; END IF;
  IF v_maj IS DISTINCT FROM (_p->>'attendu')::timestamptz THEN RAISE EXCEPTION 'Données changées: demander un nouvel aperçu'; END IF;
  UPDATE sous_traitants SET nom = champs->>'nom', type = (champs->>'type')::public.sous_traitant_type,
    contact_nom = CASE WHEN champs ? 'contact_nom' THEN champs->>'contact_nom' ELSE contact_nom END,
    email = CASE WHEN champs ? 'email' THEN champs->>'email' ELSE email END,
    telephone = CASE WHEN champs ? 'telephone' THEN champs->>'telephone' ELSE telephone END,
    adresse = CASE WHEN champs ? 'adresse' THEN champs->>'adresse' ELSE adresse END,
    siret = CASE WHEN champs ? 'siret' THEN champs->>'siret' ELSE siret END,
    notes = CASE WHEN champs ? 'notes' THEN champs->>'notes' ELSE notes END
  WHERE id = v_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Modification refusée'; END IF;
  RETURN jsonb_build_object('sous_traitant_id', v_id, 'cree', false);
END $function$;

CREATE FUNCTION public.mcp_chantier_suivi_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  PERFORM mcp_charge_affaires_garde('chantier_suivi_enregistrer', _p, ARRAY['mode', 'affaire_id', 'sujet', 'contenu', 'revision_attendue']);
  IF _affaire_id IS DISTINCT FROM (_p->>'affaire_id')::uuid THEN RAISE EXCEPTION 'Cible incohérente'; END IF;
  RETURN chantier_suivi_enregistrer(_affaire_id, _p->>'sujet', _p->'contenu', (_p->>'revision_attendue')::integer);
END $function$;

-- Seul outil du lot ouvert en autonomie : son but est de laisser un travail à valider.
CREATE FUNCTION public.mcp_travail_ia_deposer_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF NOT mcp_outil_en_cours('travail_ia_deposer') THEN RAISE EXCEPTION 'Écriture MCP hors confirmation refusée'; END IF;
  IF coalesce(_p->>'mode', '') NOT IN ('conversation', 'autonomie') THEN RAISE EXCEPTION 'Mode obligatoire'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(_p) k WHERE k NOT IN ('mode', 'agent', 'affaire_id', 'tache', 'titre', 'resume', 'contenu', 'actions')) THEN RAISE EXCEPTION 'Argument refusé'; END IF;
  IF _affaire_id IS DISTINCT FROM (_p->>'affaire_id')::uuid THEN RAISE EXCEPTION 'Cible incohérente'; END IF;
  IF _affaire_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM affaires a WHERE a.id = _affaire_id) THEN RAISE EXCEPTION 'Affaire introuvable ou accès refusé'; END IF;
  RETURN travail_ia_deposer(_p->>'agent', _affaire_id, _p->>'tache', _p->>'titre', _p->>'resume', _p->'contenu', _p->'actions');
END $function$;

CREATE FUNCTION public.mcp_travail_ia_decider_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  PERFORM mcp_charge_affaires_garde('travail_ia_decider', _p, ARRAY['mode', 'travail_id', 'affaire_id', 'decision', 'motif']);
  -- L'affaire confirmée doit être celle du travail, relu avec les droits de la personne.
  IF NOT EXISTS (SELECT 1 FROM agents_ia_travaux w WHERE w.id = (_p->>'travail_id')::uuid AND w.affaire_id IS NOT DISTINCT FROM _affaire_id) THEN
    RAISE EXCEPTION 'Travail introuvable ou accès refusé'; END IF;
  RETURN travail_ia_decider((_p->>'travail_id')::uuid, _p->>'decision', _p->>'motif');
END $function$;

-- ------------------------------------------------------------------ A8. Droits d'exécution

REVOKE ALL ON FUNCTION public.chef_projet_lectures_pretes(), public.mcp_chef_projet_pret(), public.fabrication_avancement_lire(uuid),
  public.chantier_suivis_historique_immuable(), public.suivi_contenu_refus(jsonb), public.chantier_suivi_droit(uuid), public.chantier_suivi_etat(uuid, text),
  public.chantier_suivi_enregistrer(uuid, text, jsonb, integer), public.agents_ia_actifs(), public.agents_ia_compte_agent(), public.agents_ia_assert_admin(),
  public.agents_ia_sans_suppression(), public.agents_ia_journal_immuable(), public.agents_ia_reglage_garde(), public.agents_ia_travaux_garde(),
  public.agent_ia_enregistrer(uuid, text, text, text, text, uuid, text), public.agent_ia_statut(uuid, text), public.agent_ia_tache_regler(uuid, text, integer, integer),
  public.agents_ia_tout_suspendre(), public.agents_ia_voit_affaire(uuid), public.agents_ia_peut_deposer(uuid), public.travail_ia_depot_etat(text, text),
  public.travail_ia_deposer(text, uuid, text, text, text, jsonb, jsonb), public.travail_ia_decider(uuid, text, text),
  public.mcp_fabrication_metiers_terminer_confirme(uuid, jsonb), public.mcp_fabrication_metier_rouvrir_confirme(uuid, jsonb),
  public.mcp_fabrication_signalement_traiter_confirme(uuid, jsonb), public.mcp_sous_traitant_confirme(uuid, jsonb), public.mcp_chantier_suivi_confirme(uuid, jsonb),
  public.mcp_travail_ia_deposer_confirme(uuid, jsonb), public.mcp_travail_ia_decider_confirme(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chef_projet_lectures_pretes(), public.mcp_chef_projet_pret(), public.fabrication_avancement_lire(uuid),
  public.suivi_contenu_refus(jsonb), public.chantier_suivi_droit(uuid), public.chantier_suivi_etat(uuid, text),
  public.chantier_suivi_enregistrer(uuid, text, jsonb, integer), public.agents_ia_actifs(), public.agents_ia_compte_agent(), public.agents_ia_assert_admin(),
  public.agent_ia_enregistrer(uuid, text, text, text, text, uuid, text), public.agent_ia_statut(uuid, text), public.agent_ia_tache_regler(uuid, text, integer, integer),
  public.agents_ia_tout_suspendre(), public.agents_ia_voit_affaire(uuid), public.agents_ia_peut_deposer(uuid), public.travail_ia_depot_etat(text, text),
  public.travail_ia_deposer(text, uuid, text, text, text, jsonb, jsonb), public.travail_ia_decider(uuid, text, text),
  public.mcp_fabrication_metiers_terminer_confirme(uuid, jsonb), public.mcp_fabrication_metier_rouvrir_confirme(uuid, jsonb),
  public.mcp_fabrication_signalement_traiter_confirme(uuid, jsonb), public.mcp_sous_traitant_confirme(uuid, jsonb), public.mcp_chantier_suivi_confirme(uuid, jsonb),
  public.mcp_travail_ia_deposer_confirme(uuid, jsonb), public.mcp_travail_ia_decider_confirme(uuid, jsonb) TO authenticated, service_role;
