DROP POLICY metiers_select_all ON public.metiers;

CREATE POLICY metiers_select_membres ON public.metiers
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.status IS DISTINCT FROM 'desactive'::public.user_status
    )
  );
