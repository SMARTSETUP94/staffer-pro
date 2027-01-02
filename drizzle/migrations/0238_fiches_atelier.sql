-- PROPOSITION À APPROUVER PAR GABIN — NON APPLIQUÉE. Lot 2.27, tablette d'atelier : Réunir, Monter, Guide.
--
-- PARTIE A, ADDITIVE : deux tables, dix fonctions, deux déclencheurs sur une table nouvelle.
-- Aucune fonction, policy, contrainte ou donnée existante n'est modifiée. Les lectures des écrans gardent leur forme.
-- PARTIE B, LE CONNECTEUR : trois fonctions existantes reçoivent chacune un ajout, au mot près, dans leur définition
-- du moment. Si le texte attendu n'y est pas une seule fois, tout s'arrête et rien n'est appliqué.
-- Tant que ce fichier n'est pas appliqué, les fonctions manquent (PGRST202) : l'écran reste comme aujourd'hui.
--
-- Une fiche dit ce qu'il faut réunir et comment monter. Ni prix, ni heure, ni lien. Une ligne cochée garde un prénom,
-- jamais une heure : rien ne mesure le travail d'une personne.
-- Retour en arrière : section en fin de fichier.

-- ═══════════ PARTIE A ═══════════
-- 1. Une fiche active par pièce et par genre. Une fiche remplacée est retirée, jamais effacée.
-- « debit » (chantier entier) et « finition » servent au lot suivant : la table les accepte, le dépôt les refuse encore.
CREATE TABLE public.fabrication_fiches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 affaire_id uuid NOT NULL REFERENCES public.affaires(id),
 piece_id uuid REFERENCES public.fabrication_pieces(id),
 genre text NOT NULL CHECK (genre IN ('montage','debit','finition')),
 contenu jsonb NOT NULL CHECK (jsonb_typeof(contenu)='object'),
 empreinte text NOT NULL,
 cree_par uuid NOT NULL,
 cree_le timestamptz NOT NULL DEFAULT clock_timestamp(),
 retire_par uuid,
 retire_le timestamptz,
 CHECK ((genre='debit')=(piece_id IS NULL))
);
CREATE UNIQUE INDEX fabrication_fiches_active_piece ON public.fabrication_fiches(piece_id,genre) WHERE retire_le IS NULL AND piece_id IS NOT NULL;
CREATE UNIQUE INDEX fabrication_fiches_active_chantier ON public.fabrication_fiches(affaire_id,genre) WHERE retire_le IS NULL AND piece_id IS NULL;
CREATE INDEX fabrication_fiches_affaire ON public.fabrication_fiches(affaire_id);
ALTER TABLE public.fabrication_fiches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fabrication_fiches FROM PUBLIC, anon, authenticated, service_role;

-- 2. Les lignes cochées d'une fiche. Fiche remplacée = nouvelle fiche, donc rien de coché.
CREATE TABLE public.fabrication_fiche_coches (
 fiche_id uuid NOT NULL REFERENCES public.fabrication_fiches(id) ON DELETE CASCADE,
 cle text NOT NULL CHECK (length(cle) BETWEEN 3 AND 60),
 par text NOT NULL CHECK (length(par) BETWEEN 1 AND 40),
 PRIMARY KEY (fiche_id,cle)
);
ALTER TABLE public.fabrication_fiche_coches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fabrication_fiche_coches FROM PUBLIC, anon, authenticated, service_role;
-- Aucune policy et aucun droit sur les deux tables : seules les fonctions ci-dessous lisent et écrivent.

