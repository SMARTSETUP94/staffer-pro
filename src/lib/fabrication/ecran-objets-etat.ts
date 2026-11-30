import { ATELIER_METIERS } from './contracts';

/**
 * Écrans atelier : état d'une pièce pour le métier du poste, tel qu'il est écrit sur la carte.
 * Règles pures, partagées par les cartes, la fiche et l'aperçu : aucun état n'est deviné.
 */
type Statut = 'a_faire' | 'termine';
export type PieceEtat = { statut: Statut; prete: boolean; attend_metier_ids: readonly number[]; par: string | null; termine_le: string | null };
export type EtatCarte = 'a_faire' | 'termine' | 'attente';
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

/** Badge de la carte : TERMINÉ, EN ATTENTE de <métiers précédents non finis>, sinon À FAIRE. */
export function etatPiece(p: PieceEtat, maintenant: Date): { etat: EtatCarte; libelle: string; detail: string } {
  if (p.statut === 'termine') {
    const detail = [p.par ? `par ${p.par}` : '', heureValidation(p.termine_le, maintenant)].filter(Boolean).join(' · ');
    return { etat: 'termine', libelle: 'TERMINÉ', detail };
  }
  if (!p.prete && p.attend_metier_ids.length > 0) return { etat: 'attente', libelle: 'EN ATTENTE', detail: `de ${p.attend_metier_ids.map(nomMetier).join(', ')}` };
  return { etat: 'a_faire', libelle: 'À FAIRE', detail: '' };
}

export type MaillonChaine = { metier_id: number; statut: Statut };
export type Pastille = { metier_id: number; court: string; nom: string; symbole: '✓' | '●' | '○'; etat: 'termine' | 'en_cours' | 'a_venir'; poste: boolean };
/**
 * Chaîne des métiers d'une pièce, dans l'ordre de fabrication : ✓ terminé, ● le premier métier non terminé
 * (c'est là qu'en est la pièce), ○ les suivants. `poste` marque le métier de l'écran.
 */
export function chaineMetiers(chaine: readonly MaillonChaine[], metierPoste: number): Pastille[] {
  let enCours = false;
  return chaine.map(m => {
    const base = { metier_id: m.metier_id, court: courtMetier(m.metier_id), nom: nomMetier(m.metier_id), poste: m.metier_id === metierPoste };
    if (m.statut === 'termine') return { ...base, symbole: '✓' as const, etat: 'termine' as const };
    if (!enCours) { enCours = true; return { ...base, symbole: '●' as const, etat: 'en_cours' as const }; }
    return { ...base, symbole: '○' as const, etat: 'a_venir' as const };
  });
}
/** Lecture à voix haute de la chaîne (« Numérique terminé, Menuiserie en cours, Peinture à venir »). */
export const chaineLue = (pastilles: readonly Pastille[]) => pastilles.map(p => `${p.nom} ${p.etat === 'termine' ? 'terminé' : p.etat === 'en_cours' ? 'en cours' : 'à venir'}`).join(', ');

/** Compteurs de l'en-tête du chantier : « 6 à faire · 0 terminées ». */
export function compteursChantier(total: number, terminees: number) {
  const aFaire = Math.max(0, total - terminees);
  return { aFaire, terminees, texte: `${aFaire} à faire · ${terminees} terminée${terminees === 1 ? '' : 's'}` };
}
/** Libellé du bouton de validation : toujours le métier pour lequel on valide. */
export const libelleTerminer = (metier: number) => `Terminer – ${nomMetier(metier)}`;
