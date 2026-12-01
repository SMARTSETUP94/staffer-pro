-- PROPOSITION À APPROUVER — non appliquée.
-- Devis : transition « signé → refusé » avec motif obligatoire.
-- Constat (lecture seule du 30/11) : aucun déclencheur ni contrainte n'interdit la transition ;
-- seule la fonction devis_statut_changer ne la prévoit pas. Elle n'est PAS modifiée.
-- Ce fichier est additif : 1 table (journal des statuts), 4 fonctions nouvelles.
-- Aucune table, donnée, déclencheur ni fonction existants ne sont modifiés.

-- 1. Journal des changements de statut (historique du devis) ---------------------------------
CREATE TABLE public.devis_statuts_journal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  devis_id uuid NOT NULL REFERENCES public.devis(id) ON DELETE CASCADE,
  affaire_id uuid,
  de public.devis_redaction_statut NOT NULL,
  vers public.devis_redaction_statut NOT NULL,
  motif_code text NOT NULL CHECK (motif_code IN ('erreur_saisie','renegociation','annulation_client','autre')),
  motif_texte text CHECK (motif_texte IS NULL OR length(motif_texte) <= 1000),
  consequences jsonb NOT NULL DEFAULT '{}'::jsonb,
  nouvelle_version_id uuid,
  auteur uuid NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  CHECK (motif_code <> 'autre' OR length(btrim(coalesce(motif_texte,''))) >= 3)
);
CREATE INDEX devis_statuts_journal_devis ON public.devis_statuts_journal (devis_id, cree_le DESC);
-- Lecture seulement, par ceux qui lisent déjà le devis ; aucune écriture directe (fonction uniquement).
GRANT SELECT ON public.devis_statuts_journal TO authenticated;
GRANT ALL ON public.devis_statuts_journal TO service_role;
ALTER TABLE public.devis_statuts_journal ENABLE ROW LEVEL SECURITY;
CREATE POLICY devis_statuts_journal_lecture ON public.devis_statuts_journal
  FOR SELECT TO authenticated USING (public.devis_peut_lire(devis_id));

