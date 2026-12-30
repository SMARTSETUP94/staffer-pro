-- Lot 2.22, treizième partie (30/12/2026). Deux choses :
--   1. les renforts : roads, intérimaires et sous-traitants déclarés par un chef (une société, un nombre de personnes, des horaires), sans fausse fiche salarié ;
--   2. leur contrôle, et celui des auto-entrepreneurs : heures notées, facture reçue, papiers qui manquent.
-- Des ajouts seulement. Aucun montant. Aucune donnée existante touchée.

-- 1. Renforts. L'annuaire des sociétés est celui de la comptabilité, où leurs papiers sont déjà suivis. Un auto-entrepreneur qui a une fiche salarié y est relié par elle.
ALTER TABLE public.compta_fournisseurs ADD COLUMN employe_id uuid UNIQUE REFERENCES public.employes(id);
CREATE TABLE public.heures_renforts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), jour date NOT NULL, affaire_id uuid NOT NULL REFERENCES public.affaires(id), fournisseur_id uuid NOT NULL REFERENCES public.compta_fournisseurs(id),
  genre text NOT NULL CHECK (genre IN ('road','interim','independant','autre')), metier_id integer REFERENCES public.metiers(id), lieu text NOT NULL CHECK (lieu IN ('atelier','terrain')), nombre integer NOT NULL CHECK (nombre BETWEEN 1 AND 60),
  debut time NOT NULL, fin time NOT NULL, pause integer NOT NULL DEFAULT 0 CHECK (pause BETWEEN 0 AND 300), heures numeric(5,2) NOT NULL CHECK (heures > 0 AND heures <= 18), nuit numeric(5,2) NOT NULL DEFAULT 0,
  noms text CHECK (char_length(noms) <= 300), mot text CHECK (char_length(mot) <= 300), par uuid NOT NULL, le timestamptz NOT NULL DEFAULT now(), maj_le timestamptz NOT NULL DEFAULT now(), retire_le timestamptz, retire_par uuid, retire_motif text CHECK (char_length(retire_motif) <= 300));
COMMENT ON TABLE public.heures_renforts IS 'Personnes d''une autre société, déclarées par un chef : « heures » et « nuit » valent pour une personne, « nombre » les multiplie. Jamais dans la paie, jamais un montant.';
CREATE INDEX heures_renforts_jour ON public.heures_renforts (jour) WHERE retire_le IS NULL;
CREATE INDEX heures_renforts_affaire ON public.heures_renforts (affaire_id) WHERE retire_le IS NULL;
CREATE INDEX heures_renforts_societe ON public.heures_renforts (fournisseur_id, jour) WHERE retire_le IS NULL;
-- Une facture reçue, face aux heures du mois : son numéro et ce qu'elle compte, en heures ou en jours. Jamais un montant.
CREATE TABLE public.heures_controles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), mois date NOT NULL CHECK (mois = date_trunc('month', mois)::date), fournisseur_id uuid REFERENCES public.compta_fournisseurs(id), employe_id uuid REFERENCES public.employes(id), CHECK (num_nonnulls(fournisseur_id, employe_id) = 1),
  facture text NOT NULL CHECK (char_length(btrim(facture)) BETWEEN 1 AND 80), quantite numeric(7,2) NOT NULL CHECK (quantite >= 0 AND quantite <= 5000), unite text NOT NULL CHECK (unite IN ('heures','jours')), note text CHECK (char_length(note) <= 300), par uuid NOT NULL, le timestamptz NOT NULL DEFAULT now(), retire_le timestamptz);
CREATE INDEX heures_controles_mois ON public.heures_controles (mois) WHERE retire_le IS NULL;
ALTER TABLE public.heures_renforts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.heures_controles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.heures_renforts, public.heures_controles FROM PUBLIC, anon, authenticated;
-- Un mois arrêté ne bouge plus, renforts compris.
CREATE TRIGGER trg_heures_renforts_mois BEFORE INSERT OR DELETE OR UPDATE ON public.heures_renforts FOR EACH ROW EXECUTE FUNCTION public.heures_mois_verrou();

-- Qui déclare : la RH et la direction ; les chefs de métier et de montage ; le chef du jour ; ceux qui sont nommés sur le chantier ; son chef de projet et son chargé d'affaires.
CREATE FUNCTION public.heures_int_renfort_droit(_affaire uuid, _jour date) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND public.heures_int_compte_actif(auth.uid()) AND (public.heures_int_total()
    OR EXISTS (SELECT 1 FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE x.profile_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND auth.uid() IN (a.chef_projet_id, a.charge_affaires_id, a.responsable_montage_id, a.responsable_demontage_id))
    OR EXISTS (SELECT 1 FROM public.affaire_roles r JOIN public.employes x ON x.id = r.employe_id WHERE r.affaire_id = _affaire AND x.profile_id = auth.uid() AND r.role::text IN ('chef_constructeur','chef_finition','chef_montage','chef_demontage'))
    OR EXISTS (SELECT 1 FROM public.assignations s JOIN public.employes x ON x.id = s.employe_id WHERE s.affaire_id = _affaire AND s.date = _jour AND s.est_chef_jour AND x.profile_id = auth.uid())) $$;
