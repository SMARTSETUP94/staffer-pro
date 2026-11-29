-- PROPOSITION UNIQUEMENT — Fabrication & écrans atelier, étape 1.
-- Gabin doit approuver ce fichier AVANT tout appel à l'outil de migration.
-- Aucun backfill, aucun INSERT de données métier, aucun compte écran,
-- aucune notification, aucun cron et aucune modification de devis existant.
-- Les anciennes tables fabrication_objets/etapes et leurs droits sont conservés.
-- La nouvelle pièce physique est un concept distinct de l'ancien objet budgétaire.
-- Dépendances lues en base le 29/11/2026 : affaires, affaire_roles, employes,
-- devis/version_precedente_id, devis_lignes/source_ligne_id, devis_heures,
-- devis_lignes_libres, devis_postes_ref, affaire_documents, metiers, user_roles.
-- Métiers atelier : 1 Menuiserie, 2 Métallerie, 3 Peinture, 4 Numérique,
-- 5 Tapisserie, 9 Impression UV ; exclusions 6 Machiniste, 7 Logistique, 8 BE.

-- 1. Périmètre bureau : rôle responsable_projet = chef de projet du chantier.
-- Les comptes écran / atelier métier n'ouvrent pas le bureau par un droit ancien.
CREATE FUNCTION public.fabrication_droit(_affaire_id uuid, _action text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
 SELECT auth.uid() IS NOT NULL
 AND auth.jwt()->>'client_id' IS NULL
 AND NOT EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id=auth.uid() AND u.role='ecran_atelier')
 AND _action IN ('lire','modifier','heures','affichage','historique')
 AND EXISTS (SELECT 1 FROM public.affaires a WHERE a.id=_affaire_id)
 AND (
   public.has_role(auth.uid(),'admin'::public.app_role)
   OR (
     NOT EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id=auth.uid()
       AND u.role IN ('ecran_atelier','atelier_metier'))
     AND (_action IN ('affichage','historique') OR NOT public.has_role(auth.uid(),'atelier_chef'::public.app_role))
     AND (
       -- BE : le droit fabrication existant demeure requis.
       (public.has_role(auth.uid(),'bureau_etude'::public.app_role)
         AND public.user_has_cap('section.fabrication'))
       OR EXISTS (SELECT 1 FROM public.affaire_roles r
         JOIN public.employes e ON e.id=r.employe_id
         WHERE r.affaire_id=_affaire_id AND r.role='responsable_projet'
         AND e.profile_id=auth.uid() AND e.actif
         AND public.user_has_cap('section.affaires'))
       OR (_action IN ('lire','heures','historique') AND EXISTS (
         SELECT 1 FROM public.affaire_roles r JOIN public.employes e ON e.id=r.employe_id
         WHERE r.affaire_id=_affaire_id AND r.role='charge_affaires'
           AND e.profile_id=auth.uid() AND e.actif
           AND public.user_has_cap('section.affaires')))
       OR (_action IN ('lire','historique')
         AND public.has_role(auth.uid(),'commercial'::public.app_role)
         AND public.user_has_cap('section.affaires')
         AND (public.user_cap_scope('section.affaires')='all' OR EXISTS (
           SELECT 1 FROM public.affaire_roles r JOIN public.employes e ON e.id=r.employe_id
           WHERE r.affaire_id=_affaire_id AND e.profile_id=auth.uid() AND e.actif)))
       OR (_action IN ('affichage','historique')
         AND public.has_role(auth.uid(),'atelier_chef'::public.app_role)
         AND public.user_has_cap('section.fabrication'))
     )
   )
 );
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_droit(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_droit(uuid,text) TO authenticated, service_role;

CREATE FUNCTION public.fabrication_assert(_affaire_id uuid, _action text)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
 IF auth.uid() IS NULL THEN
   RAISE EXCEPTION 'Fabrication : utilisateur connecté requis' USING ERRCODE='42501';
 END IF;
 IF NOT public.fabrication_droit(_affaire_id,_action) THEN
   RAISE EXCEPTION 'Fabrication : accès refusé pour ce chantier' USING ERRCODE='42501';
 END IF;
 IF _action IN ('modifier','affichage') AND EXISTS (
   SELECT 1 FROM public.affaires WHERE id=_affaire_id AND archived_at IS NOT NULL
 ) THEN RAISE EXCEPTION 'Chantier archivé : modification impossible'; END IF;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_assert(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_assert(uuid,text) TO authenticated, service_role;

-- 2. Pièces physiques, groupes et traçabilité des sources ; aucune colonne monétaire.
CREATE TABLE public.fabrication_pieces (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 affaire_id uuid NOT NULL REFERENCES public.affaires(id),
 groupe_id uuid REFERENCES public.fabrication_pieces(id),
 devis_ligne_id uuid REFERENCES public.devis_lignes(id),
 devis_famille_id uuid REFERENCES public.devis(id),
 source_cle uuid,
 code text,
 nom text NOT NULL CHECK (length(btrim(nom)) BETWEEN 1 AND 250),
 quantite numeric(12,3) NOT NULL DEFAULT 1 CHECK (quantite>0),
 est_groupe boolean NOT NULL DEFAULT false,
 emplacement text CHECK (length(emplacement)<=500),
 dimensions text CHECK (length(dimensions)<=500),
 finition text CHECK (length(finition)<=500),
 note_atelier text CHECK (length(note_atelier)<=3000),
 lien_3d text CHECK (lien_3d IS NULL OR (length(lien_3d)<=2048 AND lien_3d ~ '^https://')),
 ordre numeric NOT NULL DEFAULT 0,
 version_liste integer NOT NULL DEFAULT 1,
 cree_le timestamptz NOT NULL DEFAULT now(),
 cree_par uuid NOT NULL,
 modifie_le timestamptz NOT NULL DEFAULT now(),
 supprime_le timestamptz,
 supprime_par uuid,
 suppression_id uuid,
 CHECK (code IS NULL OR length(btrim(code)) BETWEEN 1 AND 80),
 CHECK (NOT est_groupe OR groupe_id IS NULL)
);
GRANT SELECT ON public.fabrication_pieces TO authenticated;
GRANT ALL ON public.fabrication_pieces TO service_role;
ALTER TABLE public.fabrication_pieces ENABLE ROW LEVEL SECURITY;
CREATE POLICY fabrication_pieces_lire ON public.fabrication_pieces FOR SELECT TO authenticated
 USING (affaire_id IN (SELECT a.id FROM public.affaires a WHERE public.fabrication_droit(a.id,'lire')));
-- Pas de policy ni GRANT INSERT/UPDATE/DELETE aux utilisateurs : RPC seulement.
CREATE INDEX fabrication_pieces_affaire_ordre ON public.fabrication_pieces(affaire_id,ordre,id);
CREATE INDEX fabrication_pieces_groupe ON public.fabrication_pieces(groupe_id);
CREATE INDEX fabrication_pieces_ligne ON public.fabrication_pieces(devis_ligne_id);
CREATE INDEX fabrication_pieces_famille ON public.fabrication_pieces(devis_famille_id);
CREATE INDEX fabrication_pieces_auteur ON public.fabrication_pieces(cree_par);
CREATE INDEX fabrication_pieces_supprime_par ON public.fabrication_pieces(supprime_par);
CREATE UNIQUE INDEX fabrication_pieces_code_actif ON public.fabrication_pieces(affaire_id,lower(code))
 WHERE code IS NOT NULL AND supprime_le IS NULL AND NOT est_groupe;
-- Source conservée même après suppression : une reprise n'annule pas une suppression humaine.
CREATE UNIQUE INDEX fabrication_pieces_source ON public.fabrication_pieces(affaire_id,devis_famille_id,source_cle)
 WHERE groupe_id IS NULL AND source_cle IS NOT NULL;

CREATE TABLE public.fabrication_piece_metiers (
 piece_id uuid NOT NULL REFERENCES public.fabrication_pieces(id),
 metier_id integer NOT NULL REFERENCES public.metiers(id) CHECK (metier_id IN (1,2,3,4,5,9)),
 actif boolean NOT NULL DEFAULT true,
 ordre integer NOT NULL DEFAULT 0,
 statut text NOT NULL DEFAULT 'a_faire' CHECK (statut IN ('a_faire','termine')),
 validation_id uuid,
 termine_le timestamptz,
 termine_par uuid,
 termine_par_libelle text,
 PRIMARY KEY(piece_id,metier_id),
 CHECK ((statut='a_faire' AND validation_id IS NULL AND termine_le IS NULL
          AND termine_par IS NULL AND termine_par_libelle IS NULL)
     OR (statut='termine' AND validation_id IS NOT NULL AND termine_le IS NOT NULL
          AND termine_par IS NOT NULL AND termine_par_libelle IS NOT NULL))
);
GRANT SELECT ON public.fabrication_piece_metiers TO authenticated;
GRANT ALL ON public.fabrication_piece_metiers TO service_role;
ALTER TABLE public.fabrication_piece_metiers ENABLE ROW LEVEL SECURITY;
CREATE POLICY fabrication_piece_metiers_lire ON public.fabrication_piece_metiers FOR SELECT TO authenticated
 USING (piece_id IN (SELECT p.id FROM public.fabrication_pieces p));
CREATE INDEX fabrication_piece_metiers_metier ON public.fabrication_piece_metiers(metier_id,piece_id);
CREATE INDEX fabrication_piece_metiers_auteur ON public.fabrication_piece_metiers(termine_par);

-- Les heures sont physiquement séparées, y compris pour les objets hors devis.
CREATE TABLE public.fabrication_piece_heures (
 piece_id uuid NOT NULL REFERENCES public.fabrication_pieces(id),
 metier_id integer NOT NULL REFERENCES public.metiers(id) CHECK (metier_id IN (1,2,3,4,5,9)),
 heures_unite numeric(14,6) NOT NULL DEFAULT 0 CHECK (heures_unite>=0),
 origine text NOT NULL CHECK (origine IN ('devis','manuel')),
 modifie_le timestamptz NOT NULL DEFAULT now(),
 modifie_par uuid NOT NULL,
 PRIMARY KEY(piece_id,metier_id)
);
GRANT SELECT ON public.fabrication_piece_heures TO authenticated;
GRANT ALL ON public.fabrication_piece_heures TO service_role;
ALTER TABLE public.fabrication_piece_heures ENABLE ROW LEVEL SECURITY;
CREATE POLICY fabrication_piece_heures_lire ON public.fabrication_piece_heures FOR SELECT TO authenticated
 USING (piece_id IN (SELECT p.id FROM public.fabrication_pieces p
   WHERE public.fabrication_droit(p.affaire_id,'heures')));
CREATE INDEX fabrication_piece_heures_metier ON public.fabrication_piece_heures(metier_id,piece_id);
CREATE INDEX fabrication_piece_heures_auteur ON public.fabrication_piece_heures(modifie_par);

CREATE TABLE public.fabrication_journal (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 affaire_id uuid NOT NULL REFERENCES public.affaires(id),
 piece_id uuid REFERENCES public.fabrication_pieces(id),
 metier_id integer REFERENCES public.metiers(id),
 evenement text NOT NULL CHECK (evenement IN ('cree','modifie','duplique','supprime','suppression_annulee',
   'eclate','regroupe','metiers','termine','annule','rouvert','document','photo','signalement','traite','affichage','reprise_erreur')),
 acteur_id uuid CHECK (acteur_id IS NOT NULL OR evenement='reprise_erreur'),
 acteur_libelle text NOT NULL,
 survenu_le timestamptz NOT NULL DEFAULT clock_timestamp(),
 cible_evenement_id uuid REFERENCES public.fabrication_journal(id),
 motif text CHECK (length(motif)<=3000),
 -- Pas de payload libre : aucun prix/heure/coordonnée ne peut être ajouté par une API écran.
 code_piece text,
 nom_piece text,
 reference_document uuid REFERENCES public.affaire_documents(id),
 reference_operation uuid
);
GRANT SELECT ON public.fabrication_journal TO authenticated;
GRANT ALL ON public.fabrication_journal TO service_role;
ALTER TABLE public.fabrication_journal ENABLE ROW LEVEL SECURITY;
CREATE POLICY fabrication_journal_lire ON public.fabrication_journal FOR SELECT TO authenticated
 USING (affaire_id IN (SELECT a.id FROM public.affaires a WHERE public.fabrication_droit(a.id,'historique')));
CREATE INDEX fabrication_journal_affaire_date ON public.fabrication_journal(affaire_id,survenu_le DESC,id DESC);
CREATE INDEX fabrication_journal_piece_date ON public.fabrication_journal(piece_id,survenu_le DESC,id DESC);
CREATE INDEX fabrication_journal_metier_date ON public.fabrication_journal(metier_id,survenu_le DESC,id DESC);
CREATE INDEX fabrication_journal_acteur ON public.fabrication_journal(acteur_id);
CREATE INDEX fabrication_journal_cible ON public.fabrication_journal(cible_evenement_id);
CREATE INDEX fabrication_journal_document ON public.fabrication_journal(reference_document);

CREATE TABLE public.fabrication_signalements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 affaire_id uuid NOT NULL REFERENCES public.affaires(id),
 piece_id uuid NOT NULL REFERENCES public.fabrication_pieces(id),
 motif text NOT NULL CHECK (motif IN ('plan_manquant_illisible','cote_a_verifier','matiere_manquante','piece_a_refaire')),
 note text CHECK (length(note)<=3000),
 cree_le timestamptz NOT NULL DEFAULT now(),
 cree_par uuid NOT NULL,
 traite_le timestamptz,
 traite_par uuid,
 reponse text CHECK (length(reponse)<=3000)
);
GRANT SELECT ON public.fabrication_signalements TO authenticated;
GRANT ALL ON public.fabrication_signalements TO service_role;
ALTER TABLE public.fabrication_signalements ENABLE ROW LEVEL SECURITY;
CREATE POLICY fabrication_signalements_lire ON public.fabrication_signalements FOR SELECT TO authenticated
 USING (affaire_id IN (SELECT a.id FROM public.affaires a WHERE public.fabrication_droit(a.id,'lire')));
CREATE INDEX fabrication_signalements_affaire ON public.fabrication_signalements(affaire_id,cree_le DESC);
CREATE INDEX fabrication_signalements_piece ON public.fabrication_signalements(piece_id);
CREATE INDEX fabrication_signalements_auteur ON public.fabrication_signalements(cree_par);
CREATE INDEX fabrication_signalements_traiteur ON public.fabrication_signalements(traite_par);

-- Les fichiers restent dans affaire_documents / stockage privé existant.
-- Cette relation porte uniquement leur sélection TECHNIQUE pour la fabrication.
CREATE TABLE public.fabrication_documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 affaire_id uuid NOT NULL REFERENCES public.affaires(id),
 piece_id uuid REFERENCES public.fabrication_pieces(id),
 document_id uuid NOT NULL REFERENCES public.affaire_documents(id),
 usage text NOT NULL CHECK (usage IN ('plan','photo','document','3d')),
 cree_le timestamptz NOT NULL DEFAULT now(),
 cree_par uuid NOT NULL,
 retire_le timestamptz,
 retire_par uuid
);
GRANT SELECT ON public.fabrication_documents TO authenticated;
GRANT ALL ON public.fabrication_documents TO service_role;
ALTER TABLE public.fabrication_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY fabrication_documents_lire ON public.fabrication_documents FOR SELECT TO authenticated
 USING (affaire_id IN (SELECT a.id FROM public.affaires a WHERE public.fabrication_droit(a.id,'lire')));
