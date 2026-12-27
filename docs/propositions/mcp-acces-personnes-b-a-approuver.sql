-- PROPOSITION À APPROUVER PAR GABIN — NE PAS APPLIQUER SANS SON ACCORD
-- Lot 2.17 : accès au connecteur Claude personne par personne.
-- PARTIE B — NON ADDITIVE, à appliquer APRÈS la partie A et APRÈS LA PUBLICATION de l'application.
--   Pourquoi après la publication : la version aujourd'hui en ligne calcule les droits du connecteur à partir des seuls rôles.
--   Appliquée avant, la reprise ci-dessous ferait perdre à Patrick ses écritures jusqu'à la publication.
--
-- 1. Quatre fonctions de droits redéfinies à partir de leur définition lue en base le 27/12/2026. Seuls changements :
--    user_has_cap, user_has_capability : « OU accès personnel actif » ;
--    user_cap_scope                    : 'all' si accès personnel actif, sinon le calcul d'avant, inchangé ;
--    get_user_effective_caps           : les deux droits personnels ajoutés à la liste (sans rôle source).
--    L'accès personnel ne vaut que pour api.mcp et api.mcp.write (vérifié dans mcp_acces_personne_actif).
--    current_user_has_capability appelle user_has_capability : elle suit sans changement. Propriétaires et droits conservés.
-- 2. Reprise de Patrick (compte patrick.s), dans la même transaction : accès personnel en lecture et écriture, PUIS retrait
--    de son rôle provisoire chef_metier_scoped et des deux droits de ce rôle. Son rôle chef_chantier ne change pas.
--    Les droits du rôle bureau_etude ne sont pas touchés.

