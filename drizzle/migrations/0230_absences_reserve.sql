-- Lot 2.22, dix-septième partie (30/12/2026). Oui de Gabin : un chef lit « Absent », ni l'arrêt maladie, ni le motif.
-- La raison vit à part, dans absences_reserve : la RH, la direction et la personne concernée la lisent. Dans absences, un arrêt devient « autre » et le motif est vide :
-- planning, « Qui est où », tableau de bord, exports et notifications n'ont plus rien à cacher, écran par écran. Un congé, une RTT, une formation restent dits.
CREATE TABLE public.absences_reserve (absence_id uuid PRIMARY KEY REFERENCES public.absences(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED, type public.absence_type NOT NULL, motif text, maj_le timestamptz NOT NULL DEFAULT now());
COMMENT ON TABLE public.absences_reserve IS 'La vraie raison d''une absence (arrêt maladie, motif). Écrite seulement par le déclencheur trg_absences_reserver, à travers absences.';
ALTER TABLE public.absences_reserve ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.absences_reserve FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.absences_reserve TO authenticated;

-- Qui lit la raison d'une absence : un administrateur, la RH (sauf intermittents, comme en 0224), la personne elle-même. Jamais par le connecteur.
CREATE FUNCTION public.absences_int_lire(_absence uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND auth.jwt() ->> 'client_id' IS NULL AND (public.is_admin() OR EXISTS (SELECT 1 FROM public.absences a JOIN public.employes e ON e.id = a.employe_id
    WHERE a.id = _absence AND (e.profile_id = auth.uid() OR public.rh_int_absence(e.id)))) $$;
CREATE POLICY absences_reserve_lire ON public.absences_reserve FOR SELECT TO authenticated USING (public.absences_int_lire(absence_id));

-- À l'écriture, l'arrêt et le motif passent dans la réserve. Valider une absence ou changer ses dates n'y touche pas.
CREATE FUNCTION public.absences_reserver() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o public.absences_reserve; t public.absence_type := NEW.type; m text := nullif(btrim(NEW.motif), ''); lit boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    lit := auth.uid() IS NULL OR public.absences_int_lire(OLD.id);
    IF NOT lit AND OLD.type::text = 'autre' AND NEW.type <> OLD.type THEN RAISE EXCEPTION 'La raison de cette absence se précise avec la RH' USING ERRCODE = '42501'; END IF;
    SELECT * INTO o FROM public.absences_reserve r WHERE r.absence_id = OLD.id;
    -- Motif non transmis (NULL) : l'écran n'a pas lu la raison, elle reste. Motif vide ('') : elle est retirée.
    IF o.absence_id IS NOT NULL AND (NOT lit OR NEW.motif IS NULL) THEN m := o.motif; IF NEW.type = OLD.type THEN t := o.type; END IF; END IF;
  END IF;
  IF t::text = 'arret_maladie' OR m IS NOT NULL THEN
    INSERT INTO public.absences_reserve (absence_id, type, motif) VALUES (NEW.id, t, m) ON CONFLICT (absence_id) DO UPDATE SET type = EXCLUDED.type, motif = EXCLUDED.motif, maj_le = now();
  ELSE DELETE FROM public.absences_reserve WHERE absence_id = NEW.id; END IF;
  NEW.type := CASE WHEN t::text = 'arret_maladie' THEN 'autre'::public.absence_type ELSE t END; NEW.motif := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_absences_reserver BEFORE INSERT OR UPDATE OF type, motif ON public.absences FOR EACH ROW EXECUTE FUNCTION public.absences_reserver();
-- Ce qui serait déjà écrit y passe aussi, par la même porte (aucune ligne le 30/12/2026).
UPDATE public.absences SET type = type, motif = motif WHERE type::text = 'arret_maladie' OR nullif(btrim(motif), '') IS NOT NULL;

-- Dans les heures : « absent » tant que la raison manque. Avant, « Autre » comptait comme un jour de congé dans la paie. Avec un motif, la RH lit « autre » ; les chefs, toujours « absent ».
CREATE FUNCTION public.absences_int_code(_absence uuid, _type public.absence_type, _rh boolean) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE coalesce(v.type, _type)::text WHEN 'arret_maladie' THEN 'maladie' WHEN 'formation' THEN 'ecole' WHEN 'autre' THEN CASE WHEN _rh AND v.motif IS NOT NULL THEN 'autre' ELSE 'absent' END ELSE 'conge' END
  FROM (SELECT 1) z LEFT JOIN public.absences_reserve v ON v.absence_id = _absence $$;
-- « (congés) », « (RTT) », « (formation) » dans les messages ; rien pour le reste.
CREATE FUNCTION public.absences_int_mot(_type text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
  SELECT CASE _type WHEN 'conges' THEN ' (congés)' WHEN 'rtt' THEN ' (RTT)' WHEN 'formation' THEN ' (formation)' ELSE '' END $$;
REVOKE ALL ON FUNCTION public.absences_int_lire(uuid), public.absences_reserver(), public.absences_int_code(uuid, public.absence_type, boolean), public.absences_int_mot(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.absences_int_lire(uuid) TO authenticated;

-- Les fonctions en service qui lisent la raison. Chaque passage est remplacé dans le texte en service, et doit s'y trouver une fois exactement.
DO $maj$
DECLARE d text; r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    (1, 'public.heures_int_absences(date,date,uuid)', $a$CASE b.type::text WHEN 'arret_maladie' THEN 'maladie' ELSE 'conge' END AS code$a$, $b$public.absences_int_code(b.id, b.type, true) AS code$b$),
    (2, 'public.heures_int_prevu(date,date,uuid)', $a$CASE b.type::text WHEN 'arret_maladie' THEN 'maladie' WHEN 'formation' THEN 'ecole' ELSE 'conge' END$a$, $b$public.absences_int_code(b.id, b.type, false)$b$),
    (3, 'public.heures_int_prevu(date,date,uuid)', $a$WHERE b.valide AND b.date_debut <= _au AND b.date_fin >= _du AND (_employe IS NULL OR b.employe_id = _employe)$a$, $b$WHERE b.valide AND b.date_debut <= _au AND b.date_fin >= _du AND (_employe IS NULL OR b.employe_id = _employe)
    -- La personne a dit pourquoi depuis son téléphone : sa réponse remplace « Absent ».
    AND NOT (b.type::text = 'autre' AND EXISTS (SELECT 1 FROM public.heures_int_toutes h WHERE h.employe_id = b.employe_id AND h.jour = j.jour AND h.code IN ('conge','maladie','non_travaille')))$b$),
    (4, 'public.notify_absence_change()', $a$format('%s %s a demandé une absence (%s) %s.', _employe.prenom, _employe.nom, CASE WHEN NEW.type::text = 'arret_maladie' THEN 'motif connu de la RH' ELSE NEW.type::text END, _periode)$a$, $b$format('%s %s a demandé une absence%s %s.', _employe.prenom, _employe.nom, public.absences_int_mot(NEW.type::text), _periode)$b$),
    (5, 'public.notify_absence_change()', $a$format('Votre absence (%s) %s a été validée.', NEW.type, _periode)$a$, $b$format('Votre absence%s %s a été validée.', public.absences_int_mot(NEW.type::text), _periode)$b$),
    (6, 'public.get_inbox_items(integer)', $a$(ab.type::text || ' du ' || to_char(ab.date_debut,'DD/MM') || ' au ' || to_char(ab.date_fin,'DD/MM') || COALESCE(' — ' || ab.motif,''))$a$, $b$('Du ' || to_char(ab.date_debut,'DD/MM') || ' au ' || to_char(ab.date_fin,'DD/MM') || public.absences_int_mot(ab.type::text))$b$)
  ) v(n, f, a, b) ORDER BY n LOOP
    d := pg_get_functiondef(r.f::regprocedure);
    IF (length(d) - length(replace(d, r.a, ''))) / length(r.a) <> 1 THEN RAISE EXCEPTION '% a changé depuis (passage %) : relire avant d''appliquer', r.f, r.n; END IF;
    EXECUTE replace(d, r.a, r.b);
  END LOOP;
END $maj$;
