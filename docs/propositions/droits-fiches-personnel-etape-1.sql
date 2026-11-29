-- Droits sur les fiches du personnel — étape 1 (sans effet sur l'application publiée).
-- Additif : deux fonctions et un déclencheur. Aucune donnée modifiée, aucune politique retirée.

-- 1. Lecture des rémunérations : admin et RH uniquement.
CREATE FUNCTION public.employes_remuneration_lire()
RETURNS TABLE(employe_id uuid, taux_horaire_brut numeric, taux_horaire_charge numeric, forfait boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_admin() OR public.has_role(auth.uid(), 'rh'::public.app_role)) THEN
    RAISE EXCEPTION 'ACCES_REFUSE' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT e.id, e.taux_horaire_brut, e.taux_horaire_charge, e.forfait FROM public.employes e;
END $$;
REVOKE EXECUTE ON FUNCTION public.employes_remuneration_lire() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.employes_remuneration_lire() TO authenticated;

-- 2. Écriture : hors admin et RH, la rémunération et les champs contractuels ou personnels ne changent pas.
--    Une valeur renvoyée à l'identique est acceptée (les formulaires renvoient toute la fiche).
CREATE FUNCTION public.employes_garde_champs_sensibles() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- Sans utilisateur (serveur, migrations) ou admin / RH : aucune restriction.
  IF auth.uid() IS NULL OR public.is_admin() OR public.has_role(auth.uid(), 'rh'::public.app_role) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.taux_horaire_brut IS NOT NULL OR NEW.taux_horaire_charge IS NOT NULL OR NEW.forfait THEN
      RAISE EXCEPTION 'CHAMPS_RESERVES_ADMIN_RH : rémunération' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.taux_horaire_brut, NEW.taux_horaire_charge, NEW.forfait)
     IS DISTINCT FROM (OLD.taux_horaire_brut, OLD.taux_horaire_charge, OLD.forfait) THEN
    RAISE EXCEPTION 'CHAMPS_RESERVES_ADMIN_RH : rémunération' USING ERRCODE = '42501';
  END IF;
  IF (NEW.type_contrat, NEW.statut_contrat, NEW.sous_type_contrat, NEW.est_cadre, NEW.date_entree, NEW.date_sortie, NEW.matricule_silae)
     IS DISTINCT FROM (OLD.type_contrat, OLD.statut_contrat, OLD.sous_type_contrat, OLD.est_cadre, OLD.date_entree, OLD.date_sortie, OLD.matricule_silae) THEN
    RAISE EXCEPTION 'CHAMPS_RESERVES_ADMIN_RH : contrat' USING ERRCODE = '42501';
  END IF;
  IF (NEW.date_naissance, NEW.adresse, NEW.code_postal, NEW.ville)
     IS DISTINCT FROM (OLD.date_naissance, OLD.adresse, OLD.code_postal, OLD.ville) THEN
    RAISE EXCEPTION 'CHAMPS_RESERVES_ADMIN_RH : état civil et adresse' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER employes_garde_champs_sensibles BEFORE INSERT OR UPDATE ON public.employes
  FOR EACH ROW EXECUTE FUNCTION public.employes_garde_champs_sensibles();