CREATE INDEX fabrication_documents_affaire ON public.fabrication_documents(affaire_id);
CREATE INDEX fabrication_documents_piece ON public.fabrication_documents(piece_id);
CREATE INDEX fabrication_documents_document ON public.fabrication_documents(document_id);
CREATE INDEX fabrication_documents_auteur ON public.fabrication_documents(cree_par);
CREATE INDEX fabrication_documents_retire_par ON public.fabrication_documents(retire_par);
CREATE UNIQUE INDEX fabrication_documents_lien_actif ON public.fabrication_documents
 (affaire_id,coalesce(piece_id,'00000000-0000-0000-0000-000000000000'::uuid),document_id,usage)
 WHERE retire_le IS NULL;

-- Visibilité : aucun retrait lié à une date ; une décision manuelle est prioritaire.
CREATE TABLE public.fabrication_affichages (
 affaire_id uuid PRIMARY KEY REFERENCES public.affaires(id),
 affiche boolean NOT NULL DEFAULT false,
 choix_manuel boolean NOT NULL DEFAULT false,
 modifie_le timestamptz NOT NULL DEFAULT now(),
 modifie_par uuid NOT NULL
);
GRANT SELECT ON public.fabrication_affichages TO authenticated;
GRANT ALL ON public.fabrication_affichages TO service_role;
ALTER TABLE public.fabrication_affichages ENABLE ROW LEVEL SECURITY;
CREATE POLICY fabrication_affichages_lire ON public.fabrication_affichages FOR SELECT TO authenticated
 USING (affaire_id IN (SELECT a.id FROM public.affaires a
   WHERE public.fabrication_droit(a.id,'lire') OR public.fabrication_droit(a.id,'affichage')));
CREATE INDEX fabrication_affichages_auteur ON public.fabrication_affichages(modifie_par);

-- 3. Garde-fous non exposés : journal append-only, liens inter-affaires refusés.
CREATE FUNCTION public.fabrication_journal_immuable()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $fn$
BEGIN
 RAISE EXCEPTION 'Journal fabrication immuable : ajoutez un événement correctif';
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_journal_immuable() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fabrication_journal_sans_effacement BEFORE UPDATE OR DELETE
 ON public.fabrication_journal FOR EACH ROW EXECUTE FUNCTION public.fabrication_journal_immuable();
CREATE TRIGGER fabrication_journal_sans_truncate BEFORE TRUNCATE
 ON public.fabrication_journal FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_journal_immuable();

