import { ATELIER_METIERS } from './contracts';
import type { ScreenChaine, ScreenChantier, ScreenPiece } from './ecran-contracts';

/**
 * Écrans atelier : chaque tablette accède à tous les métiers et filtre à la main.
 * Règles pures de l'onglet « Tous » et du choix d'onglet, partagées par l'écran, l'aperçu et les essais.
 */
/** Onglet « Tous » : toutes les pièces, avec l'état de chaque métier. On n'y valide que par une pastille, après confirmation. */
export const ONGLET_TOUS = 0;
export type MetierAtelier = typeof ATELIER_METIERS[number]['id'];
export const METIERS_ATELIER: readonly MetierAtelier[] = ATELIER_METIERS.map(m => m.id);
type Statut = 'a_faire' | 'termine';
export type EtatMetierTous = { metier_id: number; statut: Statut; par: string | null; termine_le: string | null };
export type PieceTous = Pick<ScreenPiece, 'id' | 'code' | 'nom' | 'quantite' | 'emplacement' | 'dimensions' | 'finition' | 'ordre'> & { metiers: EtatMetierTous[] };

/** Métiers ouverts sur une tablette : les six dès que la base l'autorise (ou dans l'aperçu), sinon ceux du poste. */
export function metiersOuverts(metiersPoste: readonly number[], tousMetiers: boolean): MetierAtelier[] {
  return METIERS_ATELIER.filter(m => tousMetiers || metiersPoste.includes(m));
}
/**
 * Onglet affiché : le choix mémorisé de la tablette s'il est ouvert, sinon le métier par défaut du poste,
 * sinon le premier métier ouvert. « Tous » n'existe que si les six métiers sont ouverts.
 */
export function ongletEffectif(choix: number | undefined, ouverts: readonly number[], defaut: number | null | undefined): number {
  const tous = ouverts.length === METIERS_ATELIER.length;
  if (choix === ONGLET_TOUS && tous) return ONGLET_TOUS;
  if (choix !== undefined && ouverts.includes(choix)) return choix;
  if (defaut != null && ouverts.includes(defaut)) return defaut;
  return ouverts[0] ?? 3;
}

/**
 * Assemble les lectures par métier d'un chantier en une liste de pièces, chacune avec l'état de tous ses métiers.
 * L'ordre des métiers d'une pièce est celui de sa chaîne de fabrication quand elle est connue, sinon l'ordre de l'atelier.
 */
export function fusionnerPieces(parMetier: ReadonlyArray<{ metier: number; pieces: readonly ScreenPiece[] }>, chaines: readonly ScreenChaine[]): PieceTous[] {
  const ordreChaine = new Map(chaines.map(c => [c.id, c.metiers.map(m => m.metier_id)]));
  const pieces = new Map<string, PieceTous>();
  for (const metier of METIERS_ATELIER) {
    for (const p of parMetier.find(x => x.metier === metier)?.pieces ?? []) {
      const piece = pieces.get(p.id) ?? { id: p.id, code: p.code, nom: p.nom, quantite: p.quantite, emplacement: p.emplacement, dimensions: p.dimensions, finition: p.finition, ordre: p.ordre, metiers: [] };
      piece.metiers.push({ metier_id: metier, statut: p.statut, par: p.par, termine_le: p.termine_le });
      pieces.set(p.id, piece);
    }
  }
  for (const piece of pieces.values()) {
    const ordre = ordreChaine.get(piece.id);
    if (ordre) piece.metiers.sort((a, b) => rang(ordre, a.metier_id) - rang(ordre, b.metier_id));
  }
  return [...pieces.values()].sort((a, b) => a.ordre - b.ordre || a.id.localeCompare(b.id));
}
const rang = (ordre: readonly number[], metier: number) => { const i = ordre.indexOf(metier); return i < 0 ? ordre.length + METIERS_ATELIER.findIndex(m => m === metier) : i; };

