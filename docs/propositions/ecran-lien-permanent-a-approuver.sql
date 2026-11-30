-- PROPOSITION À APPROUVER — NON APPLIQUÉE. Lien permanent des écrans atelier, 30 novembre 2026.
-- Purement additif : une table nouvelle, trois colonnes nouvelles (toutes facultatives ou avec valeur
-- par défaut), quatre fonctions nouvelles. Aucune fonction, policy ou donnée existante n'est modifiée ;
-- aucune ligne n'est créée par la migration (le poste « Qui est où – Atelier » n'est créé qu'au moment
-- où un admin génère son lien).
-- Le jeton du lien (256 bits) est tiré côté serveur et n'est jamais stocké : seule son empreinte SHA-256 ici.
-- La session ouverte par un lien est une session écran ordinaire (mêmes fonctions fabrication_ecran_*,
-- mêmes droits limités aux métiers du poste, ni prix ni heures).
-- Journal des ouvertures : la ligne de session elle-même (poste, date, navigateur résumé), sans le jeton.
-- Désactiver un poste coupe son lien sans rien changer à fabrication_ecran_poste_revoquer :
-- cette fonction révoque déjà toutes les sessions, et l'ouverture par lien exige un poste actif.

-- 1. Poste de l'écran d'entrée : au plus un, affichage « Qui est où – Atelier », jamais de validation.
ALTER TABLE public.fabrication_ecran_postes ADD COLUMN entree boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX fabrication_ecran_postes_entree_unique ON public.fabrication_ecran_postes(entree) WHERE entree;

-- 2. Liens permanents : un seul lien valide par poste.
CREATE TABLE public.fabrication_ecran_liens (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 poste_id uuid NOT NULL REFERENCES public.fabrication_ecran_postes(id),
 empreinte text NOT NULL UNIQUE CHECK (empreinte ~ '^[0-9a-f]{64}$'),
 cree_le timestamptz NOT NULL DEFAULT now(),
 cree_par uuid NOT NULL,
 revoque_le timestamptz
);
GRANT ALL ON public.fabrication_ecran_liens TO service_role;
ALTER TABLE public.fabrication_ecran_liens ENABLE ROW LEVEL SECURITY;
-- Aucune policy : aucun utilisateur ne lit les empreintes des liens.
CREATE UNIQUE INDEX fabrication_ecran_liens_actif ON public.fabrication_ecran_liens(poste_id) WHERE revoque_le IS NULL;
CREATE INDEX fabrication_ecran_liens_auteur ON public.fabrication_ecran_liens(cree_par);

-- 3. Sessions : lien d'origine (vide pour un appairage par QR code) et navigateur résumé.
ALTER TABLE public.fabrication_ecran_sessions ADD COLUMN lien_id uuid REFERENCES public.fabrication_ecran_liens(id);
ALTER TABLE public.fabrication_ecran_sessions ADD COLUMN navigateur text CHECK (navigateur IS NULL OR length(navigateur)<=60);
CREATE INDEX fabrication_ecran_sessions_lien ON public.fabrication_ecran_sessions(lien_id,cree_le DESC) WHERE lien_id IS NOT NULL;

