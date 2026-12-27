-- PROPOSITION À APPROUVER — NON APPLIQUÉE
-- Lot 2.17 : accès au connecteur Claude personne par personne.
-- PARTIE A — ADDITIVE : 2 tables, leurs déclencheurs et 7 fonctions nouvelles. Aucune fonction, politique, droit ou donnée
-- existante n'est modifié. Seule, elle ne donne aucun accès : les droits ne tiennent compte de la table qu'avec la partie B.

-- A1. L'accès personnel : une ligne par compte, jamais effacée au retrait (les deux droits repassent à faux).
CREATE TABLE public.mcp_acces_personnes (
  user_id     uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  lecture     boolean NOT NULL DEFAULT false,
  ecriture    boolean NOT NULL DEFAULT false,
  motif       text,
  accorde_par uuid,
  accorde_le  timestamptz NOT NULL DEFAULT now(),
  retire_le   timestamptz,
  CONSTRAINT mcp_acces_personnes_motif_court CHECK (motif IS NULL OR char_length(motif) <= 500),
  CONSTRAINT mcp_acces_personnes_ecriture_suppose_lecture CHECK (lecture OR NOT ecriture),
  CONSTRAINT mcp_acces_personnes_retrait_sans_droit CHECK (retire_le IS NULL OR NOT lecture)
);
REVOKE ALL ON public.mcp_acces_personnes FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.mcp_acces_personnes TO authenticated, service_role;
ALTER TABLE public.mcp_acces_personnes ENABLE ROW LEVEL SECURITY;
CREATE POLICY mcp_acces_personnes_lecture ON public.mcp_acces_personnes FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

-- A2. Journal en ajout seul. Aucune clé étrangère : il reste lisible après la suppression d'un compte.
CREATE TABLE public.mcp_acces_personnes_journal (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id  uuid NOT NULL,
  fait_par uuid,
  fait_le  timestamptz NOT NULL DEFAULT now(),
  avant    jsonb,
  apres    jsonb
);
CREATE INDEX mcp_acces_personnes_journal_personne ON public.mcp_acces_personnes_journal (user_id, fait_le DESC);
REVOKE ALL ON public.mcp_acces_personnes_journal FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.mcp_acces_personnes_journal TO authenticated, service_role;
ALTER TABLE public.mcp_acces_personnes_journal ENABLE ROW LEVEL SECURITY;
CREATE POLICY mcp_acces_personnes_journal_admin ON public.mcp_acces_personnes_journal FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()));

CREATE FUNCTION public.mcp_acces_personnes_journaliser() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.mcp_acces_personnes_journal (user_id, fait_par, avant, apres) VALUES (NEW.user_id, auth.uid(), NULL, to_jsonb(NEW));
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.mcp_acces_personnes_journal (user_id, fait_par, avant, apres) VALUES (NEW.user_id, auth.uid(), to_jsonb(OLD), to_jsonb(NEW));
  ELSE
    INSERT INTO public.mcp_acces_personnes_journal (user_id, fait_par, avant, apres) VALUES (OLD.user_id, auth.uid(), to_jsonb(OLD), NULL);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER mcp_acces_personnes_trace AFTER INSERT OR UPDATE OR DELETE ON public.mcp_acces_personnes
  FOR EACH ROW EXECUTE FUNCTION public.mcp_acces_personnes_journaliser();

CREATE FUNCTION public.mcp_acces_personnes_journal_immuable() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Journal en ajout seul : ni modification ni effacement';
END $$;
CREATE TRIGGER mcp_acces_personnes_journal_fige BEFORE UPDATE OR DELETE ON public.mcp_acces_personnes_journal
  FOR EACH ROW EXECUTE FUNCTION public.mcp_acces_personnes_journal_immuable();
CREATE TRIGGER mcp_acces_personnes_journal_fige_vidage BEFORE TRUNCATE ON public.mcp_acces_personnes_journal
  FOR EACH STATEMENT EXECUTE FUNCTION public.mcp_acces_personnes_journal_immuable();

-- A3. Qui peut porter un accès personnel : au moins un rôle actif, aucun rôle désactivé, jamais un écran d'atelier.
CREATE FUNCTION public.mcp_acces_compte_admis(_user_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND status = 'actif')
     AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND (status = 'desactive' OR role::text = 'ecran_atelier'))
$$;

