-- PROPOSITION À APPROUVER — NON APPLIQUÉE. Écrans atelier : tous les métiers sur chaque tablette, 30 novembre 2026.
-- Remplace « ecran-reglages-chaine-a-approuver.sql » (jamais appliquée), qu'elle reprend en entier.
--
-- PARTIE A (sections 1 à 5) — ADDITIVE : trois colonnes nouvelles (taille des cartes, thème, métier par défaut)
--   et quatre fonctions nouvelles. Aucune fonction, policy ou contrainte existante n'est touchée.
-- PARTIE B (section 6) — MODIFIE UNE FONCTION EXISTANTE, une seule : fabrication_ecran_assert_interne.
--   C'est le contrôle commun à toutes les lectures et écritures des écrans. Aujourd'hui il exige que le métier demandé
--   fasse partie des métiers du poste ; il exigera seulement un métier d'atelier (1,2,3,4,5,9).
--   Tout le reste du contrôle est recopié à l'identique depuis la définition lue en base le 30/11/2026 :
--   session écran valide et non révoquée, poste actif, appel réservé au service, pièce affichée d'un chantier signé
--   et portant ce métier. Aucune autre fonction n'est redéfinie : elles appellent toutes ce contrôle.
--   Ce que cela ouvre : toute tablette ouverte par lien ou appairage lit et valide les pièces des six métiers.
--   Ce que cela n'ouvre pas : ni prix, ni heures, ni taux (aucun lecteur d'écran n'en rend), ni accès sans session.
--   Le journal ne change pas : chaque validation y porte déjà le poste (acteur_libelle, acteur_id) et le métier (metier_id).
--   La colonne metier_ids des postes reste en place, inchangée ; elle ne sert plus à restreindre.
--   L'onglet « Tous » ne demande aucune fonction nouvelle : il assemble les lectures par métier déjà en place.
--   L'écran d'entrée « Qui est où » reste limité au planning (contrôle inchangé dans le serveur de l'application).

-- 1. Réglages du poste. Les admins le lisent déjà par la policy existante de la table.
ALTER TABLE public.fabrication_ecran_postes ADD COLUMN taille_cartes text NOT NULL DEFAULT 'automatique'
 CHECK (taille_cartes IN ('automatique','grande','compacte'));
-- Thème de l'écran : clair par défaut (plus lisible en atelier), sombre seulement si un admin le choisit pour ce poste.
ALTER TABLE public.fabrication_ecran_postes ADD COLUMN theme text NOT NULL DEFAULT 'clair'
 CHECK (theme IN ('clair','sombre'));
-- Métier affiché au premier allumage d'une tablette. Facultatif ; il ne restreint rien.
-- Repris du premier métier actuel de chaque poste, pour que rien ne change à l'écran le jour de l'application.
ALTER TABLE public.fabrication_ecran_postes ADD COLUMN metier_defaut integer
 CHECK (metier_defaut IS NULL OR metier_defaut IN (1,2,3,4,5,9));
UPDATE public.fabrication_ecran_postes SET metier_defaut=metier_ids[1] WHERE NOT entree;

-- 2. Admin : choisir la taille des cartes, le thème et le métier par défaut d'un poste (pas de l'écran d'entrée, qui n'affiche aucune pièce).
-- Ne révoque aucune session et ne touche ni au lien ni aux métiers du poste.
CREATE FUNCTION public.fabrication_ecran_poste_reglages(_poste uuid,_taille text,_theme text,_metier_defaut integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_ecran_admin_assert();
 IF _taille IS NULL OR _taille NOT IN ('automatique','grande','compacte') THEN RAISE EXCEPTION 'Taille invalide'; END IF;
 IF _theme IS NULL OR _theme NOT IN ('clair','sombre') THEN RAISE EXCEPTION 'Thème invalide'; END IF;
 IF _metier_defaut IS NOT NULL AND _metier_defaut NOT IN (1,2,3,4,5,9) THEN RAISE EXCEPTION 'Métier invalide'; END IF;
 UPDATE public.fabrication_ecran_postes SET taille_cartes=_taille,theme=_theme,metier_defaut=_metier_defaut WHERE id=_poste AND NOT entree;
 IF NOT FOUND THEN RAISE EXCEPTION 'Poste indisponible'; END IF;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_poste_reglages(uuid,text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_poste_reglages(uuid,text,text,integer) TO authenticated;

-- 3. Service uniquement : réglages d'affichage du poste de la session. Le contrôle de session est celui,
-- inchangé, de fabrication_ecran_identite (session révoquée ou poste désactivé : refus 42501).
CREATE FUNCTION public.fabrication_ecran_reglages(_empreinte text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE r jsonb;
BEGIN
 r:=public.fabrication_ecran_identite(_empreinte);
 RETURN (SELECT jsonb_build_object('taille_cartes',p.taille_cartes,'theme',p.theme,'metier_defaut',p.metier_defaut,'tous_metiers',true)
  FROM public.fabrication_ecran_postes p WHERE p.id=(r->>'poste_id')::uuid);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_reglages(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_reglages(text) TO service_role;

-- 4. Service uniquement : chaîne des métiers des pièces d'un chantier (« Num ✓ · Métal ✓ · Bois ● · Peint ○ »).
-- Même contrôle de session et de métier, et mêmes pièces, que fabrication_ecran_pieces (toutes les pièces du métier).
-- Ne rend que des identifiants de métier et leur état : ni heures, ni prix, ni nom de personne.
CREATE FUNCTION public.fabrication_ecran_chaines(_empreinte text,_metier integer,_affaire uuid,_debut integer DEFAULT 0,_limite integer DEFAULT 200)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier);
 IF _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 RETURN (WITH eligibles AS (
  SELECT p.id,p.ordre,
   (SELECT coalesce(jsonb_agg(jsonb_build_object('metier_id',c.metier_id,'statut',c.statut) ORDER BY c.ordre,c.metier_id),'[]'::jsonb)
    FROM public.fabrication_piece_metiers c WHERE c.piece_id=p.id AND c.actif) AS metiers
  FROM public.fabrication_pieces p JOIN public.fabrication_affichages f ON f.affaire_id=p.affaire_id AND f.affiche
  JOIN public.affaires a ON a.id=p.affaire_id AND a.phase='signe' AND a.archived_at IS NULL
  JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.metier_id=_metier AND m.actif
  WHERE p.affaire_id=_affaire AND p.supprime_le IS NULL AND NOT p.est_groupe)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM eligibles),'lignes',
 (SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'metiers',x.metiers) ORDER BY x.ordre,x.id),'[]'::jsonb)
 FROM(SELECT * FROM eligibles ORDER BY ordre,id OFFSET _debut LIMIT _limite)x)));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_chaines(text,integer,uuid,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_chaines(text,integer,uuid,integer,integer) TO service_role;

-- 5. Aperçu du bureau : la même chaîne, sous le compte connecté (mêmes rôles que fabrication_ecran_apercu),
-- en lecture seule (STABLE). Un essai compare son résultat à celui de fabrication_ecran_chaines.
CREATE FUNCTION public.fabrication_ecran_apercu_chaines(_metier integer,_affaire uuid,_debut integer DEFAULT 0,_limite integer DEFAULT 200)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE u uuid := auth.uid();
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=u
   AND r.role::text IN ('admin','chef_chantier','atelier_chef','bureau_etude'))
 THEN RAISE EXCEPTION 'Aperçu réservé aux admins, chefs et bureau d''études' USING ERRCODE='42501'; END IF;
 IF _metier IS NULL OR _metier NOT IN (1,2,3,4,5,9)
 THEN RAISE EXCEPTION 'Métier non autorisé' USING ERRCODE='42501'; END IF;
 IF _debut IS NULL OR _debut<0 OR _limite IS NULL OR _limite NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Pagination invalide'; END IF;
 RETURN (WITH eligibles AS (
  SELECT p.id,p.ordre,
   (SELECT coalesce(jsonb_agg(jsonb_build_object('metier_id',c.metier_id,'statut',c.statut) ORDER BY c.ordre,c.metier_id),'[]'::jsonb)
    FROM public.fabrication_piece_metiers c WHERE c.piece_id=p.id AND c.actif) AS metiers
  FROM public.fabrication_pieces p JOIN public.fabrication_affichages f ON f.affaire_id=p.affaire_id AND f.affiche
  JOIN public.affaires a ON a.id=p.affaire_id AND a.phase='signe' AND a.archived_at IS NULL
  JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.metier_id=_metier AND m.actif
  WHERE p.affaire_id=_affaire AND p.supprime_le IS NULL AND NOT p.est_groupe)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM eligibles),'lignes',
 (SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'metiers',x.metiers) ORDER BY x.ordre,x.id),'[]'::jsonb)
 FROM(SELECT * FROM eligibles ORDER BY ordre,id OFFSET _debut LIMIT _limite)x)));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_apercu_chaines(integer,uuid,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_apercu_chaines(integer,uuid,integer,integer) TO authenticated;

-- ═══════════ PARTIE B — SEULE MODIFICATION D'UNE FONCTION EXISTANTE ═══════════
-- 6. Contrôle commun des écrans : le métier demandé n'a plus à faire partie des métiers du poste.
-- Définition recopiée de la base (lue le 30/11/2026). Une seule condition change, celle du métier :
--   avant : _metier IS NULL OR NOT EXISTS(SELECT 1 FROM public.fabrication_ecran_postes WHERE id=s.poste_id AND _metier=ANY(metier_ids))
--   après : _metier IS NULL OR _metier NOT IN (1,2,3,4,5,9)
-- Signature, propriétaire et droits d'exécution inchangés (CREATE OR REPLACE les conserve).
CREATE OR REPLACE FUNCTION public.fabrication_ecran_assert_interne(_empreinte text,_metier integer,_piece uuid DEFAULT NULL::uuid)
RETURNS public.fabrication_ecran_sessions LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE s public.fabrication_ecran_sessions;
BEGIN
 s:=public.fabrication_ecran_session_interne(_empreinte);
 IF _metier IS NULL OR _metier NOT IN (1,2,3,4,5,9)
 THEN RAISE EXCEPTION 'Métier non autorisé' USING ERRCODE='42501'; END IF;
 IF _piece IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM public.fabrication_pieces p JOIN public.fabrication_affichages f ON f.affaire_id=p.affaire_id AND f.affiche
  JOIN public.affaires a ON a.id=p.affaire_id AND a.phase='signe' AND a.archived_at IS NULL
  JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.metier_id=_metier AND m.actif
  WHERE p.id=_piece AND p.supprime_le IS NULL AND NOT p.est_groupe)
 THEN RAISE EXCEPTION 'Pièce absente ou non affichée' USING ERRCODE='42501'; END IF;
 RETURN s;
END;
$function$;

-- FIN PROPOSITION.
-- Retour arrière sans perte : remettre l'ancienne condition du métier dans fabrication_ecran_assert_interne,
-- puis supprimer les quatre fonctions et les trois colonnes nouvelles.
