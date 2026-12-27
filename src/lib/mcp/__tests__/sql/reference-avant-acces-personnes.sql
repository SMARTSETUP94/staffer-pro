-- Définitions lues dans la base réelle le 27/12/2026 (après la migration 0197), pour le banc jetable uniquement.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$function$
;
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(auth.uid(), 'admin'::public.app_role)
$function$
;
CREATE OR REPLACE FUNCTION public.is_feature_flag_enabled(_flag_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.feature_flags ff
    WHERE ff.flag_key = _flag_key
      AND (
        ff.enabled_globally = true
        OR auth.uid() = ANY (ff.enabled_for_user_ids)
        OR EXISTS (
          SELECT 1
          FROM public.user_roles ur
          WHERE ur.user_id = auth.uid()
            AND ur.role::text = ANY (ff.enabled_for_roles)
        )
      )
  );
$function$
;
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
  );
$function$
;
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
  );
$function$
;
CREATE OR REPLACE FUNCTION public.current_user_has_capability(_cap_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.user_has_capability(auth.uid(), _cap_key);
$function$
;
CREATE OR REPLACE FUNCTION public.user_cap_scope(_cap text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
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
  );
$function$
;
CREATE OR REPLACE FUNCTION public.get_user_effective_caps(_user_id uuid)
 RETURNS TABLE(capability text, granted boolean, scope_resolved text, source_roles app_role[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  ORDER BY rc.capability;
$function$
;
CREATE OR REPLACE FUNCTION public.replace_user_roles(_user_id uuid, _roles app_role[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  final_roles app_role[];
BEGIN
  IF NOT public.user_has_cap('section.admin') THEN
    RAISE EXCEPTION 'forbidden: section.admin required';
  END IF;

  IF _roles IS NULL OR array_length(_roles, 1) IS NULL THEN
    final_roles := ARRAY['employe']::app_role[];
  ELSE
    final_roles := _roles;
  END IF;

  -- L5-A-bis : plus de clause de préservation chef_metier_scoped
  DELETE FROM public.user_roles
  WHERE user_id = _user_id
    AND role <> ALL (final_roles);

  INSERT INTO public.user_roles (user_id, role, status)
  SELECT _user_id, r, 'actif'::user_status
  FROM unnest(final_roles) AS r
  ON CONFLICT (user_id, role) DO NOTHING;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.is_chef_or_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.has_role(auth.uid(), 'chef_chantier'::public.app_role)
$function$
;