-- La même question sans chantier : ce compte peut-il en déclarer quelque part ce jour-là ? L'écran montre le bouton et l'annuaire à eux seuls.
CREATE FUNCTION public.heures_int_renfort_compte(_jour date) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND public.heures_int_compte_actif(auth.uid()) AND (public.heures_int_total()
    OR EXISTS (SELECT 1 FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE x.profile_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.affaires a WHERE a.phase = 'signe' AND a.archived_at IS NULL AND auth.uid() IN (a.chef_projet_id, a.charge_affaires_id, a.responsable_montage_id, a.responsable_demontage_id))
    OR EXISTS (SELECT 1 FROM public.affaire_roles r JOIN public.employes x ON x.id = r.employe_id WHERE x.profile_id = auth.uid() AND r.role::text IN ('chef_constructeur','chef_finition','chef_montage','chef_demontage'))
    OR EXISTS (SELECT 1 FROM public.assignations s JOIN public.employes x ON x.id = s.employe_id WHERE s.date = _jour AND s.est_chef_jour AND x.profile_id = auth.uid())) $$;

CREATE FUNCTION public.heures_int_societe(_x jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v uuid := nullif(_x->>'societe_id', '')::uuid; n text := nullif(btrim(regexp_replace(coalesce(_x->>'societe', ''), '\s+', ' ', 'g')), ''); f public.compta_fournisseurs;
BEGIN
  IF v IS NULL THEN
    IF char_length(coalesce(n, '')) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Quelle société ?'; END IF;
    -- Le nom de quelqu'un qui a sa fiche : ses heures suivent le chemin de l'équipe, sinon elles compteraient deux fois.
    IF EXISTS (SELECT 1 FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND public.compta_int_cle(n) IN (public.compta_int_cle(e.prenom || ' ' || e.nom), public.compta_int_cle(e.nom || ' ' || e.prenom))) THEN
      RAISE EXCEPTION '% a sa fiche : ses heures se notent avec « Ajouter une personne »', n; END IF;
    INSERT INTO public.compta_fournisseurs (nom, cle, sous_traitant, categorie, note, cree_par) VALUES (n, public.compta_int_cle(n), true, 'sous_traitance', 'Ajoutée par un chef depuis les heures : fiche et papiers à compléter', auth.uid())
      ON CONFLICT (cle) DO UPDATE SET maj_le = compta_fournisseurs.maj_le RETURNING id INTO v;
  END IF;
  SELECT * INTO f FROM public.compta_fournisseurs q WHERE q.id = v;
  IF f.id IS NULL OR NOT f.actif THEN RAISE EXCEPTION '%', CASE WHEN f.id IS NULL THEN 'Société introuvable' ELSE f.nom || ' : société rendue inactive par la comptabilité' END; END IF;
  IF f.employe_id IS NOT NULL THEN RAISE EXCEPTION '% a sa fiche : ses heures se notent avec « Ajouter une personne »', f.nom; END IF;
  -- Elle fournit des personnes : ses papiers sont à suivre.
  IF NOT f.sous_traitant THEN UPDATE public.compta_fournisseurs SET sous_traitant = true, maj_le = now() WHERE id = v; END IF;
  RETURN v;
END $$;

CREATE FUNCTION public.heures_int_renfort(_x jsonb) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.heures_renforts; o public.heures_renforts; a record; v jsonb; v_neuf boolean := nullif(_x->>'id', '') IS NULL; v_retire boolean := _x->>'type' = 'renfort_retirer'; v_motif text := nullif(btrim(coalesce(_x->>'motif', '')), ''); v_nom text; v_effet text; v_auj date := public.heures_int_aujourdhui();
BEGIN
  IF v_neuf THEN
    IF v_retire THEN RAISE EXCEPTION 'Quel renfort retirer ?'; END IF;
    r.id := gen_random_uuid(); r.jour := (_x->>'jour')::date; r.affaire_id := (_x->>'affaire_id')::uuid; r.par := auth.uid(); r.le := now();
  ELSE
    SELECT * INTO o FROM public.heures_renforts h WHERE h.id = (_x->>'id')::uuid AND h.retire_le IS NULL FOR UPDATE;
    IF o.id IS NULL THEN RAISE EXCEPTION 'Renfort introuvable ou retiré : relire la page'; END IF;
    IF _x->>'maj' IS NOT NULL AND (_x->>'maj')::timestamptz IS DISTINCT FROM o.maj_le THEN RAISE EXCEPTION 'Ces renforts ont changé entre-temps, relire la page'; END IF;
    r := o;
  END IF;
  -- Deux chefs sur le même chantier : une équipe se déclare une fois. Un jour à la fois.
  PERFORM pg_advisory_xact_lock(hashtextextended('renfort:' || r.jour, 0));
  SELECT f.id, f.numero, f.phase::text AS phase, f.archived_at INTO a FROM public.affaires f WHERE f.id = r.affaire_id;
  IF NOT public.heures_int_renfort_droit(r.affaire_id, r.jour) AND (v_neuf OR o.par IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION '% : les renforts se déclarent par un chef, le chef de projet ou la RH', coalesce(a.numero, 'Ce chantier') USING ERRCODE = '42501'; END IF;
  IF v_retire THEN
    IF v_motif IS NULL THEN RAISE EXCEPTION 'Dire pourquoi ces renforts sont retirés'; END IF;
    UPDATE public.heures_renforts SET retire_le = now(), retire_par = auth.uid(), retire_motif = v_motif, maj_le = clock_timestamp() WHERE id = r.id;
    v_effet := 'retiré';
  ELSE
    IF r.jour IS NULL OR r.jour > v_auj OR r.jour < v_auj - 62 THEN RAISE EXCEPTION 'Jour à venir ou trop ancien'; END IF;
    IF a.id IS NULL OR a.phase <> 'signe' OR a.archived_at IS NOT NULL OR NOT public.can_saisie_on_affaire(a.id, r.jour) THEN RAISE EXCEPTION 'Le chantier % n''est pas ouvert à la saisie ce jour-là', coalesce(a.numero, 'demandé'); END IF;
    IF v_neuf OR nullif(_x->>'societe_id', '') IS NOT NULL OR nullif(_x->>'societe', '') IS NOT NULL THEN r.fournisseur_id := public.heures_int_societe(_x); END IF;
    r.genre := coalesce(_x->>'genre', r.genre, 'road'); r.lieu := coalesce(_x->>'lieu', r.lieu, 'terrain'); r.nombre := coalesce((_x->>'nombre')::integer, r.nombre, 1); r.pause := coalesce((_x->>'pause')::integer, r.pause, 0);
    IF r.genre NOT IN ('road','interim','independant','autre') THEN RAISE EXCEPTION 'Roads, intérimaires, auto-entrepreneurs ou autres ?'; END IF;
    IF r.lieu NOT IN ('atelier','terrain') THEN RAISE EXCEPTION 'À l''atelier ou sur place ?'; END IF;
    IF r.nombre NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'De 1 à 60 personnes'; END IF;
    -- Le métier dit où ces heures comptent face au devis : sur place, avec les machinistes ; à l'atelier, avec le métier du chef.
    IF nullif(_x->>'metier_id', '') IS NOT NULL THEN r.metier_id := (_x->>'metier_id')::integer; ELSIF v_neuf THEN
      r.metier_id := CASE WHEN r.lieu = 'terrain' THEN (SELECT m.id FROM public.metiers m WHERE m.code = 'machiniste') ELSE (SELECT h.metier_id FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE h.perimetre = 'atelier' AND x.profile_id = auth.uid() ORDER BY h.metier_id LIMIT 1) END; END IF;
    IF r.metier_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.metiers m WHERE m.id = r.metier_id) THEN RAISE EXCEPTION 'Métier inconnu'; END IF;
    -- Mêmes règles d'horaires que l'équipe : quart d'heure, nuit de minuit à 6 h.
    v := public.heures_int_verifier(jsonb_build_object('code', 'atelier', 'debut', coalesce(_x->>'debut', to_char(r.debut, 'HH24:MI')), 'fin', coalesce(_x->>'fin', to_char(r.fin, 'HH24:MI')), 'pause', r.pause), r.jour, NULL);
    r.debut := (v->>'debut')::time; r.fin := (v->>'fin')::time; r.heures := (v->>'heures')::numeric; r.nuit := (v->>'nuit')::numeric;
    IF _x ? 'noms' THEN r.noms := nullif(left(btrim(_x->>'noms'), 300), ''); END IF; IF _x ? 'mot' THEN r.mot := nullif(left(btrim(_x->>'mot'), 300), ''); END IF;
    SELECT f.nom INTO v_nom FROM public.compta_fournisseurs f WHERE f.id = r.fournisseur_id;
    IF EXISTS (SELECT 1 FROM public.heures_renforts h WHERE h.id <> r.id AND h.retire_le IS NULL AND h.jour = r.jour AND h.affaire_id = r.affaire_id AND h.fournisseur_id = r.fournisseur_id AND h.debut = r.debut AND h.fin = r.fin AND h.lieu = r.lieu AND h.metier_id IS NOT DISTINCT FROM r.metier_id) THEN
      RAISE EXCEPTION '% le % sur le % : déjà déclaré de % à %. Changez plutôt le nombre', v_nom, to_char(r.jour, 'DD/MM'), a.numero, public.heures_int_heure(r.debut), public.heures_int_heure(r.fin); END IF;
    r.maj_le := clock_timestamp();
    INSERT INTO public.heures_renforts SELECT r.* ON CONFLICT (id) DO UPDATE SET fournisseur_id = EXCLUDED.fournisseur_id, genre = EXCLUDED.genre, metier_id = EXCLUDED.metier_id, lieu = EXCLUDED.lieu, nombre = EXCLUDED.nombre, debut = EXCLUDED.debut, fin = EXCLUDED.fin, pause = EXCLUDED.pause, heures = EXCLUDED.heures, nuit = EXCLUDED.nuit, noms = EXCLUDED.noms, mot = EXCLUDED.mot, maj_le = EXCLUDED.maj_le;
    v_effet := format('%s de %s à %s, %s h en tout', r.nombre || CASE WHEN r.nombre > 1 THEN ' personnes' ELSE ' personne' END, public.heures_int_heure(r.debut), public.heures_int_heure(r.fin), replace(trim_scale(r.heures * r.nombre)::text, '.', ','));
  END IF;
  SELECT f.nom INTO v_nom FROM public.compta_fournisseurs f WHERE f.id = r.fournisseur_id;
  INSERT INTO public.heures_journal (par, par_connecteur, action, jour, ligne_id, detail) VALUES (auth.uid(), auth.jwt()->>'client_id' IS NOT NULL, CASE WHEN v_retire THEN 'renfort_retirer' WHEN v_neuf THEN 'renfort' ELSE 'renfort_changer' END, r.jour, r.id,
    jsonb_strip_nulls(jsonb_build_object('ou', a.numero, 'societe', v_nom, 'effet', v_effet, 'avant', CASE WHEN NOT v_neuf THEN format('%s de %s à %s', o.nombre, public.heures_int_heure(o.debut), public.heures_int_heure(o.fin)) END, 'motif', v_motif)));
  RETURN format('%s, %s, %s : %s', v_nom, to_char(r.jour, 'DD/MM'), a.numero, v_effet);
END $$;

-- Les renforts d'un jour, pour qui peut en déclarer sur ces chantiers, avec les sociétés déjà connues.
CREATE FUNCTION public.heures_int_renforts(_jour date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('ecrit', c.ok,
    'lignes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'affaire', jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom), 'societe', jsonb_build_object('id', f.id, 'nom', f.nom), 'genre', h.genre, 'metier_id', h.metier_id, 'metier', m.libelle, 'lieu', h.lieu, 'nombre', h.nombre,
        'debut', to_char(h.debut, 'HH24:MI'), 'fin', to_char(h.fin, 'HH24:MI'), 'pause', h.pause, 'heures', trim_scale(h.heures), 'nuit', trim_scale(h.nuit), 'total', trim_scale(h.heures * h.nombre), 'noms', h.noms, 'mot', h.mot, 'par', public.heures_int_nom(h.par), 'maj', h.maj_le) ORDER BY a.numero, f.nom, h.debut, h.id), '[]'::jsonb)
      FROM public.heures_renforts h JOIN public.affaires a ON a.id = h.affaire_id JOIN public.compta_fournisseurs f ON f.id = h.fournisseur_id LEFT JOIN public.metiers m ON m.id = h.metier_id
      WHERE h.jour = _jour AND h.retire_le IS NULL AND (h.par = auth.uid() OR public.heures_int_renfort_droit(h.affaire_id, _jour))),
    'societes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'nom', q.nom, 'genre', q.genre) ORDER BY q.le DESC NULLS LAST, q.nom), '[]'::jsonb) FROM (SELECT f.id, f.nom, g.genre, g.le FROM public.compta_fournisseurs f LEFT JOIN LATERAL (SELECT h.genre, h.jour AS le FROM public.heures_renforts h WHERE h.fournisseur_id = f.id AND h.retire_le IS NULL ORDER BY h.jour DESC, h.maj_le DESC LIMIT 1) g ON true
      WHERE c.ok AND f.actif AND f.employe_id IS NULL AND (f.sous_traitant OR g.le IS NOT NULL) ORDER BY g.le DESC NULLS LAST, f.nom LIMIT 200) q),
    'metiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'libelle', m.libelle, 'code', m.code) ORDER BY m.ordre, m.id), '[]'::jsonb) FROM public.metiers m),
    'mon_metier', (SELECT min(h.metier_id) FROM public.heures_chefs h JOIN public.employes x ON x.id IN (h.employe_id, h.remplacant_id) WHERE h.perimetre = 'atelier' AND x.profile_id = auth.uid()))
  FROM (SELECT public.heures_int_renfort_compte(_jour) AS ok) c $$;
