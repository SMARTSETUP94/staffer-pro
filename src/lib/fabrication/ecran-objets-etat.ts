import { ATELIER_METIERS } from './contracts';
import { quantiteComptee } from './ecran-suivi';

/**
 * Écrans atelier : état d'une pièce pour le métier du poste, tel qu'il est écrit sur la carte.
 * Règles pures, partagées par les cartes, la fiche et l'aperçu : aucun état n'est deviné.
 */
type Statut = 'a_faire' | 'termine';
export type PieceEtat = { statut: Statut; prete: boolean; attend_metier_ids: readonly number[]; par: string | null; termine_le: string | null };
export type EtatCarte = 'a_faire' | 'termine' | 'attente' | 'en_cours';
/** Pièce commencée (suivi). `metier_id` n'est renseigné que dans « Tous », pour nommer le métier commencé. */
export type SuiviEtat = { commence_le: string; commence_par: string; faits: number; metier_id?: number };
export const THEMES_ECRAN = ['clair', 'sombre'] as const;
export type ThemeEcran = typeof THEMES_ECRAN[number];
export const LIBELLES_THEME: Record<ThemeEcran, string> = { clair: 'Clair', sombre: 'Sombre' };

const metierDe = (id: number) => ATELIER_METIERS.find(m => m.id === id);
export const nomMetier = (id: number) => metierDe(id)?.nom ?? 'Métier';
/** Nom court sans point final (« Num », « Métal », « Bois », « Peint », « UV », « Tap »). */
export const courtMetier = (id: number) => (metierDe(id)?.court ?? '?').replace(/\.$/, '');
/** Suffixe du jeton de couleur du métier (--metier-menuiserie…). */
export const jetonMetier = (id: number) => (metierDe(id)?.fond ?? 'bg-primary').replace(/^bg-/, '');

const jourParis = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(d);
/** « 14:32 » le jour même (heure de Paris), « 29/11 14:32 » sinon. */
export function heureValidation(termineLe: string | null, maintenant: Date): string {
  if (!termineLe) return '';
  const d = new Date(termineLe); if (Number.isNaN(d.getTime())) return '';
  const heure = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(d);
  if (jourParis(d) === jourParis(maintenant)) return heure;
  return `${new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit' }).format(d)} ${heure}`;
}

// Libellé « Prénom · Poste » écrit par la tablette : le prénom ne contient que des lettres, espaces, tirets, apostrophes.
const AVEC_PRENOM = /^\p{L}[\p{L} '’-]* · /u;
export const aUnPrenom = (par: string) => AVEC_PRENOM.test(par);
/** « par Menuiserie 1 · 14:32 » ; avec un prénom, « par Inès · Menuiserie 1, 14:32 ». */
export function auteurEtHeure(par: string | null, heure: string): string {
  if (!par) return heure;
  return heure ? `par ${par}${aUnPrenom(par) ? ', ' : ' · '}${heure}` : `par ${par}`;
}

/** Badge d'une pièce : TERMINÉ, sinon EN COURS si elle est commencée, EN ATTENTE de <métiers précédents non finis>, sinon À FAIRE. */
export function etatPiece(p: PieceEtat, maintenant: Date, suivi?: SuiviEtat): { etat: EtatCarte; libelle: string; detail: string } {
  if (p.statut === 'termine') {
    return { etat: 'termine', libelle: 'TERMINÉ', detail: auteurEtHeure(p.par, heureValidation(p.termine_le, maintenant)) };
  }
  if (suivi) {
    const detail = [suivi.metier_id ? courtMetier(suivi.metier_id) : '', suivi.commence_par, heureValidation(suivi.commence_le, maintenant)].filter(Boolean).join(' · ');
    return { etat: 'en_cours', libelle: 'EN COURS', detail };
  }
  if (!p.prete && p.attend_metier_ids.length > 0) return { etat: 'attente', libelle: 'EN ATTENTE', detail: `de ${p.attend_metier_ids.map(nomMetier).join(', ')}` };
  return { etat: 'a_faire', libelle: 'À FAIRE', detail: '' };
}
/** Badge d'une carte : pour une pièce comptée, « EN COURS · 2 sur 4 » remplace le prénom et l'heure. */
export function etatCarte(p: PieceEtat & { quantite: number }, maintenant: Date, suivi?: SuiviEtat) {
  const e = etatPiece(p, maintenant, suivi);
  const total = e.etat === 'en_cours' ? quantiteComptee(p.quantite) : null;
  if (!suivi || total === null) return e;
  return { ...e, detail: [suivi.metier_id ? courtMetier(suivi.metier_id) : '', `${Math.min(suivi.faits, total)} sur ${total}`].filter(Boolean).join(' · ') };
}

export type MaillonChaine = { metier_id: number; statut: Statut };
export type Pastille = { metier_id: number; court: string; nom: string; symbole: '✓' | '●' | '○'; etat: 'termine' | 'a_son_tour' | 'a_venir'; poste: boolean };
/**
 * Chaîne des métiers d'une pièce, dans l'ordre de fabrication : ✓ terminé, ● le premier métier non terminé
 * (c'est à son tour), ○ les suivants. « En cours » est réservé à une pièce commencée. `poste` marque le métier de l'écran.
 */
export function chaineMetiers(chaine: readonly MaillonChaine[], metierPoste: number): Pastille[] {
  let tourPasse = false;
  return chaine.map(m => {
    const base = { metier_id: m.metier_id, court: courtMetier(m.metier_id), nom: nomMetier(m.metier_id), poste: m.metier_id === metierPoste };
    if (m.statut === 'termine') return { ...base, symbole: '✓' as const, etat: 'termine' as const };
    if (!tourPasse) { tourPasse = true; return { ...base, symbole: '●' as const, etat: 'a_son_tour' as const }; }
    return { ...base, symbole: '○' as const, etat: 'a_venir' as const };
  });
}
/** Lecture à voix haute de la chaîne (« Numérique terminé, Menuiserie à son tour, Peinture à venir »). */
export const chaineLue = (pastilles: readonly Pastille[]) => pastilles.map(p => `${p.nom} ${p.etat === 'termine' ? 'terminé' : p.etat === 'a_son_tour' ? 'à son tour' : 'à venir'}`).join(', ');

/** Compteurs de l'en-tête du chantier : « 6 à faire · 0 terminées ». */
export function compteursChantier(total: number, terminees: number) {
  const aFaire = Math.max(0, total - terminees);
  return { aFaire, terminees, texte: `${aFaire} à faire · ${terminees} terminée${terminees === 1 ? '' : 's'}` };
}
/** Libellé du bouton de validation : toujours le métier pour lequel on valide. */
export const libelleTerminer = (metier: number) => `Terminer – ${nomMetier(metier)}`;
