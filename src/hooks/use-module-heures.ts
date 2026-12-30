/**
 * Le module « Heures de l'équipe » n'est ouvert que lorsque la base annonce la version 2 (partie B appliquée).
 * Fonction absente, erreur ou version 1 : fermé, rien ne change pour personne.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export async function lireModuleHeures(): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("heures_module_version");
    return !error && Number(data) >= 2;
  } catch {
    return false;
  }
}

export function useModuleHeures(): { ouvert: boolean; chargement: boolean; relire: () => void } {
  const q = useQuery({
    queryKey: ["module-heures"],
    queryFn: lireModuleHeures,
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    retry: false,
  });
  return {
    ouvert: q.data === true,
    chargement: q.isLoading || (q.isFetching && q.data !== true),
    relire: () => void q.refetch(),
  };
}
