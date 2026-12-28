-- Lot 2.18 « heures de l'équipe ». PARTIE A : ajouts seulement.
-- Règle de Gabin (28/12/2026) : plusieurs chefs voient un chantier, un seul valide chaque journée, celui qui était le plus près du travail.
-- Ordre : chef de métier à l'atelier, chef de montage sur le terrain, sinon chef de projet, sinon chargé d'affaires.
-- Les administrateurs et la RH peuvent tout valider. Personne ne valide ses propres heures. Aucun taux, salaire ni montant.
-- Toutes les règles vivent ici : les écrans, le connecteur et un futur collègue IA passent par les mêmes fonctions.

-- 1. Tables. Aucune n'est lisible ni modifiable directement : tout passe par les fonctions ci-dessous.
CREATE TABLE public.heures_chefs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  perimetre text NOT NULL CHECK (perimetre IN ('atelier','terrain')),
  metier_id integer REFERENCES public.metiers(id),
  employe_id uuid NOT NULL REFERENCES public.employes(id),
  remplacant_id uuid REFERENCES public.employes(id),
  maj_le timestamptz NOT NULL DEFAULT now(), maj_par uuid,
  CHECK ((perimetre = 'terrain') = (metier_id IS NULL)),
  CHECK (remplacant_id IS NULL OR remplacant_id <> employe_id)
);
CREATE UNIQUE INDEX heures_chefs_un ON public.heures_chefs (perimetre, coalesce(metier_id, 0));
COMMENT ON TABLE public.heures_chefs IS 'Chef des heures par défaut, par métier à l''atelier et pour le terrain. Un rôle nommé sur l''affaire passe avant.';

CREATE TABLE public.heures_journees (
  employe_id uuid NOT NULL REFERENCES public.employes(id),
  jour date NOT NULL,
  repas_non_fourni boolean NOT NULL DEFAULT false,
  mot text CHECK (char_length(mot) <= 300),
  source text NOT NULL CHECK (source IN ('telephone','compte','chef')),
  envoye_le timestamptz, maj_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (employe_id, jour)
);

CREATE TABLE public.heures_hors_chantier (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employe_id uuid NOT NULL REFERENCES public.employes(id),
  jour date NOT NULL,
  code text NOT NULL CHECK (code IN ('atelier','bureau','ecole','conge','maladie','non_travaille')),
  heure_debut time, heure_fin time,
  duree_pause_minutes integer NOT NULL DEFAULT 0 CHECK (duree_pause_minutes BETWEEN 0 AND 600),
  heures numeric(5,2) NOT NULL DEFAULT 0 CHECK (heures BETWEEN 0 AND 24),
  heures_nuit numeric(5,2) NOT NULL DEFAULT 0 CHECK (heures_nuit BETWEEN 0 AND 24),
  statut public.heures_statut NOT NULL DEFAULT 'soumis',
  motif_rejet text, valide_par uuid, valide_le timestamptz, saisi_par uuid, source text,
  retire_le timestamptz,
  cree_le timestamptz NOT NULL DEFAULT now(), maj_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX heures_hors_chantier_jour ON public.heures_hors_chantier (jour, employe_id);

CREATE TABLE public.heures_telephones (
  intervenant_id uuid PRIMARY KEY REFERENCES public.dispos_intervenants(id),
  jeton_hash text NOT NULL,
  statut text NOT NULL DEFAULT 'demande' CHECK (statut IN ('demande','confirme','refuse')),
  demande_le timestamptz NOT NULL DEFAULT now(), decide_par uuid, decide_le timestamptz
);
COMMENT ON TABLE public.heures_telephones IS 'Un téléphone ne montre des heures qu''une fois confirmé. Un nouvel accès (autre téléphone) est à confirmer de nouveau.';

CREATE TABLE public.heures_regimes (
  employe_id uuid PRIMARY KEY REFERENCES public.employes(id),
  regime text NOT NULL CHECK (regime IN ('annualise','intermittent','horaire','partiel','forfait','independant','agence')),
  maj_le timestamptz NOT NULL DEFAULT now(), maj_par uuid
);

CREATE TABLE public.heures_mois (
  mois date PRIMARY KEY CHECK (extract(day FROM mois) = 1),
  arrete boolean NOT NULL DEFAULT true, arrete_le timestamptz NOT NULL DEFAULT now(), arrete_par uuid
);

CREATE TABLE public.heures_options (cle text PRIMARY KEY CHECK (cle IN ('telephone')), valeur text NOT NULL CHECK (valeur IN ('ferme','ouvert')), maj_le timestamptz NOT NULL DEFAULT now(), maj_par uuid);
INSERT INTO public.heures_options (cle, valeur) VALUES ('telephone', 'ferme');
COMMENT ON TABLE public.heures_options IS 'telephone = ferme : seules les personnes dont le téléphone est confirmé voient leurs heures (essai avec une ou deux équipes). ouvert : tout le monde peut demander l''accès.';

CREATE TABLE public.equipe_demandes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  etape_id uuid NOT NULL REFERENCES public.affaire_etapes_logistiques(id) ON DELETE CASCADE,
  jour date NOT NULL, employe_id uuid NOT NULL REFERENCES public.employes(id),
  statut text NOT NULL DEFAULT 'demandee' CHECK (statut IN ('demandee','acceptee','refusee')),
  demande_par uuid NOT NULL, demande_le timestamptz NOT NULL DEFAULT now(), traite_par uuid, traite_le timestamptz
);
CREATE UNIQUE INDEX equipe_demandes_une ON public.equipe_demandes (etape_id, jour, employe_id) WHERE statut = 'demandee';