CREATE FUNCTION public.fabrication_liens_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.fabrication_pieces; d_affaire uuid; d_type public.devis_ligne_type;
BEGIN
 IF TG_TABLE_NAME='fabrication_pieces' THEN
   IF NEW.groupe_id IS NOT NULL THEN
     SELECT * INTO p FROM public.fabrication_pieces WHERE id=NEW.groupe_id;
     IF p.id IS NULL OR p.affaire_id<>NEW.affaire_id OR NOT p.est_groupe OR NEW.groupe_id=NEW.id THEN
       RAISE EXCEPTION 'Groupe incompatible avec cette pièce'; END IF;
   END IF;
   IF NEW.devis_ligne_id IS NOT NULL THEN
     SELECT d.affaire_id,l.type INTO d_affaire,d_type FROM public.devis_lignes l
       JOIN public.devis d ON d.id=l.devis_id WHERE l.id=NEW.devis_ligne_id;
     IF d_affaire IS DISTINCT FROM NEW.affaire_id OR d_type IS DISTINCT FROM 'objet'::public.devis_ligne_type THEN
       RAISE EXCEPTION 'La source doit être une ligne objet du même chantier'; END IF;
   END IF;
   IF TG_OP='UPDATE' THEN NEW.modifie_le:=clock_timestamp(); NEW.version_liste:=OLD.version_liste+1; END IF;
 ELSE
   IF NEW.piece_id IS NOT NULL THEN
     SELECT * INTO p FROM public.fabrication_pieces WHERE id=NEW.piece_id;
     IF p.id IS NULL OR p.affaire_id<>NEW.affaire_id THEN
       RAISE EXCEPTION 'Pièce appartenant à un autre chantier'; END IF;
   END IF;
   IF TG_TABLE_NAME='fabrication_documents' THEN
     SELECT affaire_id INTO d_affaire FROM public.affaire_documents WHERE id=NEW.document_id AND deleted_at IS NULL;
     IF d_affaire IS DISTINCT FROM NEW.affaire_id THEN
       RAISE EXCEPTION 'Document absent ou appartenant à un autre chantier'; END IF;
   END IF;
 END IF;
 RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_liens_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fabrication_pieces_liens BEFORE INSERT OR UPDATE ON public.fabrication_pieces
 FOR EACH ROW EXECUTE FUNCTION public.fabrication_liens_guard();
CREATE TRIGGER fabrication_documents_liens BEFORE INSERT OR UPDATE ON public.fabrication_documents
 FOR EACH ROW EXECUTE FUNCTION public.fabrication_liens_guard();
CREATE TRIGGER fabrication_signalements_liens BEFORE INSERT OR UPDATE ON public.fabrication_signalements
 FOR EACH ROW EXECUTE FUNCTION public.fabrication_liens_guard();

