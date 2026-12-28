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

-- 8. La semaine d'une personne (téléphone ou compte).
CREATE FUNCTION public.heures_int_semaine(_employe uuid, _jour date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  WITH b AS (SELECT date_trunc('week', _jour)::date AS lundi, public.heures_int_aujourdhui() AS auj),
  l AS (SELECT x.*, a.numero, a.nom FROM b, public.heures_int_lignes(b.lundi, b.lundi + 6, _employe) x LEFT JOIN public.affaires a ON a.id = x.affaire_id)
  SELECT jsonb_build_object('lundi', b.lundi, 'aujourdhui', b.auj,
    'total', (SELECT coalesce(trim_scale(sum(l.heures)), 0) FROM l WHERE l.statut IN ('soumis','valide')),
    'jours', (SELECT jsonb_agg(jsonb_build_object('jour', j.d::date, 'ferme', j.d::date > b.auj OR j.d::date < b.auj - 45 OR EXISTS (SELECT 1 FROM public.heures_mois m WHERE m.mois = date_trunc('month', j.d)::date AND m.arrete),
        'repas_non_fourni', coalesce(w.repas_non_fourni, false), 'mot', w.mot, 'envoye_le', w.envoye_le,
        'lignes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'genre', l.genre, 'affaire', CASE WHEN l.affaire_id IS NOT NULL THEN jsonb_build_object('id', l.affaire_id, 'numero', l.numero, 'nom', l.nom) END,
            'code', l.code, 'lieu', l.lieu, 'etape', l.etape, 'debut', to_char(l.debut, 'HH24:MI'), 'fin', to_char(l.fin, 'HH24:MI'), 'pause', l.pause, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit),
            'statut', l.statut, 'motif', CASE WHEN l.statut = 'rejete' THEN l.motif END, 'chef', l.chef_nom) ORDER BY l.debut NULLS LAST, l.numero) FROM l WHERE l.jour = j.d::date AND l.id IS NOT NULL), '[]'::jsonb),
        'prevu', coalesce((SELECT jsonb_agg(jsonb_build_object('affaire', CASE WHEN l.affaire_id IS NOT NULL THEN jsonb_build_object('id', l.affaire_id, 'numero', l.numero, 'nom', l.nom) END,
            'code', l.code, 'lieu', l.lieu, 'etape', l.etape, 'chef', l.chef_nom) || coalesce(l.prevu, '{}'::jsonb) ORDER BY l.prevu->>'debut', l.numero) FROM l WHERE l.jour = j.d::date AND l.id IS NULL), '[]'::jsonb)) ORDER BY j.d)
      FROM generate_series(b.lundi, b.lundi + 6, interval '1 day') j(d) LEFT JOIN public.heures_journees w ON w.employe_id = _employe AND w.jour = j.d::date))
  FROM b $f$;

