/** Choix de TVA d'un devis et mention imprimée sur le PDF (miroir des règles de devis_tva_modifier). */
export type MotifTva = "hors_ue" | "autoliquidation_ue" | "autre";

export const TAUX_TVA = [20, 10, 5.5] as const;

export const MOTIFS_TVA: { code: MotifTva; libelle: string }[] = [
  { code: "hors_ue", libelle: "Hors UE – art. 259-1° du CGI" },
  { code: "autoliquidation_ue", libelle: "Autoliquidation UE – art. 283-2 du CGI" },
  { code: "autre", libelle: "Autre" },
];

export const MENTION_HORS_UE = "TVA non applicable – article 259-1° du CGI (prestation de services, preneur assujetti établi hors de France)";
export const MENTION_AUTOLIQUIDATION = "Autoliquidation – article 283-2 du CGI";

/** Mention d'un devis à 0 % ; sans motif enregistré, la mention 259-1° reste celle par défaut. */
export function mentionTvaZero(motif: string | null | undefined, texte: string | null | undefined, tvaClient: string | null | undefined): string {
  if (motif === "autoliquidation_ue") {
    const n = tvaClient?.trim();
    return n ? `${MENTION_AUTOLIQUIDATION} – N° de TVA intracommunautaire du client : ${n}` : MENTION_AUTOLIQUIDATION;
  }
  if (motif === "autre" && texte?.trim()) return texte.trim();
  return MENTION_HORS_UE;
}

/** Ce qui manque avant d'enregistrer le choix ; null = enregistrable. */
export function manqueTva(tauxPct: number, motif: string | null | undefined, texte: string | null | undefined): string | null {
  if (tauxPct !== 0) return null;
  if (!motif) return "Choisissez le motif pour enregistrer « Non applicable ».";
  if (motif === "autre" && !texte?.trim()) return "Saisissez la mention à imprimer.";
  return null;
}
