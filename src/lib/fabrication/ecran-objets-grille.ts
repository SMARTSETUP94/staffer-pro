import { z } from 'zod';
import { nomRepere } from './helpers';

/**
 * Vue « Objets » des écrans atelier : densité des cartes, regroupement des repères et pagination.
 * Règles pures : tout tient dans la zone mesurée, sans barre de défilement ; le surplus part en pages.
 */
export const TAILLES_CARTES = ['automatique', 'grande', 'compacte'] as const;
export const tailleCartesSchema = z.enum(TAILLES_CARTES);
export type TailleCartes = z.infer<typeof tailleCartesSchema>;
export const LIBELLES_TAILLE: Record<TailleCartes, string> = { automatique: 'Automatique', grande: 'Grande', compacte: 'Compacte' };
export type Densite = 'grande' | 'moyenne' | 'compacte';
export const OBJETS_PAGE_MS = 15_000;
export const OBJETS_PAUSE_MS = 60_000;
/** Cible tactile minimale (px), quelle que soit la taille de l'écran. */
export const CIBLE_MIN_PX = 56;
/** Hauteur minimale du bouton « Terminer » des cartes moyennes et compactes (px). */
export const BOUTON_VALIDER_PX = 64;
/** Plus petite police à 1920 px de large (px) ; elle suit l'échelle de l'écran en dessous. */
export const POLICE_MIN_PX = 18;

export type PieceGrille = { id: string; code: string | null; nom: string; ordre: number; statut: 'a_faire' | 'termine' };

/** Jusqu'à 6 cartes : grandes ; 7 à 12 : moyennes ; au-delà : compactes. Le réglage du poste force grande ou compacte. */
export function densiteCartes(nombre: number, reglage: TailleCartes = 'automatique'): Densite {
  if (reglage !== 'automatique') return reglage;
  return nombre <= 6 ? 'grande' : nombre <= 12 ? 'moyenne' : 'compacte';
}
/** Échelle des polices et des cartes : 1 à 1920 px de large, jamais sous 0,72 (1366 px et tablettes). */
export const echelleEcran = (largeurFenetre: number) => Math.min(1, Math.max(0.72, largeurFenetre / 1920));

/** Pièces affichées : « à faire » d'abord, puis dans l'ordre du devis ; le filtre « À faire » retire les terminées. */
export function ordonnerPieces<T extends PieceGrille>(pieces: readonly T[], tout: boolean): T[] {
  return pieces.filter(p => tout || p.statut === 'a_faire')
    .sort((a, b) => Number(a.statut === 'termine') - Number(b.statut === 'termine') || a.ordre - b.ordre || a.id.localeCompare(b.id));
}
const cleObjet = (p: PieceGrille) => (p.code ? nomRepere(p.nom, p.code).toLocaleLowerCase('fr') : '');
/** Objets éclatés en repères : au moins deux pièces codées portant le même nom d'objet. */
export function objetsEclates(pieces: readonly PieceGrille[]) {
  const objets = new Map<string, { titre: string; total: number; faites: number }>();
  for (const p of pieces) {
    const cle = cleObjet(p); if (!cle) continue;
    const objet = objets.get(cle) ?? { titre: nomRepere(p.nom, p.code), total: 0, faites: 0 };
    objet.total += 1; if (p.statut === 'termine') objet.faites += 1; objets.set(cle, objet);
  }
  for (const [cle, objet] of objets) if (objet.total < 2) objets.delete(cle);
  return objets;
}

export type Geometrie = { colonnes: number; colonnesRepere: number; rangee: number; rangeeMax: number; titre: number; gap: number };
/** Colonnes et hauteurs minimales selon la zone réellement disponible (mesurée) et l'échelle de l'écran. */
export function geometrieCartes(densite: Densite, largeur: number, echelle: number): Geometrie {
  const cols = (min: number, max: number, gap: number) => Math.max(1, Math.min(max, Math.floor((largeur + gap) / (min * echelle + gap))));
  if (densite === 'grande') return { colonnes: cols(300, 3, 16), colonnesRepere: 1, rangee: Math.round(150 * echelle + 100), rangeeMax: Math.round(240 * echelle + 100), titre: 0, gap: 16 };
  // Moyenne : badge + code, nom, chaîne des métiers, puis bouton libellé pleine largeur.
  if (densite === 'moyenne') return { colonnes: cols(250, 4, 10), colonnesRepere: 1, rangee: Math.max(148, Math.round(194 * echelle)), rangeeMax: Math.max(174, Math.round(244 * echelle)), titre: 0, gap: 10 };
  return {
    colonnes: cols(232, 6, 8), colonnesRepere: Math.max(1, Math.min(10, Math.floor((largeur + 8) / (Math.max(150, 190 * echelle) + 8)))),
    rangee: Math.max(BOUTON_VALIDER_PX + 8, Math.round(84 * echelle)), rangeeMax: Math.round(150 * echelle), titre: Math.max(30, Math.round(40 * echelle)), gap: 8,
  };
}