-- Contrôle d'une ligne envoyée : horaires au quart d'heure, chantier ouvert ou code connu. Rend la ligne calculée.
CREATE FUNCTION public.heures_int_verifier(_l jsonb, _jour date, _employe uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_aff public.affaires; v_d time; v_f time; v_p integer; v_t numeric; v_n numeric; v_code text := nullif(_l->>'code', ''); v_sans boolean;
BEGIN
  IF jsonb_typeof(_l) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Ligne illisible' USING ERRCODE = '22023'; END IF;
  IF (nullif(_l->>'affaire_id', '') IS NULL) = (v_code IS NULL) THEN RAISE EXCEPTION 'Choisir un chantier, ou « pas sur un chantier »' USING ERRCODE = '22023'; END IF;
  v_sans := coalesce(v_code IN ('conge','maladie','non_travaille'), false);
  IF v_code IS NOT NULL AND v_code NOT IN ('atelier','bureau','ecole','conge','maladie','non_travaille') THEN RAISE EXCEPTION 'Motif inconnu' USING ERRCODE = '22023'; END IF;
  IF v_code IS NULL THEN
    SELECT * INTO v_aff FROM public.affaires a WHERE a.id = (_l->>'affaire_id')::uuid;
    IF v_aff.id IS NULL OR v_aff.phase::text <> 'signe' OR v_aff.archived_at IS NOT NULL OR NOT public.can_saisie_on_affaire(v_aff.id, _jour) THEN
      RAISE EXCEPTION 'Le chantier % n''est pas ouvert à la saisie ce jour-là', coalesce(v_aff.numero, 'demandé') USING ERRCODE = '22023'; END IF;
    IF _l->>'lieu' IS NOT NULL AND _l->>'lieu' NOT IN ('atelier','terrain','bureau') THEN RAISE EXCEPTION 'Lieu inconnu' USING ERRCODE = '22023'; END IF;
    IF _l->>'etape' IS NOT NULL AND NOT (_l->>'etape') = ANY (ARRAY['Montage','Démontage','Rotation','Permanence','Finition','Chargement','Déchargement','Traçage']) THEN RAISE EXCEPTION 'Étape inconnue' USING ERRCODE = '22023'; END IF;
  END IF;
  IF v_sans THEN RETURN jsonb_build_object('code', v_code, 'debut', NULL, 'fin', NULL, 'pause', 0, 'heures', 0, 'nuit', 0); END IF;
  IF coalesce(_l->>'debut', '') !~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' OR coalesce(_l->>'fin', '') !~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' THEN
    RAISE EXCEPTION 'Début et fin au quart d''heure' USING ERRCODE = '22023'; END IF;
  v_d := (_l->>'debut')::time; v_f := (_l->>'fin')::time; v_p := coalesce((_l->>'pause')::integer, 0);
  IF v_p < 0 OR v_p > 300 OR v_p % 15 <> 0 THEN RAISE EXCEPTION 'Pause au quart d''heure, cinq heures au plus' USING ERRCODE = '22023'; END IF;
  SELECT c.total, c.nuit INTO v_t, v_n FROM public.heures_int_calcul(v_d, v_f, v_p) c;
  IF v_t < 0.25 OR v_t > 18 THEN RAISE EXCEPTION 'Vérifier les horaires : de % à %, cela fait % h', _l->>'debut', _l->>'fin', replace(trim_scale(v_t)::text, '.', ',') USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('affaire_id', v_aff.id, 'numero', v_aff.numero, 'code', v_code, 'debut', _l->>'debut', 'fin', _l->>'fin', 'pause', v_p, 'heures', v_t, 'nuit', v_n,
    'lieu', CASE WHEN v_code IS NULL THEN public.heures_int_lieu(_l->>'lieu', _employe) END, 'etape', _l->>'etape');
END $f$;

-- Une seule façon d'écrire une ligne. Rend son identifiant.
CREATE FUNCTION public.heures_int_ecrire(_employe uuid, _jour date, _v jsonb, _id uuid, _statut text, _source text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_id uuid; v_val boolean := _statut = 'valide'; v_metier integer;
BEGIN
  IF _v->>'code' IS NULL THEN
    SELECT e.metier_principal_id INTO v_metier FROM public.employes e WHERE e.id = _employe;
    IF _id IS NULL THEN
      INSERT INTO public.heures_saisies (employe_id, date, affaire_id, heure_debut, heure_fin, duree_pause_minutes, heures_reelles, heures_nuit, etape_chantier, lieu, source, metier_id, statut, valide_par, valide_le)
      VALUES (_employe, _jour, (_v->>'affaire_id')::uuid, (_v->>'debut')::time, (_v->>'fin')::time, (_v->>'pause')::integer, (_v->>'heures')::numeric, (_v->>'nuit')::numeric, _v->>'etape', _v->>'lieu', _source, v_metier,
        _statut::public.heures_statut, CASE WHEN v_val THEN auth.uid() END, CASE WHEN v_val THEN now() END) RETURNING id INTO v_id;
    ELSE
      UPDATE public.heures_saisies SET affaire_id = (_v->>'affaire_id')::uuid, heure_debut = (_v->>'debut')::time, heure_fin = (_v->>'fin')::time, duree_pause_minutes = (_v->>'pause')::integer,
        heures_reelles = (_v->>'heures')::numeric, heures_nuit = (_v->>'nuit')::numeric, etape_chantier = _v->>'etape', lieu = _v->>'lieu', retire_le = NULL, motif_rejet_lu_le = coalesce(motif_rejet_lu_le, now()),
        source = CASE WHEN _source = 'chef' THEN source ELSE _source END, statut = _statut::public.heures_statut, motif_rejet = NULL, rejete_par = NULL, rejete_le = NULL,
        valide_par = CASE WHEN v_val THEN auth.uid() END, valide_le = CASE WHEN v_val THEN now() END
      WHERE id = _id RETURNING id INTO v_id;
    END IF;
  ELSIF _id IS NULL THEN
    INSERT INTO public.heures_hors_chantier (employe_id, jour, code, heure_debut, heure_fin, duree_pause_minutes, heures, heures_nuit, statut, source, saisi_par, valide_par, valide_le)
    VALUES (_employe, _jour, _v->>'code', (_v->>'debut')::time, (_v->>'fin')::time, (_v->>'pause')::integer, (_v->>'heures')::numeric, (_v->>'nuit')::numeric, _statut::public.heures_statut, _source, auth.uid(),
      CASE WHEN v_val THEN auth.uid() END, CASE WHEN v_val THEN now() END) RETURNING id INTO v_id;
  ELSE
    UPDATE public.heures_hors_chantier SET code = _v->>'code', heure_debut = (_v->>'debut')::time, heure_fin = (_v->>'fin')::time, duree_pause_minutes = (_v->>'pause')::integer, heures = (_v->>'heures')::numeric,
      heures_nuit = (_v->>'nuit')::numeric, statut = _statut::public.heures_statut, motif_rejet = NULL, retire_le = NULL, maj_le = clock_timestamp(),
      valide_par = CASE WHEN v_val THEN auth.uid() END, valide_le = CASE WHEN v_val THEN now() END WHERE id = _id RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END $f$;

-- La journée envoyée par la personne : elle remplace ce qui n'est pas encore validé. Rien n'est effacé : une ligne retirée est marquée.
CREATE FUNCTION public.heures_int_envoyer(_employe uuid, _jour date, _lignes jsonb, _repas boolean, _mot text, _source text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE l jsonb; v jsonb; r record; v_auj date := public.heures_int_aujourdhui(); v_garde uuid[] := '{}'; v_id uuid; v_sorties jsonb := '[]'; v_total numeric := 0; v_sans boolean := false;
  a integer; b integer; plages int4range[] := '{}';
BEGIN
  IF _jour IS NULL OR _jour > v_auj THEN RAISE EXCEPTION 'On ne saisit pas une journée à venir' USING ERRCODE = '22023'; END IF;
  IF _jour < v_auj - 45 THEN RAISE EXCEPTION 'Journée trop ancienne : voir avec la RH' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(_lignes) IS DISTINCT FROM 'array' OR jsonb_array_length(_lignes) NOT BETWEEN 1 AND 6 THEN RAISE EXCEPTION 'De une à six lignes par journée' USING ERRCODE = '22023'; END IF;
  IF char_length(coalesce(_mot, '')) > 300 THEN RAISE EXCEPTION 'Message trop long (300 caractères)' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.employes e WHERE e.id = _employe AND e.actif AND e.fusionne_dans IS NULL) THEN RAISE EXCEPTION 'Fiche inactive : voir avec la RH' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('heures:' || coalesce((SELECT e.profile_id FROM public.employes e WHERE e.id = _employe), _employe)::text || ':' || _jour, 0));
  FOR l IN SELECT x.value FROM jsonb_array_elements(_lignes) x LOOP
    v := public.heures_int_verifier(l, _jour, _employe);
    v_sorties := v_sorties || jsonb_build_array(v); v_total := v_total + (v->>'heures')::numeric; v_sans := v_sans OR v->>'code' = 'non_travaille';
    IF v->>'debut' IS NOT NULL THEN
      a := extract(epoch FROM (v->>'debut')::time)::integer / 60; b := extract(epoch FROM (v->>'fin')::time)::integer / 60; IF b <= a THEN b := b + 1440; END IF;
      IF EXISTS (SELECT 1 FROM unnest(plages) q WHERE q && int4range(a, b)) THEN RAISE EXCEPTION 'Deux créneaux se chevauchent' USING ERRCODE = '22023'; END IF;
      plages := plages || int4range(a, b); END IF;
  END LOOP;
  IF v_sans AND jsonb_array_length(v_sorties) > 1 THEN RAISE EXCEPTION '« Je n''ai pas travaillé » ne va pas avec une autre ligne' USING ERRCODE = '22023'; END IF;
  SELECT v_total + coalesce(sum(t.heures), 0) INTO v_total FROM public.heures_int_toutes t WHERE t.employe_id = _employe AND t.jour = _jour AND t.statut = 'valide'
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_sorties) s WHERE coalesce(s.value->>'affaire_id', s.value->>'code') = coalesce(t.affaire_id::text, t.code));
  IF v_total > 18 THEN RAISE EXCEPTION 'Plus de 18 h dans la journée : vérifier les horaires' USING ERRCODE = '22023'; END IF;

  PERFORM set_config('app.heures_groupees', 'oui', true);
  FOR v IN SELECT s.value FROM jsonb_array_elements(v_sorties) s LOOP
    -- Une ligne validée ne bouge plus par ici : identique, on la laisse ; différente, on le dit.
    SELECT t.* INTO r FROM public.heures_int_toutes t WHERE t.employe_id = _employe AND t.jour = _jour AND t.statut = 'valide' AND NOT t.id = ANY (v_garde)
      AND coalesce(t.affaire_id::text, t.code) = coalesce(v->>'affaire_id', v->>'code') ORDER BY (to_char(t.debut, 'HH24:MI') IS NOT DISTINCT FROM v->>'debut') DESC, t.debut LIMIT 1;
    IF FOUND THEN
      IF to_char(r.debut, 'HH24:MI') IS DISTINCT FROM v->>'debut' OR to_char(r.fin, 'HH24:MI') IS DISTINCT FROM v->>'fin' OR r.pause <> (v->>'pause')::integer THEN
        RAISE EXCEPTION 'Cette journée est déjà validée : demander une correction à votre chef' USING ERRCODE = '22023'; END IF;
      v_garde := v_garde || r.id; CONTINUE;
    END IF;
    v_id := NULL;
    IF v->>'code' IS NULL THEN
      SELECT h.id INTO v_id FROM public.heures_saisies h WHERE h.employe_id = _employe AND h.date = _jour AND h.affaire_id = (v->>'affaire_id')::uuid AND h.statut::text <> 'valide' AND NOT h.id = ANY (v_garde)
        ORDER BY (h.retire_le IS NULL) DESC, h.created_at, h.id LIMIT 1;
    ELSE
      SELECT h.id INTO v_id FROM public.heures_hors_chantier h WHERE h.employe_id = _employe AND h.jour = _jour AND h.code = v->>'code' AND h.statut::text <> 'valide' AND NOT h.id = ANY (v_garde)
        ORDER BY (h.retire_le IS NULL) DESC, h.cree_le, h.id LIMIT 1;
    END IF;
    v_garde := v_garde || public.heures_int_ecrire(_employe, _jour, v, v_id, 'soumis', _source);
  END LOOP;
  UPDATE public.heures_saisies h SET retire_le = now(), statut = 'brouillon', heures_reelles = 0, heures_nuit = 0, motif_rejet_lu_le = coalesce(h.motif_rejet_lu_le, now())
    WHERE h.employe_id = _employe AND h.date = _jour AND h.retire_le IS NULL AND h.statut::text IN ('soumis','rejete') AND NOT h.id = ANY (v_garde);
  UPDATE public.heures_hors_chantier h SET retire_le = now(), maj_le = clock_timestamp()
    WHERE h.employe_id = _employe AND h.jour = _jour AND h.retire_le IS NULL AND h.statut::text <> 'valide' AND NOT h.id = ANY (v_garde);
  INSERT INTO public.heures_journees (employe_id, jour, repas_non_fourni, mot, source, envoye_le) VALUES (_employe, _jour, coalesce(_repas, false), nullif(btrim(coalesce(_mot, '')), ''), _source, now())
    ON CONFLICT (employe_id, jour) DO UPDATE SET repas_non_fourni = EXCLUDED.repas_non_fourni, mot = EXCLUDED.mot, source = EXCLUDED.source, envoye_le = now(), maj_le = now();
  INSERT INTO public.heures_journal (par, par_connecteur, action, employe_id, jour, detail) VALUES (auth.uid(), auth.jwt()->>'client_id' IS NOT NULL, 'envoi', _employe, _jour, jsonb_build_object('source', _source, 'lignes', jsonb_array_length(v_sorties)));
  PERFORM set_config('app.heures_groupees', '', true);
END $f$;

-- Chantiers proposés : ceux du planning autour d'aujourd'hui ; sinon une recherche.
CREATE FUNCTION public.heures_int_chantiers(_recherche text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'numero', x.numero, 'nom', x.nom) ORDER BY x.numero DESC), '[]'::jsonb) FROM (
    SELECT a.id, a.numero, a.nom FROM public.affaires a WHERE a.phase::text = 'signe' AND a.archived_at IS NULL AND a.statut::text = 'en_cours'
      AND CASE WHEN char_length(btrim(coalesce(_recherche, ''))) >= 3 THEN strpos(lower(a.numero || ' ' || a.nom), lower(btrim(_recherche))) > 0
        ELSE EXISTS (SELECT 1 FROM public.assignations s WHERE s.affaire_id = a.id AND s.date BETWEEN public.heures_int_aujourdhui() - 21 AND public.heures_int_aujourdhui() + 7) END
    ORDER BY a.numero DESC LIMIT 40) x $f$;

-- 9. Le téléphone, sans compte. Mêmes jetons que la page Dispos, mais les heures ne s'ouvrent qu'après confirmation du téléphone.
CREATE FUNCTION public.heures_int_acces(_jeton text, OUT employe uuid, OUT intervenant uuid, OUT etat text) LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r public.dispos_intervenants; t public.heures_telephones;
BEGIN
  PERFORM public.dispos_debit('heures-ip:' || public.dispos_ip(), 600);
  BEGIN r := public.dispos_intervenant_par_jeton(_jeton); EXCEPTION WHEN no_data_found THEN etat := 'session'; RETURN; END;
  PERFORM public.dispos_debit('heures:' || r.id::text, 90);
  intervenant := r.id;
  SELECT * INTO t FROM public.heures_telephones h WHERE h.intervenant_id = r.id AND h.jeton_hash = r.jeton_hash;
  IF t.intervenant_id IS NULL THEN etat := CASE WHEN EXISTS (SELECT 1 FROM public.heures_options o WHERE o.cle = 'telephone' AND o.valeur = 'ouvert') THEN 'a_demander' ELSE 'ferme' END;
  ELSIF t.statut = 'refuse' THEN etat := 'refuse';
  ELSIF t.statut = 'demande' OR r.employe_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.employes e WHERE e.id = r.employe_id AND e.actif AND e.fusionne_dans IS NULL) THEN etat := 'en_attente';
  ELSE etat := 'ouvert'; employe := r.employe_id; END IF;
