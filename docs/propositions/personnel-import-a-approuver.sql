-- PROPOSITION — NON APPLIQUÉE. Lots 1 et 2 : import du personnel et archivage.
-- Additif uniquement. Aucune donnée modifiée par cette migration.

-- 1. Champs manquants sur la fiche (l'Excel sépare code postal et ville).
ALTER TABLE public.employes
  ADD COLUMN IF NOT EXISTS code_postal text,
  ADD COLUMN IF NOT EXISTS ville text,
  ADD COLUMN IF NOT EXISTS a_completer boolean NOT NULL DEFAULT false;

-- 2. Journal : une ligne par fiche touchée, valeurs avant / après.
CREATE TABLE public.employes_modifications_journal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lot_id uuid NOT NULL,
  employe_id uuid NOT NULL REFERENCES public.employes(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('creation','modification','archivage','restauration')),
  origine text NOT NULL CHECK (origine IN ('import_excel','archivage_sans_contrat','restauration')),
  avant jsonb NOT NULL DEFAULT '{}'::jsonb,
  apres jsonb NOT NULL DEFAULT '{}'::jsonb,
  fichier_nom text,
  fichier_sha256 text,
  auteur uuid NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX employes_modifications_journal_employe_idx ON public.employes_modifications_journal (employe_id, cree_le DESC);
CREATE INDEX employes_modifications_journal_lot_idx ON public.employes_modifications_journal (lot_id);

GRANT SELECT ON public.employes_modifications_journal TO authenticated;
GRANT ALL ON public.employes_modifications_journal TO service_role;
ALTER TABLE public.employes_modifications_journal ENABLE ROW LEVEL SECURITY;
-- Lecture admin seulement ; aucune politique d'écriture : seules les fonctions ci-dessous écrivent.
CREATE POLICY employes_modifications_journal_select_admin
  ON public.employes_modifications_journal FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()));

