/** Le chantier ouvert sur « Mon chantier » d'un compte, pour le bouton « En cas d'accident » de l'en-tête. */
import { useSyncExternalStore } from "react";
import type { PageChantier } from "@/lib/chantier/types";
import type { ChantierAffiche } from "./regles";

export const chantierDe = (p: PageChantier | null): ChantierAffiche | null =>
  p ? { affaire_id: p.affaire.id, numero: p.affaire.numero, nom: p.affaire.nom, ...(p.adresse ? { adresse: p.adresse } : {}), ...(p.acces_site ? { acces: p.acces_site } : {}) } : null;

let courant: ChantierAffiche | null = null;
const ecouteurs = new Set<() => void>();
export function poserChantierAffiche(c: ChantierAffiche | null) {
  courant = c;
  ecouteurs.forEach((f) => f());
}
const abonner = (f: () => void) => { ecouteurs.add(f); return () => { ecouteurs.delete(f); }; };
export const useChantierAffiche = () => useSyncExternalStore(abonner, () => courant, () => null);
