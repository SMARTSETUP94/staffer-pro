-- Lot 2.22, suite de 0230 (30/12/2026). Trouvé à l'essai : un chef déplaçait l'absence de quelqu'un sur sa propre fiche (« Absences » permet de changer
-- la personne à la modification), et lisait alors l'arrêt maladie et le motif. Une écriture « ignorer les doublons » sur une absence existante pouvait aussi
-- remplacer sa raison sans la lire.
-- Qui ne lit pas la raison d'une absence n'en change pas la personne et n'écrit pas par-dessus. Même refus avec ou sans raison enregistrée. Aucune ligne touchée.
CREATE FUNCTION public.absences_garder_personne() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() OR public.absences_int_lire(NEW.id) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM public.absences a WHERE a.id = NEW.id) THEN
      RAISE EXCEPTION 'Cette absence existe déjà' USING ERRCODE = '23505';
    END IF;
  ELSIF NEW.employe_id IS DISTINCT FROM OLD.employe_id THEN
    RAISE EXCEPTION 'Pour changer de personne, retirez cette absence puis posez-en une autre' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.absences_garder_personne() FROM PUBLIC, anon, authenticated;
-- Avant trg_absences_reserver (ordre des noms) : rien n'entre dans la réserve avant ce contrôle.
CREATE TRIGGER trg_absences_personne BEFORE INSERT OR UPDATE OF employe_id ON public.absences FOR EACH ROW EXECUTE FUNCTION public.absences_garder_personne();
