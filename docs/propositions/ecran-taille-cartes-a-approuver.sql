-- PROPOSITION À APPROUVER — NON APPLIQUÉE. Réglage « Taille des cartes » par poste écran, 30 novembre 2026.
-- Purement additif : une colonne nouvelle (avec valeur par défaut « automatique ») et deux fonctions nouvelles.
-- Aucune fonction, policy ou donnée existante n'est modifiée ; tous les postes restent en « automatique ».
-- Sans cette migration, les écrans calibrent déjà leurs cartes automatiquement : seul le réglage forcé manque.

-- 1. Réglage du poste. Les admins le lisent déjà par la policy existante de la table.
ALTER TABLE public.fabrication_ecran_postes ADD COLUMN taille_cartes text NOT NULL DEFAULT 'automatique'
 CHECK (taille_cartes IN ('automatique','grande','compacte'));

-- 2. Admin : choisir la taille des cartes d'un poste (pas de l'écran d'entrée, qui n'affiche aucune pièce).
-- Ne révoque aucune session et ne touche ni au lien ni aux métiers du poste.
CREATE FUNCTION public.fabrication_ecran_poste_taille_cartes(_poste uuid,_taille text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 PERFORM public.fabrication_ecran_admin_assert();
 IF _taille IS NULL OR _taille NOT IN ('automatique','grande','compacte') THEN RAISE EXCEPTION 'Taille invalide'; END IF;
 UPDATE public.fabrication_ecran_postes SET taille_cartes=_taille WHERE id=_poste AND NOT entree;
 IF NOT FOUND THEN RAISE EXCEPTION 'Poste indisponible'; END IF;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_poste_taille_cartes(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_poste_taille_cartes(uuid,text) TO authenticated;

-- 3. Service uniquement : réglages d'affichage du poste de la session. Le contrôle de session est celui,
-- inchangé, de fabrication_ecran_identite (session révoquée ou poste désactivé : refus 42501).
CREATE FUNCTION public.fabrication_ecran_reglages(_empreinte text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE r jsonb;
BEGIN
 r:=public.fabrication_ecran_identite(_empreinte);
 RETURN jsonb_build_object('taille_cartes',(SELECT p.taille_cartes FROM public.fabrication_ecran_postes p
  WHERE p.id=(r->>'poste_id')::uuid));
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_reglages(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fabrication_ecran_reglages(text) TO service_role;

-- FIN PROPOSITION. Retour arrière possible sans perte : supprimer les deux fonctions et la colonne.