/** Lecteurs d'un chantier pour un métier (écran ou aperçu), une page à la fois. */
export type LecteursTous = {
  pieces: (metier: number, affaire: string, debut: number) => Promise<{ total: number; lignes: ScreenPiece[] }>;
  chaines: (metier: number, affaire: string, debut: number) => Promise<{ total: number; lignes: ScreenChaine[] }>;
};
/** Lit les pièces du chantier pour les six métiers, puis la chaîne jusqu'à ce que chaque pièce ait la sienne. */
export async function lirePiecesTous(lecteurs: LecteursTous, affaire: string): Promise<PieceTous[]> {
  const parMetier = await Promise.all(METIERS_ATELIER.map(async metier => {
    const pieces: ScreenPiece[] = []; let total = 0;
    for (let debut = 0; debut === 0 || debut < total; debut += 100) {
      const page = await lecteurs.pieces(metier, affaire, debut); total = page.total;
      if (total > 10000) throw new Error('Trop de pièces');
      pieces.push(...page.lignes); if (page.lignes.length === 0) break;
    }
    return { metier, pieces };
  }));
  const sansChaine = new Set(parMetier.flatMap(x => x.pieces.map(p => p.id)));
  const chaines: ScreenChaine[] = [];
  for (const { metier, pieces } of parMetier) {
    if (!pieces.some(p => sansChaine.has(p.id))) continue;
    let total = 0; let lues = 0;
    for (let debut = 0; debut === 0 || debut < total; debut += 200) {
      const page = await lecteurs.chaines(metier, affaire, debut); total = page.total;
      for (const c of page.lignes) if (sansChaine.delete(c.id)) chaines.push(c);
      lues += page.lignes.length; if (page.lignes.length === 0) break;
    }
    // Lecture de la chaîne pas encore disponible : l'ordre de l'atelier suffit, inutile d'insister.
    if (lues === 0) break;
  }
  return fusionnerPieces(parMetier, chaines);
}

/** Pièce terminée dans l'onglet « Tous » : tous ses métiers le sont. */
export const pieceTerminee = (p: PieceTous) => p.metiers.length > 0 && p.metiers.every(m => m.statut === 'termine');
/** Métier où en est la pièce : le premier non terminé, sinon le dernier. Sert à ouvrir sa fiche depuis « Tous ». */
export function metierEnCours(p: PieceTous): number {
  return (p.metiers.find(m => m.statut !== 'termine') ?? p.metiers[p.metiers.length - 1])?.metier_id ?? 3;
}
/** Carte de l'onglet « Tous » : À FAIRE tant qu'un métier reste à faire, TERMINÉ (dernier poste, dernière heure) ensuite. */
export function cartesTous(pieces: readonly PieceTous[]): ScreenPiece[] {
  return pieces.map(p => {
    const termine = pieceTerminee(p);
    const dernier = termine ? [...p.metiers].sort((a, b) => (a.termine_le ?? '').localeCompare(b.termine_le ?? '')).pop() : undefined;
    const { metiers: _, ...carte } = p;
    return { ...carte, statut: termine ? 'termine' as const : 'a_faire' as const, termine_le: dernier?.termine_le ?? null, par: dernier?.par ?? null, prete: true, precedent: null, attend_metier_ids: [] };
  });
}
/** Chantiers de l'onglet « Tous » : réunion des listes par métier ; total et terminées comptent les validations de métier. */
export function chantiersTous(listes: ReadonlyArray<readonly ScreenChantier[]>): ScreenChantier[] {
  const tous = new Map<string, ScreenChantier>();
  for (const liste of listes) for (const c of liste) {
    const deja = tous.get(c.id);
    tous.set(c.id, deja ? { ...deja, total: deja.total + c.total, terminees: deja.terminees + c.terminees } : { ...c });
  }
  return [...tous.values()].sort((a, b) => (a.date_montage ?? '9999').localeCompare(b.date_montage ?? '9999') || a.numero.localeCompare(b.numero));
}
/** « 3 validations à faire » : dans « Tous », un chantier compte des validations de métier, pas des pièces. */
export function validationsAFaire(c: Pick<ScreenChantier, 'total' | 'terminees'>): string {
  const n = Math.max(0, c.total - c.terminees);
  return `${n} validation${n === 1 ? '' : 's'} à faire`;
}