-- 4. Admin : créer ou régénérer le lien d'un poste (_entree : celui de l'écran d'entrée).
-- Régénérer invalide l'ancien lien et révoque les sessions ouvertes par lien ; les sessions appairées
-- par QR code ne sont pas touchées. La mise à jour du poste déclenche le signal de contrôle existant.
CREATE FUNCTION public.fabrication_ecran_lien_generer(_poste uuid,_empreinte text,_entree boolean DEFAULT false)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE p public.fabrication_ecran_postes; v timestamptz;
BEGIN
 PERFORM public.fabrication_ecran_admin_assert();
 IF _empreinte IS NULL OR _empreinte !~ '^[0-9a-f]{64}$' OR _entree IS NULL THEN RAISE EXCEPTION 'Lien invalide'; END IF;
 IF _entree THEN
  IF _poste IS NOT NULL THEN RAISE EXCEPTION 'Lien invalide'; END IF;
  SELECT * INTO p FROM public.fabrication_ecran_postes WHERE entree FOR UPDATE;
  IF p.id IS NULL THEN
   INSERT INTO public.fabrication_ecran_postes(libelle,metier_ids,cree_par,entree)
    VALUES('Qui est où – Atelier',ARRAY[1,2,3,4,5,9],auth.uid(),true) RETURNING * INTO p;
  END IF;
 ELSE
  SELECT * INTO p FROM public.fabrication_ecran_postes WHERE id=_poste AND NOT entree FOR UPDATE;
 END IF;
 IF p.id IS NULL OR NOT p.actif THEN RAISE EXCEPTION 'Poste indisponible'; END IF;
 UPDATE public.fabrication_ecran_sessions SET revoque_le=clock_timestamp()
  WHERE poste_id=p.id AND lien_id IS NOT NULL AND revoque_le IS NULL;
 UPDATE public.fabrication_ecran_liens SET revoque_le=clock_timestamp() WHERE poste_id=p.id AND revoque_le IS NULL;
 INSERT INTO public.fabrication_ecran_liens(poste_id,empreinte,cree_par) VALUES(p.id,_empreinte,auth.uid()) RETURNING cree_le INTO v;
 UPDATE public.fabrication_ecran_postes SET modifie_le=clock_timestamp() WHERE id=p.id;
 RETURN v;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_lien_generer(uuid,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_lien_generer(uuid,text,boolean) TO authenticated;

-- 5. Admin : état des liens et dernières ouvertures par poste. Ni empreinte ni jeton dans la réponse.
CREATE FUNCTION public.fabrication_ecran_liens_etat()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_ecran_admin_assert();
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
   'poste_id',p.id,'libelle',p.libelle,'actif',p.actif,'entree',p.entree,'lien_cree_le',l.cree_le,
   'sessions_ouvertes',(SELECT count(*) FROM public.fabrication_ecran_sessions s
     WHERE s.lien_id=l.id AND s.revoque_le IS NULL AND s.expire_le>clock_timestamp()),
   'ouvertures',coalesce((SELECT jsonb_agg(jsonb_build_object('le',o.cree_le,'navigateur',o.navigateur) ORDER BY o.cree_le DESC)
     FROM (SELECT s.cree_le,s.navigateur FROM public.fabrication_ecran_sessions s
      WHERE s.poste_id=p.id AND s.lien_id IS NOT NULL ORDER BY s.cree_le DESC LIMIT 10) o),'[]'::jsonb)
  ) ORDER BY p.libelle,p.id)
  FROM public.fabrication_ecran_postes p
  LEFT JOIN public.fabrication_ecran_liens l ON l.poste_id=p.id AND l.revoque_le IS NULL),'[]'::jsonb);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_liens_etat() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_liens_etat() TO authenticated;

-- 6. Service uniquement : ouvrir une session par lien. Même ordre de verrouillage que l'appairage
-- (poste puis lien/session). Si le navigateur a déjà une session valide ouverte par ce même lien,
-- elle est conservée : un simple rechargement de page ne crée ni session ni ligne de journal.
CREATE FUNCTION public.fabrication_ecran_lien_ouvrir(_lien text,_actuelle text,_nouvelle text,_navigateur text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE l public.fabrication_ecran_liens;
BEGIN
 PERFORM public.fabrication_ecran_service_assert();
 PERFORM 1 FROM public.fabrication_ecran_postes p JOIN public.fabrication_ecran_liens t ON t.poste_id=p.id
  WHERE t.empreinte=_lien AND p.actif FOR SHARE OF p;
 IF NOT FOUND THEN RAISE EXCEPTION 'Lien indisponible' USING ERRCODE='42501'; END IF;
 SELECT * INTO l FROM public.fabrication_ecran_liens WHERE empreinte=_lien FOR SHARE;
 IF l.id IS NULL OR l.revoque_le IS NOT NULL THEN RAISE EXCEPTION 'Lien indisponible' USING ERRCODE='42501'; END IF;
 IF _actuelle IS NOT NULL AND EXISTS(SELECT 1 FROM public.fabrication_ecran_sessions s
  WHERE s.empreinte=_actuelle AND s.lien_id=l.id AND s.revoque_le IS NULL AND clock_timestamp()<s.expire_le)
 THEN RETURN jsonb_build_object('nouvelle',false); END IF;
 INSERT INTO public.fabrication_ecran_sessions(poste_id,empreinte,lien_id,navigateur)
  VALUES(l.poste_id,_nouvelle,l.id,nullif(left(btrim(coalesce(_navigateur,'')),60),''));
 RETURN jsonb_build_object('nouvelle',true);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_lien_ouvrir(text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_lien_ouvrir(text,text,text,text) TO service_role;

-- 7. Service uniquement : identité de la session (fonction existante, inchangée) plus sa vue.
-- « atelier » = poste de l'écran d'entrée : le serveur n'y sert que le planning, aucune validation.
CREATE FUNCTION public.fabrication_ecran_session(_empreinte text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE r jsonb;
BEGIN
 r:=public.fabrication_ecran_identite(_empreinte);
 RETURN r||jsonb_build_object('vue',CASE WHEN (SELECT p.entree FROM public.fabrication_ecran_postes p
  WHERE p.id=(r->>'poste_id')::uuid) THEN 'atelier' ELSE 'poste' END);
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_session(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_session(text) TO service_role;

-- FIN PROPOSITION. Retour arrière possible sans perte : supprimer les quatre fonctions, la table et les trois colonnes.