-- 3. Application d'une sélection confirmée à l'écran, en une transaction.
-- _lignes : [{ "employe_id": uuid|null, "avant": {champ: valeur}, "apres": {champ: valeur} }]
-- employe_id null = fiche à créer. Champs autorisés uniquement. Si une fiche a changé
-- depuis l'aperçu (avant ≠ base), tout est refusé : pas d'écrasement silencieux.
CREATE OR REPLACE FUNCTION public.personnel_import_appliquer(
  _lignes jsonb, _fichier_nom text, _fichier_sha256 text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _champs constant text[] := ARRAY['nom','prenom','email','adresse','code_postal','ville',
    'date_naissance','poste_principal','type_contrat','statut_contrat','forfait',
    'taux_horaire_brut','taux_horaire_charge','a_completer','metier_principal_id'];
  _lot uuid := gen_random_uuid();
  _l jsonb; _id uuid; _cle text; _actuel jsonb; _n_crea int := 0; _n_modif int := 0;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'ACCES_REFUSE' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(_lignes) <> 'array' OR jsonb_array_length(_lignes) = 0 OR jsonb_array_length(_lignes) > 600 THEN
    RAISE EXCEPTION 'SELECTION_INVALIDE';
  END IF;
  FOR _l IN SELECT * FROM jsonb_array_elements(_lignes) LOOP
    FOR _cle IN SELECT jsonb_object_keys(_l->'apres') LOOP
      IF NOT (_cle = ANY(_champs)) THEN RAISE EXCEPTION 'CHAMP_NON_AUTORISE: %', _cle; END IF;
    END LOOP;
    _id := NULLIF(_l->>'employe_id','')::uuid;
    IF _id IS NULL THEN
      IF NOT (_l->'apres' ?& ARRAY['nom','prenom','metier_principal_id']) THEN
        RAISE EXCEPTION 'CREATION_INCOMPLETE';
      END IF;
      INSERT INTO public.employes (nom, prenom, metier_principal_id)
      VALUES (_l->'apres'->>'nom', _l->'apres'->>'prenom', (_l->'apres'->>'metier_principal_id')::int)
      RETURNING id INTO _id;
      _n_crea := _n_crea + 1;
      _actuel := '{}'::jsonb;
    ELSE
      SELECT to_jsonb(e) INTO _actuel FROM public.employes e WHERE e.id = _id FOR UPDATE;
      IF _actuel IS NULL THEN RAISE EXCEPTION 'FICHE_INTROUVABLE: %', _id; END IF;
      FOR _cle IN SELECT jsonb_object_keys(_l->'apres') LOOP
        IF (_actuel->_cle) IS DISTINCT FROM (_l->'avant'->_cle)
           AND NOT ((_actuel->_cle) = 'null'::jsonb AND (_l->'avant'->_cle) IS NULL) THEN
          RAISE EXCEPTION 'FICHE_MODIFIEE_DEPUIS_APERCU: % (%)', _id, _cle;
        END IF;
      END LOOP;
      _n_modif := _n_modif + 1;
    END IF;
    UPDATE public.employes e SET
      nom = COALESCE(_l->'apres'->>'nom', e.nom),
      prenom = COALESCE(_l->'apres'->>'prenom', e.prenom),
      email = CASE WHEN _l->'apres' ? 'email' THEN _l->'apres'->>'email' ELSE e.email END,
      adresse = CASE WHEN _l->'apres' ? 'adresse' THEN _l->'apres'->>'adresse' ELSE e.adresse END,
      code_postal = CASE WHEN _l->'apres' ? 'code_postal' THEN _l->'apres'->>'code_postal' ELSE e.code_postal END,
      ville = CASE WHEN _l->'apres' ? 'ville' THEN _l->'apres'->>'ville' ELSE e.ville END,
      date_naissance = CASE WHEN _l->'apres' ? 'date_naissance' THEN (_l->'apres'->>'date_naissance')::date ELSE e.date_naissance END,
      poste_principal = CASE WHEN _l->'apres' ? 'poste_principal' THEN _l->'apres'->>'poste_principal' ELSE e.poste_principal END,
      type_contrat = CASE WHEN _l->'apres' ? 'type_contrat' THEN (_l->'apres'->>'type_contrat')::public.contrat_type ELSE e.type_contrat END,
      statut_contrat = CASE WHEN _l->'apres' ? 'statut_contrat' THEN (_l->'apres'->>'statut_contrat')::public.statut_contrat_type ELSE e.statut_contrat END,
      forfait = CASE WHEN _l->'apres' ? 'forfait' THEN (_l->'apres'->>'forfait')::boolean ELSE e.forfait END,
      taux_horaire_brut = CASE WHEN _l->'apres' ? 'taux_horaire_brut' THEN (_l->'apres'->>'taux_horaire_brut')::numeric ELSE e.taux_horaire_brut END,
      taux_horaire_charge = CASE WHEN _l->'apres' ? 'taux_horaire_charge' THEN (_l->'apres'->>'taux_horaire_charge')::numeric ELSE e.taux_horaire_charge END,
      a_completer = CASE WHEN _l->'apres' ? 'a_completer' THEN (_l->'apres'->>'a_completer')::boolean ELSE e.a_completer END
    WHERE e.id = _id;
    INSERT INTO public.employes_modifications_journal
      (lot_id, employe_id, action, origine, avant, apres, fichier_nom, fichier_sha256, auteur)
    VALUES (_lot, _id, CASE WHEN _actuel = '{}'::jsonb THEN 'creation' ELSE 'modification' END, 'import_excel',
      COALESCE((SELECT jsonb_object_agg(k, _actuel->k) FROM jsonb_object_keys(_l->'apres') k), '{}'::jsonb),
      _l->'apres', left(_fichier_nom, 200), _fichier_sha256, auth.uid());
  END LOOP;
  RETURN jsonb_build_object('lot_id', _lot, 'creees', _n_crea, 'modifiees', _n_modif);
END $$;

-- 4. Archivage réversible (lot 2). Refuse toute fiche ayant une affectation, passée ou future.
CREATE OR REPLACE FUNCTION public.personnel_archiver(_ids uuid[], _archiver boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _lot uuid := gen_random_uuid(); _n int;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'ACCES_REFUSE' USING ERRCODE = '42501'; END IF;
  IF _ids IS NULL OR cardinality(_ids) = 0 OR cardinality(_ids) > 300 THEN RAISE EXCEPTION 'SELECTION_INVALIDE'; END IF;
  IF _archiver AND EXISTS (SELECT 1 FROM public.assignations a WHERE a.employe_id = ANY(_ids)) THEN
    RAISE EXCEPTION 'FICHE_STAFFEE_NON_ARCHIVABLE';
  END IF;
  WITH maj AS (
    UPDATE public.employes e SET actif = NOT _archiver
    WHERE e.id = ANY(_ids) AND e.actif = _archiver
    RETURNING e.id
  ), j AS (
    INSERT INTO public.employes_modifications_journal (lot_id, employe_id, action, origine, avant, apres, auteur)
    SELECT _lot, id, CASE WHEN _archiver THEN 'archivage' ELSE 'restauration' END,
           CASE WHEN _archiver THEN 'archivage_sans_contrat' ELSE 'restauration' END,
           jsonb_build_object('actif', _archiver), jsonb_build_object('actif', NOT _archiver), auth.uid()
    FROM maj RETURNING 1
  ) SELECT count(*) INTO _n FROM j;
  RETURN jsonb_build_object('lot_id', _lot, 'fiches', _n);
END $$;

REVOKE EXECUTE ON FUNCTION public.personnel_import_appliquer(jsonb, text, text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.personnel_archiver(uuid[], boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.personnel_import_appliquer(jsonb, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.personnel_archiver(uuid[], boolean) TO authenticated;
