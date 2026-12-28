-- TVA devis par devis — PARTIE A, ADDITIVE (accord de Gabin du 28/12/2026).
-- Deux colonnes facultatives, une contrainte sur la nouvelle colonne, deux fonctions nouvelles et un déclencheur nouveau.
-- Aucune fonction existante redéfinie, aucune donnée modifiée, paramètre global tva_pct inchangé.

ALTER TABLE public.devis
  ADD COLUMN motif_tva text,
  ADD COLUMN motif_tva_texte text;

ALTER TABLE public.devis ADD CONSTRAINT devis_motif_tva_valide
  CHECK (motif_tva IS NULL OR motif_tva IN ('hors_ue','autoliquidation_ue','autre'));

COMMENT ON COLUMN public.devis.motif_tva IS 'Motif de TVA non applicable (tva_pct = 0) : hors_ue, autoliquidation_ue ou autre';
COMMENT ON COLUMN public.devis.motif_tva_texte IS 'Mention libre imprimée sur le PDF quand motif_tva = autre';

-- Réglage de la TVA d'un brouillon : mêmes droits et mêmes verrous que l'en-tête (devis_assert_ecriture).
CREATE FUNCTION public.devis_tva_modifier(_devis_id uuid, _tva_pct numeric, _motif text DEFAULT NULL, _motif_texte text DEFAULT NULL)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_motif text := nullif(btrim(coalesce(_motif,'')),''); v_texte text := nullif(btrim(coalesce(_motif_texte,'')),'');
BEGIN
  PERFORM devis_assert_ecriture(_devis_id);
  IF _tva_pct IS NULL OR (_tva_pct NOT IN (0,5.5,10,20)
     AND _tva_pct IS DISTINCT FROM (SELECT valeur FROM v_devis_parametres_courants WHERE cle='tva_pct')) THEN
    RAISE EXCEPTION 'Taux de TVA non proposé : 20 %%, 10 %%, 5,5 %% ou non applicable';
  END IF;
  IF _tva_pct = 0 THEN
    IF v_motif IS NULL OR v_motif NOT IN ('hors_ue','autoliquidation_ue','autre') THEN
      RAISE EXCEPTION 'TVA non applicable : motif obligatoire (hors UE, autoliquidation UE ou autre)';
    END IF;
    IF v_motif <> 'autre' THEN v_texte := NULL;
    ELSIF v_texte IS NULL OR char_length(v_texte) > 500 THEN
      RAISE EXCEPTION 'Motif « Autre » : texte obligatoire (500 caractères au maximum)';
    END IF;
  ELSE
    v_motif := NULL; v_texte := NULL;
  END IF;
  UPDATE devis SET tva_pct=_tva_pct, motif_tva=v_motif, motif_tva_texte=v_texte, updated_at=now() WHERE id=_devis_id;
END $function$;

REVOKE ALL ON FUNCTION public.devis_tva_modifier(uuid,numeric,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.devis_tva_modifier(uuid,numeric,text,text) TO authenticated, service_role;

-- Une nouvelle version reprend la TVA et le motif de la version d'origine ; un devis séparé, ceux du devis de référence
-- (version signée, sinon dernière révision). Passe après devis_famille_defaut (ordre alphabétique des déclencheurs).
CREATE FUNCTION public.devis_tva_heriter()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE s record;
BEGIN
  IF NOT NEW.redige_dans_staffing OR NEW.est_modele THEN RETURN NEW; END IF;
  IF NEW.version_precedente_id IS NOT NULL THEN
    SELECT tva_pct, motif_tva, motif_tva_texte INTO s FROM devis WHERE id=NEW.version_precedente_id;
  ELSE
    SELECT d.tva_pct, d.motif_tva, d.motif_tva_texte INTO s
      FROM devis_familles f JOIN devis d ON d.famille_id=f.reference_famille_id
     WHERE f.id=NEW.famille_id AND d.redige_dans_staffing AND NOT d.est_modele AND d.supprime_le IS NULL
     ORDER BY (d.statut_redaction='signe') DESC, d.revision DESC NULLS LAST LIMIT 1;
  END IF;
  IF FOUND AND s.tva_pct IS NOT NULL THEN
    NEW.tva_pct := s.tva_pct; NEW.motif_tva := s.motif_tva; NEW.motif_tva_texte := s.motif_tva_texte;
  END IF;
  RETURN NEW;
END $function$;

REVOKE ALL ON FUNCTION public.devis_tva_heriter() FROM public, anon, authenticated;

CREATE TRIGGER trg_devis_tva_heriter BEFORE INSERT ON public.devis
  FOR EACH ROW EXECUTE FUNCTION public.devis_tva_heriter();
