import { z } from 'zod';
/**
 * Choix d'affichage propres à chaque tablette (chantier, onglet, filtre, page des objets, métier, « Tout l'atelier », pause).
 * Ils restent dans le navigateur de la tablette : jamais dans la base ni dans le flux temps réel,
 * si bien que plusieurs tablettes ouvertes sur le même lien ne se dérangent pas.
 */
const affichageSchema = z.object({
 affaire: z.string().uuid().nullable(),
 vue: z.enum(['objets', 'planning']),
 tout: z.boolean(),
 metier: z.number().int(),
 planningTout: z.boolean(),
 pause: z.boolean(),
 page: z.number().int().min(0).max(999),
}).partial().strip();
export type AffichageEcran = z.infer<typeof affichageSchema>;
export const cleAffichage = (poste: string) => `ae-affichage:${poste}`;
/** Valeur mémorisée relue avec prudence : illisible ou inattendue = aucun choix ; un onglet inconnu (ni métier d'atelier ni « Tous ») est ignoré. */
export function lireAffichage(brut: string | null | undefined, metiers: readonly number[]): AffichageEcran {
 if (!brut) return {};
 try {
  const lu = affichageSchema.safeParse(JSON.parse(brut));
  if (!lu.success) return {};
  const { metier, ...reste } = lu.data;
  return metier !== undefined && metiers.includes(metier) ? { ...reste, metier } : reste;
 } catch { return {}; }
}
export function chargerAffichage(poste: string, metiers: readonly number[]): AffichageEcran {
 try { return lireAffichage(window.localStorage.getItem(cleAffichage(poste)), metiers); } catch { return {}; }
}
export function memoriserAffichage(poste: string, affichage: AffichageEcran) {
 try { window.localStorage.setItem(cleAffichage(poste), JSON.stringify(affichage)); } catch { /* stockage indisponible : les choix valent pour la séance */ }
}
export function oublierAffichage(poste: string) {
 try { window.localStorage.removeItem(cleAffichage(poste)); } catch { /* stockage indisponible */ }
}
