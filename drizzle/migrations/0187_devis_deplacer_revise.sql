-- Garde MD5 (ajoutée à la demande de Gabin, 08/12/2026) : arrêt si l'une des deux fonctions redéfinies ci-dessous
-- a changé depuis la définition de référence lue en base le 05/12/2026 (après 0186).
DO $garde$
DECLARE v_garde text; v_deplacer text;
BEGIN
  SELECT string_agg(md5(p.prosrc), ',') INTO v_garde FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='guard_devis_staffing_direct_write';
  SELECT string_agg(md5(p.prosrc), ',') INTO v_deplacer FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='devis_deplacer';
  IF v_garde IS DISTINCT FROM 'a41ed26a58fbda550fa396d6a82368d4' THEN
    RAISE EXCEPTION 'guard_devis_staffing_direct_write a changé depuis la référence (MD5 actuel %) : migration arrêtée', v_garde;
  END IF;
  IF v_deplacer IS DISTINCT FROM 'e14bf46d7264700da1509751c2a3fac9' THEN
    RAISE EXCEPTION 'devis_deplacer a changé depuis la référence (MD5 actuel %) : migration arrêtée', v_deplacer;
  END IF;
END $garde$;

-- =====================================================================================================
-- DÉPLACER UN DEVIS DÉJÀ RÉVISÉ VERS UNE AUTRE AFFAIRE — PROPOSITION À APPROUVER
-- (rien n'est appliqué par ce fichier seul)
--
-- Constat (05/12/2026) : « Déplacer vers une autre affaire… » est refusé dès que la famille du devis contient une
-- révision « Remplacé » (donc presque tout devis révisé) : le garde-fou des devis arrête toute écriture sur un devis
-- remplacé avec le message « Devis remplacé : lecture seule, ouvrez la version en cours ».
--
-- Correction : le garde-fou laisse passer UNE écriture précise sur un devis remplacé — celle du déplacement — et
-- seulement si rien d'autre ne change que l'affaire, le numéro, les anciens numéros, le rang de version, le client,
-- le contact, la date de modification et la marque « modifié par une personne » (date et auteur, posée par le
-- déplacement sur chaque devis déplacé, comme aujourd'hui pour les devis non remplacés). Le statut reste « Remplacé »,
-- le contenu reste en lecture seule.
-- L'autorisation est posée par devis_deplacer juste avant cette écriture et retirée juste après, dans la même transaction.
--
-- Aucune table, colonne, donnée, règle d'accès ni droit d'exécution ne change. Aucun devis n'est modifié par ce fichier.
-- Deux fonctions redéfinies en entier à partir de leur définition actuelle (lue en base le 05/12/2026 après 0186) :
--   1. guard_devis_staffing_direct_write : une condition ajoutée au premier contrôle ; le second contrôle
--      (écriture directe interdite hors éditeur) est inchangé et s'applique toujours.
--   2. devis_deplacer : deux lignes ajoutées autour de l'écriture des devis (autorisation posée puis retirée).
-- Non touchées : droits, blocages et conséquences du déplacement, numérotation, fabrication, archivage, journal.
-- =====================================================================================================

-- 1. Garde-fou des devis Staffing.
CREATE OR REPLACE FUNCTION public.guard_devis_staffing_direct_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
 IF TG_OP='UPDATE' AND OLD.redige_dans_staffing AND OLD.statut_redaction='remplace' AND NEW IS DISTINCT FROM OLD
    -- Seule exception : le déplacement vers une autre affaire, limité aux champs qu'il écrit.
    AND NOT (coalesce(current_setting('app.devis_deplacement',true),'')='on'
             AND (to_jsonb(NEW) - ARRAY['affaire_id','numero','anciens_numeros','version','client_id','contact_id','updated_at','modifie_par_humain_le','modifie_par_humain_id'])
               = (to_jsonb(OLD) - ARRAY['affaire_id','numero','anciens_numeros','version','client_id','contact_id','updated_at','modifie_par_humain_le','modifie_par_humain_id'])) THEN
  RAISE EXCEPTION 'Devis remplacé : lecture seule, ouvrez la version en cours' USING ERRCODE='42501';
 END IF;
 IF (TG_OP='DELETE' AND OLD.redige_dans_staffing) OR (TG_OP<>'DELETE' AND (NEW.redige_dans_staffing OR (TG_OP='UPDATE' AND OLD.redige_dans_staffing))) THEN
  IF coalesce(current_setting('app.devis_rpc',true),'')<>'on' THEN
   RAISE EXCEPTION 'Devis Staffing : écriture directe interdite, passez par l''éditeur' USING ERRCODE='42501';
  END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $function$;

-- 2. Déplacement : définition de 0186, plus les deux lignes « app.devis_deplacement » autour de l'écriture des devis.
CREATE OR REPLACE FUNCTION public.devis_deplacer(_devis_id uuid, _cible uuid, _motif text, _motif_texte text DEFAULT NULL::text, _client text DEFAULT NULL::text, _archiver_origine boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d record; o record; c record; fam uuid[]; pcs uuid[]; v_cons jsonb; v_max int; v_collision boolean;
  v_texte text := nullif(btrim(coalesce(_motif_texte,'')),''); v_libelle text; v_archivee boolean := false; v_nb int; v_code text;
  v_k1 text; v_k2 text; v_suite text;
  f record; v_rang int; v_base text; v_nums jsonb; v_nouveau text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur requis' USING ERRCODE='42501'; END IF;
  IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'Déplacement réservé à l''application' USING ERRCODE='42501'; END IF;
  IF _motif IS NULL OR _motif NOT IN ('erreur_rattachement','regroupement','autre') THEN RAISE EXCEPTION 'Motif obligatoire'; END IF;
  IF _motif='autre' AND length(coalesce(v_texte,''))<3 THEN RAISE EXCEPTION 'Précisez le motif'; END IF;
  IF length(coalesce(v_texte,''))>1000 THEN RAISE EXCEPTION 'Motif trop long (1 000 caractères au plus)'; END IF;
  IF _cible IS NULL THEN RAISE EXCEPTION 'Affaire cible obligatoire'; END IF;
  SELECT * INTO d FROM devis WHERE id=_devis_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL AND affaire_id IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  -- Mêmes verrous que la création de versions et la reprise de fabrication, pris dans un ordre fixe.
  v_k1 := least(d.affaire_id::text,_cible::text); v_k2 := greatest(d.affaire_id::text,_cible::text);
  PERFORM pg_advisory_xact_lock(hashtext('devis_version:'||v_k1)); PERFORM pg_advisory_xact_lock(hashtext('devis_version:'||v_k2));
  PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||v_k1,0)); PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||v_k2,0));
  SELECT * INTO d FROM devis WHERE id=_devis_id FOR UPDATE;
  SELECT * INTO o FROM affaires WHERE id=d.affaire_id FOR UPDATE;
  SELECT * INTO c FROM affaires WHERE id=_cible FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Affaire cible introuvable'; END IF;
  IF NOT devis_deplacement_droit_interne(o.id) OR NOT devis_deplacement_droit_interne(c.id) THEN
    RAISE EXCEPTION 'Réservé aux admins et aux chargés d''affaires des deux affaires' USING ERRCODE='42501'; END IF;
  fam := devis_deplacement_famille_interne(_devis_id);
  PERFORM 1 FROM devis WHERE id=ANY(fam) FOR UPDATE;
  v_cons := devis_deplacement_consequences_interne(_devis_id, _cible);
  IF jsonb_array_length(v_cons->'blocages') > 0 THEN RAISE EXCEPTION '%', v_cons->'blocages'->>0; END IF;
  IF (v_cons->'client'->>'different')::boolean THEN
    IF _client IS NULL OR _client NOT IN ('garder','cible') THEN RAISE EXCEPTION 'Choisissez le client à conserver'; END IF;
    IF _client='cible' AND c.client_id IS NULL THEN RAISE EXCEPTION 'L''affaire cible n''a pas de client : gardez le client du devis'; END IF;
  ELSE _client := NULL; END IF;
  pcs := devis_deplacement_pieces_interne(fam, o.id);
  v_collision := jsonb_array_length(v_cons->'versions') > 0;
  SELECT coalesce(max(version),0) INTO v_max FROM devis WHERE affaire_id=_cible AND redige_dans_staffing AND NOT est_modele;

  PERFORM set_config('app.devis_rpc','on',true);
  -- Numérotation : le rang quitté reste mémorisé sur l'affaire d'origine (jamais redonné) ; chaque famille déplacée
  -- reçoit le numéro de l'affaire d'arrivée et son rang suivant, dans l'ordre des rangs d'origine.
  INSERT INTO devis_rangs AS g(affaire_id, dernier_rang)
  SELECT o.id, max(x.rang) FROM devis_familles x WHERE x.affaire_id=o.id HAVING max(x.rang) IS NOT NULL
  ON CONFLICT (affaire_id) DO UPDATE SET dernier_rang = greatest(g.dernier_rang, EXCLUDED.dernier_rang);
  FOR f IN SELECT x.id FROM devis_familles x
            WHERE x.id IN (SELECT y.famille_id FROM devis y WHERE y.id=ANY(fam) AND y.famille_id IS NOT NULL)
            ORDER BY x.rang, x.cree_le, x.id LOOP
    v_rang := devis_rang_suivant_interne(_cible);
    v_base := devis_numero_base_interne(_cible, v_rang);
    IF EXISTS (SELECT 1 FROM devis_familles z WHERE z.numero_base=v_base AND z.id<>f.id) THEN
      RAISE EXCEPTION 'Le numéro % est déjà porté par un autre devis', v_base; END IF;
    UPDATE devis_familles SET affaire_id=_cible, rang=v_rang, numero_base=v_base WHERE id=f.id;
  END LOOP;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'ancien',x.numero,'nouveau',z.numero_base||'-R'||coalesce(x.revision,x.version)) ORDER BY z.rang, x.version),'[]'::jsonb)
    INTO v_nums FROM devis x JOIN devis_familles z ON z.id=x.famille_id WHERE x.id=ANY(fam);
  -- Le devis et toute sa famille changent d'affaire et de numéro ; l'ancien numéro reste en trace.
  -- Autorisation limitée à cette seule écriture : une révision « Remplacé » de la famille suit le déplacement (voir le garde-fou).
  PERFORM set_config('app.devis_deplacement','on',true);
  UPDATE devis x SET affaire_id=_cible,
      numero=coalesce(r.nouveau, x.numero),
      anciens_numeros=CASE WHEN r.nouveau IS NOT NULL AND r.nouveau<>x.numero THEN x.anciens_numeros || upper(x.numero) ELSE x.anciens_numeros END,
      version=CASE WHEN v_collision THEN v_max + r.rn ELSE x.version END,
      client_id=CASE WHEN _client='cible' THEN c.client_id ELSE x.client_id END,
      contact_id=CASE WHEN _client='cible' THEN c.client_contact_id ELSE x.contact_id END,
      updated_at=now()
    FROM (SELECT y.id, row_number() OVER (ORDER BY y.version,y.created_at,y.id)::int rn,
                 z.numero_base||'-R'||coalesce(y.revision,y.version) nouveau
          FROM devis y LEFT JOIN devis_familles z ON z.id=y.famille_id WHERE y.id=ANY(fam)) r
    WHERE x.id=r.id;
  GET DIAGNOSTICS v_nb = ROW_COUNT;
  PERFORM set_config('app.devis_deplacement','',true);
  SELECT x.numero INTO v_nouveau FROM devis x WHERE x.id=_devis_id;
  -- Fabrication : seules les pièces reprises de ce devis suivent (groupes d'abord), avec leurs validations et signalements.
  UPDATE fabrication_pieces SET affaire_id=_cible WHERE id=ANY(pcs) AND est_groupe;
  UPDATE fabrication_pieces SET affaire_id=_cible WHERE id=ANY(pcs) AND NOT est_groupe;
  UPDATE fabrication_signalements SET affaire_id=_cible WHERE piece_id=ANY(pcs);
  -- Ancienne fabrication : objets liés au devis et jamais utilisés (sinon blocage plus haut) ; le lot reste à l'origine.
  UPDATE fabrication_objets SET affaire_id=_cible, lot_id=NULL WHERE devis_id=ANY(fam);
  -- Affaire cible signée : reprise de fabrication habituelle (sans doublon), sans jamais bloquer le déplacement.
  IF c.phase='signe' AND (v_cons->>'reprise_fabrication')::boolean THEN
    BEGIN
      PERFORM fabrication_reprendre_interne(_cible);
    EXCEPTION WHEN others THEN
      v_code := SQLSTATE;
      INSERT INTO fabrication_journal(affaire_id,evenement,acteur_id,acteur_libelle,motif)
      VALUES(_cible,'reprise_erreur',auth.uid(),'Système','Reprise à faire à la main après déplacement de devis (SQLSTATE '||v_code||')');
    END;
  END IF;
  -- Archivage réversible de l'affaire d'origine, seulement si plus rien ne la référence.
  IF _archiver_origine AND (v_cons->>'origine_vide')::boolean THEN
    UPDATE affaires SET archived_at=now() WHERE id=o.id AND archived_at IS NULL;
    v_archivee := FOUND;
  END IF;
  v_cons := v_cons || jsonb_build_object('numeros', v_nums);
  INSERT INTO devis_deplacements_journal(devis_id,famille,affaire_origine_id,affaire_cible_id,motif_code,motif_texte,client_choix,origine_archivee,consequences,auteur)
  VALUES(_devis_id,fam,o.id,c.id,_motif,v_texte,_client,v_archivee,v_cons,auth.uid());
  v_libelle := CASE _motif WHEN 'erreur_rattachement' THEN 'erreur de rattachement' WHEN 'regroupement' THEN 'regroupement' ELSE 'autre' END;
  v_suite := format(' — motif : %s%s', v_libelle, coalesce(' — '||v_texte,''));
  INSERT INTO opportunite_actions(affaire_id,type,texte,auteur_id) VALUES
    (o.id,'note_interne',format('Devis %s%s déplacé vers l''affaire %s « %s », où il porte le numéro %s%s%s', d.numero,
       CASE WHEN v_nb>1 THEN format(' et ses %s autres versions', v_nb-1) ELSE '' END, c.numero, c.nom, v_nouveau, v_suite,
       CASE WHEN v_archivee THEN ' ; cette affaire, vide, a été archivée' ELSE '' END), auth.uid()),
    (c.id,'note_interne',format('Devis %s (anciennement %s)%s reçu depuis l''affaire %s « %s »%s', v_nouveau, d.numero,
       CASE WHEN v_nb>1 THEN format(' et ses %s autres versions', v_nb-1) ELSE '' END, o.numero, o.nom, v_suite), auth.uid());
  RETURN jsonb_build_object('devis_id',_devis_id,'affaire_cible_id',c.id,'affaire_origine_id',o.id,'versions_deplacees',v_nb,
    'origine_archivee',v_archivee,'consequences',v_cons,'numero',v_nouveau,'ancien_numero',d.numero);
END $function$;