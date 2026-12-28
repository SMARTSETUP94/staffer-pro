// PROVISOIRE (lot 2.19) : bouche-trou pour que l'application se construise. À écraser par le vrai fichier de l'envoi attendu.
import type { PersonneRh } from "@/lib/rh";

export type FicheRh = PersonneRh;
export function Fiche(_p: { personne: FicheRh; onFermer: () => void }) {
  return null;
}