REVOKE ALL ON FUNCTION public.heures_int_renfort_droit(uuid, date), public.heures_int_renfort_compte(date), public.heures_int_societe(jsonb), public.heures_int_renfort(jsonb), public.heures_int_renforts(date) FROM PUBLIC, anon, authenticated;

-- Les fonctions en service qui changent : chaque passage est remplacé dans le texte en service, et doit s'y trouver une fois exactement.
DO $maj$
DECLARE d text; r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    (1, 'public.heures_int_appliquer(jsonb)', $a$n_rep integer := 0; n_ret integer := 0;$a$, $b$n_rep integer := 0; n_ret integer := 0; n_ren integer := 0;$b$),
    (2, 'public.heures_int_appliquer(jsonb)', $a$    IF char_length(v_motif) > 300 THEN RAISE EXCEPTION 'Motif de 300 caractères au plus'; END IF;
$a$, $b$    IF char_length(v_motif) > 300 THEN RAISE EXCEPTION 'Motif de 300 caractères au plus'; END IF;
    -- Renforts : une société et un nombre de personnes, pas quelqu'un de l'équipe.
    IF t IN ('renfort','renfort_retirer') THEN v_phrases := v_phrases || to_jsonb(public.heures_int_renfort(x)); n_ren := n_ren + 1; CONTINUE; END IF;
$b$),
    (3, 'public.heures_int_appliquer(jsonb)', $a$'equipe', n_equ, 'phrases', v_phrases)$a$, $b$'equipe', n_equ, 'renforts', n_ren, 'phrases', v_phrases)$b$),
    (4, 'public.heures_equipe_jour(date)', $a$AND m.arrete),
      'lignes', coalesce($a$, $b$AND m.arrete),
      'renforts', public.heures_int_renforts(_jour),
      'lignes', coalesce($b$),
    (5, 'public.heures_equipe_empreinte(jsonb)', $a$' ORDER BY t.id), 'vide')) FROM c JOIN$a$, $b$' ORDER BY t.id), 'vide')
      || coalesce((SELECT string_agg(h.id::text || h.maj_le::text || coalesce(h.retire_le::text, ''), ',' ORDER BY h.id) FROM public.heures_renforts h WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(_actions) x WHERE x.value->>'type' LIKE 'renfort%' AND (h.id::text = x.value->>'id' OR h.jour = (x.value->>'jour')::date))), '')) FROM c JOIN$b$),
    (6, 'public.heures_int_fusionner(uuid,uuid)', $a$  UPDATE public.heures_chefs SET remplacant_id = nullif(_garder, employe_id), maj_le = now() WHERE remplacant_id = _fusionner;
$a$, $b$  UPDATE public.heures_chefs SET remplacant_id = nullif(_garder, employe_id), maj_le = now() WHERE remplacant_id = _fusionner;
  UPDATE public.compta_fournisseurs f SET employe_id = _garder, maj_le = now() WHERE f.employe_id = _fusionner AND NOT EXISTS (SELECT 1 FROM public.compta_fournisseurs g WHERE g.employe_id = _garder);
  UPDATE public.heures_controles SET employe_id = _garder WHERE employe_id = _fusionner;
$b$)
  ) v(n, f, a, b) ORDER BY n LOOP
    d := pg_get_functiondef(r.f::regprocedure);
    IF (length(d) - length(replace(d, r.a, ''))) / length(r.a) <> 1 THEN RAISE EXCEPTION '% a changé depuis (passage %) : relire avant d''appliquer', r.f, r.n; END IF;
    EXECUTE replace(d, r.a, r.b);
  END LOOP;
