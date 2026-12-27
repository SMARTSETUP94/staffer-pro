import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

/** Tables et fonctions de la partie A : les types générés ne les connaissent pas encore. */
export const dbSuivi = supabase as unknown as {
  from: (t: string) => any;
  rpc: (f: string, a?: Record<string, unknown>) => PromiseLike<{ data: any; error: { message: string; code?: string } | null }>;
};

/** Vrai une fois la partie A appliquée ; avant, les écrans ne montrent rien de nouveau ni aucune erreur. */
export function useSuiviDisponible() {
  const q = useQuery({
    queryKey: ["suivi-commercial-disponible"],
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => !(await dbSuivi.rpc("mcp_charge_affaires_2_prete")).error,
  });
  return q.data === true;
}

export async function enregistrerRaison(affaireId: string, raison: string, detail: string) {
  const { error } = await dbSuivi.rpc("opportunite_perte_raison_enregistrer", { _affaire_id: affaireId, _raison: raison, _detail: detail.trim() || null });
  if (error) { toast.error("Raison non enregistrée", { description: error.message }); return false; }
  return true;
}

export const jourFr = (d: string | null | undefined) => (d ? new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString("fr-FR") : "—");
export const euros = (n: number | string | null | undefined) =>
  n == null ? "—" : Number(n).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });
