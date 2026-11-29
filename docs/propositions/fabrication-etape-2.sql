-- PROPOSITION UNIQUEMENT — étape 2, 29 novembre 2026. NE PAS APPLIQUER SANS ACCORD.
-- Aucun compte créé, aucun backfill, aucun INSERT métier exécuté par la migration.
-- Comptes de poste indépendants d'auth.users : aucun JWT authenticated fourni aux écrans.
-- Les cookies écran ne sont acceptés que par l'API atelier dédiée, jamais par le bureau.
-- Jetons aléatoires de 256 bits générés côté serveur ; seules leurs empreintes SHA-256 ici.
-- Aucune redéfinition de fonction/policy existante ; helpers RLS historiques intacts.
-- Définitions relues en base le 29/11/2026. GRANT puis RLS pour chaque nouvelle table.

CREATE TABLE public.fabrication_ecran_postes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 libelle text NOT NULL CHECK (length(btrim(libelle)) BETWEEN 1 AND 80),
 metier_ids integer[] NOT NULL CHECK (cardinality(metier_ids) BETWEEN 1 AND 6
   AND metier_ids <@ ARRAY[1,2,3,4,5,9] AND array_position(metier_ids,NULL) IS NULL),
 actif boolean NOT NULL DEFAULT true,
 cree_le timestamptz NOT NULL DEFAULT now(),
 cree_par uuid NOT NULL,
 modifie_le timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.fabrication_ecran_postes TO authenticated;
GRANT ALL ON public.fabrication_ecran_postes TO service_role;
ALTER TABLE public.fabrication_ecran_postes ENABLE ROW LEVEL SECURITY;
CREATE POLICY fabrication_ecran_postes_admin ON public.fabrication_ecran_postes
 FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin'::public.app_role))
 AND (select auth.jwt()->>'client_id') IS NULL);
CREATE INDEX fabrication_ecran_postes_auteur ON public.fabrication_ecran_postes(cree_par);

CREATE TABLE public.fabrication_ecran_appairages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 poste_id uuid NOT NULL REFERENCES public.fabrication_ecran_postes(id),
 empreinte text NOT NULL UNIQUE CHECK (empreinte ~ '^[0-9a-f]{64}$'),
 expire_le timestamptz NOT NULL DEFAULT (now()+interval '5 minutes'),
 utilise_le timestamptz,
 cree_par uuid NOT NULL,
 cree_le timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.fabrication_ecran_appairages TO service_role;
ALTER TABLE public.fabrication_ecran_appairages ENABLE ROW LEVEL SECURITY;
-- Aucune policy : aucun utilisateur ne lit les empreintes d'appairage.
CREATE INDEX fabrication_ecran_appairages_poste ON public.fabrication_ecran_appairages(poste_id);
CREATE INDEX fabrication_ecran_appairages_auteur ON public.fabrication_ecran_appairages(cree_par);

CREATE TABLE public.fabrication_ecran_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 poste_id uuid NOT NULL REFERENCES public.fabrication_ecran_postes(id),
 empreinte text NOT NULL UNIQUE CHECK (empreinte ~ '^[0-9a-f]{64}$'),
 cree_le timestamptz NOT NULL DEFAULT now(),
 derniere_activite timestamptz NOT NULL DEFAULT now(),
 expire_le timestamptz NOT NULL DEFAULT (now()+interval '30 days'),
 revoque_le timestamptz
);
GRANT ALL ON public.fabrication_ecran_sessions TO service_role;
ALTER TABLE public.fabrication_ecran_sessions ENABLE ROW LEVEL SECURITY;
-- Aucune policy : les sessions écran ne sont accessibles qu'au serveur dédié.
CREATE INDEX fabrication_ecran_sessions_poste ON public.fabrication_ecran_sessions(poste_id,cree_le DESC);

-- Description technique facultative, même périmètre que la pièce. Aucun contenu repris des devis.
ALTER TABLE public.fabrication_pieces ADD COLUMN description_atelier text;
ALTER TABLE public.fabrication_pieces ADD CONSTRAINT fabrication_description_longueur
 CHECK (description_atelier IS NULL OR length(description_atelier)<=1000);
