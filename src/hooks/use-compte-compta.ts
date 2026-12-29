/** Ce qui presse en comptabilité, ou ce qu'on vous demande : pastille du menu. */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { voitCompta } from "@/lib/compta-acces";

export function useCompteCompta() {
  const { user, roles } = useAuth();
  return useQuery({
    // Même clé que celle relue par la page après chaque geste.
    queryKey: ["compta-compte", user?.id ?? null],
    enabled: !!user && voitCompta(roles),
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("compta_compte");
      if (error) throw error;
      return data as number;
    },
  });
}