CREATE TABLE public.heures_journal (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  le timestamptz NOT NULL DEFAULT now(), par uuid, par_connecteur boolean NOT NULL DEFAULT false,
  action text NOT NULL, employe_id uuid, jour date, ligne_id uuid, detail jsonb NOT NULL DEFAULT '{}'::jsonb
);
COMMENT ON TABLE public.heures_journal IS 'Qui a validé, corrigé, arrêté. Jamais modifié ni effacé.';

ALTER TABLE public.heures_chefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.heures_journees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.heures_hors_chantier ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.heures_telephones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.heures_regimes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.heures_mois ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.heures_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipe_demandes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.heures_journal ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.heures_chefs, public.heures_journees, public.heures_hors_chantier, public.heures_telephones, public.heures_regimes,
  public.heures_mois, public.heures_options, public.equipe_demandes, public.heures_journal FROM PUBLIC, anon, authenticated;

-- Colonnes ajoutées, vides pour l'existant.
ALTER TABLE public.heures_saisies
  ADD COLUMN lieu text CHECK (lieu IN ('atelier','terrain','bureau')),
  ADD COLUMN source text CHECK (source IN ('telephone','compte','chef')),
  ADD COLUMN retire_le timestamptz;

-- 2. Verrou du mois arrêté, et journal qui ne se réécrit pas.
CREATE FUNCTION public.heures_mois_verrou() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v jsonb; d date;
BEGIN
  FOR v IN SELECT x FROM (VALUES (CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END), (CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END)) t(x) WHERE x IS NOT NULL LOOP
    d := coalesce(v->>'date', v->>'jour')::date;
    IF EXISTS (SELECT 1 FROM public.heures_mois m WHERE m.mois = date_trunc('month', d)::date AND m.arrete) THEN
      RAISE EXCEPTION 'Le mois de % est arrêté : la RH doit le rouvrir pour changer une heure', to_char(d, 'MM/YYYY') USING ERRCODE = 'P0001'; END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER trg_heures_mois_verrou BEFORE INSERT OR UPDATE OR DELETE ON public.heures_saisies FOR EACH ROW EXECUTE FUNCTION public.heures_mois_verrou();
CREATE TRIGGER trg_heures_mois_verrou BEFORE INSERT OR UPDATE OR DELETE ON public.heures_hors_chantier FOR EACH ROW EXECUTE FUNCTION public.heures_mois_verrou();
CREATE TRIGGER trg_heures_mois_verrou BEFORE INSERT OR UPDATE OR DELETE ON public.heures_journees FOR EACH ROW EXECUTE FUNCTION public.heures_mois_verrou();

CREATE FUNCTION public.heures_journal_fige() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $f$
BEGIN RAISE EXCEPTION 'Le journal des heures ne se modifie pas'; END $f$;
CREATE TRIGGER trg_heures_journal_fige BEFORE UPDATE OR DELETE ON public.heures_journal FOR EACH ROW EXECUTE FUNCTION public.heures_journal_fige();

