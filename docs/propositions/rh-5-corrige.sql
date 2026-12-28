-- RH, partie 5 (corrigée, à approuver) : remplace rh-5.sql. Les contrats signés ailleurs se rangent dans « rh/ ». Lecture et dépôt : RH et administrateurs.
-- Pourquoi : une règle de rangement s'exécute avec les droits du compte connecté, et heures_int_total() ne lui est pas ouverte.
-- Avec rh-5.sql, la lecture et le dépôt de TOUS les fichiers de l'application échoueraient. La règle passe par une fonction neuve, ouverte aux comptes connectés.
CREATE FUNCTION public.rh_fichiers_autorises() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.jwt()->>'client_id' IS NULL AND public.heures_int_total() $$;
REVOKE ALL ON FUNCTION public.rh_fichiers_autorises() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rh_fichiers_autorises() TO authenticated;
CREATE POLICY rh_contrats_fichiers_lire ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'contrats-intermittents' AND (storage.foldername(name))[1] = 'rh' AND (SELECT public.rh_fichiers_autorises()));
CREATE POLICY rh_contrats_fichiers_deposer ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'contrats-intermittents' AND (storage.foldername(name))[1] = 'rh' AND (SELECT public.rh_fichiers_autorises()));
