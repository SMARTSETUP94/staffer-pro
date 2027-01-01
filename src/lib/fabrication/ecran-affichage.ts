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

// Qui travaille sur cette tablette : un prénom par poste, valable le jour même (heure de Paris), jamais un compte.
const quiSchema = z.object({ prenom: z.string().min(1).max(40), jour: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
export type QuiTravaille = z.infer<typeof quiSchema>;
export const clePrenom = (poste: string) => `ae-prenom:${poste}`;
export const jourDeParis = (date: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(date);
/** Choix relu seulement s'il date d'aujourd'hui : oublié à minuit. */
export function lirePrenom(brut: string | null | undefined, jour: string): QuiTravaille | null {
 if (!brut) return null;
 try { const lu = quiSchema.safeParse(JSON.parse(brut)); return lu.success && lu.data.jour === jour ? lu.data : null; } catch { return null; }
}
export function chargerPrenom(poste: string, jour: string): QuiTravaille | null {
 try {
  const lu = lirePrenom(window.localStorage.getItem(clePrenom(poste)), jour);
  if (!lu) window.localStorage.removeItem(clePrenom(poste));
  return lu;
 } catch { return null; }
}
export function memoriserPrenom(poste: string, qui: QuiTravaille) {
 try { window.localStorage.setItem(clePrenom(poste), JSON.stringify(qui)); } catch { /* stockage indisponible : le choix vaut pour la séance */ }
}
export function oublierPrenom(poste: string) {
 try { window.localStorage.removeItem(clePrenom(poste)); } catch { /* stockage indisponible */ }
}