-- 2. Conséquences détectées (interne, non appelable) -------------------------------------------
CREATE FUNCTION public.devis_refus_signe_consequences_interne(_devis_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT jsonb_build_object(
    'devis', jsonb_build_object('id',d.id,'numero',d.numero,'version',d.version,'statut',d.statut_redaction),
    'affaire', jsonb_build_object('id',a.id,'numero',a.numero,'nom',a.nom,'phase',a.phase),
    'autres_signes', (SELECT count(*) FROM public.devis o WHERE o.affaire_id=d.affaire_id AND o.id<>d.id
        AND o.redige_dans_staffing AND NOT o.est_modele AND o.supprime_le IS NULL AND o.statut_redaction='signe'),
    'pennylane', jsonb_build_object('transfere', d.pennylane_quote_id IS NOT NULL,
        'en_cours', d.pennylane_quote_id IS NULL AND d.pennylane_etat='en_cours',
        'numero', d.pennylane_numero, 'lien', d.pennylane_lien),
    'fabrication', jsonb_build_object(
        'pieces', (SELECT count(*) FROM public.fabrication_pieces p JOIN public.devis_lignes l ON l.id=p.devis_ligne_id
            WHERE l.devis_id=d.id AND p.supprime_le IS NULL AND NOT p.est_groupe),
        'validations', (SELECT count(*) FROM public.fabrication_pieces p JOIN public.devis_lignes l ON l.id=p.devis_ligne_id
            JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id
            WHERE l.devis_id=d.id AND p.supprime_le IS NULL AND NOT p.est_groupe AND m.statut='termine'),
        'objets_historiques', (SELECT count(*) FROM public.fabrication_objets f WHERE f.devis_id=d.id)),
    'facturation', jsonb_build_object('statut_historique', d.statut,
        'bloquant', d.statut::text IN ('facture','en_cours','termine','cloture')))
  FROM public.devis d LEFT JOIN public.affaires a ON a.id=d.affaire_id
  WHERE d.id=_devis_id;
$$;
REVOKE ALL ON FUNCTION public.devis_refus_signe_consequences_interne(uuid) FROM PUBLIC, anon, authenticated;

-- 3. Lecture des conséquences avant confirmation (admins et chargé d'affaires de l'affaire) ----
CREATE FUNCTION public.devis_refus_signe_consequences(_devis_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur requis' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.devis WHERE id=_devis_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL) THEN
    RAISE EXCEPTION 'Devis introuvable'; END IF;
  IF NOT public.devis_peut_valider(_devis_id) THEN
    RAISE EXCEPTION 'Réservé aux admins et au chargé d''affaires de l''affaire' USING ERRCODE='42501'; END IF;
  RETURN public.devis_refus_signe_consequences_interne(_devis_id);
END $$;
REVOKE ALL ON FUNCTION public.devis_refus_signe_consequences(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_refus_signe_consequences(uuid) TO authenticated, service_role;

-- 4. La transition « signé → refusé », avec motif obligatoire -----------------------------------
-- _nouvelle_version = true : la nouvelle version brouillon est créée AVANT le refus, par la fonction
-- existante devis_nouvelle_version (copie complète, le devis signé n'est pas « remplacé »), puis le
-- devis signé passe en refusé, le tout dans la même transaction.
CREATE FUNCTION public.devis_signe_refuser(_devis_id uuid, _motif text, _motif_texte text DEFAULT NULL, _nouvelle_version boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d record; v_cons jsonb; v_new uuid; v_texte text := nullif(btrim(coalesce(_motif_texte,'')),''); v_libelle text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur requis' USING ERRCODE='42501'; END IF;
  IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'Changement réservé à l''application' USING ERRCODE='42501'; END IF;
  IF _motif IS NULL OR _motif NOT IN ('erreur_saisie','renegociation','annulation_client','autre') THEN
    RAISE EXCEPTION 'Motif obligatoire'; END IF;
  IF _motif='autre' AND length(coalesce(v_texte,''))<3 THEN RAISE EXCEPTION 'Précisez le motif'; END IF;
  IF length(coalesce(v_texte,''))>1000 THEN RAISE EXCEPTION 'Motif trop long (1 000 caractères au plus)'; END IF;
  IF _nouvelle_version AND _motif<>'renegociation' THEN
    RAISE EXCEPTION 'La nouvelle version est réservée au motif « renégociation après signature »'; END IF;
  SELECT * INTO d FROM devis WHERE id=_devis_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  IF NOT devis_peut_valider(_devis_id) THEN
    RAISE EXCEPTION 'Réservé aux admins et au chargé d''affaires de l''affaire' USING ERRCODE='42501'; END IF;
  IF d.statut_redaction<>'signe' THEN RAISE EXCEPTION 'Seul un devis signé peut être refusé par cette action'; END IF;
  IF d.statut::text IN ('facture','en_cours','termine','cloture') THEN
    RAISE EXCEPTION 'Devis déjà en production, livré ou facturé : refus impossible'; END IF;
  IF d.pennylane_quote_id IS NULL AND d.pennylane_etat='en_cours' AND d.pennylane_transfere_le > now() - interval '10 minutes' THEN
    RAISE EXCEPTION 'Un transfert Pennylane de ce devis est en cours : réessayez dans quelques minutes'; END IF;
  v_cons := devis_refus_signe_consequences_interne(_devis_id);
  IF _nouvelle_version THEN v_new := devis_nouvelle_version(_devis_id); END IF;
  PERFORM set_config('app.devis_rpc','on',true);
  -- Le statut historique « signé » (ancien circuit) revient à « brouillon » pour ne plus compter ; rien d'autre ne change.
  UPDATE devis SET statut_redaction='refuse',
    statut=CASE WHEN statut::text='signe' THEN 'brouillon'::devis_statut ELSE statut END, updated_at=now()
  WHERE id=_devis_id;
  INSERT INTO devis_statuts_journal(devis_id,affaire_id,de,vers,motif_code,motif_texte,consequences,nouvelle_version_id,auteur)
  VALUES(_devis_id,d.affaire_id,'signe','refuse',_motif,v_texte,v_cons,v_new,auth.uid());
  v_libelle := CASE _motif WHEN 'erreur_saisie' THEN 'erreur de saisie' WHEN 'renegociation' THEN 'renégociation après signature'
    WHEN 'annulation_client' THEN 'annulation client' ELSE 'autre' END;
  IF d.affaire_id IS NOT NULL THEN
    INSERT INTO opportunite_actions(affaire_id,type,texte,auteur_id)
    VALUES(d.affaire_id,'note_interne',format('Devis %s (R%s) passé de signé à refusé — motif : %s%s%s', d.numero, d.version, v_libelle,
      coalesce(' — '||v_texte,''), CASE WHEN v_new IS NOT NULL THEN ' ; nouvelle version en brouillon créée' ELSE '' END), auth.uid());
  END IF;
  RETURN jsonb_build_object('devis_id',_devis_id,'nouvelle_version_id',v_new,
    'plus_aucun_signe',(v_cons->>'autres_signes')::int=0,'consequences',v_cons);
END $$;
REVOKE ALL ON FUNCTION public.devis_signe_refuser(uuid,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_signe_refuser(uuid,text,text,boolean) TO authenticated, service_role;

-- 5. Historique lisible (motif, auteur, date) pour l'éditeur -----------------------------------
CREATE FUNCTION public.devis_statuts_historique(_devis_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.devis_peut_lire(_devis_id) THEN RAISE EXCEPTION 'Droits insuffisants' USING ERRCODE='42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',j.id,'de',j.de,'vers',j.vers,'motif_code',j.motif_code,
      'motif_texte',j.motif_texte,'cree_le',j.cree_le,'auteur_nom',coalesce(nullif(btrim(p.full_name),''),'Utilisateur'),
      'nouvelle_version_id',j.nouvelle_version_id) ORDER BY j.cree_le DESC),'[]'::jsonb)
    FROM public.devis_statuts_journal j LEFT JOIN public.profiles p ON p.id=j.auteur WHERE j.devis_id=_devis_id);
END $$;
REVOKE ALL ON FUNCTION public.devis_statuts_historique(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_statuts_historique(uuid) TO authenticated, service_role;

-- 6. Fabrication : devis d'origine qui ne sont plus signés (bandeau « devis non signé ») --------
-- Lecture seule. Pour chaque devis refusé dont des pièces restent affichées : état de sa famille
-- (version retenue par la reprise = la plus haute en finalisé ou signé). Aucune pièce n'est touchée.
CREATE FUNCTION public.fabrication_devis_non_signes_lire(_affaire uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  PERFORM public.fabrication_assert(_affaire,'lire');
  RETURN (WITH origines AS (
      SELECT DISTINCT d.id, d.numero, public.fabrication_famille_interne(d.id) famille
      FROM public.fabrication_pieces p JOIN public.devis_lignes l ON l.id=p.devis_ligne_id JOIN public.devis d ON d.id=l.devis_id
      WHERE p.affaire_id=_affaire AND d.affaire_id=_affaire AND p.supprime_le IS NULL AND d.statut_redaction='refuse'),
    retenus AS (
      SELECT o.id, o.numero, r.numero numero_retenu, r.statut_redaction statut_retenu FROM origines o
      LEFT JOIN LATERAL (SELECT q.numero, q.statut_redaction FROM public.devis q
        WHERE q.affaire_id=_affaire AND q.redige_dans_staffing AND NOT q.est_modele AND NOT q.archive AND q.supprime_le IS NULL
          AND q.statut_redaction IN ('valide','signe') AND public.fabrication_famille_interne(q.id)=o.famille
        ORDER BY q.version DESC, q.created_at DESC, q.id DESC LIMIT 1) r ON true)
    SELECT coalesce(jsonb_agg(jsonb_build_object('numero',numero,'numero_retenu',numero_retenu,'statut_retenu',statut_retenu) ORDER BY numero),'[]'::jsonb)
    FROM retenus WHERE statut_retenu IS DISTINCT FROM 'signe');
END $$;
REVOKE ALL ON FUNCTION public.fabrication_devis_non_signes_lire(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_devis_non_signes_lire(uuid) TO authenticated, service_role;