-- 3. Petites fonctions internes.
CREATE FUNCTION public.heures_int_aujourdhui() RETURNS date LANGUAGE sql STABLE SET search_path TO 'public' AS $f$
  SELECT (now() AT TIME ZONE 'Europe/Paris')::date $f$;

CREATE FUNCTION public.heures_int_total() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- Administrateur ou RH : voit et valide tout.
  SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text IN ('admin','rh') AND r.status::text <> 'desactive') $f$;

CREATE FUNCTION public.heures_int_compte_actif(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _uid AND r.status::text <> 'desactive') $f$;

CREATE FUNCTION public.heures_int_ma_fiche() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT e.id FROM public.employes e WHERE auth.uid() IS NOT NULL AND e.profile_id = auth.uid() AND e.actif AND e.fusionne_dans IS NULL ORDER BY e.created_at, e.id LIMIT 1 $f$;

-- Minutes depuis minuit ; fin avant ou égale au début = le lendemain.
CREATE FUNCTION public.heures_int_calcul(_debut time, _fin time, _pause integer, OUT total numeric, OUT nuit numeric) LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE d integer := extract(epoch FROM _debut)::integer / 60; f integer := extract(epoch FROM _fin)::integer / 60;
BEGIN
  IF d IS NULL OR f IS NULL THEN total := 0; nuit := 0; RETURN; END IF;
  IF f <= d THEN f := f + 1440; END IF;
  total := round((f - d - coalesce(_pause, 0)) / 60.0, 2);
  -- Nuit : de minuit à 6 h (convention, article 5.8.2).
  nuit := round((greatest(0, least(f, 360) - d) + greatest(0, least(f, 1800) - greatest(d, 1440))) / 60.0, 2);
  nuit := greatest(0, least(nuit, total));
END $f$;

