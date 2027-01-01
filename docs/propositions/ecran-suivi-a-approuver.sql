-- APPLIQUÉE le 1er janvier 2027 après accord de Gabin — migration 0235_ecran_suivi.sql. Lot 2.25, tablette d'atelier : qui travaille, « Je commence », « 2 sur 4 ».
--
-- ADDITIF : une table, six fonctions appelables, trois fonctions internes, quatre déclencheurs
-- (trois sur la table nouvelle, un sur fabrication_journal). Aucune fonction, policy, contrainte ou donnée
-- existante n'est modifiée. Les lectures existantes des écrans ne changent pas de forme.
-- Tant que ce fichier n'est pas appliqué, les fonctions manquent (PGRST202) et l'écran reste comme aujourd'hui.
--
-- Le prénom sert seulement à savoir à qui parler : aucune durée par personne n'est calculée ni rendue.
-- Rien de nouveau n'est écrit dans fabrication_journal (il n'accepte ni « commencé » ni « avancé »).
-- Retour en arrière : section en fin de fichier.

-- 1. Une ligne = une pièce commencée pour un métier. Pas de ligne = pas commencé.
CREATE TABLE public.fabrication_ecran_suivi (
 piece_id uuid NOT NULL,
 metier_id integer NOT NULL,
 commence_le timestamptz NOT NULL DEFAULT clock_timestamp(),
 commence_par text NOT NULL CHECK (length(commence_par) BETWEEN 1 AND 40),
 faits integer NOT NULL DEFAULT 0 CHECK (faits >= 0),
 operations uuid[] NOT NULL DEFAULT '{}', -- numéros des vingt derniers envois du compte
 maj_le timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (piece_id, metier_id),
 FOREIGN KEY (piece_id, metier_id) REFERENCES public.fabrication_piece_metiers(piece_id, metier_id) ON DELETE CASCADE
);
ALTER TABLE public.fabrication_ecran_suivi ENABLE ROW LEVEL SECURITY;
-- Aucune policy et aucun droit : seuls les fonctions ci-dessous lisent et écrivent.
REVOKE ALL ON public.fabrication_ecran_suivi FROM PUBLIC, anon, authenticated, service_role;

