-- Matériaux de devis : épaisseur, longueur, largeur conservées sur chaque ligne (demande de Gabin, 04/12/2026 ; décisions du 04/12 au soir).
-- À APPROUVER — rien n'est appliqué tant que Gabin n'a pas donné son accord.
--
-- Ce que la migration NE fait PAS : aucun prix, quantité, coefficient, désignation, unité, date de tarif ni date de modification
-- d'un devis existant n'est touché (un contrôle par empreinte, en fin de migration, annule tout si l'un d'eux a bougé).
-- Rien ne change pour le PDF client ni pour l'export ProGBat.
--
-- PARTIE 1 — ADDITIVE : sept colonnes, deux fonctions utilitaires, une fonction de lecture, une fonction « Vérifié », reprise des dimensions.
-- PARTIE 2 — NON ADDITIVE : quatre fonctions existantes redéfinies en entier depuis leur définition relue le 04/12/2026.
-- PARTIE 3 — CONTRÔLE : empreinte avant / après.

-- ───────────────────────────── Empreinte « avant » (contrôlée en partie 3) ─────────────────────────────
CREATE TEMP TABLE _materiaux_dimensions_avant ON COMMIT DROP AS
SELECT (SELECT md5(coalesce(string_agg(concat_ws('|', m.id, m.ligne_id, m.materiau_id, m.designation, m.fournisseur, m.ref, m.unite, m.quantite, m.prix_achat, m.coefficient,
                 m.date_tarif, m.ordre, m.propose_catalogue, m.supprime_le, m.created_at, m.created_by, m.aide_conversion::text), E'\n' ORDER BY m.id), ''))
          FROM public.devis_materiaux m) AS lignes,
       (SELECT md5(coalesce(string_agg(concat_ws('|', d.id, d.updated_at, d.modifie_par_humain_le, d.modifie_par_humain_id, d.note_mcp, d.statut_redaction), E'\n' ORDER BY d.id), ''))
          FROM public.devis d) AS devis,
       (SELECT count(*) FROM public.devis_materiaux) AS nb;

-- ═════════════════════════════ PARTIE 1 — ADDITIVE ═════════════════════════════

-- 1.1 Colonnes : instantané des dimensions (mm) pris dans le catalogue à l'ajout, origine de la ligne, suivi « épaisseur à vérifier ».
ALTER TABLE public.devis_materiaux
  ADD COLUMN epaisseur_mm numeric,
  ADD COLUMN longueur_mm numeric,
  ADD COLUMN largeur_mm numeric,
  ADD COLUMN ajoute_par_mcp boolean NOT NULL DEFAULT false,
  ADD COLUMN epaisseur_supposee boolean NOT NULL DEFAULT false,
  ADD COLUMN epaisseur_verifiee_le timestamptz,
  ADD COLUMN epaisseur_verifiee_par uuid;
COMMENT ON COLUMN public.devis_materiaux.epaisseur_mm IS 'Épaisseur (mm) copiée du catalogue à l''ajout de la ligne ; jamais recalculée ensuite.';
COMMENT ON COLUMN public.devis_materiaux.longueur_mm IS 'Longueur (mm) copiée du catalogue à l''ajout de la ligne ; jamais recalculée ensuite.';
COMMENT ON COLUMN public.devis_materiaux.largeur_mm IS 'Largeur (mm) copiée du catalogue à l''ajout de la ligne ; jamais recalculée ensuite.';
COMMENT ON COLUMN public.devis_materiaux.ajoute_par_mcp IS 'Ligne créée par un remplissage de Claude (connecteur).';
COMMENT ON COLUMN public.devis_materiaux.epaisseur_supposee IS 'Épaisseur à vérifier : ligne de Claude sur un produit vendu en plusieurs épaisseurs, épaisseur non confirmée.';
COMMENT ON COLUMN public.devis_materiaux.epaisseur_verifiee_le IS 'Date du clic « Vérifié » dans l''éditeur (lève la pastille).';

-- 1.2 Index : retrouver vite les autres épaisseurs d'un produit (31 962 articles actifs).
CREATE INDEX materiaux_produit_norm ON public.materiaux_catalogue (produit_norm) WHERE actif;

-- 1.3 Écriture d'un nombre de millimètres à la française : 19, 0,8, 12,5.
CREATE FUNCTION public.materiaux_mm_texte(_n numeric) RETURNS text
 LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO 'public'
AS $$ SELECT replace(trim_scale(_n)::text, '.', ',') $$;

-- 1.4 Épaisseurs dans lesquelles un produit existe : même nom normalisé et même format que l'article donné,
--     tous fournisseurs confondus, articles actifs et en cours de validité. Usage interne (appelée par les fonctions ci-dessous).
CREATE FUNCTION public.materiaux_epaisseurs_du_produit(_materiau_id uuid) RETURNS numeric[]
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT coalesce(array_agg(DISTINCT c.epaisseur_mm ORDER BY c.epaisseur_mm) FILTER (WHERE c.epaisseur_mm IS NOT NULL), '{}'::numeric[])
    FROM materiaux_catalogue o
    JOIN materiaux_catalogue c ON c.produit_norm = o.produit_norm AND materiaux_norm(c.format_texte) = materiaux_norm(o.format_texte)
   WHERE o.id = _materiau_id AND c.actif AND (c.valide_jusquau IS NULL OR c.valide_jusquau >= current_date);