-- 3. Lecture commune : la fiche active et ses lignes cochées, sans son contenu. Rien = NULL.
CREATE FUNCTION public.fabrication_fiche_etat_interne(_piece uuid,_genre text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT jsonb_build_object('id',f.id,'cree_le',f.cree_le,'coches',(SELECT coalesce(jsonb_agg(
   jsonb_build_object('cle',c.cle,'par',c.par) ORDER BY c.cle),'[]'::jsonb) FROM public.fabrication_fiche_coches c WHERE c.fiche_id=f.id))
 FROM public.fabrication_fiches f WHERE f.piece_id=_piece AND f.genre=_genre AND f.retire_le IS NULL;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_fiche_etat_interne(uuid,text) FROM PUBLIC, anon, authenticated, service_role;

-- 4. Tablette : quelle fiche est active et ce qui est coché (léger, relu souvent), puis son contenu (une fois par fiche).
CREATE FUNCTION public.fabrication_ecran_fiche(_empreinte text,_metier integer,_piece uuid,_genre text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF _piece IS NULL THEN RAISE EXCEPTION 'Pièce requise'; END IF;
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 RETURN public.fabrication_fiche_etat_interne(_piece,_genre);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_fiche(text,integer,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_fiche(text,integer,uuid,text) TO service_role;

CREATE FUNCTION public.fabrication_ecran_fiche_contenu(_empreinte text,_metier integer,_piece uuid,_fiche uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF _piece IS NULL THEN RAISE EXCEPTION 'Pièce requise'; END IF;
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 RETURN (SELECT f.contenu FROM public.fabrication_fiches f WHERE f.id=_fiche AND f.piece_id=_piece AND f.retire_le IS NULL);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_fiche_contenu(text,integer,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_fiche_contenu(text,integer,uuid,uuid) TO service_role;

-- 5. La clé d'une ligne appartient-elle à cette fiche ? p:repère, q:quincaillerie, o:outil, m:module:exemplaire.
CREATE FUNCTION public.fabrication_fiche_cle_interne(_contenu jsonb,_cle text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
 SELECT CASE
  WHEN _cle ~ '^p:' THEN EXISTS(SELECT 1 FROM jsonb_array_elements(_contenu#>'{reunir,pieces}') x WHERE left('p:'||(x->>'r'),60)=_cle)
  WHEN _cle ~ '^q:' THEN EXISTS(SELECT 1 FROM jsonb_array_elements(_contenu#>'{reunir,quinc}') x WHERE left('q:'||(x->>'n'),60)=_cle)
  WHEN _cle ~ '^o:' THEN EXISTS(SELECT 1 FROM jsonb_array_elements_text(_contenu#>'{reunir,outils}') x WHERE left('o:'||x,60)=_cle)
  WHEN _cle ~ '^m:\d{1,2}:[1-9]\d{0,2}$' THEN split_part(_cle,':',3)::integer<=coalesce((_contenu#>>ARRAY['modules',split_part(_cle,':',2),'q'])::integer,0)
  ELSE false END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_fiche_cle_interne(jsonb,text) FROM PUBLIC, anon, authenticated, service_role;

-- 6. Cocher, décocher. Deux fois le même geste ne change rien ; la première tablette garde son prénom.
-- Une fiche remplacée entre-temps : rien n'est écrit, la réponse le dit et la tablette relit.
CREATE FUNCTION public.fabrication_ecran_fiche_cocher(_empreinte text,_metier integer,_piece uuid,_fiche uuid,_cle text,_coche boolean,_prenom text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE s public.fabrication_ecran_sessions; f public.fabrication_fiches; nom text;
BEGIN
 IF _piece IS NULL OR _fiche IS NULL OR _cle IS NULL OR _coche IS NULL THEN RAISE EXCEPTION 'Ligne requise'; END IF;
 s:=public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO f FROM public.fabrication_fiches WHERE id=_fiche AND piece_id=_piece AND retire_le IS NULL FOR SHARE;
 IF f.id IS NULL THEN RETURN jsonb_build_object('remplacee',true,'coches','[]'::jsonb); END IF;
 IF NOT public.fabrication_fiche_cle_interne(f.contenu,_cle) THEN RAISE EXCEPTION 'Ligne absente de la fiche'; END IF;
 IF _coche THEN
  nom:=coalesce(public.fabrication_ecran_prenom_interne(_prenom),
   (SELECT left(btrim(libelle),40) FROM public.fabrication_ecran_postes WHERE id=s.poste_id));
  INSERT INTO public.fabrication_fiche_coches(fiche_id,cle,par) VALUES(_fiche,_cle,nom) ON CONFLICT DO NOTHING;
 ELSE
  DELETE FROM public.fabrication_fiche_coches WHERE fiche_id=_fiche AND cle=_cle;
 END IF;
 RETURN jsonb_build_object('remplacee',false,'coches',public.fabrication_fiche_etat_interne(_piece,f.genre)->'coches');
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_fiche_cocher(text,integer,uuid,uuid,text,boolean,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_fiche_cocher(text,integer,uuid,uuid,text,boolean,text) TO service_role;

-- 7. « Tout décocher » : ce qu'il faut réunir repart de zéro. Les modules déjà montés restent comptés.
CREATE FUNCTION public.fabrication_ecran_fiche_tout_decocher(_empreinte text,_metier integer,_piece uuid,_fiche uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE f public.fabrication_fiches;
BEGIN
 IF _piece IS NULL OR _fiche IS NULL THEN RAISE EXCEPTION 'Fiche requise'; END IF;
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT * INTO f FROM public.fabrication_fiches WHERE id=_fiche AND piece_id=_piece AND retire_le IS NULL FOR SHARE;
 IF f.id IS NULL THEN RETURN jsonb_build_object('remplacee',true,'coches','[]'::jsonb); END IF;
 DELETE FROM public.fabrication_fiche_coches WHERE fiche_id=_fiche AND cle !~ '^m:';
 RETURN jsonb_build_object('remplacee',false,'coches',public.fabrication_fiche_etat_interne(_piece,f.genre)->'coches');
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_fiche_tout_decocher(text,integer,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_fiche_tout_decocher(text,integer,uuid,uuid) TO service_role;

-- 8. Aperçu du bureau : les deux mêmes lectures (_fiche NULL : l'état ; sinon : le contenu), sous le compte connecté,
-- en lecture seule, jamais pour un accès par connecteur. Mêmes rôles que fabrication_ecran_apercu_suivi.
CREATE FUNCTION public.fabrication_ecran_apercu_fiche(_metier integer,_piece uuid,_genre text,_fiche uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE u uuid := auth.uid();
BEGIN
 IF u IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=u
   AND r.role::text IN ('admin','chef_chantier','atelier_chef','bureau_etude'))
 THEN RAISE EXCEPTION 'Aperçu réservé aux admins, chefs et bureau d''études' USING ERRCODE='42501'; END IF;
 IF _metier IS NULL OR _metier NOT IN (1,2,3,4,5,9)
 THEN RAISE EXCEPTION 'Métier non autorisé' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.fabrication_pieces p JOIN public.fabrication_affichages f ON f.affaire_id=p.affaire_id AND f.affiche
  JOIN public.affaires a ON a.id=p.affaire_id AND a.phase='signe' AND a.archived_at IS NULL
  JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.metier_id=_metier AND m.actif
  WHERE p.id=_piece AND p.supprime_le IS NULL AND NOT p.est_groupe)
 THEN RAISE EXCEPTION 'Pièce absente ou non affichée' USING ERRCODE='42501'; END IF;
 IF _fiche IS NULL THEN RETURN public.fabrication_fiche_etat_interne(_piece,_genre); END IF;
 RETURN (SELECT f.contenu FROM public.fabrication_fiches f WHERE f.id=_fiche AND f.piece_id=_piece AND f.genre=_genre AND f.retire_le IS NULL);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_apercu_fiche(integer,uuid,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_apercu_fiche(integer,uuid,text,uuid) TO authenticated;

-- 9. Quelles pièces d'un chantier ont une fiche, depuis quand, et combien de lignes y sont cochées. Ni contenu, ni prénom.
-- Mêmes droits que les autres lectures de fabrication (bureau et connecteur).
CREATE FUNCTION public.fabrication_fiches_lire(_affaire uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_assert(_affaire,'lire');
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('fiche_id',f.id,'piece_id',f.piece_id,'genre',f.genre,'cree_le',f.cree_le,
   'coches',(SELECT count(*) FROM public.fabrication_fiche_coches c WHERE c.fiche_id=f.id)) ORDER BY f.cree_le,f.id),'[]'::jsonb)
  FROM public.fabrication_fiches f LEFT JOIN public.fabrication_pieces p ON p.id=f.piece_id
  WHERE f.affaire_id=_affaire AND f.retire_le IS NULL AND (f.piece_id IS NULL OR p.supprime_le IS NULL));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_fiches_lire(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_fiches_lire(uuid) TO authenticated;

-- 10. Déposer, remplacer ou retirer (_contenu NULL). Le connecteur a déjà contrôlé la fiche avec le schéma de l'application ;
-- la base revérifie l'essentiel, parce qu'un appel peut venir d'ailleurs. _vue : la fiche active montrée à l'aperçu (NULL : aucune) ;
-- si elle a changé depuis, l'aperçu montré à la personne n'est plus vrai et rien n'est écrit.
CREATE FUNCTION public.fabrication_fiche_deposer(_affaire uuid,_piece uuid,_genre text,_contenu jsonb,_vue uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE p public.fabrication_pieces; a public.fabrication_fiches; n uuid; e text; t text; c integer:=0;
BEGIN
 PERFORM public.fabrication_assert(_affaire,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||_affaire::text,0));
 IF _genre IS DISTINCT FROM 'montage' THEN RAISE EXCEPTION 'Genre de fiche refusé : seul « montage » est ouvert'; END IF;
 SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece AND affaire_id=_affaire AND supprime_le IS NULL;
 IF p.id IS NULL THEN RAISE EXCEPTION 'Pièce absente de ce chantier ou supprimée'; END IF;
 IF p.est_groupe THEN RAISE EXCEPTION 'Une fiche se rattache à une pièce, pas à un groupe'; END IF;
 SELECT * INTO a FROM public.fabrication_fiches WHERE piece_id=_piece AND genre=_genre AND retire_le IS NULL FOR UPDATE;
 IF a.id IS DISTINCT FROM _vue THEN RAISE EXCEPTION 'La fiche de cette pièce a changé depuis l''aperçu'; END IF;
 IF a.id IS NOT NULL THEN SELECT count(*) INTO c FROM public.fabrication_fiche_coches WHERE fiche_id=a.id; END IF;
 IF _contenu IS NULL THEN
  IF a.id IS NULL THEN RAISE EXCEPTION 'Aucune fiche à retirer sur cette pièce'; END IF;
  UPDATE public.fabrication_fiches SET retire_le=clock_timestamp(),retire_par=auth.uid() WHERE id=a.id;
  RETURN jsonb_build_object('fiche_id',a.id,'piece_id',_piece,'genre',_genre,'etat','retiree','coches_perdues',c);
 END IF;
 t:=_contenu::text;
 IF octet_length(t)>600000 THEN RAISE EXCEPTION 'Fiche trop lourde'; END IF;
 IF t ~* '[<>€]|https?:|www\.' THEN RAISE EXCEPTION 'Ni lien, ni balise, ni prix dans une fiche'; END IF;
 IF _contenu->>'genre' IS DISTINCT FROM _genre OR _contenu->>'version' IS DISTINCT FROM '1'
  OR coalesce(jsonb_typeof(_contenu->'modules'),'')<>'array' OR coalesce(jsonb_typeof(_contenu#>'{reunir,pieces}'),'')<>'array'
  OR coalesce(jsonb_typeof(_contenu#>'{reunir,quinc}'),'')<>'array' OR coalesce(jsonb_typeof(_contenu#>'{reunir,outils}'),'')<>'array'
 THEN RAISE EXCEPTION 'Fiche refusée : format inattendu'; END IF;
 e:=encode(extensions.digest(t,'sha256'),'hex');
 IF a.id IS NOT NULL AND a.empreinte=e THEN
  RETURN jsonb_build_object('fiche_id',a.id,'piece_id',_piece,'genre',_genre,'etat','identique','coches_perdues',0);
 END IF;
 IF a.id IS NOT NULL THEN UPDATE public.fabrication_fiches SET retire_le=clock_timestamp(),retire_par=auth.uid() WHERE id=a.id; END IF;
 INSERT INTO public.fabrication_fiches(affaire_id,piece_id,genre,contenu,empreinte,cree_par) VALUES(_affaire,_piece,_genre,_contenu,e,auth.uid()) RETURNING id INTO n;
 RETURN jsonb_build_object('fiche_id',n,'piece_id',_piece,'genre',_genre,'etat',CASE WHEN a.id IS NULL THEN 'ajoutee' ELSE 'remplacee' END,'coches_perdues',c);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_fiche_deposer(uuid,uuid,text,jsonb,uuid) FROM PUBLIC, anon, authenticated, service_role;

-- 11. Une fiche déposée, remplacée ou retirée sonne comme un plan : mêmes sujets privés par métier, message vide.
-- Cocher ne sonne pas : la tablette qui montre « Réunir » relit ses coches toute seule.
CREATE FUNCTION public.fabrication_fiches_statement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid[];
BEGIN
 SELECT array_agg(DISTINCT x.affaire_id) INTO a FROM fiches_nouvelles x;
 IF a IS NOT NULL THEN PERFORM public.fabrication_ecran_notifier_interne(a); END IF;
 RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_fiches_statement() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER fabrication_fiches_ajout AFTER INSERT ON public.fabrication_fiches
 REFERENCING NEW TABLE AS fiches_nouvelles FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_fiches_statement();
CREATE TRIGGER fabrication_fiches_retrait AFTER UPDATE ON public.fabrication_fiches
 REFERENCING NEW TABLE AS fiches_nouvelles FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_fiches_statement();

-- ═══════════ PARTIE B : LE CONNECTEUR ═══════════
-- 12. L'écriture confirmée, sur le modèle de mcp_fabrication_plan_rattacher. Hors d'une confirmation de cet outil, elle refuse.
CREATE FUNCTION public.mcp_fabrication_fiche_rattacher(_affaire_id uuid,_p jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $fn$
DECLARE k text;
BEGIN
 IF NOT public.mcp_outil_en_cours('fabrication_fiche_rattacher') THEN RAISE EXCEPTION 'Écriture MCP hors confirmation refusée'; END IF;
 FOR k IN SELECT jsonb_object_keys(_p) LOOP
  IF k NOT IN ('piece_id','genre','contenu','fiche_vue') THEN RAISE EXCEPTION 'Champ interdit'; END IF;
 END LOOP;
 IF NOT _p ? 'contenu' OR NOT _p ? 'fiche_vue' THEN RAISE EXCEPTION 'Fiche incomplète'; END IF;
 RETURN public.fabrication_fiche_deposer(_affaire_id,(_p->>'piece_id')::uuid,_p->>'genre',NULLIF(_p->'contenu','null'::jsonb),(_p->>'fiche_vue')::uuid);
END;
$fn$;
REVOKE ALL ON FUNCTION public.mcp_fabrication_fiche_rattacher(uuid,jsonb) FROM PUBLIC, anon, authenticated, service_role;
-- L'écriture confirmée s'exécute sous le rôle du distributeur du connecteur : lui seul peut appeler ces deux fonctions.
GRANT EXECUTE ON FUNCTION public.mcp_fabrication_fiche_rattacher(uuid,jsonb), public.fabrication_fiche_deposer(uuid,uuid,text,jsonb,uuid) TO mcp_business_rls;

-- 13. Trois ajouts, au mot près : le droit de l'outil (section Affaires, comme les plans), sa branche, et l'ouverture de la fabrication.
DO $ajouts$
DECLARE d text; r record;
BEGIN
 FOR r IN SELECT * FROM (VALUES
   ('public.mcp_assert_write(text)', $q$'fabrication_plan_rattacher','fabrication_piece_modifier'$q$, $q$'fabrication_plan_rattacher','fabrication_fiche_rattacher','fabrication_piece_modifier'$q$),
   ('public.mcp_dispatch_write(text,jsonb,uuid,uuid)', $q$ELSIF _tool='fabrication_piece_modifier' THEN$q$, $q$ELSIF _tool='fabrication_fiche_rattacher' THEN result:=mcp_fabrication_fiche_rattacher(_affaire_id,_p); ELSIF _tool='fabrication_piece_modifier' THEN$q$),
   ('public.mcp_fabrication_ouvert(text)', $q$'fabrication_plan_rattacher','fabrication_piece_modifier'$q$, $q$'fabrication_plan_rattacher','fabrication_fiche_rattacher','fabrication_piece_modifier'$q$)) t(fonction,avant,apres) LOOP
  d:=pg_get_functiondef(r.fonction::regprocedure);
  IF position('fabrication_fiche_rattacher' IN d)>0 THEN RAISE EXCEPTION '% contient déjà cet outil : migration arrêtée',r.fonction; END IF;
  IF (length(d)-length(replace(d,r.avant,'')))/length(r.avant)<>1 THEN RAISE EXCEPTION '% a changé depuis la lecture de référence : migration arrêtée',r.fonction; END IF;
  EXECUTE replace(d,r.avant,r.apres);
 END LOOP;
END $ajouts$;

-- 14. Le connecteur ne montre l'outil que lorsque cette partie est appliquée (même contrôle que mcp_heures_equipe_prete).
CREATE FUNCTION public.mcp_fiches_atelier_pretes()
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $fn$
 SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid='public.mcp_assert_write(text)'::regprocedure AND p.prosrc LIKE '%fabrication_fiche_rattacher%');
$fn$;
REVOKE ALL ON FUNCTION public.mcp_fiches_atelier_pretes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_fiches_atelier_pretes() TO authenticated;

-- FIN PROPOSITION.

-- ═══════════ RETOUR EN ARRIÈRE (sur décision seulement) ═══════════
-- Les lignes ci-dessous, une fois décommentées, retirent tout ce que ce fichier ajoute. L'écran revient seul à son état
-- d'avant. Les fiches et les lignes cochées sont perdues ; le Plateau sait refaire les fiches. Aucune autre donnée ne change.
--RETOUR DO $retour$
--RETOUR DECLARE d text; r record;
--RETOUR BEGIN
--RETOUR  FOR r IN SELECT * FROM (VALUES
--RETOUR    ('public.mcp_assert_write(text)', $q$'fabrication_fiche_rattacher',$q$),
--RETOUR    ('public.mcp_dispatch_write(text,jsonb,uuid,uuid)', $q$ELSIF _tool='fabrication_fiche_rattacher' THEN result:=mcp_fabrication_fiche_rattacher(_affaire_id,_p); $q$),
--RETOUR    ('public.mcp_fabrication_ouvert(text)', $q$'fabrication_fiche_rattacher',$q$)) t(fonction,ajout) LOOP
--RETOUR   d:=pg_get_functiondef(r.fonction::regprocedure);
--RETOUR   IF (length(d)-length(replace(d,r.ajout,'')))/length(r.ajout)<>1 THEN RAISE EXCEPTION '% a changé : retour arrêté',r.fonction; END IF;
--RETOUR   EXECUTE replace(d,r.ajout,'');
--RETOUR  END LOOP;
--RETOUR END $retour$;
--RETOUR DROP FUNCTION public.mcp_fiches_atelier_pretes();
--RETOUR DROP FUNCTION public.mcp_fabrication_fiche_rattacher(uuid,jsonb);
--RETOUR DROP FUNCTION public.fabrication_fiche_deposer(uuid,uuid,text,jsonb,uuid);
--RETOUR DROP FUNCTION public.fabrication_fiches_lire(uuid);
--RETOUR DROP FUNCTION public.fabrication_ecran_apercu_fiche(integer,uuid,text,uuid);
--RETOUR DROP FUNCTION public.fabrication_ecran_fiche_tout_decocher(text,integer,uuid,uuid);
--RETOUR DROP FUNCTION public.fabrication_ecran_fiche_cocher(text,integer,uuid,uuid,text,boolean,text);
--RETOUR DROP FUNCTION public.fabrication_ecran_fiche_contenu(text,integer,uuid,uuid);
--RETOUR DROP FUNCTION public.fabrication_ecran_fiche(text,integer,uuid,text);
--RETOUR DROP TABLE public.fabrication_fiche_coches;
--RETOUR DROP TABLE public.fabrication_fiches;
--RETOUR DROP FUNCTION public.fabrication_fiches_statement();
--RETOUR DROP FUNCTION public.fabrication_fiche_cle_interne(jsonb,text);
--RETOUR DROP FUNCTION public.fabrication_fiche_etat_interne(uuid,text);