-- 2. Prénom nettoyé : lettres, espace, tiret, apostrophe ; jamais de chiffre ; 40 caractères ; vide = aucun prénom.
CREATE FUNCTION public.fabrication_ecran_prenom_interne(_prenom text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
 SELECT CASE WHEN x.v ~ '[[:alpha:]]' THEN x.v END FROM (
  SELECT btrim(left(btrim(regexp_replace(regexp_replace(normalize(coalesce(_prenom,''),NFC),
   '[^[:alpha:] ''’-]','','g'),' +',' ','g')),40)) AS v) x;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_prenom_interne(text) FROM PUBLIC, anon, authenticated;

-- 3. Lecture du suivi d'un chantier pour un métier : pièces affichées, commencées et pas encore terminées.
CREATE FUNCTION public.fabrication_ecran_suivi(_empreinte text,_metier integer,_affaire uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier);
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.piece_id,'commence_le',s.commence_le,
   'commence_par',s.commence_par,'faits',s.faits) ORDER BY s.piece_id),'[]'::jsonb)
  FROM public.fabrication_ecran_suivi s
  JOIN public.fabrication_pieces p ON p.id=s.piece_id AND p.supprime_le IS NULL AND NOT p.est_groupe
  JOIN public.fabrication_affichages f ON f.affaire_id=p.affaire_id AND f.affiche
  JOIN public.affaires a ON a.id=p.affaire_id AND a.phase='signe' AND a.archived_at IS NULL
  JOIN public.fabrication_piece_metiers m ON m.piece_id=s.piece_id AND m.metier_id=s.metier_id AND m.actif AND m.statut='a_faire'
  WHERE p.affaire_id=_affaire AND s.metier_id=_metier);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_suivi(text,integer,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_suivi(text,integer,uuid) TO service_role;

-- 4. « Je commence » : la première tablette gagne ; la seconde reçoit qui et quand, sans rien changer.
CREATE FUNCTION public.fabrication_ecran_commencer(_empreinte text,_metier integer,_piece uuid,_prenom text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE s public.fabrication_ecran_sessions; p public.fabrication_pieces; m public.fabrication_piece_metiers;
 x public.fabrication_ecran_suivi; nom text;
BEGIN
 IF _piece IS NULL THEN RAISE EXCEPTION 'Pièce requise'; END IF;
 s:=public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 -- Même verrou que fabrication_ecran_terminer, puis relecture.
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO m FROM public.fabrication_piece_metiers WHERE piece_id=_piece AND metier_id=_metier AND actif FOR UPDATE;
 IF m.statut='termine' THEN
  RETURN jsonb_build_object('deja_termine',true,'deja_commence',false,'par',m.termine_par_libelle,'quand',m.termine_le);
 END IF;
 SELECT * INTO x FROM public.fabrication_ecran_suivi WHERE piece_id=_piece AND metier_id=_metier;
 IF x.piece_id IS NOT NULL THEN
  RETURN jsonb_build_object('deja_termine',false,'deja_commence',true,'par',x.commence_par,'quand',x.commence_le);
 END IF;
 nom:=coalesce(public.fabrication_ecran_prenom_interne(_prenom),
  (SELECT left(btrim(libelle),40) FROM public.fabrication_ecran_postes WHERE id=s.poste_id));
 INSERT INTO public.fabrication_ecran_suivi(piece_id,metier_id,commence_par) VALUES(_piece,_metier,nom) RETURNING * INTO x;
 RETURN jsonb_build_object('deja_termine',false,'deja_commence',false,'par',x.commence_par,'quand',x.commence_le);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_commencer(text,integer,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_commencer(text,integer,uuid,text) TO service_role;

-- 5. « Pas commencé » : remise à zéro (rien à faire si le métier est déjà terminé, pour que l'annulation retrouve le suivi).
CREATE FUNCTION public.fabrication_ecran_pas_commence(_empreinte text,_metier integer,_piece uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE p public.fabrication_pieces;
BEGIN
 IF _piece IS NULL THEN RAISE EXCEPTION 'Pièce requise'; END IF;
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 DELETE FROM public.fabrication_ecran_suivi x WHERE x.piece_id=_piece AND x.metier_id=_metier
  AND EXISTS(SELECT 1 FROM public.fabrication_piece_metiers m WHERE m.piece_id=_piece AND m.metier_id=_metier AND m.statut='a_faire');
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_pas_commence(text,integer,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_pas_commence(text,integer,uuid) TO service_role;

-- 6. « 2 sur 4 » : l'écran envoie un écart (+3, -1), jamais un total : deux tablettes qui comptent en même temps s'ajoutent.
-- Chaque envoi porte son numéro : le même envoi reçu deux fois compte une seule fois. Le nombre reste entre 0 et la quantité.
-- Quantité entière de 2 à 200 seulement. Compter sur une pièce pas commencée la commence. Rien ne se termine tout seul.
CREATE FUNCTION public.fabrication_ecran_compter(_empreinte text,_metier integer,_piece uuid,_ecart integer,_operation uuid,_prenom text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE s public.fabrication_ecran_sessions; p public.fabrication_pieces; m public.fabrication_piece_metiers;
 x public.fabrication_ecran_suivi; nom text; q integer;
BEGIN
 IF _piece IS NULL OR _operation IS NULL THEN RAISE EXCEPTION 'Pièce et numéro d''envoi requis'; END IF;
 s:=public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 IF p.quantite<>trunc(p.quantite) OR p.quantite NOT BETWEEN 2 AND 200 OR _ecart IS NULL OR _ecart NOT BETWEEN -200 AND 200
 THEN RAISE EXCEPTION 'Compte impossible pour cette pièce'; END IF;
 q:=p.quantite::integer;
 SELECT * INTO m FROM public.fabrication_piece_metiers WHERE piece_id=_piece AND metier_id=_metier AND actif FOR UPDATE;
 IF m.statut='termine' THEN
  RETURN jsonb_build_object('deja_termine',true,'deja_commence',false,'par',m.termine_par_libelle,'quand',m.termine_le);
 END IF;
 SELECT * INTO x FROM public.fabrication_ecran_suivi WHERE piece_id=_piece AND metier_id=_metier;
 IF x.piece_id IS NULL THEN
  IF _ecart<=0 THEN RETURN jsonb_build_object('deja_termine',false,'deja_commence',false,'par',NULL,'quand',NULL,'faits',0); END IF;
  nom:=coalesce(public.fabrication_ecran_prenom_interne(_prenom),
   (SELECT left(btrim(libelle),40) FROM public.fabrication_ecran_postes WHERE id=s.poste_id));
  INSERT INTO public.fabrication_ecran_suivi(piece_id,metier_id,commence_par,faits,operations)
   VALUES(_piece,_metier,nom,least(q,_ecart),ARRAY[_operation]) RETURNING * INTO x;
 ELSIF NOT _operation=ANY(x.operations) THEN
  UPDATE public.fabrication_ecran_suivi y SET faits=least(q,greatest(0,least(q,y.faits)+_ecart)),
   operations=(ARRAY[_operation]||y.operations)[1:20],maj_le=clock_timestamp()
   WHERE y.piece_id=_piece AND y.metier_id=_metier RETURNING * INTO x;
 END IF;
 RETURN jsonb_build_object('deja_termine',false,'deja_commence',false,'par',x.commence_par,'quand',x.commence_le,'faits',least(q,x.faits));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_compter(text,integer,uuid,integer,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_compter(text,integer,uuid,integer,uuid,text) TO service_role;

-- 7. Comme fabrication_ecran_terminer (0162), avec « Prénom · Poste » comme libellé. termine_par reste la session :
-- l'annulation de 6 secondes (fabrication_ecran_annuler, inchangée) en dépend. Sans prénom : libellé du poste seul.
CREATE FUNCTION public.fabrication_ecran_terminer_par(_empreinte text,_metier integer,_piece uuid,_prenom text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE s public.fabrication_ecran_sessions; p public.fabrication_pieces; m public.fabrication_piece_metiers;
 v uuid; lib text; nom text; t timestamptz;
BEGIN
 IF _piece IS NULL THEN RAISE EXCEPTION 'Pièce requise'; END IF;
 s:=public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece;
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||p.affaire_id::text,0));
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO m FROM public.fabrication_piece_metiers WHERE piece_id=_piece AND metier_id=_metier AND actif FOR UPDATE;
 IF m.statut='termine' THEN RETURN jsonb_build_object('deja_termine',true,'par',m.termine_par_libelle,'quand',m.termine_le); END IF;
 SELECT libelle INTO lib FROM public.fabrication_ecran_postes WHERE id=s.poste_id;
 nom:=public.fabrication_ecran_prenom_interne(_prenom);
 IF nom IS NOT NULL THEN lib:=nom||' · '||lib; END IF;
 v:=gen_random_uuid();t:=clock_timestamp();
 UPDATE public.fabrication_piece_metiers SET statut='termine',validation_id=v,termine_le=t,termine_par=s.id,termine_par_libelle=lib
 WHERE piece_id=_piece AND metier_id=_metier;
 INSERT INTO public.fabrication_journal(affaire_id,piece_id,metier_id,evenement,acteur_id,acteur_libelle,code_piece,nom_piece,reference_operation)
 VALUES(p.affaire_id,p.id,_metier,'termine',s.id,lib,p.code,p.nom,v);
 RETURN jsonb_build_object('deja_termine',false,'par',lib,'quand',t,'validation_id',v,'annuler_jusqua',t+interval '6 seconds');
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_terminer_par(text,integer,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_terminer_par(text,integer,uuid,text) TO service_role;

-- 8. Aperçu du bureau : même suivi, sous le compte connecté (mêmes rôles que fabrication_ecran_apercu_chaines),
-- en lecture seule (STABLE), jamais pour un accès par connecteur.
CREATE FUNCTION public.fabrication_ecran_apercu_suivi(_metier integer,_affaire uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE u uuid := auth.uid();
BEGIN
 IF u IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=u
   AND r.role::text IN ('admin','chef_chantier','atelier_chef','bureau_etude'))
 THEN RAISE EXCEPTION 'Aperçu réservé aux admins, chefs et bureau d''études' USING ERRCODE='42501'; END IF;
 IF _metier IS NULL OR _metier NOT IN (1,2,3,4,5,9)
 THEN RAISE EXCEPTION 'Métier non autorisé' USING ERRCODE='42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.piece_id,'commence_le',s.commence_le,
   'commence_par',s.commence_par,'faits',s.faits) ORDER BY s.piece_id),'[]'::jsonb)
  FROM public.fabrication_ecran_suivi s
  JOIN public.fabrication_pieces p ON p.id=s.piece_id AND p.supprime_le IS NULL AND NOT p.est_groupe
  JOIN public.fabrication_affichages f ON f.affaire_id=p.affaire_id AND f.affiche
  JOIN public.affaires a ON a.id=p.affaire_id AND a.phase='signe' AND a.archived_at IS NULL
  JOIN public.fabrication_piece_metiers m ON m.piece_id=s.piece_id AND m.metier_id=s.metier_id AND m.actif AND m.statut='a_faire'
  WHERE p.affaire_id=_affaire AND s.metier_id=_metier);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_apercu_suivi(integer,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_apercu_suivi(integer,uuid) TO authenticated;

-- 9. Pièce rouverte, supprimée ou éclatée : le suivi repart de zéro. Lu dans le journal, que ces gestes
-- (bureau, Mon atelier, Claude) écrivent déjà. Une annulation (« annule ») le conserve. Une copie (« duplique »)
-- est une pièce nouvelle, sans suivi. Ne bloque jamais le geste d'origine.
CREATE FUNCTION public.fabrication_ecran_suivi_zero()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 DELETE FROM public.fabrication_ecran_suivi WHERE piece_id=NEW.piece_id
  AND (NEW.evenement<>'rouvert' OR NEW.metier_id IS NULL OR metier_id=NEW.metier_id);
 RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_suivi_zero() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fabrication_ecran_suivi_zero AFTER INSERT ON public.fabrication_journal
 FOR EACH ROW WHEN (NEW.evenement IN ('rouvert','supprime','eclate') AND NEW.piece_id IS NOT NULL)
 EXECUTE FUNCTION public.fabrication_ecran_suivi_zero();

-- 10. La table sonne comme les validations : mêmes sujets privés par métier, message vide.
CREATE FUNCTION public.fabrication_ecran_suivi_statement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid[];
BEGIN
 IF TG_OP='DELETE' THEN
  SELECT array_agg(DISTINCT p.affaire_id) INTO a FROM suivi_anciennes x JOIN public.fabrication_pieces p ON p.id=x.piece_id;
 ELSE
  SELECT array_agg(DISTINCT p.affaire_id) INTO a FROM suivi_nouvelles x JOIN public.fabrication_pieces p ON p.id=x.piece_id;
 END IF;
 IF a IS NOT NULL THEN PERFORM public.fabrication_ecran_notifier_interne(a); END IF;
 RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_suivi_statement() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fabrication_ecran_suivi_ajout AFTER INSERT ON public.fabrication_ecran_suivi
 REFERENCING NEW TABLE AS suivi_nouvelles FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_suivi_statement();
CREATE TRIGGER fabrication_ecran_suivi_modification AFTER UPDATE ON public.fabrication_ecran_suivi
 REFERENCING NEW TABLE AS suivi_nouvelles FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_suivi_statement();
CREATE TRIGGER fabrication_ecran_suivi_retrait AFTER DELETE ON public.fabrication_ecran_suivi
 REFERENCING OLD TABLE AS suivi_anciennes FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_suivi_statement();

-- FIN PROPOSITION.

-- ═══════════ RETOUR EN ARRIÈRE (sur décision seulement) ═══════════
-- Les lignes ci-dessous, une fois décommentées, retirent tout ce que ce fichier ajoute. L'écran revient seul
-- à son état d'avant. Les libellés « Prénom · Poste » déjà écrits sur des validations et dans le journal restent
-- (le journal ne se modifie pas) ; le suivi en cours (commencé, faits) est perdu.
--RETOUR DROP TRIGGER fabrication_ecran_suivi_zero ON public.fabrication_journal;
--RETOUR DROP FUNCTION public.fabrication_ecran_suivi_zero();
--RETOUR DROP FUNCTION public.fabrication_ecran_apercu_suivi(integer,uuid);
--RETOUR DROP FUNCTION public.fabrication_ecran_terminer_par(text,integer,uuid,text);
--RETOUR DROP FUNCTION public.fabrication_ecran_compter(text,integer,uuid,integer,uuid,text);
--RETOUR DROP FUNCTION public.fabrication_ecran_pas_commence(text,integer,uuid);
--RETOUR DROP FUNCTION public.fabrication_ecran_commencer(text,integer,uuid,text);
--RETOUR DROP FUNCTION public.fabrication_ecran_suivi(text,integer,uuid);
--RETOUR DROP TABLE public.fabrication_ecran_suivi;
--RETOUR DROP FUNCTION public.fabrication_ecran_suivi_statement();
--RETOUR DROP FUNCTION public.fabrication_ecran_prenom_interne(text);
