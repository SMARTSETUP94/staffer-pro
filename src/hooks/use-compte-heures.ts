/** Ce qui attend la personne connectée dans « Heures de l'équipe » (pastille du menu, widget). */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";

export function useCompteHeures(actif: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["heures-compte", user?.id ?? null],
    enabled: actif && !!user,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("heures_equipe_compte");
      if (error) throw error;
      return data as { a_valider: number; telephones: number };
    },
  });
}
