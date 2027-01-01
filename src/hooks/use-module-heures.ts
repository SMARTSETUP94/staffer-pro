/**
 * Le module « Heures de l'équipe » n'est ouvert que lorsque la base annonce la version 2 (partie B appliquée).
 * Fonction absente, erreur ou version 1 : fermé, rien ne change pour personne.
 * Sans réseau, sur les pages hors ligne et pour un appareil où le hors ligne est ouvert (donc module ouvert) :
 * on ne prétend pas qu'il est fermé.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { avecDelai, estPanne, lireMemoire, sansReseau, surPageHorsLigne } from "@/lib/hors-ligne/etat";

const secours = () => typeof window !== "undefined" && surPageHorsLigne() && lireMemoire().actif;

export async function lireModuleHeures(): Promise<boolean> {
  if (secours() && sansReseau()) return true;
  try {
    const appel = supabase.rpc("heures_module_version");
    const { data, error, status } = secours() ? await avecDelai(appel, 6000) : await appel;
    if (error) return secours() && estPanne(error, status);
    return Number(data) >= 2;
  } catch (e) {
    return secours() && estPanne(e);
  }
}

export function useModuleHeures(): { ouvert: boolean; chargement: boolean; relire: () => void } {
  const q = useQuery({
    queryKey: ["module-heures"],
    queryFn: lireModuleHeures,
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    retry: false,
    // Sans réseau, la lecture doit quand même rendre la main (sinon elle attend le réseau).
    ...(secours() ? { networkMode: "always" as const } : {}),
  });
  return {
    ouvert: q.data === true,
    chargement: q.isLoading || (q.isFetching && q.data !== true),
    relire: () => void q.refetch(),
  };
}
