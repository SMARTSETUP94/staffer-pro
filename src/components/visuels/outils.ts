/** La liste des visuels d'un chantier : lectures et gestes partagés par les écrans du bureau. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { lireVisuels, visuelsPrets, type RetourVisuel } from "@/lib/visuels/visuels.functions";
import type { ListeVisuels } from "@/lib/visuels/regles";

export const cleVisuels = (affaireId: string, user: string | undefined) => ["visuels", user ?? null, affaireId] as const;

/** La base connaît-elle les visuels ? Demandé une fois par session : tant que la réponse est non, plus rien n'est appelé. */
export function useVisuelsPrets() {
  const { user } = useAuth();
  const lire = useServerFn(visuelsPrets);
  return useQuery({
    queryKey: ["visuels-prets", user?.id ?? null], enabled: Boolean(user), queryFn: () => lire(),
    staleTime: Infinity, gcTime: Infinity, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false,
  }).data === true;
}

/** null : pas d'onglet (base pas prête, ou pas de droit sur ce chantier). */
export function useVisuelsChantier(affaireId: string) {
  const pret = useVisuelsPrets();
  const { user } = useAuth();
  const lire = useServerFn(lireVisuels);
  const q = useQuery({
    queryKey: cleVisuels(affaireId, user?.id), enabled: pret, staleTime: 15_000, retry: false,
    queryFn: () => lire({ data: { affaireId } }),
  });
  return pret ? (q.data ?? null) : null;
}

/** Après un geste : la ligne rendue remplace l'ancienne ; un conflit est dit. */
export function useApresGeste(affaireId: string) {
  const cache = useQueryClient();
  const { user } = useAuth();
  const cle = cleVisuels(affaireId, user?.id);
  return {
    recharger: () => cache.invalidateQueries({ queryKey: cle }),
    appliquer(r: RetourVisuel) {
      cache.setQueryData(cle, (l: ListeVisuels | null | undefined) =>
        l ? { ...l, lignes: r.retire_par && r.conflit ? l.lignes.filter((v) => v.id !== r.ligne.id) : l.lignes.map((v) => (v.id === r.ligne.id ? r.ligne : v)) } : l);
      if (r.conflit)
        toast.warning(r.retire_par ? `« ${r.ligne.nom} » a été retiré par ${r.retire_par}. Rien n’a été écrit.`
          : `« ${r.ligne.nom} » vient d’être changé par ${r.ligne.maj_par}. Rien n’a été écrit : regardez la ligne, puis recommencez.`);
      return !r.conflit;
    },
  };
}
export const dire = (e: unknown) => toast.error(e instanceof Error ? e.message : "Action impossible");
