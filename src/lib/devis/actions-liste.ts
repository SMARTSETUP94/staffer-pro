import type { DevisStatut } from "@/components/devis/editeur/api";
import { estBrouillon } from "@/lib/devis/statuts";

export type ActionStatut = DevisStatut | "envoye" | "revision" | "refuse_signe" | "progbat" | "retour_brouillon";

const PROVISOIRE = /^S\d{6}$/;
/** Depuis un brouillon, « envoyé » et « signé » enchaînent la finalisation (contrôles compris).
 * « À valider » n'est plus proposé ; le numéro ProGBat s'enregistre sans changer le statut.
 * Transitions proposées par la liste ; les RPC restent la frontière d'autorisation. */
export function actionsStatutListe(st: DevisStatut, ecrire: boolean, valider: boolean, numeroProgbat: string | null, dateEnvoi: string | null, refusSigneDisponible = false, retourBrouillonDisponible = false): ActionStatut[] {
  const actions: ActionStatut[] = [];
  if (ecrire && valider && estBrouillon(st)) actions.push("valide", "envoye", "signe");
  if (ecrire && valider && (st === "valide" || st === "transfere")) {
    if (st === "valide" || !dateEnvoi) actions.push("envoye");
    if (!numeroProgbat || PROVISOIRE.test(numeroProgbat)) actions.push("progbat");
    actions.push("signe");
  }
  // Finalisé → brouillon : ne jamais afficher l'action avant la migration qui fournit sa fonction.
  if (retourBrouillonDisponible && valider && st === "valide") actions.push("retour_brouillon");
  if (ecrire && valider && (estBrouillon(st) || st === "valide" || st === "transfere")) actions.push("refuse", "remplace");
  // Signé → refusé : ne jamais afficher l'action avant la migration qui fournit ses fonctions.
  if (refusSigneDisponible && valider && st === "signe") actions.push("refuse_signe");
  if (ecrire && st !== "brouillon" && st !== "a_valider") actions.push("revision");
  return actions;
}