$$;
REVOKE ALL ON FUNCTION public.materiaux_epaisseurs_du_produit(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.materiaux_epaisseurs_du_produit(uuid) TO service_role;

-- 1.5 Lecture pour l'éditeur et pour Claude : dimensions d'articles du catalogue et autres épaisseurs du même produit. Aucun prix.
--     Mêmes droits que la recherche de matériaux.
CREATE FUNCTION public.materiaux_epaisseurs_disponibles(_ids uuid[])
 RETURNS TABLE(id uuid, produit text, format_texte text, unite text, epaisseur_mm numeric, longueur_mm numeric, largeur_mm numeric, epaisseurs numeric[])
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT (current_user_has_capability('devis.rediger') OR current_user_has_capability('devis.parametres')) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF coalesce(cardinality(_ids),0) > 300 THEN RAISE EXCEPTION 'Trop d''articles demandés (300 au maximum)'; END IF;
  RETURN QUERY
  SELECT c.id, c.produit, c.format_texte, c.unite, c.epaisseur_mm, c.longueur_mm, c.largeur_mm, materiaux_epaisseurs_du_produit(c.id)
    FROM materiaux_catalogue c WHERE c.id = ANY(_ids);
END $$;
REVOKE ALL ON FUNCTION public.materiaux_epaisseurs_disponibles(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.materiaux_epaisseurs_disponibles(uuid[]) TO authenticated, service_role;

-- 1.6 Bouton « Vérifié » de l'éditeur : lève la pastille « épaisseur à vérifier ». Mêmes droits que toute écriture sur un brouillon
--     (devis_assert_ecriture : droit d'écrire sur ce devis, brouillon uniquement ; un jeton du connecteur Claude est refusé).
CREATE FUNCTION public.devis_materiau_epaisseur_verifier(_devis_materiau_id uuid) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_l uuid;
BEGIN
  SELECT ligne_id INTO v_l FROM devis_materiaux WHERE id=_devis_materiau_id AND supprime_le IS NULL;
  IF v_l IS NULL THEN RAISE EXCEPTION 'Ligne matériau introuvable'; END IF;
  PERFORM devis_assert_ecriture(devis_de_ligne(v_l));
  IF mcp_dispatch_actif() THEN RAISE EXCEPTION 'La vérification de l''épaisseur est réservée à une personne, dans l''éditeur' USING ERRCODE='42501'; END IF;
  UPDATE devis_materiaux SET epaisseur_verifiee_le=now(), epaisseur_verifiee_par=auth.uid() WHERE id=_devis_materiau_id;
END $$;
REVOKE ALL ON FUNCTION public.devis_materiau_epaisseur_verifier(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_materiau_epaisseur_verifier(uuid) TO authenticated, service_role;

-- 1.7 Reprise des lignes existantes. Seules les nouvelles colonnes sont écrites.
--     Le déclencheur « modifié par un humain » de devis_materiaux ne fait rien sans utilisateur connecté (cas d'une migration) :
--     aucune date de modification de devis ne bouge ; la partie 3 le contrôle.
-- a) dimensions reprises de l'article d'origine (tous les articles d'origine existent encore, contrôle du 04/12)
UPDATE public.devis_materiaux m
   SET epaisseur_mm = c.epaisseur_mm, longueur_mm = c.longueur_mm, largeur_mm = c.largeur_mm
  FROM public.materiaux_catalogue c
 WHERE c.id = m.materiau_id AND (c.epaisseur_mm IS NOT NULL OR c.longueur_mm IS NOT NULL OR c.largeur_mm IS NOT NULL);
-- b) lignes créées par un remplissage de Claude : même devis et même instant qu'un devis_remplir journalisé « exécuté »
UPDATE public.devis_materiaux m
   SET ajoute_par_mcp = true
  FROM public.devis_lignes l
 WHERE l.id = m.ligne_id
   AND EXISTS (SELECT 1 FROM public.devis_mcp_journal j
                WHERE j.outil = 'devis_remplir' AND j.statut = 'execute' AND j.devis_id = l.devis_id AND j.cree_le = m.created_at);
-- c) pastille « épaisseur à vérifier » : uniquement dans les devis encore en brouillon, pour ces lignes de Claude,
--    quand le produit existe en plusieurs épaisseurs (décision n° 1 de Gabin)
UPDATE public.devis_materiaux m
   SET epaisseur_supposee = true
  FROM public.devis_lignes l JOIN public.devis d ON d.id = l.devis_id
 WHERE l.id = m.ligne_id AND m.ajoute_par_mcp AND m.materiau_id IS NOT NULL
   AND d.statut_redaction = 'brouillon' AND NOT d.est_modele AND d.supprime_le IS NULL
   AND cardinality(public.materiaux_epaisseurs_du_produit(m.materiau_id)) >= 2;

-- ═════════════════════════════ PARTIE 2 — NON ADDITIVE (fonctions redéfinies en entier) ═════════════════════════════
-- 2.1 devis_materiau_enregistrer : à l'ajout depuis le catalogue, copie des trois dimensions ; désignation avec l'épaisseur quand le produit
--     existe en plusieurs épaisseurs (« Medium M1 19 mm — 2800×2070 ») ; ligne marquée « ajoutée par Claude » pendant un remplissage du
--     connecteur ; dans ce cas seulement, refus si l'épaisseur attendue manque ou ne correspond pas à l'article. La modification d'une ligne
--     existante (quantité, coefficient, prix…) est inchangée, tout comme les ajouts faits par une personne (hors désignation et dimensions).
-- 2.2 devis_copier_sous_arbre (nouvelle version, devis séparé, modèle) : les nouvelles colonnes suivent la ligne copiée.
-- 2.3 devis_materiau_maj_prix : les dimensions ne suivent le catalogue que si la mise à jour du prix change d'article.
-- 2.4 devis_remplir_lot : le remplacement d'un matériau transmet epaisseur_mm / epaisseur_supposee ; les épaisseurs supposées sont
--     ajoutées à la note. Tout le reste est identique.

CREATE OR REPLACE FUNCTION public.devis_materiau_enregistrer(_ligne_id uuid, _m jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_d uuid := devis_de_ligne(_ligne_id); v_id uuid := NULLIF(_m->>'id','')::uuid; c record; v_coef numeric;
        v_couts boolean := current_user_has_capability('devis.couts'); v_cat uuid;
        v_mcp boolean := mcp_dispatch_actif(); v_eps numeric[]; v_multi boolean; v_dem numeric; v_sup boolean := false;
BEGIN
  PERFORM devis_assert_ecriture(v_d);
  SELECT coef_materiaux_defaut INTO v_coef FROM devis WHERE id=v_d;
  IF v_id IS NULL THEN
    v_cat := NULLIF(_m->>'materiau_id','')::uuid;
    IF v_cat IS NOT NULL THEN
      SELECT m.*, f.nom fnom INTO c FROM materiaux_catalogue m JOIN fournisseurs_tarifs f ON f.id=m.fournisseur_id WHERE m.id=v_cat AND m.actif;
      IF NOT FOUND THEN RAISE EXCEPTION 'Matériau introuvable dans le catalogue actif'; END IF;
      -- Épaisseurs du même produit (même nom normalisé, même format, articles actifs, tous fournisseurs)
      v_eps := materiaux_epaisseurs_du_produit(v_cat);
      v_multi := cardinality(v_eps) >= 2;
      IF v_mcp THEN
        -- Remplissage par Claude : l'épaisseur attendue est exigée dès qu'il en existe plusieurs, et doit être celle de l'article choisi.
        v_dem := NULLIF(_m->>'epaisseur_mm','')::numeric;
        IF v_multi AND v_dem IS NULL THEN
          RAISE EXCEPTION '% existe en % mm : précise l''épaisseur attendue (epaisseur_mm)', concat_ws(' ',c.produit,c.format_texte),
            (SELECT string_agg(materiaux_mm_texte(x), ', ' ORDER BY x) FROM unnest(v_eps) x);
        END IF;
        IF v_dem IS NOT NULL AND c.epaisseur_mm IS NOT NULL AND v_dem <> c.epaisseur_mm THEN
          RAISE EXCEPTION 'L''article choisi (%) fait % mm, tu as demandé % mm', concat_ws(' ',c.produit,c.format_texte), materiaux_mm_texte(c.epaisseur_mm), materiaux_mm_texte(v_dem);
        END IF;
        -- « à vérifier » : épaisseur déclarée supposée, ou article sans épaisseur connue alors que le produit en a plusieurs
        v_sup := v_multi AND (coalesce((_m->>'epaisseur_supposee')::boolean,false) OR c.epaisseur_mm IS NULL);
      END IF;
      INSERT INTO devis_materiaux(ligne_id,materiau_id,designation,fournisseur,ref,unite,quantite,aide_conversion,prix_achat,date_tarif,coefficient,ordre,
        epaisseur_mm,longueur_mm,largeur_mm,ajoute_par_mcp,epaisseur_supposee)
      VALUES(_ligne_id,v_cat,
        concat_ws(' — ', CASE WHEN v_multi AND c.epaisseur_mm IS NOT NULL THEN c.produit||' '||materiaux_mm_texte(c.epaisseur_mm)||' mm' ELSE c.produit END, c.format_texte),
        c.fnom,c.ref,c.unite,coalesce((_m->>'quantite')::numeric,1),_m->'aide_conversion',
        coalesce(c.prix_achat_net, CASE WHEN v_couts THEN (_m->>'prix_achat')::numeric END, 0),c.date_tarif,
        coalesce((_m->>'coefficient')::numeric,v_coef,1.45),
        coalesce((_m->>'ordre')::numeric,(SELECT coalesce(max(ordre),0)+1 FROM devis_materiaux WHERE ligne_id=_ligne_id)),
        c.epaisseur_mm,c.longueur_mm,c.largeur_mm,v_mcp,v_sup)
      RETURNING id INTO v_id;
    ELSE
      INSERT INTO devis_materiaux(ligne_id,designation,fournisseur,ref,unite,quantite,aide_conversion,prix_achat,coefficient,propose_catalogue,ordre,ajoute_par_mcp)
      VALUES(_ligne_id,coalesce(NULLIF(_m->>'designation',''),'Matériau'),_m->>'fournisseur',_m->>'ref',_m->>'unite',coalesce((_m->>'quantite')::numeric,1),
        _m->'aide_conversion',coalesce((_m->>'prix_achat')::numeric,0),coalesce((_m->>'coefficient')::numeric,v_coef,1.45),
        coalesce((_m->>'propose_catalogue')::boolean,false),
        coalesce((_m->>'ordre')::numeric,(SELECT coalesce(max(ordre),0)+1 FROM devis_materiaux WHERE ligne_id=_ligne_id)),v_mcp)
      RETURNING id INTO v_id;
    END IF;
  ELSE
    UPDATE devis_materiaux SET
      quantite = CASE WHEN _m ? 'quantite' THEN coalesce((_m->>'quantite')::numeric,0) ELSE quantite END,
      aide_conversion = CASE WHEN _m ? 'aide_conversion' THEN _m->'aide_conversion' ELSE aide_conversion END,
      coefficient = CASE WHEN _m ? 'coefficient' THEN coalesce((_m->>'coefficient')::numeric,1) ELSE coefficient END,
      designation = CASE WHEN _m ? 'designation' AND materiau_id IS NULL THEN _m->>'designation' ELSE designation END,
      fournisseur = CASE WHEN _m ? 'fournisseur' AND materiau_id IS NULL THEN _m->>'fournisseur' ELSE fournisseur END,
      ref = CASE WHEN _m ? 'ref' AND materiau_id IS NULL THEN _m->>'ref' ELSE ref END,
      unite = CASE WHEN _m ? 'unite' AND materiau_id IS NULL THEN _m->>'unite' ELSE unite END,
      prix_achat = CASE WHEN _m ? 'prix_achat' AND (materiau_id IS NULL OR v_couts) THEN coalesce((_m->>'prix_achat')::numeric,0) ELSE prix_achat END,
      propose_catalogue = CASE WHEN _m ? 'propose_catalogue' THEN coalesce((_m->>'propose_catalogue')::boolean,false) ELSE propose_catalogue END,
      ordre = CASE WHEN _m ? 'ordre' THEN (_m->>'ordre')::numeric ELSE ordre END
    WHERE id=v_id AND ligne_id=_ligne_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Ligne matériau introuvable'; END IF;
  END IF;
  RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.devis_copier_sous_arbre(_src_devis uuid, _dst_devis uuid, _racine uuid, _parent_dst uuid, _reevaluer boolean, _ordre numeric DEFAULT NULL::numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE rec record; v_map jsonb := '{}'; v_new uuid; v_parent uuid; v_coef numeric;
BEGIN
  SELECT coef_materiaux_defaut INTO v_coef FROM devis WHERE id=_dst_devis;
  FOR rec IN
    WITH RECURSIVE t AS (
      SELECT l.id, l.parent_id, 0 AS depth, l.ordre FROM devis_lignes l
      WHERE l.devis_id=_src_devis AND l.supprime_le IS NULL AND (CASE WHEN _racine IS NULL THEN l.parent_id IS NULL ELSE l.id=_racine END)
      UNION ALL
      SELECT c.id, c.parent_id, t.depth+1, c.ordre FROM devis_lignes c JOIN t ON c.parent_id=t.id WHERE c.supprime_le IS NULL)
    SELECT t.id, t.parent_id, t.depth FROM t ORDER BY t.depth, t.ordre
  LOOP
    v_parent := CASE WHEN rec.depth=0 THEN _parent_dst ELSE (v_map->>rec.parent_id::text)::uuid END;
    INSERT INTO devis_lignes(devis_id,parent_id,type,ordre,libelle,quantite,descriptif_client,longueur_mm,largeur_mm,hauteur_mm,finition,texte,interne,source_ligne_id,option_incluse)
    SELECT _dst_devis,v_parent,type,CASE WHEN rec.depth=0 AND _ordre IS NOT NULL THEN _ordre ELSE ordre END,libelle,quantite,descriptif_client,longueur_mm,largeur_mm,hauteur_mm,finition,texte,interne,id,option_incluse
    FROM devis_lignes WHERE id=rec.id RETURNING id INTO v_new;
    v_map := v_map || jsonb_build_object(rec.id::text, v_new);

    INSERT INTO devis_heures(ligne_id,poste_id,niveau,heures,par_unite,taux_vente,taux_grille,cout_revient,ordre,montant_force)
    SELECT v_new,h.poste_id,h.niveau,h.heures,h.par_unite,
      CASE WHEN _reevaluer THEN coalesce(g.taux_vente,h.taux_vente) ELSE h.taux_vente END,
      CASE WHEN _reevaluer THEN coalesce(g.taux_vente,h.taux_grille) ELSE h.taux_grille END,
      CASE WHEN _reevaluer THEN coalesce(g.cout_revient,h.cout_revient) ELSE h.cout_revient END, h.ordre, h.montant_force
    FROM devis_heures h LEFT JOIN v_devis_taux_courants g ON g.poste_id=h.poste_id AND g.niveau=h.niveau
    WHERE h.ligne_id=rec.id AND h.supprime_le IS NULL;

    INSERT INTO devis_materiaux(ligne_id,materiau_id,designation,fournisseur,ref,unite,quantite,aide_conversion,prix_achat,date_tarif,coefficient,propose_catalogue,ordre,
      epaisseur_mm,longueur_mm,largeur_mm,ajoute_par_mcp,epaisseur_supposee,epaisseur_verifiee_le,epaisseur_verifiee_par)
    SELECT v_new, coalesce(CASE WHEN _reevaluer THEN c.id END, m.materiau_id), m.designation,m.fournisseur,m.ref,m.unite,m.quantite,m.aide_conversion,
      CASE WHEN _reevaluer AND c.prix_achat_net IS NOT NULL THEN c.prix_achat_net ELSE m.prix_achat END,
      CASE WHEN _reevaluer AND c.id IS NOT NULL THEN c.date_tarif ELSE m.date_tarif END,
      m.coefficient, m.propose_catalogue, m.ordre,
      -- dimensions : copie de la ligne ; elles ne suivent le catalogue que si la copie change d'article
      CASE WHEN _reevaluer AND c.id IS NOT NULL AND c.id IS DISTINCT FROM m.materiau_id THEN c.epaisseur_mm ELSE m.epaisseur_mm END,
      CASE WHEN _reevaluer AND c.id IS NOT NULL AND c.id IS DISTINCT FROM m.materiau_id THEN c.longueur_mm ELSE m.longueur_mm END,
      CASE WHEN _reevaluer AND c.id IS NOT NULL AND c.id IS DISTINCT FROM m.materiau_id THEN c.largeur_mm ELSE m.largeur_mm END,
      m.ajoute_par_mcp, m.epaisseur_supposee, m.epaisseur_verifiee_le, m.epaisseur_verifiee_par
    FROM devis_materiaux m
    LEFT JOIN materiaux_catalogue o ON o.id=m.materiau_id
    LEFT JOIN LATERAL (SELECT c2.* FROM materiaux_catalogue c2 WHERE c2.actif AND c2.fournisseur_id=o.fournisseur_id
                       AND (c2.id=o.id OR (o.ref IS NOT NULL AND c2.ref=o.ref)) ORDER BY (c2.id=o.id) DESC LIMIT 1) c ON true
    WHERE m.ligne_id=rec.id AND m.supprime_le IS NULL;

    INSERT INTO devis_lignes_libres(ligne_id,categorie,forfait_cle,designation,unite,quantite,prix_achat,prix_forfait,coefficient,par_unite,ordre,heures_info,poste_info_id)
    SELECT v_new,f.categorie,f.forfait_cle,f.designation,f.unite,f.quantite,f.prix_achat,
      CASE WHEN _reevaluer AND f.forfait_cle IS NOT NULL THEN coalesce((SELECT valeur FROM v_devis_parametres_courants WHERE cle=f.forfait_cle),f.prix_forfait) ELSE f.prix_forfait END,
      f.coefficient,f.par_unite,f.ordre,f.heures_info,f.poste_info_id
    FROM devis_lignes_libres f WHERE f.ligne_id=rec.id AND f.supprime_le IS NULL;

    INSERT INTO devis_photos(devis_id,ligne_id,storage_path,thumb_path,mime,width,height,size_bytes,legende,visible_client,ordre)
    SELECT _dst_devis,v_new,storage_path,thumb_path,mime,width,height,size_bytes,legende,visible_client,ordre
    FROM devis_photos WHERE ligne_id=rec.id AND deleted_at IS NULL;
  END LOOP;
  RETURN CASE WHEN _racine IS NULL THEN NULL ELSE (v_map->>_racine::text)::uuid END;
END $function$;

CREATE OR REPLACE FUNCTION public.devis_materiau_maj_prix(_devis_materiau_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_l uuid; e record;
BEGIN
  SELECT ligne_id INTO v_l FROM devis_materiaux WHERE id=_devis_materiau_id;
  PERFORM devis_assert_ecriture(devis_de_ligne(v_l));
  SELECT * INTO e FROM devis_materiaux_ecarts(devis_de_ligne(v_l)) x WHERE x.devis_materiau_id=_devis_materiau_id;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE devis_materiaux m SET materiau_id=c.id, prix_achat=c.prix_achat_net, date_tarif=c.date_tarif,
    -- dimensions : inchangées, sauf si la mise à jour du prix change d'article
    epaisseur_mm=CASE WHEN c.id IS DISTINCT FROM m.materiau_id THEN c.epaisseur_mm ELSE m.epaisseur_mm END,
    longueur_mm=CASE WHEN c.id IS DISTINCT FROM m.materiau_id THEN c.longueur_mm ELSE m.longueur_mm END,
    largeur_mm=CASE WHEN c.id IS DISTINCT FROM m.materiau_id THEN c.largeur_mm ELSE m.largeur_mm END
  FROM materiaux_catalogue c WHERE m.id=_devis_materiau_id AND c.id=e.nouveau_materiau_id;
END $function$;

CREATE OR REPLACE FUNCTION public.devis_remplir_lot(_devis_id uuid, _lignes jsonb, _ops jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE e jsonb; ch jsonb; i int := 0; lid uuid; v_id uuid; v_parent uuid; refs jsonb := '{}'::jsonb; h jsonb; m jsonb; f jsonb; v_poste uuid; v_niv text; k text;
        v_mods jsonb := coalesce(_ops->'modifications','[]'::jsonb); v_sups jsonb := coalesce(_ops->'suppressions','[]'::jsonb);
        o record; groupes jsonb := '[]'::jsonb; v_note text;
        nb_l int := 0; nb_h int := 0; nb_m int := 0; nb_f int := 0;
        mj_l int := 0; mj_h int := 0; mj_m int := 0; mj_f int := 0;
        sp_l int := 0; sp_h int := 0; sp_m int := 0; sp_f int := 0; total int := 0;
        c_ligne CONSTANT text[] := ARRAY['libelle','quantite','descriptif_client','longueur_mm','largeur_mm','hauteur_mm','finition','texte','interne'];
        c_heure CONSTANT text[] := ARRAY['heures','niveau','taux_vente','montant_force','par_unite'];
        c_mat CONSTANT text[] := ARRAY['quantite','coefficient','materiau_id','epaisseur_mm','epaisseur_supposee'];
        c_libre CONSTANT text[] := ARRAY['quantite','prix_forfait','prix_achat','designation','coefficient','unite','heures_info'];
BEGIN
  PERFORM devis_assert_ecriture(_devis_id);
  _lignes := coalesce(_lignes,'[]'::jsonb);
  IF jsonb_typeof(_lignes) <> 'array' OR jsonb_typeof(v_mods) <> 'array' OR jsonb_typeof(v_sups) <> 'array' THEN RAISE EXCEPTION 'Lot mal formé'; END IF;
  IF jsonb_array_length(_lignes)+jsonb_array_length(v_mods)+jsonb_array_length(v_sups)=0 THEN RAISE EXCEPTION 'Lot vide'; END IF;
  SELECT count(*) + coalesce(sum(jsonb_array_length(coalesce(x->'heures','[]'))+jsonb_array_length(coalesce(x->'materiaux','[]'))+jsonb_array_length(coalesce(x->'libres','[]'))),0)
    INTO total FROM jsonb_array_elements(_lignes) x;
  total := total + jsonb_array_length(v_mods) + jsonb_array_length(v_sups);
  IF total > 300 THEN RAISE EXCEPTION 'Lot limité à 300 lignes (reçu %) : découper en plusieurs appels', total; END IF;

  -- 1. Modifications d'éléments existants
  FOR e IN SELECT value FROM jsonb_array_elements(v_mods) LOOP
    i := i + 1;
    BEGIN
      v_id := NULLIF(e->>'id','')::uuid; ch := coalesce(e->'champs','{}'::jsonb);
      IF v_id IS NULL THEN RAISE EXCEPTION 'id obligatoire'; END IF;
      IF jsonb_typeof(ch) <> 'object' OR ch = '{}'::jsonb THEN RAISE EXCEPTION 'Modification vide'; END IF;
      IF e->>'cible' = 'ligne' THEN
        FOR k IN SELECT jsonb_object_keys(ch) LOOP IF NOT (k = ANY(c_ligne) OR k='incluse') THEN RAISE EXCEPTION 'Champ non modifiable : %', k; END IF; END LOOP;
        IF NOT EXISTS (SELECT 1 FROM devis_lignes WHERE id=v_id AND devis_id=_devis_id AND supprime_le IS NULL) THEN RAISE EXCEPTION 'Ligne introuvable dans ce devis'; END IF;
        IF ch - 'incluse' <> '{}'::jsonb THEN PERFORM devis_ligne_enregistrer(_devis_id, (ch - 'incluse') || jsonb_build_object('id', v_id)); END IF;
        IF ch ? 'incluse' THEN PERFORM devis_option_inclure(v_id, (ch->>'incluse')::boolean); END IF;
        mj_l := mj_l + 1;
      ELSIF e->>'cible' = 'heure' THEN
        FOR k IN SELECT jsonb_object_keys(ch) LOOP IF NOT k = ANY(c_heure) THEN RAISE EXCEPTION 'Champ non modifiable : %', k; END IF; END LOOP;
        SELECT h2.ligne_id INTO lid FROM devis_heures h2 JOIN devis_lignes l ON l.id=h2.ligne_id WHERE h2.id=v_id AND l.devis_id=_devis_id AND h2.supprime_le IS NULL AND l.supprime_le IS NULL;
        IF lid IS NULL THEN RAISE EXCEPTION 'Ligne d''heures introuvable dans ce devis'; END IF;
        PERFORM devis_heure_enregistrer(lid, ch || jsonb_build_object('id', v_id));
        mj_h := mj_h + 1;
      ELSIF e->>'cible' = 'materiau' THEN
        FOR k IN SELECT jsonb_object_keys(ch) LOOP IF NOT k = ANY(c_mat) THEN RAISE EXCEPTION 'Champ non modifiable : %', k; END IF; END LOOP;
        SELECT m2.ligne_id, m2.materiau_id, m2.quantite, m2.coefficient, m2.ordre INTO o
          FROM devis_materiaux m2 JOIN devis_lignes l ON l.id=m2.ligne_id WHERE m2.id=v_id AND l.devis_id=_devis_id AND m2.supprime_le IS NULL AND l.supprime_le IS NULL;
        IF o.ligne_id IS NULL THEN RAISE EXCEPTION 'Matériau introuvable dans ce devis'; END IF;
        IF ch ? 'materiau_id' AND NULLIF(ch->>'materiau_id','')::uuid IS DISTINCT FROM o.materiau_id THEN
          -- changement de référence catalogue : l'ancienne ligne part à la corbeille, la nouvelle reprend quantité, coefficient et place
          IF NULLIF(ch->>'materiau_id','') IS NULL THEN RAISE EXCEPTION 'materiau_id vide'; END IF;
          PERFORM devis_element_supprimer('materiau', v_id);
          PERFORM devis_materiau_enregistrer(o.ligne_id, jsonb_build_object('materiau_id', ch->>'materiau_id',
            'quantite', coalesce((ch->>'quantite')::numeric, o.quantite), 'coefficient', coalesce((ch->>'coefficient')::numeric, o.coefficient), 'ordre', o.ordre,
            'epaisseur_mm', ch->'epaisseur_mm', 'epaisseur_supposee', ch->'epaisseur_supposee'));
        ELSE
          IF ch ? 'epaisseur_mm' OR ch ? 'epaisseur_supposee' THEN RAISE EXCEPTION 'epaisseur_mm et epaisseur_supposee ne s''emploient qu''avec un changement de materiau_id'; END IF;
          PERFORM devis_materiau_enregistrer(o.ligne_id, (ch - 'materiau_id') || jsonb_build_object('id', v_id));
        END IF;
        mj_m := mj_m + 1;
      ELSIF e->>'cible' = 'libre' THEN
        FOR k IN SELECT jsonb_object_keys(ch) LOOP IF NOT k = ANY(c_libre) THEN RAISE EXCEPTION 'Champ non modifiable : %', k; END IF; END LOOP;
        SELECT f2.ligne_id INTO lid FROM devis_lignes_libres f2 JOIN devis_lignes l ON l.id=f2.ligne_id WHERE f2.id=v_id AND l.devis_id=_devis_id AND f2.supprime_le IS NULL AND l.supprime_le IS NULL;
        IF lid IS NULL THEN RAISE EXCEPTION 'Ligne libre introuvable dans ce devis'; END IF;
        PERFORM devis_libre_enregistrer(lid, ch || jsonb_build_object('id', v_id));
        mj_f := mj_f + 1;
      ELSE RAISE EXCEPTION 'cible inconnue « % » (ligne, heure, materiau ou libre)', coalesce(e->>'cible','?');
      END IF;
      lid := NULL;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Modification % : % — rien n''a été écrit', i, SQLERRM;
    END;
  END LOOP;

  -- 2. Suppressions logiques (restaurables dans la corbeille de l'éditeur)
  i := 0;
  FOR e IN SELECT value FROM jsonb_array_elements(v_sups) LOOP
    i := i + 1;
    BEGIN
      v_id := NULLIF(e->>'id','')::uuid;
      IF v_id IS NULL THEN RAISE EXCEPTION 'id obligatoire'; END IF;
      IF e->>'cible' = 'ligne' THEN
        IF NOT EXISTS (SELECT 1 FROM devis_lignes WHERE id=v_id AND devis_id=_devis_id AND supprime_le IS NULL) THEN RAISE EXCEPTION 'Ligne introuvable dans ce devis (ou déjà supprimée)'; END IF;
        groupes := groupes || to_jsonb(devis_ligne_supprimer(v_id, 'avec_contenu', NULL));
        sp_l := sp_l + 1;
      ELSIF e->>'cible' IN ('heure','materiau','libre') THEN
        IF NOT EXISTS (
          SELECT 1 FROM devis_lignes l WHERE l.devis_id=_devis_id AND l.supprime_le IS NULL AND l.id = CASE e->>'cible'
            WHEN 'heure' THEN (SELECT ligne_id FROM devis_heures WHERE id=v_id AND supprime_le IS NULL)
            WHEN 'materiau' THEN (SELECT ligne_id FROM devis_materiaux WHERE id=v_id AND supprime_le IS NULL)
            ELSE (SELECT ligne_id FROM devis_lignes_libres WHERE id=v_id AND supprime_le IS NULL) END)
        THEN RAISE EXCEPTION 'Élément introuvable dans ce devis (ou déjà supprimé)'; END IF;
        PERFORM devis_element_supprimer(e->>'cible', v_id);
        IF e->>'cible'='heure' THEN sp_h := sp_h + 1; ELSIF e->>'cible'='materiau' THEN sp_m := sp_m + 1; ELSE sp_f := sp_f + 1; END IF;
      ELSE RAISE EXCEPTION 'cible inconnue « % » (ligne, heure, materiau ou libre)', coalesce(e->>'cible','?');
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Suppression % : % — rien n''a été écrit', i, SQLERRM;
    END;
  END LOOP;

  -- 3. Ajouts (et compléments d'une ligne existante via ligne_id)
  i := 0;
  FOR e IN SELECT value FROM jsonb_array_elements(_lignes) LOOP
    i := i + 1;
    BEGIN
      v_parent := NULLIF(e->>'parent_id','')::uuid;
      IF e ? 'parent_ref' THEN
        v_parent := NULLIF(refs->>(e->>'parent_ref'),'')::uuid;
        IF v_parent IS NULL THEN RAISE EXCEPTION 'parent_ref inconnu « % »', e->>'parent_ref'; END IF;
      END IF;
      IF NULLIF(e->>'ligne_id','') IS NOT NULL THEN
        lid := (e->>'ligne_id')::uuid;
        IF NOT EXISTS (SELECT 1 FROM devis_lignes WHERE id=lid AND devis_id=_devis_id AND supprime_le IS NULL) THEN RAISE EXCEPTION 'Ligne existante introuvable'; END IF;
        ch := e - 'id' - 'ref' - 'parent_ref' - 'parent_id' - 'ligne_id' - 'type' - 'heures' - 'materiaux' - 'libres' - 'incluse';
        FOR k IN SELECT jsonb_object_keys(ch) LOOP IF NOT k = ANY(c_ligne) THEN RAISE EXCEPTION 'Champ non modifiable : %', k; END IF; END LOOP;
        IF ch <> '{}'::jsonb THEN PERFORM devis_ligne_enregistrer(_devis_id, ch || jsonb_build_object('id', lid)); mj_l := mj_l + 1; END IF;
      ELSE
        IF NULLIF(e->>'type','') IS NULL THEN RAISE EXCEPTION 'type ou ligne_id obligatoire'; END IF;
        lid := devis_ligne_enregistrer(_devis_id, (e - 'id' - 'ref' - 'parent_ref' - 'ligne_id' - 'heures' - 'materiaux' - 'libres' - 'incluse')
                 || jsonb_build_object('parent_id', v_parent));
        nb_l := nb_l + 1;
      END IF;
      IF e ? 'ref' THEN refs := refs || jsonb_build_object(e->>'ref', lid); END IF;
      IF e ? 'incluse' THEN PERFORM devis_option_inclure(lid, (e->>'incluse')::boolean); END IF;
      FOR h IN SELECT value FROM jsonb_array_elements(coalesce(e->'heures','[]'::jsonb)) LOOP
        v_id := NULLIF(h->>'id','')::uuid;
        IF v_id IS NOT NULL THEN
          IF NOT EXISTS (SELECT 1 FROM devis_heures WHERE id=v_id AND ligne_id=lid AND supprime_le IS NULL) THEN RAISE EXCEPTION 'Ligne d''heures introuvable sur cette ligne'; END IF;
          PERFORM devis_heure_enregistrer(lid, (h - 'id' - 'poste' - 'poste_id') || jsonb_build_object('id', v_id));
          mj_h := mj_h + 1; CONTINUE;
        END IF;
        v_poste := NULLIF(h->>'poste_id','')::uuid;
        IF v_poste IS NULL THEN SELECT id INTO v_poste FROM devis_postes_ref WHERE code=h->>'poste' AND actif; END IF;
        IF v_poste IS NULL THEN RAISE EXCEPTION 'Poste inconnu « % »', coalesce(h->>'poste','?'); END IF;
        -- ligne existante (ligne_id) : même poste + niveau déjà présent = mise à jour au lieu d'un doublon ; une ligne nouvelle garde ses heures telles qu'envoyées
        v_niv := coalesce(NULLIF(h->>'niveau',''),
          (SELECT niveau FROM v_devis_taux_courants WHERE poste_id=v_poste AND par_defaut LIMIT 1),
          (SELECT niveau FROM v_devis_taux_courants WHERE poste_id=v_poste ORDER BY niveau LIMIT 1), 'standard');
        IF NULLIF(e->>'ligne_id','') IS NOT NULL THEN
          SELECT id INTO v_id FROM devis_heures WHERE ligne_id=lid AND poste_id=v_poste AND niveau=v_niv AND supprime_le IS NULL ORDER BY ordre, created_at LIMIT 1;
        END IF;
        IF v_id IS NOT NULL THEN
          PERFORM devis_heure_enregistrer(lid, (h - 'id' - 'poste' - 'poste_id' - 'niveau') || jsonb_build_object('id', v_id));
          mj_h := mj_h + 1;
        ELSE
          PERFORM devis_heure_enregistrer(lid, (h - 'id' - 'poste') || jsonb_build_object('poste_id', v_poste, 'niveau', v_niv));
          nb_h := nb_h + 1;
        END IF;
      END LOOP;
      FOR m IN SELECT value FROM jsonb_array_elements(coalesce(e->'materiaux','[]'::jsonb)) LOOP
        PERFORM devis_materiau_enregistrer(lid, m - 'id'); nb_m := nb_m + 1;
      END LOOP;
      FOR f IN SELECT value FROM jsonb_array_elements(coalesce(e->'libres','[]'::jsonb)) LOOP
        IF f ? 'poste_info' THEN
          SELECT id INTO v_poste FROM devis_postes_ref WHERE code=f->>'poste_info' AND actif;
          IF v_poste IS NULL THEN RAISE EXCEPTION 'Poste inconnu « % »', f->>'poste_info'; END IF;
          f := (f - 'poste_info') || jsonb_build_object('poste_info_id', v_poste);
        END IF;
        PERFORM devis_libre_enregistrer(lid, f - 'id'); nb_f := nb_f + 1;
      END LOOP;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Élément % du lot : % — rien n''a été écrit', i, SQLERRM;
    END;
  END LOOP;
  -- Épaisseurs déclarées supposées par Claude dans cet appel : une phrase par matériau, ajoutée à la note par le circuit de note existant.
  -- Une note déjà pleine ne fait pas échouer le remplissage : la pastille « épaisseur à vérifier » reste sur la ligne.
  IF mcp_dispatch_actif() THEN
    SELECT string_agg(x.phrase, E'\n') INTO v_note FROM (
      SELECT CASE WHEN m.epaisseur_mm IS NULL THEN 'Épaisseur absente du catalogue, à vérifier : ' ELSE 'Épaisseur supposée : ' END||m.designation||coalesce(' (objet « '||NULLIF(l.libelle,'')||' »)','') AS phrase
        FROM devis_materiaux m JOIN devis_lignes l ON l.id=m.ligne_id
       WHERE l.devis_id=_devis_id AND m.created_at=now() AND m.ajoute_par_mcp AND m.epaisseur_supposee AND m.supprime_le IS NULL
       ORDER BY l.ordre, m.ordre, m.id LIMIT 30) x;
    IF v_note IS NOT NULL THEN
      BEGIN
        PERFORM devis_texte_modifier(_devis_id, 'note', NULL, v_note, 'ajouter', NULL);
      EXCEPTION WHEN string_data_right_truncation THEN NULL;
      END;
    END IF;
  END IF;
  RETURN jsonb_build_object('refs', refs,
    'ajouts', jsonb_build_object('lignes',nb_l,'heures',nb_h,'materiaux',nb_m,'libres',nb_f),
    'mises_a_jour', jsonb_build_object('lignes',mj_l,'heures',mj_h,'materiaux',mj_m,'libres',mj_f),
    'suppressions', jsonb_build_object('lignes',sp_l,'heures',sp_h,'materiaux',sp_m,'libres',sp_f,'groupes_corbeille',groupes),
    'calcul', devis_calculer(_devis_id));
END $function$;

-- ═════════════════════════════ PARTIE 3 — CONTRÔLE ═════════════════════════════
-- Toute différence annule la migration entière.
DO $$
DECLARE a record; v_l text; v_d text; v_n bigint;
BEGIN
  SELECT * INTO a FROM _materiaux_dimensions_avant;
  SELECT md5(coalesce(string_agg(concat_ws('|', m.id, m.ligne_id, m.materiau_id, m.designation, m.fournisseur, m.ref, m.unite, m.quantite, m.prix_achat, m.coefficient,
                 m.date_tarif, m.ordre, m.propose_catalogue, m.supprime_le, m.created_at, m.created_by, m.aide_conversion::text), E'\n' ORDER BY m.id), '')), count(*)
    INTO v_l, v_n FROM public.devis_materiaux m;
  SELECT md5(coalesce(string_agg(concat_ws('|', d.id, d.updated_at, d.modifie_par_humain_le, d.modifie_par_humain_id, d.note_mcp, d.statut_redaction), E'\n' ORDER BY d.id), ''))
    INTO v_d FROM public.devis d;
  IF v_n <> a.nb OR v_l <> a.lignes THEN RAISE EXCEPTION 'Contrôle : une ligne matériau existante a été modifiée (prix, quantité, coefficient, désignation…) — migration annulée'; END IF;
  IF v_d <> a.devis THEN RAISE EXCEPTION 'Contrôle : un devis a été modifié (date de modification, note, statut) — migration annulée'; END IF;
  IF EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid IN ('public.devis_materiaux'::regclass, 'public.devis'::regclass) AND NOT t.tgisinternal AND t.tgenabled <> 'O') THEN
    RAISE EXCEPTION 'Contrôle : un déclencheur de devis est désactivé — migration annulée'; END IF;
END $$;
