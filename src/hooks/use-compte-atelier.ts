/** Ce qui attend le chef d'atelier : pastille du menu. */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";

export function useCompteAtelier() {
  const { user, roles } = useAuth();
  const actif = roles.some((r) => r === "chef_chantier" || r === "atelier_chef" || r === "admin");
  return useQuery({
    // Même clé que celle relue par la page après chaque geste.
    queryKey: ["atelier-compte", user?.id ?? null],
    enabled: actif && !!user,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("atelier_compte");
      if (error) throw error;
      return data as number;
    },
  });
}