CREATE FUNCTION public.heures_int_lieu(_lieu text, _employe uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce(_lieu, (SELECT CASE WHEN m.code IN ('machiniste','logistique') THEN 'terrain' WHEN m.code = 'suivi_projet' THEN 'bureau' ELSE 'atelier' END
    FROM public.employes e JOIN public.metiers m ON m.id = e.metier_principal_id WHERE e.id = _employe), 'atelier') $f$;

CREATE FUNCTION public.heures_int_regime(_employe uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce((SELECT r.regime FROM public.heures_regimes r WHERE r.employe_id = e.id),
    CASE e.type_contrat::text WHEN 'Interim' THEN 'intermittent' WHEN 'Independant' THEN 'independant' ELSE 'permanent' END)
  FROM public.employes e WHERE e.id = _employe $f$;

CREATE FUNCTION public.heures_int_nom(_uid uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce((SELECT e.prenom || ' ' || e.nom FROM public.employes e WHERE e.profile_id = _uid ORDER BY e.actif DESC, e.created_at LIMIT 1),
    (SELECT split_part(coalesce(nullif(btrim(p.full_name), ''), p.email), '@', 1) FROM public.profiles p WHERE p.id = _uid)) $f$;

-- 4. Qui valide cette journée ? Un seul chef (et son remplaçant s'il en a un).
CREATE FUNCTION public.heures_int_valideur(_employe uuid, _jour date, _affaire uuid, _lieu text, _etape text)
RETURNS TABLE(chef uuid, remplacant uuid, nom text, titre text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  WITH p AS (SELECT e.id, e.profile_id, e.metier_principal_id AS mid, m.code, public.heures_int_lieu(_lieu, e.id) AS lieu
      FROM public.employes e LEFT JOIN public.metiers m ON m.id = e.metier_principal_id WHERE e.id = _employe),
  roles AS (SELECT r.role::text AS role, x.profile_id, x.metier_principal_id AS mid FROM public.affaire_roles r JOIN public.employes x ON x.id = r.employe_id
      WHERE r.affaire_id = _affaire AND (r.date_debut IS NULL OR r.date_debut <= _jour) AND (r.date_fin IS NULL OR r.date_fin >= _jour)),
  c AS (
    SELECT 1 AS o, r.profile_id AS uid, NULL::uuid AS rem, 'chef de métier' AS t FROM p, roles r
      WHERE p.lieu = 'atelier' AND ((r.role = 'chef_finition' AND p.code = 'peinture') OR (r.role = 'chef_constructeur' AND (p.code = 'construction' OR r.mid = p.mid)))
    UNION ALL
    SELECT 2, x.profile_id, y.profile_id, 'chef de métier' FROM p JOIN public.heures_chefs h ON h.perimetre = 'atelier' AND h.metier_id = p.mid
      JOIN public.employes x ON x.id = h.employe_id LEFT JOIN public.employes y ON y.id = h.remplacant_id WHERE p.lieu = 'atelier'
    UNION ALL
    SELECT 3, x.profile_id, NULL, 'chef du jour' FROM p, public.assignations s JOIN public.employes x ON x.id = s.employe_id
      WHERE p.lieu = 'terrain' AND s.affaire_id = _affaire AND s.date = _jour AND s.est_chef_jour AND s.pole_planning IS DISTINCT FROM 'atelier'
    UNION ALL
    SELECT 4, r.profile_id, NULL, CASE WHEN r.role = 'chef_demontage' THEN 'chef de démontage' ELSE 'chef de montage' END FROM p, roles r
      WHERE p.lieu = 'terrain' AND r.role = CASE WHEN _etape = 'Démontage' THEN 'chef_demontage' ELSE 'chef_montage' END
    UNION ALL
    SELECT 5, CASE WHEN _etape = 'Démontage' THEN a.responsable_demontage_id ELSE a.responsable_montage_id END, NULL,
        CASE WHEN _etape = 'Démontage' THEN 'chef de démontage' ELSE 'chef de montage' END FROM p, public.affaires a WHERE p.lieu = 'terrain' AND a.id = _affaire
    UNION ALL
    SELECT 6, x.profile_id, y.profile_id, 'chef de montage' FROM p JOIN public.heures_chefs h ON h.perimetre = 'terrain'
      JOIN public.employes x ON x.id = h.employe_id LEFT JOIN public.employes y ON y.id = h.remplacant_id WHERE p.lieu = 'terrain' AND p.code IS DISTINCT FROM 'suivi_projet'
    UNION ALL
    SELECT 7, a.chef_projet_id, NULL, 'chef de projet' FROM public.affaires a WHERE a.id = _affaire
    UNION ALL
    SELECT 8, a.charge_affaires_id, NULL, 'chargé d''affaires' FROM public.affaires a WHERE a.id = _affaire)
  SELECT c.uid, CASE WHEN c.rem IS DISTINCT FROM p.profile_id AND public.heures_int_compte_actif(c.rem) THEN c.rem END, public.heures_int_nom(c.uid), c.t
  FROM c, p WHERE c.uid IS NOT NULL AND c.uid IS DISTINCT FROM p.profile_id AND public.heures_int_compte_actif(c.uid) ORDER BY c.o, c.uid LIMIT 1 $f$;

CREATE FUNCTION public.heures_int_peut_valider(_employe uuid, _jour date, _affaire uuid, _lieu text, _etape text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT auth.uid() IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.employes e WHERE e.id = _employe AND e.profile_id = auth.uid())
    AND (public.heures_int_total() OR EXISTS (SELECT 1 FROM public.heures_int_valideur(_employe, _jour, _affaire, _lieu, _etape) v WHERE auth.uid() IN (v.chef, v.remplacant))) $f$;

CREATE FUNCTION public.heures_int_droit(_employe uuid, _affaire uuid, _chef uuid, _remplacant uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN NULL
    WHEN e.profile_id = auth.uid() THEN 'soi'
    WHEN public.heures_int_total() OR auth.uid() IN (_chef, _remplacant) THEN 'valider'
    WHEN EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND (a.chef_projet_id = auth.uid() OR (a.chef_projet_id IS NULL AND a.charge_affaires_id = auth.uid()))) THEN 'voir'
    WHEN EXISTS (SELECT 1 FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id)
      WHERE h.perimetre = 'atelier' AND h.metier_id = e.metier_principal_id AND x.profile_id = auth.uid()) THEN 'voir'
  END FROM public.employes e WHERE e.id = _employe $f$;

-- Un jeton du connecteur n'écrit que par le protocole aperçu puis confirmation.
CREATE FUNCTION public.heures_int_ecriture(_outil text, _essai boolean) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF auth.jwt()->>'client_id' IS NOT NULL AND NOT coalesce(_essai, false) AND NOT public.mcp_outil_en_cours(_outil) THEN
    RAISE EXCEPTION 'Écriture par le connecteur : aperçu puis confirmation obligatoires' USING ERRCODE = '42501'; END IF;
END $f$;

-- 5. Toutes les lignes, chantier ou non. Les lignes retirées n'y sont plus.
CREATE VIEW public.heures_int_toutes WITH (security_invoker = true) AS
  SELECT h.id, 'affaire'::text AS genre, h.employe_id, h.date AS jour, h.affaire_id, NULL::text AS code, h.lieu, h.etape_chantier AS etape,
    h.heure_debut AS debut, h.heure_fin AS fin, h.duree_pause_minutes AS pause, coalesce(h.heures_reelles, 0) AS heures, h.heures_nuit AS nuit,
    h.statut::text AS statut, h.motif_rejet AS motif, h.source, h.updated_at AS maj, h.valide_par, h.valide_le
  FROM public.heures_saisies h WHERE h.retire_le IS NULL AND h.statut::text <> 'brouillon'
  UNION ALL
  SELECT x.id, 'code', x.employe_id, x.jour, NULL, x.code, NULL, NULL, x.heure_debut, x.heure_fin, x.duree_pause_minutes, x.heures, x.heures_nuit,
    x.statut::text, x.motif_rejet, x.source, x.maj_le, x.valide_par, x.valide_le
  FROM public.heures_hors_chantier x WHERE x.retire_le IS NULL AND x.statut::text <> 'brouillon';
REVOKE ALL ON public.heures_int_toutes FROM PUBLIC, anon, authenticated;

-- 6. Ce que le planning prévoit : une ligne par personne, jour, chantier et lieu. « sur » est faux quand l'horaire est supposé.
CREATE FUNCTION public.heures_int_prevu(_du date, _au date, _employe uuid DEFAULT NULL)
RETURNS TABLE(employe_id uuid, jour date, affaire_id uuid, code text, lieu text, etape text, debut time, fin time, pause integer, heures numeric, nuit numeric, sur boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  WITH s AS (
    SELECT a.employe_id, a.date AS jour, a.affaire_id, CASE WHEN a.pole_planning = 'atelier' THEN 'atelier' ELSE 'terrain' END AS lieu, t.type::text AS type,
      (extract(epoch FROM coalesce(a.heure_debut, t.heure_debut)) / 60)::integer AS d, (extract(epoch FROM coalesce(a.heure_fin, t.heure_fin)) / 60)::integer AS f, a.fin_jour_suivant AS lendemain
    FROM public.assignations a LEFT JOIN public.affaire_etapes_logistiques t ON t.id = a.etape_logistique_id
    WHERE a.date BETWEEN _du AND _au AND a.employe_id IS NOT NULL AND (_employe IS NULL OR a.employe_id = _employe)
      AND a.statut_confirmation::text <> 'refusee' AND (t.id IS NULL OR t.statut::text <> 'annule')),
  g AS (SELECT s.employe_id, s.jour, s.affaire_id, s.lieu, min(s.d) AS d, max(CASE WHEN s.f <= s.d OR s.lendemain THEN s.f + 1440 ELSE s.f END) AS f,
      (array_agg(s.type ORDER BY array_position(ARRAY['montage','demontage','rotation','permanence','finitions','tracage','chargement','dechargement'], s.type)))[1] AS type
    FROM s GROUP BY 1, 2, 3, 4),
  k AS (SELECT g.*, g.d IS NOT NULL AND g.f IS NOT NULL AND g.f - g.d BETWEEN 60 AND 900 AS ok FROM g),
  n AS (SELECT k.*, (round(coalesce(k.d, 480) / 15.0) * 15)::integer AS d2, (round((CASE WHEN k.ok THEN k.f ELSE coalesce(k.d, 480) + 540 END) / 15.0) * 15)::integer AS f2 FROM k),
  z AS (SELECT n.*, CASE WHEN f2 - d2 >= 480 THEN 60 WHEN f2 - d2 >= 300 THEN 30 ELSE 0 END AS pa, make_time((d2 % 1440) / 60, d2 % 60, 0) AS td, make_time((f2 % 1440) / 60, f2 % 60, 0) AS tf FROM n)
  SELECT z.employe_id, z.jour, z.affaire_id, NULL::text, z.lieu,
    CASE z.type WHEN 'montage' THEN 'Montage' WHEN 'demontage' THEN 'Démontage' WHEN 'rotation' THEN 'Rotation' WHEN 'permanence' THEN 'Permanence' WHEN 'finitions' THEN 'Finition'
      WHEN 'chargement' THEN 'Chargement' WHEN 'dechargement' THEN 'Déchargement' WHEN 'tracage' THEN 'Traçage' END,
    z.td, z.tf, z.pa, c.total, c.nuit, z.ok
  FROM z, LATERAL public.heures_int_calcul(z.td, z.tf, z.pa) c
  UNION ALL
  -- Absences déjà posées dans Staffing.
  SELECT DISTINCT ON (b.employe_id, j.jour) b.employe_id, j.jour, NULL::uuid, CASE b.type::text WHEN 'arret_maladie' THEN 'maladie' WHEN 'formation' THEN 'ecole' ELSE 'conge' END,
    NULL, NULL, NULL::time, NULL::time, 0, 0::numeric, 0::numeric, true
  FROM public.absences b, LATERAL (SELECT d::date AS jour FROM generate_series(greatest(b.date_debut, _du), least(b.date_fin, _au), interval '1 day') d) j
  WHERE b.valide AND b.date_debut <= _au AND b.date_fin >= _du AND (_employe IS NULL OR b.employe_id = _employe) $f$;

-- 7. Lignes saisies et prévues, avec le chef qui valide et le droit de la personne connectée.
CREATE FUNCTION public.heures_int_lignes(_du date, _au date, _employe uuid DEFAULT NULL)
RETURNS TABLE(employe_id uuid, jour date, genre text, affaire_id uuid, code text, lieu text, etape text, id uuid, debut time, fin time, pause integer, heures numeric, nuit numeric,
  statut text, motif text, source text, maj timestamptz, prevu jsonb, chef uuid, chef_nom text, chef_titre text, droit text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  WITH t AS (SELECT x.*, row_number() OVER (PARTITION BY x.employe_id, x.jour, x.affaire_id, x.code ORDER BY x.debut, x.id) AS rang
      FROM public.heures_int_toutes x WHERE x.jour BETWEEN _du AND _au AND (_employe IS NULL OR x.employe_id = _employe)),
  p AS (SELECT q.*, row_number() OVER (PARTITION BY q.employe_id, q.jour, q.affaire_id, q.code ORDER BY q.debut, q.lieu) AS rang FROM public.heures_int_prevu(_du, _au, _employe) q),
  u AS (SELECT coalesce(t.employe_id, p.employe_id) AS employe_id, coalesce(t.jour, p.jour) AS jour, coalesce(t.affaire_id, p.affaire_id) AS affaire_id, coalesce(t.code, p.code) AS code,
      coalesce(t.lieu, p.lieu) AS lieu, coalesce(t.etape, p.etape) AS etape, t.id, t.debut, t.fin, t.pause, t.heures, t.nuit, t.statut, t.motif, t.source, t.maj,
      CASE WHEN p.employe_id IS NOT NULL AND p.code IS NULL THEN jsonb_build_object('debut', to_char(p.debut, 'HH24:MI'), 'fin', to_char(p.fin, 'HH24:MI'), 'pause', p.pause, 'heures', p.heures, 'nuit', p.nuit, 'sur', p.sur) END AS prevu
    FROM t FULL JOIN p ON p.employe_id = t.employe_id AND p.jour = t.jour AND coalesce(p.affaire_id::text, p.code) = coalesce(t.affaire_id::text, t.code) AND p.rang = t.rang)
  SELECT u.employe_id, u.jour, CASE WHEN u.affaire_id IS NULL THEN 'code' ELSE 'affaire' END, u.affaire_id, u.code, CASE WHEN u.affaire_id IS NOT NULL THEN public.heures_int_lieu(u.lieu, u.employe_id) END, u.etape,
    u.id, u.debut, u.fin, u.pause, u.heures, u.nuit, u.statut, u.motif, u.source, u.maj, u.prevu, v.chef, v.nom, v.titre,
    public.heures_int_droit(u.employe_id, u.affaire_id, v.chef, v.remplacant)
  FROM u JOIN public.employes e ON e.id = u.employe_id AND e.fusionne_dans IS NULL
  LEFT JOIN LATERAL public.heures_int_valideur(u.employe_id, u.jour, u.affaire_id, u.lieu, u.etape) v ON true $f$;