export type LigneObjets =
  | { kind: 'titre'; cle: string; titre: string; suite: boolean }
  | { kind: 'rangee'; cle: string; colonnes: number; ids: string[]; repere: boolean };

/** Lignes de la grille : en compact, les repères d'un même objet sont réunis sous un en-tête, dans l'ordre d'affichage. */
export function lignesObjets(pieces: readonly PieceGrille[], tout: boolean, densite: Densite, g: Geometrie): LigneObjets[] {
  const visibles = ordonnerPieces(pieces, tout);
  const objets = densite === 'compacte' ? objetsEclates(pieces) : new Map<string, never>();
  const blocs: { cle: string; ids: string[] }[] = [];
  const parObjet = new Map<string, { cle: string; ids: string[] }>();
  for (const p of visibles) {
    const cle = cleObjet(p);
    if (cle && objets.has(cle)) {
      let bloc = parObjet.get(cle);
      if (!bloc) { bloc = { cle, ids: [] }; parObjet.set(cle, bloc); blocs.push(bloc); }
      bloc.ids.push(p.id);
    } else {
      const dernier = blocs[blocs.length - 1];
      if (dernier && dernier.cle === '') dernier.ids.push(p.id); else blocs.push({ cle: '', ids: [p.id] });
    }
  }
  const lignes: LigneObjets[] = [];
  blocs.forEach((bloc, b) => {
    const repere = bloc.cle !== '';
    if (repere) lignes.push({ kind: 'titre', cle: bloc.cle, titre: objets.get(bloc.cle)?.titre ?? '', suite: false });
    const colonnes = repere ? g.colonnesRepere : g.colonnes;
    for (let i = 0; i < bloc.ids.length; i += colonnes) lignes.push({ kind: 'rangee', cle: `${b}-${i}`, colonnes, ids: bloc.ids.slice(i, i + colonnes), repere });
  });
  return lignes;
}

/** Pages qui tiennent dans la hauteur mesurée : un en-tête n'est jamais seul en bas de page et il est répété « (suite) ». */
export function paginerObjets(lignes: readonly LigneObjets[], hauteur: number, g: Geometrie): LigneObjets[][] {
  const pages: LigneObjets[][] = [];
  let page: LigneObjets[] = []; let occupe = 0; let titre: Extract<LigneObjets, { kind: 'titre' }> | null = null;
  const cout = (l: LigneObjets, vide: boolean) => (l.kind === 'titre' ? g.titre : g.rangee) + (vide ? 0 : g.gap);
  const fermer = () => { if (page.length) pages.push(page); page = []; occupe = 0; };
  lignes.forEach((ligne, i) => {
    if (ligne.kind === 'titre') {
      titre = ligne;
      const suivante = lignes[i + 1];
      const besoin = cout(ligne, page.length === 0) + (suivante ? g.rangee + g.gap : 0);
      if (page.length && occupe + besoin > hauteur) fermer();
      page.push(ligne); occupe += cout(ligne, page.length === 1);
      return;
    }
    if (!ligne.repere) titre = null;
    if (page.some(l => l.kind === 'rangee') && occupe + cout(ligne, false) > hauteur) {
      fermer();
      if (ligne.repere && titre) { page.push({ ...titre, suite: true }); occupe += g.titre; }
    }
    page.push(ligne); occupe += cout(ligne, page.length === 1);
  });
  fermer();
  return pages.length ? pages : [[]];
}
export const piecesDePage = (page: readonly LigneObjets[]) => page.flatMap(l => (l.kind === 'rangee' ? l.ids : []));
