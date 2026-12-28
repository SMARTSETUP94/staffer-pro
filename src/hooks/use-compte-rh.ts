/** Ce qui attend la RH (contrats à préparer, demandes des chefs) : pastille du menu. */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";

export function useCompteRh(actif: boolean) {
  const { user } = useAuth();
  return useQuery({
    // Sous la clé « rh » : toute action de la page RH relit la pastille.
    queryKey: ["rh", "compte", user?.id ?? null],
    enabled: actif && !!user,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("rh_compte");
      if (error) throw error;
      return data as number;
    },
  });
}
