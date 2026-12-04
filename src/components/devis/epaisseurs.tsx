import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { epaisseurTexte, mentionEpaisseurs } from "@/lib/devis/materiaux-dimensions";

type Rpc = (f: string, a: Record<string, unknown>) => Promise<{ data: { id: string; epaisseurs: number[] | null }[] | null; error: { message: string; code?: string } | null }>;

/**
 * Autres épaisseurs du même produit pour une liste d'articles du catalogue (aucun prix).
 * Tant que la fonction n'existe pas en base (avant la migration « dimensions »), la liste reste vide et rien ne s'affiche.
 */
export function useEpaisseursProduit(ids: string[]) {
  const cle = [...new Set(ids)].sort();
  const { data } = useQuery({
    queryKey: ["materiaux-epaisseurs", cle],
    enabled: cle.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as unknown as Rpc)("materiaux_epaisseurs_disponibles", { _ids: cle.slice(0, 300) });
      if (error) return new Map<string, number[]>();
      return new Map((data ?? []).map((x) => [x.id, (x.epaisseurs ?? []).map(Number)]));
    },
  });
  return data ?? new Map<string, number[]>();
}

/** Pastille d'épaisseur bien visible à côté du nom d'un article. */
export function PastilleEpaisseur({ epaisseur }: { epaisseur: number | string | null | undefined }) {
  const t = epaisseurTexte(epaisseur);
  return t ? <Badge variant="secondary" className="h-5 shrink-0 px-1.5 text-[11px] font-semibold tabular-nums" data-testid="pastille-epaisseur">{t}</Badge> : null;
}

/** « existe en 6 · 10 · 12 · 19 mm » quand le produit est vendu en plusieurs épaisseurs. */
export function MentionEpaisseurs({ epaisseurs, separateur = false }: { epaisseurs: number[] | undefined; separateur?: boolean }) {
  const t = mentionEpaisseurs(epaisseurs);
  return t ? <>{separateur && " · "}<span className="text-foreground/80" data-testid="mention-epaisseurs">{t}</span></> : null;
}
