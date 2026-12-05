-- =====================================================================================================
-- NUMÉROTATION DES DEVIS DANS UNE MÊME AFFAIRE (XXXX-YY-RN) — PROPOSITION À APPROUVER
-- (rien n'est appliqué par ce fichier seul)
--
-- Décisions de Gabin du 05/12/2026 :
--   1. Les devis principaux existants gardent leur numéro (9542-R2) ; leur rang 01 est enregistré.
--      Les nouveaux devis principaux sont créés en XXXX-01-R1.
--   2. Un devis séparé prend le numéro ACTUEL de l'affaire (6094-02-R1), même si le principal porte encore 9529.
--   3. Les numéros 9613 et 9614 retournent à la suite des opportunités (prochaine opportunité = 9613).
--   4. Un devis déplacé prend le numéro de l'affaire d'arrivée et le rang suivant ; l'ancien numéro reste en trace.
--   5. Rang sur deux chiffres (01…99), trois au-delà, sans blocage.
--
-- Principe retenu pour toucher le moins de choses possible : le « numéro de base » d'une famille de révisions
-- (devis_familles.numero_base) contient désormais le rang : « 9612-02 ». Le numéro d'un devis reste
-- numéro de base + « -R » + révision. Les lecteurs existants (liste, totaux, pipeline, PDF, ProGBat, Pennylane)
-- et la création d'une révision (devis_nouvelle_version) ne changent donc pas.
--
-- Aucun montant, statut, affaire, chaîne de révisions ni date de modification ne change.
-- Aucune suppression de ligne, aucun changement de type de colonne, aucune valeur d'enum.
--
-- PARTIE A — ADDITIF     : 2 colonnes, 1 petite table, 2 unicités, 3 fonctions nouvelles.
-- PARTIE B — NON ADDITIF : B1 cinq fonctions existantes redéfinies en entier à partir de leur définition lue en base le
--                             05/12/2026 (devis_famille_defaut, devis_creer, devis_creer_separe, devis_deplacer, devis_lister_global) ;
--                          B2 retrait de devis_numero_separe_interne (plus appelée) ;
--                          B3 renumérotation des devis séparés existants (7 devis au 05/12), journalisée.
-- Non touchées : devis_nouvelle_version, next_affaire_numero, create_opportunite, devis_familles_infos,
--   devis_retenus_affaire, devis_affaire_totaux, devis_lire, devis_lire_client, devis_lister, devis_progbat_donnees,
--   devis_deplacement_consequences(_interne), signature, refus, statuts, Pennylane, fabrication.
-- =====================================================================================================

-- =============================================== PARTIE A — ADDITIF ===============================================

-- A1. Rang du devis dans l'affaire (01 = principal, puis ordre de création). Jamais réutilisé.
ALTER TABLE public.devis_familles ADD COLUMN rang integer;
COMMENT ON COLUMN public.devis_familles.rang IS 'Rang du devis dans l''affaire (YY de XXXX-YY-RN) : 1 = principal, puis ordre de création. Jamais réutilisé, même après corbeille ou déplacement.';
UPDATE public.devis_familles f SET rang = r.rn
  FROM (SELECT id, row_number() OVER (PARTITION BY affaire_id ORDER BY (type <> 'principal'), cree_le, id)::int rn FROM public.devis_familles) r
 WHERE r.id = f.id;
ALTER TABLE public.devis_familles ADD CONSTRAINT devis_familles_rang_check CHECK (rang IS NOT NULL AND rang >= 1);
ALTER TABLE public.devis_familles ADD CONSTRAINT devis_familles_affaire_rang_key UNIQUE (affaire_id, rang);

-- A2. Anciens numéros d'un devis (renumérotation, déplacement) : affichés « anciennement … » et trouvés par la recherche.
ALTER TABLE public.devis ADD COLUMN anciens_numeros text[] NOT NULL DEFAULT '{}'::text[];
COMMENT ON COLUMN public.devis.anciens_numeros IS 'Numéros portés auparavant par ce devis (du plus ancien au plus récent). Vide pour un devis jamais renuméroté.';
CREATE INDEX devis_anciens_numeros_idx ON public.devis USING gin (anciens_numeros) WHERE anciens_numeros <> '{}'::text[];

-- A3. Une seule révision de même rang par famille : affaire + rang + révision est unique (avec A1).
CREATE UNIQUE INDEX devis_famille_revision_uq ON public.devis (famille_id, revision) WHERE famille_id IS NOT NULL AND revision IS NOT NULL;

-- A4. Dernier rang attribué par affaire : garantit qu'un rang libéré par un déplacement n'est jamais redonné.
CREATE TABLE public.devis_rangs (
  affaire_id uuid PRIMARY KEY REFERENCES public.affaires(id) ON DELETE CASCADE,
  dernier_rang integer NOT NULL CHECK (dernier_rang >= 1)
);
COMMENT ON TABLE public.devis_rangs IS 'Dernier rang de devis attribué par affaire. Écrite uniquement par devis_rang_suivant_interne.';
-- Aucune lecture ni écriture directe : pas de règle d'accès, droits retirés aux comptes connectés et aux visiteurs.
REVOKE ALL ON public.devis_rangs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.devis_rangs TO service_role;
ALTER TABLE public.devis_rangs ENABLE ROW LEVEL SECURITY;
INSERT INTO public.devis_rangs(affaire_id, dernier_rang) SELECT affaire_id, max(rang) FROM public.devis_familles GROUP BY affaire_id;

-- A5. Rang suivant d'une affaire (interne). Les appelants tiennent déjà le verrou « devis_version:<affaire> ».
CREATE FUNCTION public.devis_rang_suivant_interne(_affaire_id uuid) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_max int; v int;
BEGIN
  SELECT coalesce(max(f.rang),0) INTO v_max FROM public.devis_familles f WHERE f.affaire_id=_affaire_id;
  INSERT INTO public.devis_rangs AS r(affaire_id, dernier_rang) VALUES(_affaire_id, v_max+1)
  ON CONFLICT (affaire_id) DO UPDATE SET dernier_rang = greatest(r.dernier_rang, v_max)+1
  RETURNING r.dernier_rang INTO v;
  RETURN v;
END $function$;
REVOKE ALL ON FUNCTION public.devis_rang_suivant_interne(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.devis_rang_suivant_interne(uuid) TO service_role;

-- A6. Numéro de base « XXXX-YY » : numéro actuel de l'affaire + rang sur deux chiffres (trois au-delà de 99).
CREATE FUNCTION public.devis_numero_base_interne(_affaire_id uuid, _rang integer) RETURNS text
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT coalesce(a.numero, a.code_opportunite, '?') || '-' || CASE WHEN _rang < 10 THEN '0' || _rang::text ELSE _rang::text END
  FROM public.affaires a WHERE a.id=_affaire_id $function$;
REVOKE ALL ON FUNCTION public.devis_numero_base_interne(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.devis_numero_base_interne(uuid, integer) TO service_role;

-- A7. Lecture du rang et des anciens numéros, pour les devis que la personne a le droit de lire (mêmes droits que devis_familles_infos).
CREATE FUNCTION public.devis_numeros_infos(_devis_ids uuid[])
 RETURNS TABLE(devis_id uuid, rang integer, anciens_numeros text[])
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT d.id, f.rang, d.anciens_numeros
 FROM devis d LEFT JOIN devis_familles f ON f.id=d.famille_id
 WHERE d.id=ANY(_devis_ids) AND coalesce(array_length(_devis_ids,1),0)<=1000 AND devis_peut_lire(d.id) $function$;
REVOKE ALL ON FUNCTION public.devis_numeros_infos(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_numeros_infos(uuid[]) TO authenticated, service_role;

-- ============================================= PARTIE B — NON ADDITIF =============================================

-- B1.a Famille par défaut (écritures directes de reprise) : une nouvelle famille reçoit le rang suivant de l'affaire.
--      Seul changement : la colonne « rang » à la création de la famille.
CREATE OR REPLACE FUNCTION public.devis_famille_defaut()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_fam uuid; v_base text;
BEGIN
  IF NOT NEW.redige_dans_staffing OR NEW.est_modele OR NEW.affaire_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.famille_id IS NULL THEN
    IF NEW.version_precedente_id IS NOT NULL THEN
      SELECT p.famille_id INTO v_fam FROM public.devis p WHERE p.id=NEW.version_precedente_id AND p.affaire_id=NEW.affaire_id;
    END IF;
    IF v_fam IS NULL THEN
      v_base := regexp_replace(NEW.numero, '-R\d+$', '');
      SELECT f.id INTO v_fam FROM public.devis_familles f WHERE f.affaire_id=NEW.affaire_id AND f.numero_base=v_base;
      IF v_fam IS NULL THEN
        INSERT INTO public.devis_familles(affaire_id,type,numero_base,cree_par,rang)
        VALUES(NEW.affaire_id,'principal',v_base,NEW.auteur_id,public.devis_rang_suivant_interne(NEW.affaire_id)) RETURNING id INTO v_fam;
      END IF;
    END IF;
    NEW.famille_id := v_fam;
  END IF;
  IF NEW.revision IS NULL THEN
    NEW.revision := coalesce((regexp_match(NEW.numero, '-R(\d+)$'))[1]::int,
                             (SELECT coalesce(max(x.revision),0)+1 FROM public.devis x WHERE x.famille_id=NEW.famille_id));
  END IF;
  RETURN NEW;
END $function$;

-- B1.b Devis principal. Changements : une NOUVELLE famille principale est numérotée XXXX-YY (rang suivant, 01 en
--      pratique) ; la note « Premier devis créé » cite le numéro réel. Une famille existante garde son numéro de base.
CREATE OR REPLACE FUNCTION public.devis_creer(_affaire_id uuid, _modele_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a record; v_version int; v_id uuid; v_fam uuid; v_base text; v_rev int; v_rang int;
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('devis_creer');
  IF NOT user_can_write_affaire(_affaire_id,'devis.rediger') THEN RAISE EXCEPTION 'Droits insuffisants' USING ERRCODE='42501'; END IF;
  IF _modele_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM devis WHERE id=_modele_id AND est_modele AND modele_actif) THEN
    RAISE EXCEPTION 'Modèle introuvable ou inactif'; END IF;
  SELECT * INTO a FROM affaires WHERE id=_affaire_id;
  PERFORM pg_advisory_xact_lock(hashtext('devis_version:'||_affaire_id::text));
  SELECT coalesce(max(version),0)+1 INTO v_version FROM devis WHERE affaire_id=_affaire_id AND redige_dans_staffing AND NOT est_modele;
  -- Devis séparés : le devis rejoint la famille « Principal » la plus ancienne de l'affaire et en garde le numéro de base.
  SELECT f.id, f.numero_base INTO v_fam, v_base FROM devis_familles f WHERE f.affaire_id=_affaire_id AND f.type='principal' ORDER BY f.cree_le, f.id LIMIT 1;
  IF v_fam IS NULL THEN
    v_rang := devis_rang_suivant_interne(_affaire_id);
    v_base := devis_numero_base_interne(_affaire_id, v_rang);
    IF EXISTS (SELECT 1 FROM devis_familles f WHERE f.numero_base=v_base) THEN
      RAISE EXCEPTION 'Le numéro % est déjà porté par un devis d''une autre affaire', v_base; END IF;
    INSERT INTO devis_familles(affaire_id,type,numero_base,cree_par,rang) VALUES(_affaire_id,'principal',v_base,auth.uid(),v_rang) RETURNING id INTO v_fam;
  END IF;
  SELECT coalesce(max(revision),0)+1 INTO v_rev FROM devis WHERE famille_id=v_fam;
  PERFORM set_config('app.devis_rpc','on',true);
  INSERT INTO devis(affaire_id,numero,libelle,statut,redige_dans_staffing,version,statut_redaction,client_id,contact_id,date_devis,
                    validite_jours,tva_pct,coef_materiaux_defaut,modele_origine_id,auteur_id,famille_id,revision)
  VALUES(_affaire_id, v_base||'-R'||v_rev, a.nom, 'brouillon', true, v_version, 'brouillon',
         a.client_id, a.client_contact_id, current_date,
         (SELECT valeur FROM v_devis_parametres_courants WHERE cle='validite_jours')::int,
         (SELECT valeur FROM v_devis_parametres_courants WHERE cle='tva_pct'),
         coalesce((SELECT valeur FROM v_devis_parametres_courants WHERE cle='coef_materiaux'),1.45),
         _modele_id, auth.uid(), v_fam, v_rev)
  RETURNING id INTO v_id;
  IF _modele_id IS NOT NULL THEN PERFORM devis_copier_sous_arbre(_modele_id, v_id, NULL, NULL, true); END IF;
  IF v_version = 1 AND a.phase='opportunite' AND coalesce(a.statut_opportunite::text,'a_faire')='a_faire' THEN
    PERFORM devis_opp_avancer(_affaire_id,'a_l_etude','Premier devis créé ('||v_base||'-R'||v_rev||')');
  END IF;
  RETURN v_id;
END $function$;

-- B1.c Devis séparé (avenant, option, lot). Seul changement : le numéro n'est plus pris dans la suite 9XXX des
--      opportunités ; c'est le numéro actuel de l'affaire suivi du rang suivant (XXXX-YY-R1).
CREATE OR REPLACE FUNCTION public.devis_creer_separe(_affaire_id uuid, _type text, _reference_devis_id uuid DEFAULT NULL::uuid, _intitule text DEFAULT NULL::text, _reference_dans_groupe boolean DEFAULT false, _modele_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a record; r record; v_int text := nullif(btrim(coalesce(_intitule,'')),''); v_ref uuid; v_ref_base text; v_ref_groupe uuid;
  v_groupe uuid; v_fam uuid; v_base text; v_version int; v_id uuid; v_signe boolean;
  v_client uuid; v_contact uuid; v_final uuid; v_rang int;
BEGIN
  PERFORM mcp_assert_legacy_oauth_write('devis_creer_separe');
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur requis' USING ERRCODE='42501'; END IF;
  IF NOT user_can_write_affaire(_affaire_id,'devis.rediger') THEN RAISE EXCEPTION 'Droits insuffisants' USING ERRCODE='42501'; END IF;
  IF _type IS NULL OR _type NOT IN ('avenant','option','lot') THEN RAISE EXCEPTION 'Type de devis séparé obligatoire : avenant, option ou lot'; END IF;
  IF v_int IS NULL OR char_length(v_int) NOT BETWEEN 3 AND 80 THEN RAISE EXCEPTION 'Intitulé obligatoire (3 à 80 caractères)'; END IF;
  IF _modele_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM devis WHERE id=_modele_id AND est_modele AND modele_actif) THEN
    RAISE EXCEPTION 'Modèle introuvable ou inactif'; END IF;
  SELECT * INTO a FROM affaires WHERE id=_affaire_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Affaire introuvable'; END IF;
  v_client := a.client_id; v_contact := a.client_contact_id;
  IF a.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Affaire archivée'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('devis_version:'||_affaire_id::text));
  IF NOT EXISTS (SELECT 1 FROM devis WHERE affaire_id=_affaire_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL) THEN
    RAISE EXCEPTION 'Cette affaire n''a pas encore de devis : créez d''abord son devis principal'; END IF;

  IF _reference_devis_id IS NOT NULL THEN
    SELECT d.id, d.client_id, d.contact_id, d.client_final_id, f.id fam, f.type, f.reference_famille_id, f.groupe_options_id, f.numero_base INTO r
      FROM devis d JOIN devis_familles f ON f.id=d.famille_id
     WHERE d.id=_reference_devis_id AND d.affaire_id=_affaire_id AND d.redige_dans_staffing AND NOT d.est_modele AND d.supprime_le IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Devis de référence introuvable sur cette affaire'; END IF;
    v_client := r.client_id; v_contact := r.contact_id; v_final := r.client_final_id;
    -- Une option désignée comme référence d'une nouvelle option : même référence et même groupe que la première.
    IF _type='option' AND r.type='option' AND r.reference_famille_id IS NOT NULL THEN v_ref := r.reference_famille_id;
    ELSIF r.type IN ('avenant','option') THEN RAISE EXCEPTION 'Le devis de référence doit être un devis principal ou un lot';
    ELSE v_ref := r.fam; END IF;
    SELECT f.numero_base, f.groupe_options_id INTO v_ref_base, v_ref_groupe FROM devis_familles f WHERE f.id=v_ref;
    v_signe := EXISTS (SELECT 1 FROM devis x WHERE x.famille_id=v_ref AND x.statut_redaction='signe' AND x.supprime_le IS NULL);
  ELSIF _type IN ('avenant','option') THEN
    RAISE EXCEPTION 'Devis de référence obligatoire pour un avenant ou une option';
  END IF;

  IF _type='avenant' AND NOT v_signe THEN
    RAISE EXCEPTION 'Un avenant complète un devis signé : le devis % n''a pas de version signée (créez une option ou un lot)', v_ref_base; END IF;
  IF _type='option' THEN
    IF _reference_dans_groupe AND v_signe THEN
      RAISE EXCEPTION 'Le devis % est déjà signé : il ne peut plus faire partie du choix (créez un avenant)', v_ref_base; END IF;
    SELECT x.groupe_options_id INTO v_groupe FROM devis_familles x
     WHERE x.reference_famille_id=v_ref AND x.type='option' AND x.groupe_options_id IS NOT NULL ORDER BY x.cree_le, x.id LIMIT 1;
    v_groupe := coalesce(v_groupe, v_ref_groupe, gen_random_uuid());
    IF EXISTS (SELECT 1 FROM devis_familles g JOIN devis o ON o.famille_id=g.id
               WHERE g.groupe_options_id=v_groupe AND o.statut_redaction='signe' AND o.supprime_le IS NULL) THEN
      RAISE EXCEPTION 'Une option de ce choix est déjà signée : créez un avenant'; END IF;
    IF _reference_dans_groupe THEN UPDATE devis_familles SET groupe_options_id=v_groupe WHERE id=v_ref; END IF;
  END IF;

  -- Numéro : numéro actuel de l'affaire + rang suivant du devis dans l'affaire. Plus aucun numéro pris dans la suite des opportunités.
  v_rang := devis_rang_suivant_interne(_affaire_id);
  v_base := devis_numero_base_interne(_affaire_id, v_rang);
  IF EXISTS (SELECT 1 FROM devis_familles f WHERE f.numero_base=v_base) THEN
    RAISE EXCEPTION 'Le numéro % est déjà porté par un autre devis', v_base; END IF;
  INSERT INTO devis_familles(affaire_id,type,intitule,reference_famille_id,groupe_options_id,numero_base,cree_par,rang)
  VALUES(_affaire_id,_type,v_int,v_ref,v_groupe,v_base,auth.uid(),v_rang) RETURNING id INTO v_fam;
  SELECT coalesce(max(version),0)+1 INTO v_version FROM devis WHERE affaire_id=_affaire_id AND redige_dans_staffing AND NOT est_modele;
  PERFORM set_config('app.devis_rpc','on',true);
  INSERT INTO devis(affaire_id,numero,libelle,statut,redige_dans_staffing,version,statut_redaction,client_id,contact_id,client_final_id,date_devis,
                    validite_jours,tva_pct,coef_materiaux_defaut,modele_origine_id,auteur_id,famille_id,revision)
  VALUES(_affaire_id, v_base||'-R1', a.nom, 'brouillon', true, v_version, 'brouillon',
         v_client, v_contact, v_final, current_date,
         (SELECT valeur FROM v_devis_parametres_courants WHERE cle='validite_jours')::int,
         (SELECT valeur FROM v_devis_parametres_courants WHERE cle='tva_pct'),
         coalesce((SELECT valeur FROM v_devis_parametres_courants WHERE cle='coef_materiaux'),1.45),
         _modele_id, auth.uid(), v_fam, 1)
  RETURNING id INTO v_id;
  IF _modele_id IS NOT NULL THEN PERFORM devis_copier_sous_arbre(_modele_id, v_id, NULL, NULL, true); END IF;
  INSERT INTO opportunite_actions(affaire_id,type,texte,auteur_id)
  VALUES(_affaire_id,'note_interne',format('Devis séparé %s-R1 créé : %s%s — « %s »', v_base,
    CASE _type WHEN 'avenant' THEN 'avenant' WHEN 'option' THEN 'option' ELSE 'lot' END,
    CASE WHEN v_ref_base IS NOT NULL THEN CASE _type WHEN 'avenant' THEN ' au devis ' WHEN 'option' THEN ' du devis ' ELSE ' lié au devis ' END || v_ref_base ELSE '' END,
    v_int), auth.uid());
  RETURN v_id;
END $function$;

-- B1.d Déplacement vers une autre affaire. Changements : chaque devis déplacé (avec ses avenants et options) prend le
--      numéro de l'affaire d'arrivée et le rang suivant ; l'ancien numéro est conservé (devis.anciens_numeros),
--      écrit au journal des déplacements et dans les deux notes. Droits, blocages, fabrication, archivage : inchangés.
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

-- B1.e Liste globale des devis (écran et Claude). Seul changement : la recherche trouve aussi un devis par un ancien
--      numéro et par l'autre écriture de son numéro (9542-01-R2 pour 9542-R2 ; 9612-R1 pour 9612-01-R1).
CREATE OR REPLACE FUNCTION public.devis_lister_global(_recherche text DEFAULT NULL::text, _statuts text[] DEFAULT NULL::text[], _charge_affaires_id uuid DEFAULT NULL::uuid, _limit integer DEFAULT 200, _offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, numero text, version integer, statut_redaction devis_redaction_statut, affaire_id uuid, affaire_numero text, affaire_nom text, client_nom text, net_ht numeric, date_devis date, charge_affaires_id uuid, charge_affaires_nom text, updated_at timestamp with time zone, numero_progbat text, date_envoi date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT d.id, d.numero, d.version, d.statut_redaction, a.id, a.numero::text, a.nom, c.nom,
         coalesce((d.totaux_snapshot->>'net_ht')::numeric, (devis_calculer_interne(d.id)->>'net_ht')::numeric),
         d.date_devis, r.employe_id, trim(coalesce(e.prenom,'')||' '||coalesce(e.nom,'')), d.updated_at, d.numero_progbat, d.date_envoi::date
    FROM devis d
    JOIN affaires a ON a.id=d.affaire_id
    LEFT JOIN clients c ON c.id=d.client_id
    LEFT JOIN affaire_roles r ON r.affaire_id=a.id AND r.role='charge_affaires'
    LEFT JOIN employes e ON e.id=r.employe_id
   WHERE d.redige_dans_staffing AND NOT d.est_modele
     AND current_user_has_capability('devis.view') AND devis_peut_lire(d.id)
     AND (_statuts IS NULL OR d.statut_redaction::text = ANY(_statuts))
     AND (_charge_affaires_id IS NULL OR r.employe_id=_charge_affaires_id)
     AND (_recherche IS NULL OR concat_ws(' ',d.numero,d.numero_progbat,a.numero,a.nom,c.nom,
            array_to_string(d.anciens_numeros,' '),
            regexp_replace(d.numero,'^([^-]+)-R([0-9]+)$','\1-01-R\2'),
            regexp_replace(d.numero,'^([^-]+)-01-R([0-9]+)$','\1-R\2')) ILIKE '%'||_recherche||'%')
   ORDER BY d.updated_at DESC, d.id
   LIMIT LEAST(coalesce(_limit,200),500) OFFSET coalesce(_offset,0);
$function$;

-- B2. L'ancienne attribution d'un numéro 9XXX à un devis séparé n'est plus appelée par personne.
DROP FUNCTION public.devis_numero_separe_interne();

-- B3. Renumérotation des devis séparés existants (au 05/12 : 9608-R1, 9609-R1, 9610-R1, 9610-R2, 9611-R1, 9613-R1,
--     9614-R1). Règle générale, pour couvrir un devis séparé créé entre la préparation et l'application :
--     tout avenant / option / lot dont le numéro de base n'a pas encore de rang devient <numéro de l'affaire>-<rang>.
--     Arrêt complet (rien n'est modifié) si l'un d'eux est déjà envoyé, signé, refusé, passé dans ProGBat ou Pennylane.
--     Seuls numero et anciens_numeros changent ; updated_at, statut, montants, affaire, révision restent identiques.
ALTER TABLE public.devis DISABLE TRIGGER trg_guard_devis_staffing_direct;  -- 9610-R1 est « remplacé » (lecture seule sinon)
ALTER TABLE public.devis DISABLE TRIGGER trg_devis_updated_at;             -- la date de modification ne doit pas bouger
ALTER TABLE public.devis DISABLE TRIGGER trg_devis_marquer_humain;         -- ne pas marquer les brouillons de Claude « modifiés par un humain »
DO $renum$
DECLARE v_sortis text; v_n int; v_auteur uuid := (SELECT id FROM public.profiles WHERE id='afcb9389-edb4-4ce0-b82c-e302a0aff71a');
BEGIN
  CREATE TEMP TABLE _renum ON COMMIT DROP AS
    SELECT f.id famille_id, f.affaire_id, f.numero_base ancien_base, public.devis_numero_base_interne(f.affaire_id, f.rang) nouveau_base
    FROM public.devis_familles f WHERE f.type <> 'principal' AND f.numero_base !~ '-[0-9]{2,}$';
  SELECT string_agg(d.numero, ', ' ORDER BY d.numero) INTO v_sortis
    FROM public.devis d JOIN _renum r ON r.famille_id=d.famille_id
   WHERE d.statut_redaction IN ('transfere','signe','refuse') OR d.date_envoi IS NOT NULL OR d.numero_progbat IS NOT NULL
      OR d.numero_progbat_provisoire IS NOT NULL OR d.pennylane_quote_id IS NOT NULL;
  IF v_sortis IS NOT NULL THEN
    RAISE EXCEPTION 'Renumérotation arrêtée : devis séparé déjà sorti (%). Décision de Gabin nécessaire.', v_sortis; END IF;
  IF EXISTS (SELECT 1 FROM _renum r JOIN public.devis_familles x ON x.numero_base=r.nouveau_base) THEN
    RAISE EXCEPTION 'Renumérotation arrêtée : un numéro cible existe déjà'; END IF;
  UPDATE public.devis_familles f SET numero_base=r.nouveau_base FROM _renum r WHERE f.id=r.famille_id;
  CREATE TEMP TABLE _renum_devis ON COMMIT DROP AS
    SELECT d.id, d.affaire_id, d.numero ancien, r.nouveau_base||'-R'||d.revision nouveau
    FROM public.devis d JOIN _renum r ON r.famille_id=d.famille_id;
  UPDATE public.devis d SET anciens_numeros = d.anciens_numeros || upper(x.ancien), numero = x.nouveau FROM _renum_devis x WHERE d.id=x.id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  -- Une ligne au journal de chaque affaire concernée ; les notes existantes ne sont pas réécrites.
  INSERT INTO public.opportunite_actions(affaire_id,type,texte,auteur_id)
  SELECT x.affaire_id, 'note_interne',
         'Nouvelle numérotation des devis de l''affaire (numéro de l''affaire – rang – révision) : '
         || string_agg(x.ancien || ' devient ' || x.nouveau, ' ; ' ORDER BY x.nouveau)
         || '. L''ancien numéro reste trouvé par la recherche.', v_auteur
  FROM _renum_devis x GROUP BY x.affaire_id;
  RAISE NOTICE 'Devis séparés renumérotés : %', v_n;
END $renum$;
ALTER TABLE public.devis ENABLE TRIGGER trg_guard_devis_staffing_direct;
ALTER TABLE public.devis ENABLE TRIGGER trg_devis_updated_at;
ALTER TABLE public.devis ENABLE TRIGGER trg_devis_marquer_humain;

-- B4. Contrôles finaux : tout écart annule l'ensemble de la migration.
DO $controle$
BEGIN
  IF EXISTS (SELECT 1 FROM public.devis d JOIN public.devis_familles f ON f.id=d.famille_id WHERE d.numero <> f.numero_base||'-R'||d.revision) THEN
    RAISE EXCEPTION 'Contrôle : un numéro de devis ne correspond pas à sa famille'; END IF;
  IF EXISTS (SELECT 1 FROM public.devis_familles f WHERE f.type<>'principal' AND f.numero_base !~ '-[0-9]{2,}$') THEN
    RAISE EXCEPTION 'Contrôle : un devis séparé n''a pas été renuméroté'; END IF;
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.devis'::regclass AND NOT tgisinternal AND tgenabled <> 'O') THEN
    RAISE EXCEPTION 'Contrôle : un déclencheur des devis est resté désactivé'; END IF;
END $controle$;