END $maj$;

-- L'onglet « Heures » d'un chantier compte les renforts avec leur métier, et les montre à part.
CREATE OR REPLACE FUNCTION public.heures_affaire_suivi(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a record; v_moi uuid := auth.uid(); v_total boolean := public.heures_int_total(); v_noms boolean;
BEGIN
  SELECT f.id, f.chef_projet_id AS cp, f.charge_affaires_id AS ca INTO a FROM public.affaires f WHERE f.id = _affaire;
  IF v_moi IS NULL OR a.id IS NULL OR NOT public.heures_int_compte_actif(v_moi) OR NOT coalesce(v_total OR public.has_role(v_moi, 'bureau_etude') OR v_moi IN (a.cp, a.ca), false) THEN
    RAISE EXCEPTION 'Heures de ce chantier : réservé au chef de projet, au chargé d''affaires et au bureau d''études' USING ERRCODE = '42501'; END IF;
  v_noms := coalesce(v_total OR v_moi = a.cp OR (a.cp IS NULL AND v_moi = a.ca), false);
  RETURN (WITH l AS MATERIALIZED (SELECT t.employe_id, t.jour, t.heures, t.statut, e.metier_principal_id AS mid, e.prenom || ' ' || e.nom AS qui FROM public.heures_int_toutes t JOIN public.employes e ON e.id = t.employe_id WHERE t.affaire_id = _affaire AND t.statut IN ('valide','soumis')),
      h AS MATERIALIZED (SELECT q.metier_id AS mid, q.fournisseur_id, q.genre, q.jour, q.nombre, q.heures * q.nombre AS n FROM public.heures_renforts q WHERE q.affaire_id = _affaire AND q.retire_le IS NULL),
      f AS (SELECT u.mid, coalesce(sum(u.n) FILTER (WHERE u.statut <> 'soumis'), 0) AS v, coalesce(sum(u.n) FILTER (WHERE u.statut = 'soumis'), 0) AS s, coalesce(sum(u.n) FILTER (WHERE u.statut = 'renfort'), 0) AS r, count(DISTINCT u.employe_id) AS n, max(u.jour) AS d
        FROM (SELECT l.mid, l.heures AS n, l.statut, l.employe_id, l.jour FROM l UNION ALL SELECT h.mid, h.n, 'renfort', NULL, h.jour FROM h) u GROUP BY 1),
      p AS MATERIALIZED (SELECT q.metier_id AS mid, q.heures AS h, q.source FROM public.heures_int_devis_metiers(_affaire) q),
      z AS (SELECT coalesce(f.mid, p.mid) AS mid, p.h, coalesce(f.v, 0) AS v, coalesce(f.s, 0) AS s, coalesce(f.r, 0) AS r, coalesce(f.n, 0) AS n, f.d FROM f FULL JOIN p ON coalesce(p.mid, 0) = coalesce(f.mid, 0))
    SELECT jsonb_build_object('affaire_id', _affaire, 'source', (SELECT min(p.source) FROM p), 'prevues', (SELECT trim_scale(sum(p.h)) FROM p), 'validees', trim_scale(coalesce(sum(z.v), 0)), 'a_valider', trim_scale(coalesce(sum(z.s), 0)), 'renfort', trim_scale(coalesce(sum(z.r), 0)), 'personnes', (SELECT count(DISTINCT l.employe_id) FROM l), 'derniere', max(z.d),
      'metiers', coalesce(jsonb_agg(jsonb_build_object('metier_id', z.mid, 'metier', coalesce(m.libelle, 'Sans métier'), 'couleur', m.couleur, 'prevues', trim_scale(z.h), 'validees', trim_scale(z.v), 'a_valider', trim_scale(z.s), 'renfort', trim_scale(z.r), 'personnes', z.n, 'derniere', z.d) ORDER BY z.h IS NULL, m.ordre, m.id), '[]'::jsonb),
      'renforts', (SELECT coalesce(jsonb_agg(jsonb_build_object('societe', w.nom, 'genres', w.g, 'jours', w.j, 'personnes_jours', w.pj, 'heures', trim_scale(w.n), 'derniere', w.d) ORDER BY w.n DESC, w.nom), '[]'::jsonb) FROM (SELECT c.nom, array_agg(DISTINCT h.genre) AS g, count(DISTINCT h.jour) AS j, sum(h.nombre) AS pj, sum(h.n) AS n, max(h.jour) AS d FROM h JOIN public.compta_fournisseurs c ON c.id = h.fournisseur_id GROUP BY c.id, c.nom) w),
      'noms', v_noms,
      'detail', CASE WHEN v_noms THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('employe_id', x.employe_id, 'personne', x.qui, 'metier', w.libelle, 'validees', trim_scale(x.v), 'a_valider', trim_scale(x.s), 'jours', x.j, 'derniere', x.d) ORDER BY x.v + x.s DESC, x.qui), '[]'::jsonb)
        FROM (SELECT l.employe_id, l.qui, l.mid, coalesce(sum(l.heures) FILTER (WHERE l.statut = 'valide'), 0) AS v, coalesce(sum(l.heures) FILTER (WHERE l.statut = 'soumis'), 0) AS s, count(DISTINCT l.jour) AS j, max(l.jour) AS d FROM l GROUP BY 1, 2, 3) x LEFT JOIN public.metiers w ON w.id = x.mid) END)
    FROM z LEFT JOIN public.metiers m ON m.id = z.mid);
