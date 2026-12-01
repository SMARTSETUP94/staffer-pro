import type { DevisStatut } from "@/components/devis/editeur/api";

export type ActionStatut = DevisStatut | "envoye" | "revision" | "refuse_signe";

/** Depuis brouillon/à valider, « envoyé » et « signé » enchaînent la finalisation (contrôles compris).
 * Transitions proposées par la liste ; les RPC restent la frontière d'autorisation. */
export function actionsStatutListe(st: DevisStatut, ecrire: boolean, valider: boolean, numeroProgbat: string | null, dateEnvoi: string | null, refusSigneDisponible = false): ActionStatut[] {
  const actions: ActionStatut[] = [];
  if (ecrire && st === "a_valider") actions.push("brouillon");
  if (ecrire && st === "brouillon") actions.push("a_valider");
  if (ecrire && valider && (st === "brouillon" || st === "a_valider")) actions.push("valide", "envoye", "signe");
  if (ecrire && valider && (st === "valide" || st === "transfere")) {
    if (st === "valide" || (numeroProgbat && !dateEnvoi)) actions.push("envoye");
    if (st === "valide") actions.push("transfere");
    actions.push("signe");
  }
  if (ecrire && valider && ["brouillon", "a_valider", "valide", "transfere"].includes(st)) actions.push("refuse", "remplace");
  // Signé → refusé : ne jamais afficher l'action avant la migration qui fournit ses fonctions.
  if (refusSigneDisponible && valider && st === "signe") actions.push("refuse_signe");
  if (ecrire && st !== "brouillon") actions.push("revision");
  return actions;
}