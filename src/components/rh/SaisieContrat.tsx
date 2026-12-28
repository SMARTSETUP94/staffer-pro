// PROVISOIRE (lot 2.19) : bouche-trou pour que l'application se construise. À écraser par le vrai fichier de l'envoi attendu.
import type { Chantier, DemandeLue, PersonneTexte } from "@/lib/rh";

export type Saisie = { personnes: string[]; du: string; au: string; chantiers: string[]; mot: string };
export function SaisieContrat(_p: { annuaire: { personnes: PersonneTexte[]; chantiers: Chantier[] } | undefined; valeur: Saisie; onChange: (s: Saisie) => void; avecMot?: boolean; lire: (texte: string) => DemandeLue }) {
  return <p>Les écrans RH sont en cours d'installation.</p>;
}