CREATE FUNCTION public.fabrication_description_enregistrer(_piece uuid,_description text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid;
BEGIN
 SELECT affaire_id INTO a FROM public.fabrication_pieces WHERE id=_piece AND supprime_le IS NULL;
 PERFORM public.fabrication_assert(a,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||a::text,0));
 UPDATE public.fabrication_pieces SET description_atelier=nullif(btrim(_description),'')
 WHERE id=_piece AND supprime_le IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pièce introuvable'; END IF;
 PERFORM public.fabrication_journaliser_interne(a,_piece,NULL,'modifie');
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_description_enregistrer(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.fabrication_description_enregistrer(uuid,text) TO authenticated;

CREATE FUNCTION public.fabrication_ecran_admin_assert()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL
 OR NOT public.has_role(auth.uid(),'admin'::public.app_role)
 OR EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role='ecran_atelier')
 THEN RAISE EXCEPTION 'Administrateur requis' USING ERRCODE='42501'; END IF;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_admin_assert() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.fabrication_ecran_poste_enregistrer(_poste uuid,_libelle text,_metiers integer[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v uuid; mets integer[];
BEGIN
 PERFORM public.fabrication_ecran_admin_assert();
 IF _metiers IS NULL OR cardinality(_metiers) NOT BETWEEN 1 AND 6
 OR array_position(_metiers,NULL) IS NOT NULL OR NOT _metiers <@ ARRAY[1,2,3,4,5,9]
 THEN RAISE EXCEPTION 'Métiers atelier requis'; END IF;
 SELECT array_agg(DISTINCT x ORDER BY x) INTO mets FROM unnest(_metiers) x;
 IF _poste IS NULL THEN
  INSERT INTO public.fabrication_ecran_postes(libelle,metier_ids,cree_par)
   VALUES(btrim(_libelle),mets,auth.uid()) RETURNING id INTO v;
 ELSE
  UPDATE public.fabrication_ecran_postes SET libelle=btrim(_libelle),metier_ids=mets,modifie_le=clock_timestamp()
   WHERE id=_poste RETURNING id INTO v;
  IF v IS NULL THEN RAISE EXCEPTION 'Poste introuvable'; END IF;
 END IF;
 RETURN v;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_poste_enregistrer(uuid,text,integer[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_poste_enregistrer(uuid,text,integer[]) TO authenticated;

CREATE FUNCTION public.fabrication_ecran_poste_revoquer(_poste uuid,_desactiver boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_ecran_admin_assert();
 PERFORM 1 FROM public.fabrication_ecran_postes WHERE id=_poste FOR UPDATE;
 IF NOT FOUND OR _desactiver IS NULL THEN RAISE EXCEPTION 'Poste ou choix invalide'; END IF;
 UPDATE public.fabrication_ecran_postes SET actif=NOT _desactiver,modifie_le=clock_timestamp() WHERE id=_poste;
 UPDATE public.fabrication_ecran_sessions SET revoque_le=clock_timestamp() WHERE poste_id=_poste AND revoque_le IS NULL;
 UPDATE public.fabrication_ecran_appairages SET expire_le=clock_timestamp() WHERE poste_id=_poste AND utilise_le IS NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_poste_revoquer(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_poste_revoquer(uuid,boolean) TO authenticated;

CREATE FUNCTION public.fabrication_ecran_appairage_creer(_poste uuid,_empreinte text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v timestamptz;
BEGIN
 PERFORM public.fabrication_ecran_admin_assert();
 PERFORM 1 FROM public.fabrication_ecran_postes WHERE id=_poste AND actif FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Poste indisponible'; END IF;
 UPDATE public.fabrication_ecran_appairages SET expire_le=clock_timestamp() WHERE poste_id=_poste AND utilise_le IS NULL;
 INSERT INTO public.fabrication_ecran_appairages(poste_id,empreinte,cree_par)
 VALUES(_poste,_empreinte,auth.uid()) RETURNING expire_le INTO v;
 RETURN v;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_appairage_creer(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_appairage_creer(uuid,text) TO authenticated;

-- Toutes les fonctions API ci-dessous sont service_role SEULEMENT, jamais authenticated/anon.
-- Le serveur utilise une liste de fonctions fixe ; aucun nom de RPC arbitraire fourni par l'écran.
CREATE FUNCTION public.fabrication_ecran_service_assert()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN
  RAISE EXCEPTION 'API écran uniquement' USING ERRCODE='42501'; END IF;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_service_assert() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.fabrication_ecran_appairer(_appairage text,_session text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a public.fabrication_ecran_appairages; v uuid;
BEGIN
 PERFORM public.fabrication_ecran_service_assert();
 -- Même ordre de verrouillage que révocation : poste puis ticket/session.
 PERFORM 1 FROM public.fabrication_ecran_postes p JOIN public.fabrication_ecran_appairages t ON t.poste_id=p.id
 WHERE t.empreinte=_appairage AND p.actif FOR SHARE OF p;
 IF NOT FOUND THEN RAISE EXCEPTION 'Appairage indisponible' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.fabrication_ecran_appairages WHERE empreinte=_appairage FOR UPDATE;
 IF a.id IS NULL OR a.utilise_le IS NOT NULL OR clock_timestamp()>=a.expire_le
 THEN RAISE EXCEPTION 'Appairage expiré ou utilisé' USING ERRCODE='42501'; END IF;
 INSERT INTO public.fabrication_ecran_sessions(poste_id,empreinte) VALUES(a.poste_id,_session) RETURNING id INTO v;
 UPDATE public.fabrication_ecran_appairages SET utilise_le=clock_timestamp() WHERE id=a.id;
 RETURN v;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_appairer(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_appairer(text,text) TO service_role;

-- Vérification renouvelée dans chaque transaction, verrou partagé du poste contre révocation.
CREATE FUNCTION public.fabrication_ecran_session_interne(_empreinte text)
RETURNS public.fabrication_ecran_sessions LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE s public.fabrication_ecran_sessions;
BEGIN
 PERFORM public.fabrication_ecran_service_assert();
 PERFORM 1 FROM public.fabrication_ecran_postes p JOIN public.fabrication_ecran_sessions x ON x.poste_id=p.id
 WHERE x.empreinte=_empreinte AND p.actif FOR SHARE OF p;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session écran indisponible' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.fabrication_ecran_sessions WHERE empreinte=_empreinte FOR UPDATE;
 IF s.id IS NULL OR s.revoque_le IS NOT NULL OR clock_timestamp()>=s.expire_le
 THEN RAISE EXCEPTION 'Session écran expirée ou révoquée' USING ERRCODE='42501'; END IF;
 -- Renouvellement glissant, limité à une écriture par jour ; cookie renouvelé côté serveur.
 IF s.derniere_activite<clock_timestamp()-interval '1 day' THEN
  UPDATE public.fabrication_ecran_sessions SET derniere_activite=clock_timestamp(),expire_le=clock_timestamp()+interval '30 days'
   WHERE id=s.id RETURNING * INTO s;
 END IF;
 RETURN s;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_session_interne(text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.fabrication_ecran_assert_interne(_empreinte text,_metier integer,_piece uuid DEFAULT NULL)
RETURNS public.fabrication_ecran_sessions LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE s public.fabrication_ecran_sessions;
BEGIN
 s:=public.fabrication_ecran_session_interne(_empreinte);
 IF _metier IS NULL OR NOT EXISTS(SELECT 1 FROM public.fabrication_ecran_postes WHERE id=s.poste_id AND _metier=ANY(metier_ids))
 THEN RAISE EXCEPTION 'Métier non autorisé' USING ERRCODE='42501'; END IF;
 IF _piece IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM public.fabrication_pieces p JOIN public.fabrication_affichages f ON f.affaire_id=p.affaire_id AND f.affiche
  JOIN public.affaires a ON a.id=p.affaire_id AND a.phase='signe' AND a.archived_at IS NULL
  JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.metier_id=_metier AND m.actif
  WHERE p.id=_piece AND p.supprime_le IS NULL AND NOT p.est_groupe)
 THEN RAISE EXCEPTION 'Pièce absente ou non affichée' USING ERRCODE='42501'; END IF;
 RETURN s;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_assert_interne(text,integer,uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.fabrication_ecran_identite(_empreinte text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE s public.fabrication_ecran_sessions;
BEGIN
 s:=public.fabrication_ecran_session_interne(_empreinte);
 RETURN (SELECT jsonb_build_object('poste_id',p.id,'libelle',p.libelle,'metier_ids',p.metier_ids) FROM public.fabrication_ecran_postes p WHERE p.id=s.poste_id);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_identite(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_identite(text) TO service_role;

CREATE FUNCTION public.fabrication_ecran_chantiers(_empreinte text,_metier integer,_debut integer DEFAULT 0,_limite integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier);
 IF _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 RETURN (WITH eligibles AS (
  SELECT a.id,a.numero,a.nom,a.date_montage,sum(p.quantite) total,
   coalesce(sum(p.quantite) FILTER(WHERE m.statut='termine'),0) terminees
  FROM public.affaires a JOIN public.fabrication_affichages f ON f.affaire_id=a.id AND f.affiche
  JOIN public.fabrication_pieces p ON p.affaire_id=a.id AND p.supprime_le IS NULL AND NOT p.est_groupe
  JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.metier_id=_metier AND m.actif
  WHERE a.phase='signe' AND a.archived_at IS NULL GROUP BY a.id,a.numero,a.nom,a.date_montage)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM eligibles),'lignes',
 (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.date_montage NULLS LAST,x.numero,x.id),'[]'::jsonb)
 FROM (SELECT * FROM eligibles ORDER BY date_montage NULLS LAST,numero,id OFFSET _debut LIMIT _limite)x)));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_chantiers(text,integer,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_chantiers(text,integer,integer,integer) TO service_role;

CREATE FUNCTION public.fabrication_ecran_pieces(_empreinte text,_metier integer,_affaire uuid,_tout boolean DEFAULT false,_debut integer DEFAULT 0,_limite integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier);
 IF _tout IS NULL OR _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 RETURN (WITH eligibles AS (
  SELECT p.id,p.code,p.nom,p.quantite,p.emplacement,p.dimensions,p.finition,p.ordre,
   m.statut,m.termine_le,m.termine_par_libelle AS par,
   NOT EXISTS(SELECT 1 FROM public.fabrication_piece_metiers av WHERE av.piece_id=p.id AND av.actif
    AND (av.ordre,av.metier_id)<(m.ordre,m.metier_id) AND av.statut<>'termine') AS prete,
   (SELECT jsonb_build_object('metier_id',av.metier_id,'statut',av.statut) FROM public.fabrication_piece_metiers av
    WHERE av.piece_id=p.id AND av.actif AND (av.ordre,av.metier_id)<(m.ordre,m.metier_id)
    ORDER BY av.ordre DESC,av.metier_id DESC LIMIT 1) AS precedent,
   ARRAY(SELECT av.metier_id FROM public.fabrication_piece_metiers av
    WHERE av.piece_id=p.id AND av.actif AND (av.ordre,av.metier_id)<(m.ordre,m.metier_id)
    AND av.statut<>'termine' ORDER BY av.ordre,av.metier_id) AS attend_metier_ids
  FROM public.fabrication_pieces p JOIN public.fabrication_affichages f ON f.affaire_id=p.affaire_id AND f.affiche
  JOIN public.affaires a ON a.id=p.affaire_id AND a.phase='signe' AND a.archived_at IS NULL
  JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.metier_id=_metier AND m.actif
  WHERE p.affaire_id=_affaire AND p.supprime_le IS NULL AND NOT p.est_groupe AND (_tout OR m.statut='a_faire'))
 SELECT jsonb_build_object('total',(SELECT count(*) FROM eligibles),'lignes',
 (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.prete DESC,x.ordre,x.id),'[]'::jsonb)
 FROM(SELECT * FROM eligibles ORDER BY prete DESC,ordre,id OFFSET _debut LIMIT _limite)x)));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_pieces(text,integer,uuid,boolean,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_pieces(text,integer,uuid,boolean,integer,integer) TO service_role;

CREATE FUNCTION public.fabrication_ecran_piece(_empreinte text,_metier integer,_piece uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 RETURN (SELECT jsonb_build_object('id',p.id,'code',p.code,'nom',p.nom,'quantite',p.quantite,
  'emplacement',p.emplacement,'dimensions',p.dimensions,'finition',p.finition,'description',p.description_atelier,
  'note_atelier',p.note_atelier,'lien_3d',p.lien_3d,'metiers',
  (SELECT coalesce(jsonb_agg(jsonb_build_object('metier_id',m.metier_id,'ordre',m.ordre,'statut',m.statut,
   'par',m.termine_par_libelle,'termine_le',m.termine_le) ORDER BY m.ordre,m.metier_id),'[]'::jsonb)
   FROM public.fabrication_piece_metiers m WHERE m.piece_id=p.id AND m.actif))
  FROM public.fabrication_pieces p WHERE p.id=_piece);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_piece(text,integer,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_piece(text,integer,uuid) TO service_role;

-- Chemins privés retournés au serveur uniquement, remplacés par URLs API à session vérifiée.
-- Les écrans ne reçoivent ni URL signée persistante ni accès direct au bucket.
CREATE FUNCTION public.fabrication_ecran_documents(_empreinte text,_metier integer,_piece uuid,_debut integer DEFAULT 0,_limite integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE p public.fabrication_pieces;
BEGIN
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 IF _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 RETURN (WITH docs AS (
  SELECT DISTINCT d.id,d.filename,d.mime_type,d.taille_bytes,d.storage_path,f.usage
  FROM public.fabrication_documents f JOIN public.affaire_documents d ON d.id=f.document_id AND d.affaire_id=f.affaire_id
  WHERE f.affaire_id=p.affaire_id AND f.retire_le IS NULL AND d.deleted_at IS NULL
  AND (f.piece_id IS NULL OR f.piece_id=p.id OR f.piece_id=p.groupe_id)
  AND f.usage IN ('plan','photo','3d','document'))
 SELECT jsonb_build_object('total',(SELECT count(*) FROM docs),'lignes',
 (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id,x.usage),'[]'::jsonb)
 FROM(SELECT * FROM docs ORDER BY id,usage OFFSET _debut LIMIT _limite)x)));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_documents(text,integer,uuid,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_documents(text,integer,uuid,integer,integer) TO service_role;

CREATE FUNCTION public.fabrication_ecran_terminer(_empreinte text,_metier integer,_piece uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE s public.fabrication_ecran_sessions; p public.fabrication_pieces; m public.fabrication_piece_metiers;
 v uuid; lib text; t timestamptz;
BEGIN
 s:=public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 -- Relecture après le verrou bureau/écran : ne pas valider une pièce supprimée ou masquée entre-temps.
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO m FROM public.fabrication_piece_metiers WHERE piece_id=_piece AND metier_id=_metier AND actif FOR UPDATE;
 IF m.statut='termine' THEN RETURN jsonb_build_object('deja_termine',true,'par',m.termine_par_libelle,'quand',m.termine_le); END IF;
 SELECT libelle INTO lib FROM public.fabrication_ecran_postes WHERE id=s.poste_id;
 v:=gen_random_uuid();t:=clock_timestamp();
 UPDATE public.fabrication_piece_metiers SET statut='termine',validation_id=v,termine_le=t,termine_par=s.id,termine_par_libelle=lib
 WHERE piece_id=_piece AND metier_id=_metier;
 INSERT INTO public.fabrication_journal(affaire_id,piece_id,metier_id,evenement,acteur_id,acteur_libelle,code_piece,nom_piece,reference_operation)
 VALUES(p.affaire_id,p.id,_metier,'termine',s.id,lib,p.code,p.nom,v);
 RETURN jsonb_build_object('deja_termine',false,'par',lib,'quand',t,'validation_id',v,'annuler_jusqua',t+interval '6 seconds');
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_terminer(text,integer,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_terminer(text,integer,uuid) TO service_role;

-- Annulation distincte, sans paramètre de réouverture : uniquement sa propre validation <6 s.
CREATE FUNCTION public.fabrication_ecran_annuler(_empreinte text,_metier integer,_piece uuid,_validation uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE s public.fabrication_ecran_sessions; p public.fabrication_pieces; m public.fabrication_piece_metiers; j uuid; lib text;
BEGIN
 s:=public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO m FROM public.fabrication_piece_metiers WHERE piece_id=_piece AND metier_id=_metier FOR UPDATE;
 IF m.statut<>'termine' OR m.validation_id IS DISTINCT FROM _validation OR m.termine_par IS DISTINCT FROM s.id
 OR clock_timestamp()>m.termine_le+interval '6 seconds' THEN RAISE EXCEPTION 'Annulation indisponible'; END IF;
 SELECT id INTO j FROM public.fabrication_journal WHERE reference_operation=_validation AND evenement='termine' ORDER BY survenu_le,id LIMIT 1;
 SELECT libelle INTO lib FROM public.fabrication_ecran_postes WHERE id=s.poste_id;
 INSERT INTO public.fabrication_journal(affaire_id,piece_id,metier_id,evenement,acteur_id,acteur_libelle,code_piece,nom_piece,reference_operation,cible_evenement_id)
 VALUES(p.affaire_id,p.id,_metier,'annule',s.id,lib,p.code,p.nom,_validation,j);
 UPDATE public.fabrication_piece_metiers SET statut='a_faire',validation_id=NULL,termine_le=NULL,termine_par=NULL,termine_par_libelle=NULL
 WHERE piece_id=_piece AND metier_id=_metier;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_annuler(text,integer,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_annuler(text,integer,uuid,uuid) TO service_role;

CREATE FUNCTION public.fabrication_ecran_signaler(_empreinte text,_metier integer,_piece uuid,_motif text,_note text,_operation uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE s public.fabrication_ecran_sessions; p public.fabrication_pieces; v uuid; lib text;
BEGIN
 s:=public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 IF _operation IS NULL OR _motif IS NULL OR _motif NOT IN ('plan_manquant_illisible','cote_a_verifier','matiere_manquante','piece_a_refaire')
 OR length(coalesce(_note,''))>3000 THEN RAISE EXCEPTION 'Signalement invalide'; END IF;
 SELECT id INTO v FROM public.fabrication_signalements WHERE id=_operation;
 IF v IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.fabrication_signalements WHERE id=v AND piece_id=_piece AND cree_par=s.id AND motif=_motif AND note IS NOT DISTINCT FROM _note)
  THEN RAISE EXCEPTION 'Référence déjà utilisée'; END IF;
  RETURN v;
 END IF;
 SELECT libelle INTO lib FROM public.fabrication_ecran_postes WHERE id=s.poste_id;
 INSERT INTO public.fabrication_signalements(id,affaire_id,piece_id,motif,note,cree_par) VALUES(_operation,p.affaire_id,p.id,_motif,_note,s.id) RETURNING id INTO v;
 INSERT INTO public.fabrication_journal(affaire_id,piece_id,metier_id,evenement,acteur_id,acteur_libelle,code_piece,nom_piece,motif,reference_operation)
 VALUES(p.affaire_id,p.id,_metier,'signalement',s.id,lib,p.code,p.nom,_motif,v);
 RETURN v;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_signaler(text,integer,uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_signaler(text,integer,uuid,text,text,uuid) TO service_role;

-- Photo : octets et signature MIME validés côté serveur AVANT upload privé ; chemin généré.
-- Le serveur n'enregistre ici que le résultat de son propre upload, jamais un chemin client.
CREATE FUNCTION public.fabrication_ecran_photo(_empreinte text,_metier integer,_piece uuid,_document uuid,_extension text,_mime text,_taille bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE s public.fabrication_ecran_sessions; p public.fabrication_pieces; lib text; chemin text;
BEGIN
 s:=public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 IF _document IS NULL OR _taille IS NULL OR _taille NOT BETWEEN 1 AND 10485760
 OR _extension IS NULL OR _mime IS NULL OR NOT ((_extension='jpg' AND _mime='image/jpeg') OR (_extension='png' AND _mime='image/png') OR (_extension='webp' AND _mime='image/webp'))
 THEN RAISE EXCEPTION 'Photo invalide (JPEG/PNG/WebP, 10 Mo maximum)'; END IF;
 chemin:=p.affaire_id::text||'/atelier/'||_document::text||'.'||_extension;
 IF EXISTS(SELECT 1 FROM public.affaire_documents WHERE id=_document) THEN
  IF NOT EXISTS(SELECT 1 FROM public.affaire_documents d JOIN public.fabrication_documents f ON f.document_id=d.id
   WHERE d.id=_document AND d.uploaded_by=s.id AND d.storage_path=chemin AND d.deleted_at IS NULL
   AND d.mime_type=_mime AND d.taille_bytes=_taille
   AND f.piece_id=p.id AND f.retire_le IS NULL AND f.usage='photo') THEN RAISE EXCEPTION 'Document déjà utilisé'; END IF;
  RETURN _document;
 END IF;
 INSERT INTO public.affaire_documents(id,affaire_id,storage_path,filename,mime_type,taille_bytes,uploaded_by)
 VALUES(_document,p.affaire_id,chemin,'Photo atelier.'||_extension,_mime,_taille,s.id);
 INSERT INTO public.fabrication_documents(affaire_id,piece_id,document_id,usage,cree_par) VALUES(p.affaire_id,p.id,_document,'photo',s.id);
 SELECT libelle INTO lib FROM public.fabrication_ecran_postes WHERE id=s.poste_id;
 INSERT INTO public.fabrication_journal(affaire_id,piece_id,metier_id,evenement,acteur_id,acteur_libelle,code_piece,nom_piece,reference_document)
 VALUES(p.affaire_id,p.id,_metier,'photo',s.id,lib,p.code,p.nom,_document);
 RETURN _document;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_photo(text,integer,uuid,uuid,text,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_photo(text,integer,uuid,uuid,text,text,bigint) TO service_role;

CREATE FUNCTION public.fabrication_ecran_direct(_empreinte text,_metier integer,_depuis timestamptz,_debut integer DEFAULT 0,_limite integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier);
 IF _depuis IS NULL OR _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 RETURN (WITH evenements AS (
 SELECT j.id,j.code_piece,j.nom_piece,j.acteur_libelle,j.survenu_le,j.evenement
 FROM public.fabrication_journal j JOIN public.fabrication_affichages f ON f.affaire_id=j.affaire_id AND f.affiche
 JOIN public.affaires a ON a.id=j.affaire_id AND a.phase='signe' AND a.archived_at IS NULL
 JOIN public.fabrication_pieces p ON p.id=j.piece_id AND p.supprime_le IS NULL AND NOT p.est_groupe
 JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.metier_id=_metier AND m.actif
 WHERE j.metier_id=_metier AND j.evenement IN ('termine','annule','rouvert','photo') AND j.survenu_le>=_depuis)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM evenements),'lignes',
 (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.survenu_le,x.id),'[]'::jsonb)
 FROM(SELECT * FROM evenements ORDER BY survenu_le,id OFFSET _debut LIMIT _limite)x)));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_direct(text,integer,timestamptz,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_direct(text,integer,timestamptz,integer,integer) TO service_role;

-- Realtime : doorbell sans donnée métier, sur topics PRIVÉS par métier.
-- Serveur exclusivement abonné après vérification de cookie/métier ; SSE vers l'écran.
-- Pas de JWT service_role dans le navigateur, pas de policy publique realtime.messages.
-- Diffusion groupée par statement ; EXCEPTION absorbe tout échec Realtime.
CREATE FUNCTION public.fabrication_ecran_notifier_interne(_affaires uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE m integer;
BEGIN
 FOR m IN SELECT DISTINCT pm.metier_id FROM public.fabrication_piece_metiers pm JOIN public.fabrication_pieces p ON p.id=pm.piece_id
 WHERE p.affaire_id=ANY(_affaires) LOOP
  PERFORM realtime.send('{}'::jsonb,'changement','fabrication:metier:'||m::text,true);
 END LOOP;
EXCEPTION WHEN others THEN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_notifier_interne(uuid[]) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.fabrication_ecran_changement_statement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid[];
BEGIN
 IF TG_OP='INSERT' THEN SELECT array_agg(DISTINCT affaire_id) INTO a FROM fabrication_nouvelles;
 ELSIF TG_OP='DELETE' THEN SELECT array_agg(DISTINCT affaire_id) INTO a FROM fabrication_anciennes;
 ELSE SELECT array_agg(DISTINCT affaire_id) INTO a FROM (
  SELECT affaire_id FROM fabrication_nouvelles UNION SELECT affaire_id FROM fabrication_anciennes)x;
 END IF;
 IF a IS NOT NULL THEN PERFORM public.fabrication_ecran_notifier_interne(a); END IF;
 RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_changement_statement() FROM PUBLIC,anon,authenticated;

CREATE TRIGGER fabrication_ecran_journal_direct AFTER INSERT ON public.fabrication_journal
 REFERENCING NEW TABLE AS fabrication_nouvelles FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_changement_statement();
CREATE TRIGGER fabrication_ecran_documents_ajout AFTER INSERT ON public.fabrication_documents
 REFERENCING NEW TABLE AS fabrication_nouvelles FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_changement_statement();
CREATE TRIGGER fabrication_ecran_documents_modification AFTER UPDATE ON public.fabrication_documents
 REFERENCING NEW TABLE AS fabrication_nouvelles OLD TABLE AS fabrication_anciennes FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_changement_statement();
CREATE TRIGGER fabrication_ecran_documents_retrait AFTER DELETE ON public.fabrication_documents
 REFERENCING OLD TABLE AS fabrication_anciennes FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_changement_statement();
CREATE TRIGGER fabrication_ecran_fichiers_modification AFTER UPDATE ON public.affaire_documents
 REFERENCING NEW TABLE AS fabrication_nouvelles OLD TABLE AS fabrication_anciennes FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_changement_statement();
CREATE TRIGGER fabrication_ecran_fichiers_retrait AFTER DELETE ON public.affaire_documents
 REFERENCING OLD TABLE AS fabrication_anciennes FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_changement_statement();

-- Changement de date/signature/archivage : projection minimale id, pas de contenu d'affaire.
CREATE FUNCTION public.fabrication_ecran_affaire_statement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_ecran_notifier_interne(ARRAY(SELECT DISTINCT n.id FROM fabrication_nouvelles n
 JOIN fabrication_anciennes o ON o.id=n.id WHERE n.date_montage IS DISTINCT FROM o.date_montage
 OR n.phase IS DISTINCT FROM o.phase OR n.archived_at IS DISTINCT FROM o.archived_at OR n.nom IS DISTINCT FROM o.nom));
 RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_affaire_statement() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER fabrication_ecran_affaire_modification AFTER UPDATE ON public.affaires
 REFERENCING NEW TABLE AS fabrication_nouvelles OLD TABLE AS fabrication_anciennes FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_affaire_statement();

CREATE FUNCTION public.fabrication_ecran_poste_statement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE p uuid;
BEGIN
 FOR p IN SELECT id FROM fabrication_nouvelles LOOP
  PERFORM realtime.send('{}'::jsonb,'controle','fabrication:poste:'||p::text,true);
 END LOOP;
 RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_poste_statement() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER fabrication_ecran_poste_controle AFTER UPDATE ON public.fabrication_ecran_postes
 REFERENCING NEW TABLE AS fabrication_nouvelles FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_poste_statement();

-- FIN PROPOSITION. Aucun droit ajouté sur devis/coûts/contacts/storage.objects/realtime.messages.
-- Les anciennes fonctions bureau ne reconnaissent pas les cookies écran.
-- Revue nécessaire avant application ; recette sur base jetable, jamais nettoyage du journal réel.
