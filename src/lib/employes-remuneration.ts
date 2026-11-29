import { supabase } from "@/integrations/supabase/client";

export type Remuneration = { taux_horaire_brut: number | null; taux_horaire_charge: number | null; forfait: boolean };

/**
 * Rémunérations par fiche, lisibles par les admins et les RH seulement (fonction dédiée en base).
 * Renvoie null si l'accès est refusé : l'appelant n'affiche alors aucun montant et n'en enregistre aucun.
 */
export async function lireRemunerations(): Promise<Map<string, Remuneration> | null> {
  const { data, error } = await supabase.rpc("employes_remuneration_lire");
  if (error) {
    if (error.code === "42501") return null;
    throw new Error(error.message);
  }
  return new Map((data ?? []).map((r) => [r.employe_id, { taux_horaire_brut: r.taux_horaire_brut, taux_horaire_charge: r.taux_horaire_charge, forfait: r.forfait ?? false }]));
}

export const CHAMP_RESERVE = "Champ réservé aux admins et à la RH";
/** Message lisible pour un refus d'écriture sur une fiche (le garde en base renvoie CHAMPS_RESERVES_ADMIN_RH). */
export function messageFiche(message: string | null | undefined): string {
  return (message ?? "").includes("CHAMPS_RESERVES_ADMIN_RH") ? CHAMP_RESERVE : message || "Opération refusée";
}