END $$;

-- 2. Le contrôle : renforts par société, auto-entrepreneurs et intérimaires qui ont une fiche, face aux factures du mois et aux papiers.
CREATE FUNCTION public.heures_int_controle_droit() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ SELECT public.heures_int_total() OR coalesce(public.compta_int_gere(), false) $$;
CREATE FUNCTION public.heures_prestataires_lire(_mois date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m date := date_trunc('month', _mois)::date; f date := (date_trunc('month', _mois) + interval '1 month - 1 day')::date;
BEGIN
  IF NOT public.heures_int_controle_droit() THEN RAISE EXCEPTION 'Réservé à la RH, à la comptable et à la direction' USING ERRCODE = '42501'; END IF;
  IF m IS NULL THEN RAISE EXCEPTION 'Mois obligatoire'; END IF;
  RETURN (WITH h AS MATERIALIZED (SELECT q.*, q.heures * q.nombre AS n FROM public.heures_renforts q WHERE q.jour BETWEEN m AND f AND q.retire_le IS NULL),
      i AS MATERIALIZED (SELECT e.id FROM public.employes e WHERE public.heures_int_regime(e.id) IN ('independant','agence')),
      t AS MATERIALIZED (SELECT l.employe_id, l.jour, l.affaire_id, l.heures, l.statut FROM public.heures_int_toutes l JOIN i ON i.id = l.employe_id WHERE l.jour BETWEEN m AND f AND l.statut IN ('valide','soumis') AND l.heures > 0),
      c AS MATERIALIZED (SELECT * FROM public.heures_controles q WHERE q.mois = m AND q.retire_le IS NULL),
      s AS (SELECT 'societe' AS sorte, x.id, x.id AS fournisseur, x.nom, (SELECT array_agg(DISTINCT h.genre) FROM h WHERE h.fournisseur_id = x.id) AS genres, (SELECT count(DISTINCT h.jour) FROM h WHERE h.fournisseur_id = x.id) AS jours, (SELECT coalesce(sum(h.nombre), 0) FROM h WHERE h.fournisseur_id = x.id) AS pj, (SELECT coalesce(sum(h.n), 0) FROM h WHERE h.fournisseur_id = x.id) AS v, 0::numeric AS av
          FROM public.compta_fournisseurs x WHERE EXISTS (SELECT 1 FROM h WHERE h.fournisseur_id = x.id) OR EXISTS (SELECT 1 FROM c WHERE c.fournisseur_id = x.id)
        UNION ALL SELECT 'personne', e.id, (SELECT y.id FROM public.compta_fournisseurs y WHERE y.employe_id = e.id), e.prenom || ' ' || e.nom, ARRAY[CASE WHEN public.heures_int_regime(e.id) = 'agence' THEN 'interim' ELSE 'independant' END], (SELECT count(DISTINCT t.jour) FROM t WHERE t.employe_id = e.id), (SELECT count(DISTINCT t.jour) FROM t WHERE t.employe_id = e.id),
          (SELECT coalesce(sum(t.heures) FILTER (WHERE t.statut = 'valide'), 0) FROM t WHERE t.employe_id = e.id), (SELECT coalesce(sum(t.heures) FILTER (WHERE t.statut = 'soumis'), 0) FROM t WHERE t.employe_id = e.id)
          FROM public.employes e WHERE e.id IN (SELECT t.employe_id FROM t UNION SELECT c.employe_id FROM c))
    SELECT jsonb_build_object('mois', m, 'arrete', EXISTS (SELECT 1 FROM public.heures_mois z WHERE z.mois = m AND z.arrete),
      'lignes', (SELECT coalesce(jsonb_agg(jsonb_build_object('sorte', s.sorte, 'id', s.id, 'nom', s.nom, 'genres', s.genres, 'jours', s.jours, 'personnes_jours', s.pj, 'heures', trim_scale(s.v), 'a_valider', trim_scale(s.av),
          'chantiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('numero', q.numero, 'nom', q.nom, 'heures', trim_scale(q.n)) ORDER BY q.n DESC, q.numero), '[]'::jsonb) FROM (SELECT a.numero, a.nom, sum(u.n) AS n FROM (SELECT h.affaire_id, h.n FROM h WHERE s.sorte = 'societe' AND h.fournisseur_id = s.id UNION ALL SELECT t.affaire_id, t.heures FROM t WHERE s.sorte = 'personne' AND t.employe_id = s.id) u JOIN public.affaires a ON a.id = u.affaire_id GROUP BY a.id, a.numero, a.nom) q),
          'factures', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'facture', c.facture, 'quantite', trim_scale(c.quantite), 'unite', c.unite, 'note', c.note, 'par', public.heures_int_nom(c.par), 'le', c.le) ORDER BY c.le), '[]'::jsonb) FROM c WHERE c.fournisseur_id = s.id OR c.employe_id = s.id),
          'suivi', s.fournisseur IS NOT NULL, 'papiers', CASE WHEN s.fournisseur IS NOT NULL THEN public.compta_int_papiers_manquants(s.fournisseur) END) ORDER BY s.sorte DESC, s.nom), '[]'::jsonb) FROM s),
      'detail', (SELECT coalesce(jsonb_agg(jsonb_build_object('societe', x.nom, 'genre', h.genre, 'jour', h.jour, 'affaire', a.numero, 'chantier', a.nom, 'lieu', h.lieu, 'metier', w.libelle, 'nombre', h.nombre, 'debut', to_char(h.debut, 'HH24:MI'), 'fin', to_char(h.fin, 'HH24:MI'), 'pause', h.pause, 'heures', trim_scale(h.heures), 'nuit', trim_scale(h.nuit), 'total', trim_scale(h.n), 'noms', h.noms, 'par', public.heures_int_nom(h.par)) ORDER BY x.nom, h.jour, h.debut, h.id), '[]'::jsonb)
        FROM h JOIN public.compta_fournisseurs x ON x.id = h.fournisseur_id JOIN public.affaires a ON a.id = h.affaire_id LEFT JOIN public.metiers w ON w.id = h.metier_id)));
