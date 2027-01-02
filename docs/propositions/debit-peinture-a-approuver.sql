-- PROPOSITION À APPROUVER PAR GABIN — NON APPLIQUÉE. Lot 2.29, tablette d'atelier : plan de débit du Numérique, teintes et faces à peindre.
--
-- À appliquer APRÈS docs/propositions/fiches-atelier-a-approuver.sql (lot 2.27), dont elle se sert. Sinon elle s'arrête.
-- ADDITIVE : trois tables, quatorze fonctions. Deux fonctions du lot 2.27 sont remplacées, à l'identique pour le montage :
--   fabrication_fiche_deposer      accepte aussi « debit » (le chantier entier) et « finition » (une pièce)
--   fabrication_fiche_cle_interne  accepte aussi une étape de peinture réglée par le chef
-- Aucune donnée existante n'est modifiée. Les lectures des tablettes déjà ouvertes gardent leur forme.
-- Tant que ce fichier n'est pas appliqué, les fonctions manquent (PGRST202) : l'écran reste comme au lot 2.27.
--
-- Ni prix, ni heure travaillée. Un panneau découpé garde le prénom de qui l'a dit ; la date sert à la base et ne sort pas.
-- Retour en arrière : section en fin de fichier.

DO $garde$
DECLARE r record;
BEGIN
 IF to_regclass('public.fabrication_fiches') IS NULL OR to_regprocedure('public.mcp_fiches_atelier_pretes()') IS NULL THEN RAISE EXCEPTION 'Appliquer d''abord la proposition du lot 2.27 (fiches-atelier-a-approuver.sql)'; END IF;
 IF to_regclass('public.fabrication_panneaux') IS NOT NULL THEN RAISE EXCEPTION 'Proposition déjà appliquée'; END IF;
 FOR r IN SELECT * FROM (VALUES ('public.fabrication_fiche_deposer(uuid,uuid,text,jsonb,uuid)','Genre de fiche refusé : seul « montage » est ouvert'),('public.fabrication_fiche_cle_interne(jsonb,text)','_cle ~ ''^m:')) t(fonction,repere) LOOP
  IF to_regprocedure(r.fonction) IS NULL OR position(r.repere IN (SELECT p.prosrc FROM pg_catalog.pg_proc p WHERE p.oid=to_regprocedure(r.fonction)))=0 THEN RAISE EXCEPTION '% n''est plus celle du lot 2.27 : migration arrêtée',r.fonction; END IF;
 END LOOP;
END $garde$;

-- 1. Les panneaux découpés. La clé vient du contenu du panneau : le même panneau garde son compte quand le plan est remplacé.
CREATE TABLE public.fabrication_panneaux (
 affaire_id uuid NOT NULL REFERENCES public.affaires(id),
 cle text NOT NULL CHECK (cle ~ '^[0-9a-f]{16}$'),
 faits integer NOT NULL CHECK (faits BETWEEN 0 AND 999),
 par text CHECK (length(par) BETWEEN 1 AND 40),
 maj_le timestamptz NOT NULL DEFAULT clock_timestamp(),
 operations uuid[] NOT NULL DEFAULT '{}', -- les vingt derniers gestes reçus : le même envoi, même renvoyé plus tard, ne compte qu'une fois
 PRIMARY KEY (affaire_id,cle)
);
ALTER TABLE public.fabrication_panneaux ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fabrication_panneaux FROM PUBLIC, anon, authenticated, service_role;

-- 2. La référence d'une teinte, choisie par le chef au bureau pour tout le chantier. La clé vient de la teinte du décor.
CREATE TABLE public.fabrication_teintes (
 affaire_id uuid NOT NULL REFERENCES public.affaires(id),
 cle text NOT NULL CHECK (cle ~ '^[0-9a-f]{16}$'),
 nuancier text NOT NULL CHECK (nuancier IN ('RAL','NCS','Pantone','libre')),
 code text NOT NULL CHECK (length(code) BETWEEN 1 AND 60 AND code=btrim(code) AND code !~* '[<>€]|https?:|www\.'),
 par text NOT NULL CHECK (length(par) BETWEEN 1 AND 40),
 choisi_par uuid NOT NULL,
 choisi_le timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (affaire_id,cle)
);
ALTER TABLE public.fabrication_teintes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fabrication_teintes FROM PUBLIC, anon, authenticated, service_role;

