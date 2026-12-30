-- Lot 2.22, suite de 0230 (30/12/2026). Deux passages vers la raison, trouvés à la relecture. Aucune ligne touchée.
-- 1. Un chef modifie les fiches : il pouvait relier la fiche d'une autre personne à son propre compte (profile_id), ou y poser l'adresse de son compte
--    (la connexion relie alors la fiche toute seule), et lire sa raison d'absence comme si c'était la sienne.
--    Relier un compte à une fiche : un administrateur, ou le serveur (invitation, connexion). La RH garde l'adresse, la sienne comprise (décision de Gabin).
CREATE FUNCTION public.employes_garder_compte() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE compte boolean; adresse boolean;
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    compte := NEW.profile_id IS NOT NULL;
    adresse := NEW.email IS NOT NULL;
  ELSE
    compte := NEW.profile_id IS DISTINCT FROM OLD.profile_id;
    adresse := lower(NEW.email) IS DISTINCT FROM lower(OLD.email);
  END IF;
  IF compte THEN RAISE EXCEPTION 'Seul un administrateur relie une fiche à un compte' USING ERRCODE = '42501'; END IF;
  IF adresse AND lower(NEW.email) = lower(auth.jwt() ->> 'email') AND NOT public.has_role(auth.uid(), 'rh'::public.app_role) THEN
    RAISE EXCEPTION 'Votre adresse de connexion ne se pose sur une fiche que par la RH ou un administrateur' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.employes_garder_compte() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_employes_garder_compte BEFORE INSERT OR UPDATE OF profile_id, email ON public.employes FOR EACH ROW EXECUTE FUNCTION public.employes_garder_compte();

-- 2. Les lectures d'heures tiraient « maladie » (ou « autre ») de la réserve même pour un jeton du connecteur : il lit désormais « absent ».
--    Même fonction qu'en 0230, avec une condition de plus sur la jointure.
CREATE OR REPLACE FUNCTION public.absences_int_code(_absence uuid, _type public.absence_type, _rh boolean) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE coalesce(v.type, _type)::text WHEN 'arret_maladie' THEN 'maladie' WHEN 'formation' THEN 'ecole' WHEN 'autre' THEN CASE WHEN _rh AND v.motif IS NOT NULL THEN 'autre' ELSE 'absent' END ELSE 'conge' END
  FROM (SELECT 1) z LEFT JOIN public.absences_reserve v ON v.absence_id = _absence AND auth.jwt() ->> 'client_id' IS NULL $$;
