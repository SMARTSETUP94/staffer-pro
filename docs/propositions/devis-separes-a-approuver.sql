-- =====================================================================================================
-- DEVIS SÉPARÉS SUR UNE MÊME AFFAIRE — PROPOSITION À APPROUVER (rien n'est appliqué par ce fichier seul)
-- Décisions de Gabin du 02/12/2026 : types Principal / Avenant / Option / Lot ; nouveau numéro pris dans la
-- suite 9XXX des opportunités, avec ses propres révisions ; valeur basse d'un groupe d'options ; option non
-- retenue enregistrée « remplace » avec une ligne au journal ; avenants et options suivent leur référence.
--
-- Aucun devis existant ne change de numéro, de montant, de statut, d'affaire ni de chaîne de versions.
-- Aucune suppression, aucun changement de type de colonne, aucune valeur d'enum ajoutée ou retirée.
--
-- PARTIE A — ADDITIF      : 1 table, 3 colonnes, reprise des familles, 2 déclencheurs, 8 fonctions nouvelles.
-- PARTIE B — NON ADDITIF  : 14 fonctions existantes redéfinies à partir de leur définition lue en base le 02/12/2026.
-- Non touchées : devis_statut_changer, devis_soumettre, devis_enregistrer_transfert, devis_repasser_brouillon,
--   devis_signe_refuser, devis_deplacer, devis_lister, devis_lister_global, devis_lire, devis_mcp_existants.
-- =====================================================================================================

-- =============================================== PARTIE A — ADDITIF ===============================================

-- A1. Familles de versions : le type, l'intitulé et la référence sont portés par la famille, pas par chaque version.
CREATE TABLE public.devis_familles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'principal' CHECK (type IN ('principal','avenant','option','lot')),
  intitule text CHECK (intitule IS NULL OR char_length(btrim(intitule)) BETWEEN 3 AND 80),
  reference_famille_id uuid REFERENCES public.devis_familles(id),
  groupe_options_id uuid,
  numero_base text NOT NULL,
  cree_par uuid,
  cree_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT devis_familles_numero_base_key UNIQUE (numero_base),
  CONSTRAINT devis_familles_intitule_requis CHECK (type = 'principal' OR intitule IS NOT NULL),
  CONSTRAINT devis_familles_pas_sa_propre_reference CHECK (reference_famille_id IS DISTINCT FROM id)
);
COMMENT ON TABLE public.devis_familles IS 'Famille de versions d''un devis Staffing (R1, R2…) : type Principal / Avenant / Option / Lot, intitulé, devis de référence, groupe d''options. Lue uniquement par les fonctions gardées.';
COMMENT ON COLUMN public.devis_familles.groupe_options_id IS 'Options concurrentes : une seule famille du groupe peut être signée. Le devis de référence porte le même identifiant quand il fait partie du choix.';
CREATE INDEX devis_familles_affaire_idx ON public.devis_familles (affaire_id);
CREATE INDEX devis_familles_reference_idx ON public.devis_familles (reference_famille_id) WHERE reference_famille_id IS NOT NULL;
CREATE INDEX devis_familles_groupe_idx ON public.devis_familles (groupe_options_id) WHERE groupe_options_id IS NOT NULL;
-- Aucune lecture ni écriture directe : pas de règle d'accès, droits retirés aux comptes connectés et aux visiteurs.
REVOKE ALL ON public.devis_familles FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.devis_familles TO service_role;
ALTER TABLE public.devis_familles ENABLE ROW LEVEL SECURITY;

-- A2. Rattachement de chaque devis à sa famille. « version » reste le rang interne par affaire (index inchangé) ;
--     « revision » est le numéro affiché dans la famille (-R1, -R2…).
ALTER TABLE public.devis ADD COLUMN famille_id uuid REFERENCES public.devis_familles(id);
ALTER TABLE public.devis ADD COLUMN revision integer;
ALTER TABLE public.devis ADD COLUMN non_retenue_le timestamptz;
COMMENT ON COLUMN public.devis.famille_id IS 'Famille de versions (devis_familles). Vide pour les modèles et les anciens imports ProGBat.';
COMMENT ON COLUMN public.devis.revision IS 'Révision affichée dans la famille (suffixe -R du numéro). « version » reste le rang interne par affaire.';
COMMENT ON COLUMN public.devis.non_retenue_le IS 'Option écartée par la signature d''une autre option du même groupe : statut enregistré « remplace », affiché « Non retenue ».';
CREATE INDEX devis_famille_idx ON public.devis (famille_id) WHERE famille_id IS NOT NULL;

-- A3. Reprise : une famille « Principal » par affaire et par numéro de base (150 attendues pour 195 devis).
--     Seules famille_id et revision sont écrites. Trois déclencheurs sont suspendus le temps de cette écriture, dans la
--     même transaction, pour ne pas modifier la date de dernière modification, ne pas marquer les devis comme « repris par
--     un humain », et parce que les devis « remplacés » sont en lecture seule. Ils sont réactivés juste après.
INSERT INTO public.devis_familles (affaire_id, type, numero_base, cree_le)
SELECT d.affaire_id, 'principal', regexp_replace(d.numero, '-R\d+$', ''), min(d.created_at)
FROM public.devis d
WHERE d.redige_dans_staffing AND NOT d.est_modele AND d.affaire_id IS NOT NULL
GROUP BY d.affaire_id, regexp_replace(d.numero, '-R\d+$', '');

ALTER TABLE public.devis DISABLE TRIGGER trg_guard_devis_staffing_direct;
ALTER TABLE public.devis DISABLE TRIGGER trg_devis_updated_at;
ALTER TABLE public.devis DISABLE TRIGGER trg_devis_marquer_humain;
UPDATE public.devis d
   SET famille_id = f.id,
       revision = coalesce((regexp_match(d.numero, '-R(\d+)$'))[1]::int, d.version)
  FROM public.devis_familles f
 WHERE d.redige_dans_staffing AND NOT d.est_modele AND d.affaire_id IS NOT NULL
   AND f.affaire_id = d.affaire_id AND f.numero_base = regexp_replace(d.numero, '-R\d+$', '');
ALTER TABLE public.devis ENABLE TRIGGER trg_guard_devis_staffing_direct;
ALTER TABLE public.devis ENABLE TRIGGER trg_devis_updated_at;
ALTER TABLE public.devis ENABLE TRIGGER trg_devis_marquer_humain;

-- A4. Déclencheurs.
-- Tout devis Staffing créé sans famille rejoint celle de sa version précédente, sinon celle qui porte son numéro de base
-- dans l'affaire, sinon une nouvelle famille « Principal » : aucun chemin de création existant n'a besoin d'être réécrit.
CREATE FUNCTION public.devis_famille_defaut() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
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
        INSERT INTO public.devis_familles(affaire_id,type,numero_base,cree_par) VALUES(NEW.affaire_id,'principal',v_base,NEW.auteur_id) RETURNING id INTO v_fam;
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
REVOKE ALL ON FUNCTION public.devis_famille_defaut() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER devis_famille_defaut BEFORE INSERT ON public.devis FOR EACH ROW EXECUTE FUNCTION public.devis_famille_defaut();

-- Déplacement d'un devis (lot 0179, fonction devis_deplacer non modifiée) : la famille suit son devis ; un lot se déplace
-- seul, donc un lien « lot → devis de référence » qui traverserait deux affaires est effacé.
CREATE FUNCTION public.devis_famille_suivre_affaire() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF NEW.famille_id IS NOT NULL AND NEW.affaire_id IS NOT NULL AND NEW.affaire_id IS DISTINCT FROM OLD.affaire_id THEN
    UPDATE public.devis_familles SET affaire_id=NEW.affaire_id WHERE id=NEW.famille_id AND affaire_id<>NEW.affaire_id;
    UPDATE public.devis_familles l SET reference_famille_id=NULL
     WHERE l.type='lot' AND l.reference_famille_id IS NOT NULL AND (l.id=NEW.famille_id OR l.reference_famille_id=NEW.famille_id)
       AND l.affaire_id IS DISTINCT FROM (SELECT r.affaire_id FROM public.devis_familles r WHERE r.id=l.reference_famille_id);
  END IF;
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION public.devis_famille_suivre_affaire() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER devis_famille_suivre_affaire AFTER UPDATE OF affaire_id ON public.devis FOR EACH ROW EXECUTE FUNCTION public.devis_famille_suivre_affaire();

-- A5. Fonctions nouvelles.
-- Numéro d'un devis séparé : suite 9XXX partagée avec les opportunités (même verrou que create_opportunite). Interne.
CREATE FUNCTION public.devis_numero_separe_interne() RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v int;
BEGIN
  LOCK TABLE public.affaires IN SHARE ROW EXCLUSIVE MODE;
  SELECT coalesce(max(c.code::int), 8999) + 1 INTO v FROM (
    SELECT numero AS code FROM public.affaires
    UNION ALL SELECT code_opportunite FROM public.affaires
    UNION ALL SELECT numero_base FROM public.devis_familles) c
  WHERE c.code ~ '^9[0-9]{3}$';
  WHILE EXISTS (SELECT 1 FROM public.devis x WHERE x.numero = v::text OR x.numero LIKE v::text || '-R%') LOOP v := v + 1; END LOOP;
  IF v > 9999 THEN RAISE EXCEPTION 'Plage 9 épuisée.'; END IF;
  RETURN v::text;
END $function$;
REVOKE ALL ON FUNCTION public.devis_numero_separe_interne() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.devis_numero_separe_interne() TO service_role;