-- 3. Les étapes de peinture, réglées par le chef peinture. Vide au départ : l'onglet « Étapes » ne se montre pas.
CREATE TABLE public.fabrication_gammes (
 metier_id integer PRIMARY KEY CHECK (metier_id=3),
 etapes jsonb NOT NULL CHECK (jsonb_typeof(etapes)='array'),
 maj_par uuid NOT NULL,
 maj_le timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.fabrication_gammes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fabrication_gammes FROM PUBLIC, anon, authenticated, service_role;
-- Aucune policy et aucun droit sur les trois tables : seules les fonctions ci-dessous lisent et écrivent.

-- 4. Le plan de débit du chantier d'une pièce : lequel est actif, et combien d'exemplaires de chaque panneau sont découpés.
CREATE FUNCTION public.fabrication_debit_etat_interne(_affaire uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT jsonb_build_object('id',f.id,'cree_le',f.cree_le,'faits',(SELECT coalesce(jsonb_agg(jsonb_build_object('cle',x.cle,'faits',x.faits,'par',x.par) ORDER BY x.cle),'[]'::jsonb)
   FROM public.fabrication_panneaux x WHERE x.affaire_id=_affaire AND x.faits>0))
 FROM public.fabrication_fiches f WHERE f.affaire_id=_affaire AND f.genre='debit' AND f.piece_id IS NULL AND f.retire_le IS NULL;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_debit_etat_interne(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.fabrication_ecran_debit(_empreinte text,_metier integer,_piece uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF _piece IS NULL THEN RAISE EXCEPTION 'Pièce requise'; END IF;
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 RETURN public.fabrication_debit_etat_interne((SELECT p.affaire_id FROM public.fabrication_pieces p WHERE p.id=_piece));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_debit(text,integer,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_debit(text,integer,uuid) TO service_role;

CREATE FUNCTION public.fabrication_ecran_debit_contenu(_empreinte text,_metier integer,_piece uuid,_fiche uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF _piece IS NULL THEN RAISE EXCEPTION 'Pièce requise'; END IF;
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 RETURN (SELECT f.contenu FROM public.fabrication_fiches f JOIN public.fabrication_pieces p ON p.id=_piece AND p.affaire_id=f.affaire_id
  WHERE f.id=_fiche AND f.genre='debit' AND f.piece_id IS NULL AND f.retire_le IS NULL);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_debit_contenu(text,integer,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_debit_contenu(text,integer,uuid,uuid) TO service_role;

-- 5. Dire qu'un panneau est découpé. _de : le compte que la personne avait sous les yeux ; _a : le nouveau.
-- Le même envoi deux fois ne change rien. Si une autre tablette est passée entre-temps, rien n'est écrit et le vrai compte est rendu.
CREATE FUNCTION public.fabrication_ecran_panneau(_empreinte text,_metier integer,_piece uuid,_fiche uuid,_cle text,_de integer,_a integer,_operation uuid,_prenom text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE s public.fabrication_ecran_sessions; f public.fabrication_fiches; a uuid; n integer; c integer; o uuid[]; nom text; ecrit boolean:=true;
BEGIN
 IF _piece IS NULL OR _fiche IS NULL OR _cle IS NULL OR _de IS NULL OR _a IS NULL OR _operation IS NULL THEN RAISE EXCEPTION 'Panneau requis'; END IF;
 IF _metier IS DISTINCT FROM 4 THEN RAISE EXCEPTION 'Réservé au Numérique' USING ERRCODE='42501'; END IF;
 s:=public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 SELECT p.affaire_id INTO a FROM public.fabrication_pieces p WHERE p.id=_piece;
 SELECT * INTO f FROM public.fabrication_fiches WHERE id=_fiche AND affaire_id=a AND genre='debit' AND piece_id IS NULL AND retire_le IS NULL FOR SHARE;
 IF f.id IS NULL THEN RETURN jsonb_build_object('remplacee',true,'ecrit',false,'faits',coalesce(public.fabrication_debit_etat_interne(a)->'faits','[]'::jsonb)); END IF;
 SELECT (p->>'n')::integer INTO n FROM jsonb_array_elements(f.contenu->'lots') l, jsonb_array_elements(l->'pan') p WHERE p->>'cle'=_cle LIMIT 1;
 IF n IS NULL THEN RAISE EXCEPTION 'Panneau absent du plan'; END IF;
 IF _a NOT BETWEEN 0 AND n THEN RAISE EXCEPTION 'Compte impossible : % pour % exemplaires',_a,n; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('panneau:'||a::text||_cle,0));
 SELECT least(x.faits,n),x.operations INTO c,o FROM public.fabrication_panneaux x WHERE x.affaire_id=a AND x.cle=_cle;
 c:=coalesce(c,0);
 -- un geste déjà reçu, même renvoyé après celui d'une autre tablette, ne recommence rien
 IF NOT coalesce(_operation=ANY(o),false) THEN
  -- un geste parti d'un compte qui n'est plus le bon n'écrase rien : la tablette relit
  IF c<>_de THEN ecrit:=false;
  ELSIF c<>_a THEN
   nom:=coalesce(public.fabrication_ecran_prenom_interne(_prenom),(SELECT left(btrim(libelle),40) FROM public.fabrication_ecran_postes WHERE id=s.poste_id));
   INSERT INTO public.fabrication_panneaux AS x(affaire_id,cle,faits,par,operations) VALUES(a,_cle,_a,nom,ARRAY[_operation])
    ON CONFLICT (affaire_id,cle) DO UPDATE SET faits=EXCLUDED.faits,par=EXCLUDED.par,operations=(EXCLUDED.operations||x.operations)[1:20],maj_le=clock_timestamp();
  END IF;
 END IF;
 RETURN jsonb_build_object('remplacee',false,'ecrit',ecrit,'faits',public.fabrication_debit_etat_interne(a)->'faits');
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_panneau(text,integer,uuid,uuid,text,integer,integer,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_panneau(text,integer,uuid,uuid,text,integer,integer,uuid,text) TO service_role;

-- 6. Ce qui est déjà découpé pour une pièce, repère par repère : [découpées, en tout, nom]. Sert à « Réunir », en Menuiserie.
-- NULL : pas de plan de débit, ou cette pièce n'y est reliée à aucun objet.
CREATE FUNCTION public.fabrication_decoupe_interne(_piece uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 WITH f AS MATERIALIZED (SELECT d.affaire_id,d.contenu->'objets' AS objets,d.contenu->'pieces' AS pieces,d.contenu->'lots' AS lots FROM public.fabrication_fiches d
   JOIN public.fabrication_pieces p ON p.affaire_id=d.affaire_id AND p.id=_piece WHERE d.genre='debit' AND d.piece_id IS NULL AND d.retire_le IS NULL),
 siennes AS MATERIALIZED (SELECT x.key AS repere,x.value->>'n' AS nom FROM f, jsonb_each(f.pieces) x
   WHERE x.value->>'o' IN (SELECT o.key FROM f, jsonb_each(f.objets) o WHERE o.value->>'piece'=_piece::text)),
 panneaux AS MATERIALIZED (SELECT f.affaire_id,p->>'cle' AS cle,(p->>'n')::integer AS n,p->'pl' AS pl FROM f, jsonb_array_elements(f.lots) l, jsonb_array_elements(l->'pan') p),
 comptes AS (SELECT s.repere,s.nom,sum(least(coalesce(x.faits,0),p.n))::integer AS faits,sum(p.n)::integer AS total
   FROM panneaux p CROSS JOIN LATERAL jsonb_array_elements(p.pl) q JOIN siennes s ON s.repere=q->>0 LEFT JOIN public.fabrication_panneaux x ON x.affaire_id=p.affaire_id AND x.cle=p.cle GROUP BY s.repere,s.nom)
 SELECT jsonb_object_agg(c.repere,jsonb_build_array(c.faits,c.total,c.nom)) FROM comptes c;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_decoupe_interne(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.fabrication_ecran_decoupe(_empreinte text,_metier integer,_piece uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF _piece IS NULL THEN RAISE EXCEPTION 'Pièce requise'; END IF;
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 RETURN public.fabrication_decoupe_interne(_piece);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_decoupe(text,integer,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_decoupe(text,integer,uuid) TO service_role;

-- 7. La finition d'une pièce : sa fiche, les références choisies, les étapes réglées, celles qui sont faites, et la surface
-- de chaque teinte sur tout le chantier. Le contenu de la fiche se lit par fabrication_ecran_fiche_contenu (lot 2.27).
CREATE FUNCTION public.fabrication_finition_etat_interne(_piece uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT jsonb_build_object('id',f.id,'cree_le',f.cree_le,
  'coches',(SELECT coalesce(jsonb_agg(jsonb_build_object('cle',c.cle,'par',c.par) ORDER BY c.cle),'[]'::jsonb) FROM public.fabrication_fiche_coches c WHERE c.fiche_id=f.id),
  'references',(SELECT coalesce(jsonb_agg(jsonb_build_object('cle',t.cle,'nuancier',t.nuancier,'code',t.code,'par',t.par) ORDER BY t.cle),'[]'::jsonb) FROM public.fabrication_teintes t WHERE t.affaire_id=f.affaire_id),
  'etapes',coalesce((SELECT g.etapes FROM public.fabrication_gammes g WHERE g.metier_id=3),'[]'::jsonb),
  'chantier',(SELECT coalesce(jsonb_agg(to_jsonb(z) ORDER BY z.m2 DESC,z.cle),'[]'::jsonb) FROM (
    SELECT t->>'cle' AS cle,min(t->>'demande') AS demande,min(t->>'ecran') AS ecran,min(t->>'finition') AS finition,round(sum((t->>'m2')::numeric),1) AS m2,count(DISTINCT x.piece_id)::integer AS objets
    FROM public.fabrication_fiches x JOIN public.fabrication_pieces p ON p.id=x.piece_id AND p.supprime_le IS NULL, jsonb_array_elements(x.contenu->'teintes') t
    WHERE x.affaire_id=f.affaire_id AND x.genre='finition' AND x.retire_le IS NULL AND (t->>'peinture')::boolean GROUP BY t->>'cle') z))
 FROM public.fabrication_fiches f WHERE f.piece_id=_piece AND f.genre='finition' AND f.retire_le IS NULL;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_finition_etat_interne(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.fabrication_ecran_finition(_empreinte text,_metier integer,_piece uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF _piece IS NULL THEN RAISE EXCEPTION 'Pièce requise'; END IF;
 PERFORM public.fabrication_ecran_assert_interne(_empreinte,_metier,_piece);
 RETURN public.fabrication_finition_etat_interne(_piece);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_finition(text,integer,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_finition(text,integer,uuid) TO service_role;

-- 8. Aperçu du bureau : les mêmes lectures, sous le compte connecté, en lecture seule, jamais par le connecteur.
-- _quoi : debit, debit_contenu (avec _fiche), decoupe, finition. Mêmes rôles et même pièce affichée que fabrication_ecran_apercu_fiche.
CREATE FUNCTION public.fabrication_ecran_apercu_atelier(_metier integer,_piece uuid,_quoi text,_fiche uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE u uuid := auth.uid(); a uuid;
BEGIN
 IF u IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=u
   AND r.role::text IN ('admin','chef_chantier','atelier_chef','bureau_etude'))
 THEN RAISE EXCEPTION 'Aperçu réservé aux admins, chefs et bureau d''études' USING ERRCODE='42501'; END IF;
 IF _metier IS NULL OR _metier NOT IN (1,2,3,4,5,9) THEN RAISE EXCEPTION 'Métier non autorisé' USING ERRCODE='42501'; END IF;
 SELECT p.affaire_id INTO a FROM public.fabrication_pieces p JOIN public.fabrication_affichages f ON f.affaire_id=p.affaire_id AND f.affiche
  JOIN public.affaires x ON x.id=p.affaire_id AND x.phase='signe' AND x.archived_at IS NULL
  JOIN public.fabrication_piece_metiers m ON m.piece_id=p.id AND m.metier_id=_metier AND m.actif
  WHERE p.id=_piece AND p.supprime_le IS NULL AND NOT p.est_groupe;
 IF a IS NULL THEN RAISE EXCEPTION 'Pièce absente ou non affichée' USING ERRCODE='42501'; END IF;
 RETURN CASE _quoi
  WHEN 'debit' THEN public.fabrication_debit_etat_interne(a)
  WHEN 'debit_contenu' THEN (SELECT f.contenu FROM public.fabrication_fiches f WHERE f.id=_fiche AND f.affaire_id=a AND f.genre='debit' AND f.piece_id IS NULL AND f.retire_le IS NULL)
  WHEN 'decoupe' THEN public.fabrication_decoupe_interne(_piece)
  WHEN 'finition' THEN public.fabrication_finition_etat_interne(_piece) END;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_apercu_atelier(integer,uuid,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_apercu_atelier(integer,uuid,text,uuid) TO authenticated;

-- 9. Au bureau : les teintes à peindre d'un chantier, leur référence dans le décor et celle que le chef a choisie.
CREATE FUNCTION public.fabrication_teintes_lire(_affaire uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_assert(_affaire,'lire');
 RETURN (SELECT coalesce(jsonb_agg(to_jsonb(z)||jsonb_build_object('choisie',(SELECT jsonb_build_object('nuancier',c.nuancier,'code',c.code,'par',c.par)
   FROM public.fabrication_teintes c WHERE c.affaire_id=_affaire AND c.cle=z.cle)) ORDER BY z.m2 DESC,z.cle),'[]'::jsonb) FROM (
  SELECT t->>'cle' AS cle,min(t->>'demande') AS demande,min(t->>'ecran') AS ecran,min(t->>'finition') AS finition,round(sum((t->>'m2')::numeric),1) AS m2,
   jsonb_agg(DISTINCT p.nom) AS objets,(array_agg(t->'reference') FILTER (WHERE jsonb_typeof(t->'reference')='object'))[1] AS decor
  FROM public.fabrication_fiches x JOIN public.fabrication_pieces p ON p.id=x.piece_id AND p.supprime_le IS NULL, jsonb_array_elements(x.contenu->'teintes') t
  WHERE x.affaire_id=_affaire AND x.genre='finition' AND x.retire_le IS NULL AND (t->>'peinture')::boolean GROUP BY t->>'cle') z);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_teintes_lire(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_teintes_lire(uuid) TO authenticated;

-- Choisir la référence d'une teinte pour tout le chantier, ou revenir à celle du décor (_code NULL). Jamais par le connecteur.
CREATE FUNCTION public.fabrication_teinte_choisir(_affaire uuid,_cle text,_nuancier text,_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE c text := NULLIF(btrim(coalesce(_code,'')),''); nom text;
BEGIN
 IF auth.jwt()->>'client_id' IS NOT NULL THEN RAISE EXCEPTION 'À choisir dans Staffing' USING ERRCODE='42501'; END IF;
 PERFORM public.fabrication_assert(_affaire,'modifier');
 IF NOT EXISTS (SELECT 1 FROM public.fabrication_fiches x, jsonb_array_elements(x.contenu->'teintes') t WHERE x.affaire_id=_affaire AND x.genre='finition' AND x.retire_le IS NULL AND t->>'cle'=_cle)
 THEN RAISE EXCEPTION 'Teinte absente de ce chantier'; END IF;
 IF c IS NULL THEN DELETE FROM public.fabrication_teintes WHERE affaire_id=_affaire AND cle=_cle;
 ELSE
  IF _nuancier IS NULL OR _nuancier NOT IN ('RAL','NCS','Pantone','libre') THEN RAISE EXCEPTION 'Nuancier inconnu'; END IF;
  IF length(c)>60 OR c ~* '[<>€]|https?:|www\.' THEN RAISE EXCEPTION 'Référence refusée : du texte court, sans lien ni prix'; END IF;
  IF _nuancier='RAL' AND c !~* '^(RAL\s*)?(DESIGN\s*)?\d{3,4}([\s-]?\d{2}[\s-]?\d{2})?$' THEN RAISE EXCEPTION 'Une référence RAL a quatre chiffres'; END IF;
  SELECT coalesce(NULLIF(left(split_part(btrim(p.full_name),' ',1),40),''),'Le chef') INTO nom FROM public.profiles p WHERE p.id=auth.uid();
  INSERT INTO public.fabrication_teintes(affaire_id,cle,nuancier,code,par,choisi_par) VALUES(_affaire,_cle,_nuancier,c,coalesce(nom,'Le chef'),auth.uid())
   ON CONFLICT (affaire_id,cle) DO UPDATE SET nuancier=EXCLUDED.nuancier,code=EXCLUDED.code,par=EXCLUDED.par,choisi_par=EXCLUDED.choisi_par,choisi_le=clock_timestamp();
 END IF;
 PERFORM public.fabrication_ecran_notifier_interne(ARRAY[_affaire]);
 RETURN public.fabrication_teintes_lire(_affaire);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_teinte_choisir(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_teinte_choisir(uuid,text,text,text) TO authenticated;

-- 10. Les étapes de peinture : lues par ceux qui lisent l'aperçu, réglées par le chef d'atelier ou un administrateur.
CREATE FUNCTION public.fabrication_gamme_lire(_metier integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text IN ('admin','chef_chantier','atelier_chef','bureau_etude'))
 THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT g.etapes FROM public.fabrication_gammes g WHERE g.metier_id=_metier),'[]'::jsonb);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_gamme_lire(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_gamme_lire(integer) TO authenticated;

CREATE FUNCTION public.fabrication_gamme_ecrire(_metier integer,_etapes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE propre jsonb;
BEGIN
 IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text IN ('admin','atelier_chef'))
 THEN RAISE EXCEPTION 'Réservé au chef d''atelier et aux administrateurs' USING ERRCODE='42501'; END IF;
 IF _metier IS DISTINCT FROM 3 THEN RAISE EXCEPTION 'Seule la Peinture a des étapes'; END IF;
 IF jsonb_typeof(_etapes) IS DISTINCT FROM 'array' OR jsonb_array_length(_etapes)>20 THEN RAISE EXCEPTION 'Vingt étapes au plus'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(_etapes) e WHERE jsonb_typeof(e)<>'object' OR coalesce(e->>'cle','') !~ '^[a-z0-9]{1,12}$' OR length(btrim(coalesce(e->>'t',''))) NOT BETWEEN 1 AND 80 OR length(coalesce(e->>'x',''))>160 OR (e::text) ~* '[<>€]|https?:|www\.')
 THEN RAISE EXCEPTION 'Étape refusée : un nom court, et une précision facultative'; END IF;
 IF (SELECT count(DISTINCT e->>'cle')<>count(*) FROM jsonb_array_elements(_etapes) e) THEN RAISE EXCEPTION 'Deux étapes portent la même clé'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('cle',e.value->>'cle','t',btrim(e.value->>'t'),'x',btrim(coalesce(e.value->>'x',''))) ORDER BY e.ordinality),'[]'::jsonb) INTO propre FROM jsonb_array_elements(_etapes) WITH ORDINALITY e;
 INSERT INTO public.fabrication_gammes(metier_id,etapes,maj_par) VALUES(3,propre,auth.uid()) ON CONFLICT (metier_id) DO UPDATE SET etapes=EXCLUDED.etapes,maj_par=EXCLUDED.maj_par,maj_le=clock_timestamp();
 RETURN propre;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_gamme_ecrire(integer,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_gamme_ecrire(integer,jsonb) TO authenticated;

-- 11. Une ligne à cocher appartient-elle à la fiche ? Inchangé pour le montage ; e:clé = une étape de peinture réglée.
CREATE OR REPLACE FUNCTION public.fabrication_fiche_cle_interne(_contenu jsonb,_cle text)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $fn$
 SELECT CASE
  WHEN _contenu->>'genre'='finition' THEN _cle ~ '^e:' AND EXISTS(SELECT 1 FROM public.fabrication_gammes g, jsonb_array_elements(g.etapes) x WHERE g.metier_id=3 AND 'e:'||(x->>'cle')=_cle)
  WHEN _cle ~ '^p:' THEN EXISTS(SELECT 1 FROM jsonb_array_elements(_contenu#>'{reunir,pieces}') x WHERE left('p:'||(x->>'r'),60)=_cle)
  WHEN _cle ~ '^q:' THEN EXISTS(SELECT 1 FROM jsonb_array_elements(_contenu#>'{reunir,quinc}') x WHERE left('q:'||(x->>'n'),60)=_cle)
  WHEN _cle ~ '^o:' THEN EXISTS(SELECT 1 FROM jsonb_array_elements_text(_contenu#>'{reunir,outils}') x WHERE left('o:'||x,60)=_cle)
  WHEN _cle ~ '^m:\d{1,2}:[1-9]\d{0,2}$' THEN split_part(_cle,':',3)::integer<=coalesce((_contenu#>>ARRAY['modules',split_part(_cle,':',2),'q'])::integer,0)
  ELSE false END;
$fn$;

-- 12. Déposer une fiche : « montage » sans changement ; « debit » pour le chantier entier (_piece NULL) ; « finition » pour une pièce.
CREATE OR REPLACE FUNCTION public.fabrication_fiche_deposer(_affaire uuid,_piece uuid,_genre text,_contenu jsonb,_vue uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE p public.fabrication_pieces; a public.fabrication_fiches; n uuid; e text; t text; c integer:=0;
BEGIN
 PERFORM public.fabrication_assert(_affaire,'modifier');
 PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||_affaire::text,0));
 IF _genre IS NULL OR _genre NOT IN ('montage','debit','finition') THEN RAISE EXCEPTION 'Genre de fiche refusé'; END IF;
 IF _genre='debit' THEN
  IF _piece IS NOT NULL THEN RAISE EXCEPTION 'Un plan de débit se rattache au chantier entier, pas à une pièce'; END IF;
  SELECT * INTO a FROM public.fabrication_fiches WHERE affaire_id=_affaire AND genre='debit' AND piece_id IS NULL AND retire_le IS NULL FOR UPDATE;
 ELSE
  SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece AND affaire_id=_affaire AND supprime_le IS NULL;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Pièce absente de ce chantier ou supprimée'; END IF;
  IF p.est_groupe THEN RAISE EXCEPTION 'Une fiche se rattache à une pièce, pas à un groupe'; END IF;
  SELECT * INTO a FROM public.fabrication_fiches WHERE piece_id=_piece AND genre=_genre AND retire_le IS NULL FOR UPDATE;
 END IF;
 IF a.id IS DISTINCT FROM _vue THEN RAISE EXCEPTION 'La fiche de cette pièce a changé depuis l''aperçu'; END IF;
 IF a.id IS NOT NULL THEN SELECT count(*) INTO c FROM public.fabrication_fiche_coches WHERE fiche_id=a.id; END IF;
 IF _contenu IS NULL THEN
  IF a.id IS NULL THEN RAISE EXCEPTION 'Aucune fiche à retirer'; END IF;
  UPDATE public.fabrication_fiches SET retire_le=clock_timestamp(),retire_par=auth.uid() WHERE id=a.id;
  RETURN jsonb_build_object('fiche_id',a.id,'piece_id',_piece,'genre',_genre,'etat','retiree','coches_perdues',c);
 END IF;
 t:=_contenu::text;
 IF octet_length(t)>600000 THEN RAISE EXCEPTION 'Fiche trop lourde'; END IF;
 IF t ~* '[<>€]|https?:|www\.' THEN RAISE EXCEPTION 'Ni lien, ni balise, ni prix dans une fiche'; END IF;
 IF _contenu->>'genre' IS DISTINCT FROM _genre OR _contenu->>'version' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Fiche refusée : format inattendu'; END IF;
 IF _genre='montage' AND (coalesce(jsonb_typeof(_contenu->'modules'),'')<>'array' OR coalesce(jsonb_typeof(_contenu#>'{reunir,pieces}'),'')<>'array'
  OR coalesce(jsonb_typeof(_contenu#>'{reunir,quinc}'),'')<>'array' OR coalesce(jsonb_typeof(_contenu#>'{reunir,outils}'),'')<>'array')
 THEN RAISE EXCEPTION 'Fiche refusée : format inattendu'; END IF;
 IF _genre='finition' AND (coalesce(jsonb_typeof(_contenu->'teintes'),'')<>'array' OR coalesce(jsonb_typeof(_contenu->'pieces'),'')<>'array') THEN RAISE EXCEPTION 'Fiche refusée : format inattendu'; END IF;
 IF _genre='debit' THEN
  IF coalesce(jsonb_typeof(_contenu->'lots'),'')<>'array' OR coalesce(jsonb_typeof(_contenu->'objets'),'')<>'object' OR coalesce(jsonb_typeof(_contenu->'pieces'),'')<>'object' THEN RAISE EXCEPTION 'Fiche refusée : format inattendu'; END IF;
  -- un plan ne parle que des pièces de son chantier, et chaque panneau a sa clé
  IF EXISTS(SELECT 1 FROM jsonb_each(_contenu->'objets') o WHERE o.value->>'piece' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.fabrication_pieces x WHERE x.id::text=o.value->>'piece' AND x.affaire_id=_affaire AND x.supprime_le IS NULL))
  THEN RAISE EXCEPTION 'Ce plan parle d''une pièce absente de ce chantier'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(_contenu->'lots') l, jsonb_array_elements(l->'pan') q GROUP BY q->>'cle' HAVING count(*)>1 OR coalesce(q->>'cle','') !~ '^[0-9a-f]{16}$') THEN RAISE EXCEPTION 'Fiche refusée : clés de panneaux'; END IF;
  -- panneaux déjà découpés qui ne sont plus dans le nouveau plan : à dire, rien n'est effacé
  -- seuls ceux du plan qu'on remplace : ceux d'un plan plus ancien ont été dits la fois d'avant
  SELECT count(*) INTO c FROM public.fabrication_panneaux x WHERE x.affaire_id=_affaire AND x.faits>0 AND a.id IS NOT NULL
   AND EXISTS(SELECT 1 FROM jsonb_array_elements(a.contenu->'lots') l, jsonb_array_elements(l->'pan') q WHERE q->>'cle'=x.cle)
   AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_contenu->'lots') l, jsonb_array_elements(l->'pan') q WHERE q->>'cle'=x.cle);
 END IF;
 e:=encode(extensions.digest(t,'sha256'),'hex');
 IF a.id IS NOT NULL AND a.empreinte=e THEN
  RETURN jsonb_build_object('fiche_id',a.id,'piece_id',_piece,'genre',_genre,'etat','identique','coches_perdues',0);
 END IF;
 IF a.id IS NOT NULL THEN UPDATE public.fabrication_fiches SET retire_le=clock_timestamp(),retire_par=auth.uid() WHERE id=a.id; END IF;
 INSERT INTO public.fabrication_fiches(affaire_id,piece_id,genre,contenu,empreinte,cree_par) VALUES(_affaire,_piece,_genre,_contenu,e,auth.uid()) RETURNING id INTO n;
 RETURN jsonb_build_object('fiche_id',n,'piece_id',_piece,'genre',_genre,'etat',CASE WHEN a.id IS NULL THEN 'ajoutee' ELSE 'remplacee' END,'coches_perdues',c);
END;
$fn$;

-- 12 bis. Pour l'aperçu du connecteur : les panneaux découpés du plan en cours, par clé. Il dit ceux qu'un nouveau plan ne reprend pas.
CREATE FUNCTION public.fabrication_panneaux_decoupes(_affaire uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_assert(_affaire,'lire');
 RETURN coalesce((SELECT jsonb_object_agg(x.cle,x.faits) FROM public.fabrication_panneaux x WHERE x.affaire_id=_affaire AND x.faits>0
  AND EXISTS(SELECT 1 FROM public.fabrication_fiches f, jsonb_array_elements(f.contenu->'lots') l, jsonb_array_elements(l->'pan') q
   WHERE f.affaire_id=_affaire AND f.genre='debit' AND f.piece_id IS NULL AND f.retire_le IS NULL AND q->>'cle'=x.cle)),'{}'::jsonb);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_panneaux_decoupes(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fabrication_panneaux_decoupes(uuid) TO authenticated;

-- 13. Le connecteur n'accepte « debit » et « finition » que lorsque ce fichier est appliqué.
CREATE FUNCTION public.mcp_fiches_atelier_genres()
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$ SELECT ARRAY['montage','debit','finition'] $fn$;
REVOKE ALL ON FUNCTION public.mcp_fiches_atelier_genres() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_fiches_atelier_genres() TO authenticated;

-- FIN PROPOSITION.

-- ═══════════ RETOUR EN ARRIÈRE (sur décision seulement) ═══════════
-- Retirer « --RETOUR » au début de chaque ligne et exécuter en une fois. L'écran revient au lot 2.27. Les plans de débit, les finitions,
-- les panneaux découpés, les références choisies et les étapes réglées sont perdus ; les fiches de montage ne bougent pas.
-- Pour revenir avant le lot 2.27 : ce retour d'abord, puis celui du lot 2.27.
--RETOUR DELETE FROM public.fabrication_fiche_coches c USING public.fabrication_fiches f WHERE f.id=c.fiche_id AND f.genre IN ('debit','finition');
--RETOUR DELETE FROM public.fabrication_fiches WHERE genre IN ('debit','finition');
--RETOUR CREATE OR REPLACE FUNCTION public.fabrication_fiche_deposer(_affaire uuid,_piece uuid,_genre text,_contenu jsonb,_vue uuid)
--RETOUR RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
--RETOUR DECLARE p public.fabrication_pieces; a public.fabrication_fiches; n uuid; e text; t text; c integer:=0;
--RETOUR BEGIN
--RETOUR  PERFORM public.fabrication_assert(_affaire,'modifier');
--RETOUR  PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:'||_affaire::text,0));
--RETOUR  IF _genre IS DISTINCT FROM 'montage' THEN RAISE EXCEPTION 'Genre de fiche refusé : seul « montage » est ouvert'; END IF;
--RETOUR  SELECT * INTO p FROM public.fabrication_pieces WHERE id=_piece AND affaire_id=_affaire AND supprime_le IS NULL;
--RETOUR  IF p.id IS NULL THEN RAISE EXCEPTION 'Pièce absente de ce chantier ou supprimée'; END IF;
--RETOUR  IF p.est_groupe THEN RAISE EXCEPTION 'Une fiche se rattache à une pièce, pas à un groupe'; END IF;
--RETOUR  SELECT * INTO a FROM public.fabrication_fiches WHERE piece_id=_piece AND genre=_genre AND retire_le IS NULL FOR UPDATE;
--RETOUR  IF a.id IS DISTINCT FROM _vue THEN RAISE EXCEPTION 'La fiche de cette pièce a changé depuis l''aperçu'; END IF;
--RETOUR  IF a.id IS NOT NULL THEN SELECT count(*) INTO c FROM public.fabrication_fiche_coches WHERE fiche_id=a.id; END IF;
--RETOUR  IF _contenu IS NULL THEN
--RETOUR   IF a.id IS NULL THEN RAISE EXCEPTION 'Aucune fiche à retirer sur cette pièce'; END IF;
--RETOUR   UPDATE public.fabrication_fiches SET retire_le=clock_timestamp(),retire_par=auth.uid() WHERE id=a.id;
--RETOUR   RETURN jsonb_build_object('fiche_id',a.id,'piece_id',_piece,'genre',_genre,'etat','retiree','coches_perdues',c);
--RETOUR  END IF;
--RETOUR  t:=_contenu::text;
--RETOUR  IF octet_length(t)>600000 THEN RAISE EXCEPTION 'Fiche trop lourde'; END IF;
--RETOUR  IF t ~* '[<>€]|https?:|www\.' THEN RAISE EXCEPTION 'Ni lien, ni balise, ni prix dans une fiche'; END IF;
--RETOUR  IF _contenu->>'genre' IS DISTINCT FROM _genre OR _contenu->>'version' IS DISTINCT FROM '1'
--RETOUR   OR coalesce(jsonb_typeof(_contenu->'modules'),'')<>'array' OR coalesce(jsonb_typeof(_contenu#>'{reunir,pieces}'),'')<>'array'
--RETOUR   OR coalesce(jsonb_typeof(_contenu#>'{reunir,quinc}'),'')<>'array' OR coalesce(jsonb_typeof(_contenu#>'{reunir,outils}'),'')<>'array'
--RETOUR  THEN RAISE EXCEPTION 'Fiche refusée : format inattendu'; END IF;
--RETOUR  e:=encode(extensions.digest(t,'sha256'),'hex');
--RETOUR  IF a.id IS NOT NULL AND a.empreinte=e THEN
--RETOUR   RETURN jsonb_build_object('fiche_id',a.id,'piece_id',_piece,'genre',_genre,'etat','identique','coches_perdues',0);
--RETOUR  END IF;
--RETOUR  IF a.id IS NOT NULL THEN UPDATE public.fabrication_fiches SET retire_le=clock_timestamp(),retire_par=auth.uid() WHERE id=a.id; END IF;
--RETOUR  INSERT INTO public.fabrication_fiches(affaire_id,piece_id,genre,contenu,empreinte,cree_par) VALUES(_affaire,_piece,_genre,_contenu,e,auth.uid()) RETURNING id INTO n;
--RETOUR  RETURN jsonb_build_object('fiche_id',n,'piece_id',_piece,'genre',_genre,'etat',CASE WHEN a.id IS NULL THEN 'ajoutee' ELSE 'remplacee' END,'coches_perdues',c);
--RETOUR END;
--RETOUR $fn$;
--RETOUR CREATE OR REPLACE FUNCTION public.fabrication_fiche_cle_interne(_contenu jsonb,_cle text)
--RETOUR RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
--RETOUR  SELECT CASE
--RETOUR   WHEN _cle ~ '^p:' THEN EXISTS(SELECT 1 FROM jsonb_array_elements(_contenu#>'{reunir,pieces}') x WHERE left('p:'||(x->>'r'),60)=_cle)
--RETOUR   WHEN _cle ~ '^q:' THEN EXISTS(SELECT 1 FROM jsonb_array_elements(_contenu#>'{reunir,quinc}') x WHERE left('q:'||(x->>'n'),60)=_cle)
--RETOUR   WHEN _cle ~ '^o:' THEN EXISTS(SELECT 1 FROM jsonb_array_elements_text(_contenu#>'{reunir,outils}') x WHERE left('o:'||x,60)=_cle)
--RETOUR   WHEN _cle ~ '^m:\d{1,2}:[1-9]\d{0,2}$' THEN split_part(_cle,':',3)::integer<=coalesce((_contenu#>>ARRAY['modules',split_part(_cle,':',2),'q'])::integer,0)
--RETOUR   ELSE false END;
--RETOUR $fn$;
--RETOUR DROP FUNCTION public.mcp_fiches_atelier_genres();
--RETOUR DROP FUNCTION public.fabrication_gamme_ecrire(integer,jsonb);
--RETOUR DROP FUNCTION public.fabrication_gamme_lire(integer);
--RETOUR DROP FUNCTION public.fabrication_teinte_choisir(uuid,text,text,text);
--RETOUR DROP FUNCTION public.fabrication_teintes_lire(uuid);
--RETOUR DROP FUNCTION public.fabrication_ecran_apercu_atelier(integer,uuid,text,uuid);
--RETOUR DROP FUNCTION public.fabrication_ecran_finition(text,integer,uuid);
--RETOUR DROP FUNCTION public.fabrication_finition_etat_interne(uuid);
--RETOUR DROP FUNCTION public.fabrication_panneaux_decoupes(uuid);
--RETOUR DROP FUNCTION public.fabrication_ecran_decoupe(text,integer,uuid);
--RETOUR DROP FUNCTION public.fabrication_decoupe_interne(uuid);
--RETOUR DROP FUNCTION public.fabrication_ecran_panneau(text,integer,uuid,uuid,text,integer,integer,uuid,text);
--RETOUR DROP FUNCTION public.fabrication_ecran_debit_contenu(text,integer,uuid,uuid);
--RETOUR DROP FUNCTION public.fabrication_ecran_debit(text,integer,uuid);
--RETOUR DROP FUNCTION public.fabrication_debit_etat_interne(uuid);
--RETOUR DROP TABLE public.fabrication_gammes;
--RETOUR DROP TABLE public.fabrication_teintes;
--RETOUR DROP TABLE public.fabrication_panneaux;