END $$;

-- Noter une facture reçue (numéro, heures ou jours comptés), ou la retirer si elle a été mal notée.
CREATE FUNCTION public.heures_controle_enregistrer(_x jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v uuid; m date := date_trunc('month', (_x->>'mois')::date)::date; s uuid := nullif(_x->>'societe_id', '')::uuid; e uuid := nullif(_x->>'employe_id', '')::uuid; n numeric := (_x->>'quantite')::numeric; f text := btrim(coalesce(_x->>'facture', ''));
BEGIN
  PERFORM public.heures_int_ecriture('heures_controle_enregistrer', false);
  IF NOT public.heures_int_controle_droit() THEN RAISE EXCEPTION 'Réservé à la RH, à la comptable et à la direction' USING ERRCODE = '42501'; END IF;
  IF nullif(_x->>'retirer', '') IS NOT NULL THEN
    UPDATE public.heures_controles SET retire_le = now() WHERE id = (_x->>'retirer')::uuid AND retire_le IS NULL RETURNING id INTO v;
    IF v IS NULL THEN RAISE EXCEPTION 'Facture introuvable ou déjà retirée'; END IF;
  ELSE
    IF m IS NULL OR num_nonnulls(s, e) <> 1 THEN RAISE EXCEPTION 'Quel mois, et quelle société ou quelle personne ?'; END IF;
    IF char_length(f) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'Le numéro de la facture est obligatoire'; END IF;
    IF n IS NULL OR n < 0 OR n > 5000 THEN RAISE EXCEPTION 'Combien d''heures, ou de jours, compte la facture ?'; END IF;
    IF EXISTS (SELECT 1 FROM public.heures_controles c WHERE c.retire_le IS NULL AND lower(c.facture) = lower(f) AND (c.fournisseur_id = s OR c.employe_id = e)) THEN RAISE EXCEPTION 'La facture % est déjà notée', f; END IF;
    INSERT INTO public.heures_controles (mois, fournisseur_id, employe_id, facture, quantite, unite, note, par) VALUES (m, s, e, f, n, coalesce(_x->>'unite', 'heures'), nullif(left(btrim(_x->>'note'), 300), ''), auth.uid()) RETURNING id INTO v;
  END IF;
  INSERT INTO public.heures_journal (par, action, employe_id, jour, ligne_id, detail) VALUES (auth.uid(), CASE WHEN _x ? 'retirer' THEN 'facture_retiree' ELSE 'facture_notee' END, e, m, v, jsonb_strip_nulls(jsonb_build_object('facture', nullif(f, ''), 'quantite', n, 'unite', _x->>'unite')));
  RETURN jsonb_build_object('id', v);
END $$;

-- Un auto-entrepreneur qui a une fiche salarié : l'ouvrir dans l'annuaire des fournisseurs, pour suivre ses papiers.
CREATE FUNCTION public.heures_prestataire_suivre(_employe uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v uuid; n text; k text;
BEGIN
  PERFORM public.heures_int_ecriture('heures_prestataire_suivre', false);
  IF NOT public.heures_int_controle_droit() THEN RAISE EXCEPTION 'Réservé à la RH, à la comptable et à la direction' USING ERRCODE = '42501'; END IF;
  SELECT e.prenom || ' ' || e.nom INTO n FROM public.employes e WHERE e.id = _employe AND public.heures_int_regime(e.id) IN ('independant','agence');
  IF n IS NULL THEN RAISE EXCEPTION 'Réservé aux auto-entrepreneurs et aux intérimaires qui ont une fiche'; END IF;
  SELECT f.id INTO v FROM public.compta_fournisseurs f WHERE f.employe_id = _employe;
  IF v IS NULL THEN
    k := public.compta_int_cle(n);
    IF EXISTS (SELECT 1 FROM public.compta_fournisseurs f WHERE f.cle = k AND f.employe_id IS NOT NULL) THEN k := k || left(replace(_employe::text, '-', ''), 8); END IF;
    INSERT INTO public.compta_fournisseurs (nom, cle, sous_traitant, categorie, employe_id, cree_par) VALUES (left(n, 120), k, true, 'sous_traitance', _employe, auth.uid())
      ON CONFLICT (cle) DO UPDATE SET employe_id = EXCLUDED.employe_id, sous_traitant = true, maj_le = now() RETURNING id INTO v;
  END IF;
  RETURN jsonb_build_object('fournisseur_id', v, 'papiers', public.compta_int_papiers_manquants(v));
END $$;
REVOKE ALL ON FUNCTION public.heures_int_controle_droit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.heures_prestataires_lire(date), public.heures_controle_enregistrer(jsonb), public.heures_prestataire_suivre(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.heures_prestataires_lire(date), public.heures_controle_enregistrer(jsonb), public.heures_prestataire_suivre(uuid) TO authenticated;
