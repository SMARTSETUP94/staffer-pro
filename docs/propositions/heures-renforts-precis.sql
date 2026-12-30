-- Lot 2.22, seizième partie (30/12/2026). Les renforts, plus précis, à la suite de la relecture :
--   1. la même société, sur le même chantier, à des heures qui se croisent, ne se déclare pas deux fois sans le dire (« en_plus ») ;
--   2. changer ou retirer demande le droit d'aujourd'hui, même à qui l'a déclaré ; au-delà de 62 jours, la RH ou la direction retire ;
--   3. la même facture, notée par deux personnes au même instant, ne s'enregistre qu'une fois.
-- Une colonne ajoutée, trois fonctions de la 0227 resserrées. Aucune donnée touchée.
ALTER TABLE public.heures_renforts ADD COLUMN en_plus boolean NOT NULL DEFAULT false;

-- Chaque passage est remplacé dans le texte en service, et doit s'y trouver une fois exactement.
DO $maj$
DECLARE d text; r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    (1, 'public.heures_int_renfort(jsonb)', $a$o public.heures_renforts; a record;$a$, $b$o public.heures_renforts; c public.heures_renforts; a record;$b$),
    (2, 'public.heures_int_renfort(jsonb)', $a$  -- Deux chefs sur le même chantier : une équipe se déclare une fois. Un jour à la fois.
  PERFORM pg_advisory_xact_lock(hashtextextended('renfort:' || r.jour, 0));$a$, $b$  -- Deux chefs sur le même chantier : une équipe se déclare une fois. Une déclaration à la fois, une nuit touche deux jours.
  PERFORM pg_advisory_xact_lock(hashtextextended('renforts', 0));$b$),
    (3, 'public.heures_int_renfort(jsonb)', $a$  IF NOT public.heures_int_renfort_droit(r.affaire_id, r.jour) AND (v_neuf OR o.par IS DISTINCT FROM auth.uid()) THEN$a$, $b$  -- Le droit d'aujourd'hui, même pour qui l'a déclaré.
  IF NOT public.heures_int_renfort_droit(r.affaire_id, r.jour) THEN$b$),
    (4, 'public.heures_int_renfort(jsonb)', $a$    IF v_motif IS NULL THEN RAISE EXCEPTION 'Dire pourquoi ces renforts sont retirés'; END IF;
$a$, $b$    IF v_motif IS NULL THEN RAISE EXCEPTION 'Dire pourquoi ces renforts sont retirés'; END IF;
    -- Sur un chantier fermé, c'est voulu : une erreur se voit souvent quand la facture arrive.
    IF r.jour < v_auj - 62 AND NOT public.heures_int_total() THEN RAISE EXCEPTION 'Au-delà de 62 jours, la RH ou la direction retire'; END IF;
$b$),
    (5, 'public.heures_int_renfort(jsonb)', $a$    IF EXISTS (SELECT 1 FROM public.heures_renforts h WHERE h.id <> r.id AND h.retire_le IS NULL AND h.jour = r.jour AND h.affaire_id = r.affaire_id AND h.fournisseur_id = r.fournisseur_id AND h.debut = r.debut AND h.fin = r.fin AND h.lieu = r.lieu AND h.metier_id IS NOT DISTINCT FROM r.metier_id) THEN
      RAISE EXCEPTION '% le % sur le % : déjà déclaré de % à %. Changez plutôt le nombre', v_nom, to_char(r.jour, 'DD/MM'), a.numero, public.heures_int_heure(r.debut), public.heures_int_heure(r.fin); END IF;
$a$, $b$    -- La même société, sur le même chantier, à des heures qui se croisent : sans doute les mêmes personnes. On change leur nombre, ou l'on dit que d'autres sont venues.
    r.en_plus := coalesce((_x->>'en_plus')::boolean, r.en_plus, false);
    IF NOT r.en_plus THEN
      SELECT h.* INTO c FROM public.heures_renforts h WHERE h.id <> r.id AND h.retire_le IS NULL AND h.affaire_id = r.affaire_id AND h.fournisseur_id = r.fournisseur_id AND h.jour BETWEEN r.jour - 1 AND r.jour + 1 AND (v_neuf OR NOT h.en_plus)
        AND h.jour + h.debut < r.jour + r.fin + CASE WHEN r.fin <= r.debut THEN interval '1 day' ELSE interval '0' END AND r.jour + r.debut < h.jour + h.fin + CASE WHEN h.fin <= h.debut THEN interval '1 day' ELSE interval '0' END ORDER BY h.jour, h.debut, h.id LIMIT 1;
      IF FOUND THEN RAISE EXCEPTION '% est déjà noté sur le % le % : % de % à %. Changez ce nombre, ou dites que ce sont d''autres personnes', v_nom, a.numero, to_char(c.jour, 'DD/MM'), c.nombre || CASE WHEN c.nombre > 1 THEN ' personnes' ELSE ' personne' END, public.heures_int_heure(c.debut), public.heures_int_heure(c.fin); END IF; END IF;
$b$),
    (6, 'public.heures_int_renfort(jsonb)', $a$mot = EXCLUDED.mot, maj_le = EXCLUDED.maj_le;$a$, $b$mot = EXCLUDED.mot, en_plus = EXCLUDED.en_plus, maj_le = EXCLUDED.maj_le;$b$),
    (7, 'public.heures_int_renfort(jsonb)', $a$replace(trim_scale(r.heures * r.nombre)::text, '.', ','));$a$, $b$replace(trim_scale(r.heures * r.nombre)::text, '.', ',')) || CASE WHEN r.en_plus THEN ', en plus des autres' ELSE '' END;$b$),
    (8, 'public.heures_int_renforts(date)', $a$AND (h.par = auth.uid() OR public.heures_int_renfort_droit(h.affaire_id, _jour))$a$, $b$AND public.heures_int_renfort_droit(h.affaire_id, _jour)$b$),
    (9, 'public.heures_int_renforts(date)', $a$'mot', h.mot, 'par',$a$, $b$'mot', h.mot, 'en_plus', h.en_plus, 'par',$b$),
    (10, 'public.heures_controle_enregistrer(jsonb)', $a$    IF EXISTS (SELECT 1 FROM public.heures_controles c WHERE$a$, $b$    -- Deux personnes au même instant : une facture se note une fois.
    PERFORM pg_advisory_xact_lock(hashtextextended('controle:' || coalesce(s, e), 0));
    IF EXISTS (SELECT 1 FROM public.heures_controles c WHERE$b$)
  ) v(n, f, a, b) ORDER BY n LOOP
    d := pg_get_functiondef(r.f::regprocedure);
    IF (length(d) - length(replace(d, r.a, ''))) / length(r.a) <> 1 THEN RAISE EXCEPTION '% a changé depuis (passage %) : relire avant d''appliquer', r.f, r.n; END IF;
    EXECUTE replace(d, r.a, r.b);
  END LOOP;
END $maj$;
