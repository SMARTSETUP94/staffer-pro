/** L'onglet « Demandes et accords » : seulement interrupteur allumé, SQL en place et droits sur l'affaire. */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useFeatureFlag } from "@/hooks/use-feature-flag";
import { useAuth } from "@/lib/auth-context";
import { droitsLiens } from "@/lib/liens/liens.functions";

export function useOngletLiens(affaireId: string): boolean {
  const allume = useFeatureFlag("liens_externes");
  const { user } = useAuth();
  const lire = useServerFn(droitsLiens);
  const q = useQuery({
    queryKey: ["liens-droits", affaireId, user?.id ?? null],
    enabled: allume && !!user,
    staleTime: 60_000,
    retry: false,
    queryFn: () => lire({ data: { affaireId } }),
  });
  return allume && !!q.data?.genres.length;
}