DO $garde$
BEGIN
  IF to_regprocedure('public.mcp_acces_personne_actif(uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'Appliquer d''abord la partie A : migration arrêtée'; END IF;
  IF md5(pg_get_functiondef('public.user_has_cap(text)'::regprocedure)) IS DISTINCT FROM '2dc2199c09b1fc39e189586256694e1c' THEN
    RAISE EXCEPTION 'user_has_cap a changé depuis la lecture de référence : migration arrêtée'; END IF;
  IF md5(pg_get_functiondef('public.user_has_capability(uuid,text)'::regprocedure)) IS DISTINCT FROM '3148dbc13bcf036732f38f7d5a340b05' THEN
    RAISE EXCEPTION 'user_has_capability a changé depuis la lecture de référence : migration arrêtée'; END IF;
  IF md5(pg_get_functiondef('public.user_cap_scope(text)'::regprocedure)) IS DISTINCT FROM 'c54745450e52e5616f569d24ca0b54ff' THEN
    RAISE EXCEPTION 'user_cap_scope a changé depuis la lecture de référence : migration arrêtée'; END IF;
  IF md5(pg_get_functiondef('public.get_user_effective_caps(uuid)'::regprocedure)) IS DISTINCT FROM '7886d3a9c8cf098e0152c0eac2555192' THEN
    RAISE EXCEPTION 'get_user_effective_caps a changé depuis la lecture de référence : migration arrêtée'; END IF;
END $garde$;

CREATE OR REPLACE FUNCTION public.user_has_cap(_cap text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.role_capabilities rc ON rc.role = ur.role
    WHERE ur.user_id = auth.uid()
      AND rc.capability = _cap
      AND rc.granted = true
  ) OR public.mcp_acces_personne_actif(auth.uid(), _cap);
$function$;

CREATE OR REPLACE FUNCTION public.user_has_capability(_user_id uuid, _cap_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.role_capabilities rc
      ON rc.role = ur.role
    WHERE ur.user_id = _user_id
      AND rc.capability = _cap_key
      AND rc.granted = true
  ) OR public.mcp_acces_personne_actif(_user_id, _cap_key);
$function$;

CREATE OR REPLACE FUNCTION public.user_cap_scope(_cap text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN public.mcp_acces_personne_actif(auth.uid(), _cap) THEN 'all' ELSE COALESCE(
    (
      SELECT CASE
        WHEN BOOL_OR(rc.scope = 'all') THEN 'all'
        WHEN BOOL_OR(rc.scope = 'team') THEN 'team'
        WHEN BOOL_OR(rc.scope = 'metier') THEN 'metier'
        WHEN BOOL_OR(rc.scope = 'own') THEN 'own'
        ELSE 'none'
      END
      FROM public.user_roles ur
      JOIN public.role_capabilities rc ON rc.role = ur.role
      WHERE ur.user_id = auth.uid()
        AND rc.capability = _cap
        AND rc.granted = true
    ),
    'none'
  ) END;
$function$;

CREATE OR REPLACE FUNCTION public.get_user_effective_caps(_user_id uuid)
 RETURNS TABLE(capability text, granted boolean, scope_resolved text, source_roles app_role[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH par_role AS (
    SELECT
      rc.capability,
      BOOL_OR(rc.granted) AS granted,
      CASE
        WHEN BOOL_OR(rc.scope = 'all' AND rc.granted) THEN 'all'
        WHEN BOOL_OR(rc.scope = 'team' AND rc.granted) THEN 'team'
        WHEN BOOL_OR(rc.scope = 'metier' AND rc.granted) THEN 'metier'
        WHEN BOOL_OR(rc.scope = 'own' AND rc.granted) THEN 'own'
        ELSE 'none'
      END AS scope_resolved,
      ARRAY_AGG(DISTINCT ur.role) FILTER (WHERE rc.granted) AS source_roles
    FROM public.user_roles ur
    JOIN public.role_capabilities rc ON rc.role = ur.role
    WHERE ur.user_id = _user_id
      AND (auth.uid() IS NULL OR _user_id = auth.uid() OR public.is_admin())
    GROUP BY rc.capability
  ), personnel AS (
    SELECT c.capability
    FROM (VALUES ('api.mcp'), ('api.mcp.write')) AS c(capability)
    WHERE public.mcp_acces_personne_actif(_user_id, c.capability)
      AND (auth.uid() IS NULL OR _user_id = auth.uid() OR public.is_admin())
  )
  SELECT
    COALESCE(r.capability, p.capability),
    COALESCE(r.granted, false) OR p.capability IS NOT NULL,
    CASE WHEN p.capability IS NOT NULL THEN 'all' ELSE r.scope_resolved END,
    r.source_roles
  FROM par_role r
  FULL JOIN personnel p ON p.capability = r.capability
  ORDER BY 1;
$function$;

-- Reprise de Patrick. Chaque vérification arrête toute la migration (fonctions comprises) sans rien changer.
DO $reprise$
DECLARE personne uuid; nombre integer;
BEGIN
  SELECT count(*), min(id::text)::uuid INTO nombre, personne FROM auth.users WHERE split_part(lower(email), '@', 1) = 'patrick.s';
  IF nombre <> 1 THEN RAISE EXCEPTION 'Reprise arrêtée : % compte(s) patrick.s au lieu d''un', nombre; END IF;
  IF NOT public.mcp_acces_compte_admis(personne) THEN RAISE EXCEPTION 'Reprise arrêtée : le compte patrick.s n''est pas actif'; END IF;
  IF NOT public.has_role(personne, 'chef_chantier') THEN RAISE EXCEPTION 'Reprise arrêtée : patrick.s n''a plus le rôle chef_chantier'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE role::text = 'chef_metier_scoped' AND user_id <> personne) THEN
    RAISE EXCEPTION 'Reprise arrêtée : un autre compte porte le rôle chef_metier_scoped'; END IF;
  IF EXISTS (SELECT 1 FROM public.role_capabilities WHERE role::text = 'chef_metier_scoped' AND granted AND capability NOT IN ('api.mcp', 'api.mcp.write')) THEN
    RAISE EXCEPTION 'Reprise arrêtée : le rôle chef_metier_scoped porte d''autres droits'; END IF;

  -- D'abord l'accès personnel…
  INSERT INTO public.mcp_acces_personnes (user_id, lecture, ecriture, motif)
  VALUES (personne, true, true, 'Reprise du lot 2.17 à la demande de Gabin : remplace le rôle provisoire chef_metier_scoped')
  ON CONFLICT (user_id) DO UPDATE SET lecture = true, ecriture = true, motif = EXCLUDED.motif, accorde_le = now(), retire_le = NULL;

  -- … puis le retrait du rôle provisoire et de ses deux droits.
  DELETE FROM public.user_roles WHERE user_id = personne AND role::text = 'chef_metier_scoped';
  DELETE FROM public.role_capabilities WHERE role::text = 'chef_metier_scoped' AND capability IN ('api.mcp', 'api.mcp.write');

  IF NOT public.user_has_capability(personne, 'api.mcp') OR NOT public.user_has_capability(personne, 'api.mcp.write') THEN
    RAISE EXCEPTION 'Reprise arrêtée : patrick.s perdrait l''accès au connecteur'; END IF;
END $reprise$;