-- Création d'un devis séparé (avenant, option ou lot). Mêmes droits que devis_creer ; toujours un brouillon.
CREATE FUNCTION public.devis_creer_separe(_affaire_id uuid, _type text, _reference_devis_id uuid DEFAULT NULL::uuid, _intitule text DEFAULT NULL::text,
                                          _reference_dans_groupe boolean DEFAULT false, _modele_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a record; r record; v_int text := nullif(btrim(coalesce(_intitule,'')),''); v_ref uuid; v_ref_base text; v_ref_groupe uuid;
  v_groupe uuid; v_fam uuid; v_base text; v_version int; v_id uuid; v_signe boolean;
  v_client uuid; v_contact uuid; v_final uuid;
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

  v_base := devis_numero_separe_interne();
  INSERT INTO devis_familles(affaire_id,type,intitule,reference_famille_id,groupe_options_id,numero_base,cree_par)
  VALUES(_affaire_id,_type,v_int,v_ref,v_groupe,v_base,auth.uid()) RETURNING id INTO v_fam;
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
REVOKE ALL ON FUNCTION public.devis_creer_separe(uuid,text,uuid,text,boolean,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_creer_separe(uuid,text,uuid,text,boolean,uuid) TO authenticated, service_role;

-- Option signée : les autres devis ouverts du même groupe sortent (« remplace », affichés « Non retenue »), une ligne
-- au journal des statuts par devis. Interne, appelée par les deux fonctions de signature.
CREATE FUNCTION public.devis_options_exclure_interne(_devis_id uuid) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d record; x record; n int := 0;
BEGIN
  SELECT dv.id, dv.numero, dv.affaire_id, f.id fam, f.groupe_options_id g INTO d
    FROM devis dv JOIN devis_familles f ON f.id=dv.famille_id WHERE dv.id=_devis_id;
  IF NOT FOUND OR d.g IS NULL THEN RETURN 0; END IF;
  PERFORM set_config('app.devis_rpc','on',true);
  FOR x IN SELECT o.id, o.statut_redaction st FROM devis o JOIN devis_familles f ON f.id=o.famille_id
            WHERE f.groupe_options_id=d.g AND f.id<>d.fam AND o.redige_dans_staffing AND NOT o.est_modele AND o.supprime_le IS NULL
              AND o.statut_redaction IN ('brouillon','a_valider','valide','transfere')
            ORDER BY o.version FOR UPDATE OF o LOOP
    UPDATE devis SET statut_redaction='remplace', non_retenue_le=now(), updated_at=now() WHERE id=x.id;
    INSERT INTO devis_statuts_journal(devis_id,affaire_id,de,vers,motif_code,motif_texte,consequences,auteur)
    VALUES(x.id,d.affaire_id,x.st,'remplace','autre',format('Option non retenue : le devis %s a été signé', d.numero),
           jsonb_build_object('option_non_retenue',true,'devis_signe_id',d.id,'devis_signe_numero',d.numero), auth.uid());
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.devis_options_exclure_interne(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.devis_options_exclure_interne(uuid) TO service_role;

-- Un devis retenu par famille (même règle que le pipeline à l'intérieur de la famille : dernière version ni refusée ni
-- remplacée, montant de la version précédente positive si la dernière est vide). groupe_signe : une option du même groupe est
-- déjà signée, ce devis ouvert ne compte donc plus dans le potentiel.
CREATE FUNCTION public.devis_retenus_affaire(_affaire_ids uuid[])
 RETURNS TABLE(affaire_id uuid, famille_id uuid, type text, intitule text, reference_famille_id uuid, reference_numero text, groupe_options_id uuid,
               devis_id uuid, numero text, revision integer, statut_redaction devis_redaction_statut, date_envoi date, date_validite date, net_ht numeric, source_montant text,
               groupe_signe boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
WITH r AS (
 SELECT DISTINCT ON (d.famille_id) d.affaire_id,d.famille_id,d.id,d.numero,d.revision,d.version,d.statut_redaction,d.date_envoi::date de,d.date_validite dv
 FROM devis d WHERE d.affaire_id=ANY(_affaire_ids) AND coalesce(array_length(_affaire_ids,1),0)<=1000 AND d.famille_id IS NOT NULL
 AND d.redige_dans_staffing AND NOT d.est_modele AND d.supprime_le IS NULL AND d.statut_redaction NOT IN ('refuse','remplace')
 AND current_user_has_capability('devis.view') AND devis_peut_lire(d.id) ORDER BY d.famille_id,d.version DESC),
rc AS (SELECT r.*,round((devis_calculer(r.id)->>'net_ht')::numeric,2) net FROM r)
SELECT rc.affaire_id,rc.famille_id,f.type,f.intitule,f.reference_famille_id,ref.numero_base,f.groupe_options_id,
 rc.id,rc.numero,rc.revision,rc.statut_redaction,rc.de,rc.dv,
 CASE WHEN coalesce(rc.net,0)>0 THEN rc.net ELSE p.net END,
 CASE WHEN coalesce(rc.net,0)>0 THEN 'devis' WHEN p.net IS NOT NULL THEN 'version_precedente' END,
 (f.groupe_options_id IS NOT NULL AND EXISTS (SELECT 1 FROM devis_familles g JOIN devis o ON o.famille_id=g.id
    WHERE g.groupe_options_id=f.groupe_options_id AND o.statut_redaction='signe' AND o.supprime_le IS NULL))
FROM rc JOIN devis_familles f ON f.id=rc.famille_id LEFT JOIN devis_familles ref ON ref.id=f.reference_famille_id
LEFT JOIN LATERAL (
 SELECT q.net FROM (
  SELECT d2.version,round((devis_calculer(d2.id)->>'net_ht')::numeric,2) net FROM devis d2
  WHERE coalesce(rc.net,0)<=0 AND d2.famille_id=rc.famille_id AND d2.version<rc.version
  AND d2.redige_dans_staffing AND NOT d2.est_modele AND d2.supprime_le IS NULL AND d2.statut_redaction<>'refuse' AND devis_peut_lire(d2.id)
  ORDER BY d2.version DESC) q WHERE q.net>0 LIMIT 1) p ON true $function$;
REVOKE ALL ON FUNCTION public.devis_retenus_affaire(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_retenus_affaire(uuid[]) TO authenticated, service_role;

-- Type, intitulé, référence et révision des devis lisibles par l'appelant (listes, éditeur, outils Claude).
CREATE FUNCTION public.devis_familles_infos(_devis_ids uuid[])
 RETURNS TABLE(devis_id uuid, famille_id uuid, type text, intitule text, revision integer, numero_base text, reference_famille_id uuid, reference_numero text,
               groupe_options_id uuid, non_retenue boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT d.id, f.id, f.type, f.intitule, d.revision, f.numero_base, f.reference_famille_id, ref.numero_base, f.groupe_options_id,
        (d.statut_redaction='remplace' AND d.non_retenue_le IS NOT NULL)
 FROM devis d JOIN devis_familles f ON f.id=d.famille_id LEFT JOIN devis_familles ref ON ref.id=f.reference_famille_id
 WHERE d.id=ANY(_devis_ids) AND coalesce(array_length(_devis_ids,1),0)<=1000 AND devis_peut_lire(d.id) $function$;
REVOKE ALL ON FUNCTION public.devis_familles_infos(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_familles_infos(uuid[]) TO authenticated, service_role;

-- Totaux d'une affaire : signé (tous les devis signés) et potentiel des devis ouverts, une seule valeur par groupe
-- d'options (la plus basse ; la plus haute sert à afficher la fourchette). Aucun coût, aucune marge.
CREATE FUNCTION public.devis_affaire_totaux(_affaire_id uuid) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_signe numeric; v_nb_signes int; v_bas numeric; v_haut numeric; v_nb int; v_groupes jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur requis' USING ERRCODE='42501'; END IF;
  IF NOT current_user_has_capability('devis.view') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  SELECT coalesce(sum(coalesce((d.totaux_snapshot->>'net_ht')::numeric,(devis_calculer_interne(d.id)->>'net_ht')::numeric)),0), count(*)
    INTO v_signe, v_nb_signes FROM devis d
   WHERE d.affaire_id=_affaire_id AND d.redige_dans_staffing AND NOT d.est_modele AND d.supprime_le IS NULL AND d.statut_redaction='signe' AND devis_peut_lire(d.id);
  WITH fam AS (SELECT * FROM devis_retenus_affaire(ARRAY[_affaire_id]) WHERE statut_redaction<>'signe' AND NOT groupe_signe),
  un AS (SELECT coalesce(groupe_options_id,famille_id) u, bool_or(groupe_options_id IS NOT NULL) groupe,
           min(net_ht) FILTER (WHERE net_ht>0) bas, max(net_ht) FILTER (WHERE net_ht>0) haut, count(*) n,
           jsonb_agg(numero ORDER BY numero) numeros FROM fam GROUP BY 1)
  SELECT coalesce(sum(coalesce(bas,0)),0), coalesce(sum(coalesce(haut,0)),0), coalesce(sum(n),0)::int,
         coalesce(jsonb_agg(jsonb_build_object('groupe_options_id',u,'bas',coalesce(bas,0),'haut',coalesce(haut,0),'numeros',numeros)) FILTER (WHERE groupe AND n>1),'[]'::jsonb)
    INTO v_bas, v_haut, v_nb, v_groupes FROM un;
  RETURN jsonb_build_object('signe_ht',round(v_signe,2),'nb_signes',v_nb_signes,'ouvert_bas',round(v_bas,2),'ouvert_haut',round(v_haut,2),'nb_ouverts',v_nb,
    'total_bas',round(v_signe+v_bas,2),'total_haut',round(v_signe+v_haut,2),'groupes',v_groupes,
    'nb_familles',(SELECT count(*) FROM devis_familles f WHERE f.affaire_id=_affaire_id
                    AND EXISTS (SELECT 1 FROM devis d WHERE d.famille_id=f.id AND d.supprime_le IS NULL AND devis_peut_lire(d.id))));
END $function$;
REVOKE ALL ON FUNCTION public.devis_affaire_totaux(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devis_affaire_totaux(uuid) TO authenticated, service_role;

-- ============================================= PARTIE B — NON ADDITIF =============================================
-- Fonctions existantes redéfinies (CREATE OR REPLACE : mêmes paramètres, même type de retour, mêmes droits d'exécution).
-- Chaque définition est la définition actuelle, lue en base le 02/12/2026, avec les seuls changements décrits au-dessus.

-- B1. devis_creer : le devis principal rejoint la famille « Principal » de l'affaire ; son numéro suit la révision de cette famille
--     (identique à aujourd'hui pour les 150 affaires existantes ; après un devis séparé, le principal ne saute plus de numéro).
CREATE OR REPLACE FUNCTION public.devis_creer(_affaire_id uuid, _modele_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a record; v_version int; v_id uuid; v_fam uuid; v_base text; v_rev int;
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
    v_base := coalesce(a.numero,a.code_opportunite,'?');
    IF EXISTS (SELECT 1 FROM devis_familles f WHERE f.numero_base=v_base) THEN
      RAISE EXCEPTION 'Le numéro % est déjà porté par un devis d''une autre affaire', v_base; END IF;
    INSERT INTO devis_familles(affaire_id,type,numero_base,cree_par) VALUES(_affaire_id,'principal',v_base,auth.uid()) RETURNING id INTO v_fam;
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
    PERFORM devis_opp_avancer(_affaire_id,'a_l_etude','Premier devis créé ('||coalesce(a.numero,a.code_opportunite,'?')||'-R1)');
  END IF;
  RETURN v_id;
END $function$;

-- B2. devis_nouvelle_version : la nouvelle version reste dans la famille ; le numéro suit la révision de la famille.
CREATE OR REPLACE FUNCTION public.devis_nouvelle_version(_devis_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE s record; v_version int; v_id uuid; v_base text; v_rev int;
BEGIN
 PERFORM devis_assert_ecriture(_devis_id,false);
 SELECT * INTO s FROM devis WHERE id=_devis_id;
 IF s.est_modele THEN RAISE EXCEPTION 'Un modèle ne se versionne pas'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('devis_version:'||s.affaire_id::text));
 SELECT * INTO s FROM devis WHERE id=_devis_id FOR UPDATE;
 IF s.supprime_le IS NOT NULL THEN RAISE EXCEPTION 'Devis supprimé : restaurez-le avant d''en créer une version'; END IF;
 SELECT coalesce(max(version),0)+1 INTO v_version FROM devis WHERE affaire_id=s.affaire_id AND redige_dans_staffing AND NOT est_modele;
 SELECT f.numero_base INTO v_base FROM devis_familles f WHERE f.id=s.famille_id;
 SELECT coalesce(max(revision),0)+1 INTO v_rev FROM devis WHERE famille_id=s.famille_id;
 INSERT INTO devis(affaire_id,numero,libelle,statut,redige_dans_staffing,version,version_precedente_id,statut_redaction,client_id,contact_id,client_final_id,date_devis,validite_jours,tva_pct,coef_materiaux_defaut,modele_origine_id,auteur_id,remise_mode,remise_valeur,joindre_cgv,famille_id,revision)
 VALUES(s.affaire_id,coalesce(v_base,regexp_replace(s.numero,'-R\d+$',''))||'-R'||CASE WHEN s.famille_id IS NULL THEN v_version ELSE v_rev END,s.libelle,'brouillon',true,v_version,s.id,'brouillon',s.client_id,s.contact_id,s.client_final_id,current_date,s.validite_jours,s.tva_pct,s.coef_materiaux_defaut,s.modele_origine_id,auth.uid(),s.remise_mode,s.remise_valeur,s.joindre_cgv,s.famille_id,CASE WHEN s.famille_id IS NULL THEN NULL ELSE v_rev END) RETURNING id INTO v_id;
 PERFORM devis_copier_sous_arbre(_devis_id,v_id,NULL,NULL,false);
 IF s.statut_redaction NOT IN ('signe','remplace') THEN
  UPDATE devis SET statut_redaction='remplace',updated_at=now() WHERE id=_devis_id;
 END IF;
 RETURN v_id;
END $function$;

-- B3. devis_signer_version : signer ne remplace plus que les autres versions de LA MÊME FAMILLE ; les options concurrentes du groupe
--     sortent (« Non retenue ») ; refus si une autre option du groupe est déjà signée.
CREATE OR REPLACE FUNCTION public.devis_signer_version(_devis_id uuid, _date date, _remplacer_autres boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d record; n int := 0; v_opt int := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Utilisateur requis' USING ERRCODE='42501'; END IF;
  IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'Signature réservée à l''application' USING ERRCODE='42501'; END IF;
  SELECT * INTO d FROM devis WHERE id=_devis_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  IF NOT devis_peut_valider(_devis_id) THEN RAISE EXCEPTION 'Droits insuffisants' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM affaires WHERE id=d.affaire_id AND (statut_opportunite='gagne' OR phase='signe')) THEN
    RAISE EXCEPTION 'Passez d''abord l''opportunité en « Gagné »'; END IF;
  IF d.statut_redaction NOT IN ('valide','transfere') THEN RAISE EXCEPTION 'Finalisez d''abord cette version (contrôles « Avant de valider »)'; END IF;
  IF _date IS NULL OR _date > current_date THEN RAISE EXCEPTION 'La date de signature ne peut pas être dans le futur'; END IF;
  IF EXISTS (SELECT 1 FROM devis_familles f JOIN devis_familles g ON g.groupe_options_id=f.groupe_options_id AND g.id<>f.id
               JOIN devis o ON o.famille_id=g.id WHERE f.id=d.famille_id AND o.statut_redaction='signe' AND o.supprime_le IS NULL) THEN
    RAISE EXCEPTION 'Une autre option de ce choix est déjà signée : une seule option par groupe peut être signée'; END IF;
  PERFORM set_config('app.devis_rpc','on',true);
  UPDATE devis SET statut_redaction='signe', date_signature=_date, heures_be_fige=devis_heures_be(_devis_id), updated_at=now() WHERE id=_devis_id;
  IF _remplacer_autres THEN
    UPDATE devis SET statut_redaction='remplace', updated_at=now()
     WHERE affaire_id=d.affaire_id AND famille_id IS NOT DISTINCT FROM d.famille_id AND id<>_devis_id AND redige_dans_staffing AND NOT est_modele AND supprime_le IS NULL
       AND statut_redaction IN ('brouillon','a_valider','valide','transfere');
    GET DIAGNOSTICS n = ROW_COUNT;
  END IF;
  v_opt := devis_options_exclure_interne(_devis_id);
  INSERT INTO opportunite_actions(affaire_id,type,texte,auteur_id)
  VALUES(d.affaire_id,'note_interne',format('Devis %s (R%s) signé le %s ; %s autre(s) version(s) remplacée(s)%s', d.numero, coalesce(d.revision,d.version), to_char(_date,'DD/MM/YYYY'), n,
    CASE WHEN v_opt>0 THEN format(' ; %s option(s) non retenue(s)', v_opt) ELSE '' END), auth.uid());
  RETURN jsonb_build_object('devis_id',_devis_id,'remplaces',n,'options_non_retenues',v_opt);
END $function$;

-- B4. devis_marquer_signe : même règle (les autres versions de la même famille sont refusées, comme aujourd'hui ; les autres familles ne sont plus touchées).
CREATE OR REPLACE FUNCTION public.devis_marquer_signe(_devis_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d record; n int; v_opt int := 0;
BEGIN
  IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'Signature réservée à l''application' USING ERRCODE='42501'; END IF;
  SELECT * INTO d FROM devis WHERE id=_devis_id AND redige_dans_staffing AND NOT est_modele FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devis introuvable'; END IF;
  IF NOT devis_peut_valider(_devis_id) THEN RAISE EXCEPTION 'Droits insuffisants' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM affaires WHERE id=d.affaire_id AND (statut_opportunite='gagne' OR phase='signe')) THEN
    RAISE EXCEPTION 'L''opportunité doit être gagnée'; END IF;
  IF d.statut_redaction NOT IN ('valide','transfere') THEN RAISE EXCEPTION 'Seul un devis validé ou envoyé peut être signé'; END IF;
  IF EXISTS (SELECT 1 FROM devis_familles f JOIN devis_familles g ON g.groupe_options_id=f.groupe_options_id AND g.id<>f.id
               JOIN devis o ON o.famille_id=g.id WHERE f.id=d.famille_id AND o.statut_redaction='signe' AND o.supprime_le IS NULL) THEN
    RAISE EXCEPTION 'Une autre option de ce choix est déjà signée : une seule option par groupe peut être signée'; END IF;
  PERFORM set_config('app.devis_rpc','on',true);
  UPDATE devis SET statut_redaction='signe', heures_be_fige=devis_heures_be(_devis_id), updated_at=now() WHERE id=_devis_id;
  UPDATE devis SET statut_redaction='refuse', updated_at=now()
   WHERE affaire_id=d.affaire_id AND famille_id IS NOT DISTINCT FROM d.famille_id AND id<>_devis_id AND redige_dans_staffing AND NOT est_modele
     AND statut_redaction IN ('brouillon','a_valider','valide','transfere');
  GET DIAGNOSTICS n = ROW_COUNT;
  v_opt := devis_options_exclure_interne(_devis_id);
  INSERT INTO opportunite_actions(affaire_id,type,texte,auteur_id)
  VALUES(d.affaire_id,'note_interne',format('Devis %s désigné comme signé ; %s autre(s) version(s) refusée(s)%s', d.numero, n,
    CASE WHEN v_opt>0 THEN format(' ; %s option(s) non retenue(s)', v_opt) ELSE '' END), auth.uid());
  RETURN jsonb_build_object('devis_id',_devis_id,'refuses',n,'options_non_retenues',v_opt);
END $function$;

-- B5. devis_retenu_pipeline : toujours une ligne par affaire, désormais le devis PRINCIPAL (et non plus le dernier devis créé, qui pourrait
--     être un avenant) ; le montant de repli reste dans la même famille. Identique à aujourd'hui tant qu'une affaire n'a qu'une famille.
CREATE OR REPLACE FUNCTION public.devis_retenu_pipeline(_affaire_ids uuid[])
 RETURNS TABLE(affaire_id uuid, devis_id uuid, numero text, version integer, statut_redaction devis_redaction_statut, numero_progbat text, date_envoi date, montant_devis_id uuid, montant_version integer, net_ht numeric, source_montant text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
WITH r AS (
 SELECT DISTINCT ON (d.affaire_id) d.affaire_id,d.id,d.numero,d.version,d.statut_redaction,d.numero_progbat,d.date_envoi::date de,d.famille_id
 FROM devis d LEFT JOIN devis_familles f ON f.id=d.famille_id WHERE d.affaire_id=ANY(_affaire_ids) AND coalesce(array_length(_affaire_ids,1),0)<=1000
 AND d.redige_dans_staffing AND NOT d.est_modele AND d.supprime_le IS NULL AND d.statut_redaction NOT IN ('refuse','remplace')
 AND current_user_has_capability('devis.view') AND devis_peut_lire(d.id) ORDER BY d.affaire_id,CASE coalesce(f.type,'principal') WHEN 'principal' THEN 0 WHEN 'lot' THEN 1 WHEN 'option' THEN 2 ELSE 3 END,d.version DESC),
rc AS (SELECT r.*,round((devis_calculer(r.id)->>'net_ht')::numeric,2) net FROM r)
SELECT rc.affaire_id,rc.id,rc.numero,rc.version,rc.statut_redaction,rc.numero_progbat,rc.de,
 CASE WHEN coalesce(rc.net,0)>0 THEN rc.id ELSE p.id END,
 CASE WHEN coalesce(rc.net,0)>0 THEN rc.version ELSE p.version END,
 CASE WHEN coalesce(rc.net,0)>0 THEN rc.net ELSE p.net END,
 CASE WHEN coalesce(rc.net,0)>0 THEN 'devis' WHEN p.id IS NOT NULL THEN 'version_precedente' END
FROM rc LEFT JOIN LATERAL (
 SELECT q.id,q.version,q.net FROM (
 SELECT d2.id,d2.version,round((devis_calculer(d2.id)->>'net_ht')::numeric,2) net FROM devis d2
 WHERE coalesce(rc.net,0)<=0 AND d2.affaire_id=rc.affaire_id AND d2.famille_id IS NOT DISTINCT FROM rc.famille_id AND d2.version<rc.version
 AND d2.redige_dans_staffing AND NOT d2.est_modele AND d2.supprime_le IS NULL AND d2.statut_redaction<>'refuse' AND devis_peut_lire(d2.id)
 ORDER BY d2.version DESC) q WHERE q.net>0 LIMIT 1) p ON true $function$;

-- B6. pipeline_indicateurs : chaque opportunité garde son devis principal et ses champs actuels ; s'y ajoutent total_ht (potentiel de tous ses
--     devis ouverts, valeur basse par groupe d'options), total_haut (haut de la fourchette) et nb_devis, renseignés seulement quand
--     l'opportunité a plusieurs devis. Les totaux comptent total_ht quand il existe ; les champs « supplements », jusqu'ici à zéro, sont remplis.
CREATE OR REPLACE FUNCTION public.pipeline_indicateurs(_affaire_ids uuid[] DEFAULT NULL::uuid[], _charge_affaires_id uuid DEFAULT NULL::uuid, _q text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE v_ids uuid[]; v_proba jsonb; v_hj numeric; v_rows jsonb; v_all jsonb; v_hm jsonb; v_q text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF coalesce(array_length(_affaire_ids,1),0)>2000 THEN RAISE EXCEPTION '2000 opportunités maximum'; END IF;
 v_q:=nullif(lower(trim(coalesce(_q,''))),'');
 SELECT array_agg(a.id) INTO v_ids FROM affaires a WHERE a.phase='opportunite' AND a.archived_at IS NULL AND a.statut_opportunite IN ('a_faire','envoye','a_l_etude','presque_gagne') AND (_affaire_ids IS NULL OR a.id=ANY(_affaire_ids));
 v_ids:=coalesce(v_ids,'{}');
 SELECT jsonb_object_agg(s,coalesce((SELECT valeur FROM v_devis_parametres_courants WHERE cle='proba_'||s),d)/100.0) INTO v_proba FROM (VALUES ('a_faire',10::numeric),('envoye',30),('a_l_etude',40),('presque_gagne',80)) x(s,d);
 v_hj:=coalesce(nullif((SELECT valeur FROM v_devis_parametres_courants WHERE cle='heures_par_jour_be'),0),8);
 WITH a AS (SELECT id,statut_opportunite::text st,ca_estime_ht FROM affaires WHERE id=ANY(v_ids)),
 d AS (SELECT * FROM devis_retenu_pipeline(v_ids)),
 fam AS (SELECT * FROM devis_retenus_affaire(v_ids) WHERE statut_redaction<>'signe' AND NOT groupe_signe),
 un AS (SELECT fam.affaire_id,coalesce(fam.groupe_options_id,fam.famille_id) u,min(fam.net_ht) FILTER (WHERE fam.net_ht>0) bas,max(fam.net_ht) FILTER (WHERE fam.net_ht>0) haut,count(*) n FROM fam GROUP BY 1,2),
 tot AS (SELECT un.affaire_id,sum(coalesce(un.bas,0)) bas,sum(coalesce(un.haut,0)) haut,sum(un.n)::int n FROM un GROUP BY 1),
 c AS (SELECT d.*,devis_calculer(coalesce(d.montant_devis_id,d.devis_id)) calc,devis_heures_be_net(coalesce(d.montant_devis_id,d.devis_id)) hbe FROM d),
 act AS (SELECT o.affaire_id,max(o.date) FILTER (WHERE o.type='devis_envoye') d_env,max(o.date) d_max FROM opportunite_actions o WHERE o.affaire_id=ANY(v_ids) AND o.prochaine_action_close_le IS NULL GROUP BY o.affaire_id),
 r0 AS (SELECT a.id affaire_id,a.st,a.ca_estime_ht,c.devis_id,c.numero devis_numero,c.version,c.statut_redaction::text sr,c.numero_progbat,c.calc,c.net_ht net_brut,c.montant_version,c.source_montant,coalesce(c.hbe,0) hbe,coalesce(c.date_envoi,act.d_env::date) ref_envoi,act.d_max,tot.bas tot_bas,tot.haut tot_haut,coalesce(tot.n,0) nb_fam FROM a LEFT JOIN c ON c.affaire_id=a.id LEFT JOIN act ON act.affaire_id=a.id LEFT JOIN tot ON tot.affaire_id=a.id),
 r AS (SELECT r0.*,CASE WHEN coalesce(net_brut,0)<=0 AND coalesce(ca_estime_ht,0)>0 THEN round(ca_estime_ht,2) END estime,CASE WHEN coalesce(net_brut,0)>0 THEN net_brut WHEN devis_id IS NOT NULL AND coalesce(ca_estime_ht,0)<=0 THEN 0 END net_ht FROM r0),
 r2 AS (SELECT r.*,(r.st='envoye' AND r.ref_envoi IS NOT NULL AND r.ref_envoi<current_date-7 AND (r.d_max IS NULL OR r.d_max::date<=r.ref_envoi)) a_relancer FROM r)
 SELECT coalesce(jsonb_agg(jsonb_build_object('affaire_id',affaire_id,'statut',st,'devis_id',devis_id,'version',version,'devis_numero',devis_numero,'statut_redaction',sr,'numero_progbat',numero_progbat,'net_ht',net_ht,'total_ht',CASE WHEN nb_fam>1 THEN tot_bas END,'total_haut',CASE WHEN nb_fam>1 AND tot_haut>tot_bas THEN tot_haut END,'nb_devis',nb_fam,'estime',estime,'montant_version',CASE WHEN coalesce(net_brut,0)>0 THEN montant_version END,'source_montant',CASE WHEN coalesce(net_brut,0)>0 THEN source_montant WHEN estime IS NOT NULL THEN 'estime' END,'a_relancer',a_relancer,'heures',(SELECT coalesce(sum(value::numeric),0) FROM jsonb_each_text(coalesce(calc->'heures_metier','{}'::jsonb))),'heures_be',hbe,'heures_metier',coalesce(calc->'heures_metier','{}'::jsonb))),'[]'::jsonb) INTO v_rows FROM r2;
 v_all:=v_rows;
 SELECT coalesce(jsonb_agg(jsonb_build_object('metier_id',k,'libelle',coalesce(m.libelle,'Sans métier'),'heures',h) ORDER BY h DESC),'[]'::jsonb) INTO v_hm FROM (SELECT e.key k,round(sum(e.value::numeric),1) h FROM jsonb_array_elements(v_all) x,jsonb_each_text(x->'heures_metier') e GROUP BY e.key) s LEFT JOIN metiers m ON m.id::text=s.k WHERE h<>0;
 RETURN jsonb_build_object('probabilites',v_proba,'heures_par_jour_be',v_hj,
 'totaux',(SELECT jsonb_build_object('nb',count(*),'chiffre',round(coalesce(sum(coalesce((x->>'total_ht')::numeric,(x->>'net_ht')::numeric)),0),2),'estime',round(coalesce(sum((x->>'estime')::numeric),0),2),'supplements',round(coalesce(sum((x->>'total_ht')::numeric-coalesce((x->>'net_ht')::numeric,0)) FILTER (WHERE x->>'total_ht' IS NOT NULL),0),2),'supplements_nb',coalesce(sum((x->>'nb_devis')::int-1) FILTER (WHERE (x->>'nb_devis')::int>1),0),'pondere',round(coalesce(sum((coalesce((x->>'total_ht')::numeric,(x->>'net_ht')::numeric,0)+coalesce((x->>'estime')::numeric,0))*(v_proba->>(x->>'statut'))::numeric),0),2),'heures',round(coalesce(sum((x->>'heures')::numeric),0),1),'heures_be',round(coalesce(sum((x->>'heures_be')::numeric),0),1),'jours_be',round(coalesce(sum((x->>'heures_be')::numeric),0)/v_hj,1),'relance_nb',count(*) FILTER (WHERE (x->>'a_relancer')::boolean),'relance_montant',round(coalesce(sum(coalesce((x->>'total_ht')::numeric,(x->>'net_ht')::numeric,(x->>'estime')::numeric,0)) FILTER (WHERE (x->>'a_relancer')::boolean),0),2)) FROM jsonb_array_elements(v_all) x),
 'heures_metier',v_hm,'affaires',(SELECT coalesce(jsonb_agg(x-'heures_metier'),'[]'::jsonb) FROM jsonb_array_elements(v_rows) x),'supplements','[]'::jsonb);
END $function$;

-- B7. relances_a_faire : les lignes d'opportunités sont inchangées (leur montant devient le potentiel de l'opportunité quand elle a plusieurs devis).
--     Nouvelle liste « separes » : avenants, lots et options envoyés et non signés sur un chantier signé, même périmètre, mêmes reports.
CREATE OR REPLACE FUNCTION public.relances_a_faire(p_charge_id uuid DEFAULT NULL::uuid, p_tous boolean DEFAULT false, p_date date DEFAULT CURRENT_DATE)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); v_admin boolean; v_all boolean; v_n int; v_v int; v_i int; v_ids uuid[]; v_pi jsonb; v_rows jsonb; v_actives int; v_ids2 uuid[]; v_sep jsonb;
BEGIN
 IF v_uid IS NULL OR NOT public.user_has_capability(v_uid,'commercial.relances') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 v_admin := EXISTS (SELECT 1 FROM user_roles WHERE user_id=v_uid AND status='actif' AND role='admin');
 v_all := v_admin OR EXISTS (SELECT 1 FROM user_roles WHERE user_id=v_uid AND status='actif' AND role='commercial');
 IF NOT v_all AND EXISTS (SELECT 1 FROM user_roles WHERE user_id=v_uid AND role IN ('atelier_chef','atelier_metier','ecran_atelier')) THEN
   RAISE EXCEPTION 'Relances indisponibles pour l''atelier' USING ERRCODE='42501'; END IF;
 IF p_tous AND NOT v_admin THEN RAISE EXCEPTION 'Vue « tous » réservée aux administrateurs' USING ERRCODE='42501'; END IF;
 IF p_charge_id IS NOT NULL AND p_charge_id<>v_uid AND NOT v_all THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 v_n := coalesce((SELECT valeur::int FROM v_devis_parametres_courants WHERE cle='relance_delai_envoi'),7);
 v_v := coalesce((SELECT valeur::int FROM v_devis_parametres_courants WHERE cle='relance_delai_validite'),7);
 v_i := coalesce((SELECT valeur::int FROM v_devis_parametres_courants WHERE cle='relance_delai_inactivite'),14);
 SELECT array_agg(a.id) INTO v_ids FROM affaires a WHERE a.phase='opportunite' AND a.archived_at IS NULL AND a.statut_opportunite IN ('a_faire','envoye','a_l_etude','presque_gagne')
   AND (p_tous OR (p_charge_id IS NOT NULL AND a.charge_affaires_id=p_charge_id)
        OR (p_charge_id IS NULL AND (a.charge_affaires_id=v_uid OR EXISTS (SELECT 1 FROM affaire_roles r JOIN employes e ON e.id=r.employe_id WHERE r.affaire_id=a.id AND e.profile_id=v_uid))))
   AND public.relances_perimetre_ok(v_uid,a.id);
 v_ids := coalesce(v_ids,'{}'); v_actives := coalesce(array_length(v_ids,1),0);
 v_pi := CASE WHEN v_actives=0 THEN '{"affaires":[]}'::jsonb ELSE public.pipeline_indicateurs(v_ids) END;
 WITH p AS (SELECT (x->>'affaire_id')::uuid affaire_id,x->>'statut' st,(x->>'devis_id')::uuid devis_id,x->>'devis_numero' devis_numero,(x->>'version')::int version,x->>'statut_redaction' sr,
     coalesce((x->>'total_ht')::numeric,(x->>'net_ht')::numeric,(x->>'estime')::numeric) montant,x->>'source_montant' src FROM jsonb_array_elements(v_pi->'affaires') x),
 act AS (SELECT o.affaire_id,max(o.date) FILTER (WHERE o.type='devis_envoye') d_env,max(o.date) d_max FROM opportunite_actions o WHERE o.affaire_id=ANY(v_ids) AND o.prochaine_action_close_le IS NULL GROUP BY o.affaire_id),
 dern AS (SELECT DISTINCT ON (o.affaire_id) o.affaire_id,o.type::text t,o.date dt,left(o.texte,200) tx FROM opportunite_actions o WHERE o.affaire_id=ANY(v_ids) ORDER BY o.affaire_id,o.date DESC,o.created_at DESC),
 proch AS (SELECT DISTINCT ON (o.affaire_id) o.affaire_id,o.prochaine_action_due_le due FROM opportunite_actions o WHERE o.affaire_id=ANY(v_ids) AND o.prochaine_action_due_le IS NOT NULL AND o.prochaine_action_close_le IS NULL ORDER BY o.affaire_id,o.created_at DESC),
 b AS (SELECT p.*,a.numero,a.nom,coalesce(cl.nom,a.client) client_nom,cc.prenom c_prenom,cc.nom c_nom,cc.email c_email,a.charge_affaires_id,pr.full_name charge_nom,a.statut_opportunite_depuis::date st_depuis,
     d.date_validite,coalesce(d.date_envoi,act.d_env::date) ref_envoi,act.d_max,dern.t,dern.dt,dern.tx,proch.due
   FROM p JOIN affaires a ON a.id=p.affaire_id LEFT JOIN devis d ON d.id=p.devis_id LEFT JOIN clients cl ON cl.id=a.client_id
   LEFT JOIN client_contacts cc ON cc.id=coalesce(d.contact_id,a.client_contact_id) LEFT JOIN profiles pr ON pr.id=a.charge_affaires_id
   LEFT JOIN act ON act.affaire_id=p.affaire_id LEFT JOIN dern ON dern.affaire_id=p.affaire_id LEFT JOIN proch ON proch.affaire_id=p.affaire_id
   WHERE NOT EXISTS (SELECT 1 FROM relances_reports rr WHERE rr.affaire_id=p.affaire_id AND rr.annule_le IS NULL AND rr.jusqu_au>=p_date)),
 m AS (SELECT b.*,array_remove(ARRAY[
   CASE WHEN st='envoye' AND ref_envoi IS NOT NULL AND ref_envoi<p_date-v_n AND (d_max IS NULL OR d_max::date<=ref_envoi) THEN jsonb_build_object('code','envoye_sans_reponse','priorite',1,'jours',p_date-ref_envoi) END,
   CASE WHEN due IS NOT NULL AND due<p_date THEN jsonb_build_object('code','action_en_retard','priorite',2,'jours',p_date-due) END,
   CASE WHEN date_validite IS NOT NULL AND sr IN ('valide','transfere') AND date_validite>=p_date AND date_validite<=p_date+v_v THEN jsonb_build_object('code','validite_proche','priorite',3,'jours',date_validite-p_date) END,
   CASE WHEN st IN ('a_l_etude','presque_gagne') AND coalesce(dt::date,st_depuis,p_date)<=p_date-v_i THEN jsonb_build_object('code','inactif','priorite',4,'jours',p_date-coalesce(dt::date,st_depuis)) END,
   CASE WHEN due IS NULL THEN jsonb_build_object('code','sans_prochaine_action','priorite',5,'jours',NULL) END],NULL) motifs FROM b)
 SELECT coalesce(jsonb_agg(jsonb_build_object('affaire_id',affaire_id,'numero',numero,'titre',nom,'client',client_nom,
   'contact',CASE WHEN c_nom IS NOT NULL OR c_prenom IS NOT NULL OR c_email IS NOT NULL THEN jsonb_build_object('nom',trim(coalesce(c_prenom,'')||' '||coalesce(c_nom,'')),'email',c_email) END,
   'charge_affaires_id',charge_affaires_id,'charge_affaires_nom',charge_nom,'statut',st,'devis_id',devis_id,'devis_numero',devis_numero,'version',version,'statut_redaction',sr,
   'date_envoi',ref_envoi,'validite_le',date_validite,'montant_ht',montant,'source_montant',src,'motifs',to_jsonb(motifs),
   'derniere_action',CASE WHEN dt IS NOT NULL THEN jsonb_build_object('type',t,'date',dt,'texte',tx) END,
   'jours_attente',p_date-coalesce(dt::date,ref_envoi,st_depuis),'prochaine_action_due_le',due)
   ORDER BY (motifs[1]->>'priorite')::int,montant DESC NULLS LAST,numero),'[]'::jsonb) INTO v_rows FROM m WHERE cardinality(motifs)>0;
 -- Devis séparés (avenants, lots, options) envoyés et non signés sur un chantier signé : liste à part, même périmètre.
 SELECT array_agg(a.id) INTO v_ids2 FROM affaires a WHERE a.phase='signe' AND a.archived_at IS NULL AND a.statut::text NOT IN ('annule','termine')
   AND EXISTS (SELECT 1 FROM devis d JOIN devis_familles f ON f.id=d.famille_id WHERE d.affaire_id=a.id AND f.type<>'principal' AND d.supprime_le IS NULL
               AND (d.statut_redaction='transfere' OR (d.statut_redaction='valide' AND d.date_envoi IS NOT NULL)))
   AND (p_tous OR (p_charge_id IS NOT NULL AND a.charge_affaires_id=p_charge_id)
        OR (p_charge_id IS NULL AND (a.charge_affaires_id=v_uid OR EXISTS (SELECT 1 FROM affaire_roles r JOIN employes e ON e.id=r.employe_id WHERE r.affaire_id=a.id AND e.profile_id=v_uid))))
   AND public.relances_perimetre_ok(v_uid,a.id);
 v_ids2 := coalesce(v_ids2,'{}');
 SELECT coalesce(jsonb_agg(jsonb_build_object('affaire_id',a.id,'numero',a.numero,'titre',a.nom,'client',coalesce(cl.nom,a.client),
     'charge_affaires_id',a.charge_affaires_id,'charge_affaires_nom',pr.full_name,'devis_id',s.devis_id,'devis_numero',s.numero,'statut_redaction',s.statut_redaction,
     'type',s.type,'intitule',s.intitule,'reference_numero',s.reference_numero,'date_envoi',s.date_envoi,'validite_le',s.date_validite,'montant_ht',s.net_ht,
     'jours_attente',CASE WHEN s.date_envoi IS NOT NULL THEN p_date-s.date_envoi END,
     'en_retard',(s.date_envoi IS NOT NULL AND s.date_envoi<p_date-v_n),
     'validite_proche',(s.date_validite IS NOT NULL AND s.date_validite>=p_date AND s.date_validite<=p_date+v_v))
     ORDER BY s.date_envoi NULLS LAST,a.numero,s.numero),'[]'::jsonb) INTO v_sep
   FROM public.devis_retenus_affaire(v_ids2) s JOIN affaires a ON a.id=s.affaire_id LEFT JOIN clients cl ON cl.id=a.client_id LEFT JOIN profiles pr ON pr.id=a.charge_affaires_id
  WHERE cardinality(v_ids2)>0 AND s.type<>'principal' AND (s.statut_redaction='transfere' OR (s.statut_redaction='valide' AND s.date_envoi IS NOT NULL))
    AND NOT EXISTS (SELECT 1 FROM relances_reports rr WHERE rr.affaire_id=s.affaire_id AND rr.annule_le IS NULL AND rr.jusqu_au>=p_date);
 RETURN jsonb_build_object('separes',v_sep,'nb_separes',jsonb_array_length(v_sep),'date',p_date,'parametres',jsonb_build_object('delai_envoi',v_n,'delai_validite',v_v,'delai_inactivite',v_i),
   'nb_actives',v_actives,'nb',jsonb_array_length(v_rows),'lignes',v_rows);
END $function$;

-- B8. devis_charge_be : une ligne par affaire comme aujourd'hui ; les heures BE sont la SOMME d'un devis par famille (signé, sinon envoyé, sinon finalisé),
--     les options non signées ne comptent pas ; le devis cité est le principal. Identique à aujourd'hui tant qu'une affaire n'a qu'une famille.
CREATE OR REPLACE FUNCTION public.devis_charge_be(_affaire_ids uuid[])
 RETURNS TABLE(affaire_id uuid, devis_id uuid, numero text, version integer, heures_be numeric, jours_be numeric, etat text, figee boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH aff AS (
    SELECT a.id, CASE WHEN a.statut_opportunite='gagne' OR a.phase='signe' THEN 'confirme' ELSE 'previsionnel' END etat
    FROM affaires a
    WHERE a.id = ANY(_affaire_ids) AND coalesce(array_length(_affaire_ids,1),0) <= 1000
      AND (a.statut_opportunite IN ('presque_gagne','gagne') OR a.phase='signe')
      AND (current_user_has_capability('planning.pilotage') OR user_has_affaire_access(a.id))),
  fam AS (
    SELECT DISTINCT ON (d.affaire_id, coalesce(d.famille_id,d.id)) d.affaire_id, d.id, d.numero, d.version, d.statut_redaction st,
           coalesce(f.type,'principal') type, coalesce(d.heures_be_fige, devis_heures_be(d.id)) h, d.heures_be_fige IS NOT NULL figee
    FROM devis d JOIN aff ON aff.id=d.affaire_id LEFT JOIN devis_familles f ON f.id=d.famille_id
    WHERE d.redige_dans_staffing AND NOT d.est_modele AND d.supprime_le IS NULL AND d.statut_redaction IN ('signe','transfere','valide')
    ORDER BY d.affaire_id, coalesce(d.famille_id,d.id), CASE d.statut_redaction WHEN 'signe' THEN 0 WHEN 'transfere' THEN 1 ELSE 2 END, d.version DESC),
  ok AS (SELECT * FROM fam WHERE type<>'option' OR st='signe'),
  agg AS (
    SELECT ok.affaire_id, sum(ok.h) h, bool_and(ok.figee) figee,
           (array_agg(ok.id ORDER BY CASE ok.type WHEN 'principal' THEN 0 WHEN 'lot' THEN 1 WHEN 'option' THEN 2 ELSE 3 END,
                                     CASE ok.st WHEN 'signe' THEN 0 WHEN 'transfere' THEN 1 ELSE 2 END, ok.version DESC))[1] id
    FROM ok GROUP BY ok.affaire_id)
  SELECT aff.id, p.id, p.numero, p.version, g.h,
         round(ceil(g.h / nullif((SELECT valeur FROM v_devis_parametres_courants WHERE cle='heures_par_jour_be'),0) * 2) / 2, 1),
         aff.etat, g.figee
  FROM aff JOIN agg g ON g.affaire_id=aff.id JOIN devis p ON p.id=g.id $function$;

-- B9. fabrication_sources_interne : une option finalisée mais non signée n'est pas reprise en fabrication (une seule ligne ajoutée).
CREATE OR REPLACE FUNCTION public.fabrication_sources_interne(_affaire uuid)
 RETURNS TABLE(ligne_id uuid, devis_id uuid, famille_id uuid, source_cle uuid, nom text, quantite numeric, dimensions text, finition text, ordre numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 WITH RECURSIVE eligibles AS (
   SELECT d.id,d.version,d.created_at,d.pennylane_options_retenues,
     public.fabrication_famille_interne(d.id) famille
   FROM public.devis d WHERE d.affaire_id=_affaire AND d.redige_dans_staffing
     AND NOT d.est_modele AND NOT d.archive AND d.supprime_le IS NULL
     AND d.statut_redaction IN ('valide','signe')
     AND NOT (d.statut_redaction='valide' AND EXISTS (SELECT 1 FROM public.devis_familles fo WHERE fo.id=d.famille_id AND fo.type='option'))
 ), retenus AS (
   SELECT DISTINCT ON (famille) * FROM eligibles ORDER BY famille,version DESC,created_at DESC,id DESC
 ), arbre AS (
   SELECT l.*,r.famille,r.pennylane_options_retenues,ARRAY[l.id] chemin,ARRAY[l.ordre] ordre_chemin,r.created_at date_devis
   FROM public.devis_lignes l JOIN retenus r ON r.id=l.devis_id
   WHERE l.parent_id IS NULL AND l.supprime_le IS NULL
     AND (l.type<>'option' OR l.option_incluse OR l.id=ANY(coalesce(r.pennylane_options_retenues,ARRAY[]::uuid[])))
   UNION ALL
   SELECT l.*,a.famille,a.pennylane_options_retenues,a.chemin||l.id,a.ordre_chemin||l.ordre,a.date_devis
   FROM public.devis_lignes l JOIN arbre a ON l.parent_id=a.id
   WHERE l.devis_id=a.devis_id AND l.supprime_le IS NULL AND NOT l.id=ANY(a.chemin) AND cardinality(a.chemin)<100
     AND (l.type<>'option' OR l.option_incluse OR l.id=ANY(coalesce(a.pennylane_options_retenues,ARRAY[]::uuid[])))
 )
 SELECT a.id,a.devis_id,a.famille,public.fabrication_source_interne(a.id),
   coalesce(nullif(btrim(a.libelle),''),'Objet'),
   CASE WHEN lower(a.libelle) ~ '(prix au (mètre linéaire|metre lineaire|ml|m²|m2|mètre carré|metre carre|m³|m3|mètre cube|metre cube)|prix par heure|prix à l.heure|\mforfait\M)' THEN 1 ELSE a.quantite END,
   CASE WHEN a.longueur_mm>0 AND a.largeur_mm>0 THEN concat_ws(' × ',a.longueur_mm::text,a.largeur_mm::text,nullif(a.hauteur_mm,0)::text) ELSE NULL END,
   a.finition,(row_number() OVER(ORDER BY a.date_devis,a.devis_id,a.ordre_chemin,a.chemin))::numeric
 FROM arbre a WHERE a.type='objet' AND a.quantite>0
   AND EXISTS(SELECT 1 FROM public.fabrication_heures_source_interne(a.id));
$function$;

-- B10. devis_lire_client : ajoute « separe » (type, intitulé, numéro du devis de référence) pour la mention du PDF client. Rien d'autre.
CREATE OR REPLACE FUNCTION public.devis_lire_client(_devis_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d record; v_calc jsonb; v_dates jsonb;
BEGIN
  IF NOT devis_peut_lire(_devis_id) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO d FROM devis WHERE id=_devis_id;
  v_calc := coalesce(d.totaux_snapshot, devis_calculer_interne(_devis_id));
  v_dates := coalesce(d.dates_snapshot, (SELECT jsonb_build_object('date_opportunite',a.created_at::date,'date_devis',d.date_devis,'date_validite',d.date_validite,
      'date_visite_technique',a.date_visite_technique,'date_montage',a.date_montage,'date_evenement_debut',a.date_evenement_debut,
      'date_evenement_fin',a.date_evenement_fin,'date_demontage',a.date_demontage) FROM affaires a WHERE a.id=d.affaire_id));
  RETURN jsonb_build_object(
    'id',d.id,'version',d.version,'statut_redaction',d.statut_redaction,
    'numero',d.numero,'libelle',d.libelle,
    'separe',(SELECT CASE WHEN f.type<>'principal' THEN jsonb_build_object('type',f.type,'intitule',f.intitule,'reference_numero',ref.numero_base) END
       FROM devis_familles f LEFT JOIN devis_familles ref ON ref.id=f.reference_famille_id WHERE f.id=d.famille_id),
'date_devis',d.date_devis,'validite_jours',d.validite_jours,
    'date_validite',coalesce(v_dates->>'date_validite',d.date_validite::text),
    'societe',(SELECT jsonb_build_object('raison_sociale',raison_sociale,'marque',marque_commerciale,'adresse',adresse_ligne1,'code_postal',code_postal,'ville',ville,'siret',siret,'email',employeur_email_contact) FROM parametres_entreprise ORDER BY created_at LIMIT 1),
    'chantier',jsonb_build_object('adresse',d.chantier_adresse,'travaux',d.travaux_libelle,'debut',d.travaux_debut,'duree_jours',d.travaux_duree_jours),
    'signataire',CASE WHEN nullif(trim(d.signataire_prenom),'') IS NOT NULL AND nullif(trim(d.signataire_nom),'') IS NOT NULL AND nullif(trim(d.signataire_email),'') IS NOT NULL THEN jsonb_build_object('nom',trim(d.signataire_prenom)||' '||trim(d.signataire_nom),'email',d.signataire_email,'telephone',d.signataire_telephone) ELSE NULL END,
    'mentions_legales',(SELECT jsonb_build_object('forme',forme_sociale,'capital',capital_social_euros::text||' €','telephone',telephone,'email',employeur_email_contact,'ape',naf,'tva',tva_intracom,'iban',iban,'bic',bic) FROM parametres_entreprise ORDER BY created_at LIMIT 1),
    'mentions_devis',(SELECT mentions_devis FROM parametres_entreprise ORDER BY created_at LIMIT 1),
    'joindre_cgv',d.joindre_cgv,
    'cgv',CASE WHEN d.joindre_cgv THEN (SELECT v.texte FROM public.devis_cgv_versions v WHERE v.date_effet<=d.date_devis ORDER BY v.date_effet DESC LIMIT 1) ELSE NULL END,
    'cgv_date_effet',CASE WHEN d.joindre_cgv THEN (SELECT v.date_effet FROM public.devis_cgv_versions v WHERE v.date_effet<=d.date_devis ORDER BY v.date_effet DESC LIMIT 1) ELSE NULL END,
    'logo_storage_path',(SELECT logo_storage_path FROM parametres_entreprise ORDER BY created_at LIMIT 1),
    'reglement',(SELECT jsonb_build_object('mode',mode_reglement,'acompte_pct',acompte_pct,'delai_jours',delai_reglement_jours) FROM parametres_entreprise ORDER BY created_at LIMIT 1),
    'client',(SELECT jsonb_build_object('nom',nom,'adresse',adresse,'code_postal',code_postal,'ville',ville,'siret',siret,'tva_intracom',tva_intracom) FROM clients WHERE id=d.client_id),
    'client_final',(SELECT nom FROM clients WHERE id=d.client_final_id),
    'interlocuteur',(SELECT jsonb_build_object('nom',trim(coalesce(e.prenom,'')||' '||coalesce(e.nom,'')),
        'email',CASE WHEN lower(p.email) LIKE '%@setup.paris' THEN lower(p.email) WHEN lower(e.email) LIKE '%@setup.paris' THEN lower(e.email) END)
      FROM affaire_roles r JOIN employes e ON e.id=r.employe_id LEFT JOIN profiles p ON p.id=e.profile_id
      WHERE r.affaire_id=d.affaire_id AND r.role='charge_affaires' LIMIT 1),
    'contact',(SELECT jsonb_build_object('nom',coalesce(c.prenom||' ','')||coalesce(c.nom,''),'email',c.email) FROM client_contacts c WHERE c.id=d.contact_id),
    'dates', v_dates,
    'lignes',(WITH RECURSIVE anc AS (
        SELECT l.id, l.id AS a FROM devis_lignes l WHERE l.devis_id=_devis_id AND l.supprime_le IS NULL
        UNION ALL SELECT anc.id, p.parent_id FROM anc JOIN devis_lignes p ON p.id=anc.a WHERE p.parent_id IS NOT NULL),
      vis AS (SELECT DISTINCT anc.a FROM anc WHERE v_calc->'lignes' ? anc.id::text)
      SELECT coalesce(jsonb_agg(jsonb_build_object('id',l.id,'parent_id',l.parent_id,'type',l.type,'ordre',l.ordre,'libelle',l.libelle,
        'quantite',l.quantite,'descriptif_client',l.descriptif_client,'longueur_mm',l.longueur_mm,'largeur_mm',l.largeur_mm,'hauteur_mm',l.hauteur_mm,
        'finition',l.finition,'texte',l.texte,'option_incluse',l.option_incluse,'montant',(v_calc->'lignes'->>l.id::text)::numeric,'sous_total',(v_calc->'racines'->>l.id::text)::numeric) ORDER BY l.ordre),'[]')
      FROM devis_lignes l WHERE l.devis_id=_devis_id AND l.supprime_le IS NULL AND NOT (l.type='commentaire' AND l.interne) AND (l.type='commentaire' OR l.id IN (SELECT vis.a FROM vis))),
    'photos',(SELECT coalesce(jsonb_agg(jsonb_build_object('ligne_id',p.ligne_id,'storage_path',p.storage_path,'thumb_path',p.thumb_path,'legende',p.legende,'mime',p.mime) ORDER BY p.ordre),'[]') FROM devis_photos p WHERE p.devis_id=_devis_id AND p.deleted_at IS NULL AND p.visible_client),
    'total_ht',v_calc->'total_ht','remise',coalesce(v_calc->'remise','0'::jsonb),'net_ht',coalesce(v_calc->'net_ht',v_calc->'total_ht'),'tva',v_calc->'tva','tva_pct',v_calc->'tva_pct','ttc',v_calc->'ttc','options_ht',v_calc->'options_ht');
END $function$;

-- B11. devis_mcp_appliquer (outils Claude) : devis_creer_brouillon accepte type (principal par défaut), devis_reference_id, intitule et
--      reference_dans_groupe ; le refus « l'affaire a déjà un devis » est maintenu pour le type principal seulement. Autres outils inchangés.
CREATE OR REPLACE FUNCTION public.devis_mcp_appliquer(_tool text, _p jsonb, _affaire_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE etat jsonb; ex jsonb; v_id uuid; v_modele uuid; v_mode text := coalesce(_p->>'mode',''); k text; patch jsonb; dates jsonb := '{}'::jsonb; entete jsonb := '{}'::jsonb; v_type text;
BEGIN
  IF v_mode NOT IN ('autonomie','conversation') THEN RAISE EXCEPTION 'Mode obligatoire : autonomie ou conversation'; END IF;
  IF _tool='devis_creer_brouillon' THEN
    ex := devis_mcp_existants(_affaire_id, NULLIF(_p->>'cle_externe',''));
    IF ex->>'cle' IS NOT NULL THEN RETURN jsonb_build_object('devis_id',ex->>'cle','existant',true); END IF;
    v_type := coalesce(NULLIF(_p->>'type',''),'principal');
    IF v_type NOT IN ('principal','avenant','option','lot') THEN RAISE EXCEPTION 'Type de devis inconnu : principal, avenant, option ou lot'; END IF;
    IF v_type<>'principal' THEN
      -- Devis séparé : toujours un brouillon, mêmes modes ; le refus « déjà un devis » ne vaut que pour le type principal.
      v_modele := CASE WHEN _p->>'modele_id'='vierge' THEN NULL ELSE coalesce(NULLIF(_p->>'modele_id','')::uuid, devis_modele_defaut_id()) END;
      v_id := devis_creer_separe(_affaire_id, v_type, NULLIF(_p->>'devis_reference_id','')::uuid, _p->>'intitule',
                coalesce((_p->>'reference_dans_groupe')::boolean,false), v_modele);
      PERFORM devis_mcp_marquer(v_id, NULLIF(_p->>'cle_externe',''), _p->>'note');
      RETURN jsonb_build_object('devis_id',v_id,'existant',false,'type',v_type,'modele_id',v_modele,'calcul',devis_calculer(v_id));
    END IF;
    IF ex->'brouillon' IS NOT NULL AND ex->'brouillon'<>'null'::jsonb THEN
      RAISE EXCEPTION 'Un brouillon actif existe déjà sur cette affaire : % (devis_id %)', ex->'brouillon'->>'numero', ex->'brouillon'->>'id'; END IF;
    IF ex->'dernier' IS NOT NULL AND ex->'dernier'<>'null'::jsonb THEN
      RAISE EXCEPTION 'Cette affaire a déjà le devis % (%) : utiliser devis_nouvelle_version (devis_id %), ou créer un devis séparé avec type avenant, option ou lot', ex->'dernier'->>'numero', ex->'dernier'->>'statut', ex->'dernier'->>'id'; END IF;
    v_modele := CASE WHEN _p->>'modele_id'='vierge' THEN NULL ELSE coalesce(NULLIF(_p->>'modele_id','')::uuid, devis_modele_defaut_id()) END;
    v_id := (devis_creer_depuis_pipeline(_affaire_id, v_modele)->>'devis_id')::uuid;
    PERFORM devis_mcp_marquer(v_id, NULLIF(_p->>'cle_externe',''), _p->>'note');
    RETURN jsonb_build_object('devis_id',v_id,'existant',false,'modele_id',v_modele,'calcul',devis_calculer(v_id));
  END IF;

  etat := devis_mcp_etat(NULLIF(_p->>'devis_id','')::uuid);
  IF (etat->>'affaire_id')::uuid IS DISTINCT FROM _affaire_id OR etat->>'supprime_le' IS NOT NULL OR (etat->>'est_modele')::boolean THEN
    RAISE EXCEPTION 'Devis et affaire incohérents'; END IF;

  IF _tool='devis_nouvelle_version' THEN
    IF etat->>'statut_redaction'='brouillon' THEN RAISE EXCEPTION 'Ce devis est encore en brouillon : le compléter avec devis_remplir'; END IF;
    v_id := devis_nouvelle_version((etat->>'id')::uuid);
    PERFORM devis_mcp_marquer(v_id, NULL, _p->>'note');
    RETURN jsonb_build_object('devis_id',v_id,'version_precedente_id',etat->>'id','calcul',devis_calculer(v_id));
  END IF;

  IF _tool='devis_enregistrer_transfert' THEN
    IF v_mode<>'conversation' THEN RAISE EXCEPTION 'Transfert ProGBat refusé en autonomie : uniquement en conversation, avec l''accord explicite de l''utilisateur'; END IF;
    RETURN devis_enregistrer_transfert((etat->>'id')::uuid, _p->>'numero_progbat', (_p->>'total_progbat')::numeric, NULLIF(_p->>'motif',''));
  END IF;

  IF coalesce(etat->>'statut_redaction','brouillon') <> 'brouillon' THEN
    RAISE EXCEPTION 'Devis verrouillé (%) : créez une nouvelle version', etat->>'statut_redaction'; END IF;
  IF v_mode='autonomie' AND etat->>'modifie_par_humain_le' IS NOT NULL THEN
    RAISE EXCEPTION 'Brouillon repris par % le % : écriture autonome refusée (passer en mode conversation à la demande explicite de l''utilisateur)',
      coalesce(etat->>'humain','un utilisateur'), to_char((etat->>'modifie_par_humain_le')::timestamptz AT TIME ZONE 'Europe/Paris','DD/MM/YYYY HH24:MI');
  END IF;

  IF _tool='devis_remplir' THEN
    IF v_mode='autonomie' AND NOT coalesce((etat->>'cree_par_mcp')::boolean,false)
       AND (jsonb_array_length(coalesce(_p->'modifications','[]'::jsonb)) > 0 OR jsonb_array_length(coalesce(_p->'suppressions','[]'::jsonb)) > 0
            OR EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(_p->'lignes','[]'::jsonb)) x WHERE x ? 'ligne_id')) THEN
      RAISE EXCEPTION 'En autonomie, Claude ne modifie ni ne supprime que dans un brouillon qu''il a créé : passer en mode conversation à la demande explicite de l''utilisateur';
    END IF;
    RETURN devis_remplir_lot((etat->>'id')::uuid, coalesce(_p->'lignes','[]'::jsonb),
             jsonb_build_object('modifications', coalesce(_p->'modifications','[]'::jsonb), 'suppressions', coalesce(_p->'suppressions','[]'::jsonb)))
           || jsonb_build_object('devis_id',etat->>'id');
  ELSIF _tool='devis_modifier_entete' THEN
    patch := coalesce(_p->'champs','{}'::jsonb);
    FOR k IN SELECT jsonb_object_keys(patch) LOOP
      IF k IN ('client_id','contact_id','client_final_id','date_devis','date_validite','validite_jours','libelle') THEN entete := entete || jsonb_build_object(k, patch->k);
      ELSIF k IN ('date_visite_technique','date_montage','date_evenement_debut','date_evenement_fin','date_demontage') THEN dates := dates || jsonb_build_object(k, patch->k);
      ELSIF k NOT IN ('remise','note','note_mcp_coches') THEN RAISE EXCEPTION 'Champ interdit : %', k; END IF;
    END LOOP;
    IF entete <> '{}'::jsonb THEN PERFORM devis_entete_modifier((etat->>'id')::uuid, entete, false); END IF;
    IF dates <> '{}'::jsonb THEN PERFORM devis_dates_modifier((etat->>'id')::uuid, dates); END IF;
    IF patch ? 'remise' THEN PERFORM devis_remise_modifier((etat->>'id')::uuid, patch->'remise'->>'mode', coalesce((patch->'remise'->>'valeur')::numeric,0)); END IF;
    IF patch ? 'note' THEN
      IF jsonb_typeof(patch->'note') <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(patch->'note') x WHERE x NOT IN ('mode','texte')) > 0 THEN
        RAISE EXCEPTION 'Note : { mode, texte } attendu'; END IF;
      PERFORM devis_texte_modifier((etat->>'id')::uuid, 'note', NULL, patch->'note'->>'texte', patch->'note'->>'mode', NULL);
    END IF;
    IF patch ? 'note_mcp_coches' THEN PERFORM devis_note_mcp_cocher((etat->>'id')::uuid, patch->'note_mcp_coches'); END IF;
    RETURN jsonb_build_object('devis_id',etat->>'id','calcul',devis_calculer((etat->>'id')::uuid));
  ELSIF _tool='devis_ajouter_photo' AND _p ? 'photos' THEN
    IF jsonb_typeof(_p->'photos') <> 'array' OR jsonb_array_length(_p->'photos') NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'De 1 à 20 images par appel'; END IF;
    patch := '[]'::jsonb;
    FOR entete IN SELECT x FROM jsonb_array_elements(_p->'photos') x LOOP
      IF NOT EXISTS (SELECT 1 FROM devis_mcp_ligne_objet((etat->>'id')::uuid, (entete->>'ligne_id')::uuid)) THEN RAISE EXCEPTION 'La photo doit être rattachée à un objet du devis (ligne %)', entete->>'ligne_id'; END IF;
      v_id := devis_photo_ajouter((entete->>'ligne_id')::uuid, jsonb_build_object('storage_path',entete->>'storage_path','mime',entete->>'mime','size_bytes',(entete->>'size_bytes')::int,
               'legende',left(concat_ws(' — ', NULLIF(entete->>'legende',''), 'Source : '||coalesce(NULLIF(entete->>'source',''),'Claude')),500),
               'visible_client',coalesce((entete->>'visible_client')::boolean,false),
               'source_document_id',NULLIF(entete->>'source_document_id','')));
      patch := patch || jsonb_build_array(jsonb_build_object('ligne_id',entete->>'ligne_id','photo_id',v_id));
    END LOOP;
    RETURN jsonb_build_object('devis_id',etat->>'id','photos',patch);
  ELSIF _tool='devis_ajouter_photo' THEN
    IF NOT EXISTS (SELECT 1 FROM devis_mcp_ligne_objet((etat->>'id')::uuid, (_p->>'ligne_id')::uuid)) THEN RAISE EXCEPTION 'La photo doit être rattachée à un objet du devis'; END IF;
    v_id := devis_photo_ajouter((_p->>'ligne_id')::uuid, jsonb_build_object('storage_path',_p->>'storage_path','mime',_p->>'mime','size_bytes',(_p->>'size_bytes')::int,
             'legende',left(concat_ws(' — ', NULLIF(_p->>'legende',''), 'Source : '||coalesce(NULLIF(_p->>'source',''),'Claude')),500),
             'visible_client',coalesce((_p->>'visible_client')::boolean,false),
             'source_document_id',NULLIF(_p->>'source_document_id','')));
    RETURN jsonb_build_object('devis_id',etat->>'id','photo_id',v_id);
  ELSIF _tool='devis_soumettre' THEN
    IF coalesce((_p->>'confirmer_avertissements')::boolean,false) AND v_mode<>'conversation' THEN
      RAISE EXCEPTION 'Confirmation des avertissements uniquement après accord humain en conversation';
    END IF;
    RETURN devis_soumettre((etat->>'id')::uuid, _p->>'note',coalesce((_p->>'confirmer_avertissements')::boolean,false),_p->>'empreinte_controles');
  END IF;
  RAISE EXCEPTION 'Outil devis interdit';
END $function$;

-- B12. devis_deplacement_famille_interne : la famille déplacée est celle du devis (toutes ses révisions), avec les avenants et options qui s'y réfèrent.
--      Un lot n'est jamais emmené. Sans famille (cas théorique), l'ancienne règle par chaîne de versions est conservée.
CREATE OR REPLACE FUNCTION public.devis_deplacement_famille_interne(_devis_id uuid)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH RECURSIVE d0 AS (SELECT d.id, d.famille_id, d.affaire_id FROM devis d WHERE d.id=_devis_id),
  fams AS (
    SELECT d0.famille_id f FROM d0 WHERE d0.famille_id IS NOT NULL
    UNION
    SELECT x.id FROM devis_familles x JOIN d0 ON x.reference_famille_id=d0.famille_id AND x.affaire_id=d0.affaire_id WHERE x.type IN ('avenant','option')),
  par_famille AS (SELECT d.id FROM devis d JOIN d0 ON d.affaire_id=d0.affaire_id WHERE d.famille_id IN (SELECT f FROM fams)),
  haut AS (
    SELECT d.id, d.version_precedente_id, d.affaire_id, 1 n FROM devis d JOIN d0 ON d0.id=d.id WHERE d0.famille_id IS NULL
    UNION ALL
    SELECT p.id, p.version_precedente_id, p.affaire_id, h.n+1 FROM haut h
      JOIN devis p ON p.id=h.version_precedente_id AND p.affaire_id=h.affaire_id WHERE h.n<100),
  racine AS (SELECT id, affaire_id FROM haut ORDER BY n DESC LIMIT 1),
  bas AS (
    SELECT r.id, r.affaire_id, 1 n FROM racine r
    UNION ALL
    SELECT c.id, c.affaire_id, b.n+1 FROM bas b
      JOIN devis c ON c.version_precedente_id=b.id AND c.affaire_id=b.affaire_id WHERE b.n<100)
  SELECT coalesce(array_agg(DISTINCT id), ARRAY[]::uuid[]) FROM (SELECT id FROM par_famille UNION SELECT id FROM bas) t;
$function$;

-- B13. devis_deplacement_consequences_interne : un avenant ou une option ne se déplace pas sans son devis de référence (blocage) ;
--      la liste « lies » annonce les avenants et options qui suivront. Tout le reste est inchangé.
CREATE OR REPLACE FUNCTION public.devis_deplacement_consequences_interne(_devis_id uuid, _cible uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d record; o record; c record; fam uuid[]; pcs uuid[]; objs uuid[]; b text[] := ARRAY[]::text[];
  v_max int := 0; v_collision boolean := false; renum jsonb := '[]'::jsonb;
  n_pieces int; n_valid int; n_sig int; n_docs int; n_mixtes int; n_codes int := 0;
  n_obj int; n_obj_util int; n_refs int := 0; n_aff int; n_heures int;
  n_penny int; penny_nums text[]; penny_cours boolean; v_signe boolean; v_fige boolean; v_repris boolean;
  restes jsonb; vide boolean; v_diff boolean := false; v_type text; v_ref_base text; lies jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO d FROM devis WHERE id=_devis_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  fam := devis_deplacement_famille_interne(_devis_id);
  SELECT x.type, r.numero_base INTO v_type, v_ref_base FROM devis_familles x LEFT JOIN devis_familles r ON r.id=x.reference_famille_id WHERE x.id=d.famille_id;
  SELECT coalesce(jsonb_agg(jsonb_build_object('type',x.type,'intitule',x.intitule,'numero',x.numero_base) ORDER BY x.cree_le,x.id),'[]'::jsonb) INTO lies
    FROM devis_familles x WHERE x.reference_famille_id=d.famille_id AND x.affaire_id=d.affaire_id AND x.type IN ('avenant','option');
  pcs := devis_deplacement_pieces_interne(fam, d.affaire_id);
  SELECT coalesce(array_agg(f.id), ARRAY[]::uuid[]) INTO objs FROM fabrication_objets f WHERE f.devis_id=ANY(fam);
  SELECT a.id,a.numero,a.code_opportunite,a.nom,a.phase,a.archived_at,a.client_id,coalesce(cl.nom,a.client) client_nom
    INTO o FROM affaires a LEFT JOIN clients cl ON cl.id=a.client_id WHERE a.id=d.affaire_id;

  SELECT count(*) FILTER (WHERE NOT p.est_groupe AND p.supprime_le IS NULL) INTO n_pieces FROM fabrication_pieces p WHERE p.id=ANY(pcs);
  SELECT count(*) INTO n_valid FROM fabrication_piece_metiers m JOIN fabrication_pieces p ON p.id=m.piece_id
    WHERE p.id=ANY(pcs) AND NOT p.est_groupe AND p.supprime_le IS NULL AND m.statut='termine';
  SELECT count(*) INTO n_sig FROM fabrication_signalements s WHERE s.piece_id=ANY(pcs);
  SELECT count(*) INTO n_docs FROM fabrication_documents fd WHERE fd.piece_id=ANY(pcs);
  SELECT count(*) INTO n_mixtes FROM fabrication_pieces p WHERE p.groupe_id=ANY(pcs) AND NOT p.id=ANY(pcs);
  n_obj := cardinality(objs);
  SELECT count(*) INTO n_obj_util FROM fabrication_objets f WHERE f.id=ANY(objs) AND (
       EXISTS (SELECT 1 FROM heures_saisies h WHERE h.fabrication_objet_id=f.id)
    OR EXISTS (SELECT 1 FROM assignation_objets x WHERE x.objet_id=f.id)
    OR EXISTS (SELECT 1 FROM staffing_plan_object x WHERE x.objet_id=f.id)
    OR EXISTS (SELECT 1 FROM staffing_plan_step x WHERE x.objet_id=f.id)
    OR EXISTS (SELECT 1 FROM fabrication_objets_photos x WHERE x.objet_id=f.id)
    OR EXISTS (SELECT 1 FROM affaire_documents x WHERE x.objet_id=f.id OR x.fabrication_objet_id=f.id)
    OR EXISTS (SELECT 1 FROM atelier_planning x WHERE x.objet_id=f.id));
  SELECT count(*) INTO n_aff FROM assignations s WHERE s.devis_id=ANY(fam);
  SELECT count(*) INTO n_heures FROM heures_saisies h WHERE h.devis_id=ANY(fam);
  SELECT count(*) FILTER (WHERE x.pennylane_quote_id IS NOT NULL),
         array_agg(x.pennylane_numero ORDER BY x.version) FILTER (WHERE x.pennylane_quote_id IS NOT NULL AND x.pennylane_numero IS NOT NULL),
         coalesce(bool_or(x.pennylane_quote_id IS NULL AND x.pennylane_etat='en_cours' AND x.pennylane_transfere_le > now() - interval '10 minutes'), false),
         coalesce(bool_or(x.statut_redaction='signe' AND x.supprime_le IS NULL), false),
         coalesce(bool_or(x.statut::text IN ('facture','en_cours','termine','cloture') OR x.livre_le IS NOT NULL), false),
         coalesce(bool_or(x.statut_redaction IN ('valide','signe') AND x.supprime_le IS NULL AND NOT x.archive), false)
    INTO n_penny, penny_nums, penny_cours, v_signe, v_fige, v_repris FROM devis x WHERE x.id=ANY(fam);

  -- Ce qui ne référence que l'affaire d'origine : compté, jamais déplacé.
  restes := jsonb_build_object(
    'devis', (SELECT count(*) FROM devis x WHERE x.affaire_id=o.id AND NOT x.est_modele AND NOT x.id=ANY(fam)),
    'affectations', (SELECT count(*) FROM assignations s WHERE s.affaire_id=o.id AND (s.devis_id IS NULL OR NOT s.devis_id=ANY(fam))),
    'heures', (SELECT count(*) FROM heures_saisies h WHERE h.affaire_id=o.id AND (h.devis_id IS NULL OR NOT h.devis_id=ANY(fam))),
    'notes_frais', (SELECT count(*) FROM notes_de_frais n WHERE n.affaire_id=o.id),
    'pieces', (SELECT count(*) FROM fabrication_pieces p WHERE p.affaire_id=o.id AND p.supprime_le IS NULL AND NOT p.est_groupe AND NOT p.id=ANY(pcs)),
    'objets_historiques', (SELECT count(*) FROM fabrication_objets f WHERE f.affaire_id=o.id AND NOT f.id=ANY(objs)),
    'etapes_logistiques', (SELECT count(*) FROM affaire_etapes_logistiques e WHERE e.affaire_id=o.id),
    'documents', (SELECT count(*) FROM affaire_documents x WHERE x.affaire_id=o.id AND x.deleted_at IS NULL));
  vide := NOT EXISTS (SELECT 1 FROM jsonb_each_text(restes) r WHERE r.value::int > 0);

  IF v_fige THEN b := b || 'Un devis de cette famille est en production, livré ou facturé : il ne peut pas être déplacé.'::text; END IF;
  IF v_type IN ('avenant','option') AND v_ref_base IS NOT NULL THEN
    b := b || format('Ce devis est %s du devis %s : déplacez le devis %s, ses avenants et ses options le suivront.',
      CASE v_type WHEN 'avenant' THEN 'un avenant' ELSE 'une option' END, v_ref_base, v_ref_base); END IF;
  IF penny_cours THEN b := b || 'Un transfert Pennylane de ce devis est en cours : réessayez dans quelques minutes.'::text; END IF;
  IF n_aff + n_heures > 0 THEN b := b || format('%s affectation(s) du planning et %s saisie(s) d''heures sont rattachées à ce devis : à traiter à la main avant le déplacement.', n_aff, n_heures); END IF;
  IF n_docs > 0 THEN b := b || format('%s document(s) sont joints aux pièces de fabrication de ce devis : ils appartiennent à l''affaire d''origine.', n_docs); END IF;
  IF n_mixtes > 0 THEN b := b || 'Des pièces de fabrication de ce devis sont regroupées avec des pièces d''un autre devis : défaites le regroupement d''abord.'::text; END IF;
  IF n_obj_util > 0 THEN b := b || format('%s objet(s) de l''ancienne fabrication liés à ce devis portent des heures, du planning ou des photos : à traiter à la main.', n_obj_util); END IF;

  -- Toujours lu (ligne vide si _cible est NULL), pour que « c » soit défini dans tous les cas.
  SELECT a.id,a.numero,a.code_opportunite,a.nom,a.phase,a.statut,a.statut_opportunite,a.archived_at,a.client_id,a.client_contact_id,
         coalesce(cl.nom,a.client) client_nom INTO c FROM affaires a LEFT JOIN clients cl ON cl.id=a.client_id WHERE a.id=_cible;
  IF _cible IS NOT NULL THEN
    IF c.id IS NULL THEN RETURN NULL; END IF;
    v_diff := d.client_id IS DISTINCT FROM c.client_id;
    SELECT coalesce(max(x.version),0) INTO v_max FROM devis x WHERE x.affaire_id=_cible AND x.redige_dans_staffing AND NOT x.est_modele;
    v_collision := EXISTS (SELECT 1 FROM devis x JOIN devis t ON t.affaire_id=_cible AND t.redige_dans_staffing AND NOT t.est_modele AND t.version=x.version WHERE x.id=ANY(fam));
    IF v_collision THEN
      SELECT jsonb_agg(jsonb_build_object('id',r.id,'numero',r.numero,'de',r.version,'vers',v_max+r.rn) ORDER BY r.rn) INTO renum
      FROM (SELECT x.id,x.numero,x.version,row_number() OVER (ORDER BY x.version,x.created_at,x.id) rn FROM devis x WHERE x.id=ANY(fam)) r;
    END IF;
    SELECT count(*) INTO n_codes FROM fabrication_pieces p WHERE p.id=ANY(pcs) AND p.code IS NOT NULL AND p.supprime_le IS NULL AND NOT p.est_groupe
      AND EXISTS (SELECT 1 FROM fabrication_pieces t WHERE t.affaire_id=_cible AND t.code IS NOT NULL AND t.supprime_le IS NULL AND NOT t.est_groupe AND lower(t.code)=lower(p.code));
    SELECT count(*) INTO n_refs FROM fabrication_objets f WHERE f.id=ANY(objs)
      AND EXISTS (SELECT 1 FROM fabrication_objets t WHERE t.affaire_id=_cible AND t.reference=f.reference);
    IF c.id=o.id THEN b := b || 'Le devis est déjà rattaché à cette affaire.'::text; END IF;
    IF c.archived_at IS NOT NULL THEN b := b || 'L''affaire cible est archivée.'::text; END IF;
    IF c.statut::text='annule' THEN b := b || 'L''affaire cible est annulée.'::text; END IF;
    IF c.phase='opportunite' AND c.statut_opportunite::text='perdu' THEN b := b || 'L''affaire cible est une opportunité perdue.'::text; END IF;
    IF v_signe AND c.phase<>'signe' THEN b := b || 'Ce devis est signé et l''affaire cible est encore une opportunité : signez-la d''abord (son numéro de chantier se choisit à la signature), puis déplacez le devis.'::text;
    ELSIF (cardinality(pcs) > 0 OR n_obj > 0) AND c.phase<>'signe' THEN b := b || 'Ce devis a des objets en fabrication : l''affaire cible doit être signée.'::text; END IF;
    IF n_codes > 0 THEN b := b || format('%s repère(s) de pièces existent déjà dans l''affaire cible : renommez-les avant le déplacement.', n_codes); END IF;
    IF n_refs > 0 THEN b := b || format('%s référence(s) d''objets de l''ancienne fabrication existent déjà dans l''affaire cible.', n_refs); END IF;
    IF EXISTS (SELECT 1 FROM devis x JOIN devis t ON t.affaire_id=_cible AND t.cle_externe=x.cle_externe WHERE x.id=ANY(fam) AND x.cle_externe IS NOT NULL) THEN
      b := b || 'Un devis de l''affaire cible porte déjà la même clé externe.'::text; END IF;
  END IF;

  RETURN jsonb_build_object(
    'devis', jsonb_build_object('id',d.id,'numero',d.numero,'version',d.version,'statut',d.statut_redaction),
    'famille', (SELECT jsonb_agg(jsonb_build_object('id',x.id,'numero',x.numero,'version',x.version,'statut',x.statut_redaction,
        'supprime',x.supprime_le IS NOT NULL) ORDER BY x.version,x.created_at) FROM devis x WHERE x.id=ANY(fam)),
    'origine', jsonb_build_object('id',o.id,'numero',o.numero,'nom',o.nom,'phase',o.phase,'client_nom',o.client_nom),
    'cible', CASE WHEN _cible IS NULL THEN NULL ELSE jsonb_build_object('id',c.id,'numero',c.numero,'nom',c.nom,'phase',c.phase,'client_nom',c.client_nom) END,
    'contenu', jsonb_build_object(
        'lignes', (SELECT count(*) FROM devis_lignes l WHERE l.devis_id=ANY(fam)),
        'images', (SELECT count(*) FROM devis_photos p WHERE p.devis_id=ANY(fam) AND p.deleted_at IS NULL),
        'pieces_jointes', (SELECT count(*) FROM devis_exports e WHERE e.devis_id=ANY(fam))),
    'client', jsonb_build_object('different', v_diff,
        'devis_nom', (SELECT cl.nom FROM clients cl WHERE cl.id=d.client_id),
        'cible_nom', CASE WHEN _cible IS NULL THEN NULL ELSE c.client_nom END,
        'cible_renseigne', CASE WHEN _cible IS NULL THEN NULL ELSE c.client_id IS NOT NULL END),
    'pennylane', jsonb_build_object('transferes', n_penny, 'numeros', coalesce(to_jsonb(penny_nums),'[]'::jsonb), 'en_cours', penny_cours),
    'fabrication', jsonb_build_object('pieces', n_pieces, 'validations', n_valid, 'signalements', n_sig, 'objets_historiques', n_obj),
    'lies_devis', jsonb_build_object('affectations', n_aff, 'heures', n_heures),
    'restent_origine', restes, 'origine_vide', vide,
    'signe', v_signe, 'reprise_fabrication', v_repris, 'type_devis', v_type, 'lies', lies,
    'versions', renum, 'blocages', to_jsonb(b));
END $function$;

-- B14. next_affaire_numero : pour la suite 9XXX, les numéros déjà pris par un devis séparé sont comptés (aucun numéro attribué deux fois).
CREATE OR REPLACE FUNCTION public.next_affaire_numero(_prefix integer)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _min int; _max int; _next int;
BEGIN
  IF NOT public.is_chef_or_admin() THEN
    RAISE EXCEPTION 'Action réservée aux chefs et admins.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _prefix NOT IN (1, 3, 4, 5, 6, 9) THEN RAISE EXCEPTION 'Préfixe non supporté: %', _prefix; END IF;
  _min := _prefix * 1000; _max := _min + 999;
  SELECT COALESCE(MAX(code::int), _min - 1) + 1 INTO _next
  FROM (
    SELECT numero AS code FROM public.affaires
    UNION ALL
    SELECT code_opportunite AS code FROM public.affaires WHERE _prefix = 9
    UNION ALL
    SELECT numero_base AS code FROM public.devis_familles WHERE _prefix = 9
  ) codes
  WHERE code ~ '^[0-9]{4}$' AND CASE WHEN code ~ '^[0-9]{4}$' THEN code::int BETWEEN _min AND _max ELSE false END;
  IF _next > _max THEN RAISE EXCEPTION 'Plage % épuisée.', _prefix; END IF;
  RETURN _next::text;
END;
$function$;
