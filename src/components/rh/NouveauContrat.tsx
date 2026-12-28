// PROVISOIRE (lot 2.19) : bouche-trou pour que l'application se construise. À écraser par le vrai fichier de l'envoi attendu.
import type { Chantier, DemandeRh, PersonneTexte } from "@/lib/rh";

export function useAnnuaire() {
  return { data: undefined as { personnes: PersonneTexte[]; chantiers: Chantier[] } | undefined };
}
export function NouveauContrat(_p: { demande: DemandeRh | null; onFermer: () => void; onFait: () => void }) {
  return null;
}