-- A4. L'accès personnel actif : seulement api.mcp et api.mcp.write, quelle que soit la capacité demandée.
CREATE FUNCTION public.mcp_acces_personne_actif(_user_id uuid, _cap text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(_cap IN ('api.mcp', 'api.mcp.write'), false)
     AND EXISTS (SELECT 1 FROM public.mcp_acces_personnes a
                  WHERE a.user_id = _user_id AND a.retire_le IS NULL
                    AND CASE _cap WHEN 'api.mcp' THEN a.lecture WHEN 'api.mcp.write' THEN a.ecriture ELSE false END)
     AND public.mcp_acces_compte_admis(_user_id)
$$;

-- A5. Vrai quand la partie B est en place (les droits tiennent compte de la table).
CREATE FUNCTION public.mcp_acces_personnes_pret() RETURNS boolean
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid = 'public.user_has_cap(text)'::regprocedure AND p.prosrc LIKE '%mcp_acces_personne_actif%')
$$;

-- A6. Pour l'application et le connecteur : mon propre accès personnel, faux tant que la partie B manque.
CREATE FUNCTION public.mcp_mon_acces_personne() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'lecture',  public.mcp_acces_personnes_pret() AND public.mcp_acces_personne_actif(auth.uid(), 'api.mcp'),
    'ecriture', public.mcp_acces_personnes_pret() AND public.mcp_acces_personne_actif(auth.uid(), 'api.mcp.write'))
$$;

-- A7. Seule voie d'écriture : un administrateur, depuis l'application (jamais depuis le connecteur).
CREATE FUNCTION public.mcp_acces_personne_definir(_user_id uuid, _lecture boolean, _ecriture boolean, _motif text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m text := NULLIF(btrim(COALESCE(_motif, '')), ''); r public.mcp_acces_personnes;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501'; END IF;
  IF (auth.jwt() ->> 'client_id') IS NOT NULL THEN
    RAISE EXCEPTION 'Le connecteur Claude ne peut pas modifier les accès au connecteur' USING ERRCODE = '42501'; END IF;
  IF _user_id IS NULL OR _lecture IS NULL OR _ecriture IS NULL THEN RAISE EXCEPTION 'Personne et droits obligatoires'; END IF;
  IF _ecriture AND NOT _lecture THEN RAISE EXCEPTION 'Pas d''écriture sans lecture'; END IF;
  IF char_length(m) > 500 THEN RAISE EXCEPTION 'Motif trop long (500 caractères au plus)'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id) THEN RAISE EXCEPTION 'Compte introuvable'; END IF;

  IF _lecture THEN
    IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role::text = 'ecran_atelier') THEN
      RAISE EXCEPTION 'Un compte d''écran d''atelier ne peut pas recevoir le connecteur'; END IF;
    IF NOT public.mcp_acces_compte_admis(_user_id) THEN RAISE EXCEPTION 'Compte non actif : accès refusé'; END IF;
    INSERT INTO public.mcp_acces_personnes (user_id, lecture, ecriture, motif, accorde_par)
    VALUES (_user_id, true, _ecriture, m, auth.uid())
    ON CONFLICT (user_id) DO UPDATE SET lecture = true, ecriture = EXCLUDED.ecriture, motif = EXCLUDED.motif,
      accorde_par = EXCLUDED.accorde_par, accorde_le = now(), retire_le = NULL;
  ELSE
    -- Le retrait reste possible même pour un compte désactivé ; la ligne est conservée et datée.
    UPDATE public.mcp_acces_personnes SET lecture = false, ecriture = false, retire_le = now(), motif = COALESCE(m, motif)
     WHERE user_id = _user_id AND retire_le IS NULL;
  END IF;

  SELECT * INTO r FROM public.mcp_acces_personnes WHERE user_id = _user_id;
  RETURN jsonb_build_object('user_id', _user_id, 'lecture', COALESCE(r.lecture, false), 'ecriture', COALESCE(r.ecriture, false), 'retire_le', r.retire_le);
END $$;

-- Droits d'exécution : rien pour public ni anon ; les fonctions internes ne sont appelées que par les fonctions de la base.
REVOKE ALL ON FUNCTION public.mcp_acces_personnes_journaliser() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mcp_acces_personnes_journal_immuable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mcp_acces_compte_admis(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mcp_acces_personne_actif(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mcp_acces_personnes_pret() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mcp_mon_acces_personne() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mcp_acces_personne_definir(uuid, boolean, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_acces_personnes_pret() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_mon_acces_personne() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_acces_personne_definir(uuid, boolean, boolean, text) TO authenticated;