CREATE FUNCTION public.fabrication_acteur_interne()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT coalesce((SELECT nullif(btrim(e.prenom||' '||e.nom),'') FROM public.employes e
     WHERE e.profile_id=auth.uid() AND e.actif ORDER BY e.created_at,e.id LIMIT 1),
   (SELECT nullif(p.full_name,'') FROM public.profiles p WHERE p.id=auth.uid()),'Utilisateur');
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_acteur_interne() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.fabrication_journaliser_interne(_affaire uuid,_piece uuid,_metier integer,
 _evenement text,_motif text DEFAULT NULL,_operation uuid DEFAULT NULL,_cible uuid DEFAULT NULL,_document uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_id uuid; p public.fabrication_pieces;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Fabrication : utilisateur connecté requis' USING ERRCODE='42501'; END IF;
 IF _piece IS NOT NULL THEN SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece; END IF;
 INSERT INTO public.fabrication_journal(affaire_id,piece_id,metier_id,evenement,acteur_id,acteur_libelle,
   motif,code_piece,nom_piece,reference_operation,cible_evenement_id,reference_document)
 VALUES(_affaire,_piece,_metier,_evenement,auth.uid(),public.fabrication_acteur_interne(),
   _motif,p.code,p.nom,_operation,_cible,_document) RETURNING id INTO v_id;
 RETURN v_id;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_journaliser_interne(uuid,uuid,integer,text,text,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;

-- 4. Sources : dernier devis signé/validé de CHAQUE filiation, pas un devis par affaire.
-- Aucun emprunt à pipeline_indicateurs : ses suppléments sont volontairement exclus.
CREATE FUNCTION public.fabrication_famille_interne(_devis uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v uuid:=_devis; ancien uuid; a uuid; a2 uuid; vus uuid[]:=ARRAY[]::uuid[];
BEGIN
 SELECT affaire_id INTO a FROM public.devis WHERE id=v;
 LOOP
   IF v=ANY(vus) OR cardinality(vus)>=100 THEN RAISE EXCEPTION 'Filiation des devis incohérente'; END IF;
   vus:=array_append(vus,v);
   SELECT version_precedente_id INTO ancien FROM public.devis WHERE id=v;
   IF ancien IS NULL THEN RETURN v; END IF;
   SELECT affaire_id INTO a2 FROM public.devis WHERE id=ancien;
   IF a2 IS DISTINCT FROM a THEN RAISE EXCEPTION 'Filiation entre deux chantiers refusée'; END IF;
   v:=ancien;
 END LOOP;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_famille_interne(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.fabrication_source_interne(_ligne uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v uuid:=_ligne; precedent uuid; d uuid; d2 uuid; ver integer; ver2 integer; vus uuid[]:=ARRAY[]::uuid[];
BEGIN
 LOOP
   IF v=ANY(vus) OR cardinality(vus)>=100 THEN RAISE EXCEPTION 'Filiation des objets incohérente'; END IF;
   vus:=array_append(vus,v);
   SELECT l.source_ligne_id,l.devis_id,q.version INTO precedent,d,ver FROM public.devis_lignes l
      JOIN public.devis q ON q.id=l.devis_id WHERE l.id=v;
   IF precedent IS NULL THEN RETURN v; END IF;
   SELECT l.devis_id,q.version INTO d2,ver2 FROM public.devis_lignes l JOIN public.devis q ON q.id=l.devis_id WHERE l.id=precedent;
   -- Une copie de catalogue / un duplicata de la même révision reste un nouvel objet.
   IF d2 IS NULL OR d2=d OR ver2>=ver OR public.fabrication_famille_interne(d2)<>public.fabrication_famille_interne(d) THEN RETURN v; END IF;
   v:=precedent;
 END LOOP;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_source_interne(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.fabrication_sources_interne(_affaire uuid)
RETURNS TABLE(ligne_id uuid,devis_id uuid,famille_id uuid,source_cle uuid,nom text,quantite numeric,
 dimensions text,finition text,ordre numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 WITH RECURSIVE eligibles AS (
   SELECT d.id,d.version,d.created_at,d.pennylane_options_retenues,
     public.fabrication_famille_interne(d.id) famille
   FROM public.devis d WHERE d.affaire_id=_affaire AND d.redige_dans_staffing
     AND NOT d.est_modele AND NOT d.archive AND d.supprime_le IS NULL
     AND d.statut_redaction IN ('valide','signe')
 ), retenus AS (
   SELECT DISTINCT ON (famille) * FROM eligibles ORDER BY famille,version DESC,created_at DESC,id DESC
 ), arbre AS (
   SELECT l.*,r.famille,r.pennylane_options_retenues,ARRAY[l.id] chemin
   FROM public.devis_lignes l JOIN retenus r ON r.id=l.devis_id
   WHERE l.parent_id IS NULL AND l.supprime_le IS NULL
     AND (l.type<>'option' OR l.option_incluse OR l.id=ANY(coalesce(r.pennylane_options_retenues,ARRAY[]::uuid[])))
   UNION ALL
   SELECT l.*,a.famille,a.pennylane_options_retenues,a.chemin||l.id FROM public.devis_lignes l JOIN arbre a ON l.parent_id=a.id
   WHERE l.devis_id=a.devis_id AND l.supprime_le IS NULL AND NOT l.id=ANY(a.chemin) AND cardinality(a.chemin)<100
     AND (l.type<>'option' OR l.option_incluse OR l.id=ANY(coalesce(a.pennylane_options_retenues,ARRAY[]::uuid[])))
 )
 SELECT a.id,a.devis_id,a.famille,public.fabrication_source_interne(a.id),
   coalesce(nullif(btrim(a.libelle),''),'Objet'),a.quantite,
   concat_ws(' × ',nullif(a.longueur_mm,0)::text,nullif(a.largeur_mm,0)::text,nullif(a.hauteur_mm,0)::text),a.finition,a.ordre
 FROM arbre a WHERE a.type='objet' AND a.quantite>0;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_sources_interne(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.fabrication_heures_source_interne(_ligne uuid)
RETURNS TABLE(metier_id integer,heures_unite numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
 SELECT z.metier_id,sum(z.h) FROM (
   SELECT p.metier_id,h.heures/(CASE WHEN h.par_unite THEN 1 ELSE l.quantite END) h
   FROM public.devis_heures h JOIN public.devis_lignes l ON l.id=h.ligne_id
   JOIN public.devis_postes_ref p ON p.id=h.poste_id
   WHERE h.ligne_id=_ligne AND h.supprime_le IS NULL AND l.quantite>0
   UNION ALL
   SELECT p.metier_id,f.heures_info/(CASE WHEN f.par_unite THEN 1 ELSE l.quantite END)
   FROM public.devis_lignes_libres f JOIN public.devis_lignes l ON l.id=f.ligne_id
   JOIN public.devis_postes_ref p ON p.id=f.poste_info_id
   WHERE f.ligne_id=_ligne AND f.supprime_le IS NULL AND l.quantite>0 AND f.heures_info>0
 ) z WHERE z.metier_id IN (1,2,3,4,5,9) AND z.h>0 GROUP BY z.metier_id;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_heures_source_interne(uuid) FROM PUBLIC, anon, authenticated;

-- Reprise additive seulement : les objets déjà présents et leurs heures ne sont pas réécrits.
-- Une nouvelle révision correspondant à une source connue est signalée pour revue humaine.
CREATE FUNCTION public.fabrication_reprendre_interne(_affaire uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE s record; h record; v uuid; n integer:=0;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Fabrication : utilisateur connecté requis' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||_affaire::text,0));
 IF NOT EXISTS (SELECT 1 FROM public.affaires WHERE id=_affaire AND phase='signe' AND archived_at IS NULL) THEN RETURN 0; END IF;
 FOR s IN SELECT * FROM public.fabrication_sources_interne(_affaire) ORDER BY devis_id,ordre,ligne_id LOOP
   v:=NULL;
   INSERT INTO public.fabrication_pieces(affaire_id,devis_ligne_id,devis_famille_id,source_cle,nom,quantite,dimensions,finition,ordre,cree_par)
   VALUES(_affaire,s.ligne_id,s.famille_id,s.source_cle,s.nom,s.quantite,s.dimensions,s.finition,s.ordre,auth.uid())
   ON CONFLICT DO NOTHING RETURNING id INTO v;
   IF v IS NOT NULL THEN
     FOR h IN SELECT * FROM public.fabrication_heures_source_interne(s.ligne_id) LOOP
       INSERT INTO public.fabrication_piece_metiers(piece_id,metier_id,ordre) VALUES(v,h.metier_id,h.metier_id);
       INSERT INTO public.fabrication_piece_heures(piece_id,metier_id,heures_unite,origine,modifie_par)
         VALUES(v,h.metier_id,h.heures_unite,'devis',auth.uid());
     END LOOP;
     PERFORM public.fabrication_journaliser_interne(_affaire,v,NULL,'cree'); n:=n+1;
   END IF;
 END LOOP;
 IF EXISTS (SELECT 1 FROM public.fabrication_pieces p JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id
     WHERE p.affaire_id=_affaire AND p.supprime_le IS NULL AND NOT p.est_groupe AND m.actif) THEN
   INSERT INTO public.fabrication_affichages(affaire_id,affiche,modifie_par) VALUES(_affaire,true,auth.uid())
     ON CONFLICT (affaire_id) DO UPDATE SET affiche=true,modifie_le=clock_timestamp(),modifie_par=auth.uid()
       WHERE NOT fabrication_affichages.choix_manuel AND NOT fabrication_affichages.affiche;
 END IF;
 RETURN n;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_reprendre_interne(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.fabrication_reprendre_devis(_affaire uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE n integer;
BEGIN
 PERFORM public.fabrication_assert(_affaire,'modifier');
 n:=public.fabrication_reprendre_interne(_affaire);
 RETURN jsonb_build_object('ajoutes',n);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_reprendre_devis(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_reprendre_devis(uuid) TO authenticated;

-- Triggers nouveaux, sans redéfinition des fonctions de signature existantes.
CREATE FUNCTION public.fabrication_signature_sync()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_affaire uuid; v_reprendre boolean:=false; v_code text;
BEGIN
 -- Tout le corps est protégé ; le traitement fabrication ne bloque jamais l'origine.
 IF TG_TABLE_NAME='affaires' THEN
   v_affaire:=NEW.id;
   v_reprendre:=NEW.phase='signe' AND (TG_OP='INSERT' OR OLD.phase IS DISTINCT FROM NEW.phase);
 ELSE
   v_affaire:=NEW.affaire_id;
   v_reprendre:=NEW.redige_dans_staffing AND NOT NEW.est_modele AND NEW.supprime_le IS NULL
     AND NEW.statut_redaction IN ('valide','signe')
     AND (TG_OP='INSERT' OR OLD.statut_redaction IS DISTINCT FROM NEW.statut_redaction);
 END IF;
 IF v_reprendre THEN
   IF auth.uid() IS NULL THEN
     INSERT INTO public.fabrication_journal(affaire_id,evenement,acteur_id,acteur_libelle,motif)
     VALUES(v_affaire,'reprise_erreur',NULL,'Système','Reprise à faire à la main : aucun utilisateur identifié');
   ELSE
     PERFORM public.fabrication_reprendre_interne(v_affaire);
   END IF;
 END IF;
 RETURN NEW;
EXCEPTION WHEN others THEN
 -- La sous-transaction précédente est annulée : aucune reprise partielle.
 v_code:=SQLSTATE;
 BEGIN
   INSERT INTO public.fabrication_journal(affaire_id,evenement,acteur_id,acteur_libelle,motif)
   VALUES(v_affaire,'reprise_erreur',auth.uid(),'Système',
     'Reprise à faire à la main : échec fabrication (SQLSTATE '||v_code||')');
 EXCEPTION WHEN others THEN
   -- Même une défaillance du journal ne doit pas bloquer signature/validation.
   NULL;
 END;
 RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_signature_sync() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fabrication_apres_signature_affaire AFTER INSERT OR UPDATE OF phase ON public.affaires
 FOR EACH ROW EXECUTE FUNCTION public.fabrication_signature_sync();
CREATE TRIGGER fabrication_apres_validation_devis AFTER INSERT OR UPDATE OF statut_redaction ON public.devis
 FOR EACH ROW EXECUTE FUNCTION public.fabrication_signature_sync();

-- 5. Édition rapide, métier/horaires manuels ; aucun prix.
CREATE FUNCTION public.fabrication_piece_enregistrer(_affaire uuid,_piece uuid,_version integer,_valeurs jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.fabrication_pieces; v_id uuid; c text;
BEGIN
 PERFORM public.fabrication_assert(_affaire,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||_affaire::text,0));
 IF _valeurs IS NULL OR jsonb_typeof(_valeurs)<>'object' THEN RAISE EXCEPTION 'Valeurs attendues'; END IF;
 FOR c IN SELECT jsonb_object_keys(_valeurs) LOOP
   IF c NOT IN ('nom','code','quantite','emplacement','dimensions','finition','note_atelier','lien_3d') THEN
     RAISE EXCEPTION 'Champ fabrication non autorisé : %',c; END IF;
 END LOOP;
 IF _piece IS NULL THEN
   INSERT INTO public.fabrication_pieces(affaire_id,nom,code,quantite,emplacement,dimensions,finition,note_atelier,lien_3d,cree_par)
   VALUES(_affaire,btrim(_valeurs->>'nom'),nullif(btrim(_valeurs->>'code'),''),coalesce((_valeurs->>'quantite')::numeric,1),
     _valeurs->>'emplacement',_valeurs->>'dimensions',_valeurs->>'finition',_valeurs->>'note_atelier',_valeurs->>'lien_3d',auth.uid()) RETURNING id INTO v_id;
   PERFORM public.fabrication_journaliser_interne(_affaire,v_id,NULL,'cree');
 ELSE
   SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece AND affaire_id=_affaire AND supprime_le IS NULL FOR UPDATE;
   IF p.id IS NULL THEN RAISE EXCEPTION 'Pièce introuvable'; END IF;
   IF _version IS DISTINCT FROM p.version_liste THEN RAISE EXCEPTION 'Pièce modifiée ailleurs : rechargez avant d''enregistrer'; END IF;
   IF _valeurs ? 'quantite' AND (p.devis_ligne_id IS NOT NULL OR p.est_groupe OR p.groupe_id IS NOT NULL) THEN
     RAISE EXCEPTION 'Quantité liée au devis ou aux repères : non modifiable ici'; END IF;
   UPDATE public.fabrication_pieces SET
     nom=CASE WHEN _valeurs ? 'nom' THEN btrim(_valeurs->>'nom') ELSE nom END,
     code=CASE WHEN _valeurs ? 'code' THEN nullif(btrim(_valeurs->>'code'),'') ELSE code END,
     quantite=CASE WHEN _valeurs ? 'quantite' THEN (_valeurs->>'quantite')::numeric ELSE quantite END,
     emplacement=CASE WHEN _valeurs ? 'emplacement' THEN _valeurs->>'emplacement' ELSE emplacement END,
     dimensions=CASE WHEN _valeurs ? 'dimensions' THEN _valeurs->>'dimensions' ELSE dimensions END,
     finition=CASE WHEN _valeurs ? 'finition' THEN _valeurs->>'finition' ELSE finition END,
     note_atelier=CASE WHEN _valeurs ? 'note_atelier' THEN _valeurs->>'note_atelier' ELSE note_atelier END,
     lien_3d=CASE WHEN _valeurs ? 'lien_3d' THEN _valeurs->>'lien_3d' ELSE lien_3d END WHERE id=p.id;
   v_id:=p.id; PERFORM public.fabrication_journaliser_interne(_affaire,v_id,NULL,'modifie');
 END IF;
 RETURN v_id;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_piece_enregistrer(uuid,uuid,integer,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_piece_enregistrer(uuid,uuid,integer,jsonb) TO authenticated;

CREATE FUNCTION public.fabrication_metiers_enregistrer(_piece uuid,_metiers integer[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.fabrication_pieces; m integer;
BEGIN
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM public.fabrication_assert(p.affaire_id,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece AND supprime_le IS NULL FOR UPDATE;
 IF p.id IS NULL THEN RAISE EXCEPTION 'Pièce introuvable'; END IF;
 IF p.est_groupe THEN RAISE EXCEPTION 'Modifiez les métiers des repères, pas le groupe'; END IF;
 IF _metiers IS NULL OR cardinality(_metiers)>6 OR EXISTS (SELECT 1 FROM unnest(_metiers) x WHERE x IS NULL OR x NOT IN (1,2,3,4,5,9)) THEN
   RAISE EXCEPTION 'Métiers atelier attendus'; END IF;
 -- Ne pas masquer une validation par un clic de métier : rouvrir d'abord avec motif.
 IF EXISTS (SELECT 1 FROM public.fabrication_piece_metiers WHERE piece_id=p.id AND statut='termine'
     AND NOT metier_id=ANY(_metiers)) THEN RAISE EXCEPTION 'Métier déjà terminé : rouvrir avant de le retirer'; END IF;
 UPDATE public.fabrication_piece_metiers SET actif=(metier_id=ANY(_metiers)) WHERE piece_id=p.id;
 FOREACH m IN ARRAY _metiers LOOP
   INSERT INTO public.fabrication_piece_metiers(piece_id,metier_id,actif,ordre) VALUES(p.id,m,true,m)
   ON CONFLICT(piece_id,metier_id) DO UPDATE SET actif=true;
 END LOOP;
 PERFORM public.fabrication_journaliser_interne(p.affaire_id,p.id,NULL,'metiers');
 -- Activer automatiquement uniquement si aucune décision manuelle n'a été prise.
 IF cardinality(_metiers)>0 AND EXISTS(SELECT 1 FROM public.affaires WHERE id=p.affaire_id AND phase='signe') THEN
   INSERT INTO public.fabrication_affichages(affaire_id,affiche,modifie_par) VALUES(p.affaire_id,true,auth.uid())
     ON CONFLICT(affaire_id) DO UPDATE SET affiche=true,modifie_par=auth.uid(),modifie_le=clock_timestamp()
     WHERE NOT fabrication_affichages.choix_manuel AND NOT fabrication_affichages.affiche;
 END IF;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_metiers_enregistrer(uuid,integer[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_metiers_enregistrer(uuid,integer[]) TO authenticated;

CREATE FUNCTION public.fabrication_heures_enregistrer(_piece uuid,_metier integer,_heures_unite numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.fabrication_pieces;
BEGIN
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM public.fabrication_assert(p.affaire_id,'modifier');
 PERFORM public.fabrication_assert(p.affaire_id,'heures');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece AND supprime_le IS NULL FOR UPDATE;
 IF p.id IS NULL OR p.devis_ligne_id IS NOT NULL OR p.est_groupe THEN RAISE EXCEPTION 'Heures saisissables uniquement pour une pièce hors devis'; END IF;
 IF _heures_unite IS NULL OR _heures_unite<0 OR _metier IS NULL OR _metier NOT IN (1,2,3,4,5,9) THEN RAISE EXCEPTION 'Heures ou métier invalides'; END IF;
 INSERT INTO public.fabrication_piece_heures(piece_id,metier_id,heures_unite,origine,modifie_par)
 VALUES(p.id,_metier,_heures_unite,'manuel',auth.uid()) ON CONFLICT(piece_id,metier_id)
 DO UPDATE SET heures_unite=excluded.heures_unite,modifie_le=clock_timestamp(),modifie_par=auth.uid();
 PERFORM public.fabrication_journaliser_interne(p.affaire_id,p.id,_metier,'modifie','Heures manuelles modifiées');
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_heures_enregistrer(uuid,integer,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_heures_enregistrer(uuid,integer,numeric) TO authenticated;

-- 6. États : un verrou commun au chantier puis une ligne unique pièce × métier.
CREATE FUNCTION public.fabrication_terminer(_piece uuid,_metier integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.fabrication_pieces; m public.fabrication_piece_metiers; v uuid; lib text;
BEGIN
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM public.fabrication_assert(p.affaire_id,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece AND supprime_le IS NULL FOR UPDATE;
 IF p.id IS NULL OR p.est_groupe THEN RAISE EXCEPTION 'Validez une pièce active, pas un groupe'; END IF;
 SELECT * INTO m FROM public.fabrication_piece_metiers WHERE piece_id=p.id AND metier_id=_metier AND actif FOR UPDATE;
 IF m.piece_id IS NULL THEN RAISE EXCEPTION 'Métier non concerné'; END IF;
 IF m.statut='termine' THEN RETURN jsonb_build_object('deja_termine',true,'par',m.termine_par_libelle,'quand',m.termine_le,'validation_id',m.validation_id); END IF;
 v:=gen_random_uuid(); lib:=public.fabrication_acteur_interne();
 UPDATE public.fabrication_piece_metiers SET statut='termine',validation_id=v,termine_le=clock_timestamp(),
   termine_par=auth.uid(),termine_par_libelle=lib WHERE piece_id=p.id AND metier_id=_metier;
 PERFORM public.fabrication_journaliser_interne(p.affaire_id,p.id,_metier,'termine',NULL,v);
 RETURN jsonb_build_object('deja_termine',false,'par',lib,'validation_id',v,'annuler_secondes',6);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_terminer(uuid,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_terminer(uuid,integer) TO authenticated;

CREATE FUNCTION public.fabrication_rouvrir(_piece uuid,_metier integer,_validation uuid,_motif text,_annuler boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.fabrication_pieces; m public.fabrication_piece_metiers; cible uuid;
BEGIN
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM public.fabrication_assert(p.affaire_id,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 SELECT * INTO m FROM public.fabrication_piece_metiers WHERE piece_id=p.id AND metier_id=_metier FOR UPDATE;
 IF m.piece_id IS NULL OR m.statut<>'termine' OR m.validation_id IS DISTINCT FROM _validation THEN
   RAISE EXCEPTION 'Validation déjà changée : rechargez'; END IF;
 IF _annuler THEN
   IF m.termine_par<>auth.uid() OR clock_timestamp()>m.termine_le+interval '6 seconds' THEN
     RAISE EXCEPTION 'Annulation réservée à l''auteur dans les 6 secondes'; END IF;
 ELSE
   IF length(btrim(coalesce(_motif,''))) NOT BETWEEN 3 AND 3000 THEN RAISE EXCEPTION 'Motif de réouverture requis'; END IF;
 END IF;
 SELECT id INTO cible FROM public.fabrication_journal WHERE reference_operation=_validation AND evenement='termine' ORDER BY survenu_le DESC LIMIT 1;
 PERFORM public.fabrication_journaliser_interne(p.affaire_id,p.id,_metier,CASE WHEN _annuler THEN 'annule' ELSE 'rouvert' END,_motif,_validation,cible);
 UPDATE public.fabrication_piece_metiers SET statut='a_faire',validation_id=NULL,termine_le=NULL,
   termine_par=NULL,termine_par_libelle=NULL WHERE piece_id=p.id AND metier_id=_metier;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_rouvrir(uuid,integer,uuid,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_rouvrir(uuid,integer,uuid,text,boolean) TO authenticated;

-- 7. Éclatement : une liste revue, quantité exacte, aucun devis modifié.
CREATE FUNCTION public.fabrication_eclater(_piece uuid,_version integer,_reperes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.fabrication_pieces; r jsonb; v uuid; ids uuid[]:=ARRAY[]::uuid[]; op uuid:=gen_random_uuid();
BEGIN
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM public.fabrication_assert(p.affaire_id,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece AND supprime_le IS NULL FOR UPDATE;
 IF p.id IS NULL OR p.est_groupe OR p.groupe_id IS NOT NULL THEN RAISE EXCEPTION 'Objet non éclatable'; END IF;
 IF p.version_liste IS DISTINCT FROM _version THEN RAISE EXCEPTION 'Objet modifié ailleurs : rechargez'; END IF;
 IF _reperes IS NULL OR jsonb_typeof(_reperes)<>'array' THEN RAISE EXCEPTION 'Liste de repères attendue'; END IF;
 IF jsonb_array_length(_reperes)<1 OR jsonb_array_length(_reperes)>500 OR jsonb_array_length(_reperes)<>p.quantite THEN
   RAISE EXCEPTION 'Le nombre de repères doit être égal à la quantité entière de l''objet (maximum 500)'; END IF;
 IF EXISTS(SELECT 1 FROM public.fabrication_journal WHERE piece_id=p.id AND evenement='termine') THEN RAISE EXCEPTION 'Objet déjà validé : éclatement refusé'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(_reperes) x WHERE jsonb_typeof(x)<>'object'
   OR length(btrim(coalesce(x->>'code',''))) NOT BETWEEN 1 AND 80
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(x) k WHERE k NOT IN ('code','emplacement','dimensions'))) THEN RAISE EXCEPTION 'Repère invalide'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(_reperes) x GROUP BY lower(btrim(x->>'code')) HAVING count(*)>1) THEN RAISE EXCEPTION 'Codes repères en double'; END IF;
 UPDATE public.fabrication_pieces SET est_groupe=true WHERE id=p.id;
 FOR r IN SELECT value FROM jsonb_array_elements(_reperes) LOOP
   INSERT INTO public.fabrication_pieces(affaire_id,groupe_id,devis_ligne_id,devis_famille_id,source_cle,
      code,nom,quantite,emplacement,dimensions,finition,note_atelier,lien_3d,ordre,cree_par)
   VALUES(p.affaire_id,p.id,p.devis_ligne_id,p.devis_famille_id,p.source_cle,btrim(r->>'code'),p.nom,1,
     coalesce(r->>'emplacement',p.emplacement),coalesce(r->>'dimensions',p.dimensions),p.finition,p.note_atelier,p.lien_3d,
     p.ordre+(cardinality(ids)+1)::numeric/1000,auth.uid()) RETURNING id INTO v;
   INSERT INTO public.fabrication_piece_metiers(piece_id,metier_id,actif,ordre)
     SELECT v,metier_id,actif,ordre FROM public.fabrication_piece_metiers WHERE piece_id=p.id;
   INSERT INTO public.fabrication_piece_heures(piece_id,metier_id,heures_unite,origine,modifie_par)
     SELECT v,metier_id,heures_unite,origine,auth.uid() FROM public.fabrication_piece_heures WHERE piece_id=p.id;
   PERFORM public.fabrication_journaliser_interne(p.affaire_id,v,NULL,'cree',NULL,op); ids:=array_append(ids,v);
 END LOOP;
 PERFORM public.fabrication_journaliser_interne(p.affaire_id,p.id,NULL,'eclate',NULL,op);
 RETURN jsonb_build_object('groupe_id',p.id,'pieces',ids);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_eclater(uuid,integer,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_eclater(uuid,integer,jsonb) TO authenticated;

CREATE FUNCTION public.fabrication_regrouper(_groupe uuid,_version integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.fabrication_pieces; v uuid; op uuid:=gen_random_uuid();
BEGIN
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_groupe;
 PERFORM public.fabrication_assert(p.affaire_id,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_groupe AND supprime_le IS NULL FOR UPDATE;
 IF p.id IS NULL OR NOT p.est_groupe OR p.version_liste IS DISTINCT FROM _version THEN RAISE EXCEPTION 'Groupe changé ou introuvable'; END IF;
 IF EXISTS(SELECT 1 FROM public.fabrication_journal j JOIN public.fabrication_pieces c ON c.id=j.piece_id
   WHERE (c.id=p.id OR c.groupe_id=p.id) AND j.evenement='termine') THEN RAISE EXCEPTION 'Repère déjà validé : regroupement refusé'; END IF;
 IF (SELECT coalesce(sum(quantite),0) FROM public.fabrication_pieces WHERE groupe_id=p.id AND supprime_le IS NULL)<>p.quantite THEN
   RAISE EXCEPTION 'Des repères ont été supprimés : regroupement refusé'; END IF;
 IF EXISTS(SELECT 1 FROM public.fabrication_pieces c WHERE c.groupe_id=p.id AND c.supprime_le IS NULL
   AND (SELECT array_agg(m.metier_id ORDER BY m.metier_id) FROM public.fabrication_piece_metiers m WHERE m.piece_id=c.id AND m.actif)
     IS DISTINCT FROM (SELECT array_agg(m.metier_id ORDER BY m.metier_id) FROM public.fabrication_piece_metiers m WHERE m.piece_id=p.id AND m.actif)) THEN
     RAISE EXCEPTION 'Métiers différents entre repères : harmonisez-les avant de regrouper'; END IF;
 -- Pour un groupe hors devis, conserver la somme exacte des heures manuelles.
 IF p.devis_ligne_id IS NULL THEN
   INSERT INTO public.fabrication_piece_heures(piece_id,metier_id,heures_unite,origine,modifie_par)
   SELECT p.id,h.metier_id,sum(h.heures_unite*c.quantite)/p.quantite,'manuel',auth.uid()
   FROM public.fabrication_pieces c JOIN public.fabrication_piece_heures h ON h.piece_id=c.id
   WHERE c.groupe_id=p.id AND c.supprime_le IS NULL GROUP BY h.metier_id
   ON CONFLICT(piece_id,metier_id) DO UPDATE SET heures_unite=excluded.heures_unite,modifie_par=auth.uid(),modifie_le=clock_timestamp();
 END IF;
 FOR v IN SELECT id FROM public.fabrication_pieces WHERE groupe_id=p.id AND supprime_le IS NULL LOOP
   UPDATE public.fabrication_pieces SET supprime_le=clock_timestamp(),supprime_par=auth.uid(),suppression_id=op WHERE id=v;
   PERFORM public.fabrication_journaliser_interne(p.affaire_id,v,NULL,'supprime','Regroupement',op);
 END LOOP;
 UPDATE public.fabrication_pieces SET est_groupe=false WHERE id=p.id;
 PERFORM public.fabrication_journaliser_interne(p.affaire_id,p.id,NULL,'regroupe',NULL,op);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_regrouper(uuid,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_regrouper(uuid,integer) TO authenticated;

CREATE FUNCTION public.fabrication_dupliquer(_piece uuid,_nom text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.fabrication_pieces; v uuid;
BEGIN
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM public.fabrication_assert(p.affaire_id,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece AND supprime_le IS NULL FOR UPDATE;
 IF p.id IS NULL OR p.est_groupe THEN RAISE EXCEPTION 'Dupliquez une pièce, pas le groupe'; END IF;
 -- Une duplication humaine est hors devis : pas de double consommation de la source.
 INSERT INTO public.fabrication_pieces(affaire_id,nom,quantite,emplacement,dimensions,finition,note_atelier,lien_3d,ordre,cree_par)
 VALUES(p.affaire_id,coalesce(nullif(btrim(_nom),''),p.nom||' — copie'),p.quantite,p.emplacement,p.dimensions,p.finition,p.note_atelier,p.lien_3d,p.ordre+0.0001,auth.uid()) RETURNING id INTO v;
 INSERT INTO public.fabrication_piece_metiers(piece_id,metier_id,actif,ordre)
   SELECT v,metier_id,actif,ordre FROM public.fabrication_piece_metiers WHERE piece_id=p.id;
 INSERT INTO public.fabrication_piece_heures(piece_id,metier_id,heures_unite,origine,modifie_par)
   SELECT v,metier_id,heures_unite,'manuel',auth.uid() FROM public.fabrication_piece_heures WHERE piece_id=p.id;
 PERFORM public.fabrication_journaliser_interne(p.affaire_id,v,NULL,'duplique'); RETURN v;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_dupliquer(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_dupliquer(uuid,text) TO authenticated;

CREATE FUNCTION public.fabrication_supprimer(_piece uuid,_confirmer_validations boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.fabrication_pieces; v uuid; op uuid:=gen_random_uuid(); horodatage timestamptz;
BEGIN
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM public.fabrication_assert(p.affaire_id,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece AND supprime_le IS NULL FOR UPDATE;
 IF p.id IS NULL THEN RAISE EXCEPTION 'Pièce déjà supprimée'; END IF;
 IF NOT coalesce(_confirmer_validations,false) AND EXISTS(SELECT 1 FROM public.fabrication_piece_metiers m
   JOIN public.fabrication_pieces c ON c.id=m.piece_id WHERE (c.id=p.id OR c.groupe_id=p.id) AND m.statut='termine') THEN
     RAISE EXCEPTION 'Des métiers sont déjà validés : confirmation explicite nécessaire'; END IF;
 horodatage:=clock_timestamp();
 FOR v IN SELECT id FROM public.fabrication_pieces WHERE (id=p.id OR groupe_id=p.id) AND supprime_le IS NULL LOOP
   UPDATE public.fabrication_pieces SET supprime_le=horodatage,supprime_par=auth.uid(),suppression_id=op WHERE id=v;
   PERFORM public.fabrication_journaliser_interne(p.affaire_id,v,NULL,'supprime',NULL,op);
 END LOOP;
 RETURN jsonb_build_object('suppression_id',op,'annuler_secondes',6);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_supprimer(uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_supprimer(uuid,boolean) TO authenticated;

CREATE FUNCTION public.fabrication_suppression_annuler(_piece uuid,_suppression uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.fabrication_pieces; v uuid;
BEGIN
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM public.fabrication_assert(p.affaire_id,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece FOR UPDATE;
 IF p.suppression_id IS DISTINCT FROM _suppression OR p.supprime_par IS DISTINCT FROM auth.uid()
   OR p.supprime_le IS NULL OR clock_timestamp()>p.supprime_le+interval '6 seconds' THEN
     RAISE EXCEPTION 'Annulation indisponible (6 secondes, même auteur, même suppression)'; END IF;
 FOR v IN SELECT id FROM public.fabrication_pieces WHERE affaire_id=p.affaire_id AND suppression_id=_suppression LOOP
   UPDATE public.fabrication_pieces SET supprime_le=NULL,supprime_par=NULL,suppression_id=NULL WHERE id=v;
   PERFORM public.fabrication_journaliser_interne(p.affaire_id,v,NULL,'suppression_annulee',NULL,_suppression);
 END LOOP;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_suppression_annuler(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_suppression_annuler(uuid,uuid) TO authenticated;

-- 8. Rattachement humain des documents techniques et signalements.
CREATE FUNCTION public.fabrication_document_rattacher(_affaire uuid,_piece uuid,_document uuid,_usage text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v uuid;
BEGIN
 PERFORM public.fabrication_assert(_affaire,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||_affaire::text,0));
 IF _piece IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.fabrication_pieces WHERE id=_piece AND affaire_id=_affaire AND supprime_le IS NULL) THEN RAISE EXCEPTION 'Pièce introuvable'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.affaire_documents WHERE id=_document AND affaire_id=_affaire AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Document du chantier introuvable'; END IF;
 INSERT INTO public.fabrication_documents(affaire_id,piece_id,document_id,usage,cree_par)
 VALUES(_affaire,_piece,_document,_usage,auth.uid()) ON CONFLICT DO NOTHING RETURNING id INTO v;
 IF v IS NULL THEN SELECT id INTO v FROM public.fabrication_documents WHERE affaire_id=_affaire
   AND piece_id IS NOT DISTINCT FROM _piece AND document_id=_document AND usage=_usage AND retire_le IS NULL;
 ELSE PERFORM public.fabrication_journaliser_interne(_affaire,_piece,NULL,CASE WHEN _usage='photo' THEN 'photo' ELSE 'document' END,NULL,NULL,NULL,_document); END IF;
 RETURN v;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_document_rattacher(uuid,uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_document_rattacher(uuid,uuid,uuid,text) TO authenticated;

CREATE FUNCTION public.fabrication_signalement_creer(_piece uuid,_motif text,_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE p public.fabrication_pieces; v uuid;
BEGIN
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM public.fabrication_assert(p.affaire_id,'modifier');
 IF p.supprime_le IS NOT NULL OR p.est_groupe THEN RAISE EXCEPTION 'Pièce non active'; END IF;
 INSERT INTO public.fabrication_signalements(affaire_id,piece_id,motif,note,cree_par)
 VALUES(p.affaire_id,p.id,_motif,_note,auth.uid()) RETURNING id INTO v;
 PERFORM public.fabrication_journaliser_interne(p.affaire_id,p.id,NULL,'signalement',_motif||coalesce(' : '||_note,''),v);
 RETURN v;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_signalement_creer(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_signalement_creer(uuid,text,text) TO authenticated;

CREATE FUNCTION public.fabrication_signalement_traiter(_signalement uuid,_reponse text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE s public.fabrication_signalements;
BEGIN
 SELECT * INTO s FROM public.fabrication_signalements WHERE id=_signalement;
 PERFORM public.fabrication_assert(s.affaire_id,'modifier');
 SELECT * INTO s FROM public.fabrication_signalements WHERE id=_signalement FOR UPDATE;
 IF s.id IS NULL THEN RAISE EXCEPTION 'Signalement introuvable'; END IF;
 IF s.traite_le IS NOT NULL THEN RETURN; END IF;
 UPDATE public.fabrication_signalements SET traite_le=clock_timestamp(),traite_par=auth.uid(),reponse=_reponse WHERE id=s.id;
 PERFORM public.fabrication_journaliser_interne(s.affaire_id,s.piece_id,NULL,'traite',_reponse,s.id);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_signalement_traiter(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_signalement_traiter(uuid,text) TO authenticated;

CREATE FUNCTION public.fabrication_affichage_enregistrer(_affaire uuid,_affiche boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.fabrication_assert(_affaire,'affichage');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||_affaire::text,0));
 IF _affiche IS NULL THEN RAISE EXCEPTION 'Choisir Affiché ou Masqué'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.affaires WHERE id=_affaire AND phase='signe') THEN RAISE EXCEPTION 'Chantier signé requis'; END IF;
 INSERT INTO public.fabrication_affichages(affaire_id,affiche,choix_manuel,modifie_par)
 VALUES(_affaire,_affiche,true,auth.uid()) ON CONFLICT(affaire_id) DO UPDATE
 SET affiche=_affiche,choix_manuel=true,modifie_le=clock_timestamp(),modifie_par=auth.uid();
 PERFORM public.fabrication_journaliser_interne(_affaire,NULL,NULL,'affichage',CASE WHEN _affiche THEN 'Affiché' ELSE 'Masqué' END);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_affichage_enregistrer(uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_affichage_enregistrer(uuid,boolean) TO authenticated;

-- 9. Lecteurs : projections explicites, pas de coût ; les heures ont une autre fonction.
CREATE FUNCTION public.fabrication_lire(_affaire uuid,_debut integer DEFAULT 0,_limite integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE resultat jsonb;
BEGIN
 PERFORM public.fabrication_assert(_affaire,'lire');
 IF _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 WITH page AS (SELECT p.id,p.groupe_id,p.code,p.nom,p.quantite,p.est_groupe,p.emplacement,p.dimensions,p.finition,
   p.note_atelier,p.lien_3d,p.version_liste,p.ordre,p.devis_ligne_id
   FROM public.fabrication_pieces p WHERE p.affaire_id=_affaire AND p.supprime_le IS NULL ORDER BY p.ordre,p.id OFFSET _debut LIMIT _limite)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM public.fabrication_pieces WHERE affaire_id=_affaire AND supprime_le IS NULL),
 'pieces',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.ordre,p.id) FROM page p),'[]'::jsonb),
 'metiers',coalesce((SELECT jsonb_agg(jsonb_build_object('piece_id',m.piece_id,'metier_id',m.metier_id,'ordre',m.ordre,
   'statut',m.statut,'validation_id',m.validation_id,'termine_le',m.termine_le,'par',m.termine_par_libelle) ORDER BY m.piece_id,m.ordre,m.metier_id)
   FROM public.fabrication_piece_metiers m WHERE m.actif AND m.piece_id IN(SELECT id FROM page)),'[]'::jsonb),
 'avancement',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.metier_id) FROM (
   SELECT m.metier_id,sum(p.quantite) pieces_total,coalesce(sum(p.quantite) FILTER(WHERE m.statut='termine'),0) pieces_terminees
   FROM public.fabrication_pieces p JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.actif
   WHERE p.affaire_id=_affaire AND p.supprime_le IS NULL AND NOT p.est_groupe GROUP BY m.metier_id) a),'[]'::jsonb),
 'droits',jsonb_build_object('modifier',public.fabrication_droit(_affaire,'modifier'),'heures',public.fabrication_droit(_affaire,'heures')))
 INTO resultat;
 RETURN resultat;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_lire(uuid,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_lire(uuid,integer,integer) TO authenticated;

CREATE FUNCTION public.fabrication_heures_lire(_affaire uuid,_debut integer DEFAULT 0,_limite integer DEFAULT 200)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.fabrication_assert(_affaire,'heures');
 IF _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 RETURN jsonb_build_object('total',(SELECT count(*) FROM public.fabrication_piece_heures h
   JOIN public.fabrication_pieces p ON p.id=h.piece_id WHERE p.affaire_id=_affaire AND p.supprime_le IS NULL),
 'avancement',(SELECT coalesce(jsonb_agg(to_jsonb(z) ORDER BY z.metier_id),'[]'::jsonb) FROM (
   SELECT h.metier_id,sum(h.heures_unite*p.quantite) heures_prevues,
     coalesce(sum(h.heures_unite*p.quantite) FILTER(WHERE m.statut='termine'),0) heures_terminees
   FROM public.fabrication_piece_heures h JOIN public.fabrication_pieces p ON p.id=h.piece_id
   JOIN public.fabrication_piece_metiers m ON m.piece_id=h.piece_id AND m.metier_id=h.metier_id AND m.actif
   WHERE p.affaire_id=_affaire AND p.supprime_le IS NULL AND NOT p.est_groupe GROUP BY h.metier_id) z),
 'lignes',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.piece_id,x.metier_id),'[]'::jsonb) FROM (
   SELECT h.piece_id,h.metier_id,p.groupe_id,p.est_groupe,coalesce(m.actif,false) concerne,
     h.heures_unite,h.origine,h.heures_unite*p.quantite heures_prevues,
     CASE WHEN m.actif AND m.statut='termine' THEN h.heures_unite*p.quantite ELSE 0 END heures_terminees
   FROM public.fabrication_piece_heures h JOIN public.fabrication_pieces p ON p.id=h.piece_id
   LEFT JOIN public.fabrication_piece_metiers m ON m.piece_id=h.piece_id AND m.metier_id=h.metier_id
   WHERE p.affaire_id=_affaire AND p.supprime_le IS NULL ORDER BY h.piece_id,h.metier_id OFFSET _debut LIMIT _limite) x));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_heures_lire(uuid,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_heures_lire(uuid,integer,integer) TO authenticated;

CREATE FUNCTION public.fabrication_sources_ecarts(_affaire uuid,_debut integer DEFAULT 0,_limite integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.fabrication_assert(_affaire,'lire');
 IF _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 RETURN (WITH ecarts AS (
   SELECT p.id,p.nom,p.devis_ligne_id,s.ligne_id nouvelle_ligne_id,
     CASE WHEN s.ligne_id IS NULL THEN 'source_disparue' ELSE 'nouvelle_revision_a_revoir' END motif
   FROM public.fabrication_pieces p LEFT JOIN public.fabrication_sources_interne(_affaire) s
   ON s.famille_id=p.devis_famille_id AND s.source_cle=p.source_cle
   WHERE p.affaire_id=_affaire AND p.groupe_id IS NULL AND p.devis_ligne_id IS NOT NULL AND p.supprime_le IS NULL
   AND (s.ligne_id IS NULL OR s.ligne_id<>p.devis_ligne_id))
 SELECT jsonb_build_object('total',(SELECT count(*) FROM ecarts),'lignes',
  (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]'::jsonb) FROM (SELECT * FROM ecarts ORDER BY id OFFSET _debut LIMIT _limite) x)));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_sources_ecarts(uuid,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_sources_ecarts(uuid,integer,integer) TO authenticated;

CREATE FUNCTION public.fabrication_historique_lire(_affaire uuid DEFAULT NULL,_metier integer DEFAULT NULL,
 _du timestamptz DEFAULT NULL,_au timestamptz DEFAULT NULL,_debut integer DEFAULT 0,_limite integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Fabrication : utilisateur connecté requis' USING ERRCODE='42501'; END IF;
 IF _affaire IS NOT NULL THEN PERFORM public.fabrication_assert(_affaire,'historique'); END IF;
 IF _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 500
   OR (_metier IS NOT NULL AND _metier NOT IN (1,2,3,4,5,9)) OR (_du IS NOT NULL AND _au IS NOT NULL AND _du>_au) THEN
     RAISE EXCEPTION 'Filtres ou pagination invalides'; END IF;
 RETURN (WITH autorises AS (
   SELECT j.id,j.affaire_id,a.numero chantier_numero,a.nom chantier_nom,j.piece_id,j.metier_id,j.evenement,
     j.acteur_libelle,j.survenu_le,j.motif,j.code_piece,j.nom_piece,j.reference_operation,j.cible_evenement_id
   FROM public.fabrication_journal j JOIN public.affaires a ON a.id=j.affaire_id
   WHERE public.fabrication_droit(j.affaire_id,'historique') AND (_affaire IS NULL OR j.affaire_id=_affaire)
     AND (_metier IS NULL OR j.metier_id=_metier) AND (_du IS NULL OR j.survenu_le>=_du) AND (_au IS NULL OR j.survenu_le<=_au))
 SELECT jsonb_build_object('total',(SELECT count(*) FROM autorises),'lignes',(SELECT coalesce(jsonb_agg(to_jsonb(x)
   ORDER BY x.survenu_le DESC,x.id DESC),'[]'::jsonb) FROM (SELECT * FROM autorises ORDER BY survenu_le DESC,id DESC OFFSET _debut LIMIT _limite) x)));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_historique_lire(uuid,integer,timestamptz,timestamptz,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_historique_lire(uuid,integer,timestamptz,timestamptz,integer,integer) TO authenticated;

CREATE FUNCTION public.fabrication_chantiers_lire(_filtre text DEFAULT 'a_venir',_debut integer DEFAULT 0,_limite integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Fabrication : utilisateur connecté requis' USING ERRCODE='42501'; END IF;
 IF _filtre IS NULL OR _filtre NOT IN ('a_venir','affiches','masques','montages_seuls','tous')
   OR _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Filtres ou pagination invalides'; END IF;
 RETURN (WITH chantiers AS (
   SELECT a.id,a.numero,a.nom,a.date_montage,coalesce(f.affiche,false) affiche,
    public.fabrication_droit(a.id,'affichage') peut_afficher,
    CASE WHEN EXISTS(SELECT 1 FROM public.fabrication_pieces p JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.actif
        WHERE p.affaire_id=a.id AND p.supprime_le IS NULL AND NOT p.est_groupe) THEN 'fabrication'
      WHEN NOT EXISTS(SELECT 1 FROM public.devis d WHERE d.affaire_id=a.id AND d.redige_dans_staffing AND NOT d.est_modele AND d.supprime_le IS NULL)
        AND EXISTS(SELECT 1 FROM public.devis d WHERE d.affaire_id=a.id AND NOT d.redige_dans_staffing) THEN 'devis_hors_staffing'
      WHEN a.typologie='montage_demontage' THEN 'montage_seul' ELSE 'metiers_a_definir' END type,
    (SELECT coalesce(sum(p.quantite),0) FROM public.fabrication_pieces p WHERE p.affaire_id=a.id AND p.supprime_le IS NULL AND NOT p.est_groupe) pieces,
    (SELECT coalesce(jsonb_agg(to_jsonb(z) ORDER BY z.metier_id),'[]'::jsonb) FROM (
       SELECT m.metier_id,sum(p.quantite) total,coalesce(sum(p.quantite) FILTER(WHERE m.statut='termine'),0) terminees
       FROM public.fabrication_pieces p JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.actif
       WHERE p.affaire_id=a.id AND p.supprime_le IS NULL AND NOT p.est_groupe GROUP BY m.metier_id) z) metiers
   FROM public.affaires a LEFT JOIN public.fabrication_affichages f ON f.affaire_id=a.id
   WHERE a.phase='signe' AND a.archived_at IS NULL
     AND (public.fabrication_droit(a.id,'lire') OR public.fabrication_droit(a.id,'affichage'))
 ), filtres AS (SELECT * FROM chantiers WHERE _filtre='tous' OR (_filtre='a_venir' AND date_montage>=(current_timestamp AT TIME ZONE 'Europe/Paris')::date)
    OR (_filtre='affiches' AND affiche) OR (_filtre='masques' AND NOT affiche) OR (_filtre='montages_seuls' AND type='montage_seul'))
 SELECT jsonb_build_object('total',(SELECT count(*) FROM filtres),'lignes',(SELECT coalesce(jsonb_agg(to_jsonb(x)
   ORDER BY x.date_montage NULLS LAST,x.numero,x.id),'[]'::jsonb) FROM (
   SELECT * FROM filtres ORDER BY date_montage NULLS LAST,numero,id OFFSET _debut LIMIT _limite) x)));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_chantiers_lire(text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_chantiers_lire(text,integer,integer) TO authenticated;

-- Ajout/collage/import d'objets hors devis : confirmation unique, transaction complète.
CREATE FUNCTION public.fabrication_liste_ajouter(_affaire uuid,_lignes jsonb)
RETURNS uuid[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE r jsonb; v uuid; ids uuid[]:=ARRAY[]::uuid[]; mets integer[]; h jsonb; c text;
BEGIN
 PERFORM public.fabrication_assert(_affaire,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||_affaire::text,0));
 IF _lignes IS NULL OR jsonb_typeof(_lignes)<>'array' THEN RAISE EXCEPTION 'Liste d''objets attendue'; END IF;
 IF jsonb_array_length(_lignes) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Lot limité à 500 objets'; END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(_lignes) LOOP
   IF jsonb_typeof(r)<>'object' THEN RAISE EXCEPTION 'Ligne objet invalide'; END IF;
   FOR c IN SELECT jsonb_object_keys(r) LOOP
     IF c NOT IN ('nom','code','quantite','emplacement','dimensions','finition','note_atelier','lien_3d','metiers','heures') THEN
       RAISE EXCEPTION 'Champ de collage non autorisé : %',c; END IF;
   END LOOP;
   IF r ? 'metiers' AND jsonb_typeof(r->'metiers')<>'array' THEN RAISE EXCEPTION 'Liste de métiers attendue'; END IF;
   IF r ? 'heures' AND jsonb_typeof(r->'heures')<>'array' THEN RAISE EXCEPTION 'Liste d''heures attendue'; END IF;
   v:=public.fabrication_piece_enregistrer(_affaire,NULL,NULL,r-'metiers'-'heures');
   SELECT coalesce(array_agg(x::integer),ARRAY[]::integer[]) INTO mets
     FROM jsonb_array_elements_text(coalesce(r->'metiers','[]'::jsonb)) x;
   PERFORM public.fabrication_metiers_enregistrer(v,mets);
   FOR h IN SELECT value FROM jsonb_array_elements(coalesce(r->'heures','[]'::jsonb)) LOOP
     IF jsonb_typeof(h)<>'object' OR NOT h ? 'metier_id' OR NOT h ? 'heures_unite'
       OR EXISTS(SELECT 1 FROM jsonb_object_keys(h) k WHERE k NOT IN ('metier_id','heures_unite')) THEN
         RAISE EXCEPTION 'Heures manuelles invalides'; END IF;
     PERFORM public.fabrication_heures_enregistrer(v,(h->>'metier_id')::integer,(h->>'heures_unite')::numeric);
   END LOOP;
   ids:=array_append(ids,v);
 END LOOP;
 RETURN ids;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_liste_ajouter(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_liste_ajouter(uuid,jsonb) TO authenticated;

-- Panneau : documents de la pièce, du groupe et du chantier ; aucun fichier devis copié automatiquement.
CREATE FUNCTION public.fabrication_documents_lire(_affaire uuid,_piece uuid DEFAULT NULL,
 _debut integer DEFAULT 0,_limite integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE g uuid;
BEGIN
 PERFORM public.fabrication_assert(_affaire,'lire');
 IF _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 IF _piece IS NOT NULL THEN
   SELECT groupe_id INTO g FROM public.fabrication_pieces WHERE id=_piece AND affaire_id=_affaire AND supprime_le IS NULL;
   IF NOT FOUND THEN RAISE EXCEPTION 'Pièce introuvable'; END IF;
 END IF;
 RETURN (WITH documents AS (
   SELECT f.id,f.piece_id,f.usage,d.id document_id,d.filename,d.mime_type,d.taille_bytes,d.storage_path
   FROM public.fabrication_documents f JOIN public.affaire_documents d ON d.id=f.document_id
   WHERE f.affaire_id=_affaire AND d.affaire_id=_affaire AND f.retire_le IS NULL AND d.deleted_at IS NULL
     AND (_piece IS NULL OR f.piece_id IS NULL OR f.piece_id=_piece OR f.piece_id=g))
   SELECT jsonb_build_object('total',(SELECT count(*) FROM documents),'lignes',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]'::jsonb)
     FROM(SELECT * FROM documents ORDER BY id OFFSET _debut LIMIT _limite)x)));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_documents_lire(uuid,uuid,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_documents_lire(uuid,uuid,integer,integer) TO authenticated;

CREATE FUNCTION public.fabrication_signalements_lire(_affaire uuid,_piece uuid DEFAULT NULL,
 _debut integer DEFAULT 0,_limite integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
 PERFORM public.fabrication_assert(_affaire,'lire');
 IF _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 RETURN (WITH signalements AS (
   SELECT s.id,s.piece_id,s.motif,s.note,s.cree_le,s.traite_le,s.reponse
   FROM public.fabrication_signalements s WHERE s.affaire_id=_affaire AND (_piece IS NULL OR s.piece_id=_piece))
   SELECT jsonb_build_object('total',(SELECT count(*) FROM signalements),'lignes',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.cree_le DESC,x.id DESC),'[]'::jsonb)
     FROM(SELECT * FROM signalements ORDER BY cree_le DESC,id DESC OFFSET _debut LIMIT _limite)x)));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_signalements_lire(uuid,uuid,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_signalements_lire(uuid,uuid,integer,integer) TO authenticated;

-- Fin du SQL proposé. Pas de COMMIT de données fictives, pas de backfill historique.
-- Étape 2 : aucun lecteur écran ni droit écran créé ici ; migration séparée à présenter.