END $f$;

CREATE FUNCTION public.heures_public_moi(_jeton text, _jour date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE a record; v_auj date := public.heures_int_aujourdhui(); v_jour date := coalesce(_jour, public.heures_int_aujourdhui());
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', a.etat); END IF;
  IF v_jour NOT BETWEEN v_auj - 60 AND v_auj + 21 THEN v_jour := v_auj; END IF;
  RETURN jsonb_build_object('acces', 'ouvert', 'prenom', (SELECT e.prenom FROM public.employes e WHERE e.id = a.employe), 'semaine', public.heures_int_semaine(a.employe, v_jour));
END $f$;

CREATE FUNCTION public.heures_public_demander(_jeton text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat = 'a_demander' THEN
    INSERT INTO public.heures_telephones (intervenant_id, jeton_hash) SELECT i.id, i.jeton_hash FROM public.dispos_intervenants i WHERE i.id = a.intervenant
      ON CONFLICT (intervenant_id) DO UPDATE SET jeton_hash = EXCLUDED.jeton_hash, statut = 'demande', demande_le = now(), decide_par = NULL, decide_le = NULL;
    RETURN jsonb_build_object('acces', 'en_attente'); END IF;
  RETURN jsonb_build_object('acces', a.etat);
END $f$;

CREATE FUNCTION public.heures_public_envoyer(_jeton text, _jour date, _lignes jsonb, _repas boolean DEFAULT false, _mot text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', a.etat); END IF;
  -- Un refus se rend en clair, sans rien garder de la tentative.
  BEGIN PERFORM public.heures_int_envoyer(a.employe, _jour, _lignes, _repas, _mot, 'telephone');
  EXCEPTION WHEN raise_exception OR invalid_parameter_value OR check_violation OR invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow OR numeric_value_out_of_range THEN
    RETURN jsonb_build_object('acces', 'ouvert', 'erreur', CASE WHEN SQLSTATE IN ('P0001','22023') THEN SQLERRM ELSE 'Saisie illisible' END); END;
  RETURN public.heures_public_moi(_jeton, _jour);
END $f$;

CREATE FUNCTION public.heures_public_chantiers(_jeton text, _recherche text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', a.etat); END IF;
  RETURN jsonb_build_object('acces', 'ouvert', 'chantiers', public.heures_int_chantiers(left(_recherche, 60)));
END $f$;

-- 10. Les mêmes gestes avec un compte.
CREATE FUNCTION public.heures_moi(_jour date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_moi uuid := public.heures_int_ma_fiche();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('employe_id', v_moi, 'prenom', (SELECT e.prenom FROM public.employes e WHERE e.id = v_moi), 'total', public.heures_int_total(),
    'chef', public.heures_int_total() OR EXISTS (SELECT 1 FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE x.profile_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.affaires a WHERE a.phase::text = 'signe' AND a.archived_at IS NULL AND a.statut::text = 'en_cours' AND auth.uid() IN (a.chef_projet_id, a.charge_affaires_id, a.responsable_montage_id, a.responsable_demontage_id))
      OR EXISTS (SELECT 1 FROM public.affaire_roles r JOIN public.employes x ON x.id = r.employe_id WHERE x.profile_id = auth.uid() AND r.role::text LIKE 'chef%'),
    'semaine', CASE WHEN v_moi IS NOT NULL THEN public.heures_int_semaine(v_moi, coalesce(_jour, public.heures_int_aujourdhui())) END);
END $f$;

CREATE FUNCTION public.heures_chantiers(_recherche text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN public.heures_int_chantiers(left(_recherche, 60));
END $f$;

CREATE FUNCTION public.heures_moi_envoyer(_jour date, _lignes jsonb, _repas boolean DEFAULT false, _mot text DEFAULT NULL, _essai boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_moi uuid := public.heures_int_ma_fiche(); r jsonb;
BEGIN
  PERFORM public.heures_int_ecriture('heures_moi_envoyer', _essai);
  IF v_moi IS NULL THEN RAISE EXCEPTION 'Aucune fiche salarié n''est reliée à votre compte'; END IF;
  BEGIN
    PERFORM public.heures_int_envoyer(v_moi, _jour, _lignes, _repas, _mot, 'compte');
    r := public.heures_moi(_jour);
    IF coalesce(_essai, false) THEN RAISE EXCEPTION USING ERRCODE = 'HX001', MESSAGE = 'essai'; END IF;
  EXCEPTION WHEN SQLSTATE 'HX001' THEN r := r || jsonb_build_object('essai', true); END;
  RETURN r;
END $f$;

-- 11. Le chef : la journée, la semaine, la semaine prochaine.
CREATE FUNCTION public.heures_int_personne(_employe uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object('employe_id', e.id, 'personne', e.prenom || ' ' || e.nom, 'prenom', e.prenom, 'metier', m.libelle, 'metier_id', m.id, 'regime', public.heures_int_regime(e.id), 'apprenti', e.is_apprenti)
  FROM public.employes e LEFT JOIN public.metiers m ON m.id = e.metier_principal_id WHERE e.id = _employe $f$;

CREATE FUNCTION public.heures_int_dispo(_employe uuid, _jour date) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT CASE WHEN d.pas_dispo THEN 'pas_dispo' WHEN d.journee AND d.soiree THEN 'tout' WHEN d.journee THEN 'journee' WHEN d.soiree THEN 'soiree' END
  FROM public.dispos_intervenants i JOIN public.dispos_jours d ON d.intervenant_id = i.id WHERE i.employe_id = _employe AND i.actif AND d.jour = _jour ORDER BY d.maj_le DESC LIMIT 1 $f$;

CREATE FUNCTION public.heures_equipe_jour(_jour date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF _jour IS NULL OR _jour NOT BETWEEN public.heures_int_aujourdhui() - 400 AND public.heures_int_aujourdhui() + 60 THEN RAISE EXCEPTION 'Jour hors période'; END IF;
  RETURN (WITH l AS MATERIALIZED (SELECT * FROM public.heures_int_lignes(_jour, _jour)),
    s AS (SELECT x.employe_id, bool_or(x.id IS NOT NULL) AS envoye FROM l x GROUP BY 1)
    SELECT jsonb_build_object('jour', _jour, 'aujourdhui', public.heures_int_aujourdhui(), 'total', public.heures_int_total(),
      'arrete', EXISTS (SELECT 1 FROM public.heures_mois m WHERE m.mois = date_trunc('month', _jour)::date AND m.arrete),
      'lignes', coalesce(jsonb_agg(public.heures_int_personne(l.employe_id) || jsonb_build_object('id', l.id, 'genre', l.genre, 'affaire', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) END,
        'code', l.code, 'lieu', l.lieu, 'etape', l.etape, 'debut', to_char(l.debut, 'HH24:MI'), 'fin', to_char(l.fin, 'HH24:MI'), 'pause', l.pause, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit),
        'statut', l.statut, 'motif', l.motif, 'source', l.source, 'prevu', l.prevu, 'chef', l.chef_nom, 'chef_titre', l.chef_titre, 'droit', l.droit,
        'ailleurs', l.id IS NULL AND s.envoye, 'repas_non_fourni', coalesce(j.repas_non_fourni, false), 'mot', j.mot, 'dispo', public.heures_int_dispo(l.employe_id, _jour))
        ORDER BY a.numero NULLS LAST, l.lieu, l.employe_id), '[]'::jsonb))
    FROM l JOIN s ON s.employe_id = l.employe_id LEFT JOIN public.affaires a ON a.id = l.affaire_id LEFT JOIN public.heures_journees j ON j.employe_id = l.employe_id AND j.jour = l.jour
    WHERE l.droit IN ('valider','voir'));
END $f$;

CREATE FUNCTION public.heures_equipe_semaine(_lundi date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d date := date_trunc('week', _lundi)::date; v_auj date := public.heures_int_aujourdhui();
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF d IS NULL OR d NOT BETWEEN v_auj - 400 AND v_auj + 60 THEN RAISE EXCEPTION 'Semaine hors période'; END IF;
  RETURN (WITH l AS MATERIALIZED (SELECT * FROM public.heures_int_lignes(d, d + 6)),
    s AS (SELECT x.employe_id, x.jour, bool_or(x.id IS NOT NULL OR x.genre = 'code') AS envoye, sum(CASE WHEN x.statut IN ('soumis','valide') THEN x.heures ELSE 0 END) AS h FROM l x GROUP BY 1, 2),
    q AS (SELECT DISTINCT x.employe_id FROM l x WHERE x.droit IN ('valider','voir')),
    r AS (SELECT q.employe_id, public.heures_int_personne(q.employe_id) AS p,
        (SELECT coalesce(sum(s.h), 0) FROM s WHERE s.employe_id = q.employe_id) AS total, (SELECT coalesce(max(s.h), 0) FROM s WHERE s.employe_id = q.employe_id) AS jour_max,
        (SELECT coalesce(jsonb_agg(DISTINCT x.jour), '[]'::jsonb) FROM l x JOIN s ON s.employe_id = x.employe_id AND s.jour = x.jour WHERE x.employe_id = q.employe_id AND NOT s.envoye AND x.jour <= v_auj) AS manques,
        (SELECT jsonb_agg(CASE WHEN x.droit IN ('valider','voir') THEN
            jsonb_build_object('jour', x.jour, 'id', x.id, 'genre', x.genre, 'affaire', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) END, 'code', x.code, 'lieu', x.lieu, 'etape', x.etape,
              'debut', to_char(x.debut, 'HH24:MI'), 'fin', to_char(x.fin, 'HH24:MI'), 'pause', x.pause, 'heures', trim_scale(x.heures), 'nuit', trim_scale(x.nuit), 'statut', x.statut, 'motif', x.motif, 'prevu', CASE WHEN x.id IS NULL THEN x.prevu ELSE jsonb_build_object('heures', x.prevu->'heures', 'sur', x.prevu->'sur') END, 'chef', x.chef_nom, 'droit', x.droit)
          -- La journée d'un autre chef : les heures, pas le détail.
          ELSE jsonb_build_object('jour', x.jour, 'heures', trim_scale(x.heures), 'statut', x.statut, 'chef', x.chef_nom, 'droit', 'autre') END ORDER BY x.jour, x.debut)
          FROM l x LEFT JOIN public.affaires a ON a.id = x.affaire_id WHERE x.employe_id = q.employe_id) AS lignes,
        (SELECT coalesce(jsonb_object_agg(j.jour, jsonb_build_object('repas_non_fourni', j.repas_non_fourni, 'mot', j.mot)), '{}'::jsonb) FROM public.heures_journees j
          WHERE j.employe_id = q.employe_id AND j.jour BETWEEN d AND d + 6 AND EXISTS (SELECT 1 FROM l x WHERE x.employe_id = j.employe_id AND x.jour = j.jour AND x.droit IN ('valider','voir'))) AS journees
      FROM q)
    SELECT jsonb_build_object('lundi', d, 'aujourdhui', v_auj, 'total', public.heures_int_total(),
      'personnes', coalesce(jsonb_agg(r.p || jsonb_build_object('total', trim_scale(r.total), 'manques', r.manques, 'plus_46', (r.p->>'regime') IN ('annualise','permanent','horaire') AND r.total > 46, 'plus_12', r.jour_max > 12,
        'lignes', r.lignes, 'journees', r.journees) ORDER BY r.p->>'personne'), '[]'::jsonb)) FROM r);
END $f$;

CREATE FUNCTION public.heures_equipe_prochaine(_lundi date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_auj date := public.heures_int_aujourdhui(); d date := date_trunc('week', coalesce(_lundi, public.heures_int_aujourdhui() + 7))::date;
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) OR NOT public.user_has_cap('dispos.view') AND NOT public.heures_int_total() THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF d NOT BETWEEN v_auj - 60 AND v_auj + 90 THEN RAISE EXCEPTION 'Semaine hors période'; END IF;
  RETURN (WITH j AS (SELECT x::date AS jour FROM generate_series(d, d + 6, interval '1 day') x),
    p AS MATERIALIZED (SELECT * FROM public.heures_int_prevu(d, d + 6)),
    b AS (SELECT t.*, j.jour, a.numero, a.nom AS affaire_nom, (t.heure_debut >= '17:00' OR t.heure_fin <= t.heure_debut) IS TRUE AS soir,
        (SELECT count(*) FROM public.assignations s WHERE s.etape_logistique_id = t.id AND s.date = j.jour AND s.statut_confirmation::text <> 'refusee')::integer AS nb,
        auth.uid() IN (a.chef_projet_id, a.charge_affaires_id, a.responsable_montage_id, a.responsable_demontage_id)
          OR EXISTS (SELECT 1 FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE h.perimetre = 'terrain' AND x.profile_id = auth.uid()) AS mien
      FROM public.affaire_etapes_logistiques t JOIN j ON j.jour BETWEEN t.date_debut AND coalesce(t.date_fin, t.date_debut) JOIN public.affaires a ON a.id = t.affaire_id AND a.archived_at IS NULL WHERE t.statut::text <> 'annule'),
    e AS (SELECT DISTINCT i.employe_id FROM public.dispos_intervenants i JOIN public.employes x ON x.id = i.employe_id AND x.actif WHERE i.actif UNION SELECT DISTINCT p.employe_id FROM p JOIN public.employes x ON x.id = p.employe_id AND x.actif)
    SELECT jsonb_build_object('lundi', d, 'aujourdhui', v_auj, 'peut_affecter', public.planning_terrain_ecrire_autorise() OR (auth.jwt()->>'client_id' IS NOT NULL AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistique'))),
      'besoins', (SELECT coalesce(jsonb_agg(jsonb_build_object('etape_id', b.id, 'etape_maj', b.updated_at, 'jour', b.jour, 'type', b.type, 'affaire', jsonb_build_object('id', b.affaire_id, 'numero', b.numero, 'nom', b.affaire_nom), 'debut', to_char(b.heure_debut, 'HH24:MI'), 'fin', to_char(b.heure_fin, 'HH24:MI'),
          'soir', b.soir, 'nb_personnes', b.nb_personnes, 'nb_prevues', b.nb, 'manque', CASE WHEN b.nb_personnes IS NOT NULL THEN greatest(0, b.nb_personnes - b.nb) END, 'mien', coalesce(b.mien, false),
          'prevus', (SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', s.employe_id, 'personne', x.prenom || ' ' || x.nom) ORDER BY x.nom), '[]'::jsonb) FROM public.assignations s JOIN public.employes x ON x.id = s.employe_id WHERE s.etape_logistique_id = b.id AND s.date = b.jour AND s.statut_confirmation::text <> 'refusee'),
          'demandes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'employe_id', q.employe_id, 'personne', x.prenom || ' ' || x.nom, 'par', public.heures_int_nom(q.demande_par)) ORDER BY q.demande_le), '[]'::jsonb) FROM public.equipe_demandes q JOIN public.employes x ON x.id = q.employe_id WHERE q.etape_id = b.id AND q.jour = b.jour AND q.statut = 'demandee'))
          ORDER BY b.jour, b.heure_debut NULLS LAST, b.numero), '[]'::jsonb) FROM b),
      'personnes', (SELECT coalesce(jsonb_agg(public.heures_int_personne(e.employe_id) || jsonb_build_object('a_repondu', EXISTS (SELECT 1 FROM public.dispos_intervenants i JOIN public.dispos_notes n ON n.intervenant_id = i.id AND n.semaine = d WHERE i.employe_id = e.employe_id),
          'inscrit', EXISTS (SELECT 1 FROM public.dispos_intervenants i WHERE i.employe_id = e.employe_id AND i.actif),
          'jours', (SELECT jsonb_agg(jsonb_build_object('jour', j.jour, 'dispo', public.heures_int_dispo(e.employe_id, j.jour), 'absence', (SELECT min(p.code) FROM p WHERE p.employe_id = e.employe_id AND p.jour = j.jour AND p.code IS NOT NULL),
            'prevu', (SELECT coalesce(jsonb_agg(DISTINCT a.numero), '[]'::jsonb) FROM p JOIN public.affaires a ON a.id = p.affaire_id WHERE p.employe_id = e.employe_id AND p.jour = j.jour)) ORDER BY j.jour) FROM j))
          ORDER BY (SELECT x.prenom || ' ' || x.nom FROM public.employes x WHERE x.id = e.employe_id)), '[]'::jsonb) FROM e)));
END $f$;

-- Pour « Ajouter une personne » : tout le monde, avec sa dispo et ce qui est déjà prévu ce jour-là.
CREATE FUNCTION public.heures_equipe_personnes(_jour date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.heures_int_total() OR public.user_has_cap('heures.valider') OR public.user_has_cap('action.validate_hours')) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(public.heures_int_personne(e.id) || jsonb_build_object('dispo', public.heures_int_dispo(e.id, _jour), 'pris', EXISTS (SELECT 1 FROM public.assignations s WHERE s.employe_id = e.id AND s.date = _jour AND s.statut_confirmation::text <> 'refusee')) ORDER BY e.prenom, e.nom), '[]'::jsonb)
    FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND NOT e.non_staffing);
END $f$;

-- 12. Le chef écrit. Tout ou rien. Avec _essai, tout est joué puis défait : l'aperçu passe par le même chemin que l'enregistrement.
CREATE FUNCTION public.heures_int_appliquer(_actions jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE x jsonb; v jsonb; r record; i integer := 0; t text; v_emp uuid; v_jour date; v_id uuid; v_motif text; v_qui text; v_phrases jsonb := '[]'; n_val integer := 0; n_cor integer := 0; n_dem integer := 0; n_sai integer := 0; n_equ integer := 0; n_rep integer := 0;
  v_ou text; h text; v_a integer; v_b integer;
BEGIN
  IF jsonb_typeof(_actions) IS DISTINCT FROM 'array' OR jsonb_array_length(_actions) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'De 1 à 120 gestes à la fois'; END IF;
  PERFORM set_config('app.heures_groupees', 'oui', true);
  FOR x IN SELECT q.value FROM jsonb_array_elements(_actions) q LOOP
    i := i + 1; t := x->>'type'; v_motif := nullif(btrim(coalesce(x->>'motif', '')), '');
    IF char_length(v_motif) > 300 THEN RAISE EXCEPTION 'Motif de 300 caractères au plus'; END IF;
    IF t IN ('valider','corriger','demander') THEN
      SELECT l.*, e.prenom || ' ' || e.nom AS qui, a.numero INTO r FROM public.heures_int_toutes l JOIN public.employes e ON e.id = l.employe_id LEFT JOIN public.affaires a ON a.id = l.affaire_id WHERE l.id = (x->>'id')::uuid;
      IF r.id IS NULL THEN RAISE EXCEPTION 'Ligne introuvable ou retirée : relire la page'; END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('heures:' || coalesce((SELECT e.profile_id FROM public.employes e WHERE e.id = r.employe_id), r.employe_id)::text || ':' || r.jour, 0));
      IF NOT public.heures_int_peut_valider(r.employe_id, r.jour, r.affaire_id, r.lieu, r.etape) THEN
        RAISE EXCEPTION '% le % : cette journée est validée par %', r.qui, to_char(r.jour, 'DD/MM'), coalesce((SELECT w.nom FROM public.heures_int_valideur(r.employe_id, r.jour, r.affaire_id, r.lieu, r.etape) w), 'la RH') USING ERRCODE = '42501'; END IF;
      IF x->>'maj' IS NOT NULL AND (x->>'maj')::timestamptz IS DISTINCT FROM (SELECT l.maj FROM public.heures_int_toutes l WHERE l.id = r.id) THEN RAISE EXCEPTION '% le % : la ligne a changé entre-temps, relire la page', r.qui, to_char(r.jour, 'DD/MM'); END IF;
      v_ou := coalesce(r.numero, CASE r.code WHEN 'atelier' THEN 'atelier ou dépôt' WHEN 'bureau' THEN 'réunion ou bureau' WHEN 'ecole' THEN 'école ou formation' WHEN 'conge' THEN 'congé' WHEN 'maladie' THEN 'arrêt maladie' ELSE 'pas travaillé' END);
    END IF;
    IF t = 'valider' THEN
      IF r.statut = 'valide' THEN CONTINUE; END IF;
      IF r.statut = 'rejete' THEN RAISE EXCEPTION '% le % : une correction est demandée, la personne doit renvoyer sa journée (ou corriger vous-même)', r.qui, to_char(r.jour, 'DD/MM'); END IF;
      IF r.genre = 'affaire' THEN UPDATE public.heures_saisies SET statut = 'valide', valide_par = auth.uid(), valide_le = now() WHERE id = r.id;
      ELSE UPDATE public.heures_hors_chantier SET statut = 'valide', valide_par = auth.uid(), valide_le = now(), maj_le = clock_timestamp() WHERE id = r.id; END IF;
      n_val := n_val + 1; v_id := r.id; v_emp := r.employe_id; v_jour := r.jour; h := format('%s h, validé', replace(trim_scale(r.heures)::text, '.', ','));
    ELSIF t = 'corriger' THEN
      IF r.statut = 'valide' AND v_motif IS NULL THEN RAISE EXCEPTION '% le % : déjà validé, dire pourquoi c''est corrigé', r.qui, to_char(r.jour, 'DD/MM'); END IF;
      v := public.heures_int_verifier(jsonb_build_object('affaire_id', r.affaire_id, 'code', r.code, 'lieu', coalesce(x->>'lieu', r.lieu), 'etape', r.etape, 'debut', x->>'debut', 'fin', x->>'fin', 'pause', x->'pause'), r.jour, r.employe_id);
      v_id := public.heures_int_ecrire(r.employe_id, r.jour, v, r.id, 'valide', 'chef');
      n_cor := n_cor + 1; v_emp := r.employe_id; v_jour := r.jour;
      h := format('%s h au lieu de %s h, validé', replace(trim_scale((v->>'heures')::numeric)::text, '.', ','), replace(trim_scale(r.heures)::text, '.', ','));
    ELSIF t = 'demander' THEN
      IF v_motif IS NULL THEN RAISE EXCEPTION '% le % : dire quoi corriger', r.qui, to_char(r.jour, 'DD/MM'); END IF;
      IF r.genre = 'affaire' THEN UPDATE public.heures_saisies SET statut = 'rejete', motif_rejet = v_motif, motif_rejet_lu_le = NULL, rejete_par = auth.uid(), rejete_le = now() WHERE id = r.id;
      ELSE UPDATE public.heures_hors_chantier SET statut = 'rejete', motif_rejet = v_motif, valide_par = NULL, valide_le = NULL, maj_le = clock_timestamp() WHERE id = r.id; END IF;
      n_dem := n_dem + 1; v_id := r.id; v_emp := r.employe_id; v_jour := r.jour; h := 'correction demandée';
    ELSIF t = 'saisir' THEN
      v_emp := (x->>'employe_id')::uuid; v_jour := (x->>'jour')::date;
      IF v_jour IS NULL OR v_jour > public.heures_int_aujourdhui() OR v_jour < public.heures_int_aujourdhui() - 62 THEN RAISE EXCEPTION 'Jour à venir ou trop ancien'; END IF;
      SELECT e.prenom || ' ' || e.nom INTO v_qui FROM public.employes e WHERE e.id = v_emp AND e.actif AND e.fusionne_dans IS NULL;
      IF v_qui IS NULL THEN RAISE EXCEPTION 'Personne inconnue ou inactive'; END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('heures:' || coalesce((SELECT e.profile_id FROM public.employes e WHERE e.id = v_emp), v_emp)::text || ':' || v_jour, 0));
      v := public.heures_int_verifier(x, v_jour, v_emp);
      IF NOT public.heures_int_peut_valider(v_emp, v_jour, (v->>'affaire_id')::uuid, v->>'lieu', v->>'etape') THEN
        RAISE EXCEPTION '% le % : ces heures sont validées par %', v_qui, to_char(v_jour, 'DD/MM'), coalesce((SELECT w.nom FROM public.heures_int_valideur(v_emp, v_jour, (v->>'affaire_id')::uuid, v->>'lieu', v->>'etape') w), 'la RH') USING ERRCODE = '42501'; END IF;
      IF EXISTS (SELECT 1 FROM public.heures_int_toutes l WHERE l.employe_id = v_emp AND l.jour = v_jour AND coalesce(l.affaire_id::text, l.code) = coalesce(v->>'affaire_id', v->>'code')) THEN
        RAISE EXCEPTION '% le % : une ligne existe déjà, la corriger plutôt', v_qui, to_char(v_jour, 'DD/MM'); END IF;
      v_a := extract(epoch FROM (v->>'debut')::time)::integer / 60; v_b := extract(epoch FROM (v->>'fin')::time)::integer / 60; IF v_b <= v_a THEN v_b := v_b + 1440; END IF;
      IF EXISTS (SELECT 1 FROM public.heures_int_toutes l, LATERAL (SELECT extract(epoch FROM l.debut)::integer / 60 AS d, extract(epoch FROM l.fin)::integer / 60 AS f) m
          WHERE l.employe_id = v_emp AND l.jour = v_jour AND v_a IS NOT NULL AND m.d IS NOT NULL AND int4range(v_a, v_b) && int4range(m.d, CASE WHEN m.f <= m.d THEN m.f + 1440 ELSE m.f END)) THEN
        RAISE EXCEPTION '% le % : ce créneau chevauche une autre ligne de la journée', v_qui, to_char(v_jour, 'DD/MM'); END IF;
      SELECT s.id INTO v_id FROM public.heures_saisies s WHERE v->>'code' IS NULL AND s.employe_id = v_emp AND s.date = v_jour AND s.affaire_id = (v->>'affaire_id')::uuid AND s.statut::text = 'brouillon' ORDER BY s.created_at LIMIT 1;
      v_id := public.heures_int_ecrire(v_emp, v_jour, v, v_id, 'valide', 'chef');
      INSERT INTO public.heures_journees (employe_id, jour, repas_non_fourni, source) VALUES (v_emp, v_jour, coalesce((x->>'repas_non_fourni')::boolean, false), 'chef')
        ON CONFLICT (employe_id, jour) DO UPDATE SET repas_non_fourni = coalesce((x->>'repas_non_fourni')::boolean, heures_journees.repas_non_fourni), maj_le = now();
      n_sai := n_sai + 1; r := NULL; v_ou := coalesce(v->>'numero', CASE v->>'code' WHEN 'atelier' THEN 'atelier ou dépôt' WHEN 'bureau' THEN 'réunion ou bureau' WHEN 'ecole' THEN 'école ou formation' WHEN 'conge' THEN 'congé' WHEN 'maladie' THEN 'arrêt maladie' ELSE 'pas travaillé' END);
      h := format('%s h, saisi et validé', replace(trim_scale((v->>'heures')::numeric)::text, '.', ','));
    ELSIF t = 'repas' THEN
      v_emp := (x->>'employe_id')::uuid; v_jour := (x->>'jour')::date; v_id := NULL; v_ou := 'repas';
      SELECT l.employe_id INTO v_emp FROM public.heures_int_toutes l WHERE l.employe_id = v_emp AND l.jour = v_jour AND public.heures_int_peut_valider(l.employe_id, l.jour, l.affaire_id, l.lieu, l.etape) LIMIT 1;
      IF v_emp IS NULL THEN RAISE EXCEPTION 'Repas : journée absente, ou validée par un autre chef' USING ERRCODE = '42501'; END IF;
      INSERT INTO public.heures_journees (employe_id, jour, repas_non_fourni, source) VALUES (v_emp, v_jour, (x->>'valeur')::boolean, 'chef') ON CONFLICT (employe_id, jour) DO UPDATE SET repas_non_fourni = (x->>'valeur')::boolean, maj_le = now();
      n_rep := n_rep + 1; h := CASE WHEN (x->>'valeur')::boolean THEN 'pas de repas fourni' ELSE 'repas fourni' END;
    ELSIF t = 'demander_personne' THEN
      v_emp := (x->>'employe_id')::uuid; v_jour := (x->>'jour')::date; v_id := (x->>'etape_id')::uuid;
      IF NOT (public.user_has_cap('dispos.view') AND (public.user_has_cap('planning.edit') OR public.user_has_cap('heures.valider'))) THEN RAISE EXCEPTION 'Demander une personne : droit refusé' USING ERRCODE = '42501'; END IF;
      SELECT a.numero INTO v_ou FROM public.affaire_etapes_logistiques s JOIN public.affaires a ON a.id = s.affaire_id WHERE s.id = v_id AND s.statut::text <> 'annule' AND v_jour BETWEEN s.date_debut AND coalesce(s.date_fin, s.date_debut) AND v_jour >= public.heures_int_aujourdhui();
      IF v_ou IS NULL THEN RAISE EXCEPTION 'Étape ou jour introuvable'; END IF;
      IF NOT EXISTS (SELECT 1 FROM public.employes e WHERE e.id = v_emp AND e.actif) THEN RAISE EXCEPTION 'Personne inconnue ou inactive'; END IF;
      IF EXISTS (SELECT 1 FROM public.assignations s WHERE s.etape_logistique_id = v_id AND s.date = v_jour AND s.employe_id = v_emp) THEN CONTINUE; END IF;
      INSERT INTO public.equipe_demandes (etape_id, jour, employe_id, demande_par) VALUES (v_id, v_jour, v_emp, auth.uid()) ON CONFLICT DO NOTHING;
      n_equ := n_equ + 1; h := 'demandé à la logistique';
    ELSE RAISE EXCEPTION 'Geste inconnu'; END IF;
    SELECT e.prenom || ' ' || e.nom INTO v_qui FROM public.employes e WHERE e.id = v_emp;
    INSERT INTO public.heures_journal (par, par_connecteur, action, employe_id, jour, ligne_id, detail) VALUES (auth.uid(), auth.jwt()->>'client_id' IS NOT NULL, t, v_emp, v_jour, v_id, jsonb_strip_nulls(jsonb_build_object('ou', v_ou, 'effet', h, 'motif', v_motif)));
    v_phrases := v_phrases || to_jsonb(format('%s, %s, %s : %s', v_qui, to_char(v_jour, 'DD/MM'), v_ou, h));
  END LOOP;
  PERFORM set_config('app.heures_groupees', '', true);
  RETURN jsonb_build_object('validees', n_val, 'corrigees', n_cor, 'demandees', n_dem, 'saisies', n_sai, 'repas', n_rep, 'equipe', n_equ, 'phrases', v_phrases);
END $f$;

CREATE FUNCTION public.heures_equipe_enregistrer(_actions jsonb, _essai boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r jsonb;
BEGIN
  PERFORM public.heures_int_ecriture('heures_equipe_enregistrer', _essai);
  IF NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF NOT coalesce(_essai, false) THEN RETURN public.heures_int_appliquer(_actions); END IF;
  BEGIN
    r := public.heures_int_appliquer(_actions);
    RAISE EXCEPTION USING ERRCODE = 'HX001', MESSAGE = 'essai';
  EXCEPTION WHEN SQLSTATE 'HX001' THEN RETURN r || jsonb_build_object('essai', true); END;
END $f$;

CREATE FUNCTION public.equipe_demande_traiter(_id uuid, _accepter boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE q public.equipe_demandes;
BEGIN
  IF NOT public.planning_terrain_ecrire_autorise() THEN RAISE EXCEPTION 'Réservé à la logistique et aux administrateurs' USING ERRCODE = '42501'; END IF;
  SELECT * INTO q FROM public.equipe_demandes WHERE id = _id FOR UPDATE;
  IF q.id IS NULL OR q.statut <> 'demandee' THEN RAISE EXCEPTION 'Demande déjà traitée'; END IF;
  IF _accepter THEN PERFORM public.planning_terrain_affecter(q.etape_id, q.jour, q.employe_id, 'employe', 'equipier'); END IF;
  UPDATE public.equipe_demandes SET statut = CASE WHEN _accepter THEN 'acceptee' ELSE 'refusee' END, traite_par = auth.uid(), traite_le = now() WHERE id = _id;
  RETURN jsonb_build_object('id', _id, 'statut', CASE WHEN _accepter THEN 'acceptee' ELSE 'refusee' END);
END $f$;

-- Ce qui attend la personne connectée (pastille du menu, « À faire »).
CREATE FUNCTION public.heures_equipe_compte() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_auj date := public.heures_int_aujourdhui();
BEGIN
  IF auth.uid() IS NULL THEN RETURN jsonb_build_object('a_valider', 0, 'telephones', 0); END IF;
  RETURN jsonb_build_object(
    'a_valider', (SELECT count(*) FROM public.heures_int_toutes l WHERE l.statut = 'soumis' AND l.jour BETWEEN v_auj - 45 AND v_auj AND EXISTS (SELECT 1 FROM public.heures_int_valideur(l.employe_id, l.jour, l.affaire_id, l.lieu, l.etape) v WHERE v.chef = auth.uid())),
    'telephones', CASE WHEN public.heures_int_total() OR EXISTS (SELECT 1 FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE x.profile_id = auth.uid())
      THEN (SELECT count(*) FROM public.heures_telephones t WHERE t.statut = 'demande') ELSE 0 END);
END $f$;

-- 13. Le chargé d'affaires : le total par métier, sans aucun nom.
CREATE FUNCTION public.heures_affaire_totaux(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.heures_int_total() OR public.has_role(auth.uid(), 'bureau_etude') OR EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND auth.uid() IN (a.charge_affaires_id, a.chef_projet_id))) THEN
    RAISE EXCEPTION 'Heures de ce chantier : réservé au chef de projet, au chargé d''affaires et au bureau d''études' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('affaire_id', _affaire, 'metiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('metier_id', z.mid, 'metier', z.libelle, 'validees', trim_scale(z.v), 'a_valider', trim_scale(z.s), 'personnes', z.n, 'derniere', z.d) ORDER BY z.ordre), '[]'::jsonb) FROM (
    SELECT m.id AS mid, m.libelle, m.ordre, coalesce(sum(l.heures) FILTER (WHERE l.statut = 'valide'), 0) AS v, coalesce(sum(l.heures) FILTER (WHERE l.statut = 'soumis'), 0) AS s, count(DISTINCT l.employe_id) AS n, max(l.jour) AS d
    FROM public.heures_int_toutes l JOIN public.employes e ON e.id = l.employe_id JOIN public.metiers m ON m.id = e.metier_principal_id WHERE l.affaire_id = _affaire AND l.statut IN ('valide','soumis') GROUP BY 1, 2, 3) z));
END $f$;

-- 14. Réglages : chefs par défaut, téléphones à confirmer, régimes, mois arrêté.
CREATE FUNCTION public.heures_reglages() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_total boolean := public.heures_int_total(); v_chef boolean;
BEGIN
  v_chef := EXISTS (SELECT 1 FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE x.profile_id = auth.uid());
  IF auth.uid() IS NULL OR NOT (v_total OR v_chef) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('total', v_total,
    'chefs', (SELECT coalesce(jsonb_agg(jsonb_build_object('perimetre', z.perimetre, 'metier_id', z.mid, 'metier', z.libelle, 'employe_id', h.employe_id, 'chef', c.prenom || ' ' || c.nom, 'chef_compte', c.profile_id IS NOT NULL, 'remplacant_id', h.remplacant_id, 'remplacant', y.prenom || ' ' || y.nom) ORDER BY z.o), '[]'::jsonb)
      FROM (SELECT 'terrain' AS perimetre, NULL::integer AS mid, 'Montage et démontage' AS libelle, 0 AS o UNION ALL SELECT 'atelier', m.id, m.libelle, m.ordre FROM public.metiers m WHERE m.code NOT IN ('machiniste','logistique','suivi_projet')) z
      LEFT JOIN public.heures_chefs h ON h.perimetre = z.perimetre AND h.metier_id IS NOT DISTINCT FROM z.mid LEFT JOIN public.employes c ON c.id = h.employe_id LEFT JOIN public.employes y ON y.id = h.remplacant_id),
    'telephone', (SELECT o.valeur FROM public.heures_options o WHERE o.cle = 'telephone'),
    -- Toutes les personnes qui ont ouvert la page Dispos sur un téléphone ; statut vide = pas encore d'accès aux heures.
    'telephones', (SELECT coalesce(jsonb_agg(jsonb_build_object('intervenant_id', i.id, 'personne', i.prenom || ' ' || i.nom, 'telephone', i.telephone, 'fiche', e.prenom || ' ' || e.nom, 'metier', m.libelle, 'statut', t.statut, 'demande_le', t.demande_le) ORDER BY t.statut IS NOT DISTINCT FROM 'demande' DESC, i.prenom, i.nom), '[]'::jsonb)
      FROM public.dispos_intervenants i LEFT JOIN public.heures_telephones t ON t.intervenant_id = i.id AND t.jeton_hash = i.jeton_hash LEFT JOIN public.employes e ON e.id = i.employe_id AND e.actif LEFT JOIN public.metiers m ON m.id = e.metier_principal_id WHERE i.actif AND i.jeton_hash IS NOT NULL));
END $f$;

CREATE FUNCTION public.heures_chef_definir(_perimetre text, _metier integer, _employe uuid, _remplacant uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE e uuid;
BEGIN
  PERFORM public.heures_int_ecriture('heures_chef_definir', false);
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  FOREACH e IN ARRAY ARRAY[_employe, _remplacant] LOOP
    IF e IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.employes x WHERE x.id = e AND x.actif AND x.profile_id IS NOT NULL AND public.heures_int_compte_actif(x.profile_id)) THEN RAISE EXCEPTION 'Un chef doit avoir une fiche active reliée à un compte'; END IF; END LOOP;
  IF _employe IS NULL THEN DELETE FROM public.heures_chefs WHERE perimetre = _perimetre AND metier_id IS NOT DISTINCT FROM _metier;
  ELSE
    INSERT INTO public.heures_chefs (perimetre, metier_id, employe_id, remplacant_id, maj_par) VALUES (_perimetre, _metier, _employe, _remplacant, auth.uid())
      ON CONFLICT (perimetre, (coalesce(metier_id, 0))) DO UPDATE SET employe_id = EXCLUDED.employe_id, remplacant_id = EXCLUDED.remplacant_id, maj_le = now(), maj_par = auth.uid();
  END IF;
  INSERT INTO public.heures_journal (par, action, employe_id, detail) VALUES (auth.uid(), 'chef', _employe, jsonb_build_object('perimetre', _perimetre, 'metier', _metier, 'remplacant', _remplacant));
  RETURN public.heures_reglages();
END $f$;

CREATE FUNCTION public.heures_telephones_decider(_ids uuid[], _confirmer boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE n integer; v_chef boolean;
BEGIN
  PERFORM public.heures_int_ecriture('heures_telephones_decider', false);
  v_chef := EXISTS (SELECT 1 FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE x.profile_id = auth.uid());
  IF NOT (public.heures_int_total() OR v_chef) THEN RAISE EXCEPTION 'Réservé aux chefs, à la RH et aux administrateurs' USING ERRCODE = '42501'; END IF;
  IF coalesce(cardinality(_ids), 0) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'De 1 à 200 téléphones'; END IF;
  IF _confirmer AND EXISTS (SELECT 1 FROM public.dispos_intervenants i WHERE i.id = ANY (_ids) AND NOT EXISTS (SELECT 1 FROM public.employes e WHERE e.id = i.employe_id AND e.actif)) THEN
    RAISE EXCEPTION 'Une de ces personnes n''est pas reliée à une fiche salarié : la relier d''abord dans Disponibilités intervenants'; END IF;
  -- On ne confirme pas son propre téléphone.
  IF EXISTS (SELECT 1 FROM public.dispos_intervenants i JOIN public.employes e ON e.id = i.employe_id WHERE i.id = ANY (_ids) AND e.profile_id = auth.uid()) AND NOT public.heures_int_total() THEN RAISE EXCEPTION 'Votre propre téléphone est à confirmer par un autre' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.heures_telephones (intervenant_id, jeton_hash, statut, decide_par, decide_le)
    SELECT i.id, i.jeton_hash, CASE WHEN _confirmer THEN 'confirme' ELSE 'refuse' END, auth.uid(), now() FROM public.dispos_intervenants i WHERE i.id = ANY (_ids) AND i.actif AND i.jeton_hash IS NOT NULL
    ON CONFLICT (intervenant_id) DO UPDATE SET jeton_hash = EXCLUDED.jeton_hash, statut = EXCLUDED.statut, decide_par = EXCLUDED.decide_par, decide_le = EXCLUDED.decide_le;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO public.heures_journal (par, action, detail) VALUES (auth.uid(), CASE WHEN _confirmer THEN 'telephone_confirme' ELSE 'telephone_refuse' END, jsonb_build_object('intervenants', to_jsonb(_ids), 'nb', n));
  RETURN public.heures_reglages();
END $f$;

CREATE FUNCTION public.heures_option_definir(_cle text, _valeur text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.heures_int_ecriture('heures_option_definir', false);
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  UPDATE public.heures_options SET valeur = _valeur, maj_le = now(), maj_par = auth.uid() WHERE cle = _cle;
  IF NOT FOUND THEN RAISE EXCEPTION 'Réglage inconnu'; END IF;
  INSERT INTO public.heures_journal (par, action, detail) VALUES (auth.uid(), 'option', jsonb_build_object('cle', _cle, 'valeur', _valeur));
  RETURN public.heures_reglages();
END $f$;

CREATE FUNCTION public.heures_regime_definir(_employe uuid, _regime text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM public.heures_int_ecriture('heures_regime_definir', false);
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.heures_regimes (employe_id, regime, maj_par) VALUES (_employe, _regime, auth.uid()) ON CONFLICT (employe_id) DO UPDATE SET regime = EXCLUDED.regime, maj_le = now(), maj_par = auth.uid();
  INSERT INTO public.heures_journal (par, action, employe_id, detail) VALUES (auth.uid(), 'regime', _employe, jsonb_build_object('regime', _regime));
END $f$;

-- Le mois, pour la RH et les administrateurs : semaines entières autour du mois, pour les heures supplémentaires. Aucun taux.
CREATE FUNCTION public.heures_mois_lire(_mois date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE m date := date_trunc('month', _mois)::date; f date := (date_trunc('month', _mois) + interval '1 month - 1 day')::date; du date; au date; v_auj date := public.heures_int_aujourdhui();
BEGIN
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  IF m IS NULL THEN RAISE EXCEPTION 'Mois obligatoire'; END IF;
  du := date_trunc('week', m)::date; au := date_trunc('week', f)::date + 6;
  RETURN (WITH l AS MATERIALIZED (SELECT * FROM public.heures_int_toutes t WHERE t.jour BETWEEN du AND au),
    p AS MATERIALIZED (SELECT * FROM public.heures_int_prevu(m, least(f, v_auj)) q WHERE q.code IS NULL),
    q AS (SELECT l.employe_id FROM l UNION SELECT p.employe_id FROM p)
    SELECT jsonb_build_object('mois', m, 'du', m, 'au', f, 'aujourdhui', v_auj, 'arrete', (SELECT jsonb_build_object('le', z.arrete_le, 'par', public.heures_int_nom(z.arrete_par)) FROM public.heures_mois z WHERE z.mois = m AND z.arrete),
      'personnes', coalesce(jsonb_agg(public.heures_int_personne(e.id) || jsonb_build_object('matricule', e.matricule_silae, 'contrat', e.type_contrat, 'regime_connu', EXISTS (SELECT 1 FROM public.heures_regimes g WHERE g.employe_id = e.id),
        'lignes', (SELECT coalesce(jsonb_agg(jsonb_build_object('jour', l.jour, 'affaire', a.numero, 'code', l.code, 'heures', trim_scale(l.heures), 'nuit', trim_scale(l.nuit), 'statut', l.statut) ORDER BY l.jour, l.debut), '[]'::jsonb) FROM l LEFT JOIN public.affaires a ON a.id = l.affaire_id WHERE l.employe_id = e.id),
        'repas', (SELECT coalesce(jsonb_agg(j.jour ORDER BY j.jour), '[]'::jsonb) FROM public.heures_journees j WHERE j.employe_id = e.id AND j.jour BETWEEN m AND f AND j.repas_non_fourni),
        'manques', (SELECT coalesce(jsonb_agg(DISTINCT p.jour), '[]'::jsonb) FROM p WHERE p.employe_id = e.id AND NOT EXISTS (SELECT 1 FROM l WHERE l.employe_id = e.id AND l.jour = p.jour))) ORDER BY e.nom, e.prenom), '[]'::jsonb))
    FROM q JOIN public.employes e ON e.id = q.employe_id);
END $f$;

-- L'année des permanents annualisés : heures validées par semaine, jours d'absence. Le calcul (1 607 h, 46 h, repos) se fait dans src/lib/regles-heures.ts.
CREATE FUNCTION public.heures_annee_lire(_an integer) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE du date; au date;
BEGIN
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  IF _an IS NULL OR _an NOT BETWEEN 2026 AND 2100 THEN RAISE EXCEPTION 'Année invalide'; END IF;
  du := make_date(_an, 1, 1); au := make_date(_an, 12, 31);
  RETURN jsonb_build_object('an', _an, 'personnes', (SELECT coalesce(jsonb_agg(public.heures_int_personne(e.id) || jsonb_build_object('matricule', e.matricule_silae, 'entree', e.date_entree, 'sortie', e.date_sortie,
      'semaines', (SELECT coalesce(jsonb_object_agg(z.s, trim_scale(z.h)), '{}'::jsonb) FROM (SELECT date_trunc('week', t.jour)::date AS s, sum(t.heures) AS h FROM public.heures_int_toutes t WHERE t.employe_id = e.id AND t.statut = 'valide' AND t.jour BETWEEN du AND au GROUP BY 1) z),
      'absences', (SELECT coalesce(jsonb_agg(jsonb_build_object('jour', t.jour, 'code', t.code) ORDER BY t.jour), '[]'::jsonb) FROM public.heures_int_toutes t WHERE t.employe_id = e.id AND t.statut = 'valide' AND t.code IN ('conge','maladie') AND t.jour BETWEEN du AND au),
      'a_valider', (SELECT count(*) FROM public.heures_int_toutes t WHERE t.employe_id = e.id AND t.statut <> 'valide' AND t.jour BETWEEN du AND au)) ORDER BY e.nom, e.prenom), '[]'::jsonb)
    FROM public.employes e JOIN public.heures_regimes r ON r.employe_id = e.id AND r.regime = 'annualise' WHERE e.fusionne_dans IS NULL));
END $f$;

CREATE FUNCTION public.heures_mois_arreter(_mois date, _arreter boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE m date := date_trunc('month', _mois)::date; n integer;
BEGIN
  PERFORM public.heures_int_ecriture('heures_mois_arreter', false);
  IF NOT public.heures_int_total() THEN RAISE EXCEPTION 'Réservé aux administrateurs et à la RH' USING ERRCODE = '42501'; END IF;
  IF m IS NULL OR m > public.heures_int_aujourdhui() THEN RAISE EXCEPTION 'Mois à venir'; END IF;
  IF _arreter THEN
    SELECT count(*) INTO n FROM public.heures_int_toutes l WHERE l.jour >= m AND l.jour < (m + interval '1 month')::date AND l.statut <> 'valide';
    IF n > 0 THEN RAISE EXCEPTION 'Il reste % ligne(s) à valider ou à corriger dans ce mois', n; END IF;
  END IF;
  INSERT INTO public.heures_mois (mois, arrete, arrete_par) VALUES (m, _arreter, auth.uid()) ON CONFLICT (mois) DO UPDATE SET arrete = EXCLUDED.arrete, arrete_le = now(), arrete_par = auth.uid();
  INSERT INTO public.heures_journal (par, action, jour, detail) VALUES (auth.uid(), CASE WHEN _arreter THEN 'mois_arrete' ELSE 'mois_rouvert' END, m, '{}');
  RETURN jsonb_build_object('mois', m, 'arrete', _arreter);
END $f$;

-- 14 bis. Connecteur Claude : l'aperçu joue les gestes à blanc, la confirmation les enregistre si rien n'a bougé entre-temps.
CREATE FUNCTION public.heures_equipe_empreinte(_actions jsonb) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR jsonb_typeof(_actions) IS DISTINCT FROM 'array' OR jsonb_array_length(_actions) > 120 THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN (WITH c AS (SELECT t.employe_id, t.jour FROM jsonb_array_elements(_actions) x JOIN public.heures_int_toutes t ON t.id::text = x.value->>'id'
      UNION SELECT coalesce((x.value->>'employe_id')::uuid, public.heures_int_ma_fiche()), (x.value->>'jour')::date FROM jsonb_array_elements(_actions) x WHERE x.value->>'jour' IS NOT NULL)
    SELECT md5(auth.uid()::text || coalesce(string_agg(t.id::text || t.statut || t.maj::text, ',' ORDER BY t.id), 'vide')) FROM c JOIN public.heures_int_toutes t ON t.employe_id = c.employe_id AND t.jour = c.jour);
END $f$;

CREATE FUNCTION public.mcp_heures_equipe_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r jsonb;
BEGIN
  PERFORM public.mcp_charge_affaires_garde('heures_equipe_enregistrer', _p, ARRAY['mode','actions','empreinte']);
  IF _affaire_id IS NOT NULL THEN RAISE EXCEPTION 'Cible incohérente'; END IF;
  IF public.heures_equipe_empreinte(_p->'actions') IS DISTINCT FROM _p->>'empreinte' THEN RAISE EXCEPTION 'Données changées : demander un nouvel aperçu'; END IF;
  r := public.heures_equipe_enregistrer(_p->'actions', false);
  RETURN r - 'phrases' || jsonb_build_object('enregistrees', jsonb_array_length(r->'phrases'));
END $f$;

CREATE FUNCTION public.mcp_heures_moi_confirme(_affaire_id uuid, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r jsonb;
BEGIN
  PERFORM public.mcp_charge_affaires_garde('heures_moi_envoyer', _p, ARRAY['mode','jour','lignes','repas_non_fourni','mot','empreinte']);
  IF _affaire_id IS NOT NULL THEN RAISE EXCEPTION 'Cible incohérente'; END IF;
  IF public.heures_equipe_empreinte(jsonb_build_array(jsonb_build_object('jour', _p->>'jour'))) IS DISTINCT FROM _p->>'empreinte' THEN RAISE EXCEPTION 'Données changées : demander un nouvel aperçu'; END IF;
  r := public.heures_moi_envoyer((_p->>'jour')::date, _p->'lignes', coalesce((_p->>'repas_non_fourni')::boolean, false), _p->>'mot', false);
  RETURN jsonb_build_object('jour', _p->>'jour', 'total_semaine', r->'semaine'->'total');
END $f$;

-- Une seule lecture pour le connecteur, sans les champs vides (réponses courtes). Les droits sont ceux de chaque fonction.
CREATE FUNCTION public.mcp_heures_lire(_vue text, _date date DEFAULT NULL, _affaire uuid DEFAULT NULL, _recherche text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r jsonb; d date := coalesce(_date, public.heures_int_aujourdhui());
BEGIN
  IF auth.uid() IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  r := CASE _vue WHEN 'moi' THEN public.heures_moi(d) WHEN 'jour' THEN public.heures_equipe_jour(d) WHEN 'semaine' THEN public.heures_equipe_semaine(d) WHEN 'prochaine' THEN public.heures_equipe_prochaine(_date)
    WHEN 'personnes' THEN jsonb_build_object('personnes', public.heures_equipe_personnes(d)) WHEN 'chantiers' THEN jsonb_build_object('chantiers', public.heures_chantiers(_recherche)) WHEN 'compte' THEN public.heures_equipe_compte()
    WHEN 'affaire' THEN public.heures_affaire_totaux(_affaire) WHEN 'mois' THEN public.heures_mois_lire(d) WHEN 'annee' THEN public.heures_annee_lire(extract(year FROM d)::integer) WHEN 'reglages' THEN public.heures_reglages() - 'telephones' END;
  IF r IS NULL THEN RAISE EXCEPTION 'Vue inconnue'; END IF;
  RETURN jsonb_strip_nulls(r) || jsonb_build_object('version', public.heures_module_version());
END $f$;

-- Vrai quand la partie B a ouvert les deux outils au connecteur.
CREATE FUNCTION public.mcp_heures_equipe_prete() RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $f$
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid = 'public.mcp_assert_write(text)'::regprocedure AND p.prosrc LIKE '%heures_equipe_enregistrer%') $f$;

-- Pour les règles d'accès de la partie B.
CREATE FUNCTION public.heures_peut_lire(_employe uuid, _jour date, _affaire uuid, _lieu text, _etape text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM (SELECT 1) u LEFT JOIN LATERAL public.heures_int_valideur(_employe, _jour, _affaire, _lieu, _etape) v ON true WHERE public.heures_int_droit(_employe, _affaire, v.chef, v.remplacant) IS NOT NULL) $f$;
CREATE FUNCTION public.heures_peut_valider(_employe uuid, _jour date, _affaire uuid, _lieu text, _etape text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.heures_int_peut_valider(_employe, _jour, _affaire, _lieu, _etape) $f$;
CREATE FUNCTION public.heures_voit_tout() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT public.heures_int_total() $f$;

-- 1 : partie A seule, les écrans restent fermés. 2 : partie B appliquée, le module est en service.
CREATE FUNCTION public.heures_module_version() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$ SELECT 1 $f$;

-- Requêtes courtes : la compilation à la volée coûterait plus que la requête.
ALTER FUNCTION public.heures_equipe_jour(date) SET jit TO 'off';
ALTER FUNCTION public.heures_equipe_semaine(date) SET jit TO 'off';
ALTER FUNCTION public.heures_equipe_prochaine(date) SET jit TO 'off';
ALTER FUNCTION public.heures_equipe_compte() SET jit TO 'off';
ALTER FUNCTION public.heures_mois_lire(date) SET jit TO 'off';
ALTER FUNCTION public.heures_moi(date) SET jit TO 'off';
ALTER FUNCTION public.mcp_heures_lire(text, date, uuid, text) SET jit TO 'off';

-- 15. Qui peut appeler quoi : le téléphone quatre fonctions, un compte les siennes, personne les fonctions internes.
DO $d$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS f, p.proname AS n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND (p.proname ~ '^heures_(int|public|moi|chantiers|equipe|affaire_totaux|reglages|chef_definir|telephones_decider|option_definir|regime_definir|annee_lire|mois|journal_fige|module_version|peut_|voit_tout)' OR p.proname IN ('equipe_demande_traiter','mcp_heures_equipe_confirme','mcp_heures_moi_confirme','mcp_heures_equipe_prete','mcp_heures_lire')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.f);
    IF r.n !~ '^heures_(int_|mois_verrou|journal_fige)' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.f); END IF;
    IF r.n ~ '^heures_(public_|module_version)' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon', r.f); END IF;
  END LOOP;
END $d$;

-- 16. Les quatre chefs par défaut retenus par Gabin le 28/12/2026, modifiables dans la page Réglages des heures.
INSERT INTO public.heures_chefs (perimetre, metier_id, employe_id)
SELECT c.perimetre, m.id, e.id FROM (VALUES ('atelier','peinture','TINGRY','Olivier'), ('atelier','metallerie','SZMIDT','Patrick'), ('atelier','construction','ARECCHIA','Claude'), ('terrain',NULL,'DESENCLOS','Raoul')) c(perimetre, code, nom, prenom)
JOIN public.employes e ON e.nom = c.nom AND e.prenom = c.prenom AND e.actif AND e.profile_id IS NOT NULL AND e.fusionne_dans IS NULL LEFT JOIN public.metiers m ON m.code = c.code
ON CONFLICT DO NOTHING;
