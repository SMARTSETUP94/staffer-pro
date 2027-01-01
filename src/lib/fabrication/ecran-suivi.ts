import { z } from 'zod';

/**
 * Écrans atelier : qui travaille, « Je commence », « 2 sur 4 ». Règles pures.
 * Le suivi se lit à part des lectures existantes. Tant que ses fonctions manquent en base, l'écran reste inchangé.
 * Le prénom sert à savoir à qui parler : aucune durée par personne n'est calculée ni affichée.
 */
export const suiviSchema = z.object({ id: z.string().uuid(), commence_le: z.string(), commence_par: z.string(), faits: z.number().int().min(0) }).strict();
export type Suivi = z.infer<typeof suiviSchema>;
export type SuiviMetier = Suivi & { metier_id: number };
/** Réponse de « Je commence » et du compte. */
export const gesteSchema = z.object({ deja_termine: z.boolean(), deja_commence: z.boolean(), par: z.string().nullable(), quand: z.string().nullable(), faits: z.number().int().min(0).optional() }).strict();
export type Geste = z.infer<typeof gesteSchema>;
/** Identifiant sans chantier : sert à savoir si le suivi existe quand aucun chantier n'est affiché. */
export const AUCUNE_AFFAIRE = '00000000-0000-0000-0000-000000000000';
export const PRENOM_MAX = 40;

/** Même nettoyage que la base : lettres, espace, tiret, apostrophe, jamais de chiffre ; vide = aucun prénom. */
export function nettoyerPrenom(saisie: string): string {
  const propre = saisie.normalize('NFC').replace(/[^\p{L} '’-]/gu, '').replace(/ +/g, ' ').trim();
  const court = Array.from(propre).slice(0, PRENOM_MAX).join('').trim();
  return /\p{L}/u.test(court) ? court : '';
}

/** Quantité qui se compte : entière, de 2 à 200 (la quantité d'une pièce est décimale en base). */
export function quantiteComptee(quantite: number): number | null {
  return Number.isInteger(quantite) && quantite >= 2 && quantite <= 200 ? quantite : null;
}

/** Le compte part quand le doigt s'arrête. */
export const PAUSE_COMPTE_MS = 600;
export type Compteur = { lire: () => number; toucher: (pas: 1 | -1) => void; relire: (faits: number, total: number) => void; vider: () => Promise<void> };
/**
 * Compte d'une pièce, sans écran. Chaque appui change le nombre tout de suite ; l'écart (+3, −1) part en une fois quand le
 * doigt s'arrête, ou dès `vider`, un envoi à la fois. Deux tablettes qui comptent ensemble s'ajoutent donc.
 * `envoyer` rend le nombre de la base, ou null si rien n'est confirmé : le nombre revient alors à la dernière relecture.
 */
export function creerCompteur(faits: number, total: number, envoyer: (ecart: number) => Promise<number | null>, changer: () => void): Compteur {
  let base = faits; let relu = faits; let max = total;
  let attente = 0; let partis = 0; // appuis pas encore confirmés par la base ; parmi eux, ceux déjà envoyés
  let file: Promise<void> = Promise.resolve();
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  function vider(): Promise<void> {
    clearTimeout(minuteur);
    const ecart = attente - partis;
    if (ecart !== 0) {
      partis += ecart;
      file = file.then(async () => {
        const recu = await envoyer(ecart).catch(() => null);
        attente -= ecart; partis -= ecart; base = recu ?? relu;
        changer();
      });
    }
    return file;
  }
  return {
    lire: () => Math.min(max, Math.max(0, base + attente)),
    toucher: pas => {
      const voulu = base + attente + pas;
      if (voulu < 0 || voulu > max) return;
      attente += pas; changer();
      clearTimeout(minuteur); minuteur = setTimeout(() => { void vider(); }, PAUSE_COMPTE_MS);
    },
    // Pendant un envoi, la relecture contient peut-être déjà ces appuis : on attend la réponse.
    relire: (lus, quantite) => { relu = lus; max = quantite; if (partis === 0) base = lus; changer(); },
    vider,
  };
}

/** La note d'un signalement commence par « Inès : » quand un prénom est choisi. */
export function notePrefixee(prenom: string | undefined, note: string): string {
  const nom = nettoyerPrenom(prenom ?? '');
  return nom ? `${nom} : ${note}`.trimEnd().slice(0, 3000) : note;
}

/**
 * Prénoms proposés : ceux du planning du jour pour le métier affiché (tous les métiers dans « Tous »).
 * Deux personnes du même prénom : on ajoute l'initiale, pour savoir à qui parler.
 */
export function prenomsDuJour(lignes: ReadonlyArray<{ date: string; prenom: string; initiale: string; metier_id: number }>, metier: number | null, jour: string): string[] {
  const personnes = new Map<string, { prenom: string; initiale: string }>();
  for (const l of lignes) {
    if (l.date !== jour || (metier !== null && l.metier_id !== metier)) continue;
    const prenom = nettoyerPrenom(l.prenom);
    if (prenom) personnes.set(`${prenom}\u0000${l.initiale}`, { prenom, initiale: l.initiale });
  }
  const homonymes = new Map<string, number>();
  for (const p of personnes.values()) homonymes.set(p.prenom, (homonymes.get(p.prenom) ?? 0) + 1);
  return [...new Set([...personnes.values()].map(p => nettoyerPrenom((homonymes.get(p.prenom) ?? 0) > 1 ? `${p.prenom} ${p.initiale}` : p.prenom)))]
    .sort((a, b) => a.localeCompare(b, 'fr'));
}

/** « à 10:42 » le jour même (heure de Paris), « le 29/11 à 10:42 » sinon. */
export function momentDe(quand: string | null, maintenant: Date): string {
  const d = quand ? new Date(quand) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const format = (options: Intl.DateTimeFormatOptions, date: Date) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', ...options }).format(date);
  const jour = (date: Date) => format({ year: 'numeric', month: '2-digit', day: '2-digit' }, date);
  const heure = format({ hour: '2-digit', minute: '2-digit' }, d);
  return jour(d) === jour(maintenant) ? `à ${heure}` : `le ${format({ day: '2-digit', month: '2-digit' }, d)} à ${heure}`;
}

/** Lit le suivi d'un chantier pour un métier, ou pour les six dans « Tous ». `null` : le suivi n'existe pas en base. */
export async function lireSuiviMetiers(lire: (metier: number) => Promise<Suivi[] | null>, metiers: readonly number[]) {
  const lignes: SuiviMetier[] = [];
  for (const metier of metiers) {
    const lues = await lire(metier);
    if (lues === null) return { disponible: false as const, lignes: [] };
    lignes.push(...lues.map(l => ({ ...l, metier_id: metier })));
  }
  return { disponible: true as const, lignes };
}
