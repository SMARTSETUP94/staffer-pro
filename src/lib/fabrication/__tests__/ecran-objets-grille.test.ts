import { describe, expect, it } from 'vitest';
import {
 densiteCartes, echelleEcran, geometrieCartes, lignesObjets, objetsEclates, ordonnerPieces, paginerObjets, piecesDePage,
 BOUTON_VALIDER_PX, CIBLE_MIN_PX, POLICE_MIN_PX, type PieceGrille,
} from '../ecran-objets-grille';

const piece = (i: number, extra: Partial<PieceGrille> = {}): PieceGrille => ({ id: `p${String(i).padStart(3, '0')}`, code: null, nom: `Pièce fictive ${i}`, ordre: i, statut: 'a_faire', ...extra });
const liste = (n: number) => Array.from({ length: n }, (_, i) => piece(i + 1));
// Zone des pièces mesurée sur les trois écrans de recette (largeur × hauteur utiles, hors bandeaux et liste des chantiers).
// Zones mesurées sur le banc (poste à un métier) : la ligne de titre n'existe plus quand tout tient sur une page.
const ECRANS = [{ nom: '1920×1080', fenetre: 1920, l: 1534, h: 804 }, { nom: '1366×768', fenetre: 1366, l: 1050, h: 504 }, { nom: 'tablette 1280×800', fenetre: 1280, l: 964, h: 536 }];
function pages(pieces: PieceGrille[], ecran: typeof ECRANS[number], tout = false, reglage: 'automatique' | 'grande' | 'compacte' = 'automatique') {
 const densite = densiteCartes(ordonnerPieces(pieces, tout).length, reglage);
 const g = geometrieCartes(densite, ecran.l, echelleEcran(ecran.fenetre));
 return { densite, g, pages: paginerObjets(lignesObjets(pieces, tout, densite, g), ecran.h, g) };
}
const hauteur = (page: ReturnType<typeof pages>['pages'][number], g: ReturnType<typeof pages>['g']) =>
 page.reduce((t, l) => t + (l.kind === 'titre' ? g.titre : g.rangee), 0) + Math.max(0, page.length - 1) * g.gap;

describe('Vue Objets des écrans : densité automatique', () => {
 it('jusqu’à 6 cartes : grandes ; 7 à 12 : moyennes ; 13 et plus : compactes', () => {
  expect([1, 3, 6].map(n => densiteCartes(n))).toEqual(['grande', 'grande', 'grande']);
  expect([7, 10, 12].map(n => densiteCartes(n))).toEqual(['moyenne', 'moyenne', 'moyenne']);
  expect([13, 24, 60].map(n => densiteCartes(n))).toEqual(['compacte', 'compacte', 'compacte']);
 });
 it('le réglage du poste force grande ou compacte quel que soit le nombre', () => {
  expect(densiteCartes(60, 'grande')).toBe('grande');
  expect(densiteCartes(3, 'compacte')).toBe('compacte');
  expect(densiteCartes(10, 'automatique')).toBe('moyenne');
 });
 it('moyennes : 4 colonnes ; compactes : 5 à 6 colonnes à 1920', () => {
  expect(geometrieCartes('moyenne', 1534, 1).colonnes).toBe(4);
  expect(geometrieCartes('compacte', 1534, 1).colonnes).toBe(6);
  expect(geometrieCartes('grande', 1534, 1).colonnes).toBe(3);
 });
 it('aucune cible tactile sous 56 px et bouton ✓ d’au moins 64 px, sur les trois écrans', () => {
  for (const e of ECRANS) for (const d of ['grande', 'moyenne', 'compacte'] as const) {
   expect(geometrieCartes(d, e.l, echelleEcran(e.fenetre)).rangee).toBeGreaterThanOrEqual(Math.max(CIBLE_MIN_PX, BOUTON_VALIDER_PX));
  }
 });
 it('pas de police sous 18 px à 1920 px', () => { expect(POLICE_MIN_PX * echelleEcran(1920)).toBe(18); });
});

describe('Vue Objets des écrans : tout tient sans défilement', () => {
 it.each(ECRANS)('3, 10 et 24 pièces tiennent sur une seule page à $nom', ecran => {
  for (const n of [3, 10, 24]) {
   const r = pages(liste(n), ecran);
   expect(r.pages).toHaveLength(1);
   expect(piecesDePage(r.pages[0]!)).toHaveLength(n);
  }
 });
 it.each(ECRANS)('aucune page ne dépasse la hauteur mesurée à $nom, de 1 à 80 pièces', ecran => {
  for (let n = 1; n <= 80; n++) for (const p of pages(liste(n), ecran).pages) expect(hauteur(p, pages(liste(n), ecran).g)).toBeLessThanOrEqual(ecran.h);
 });
 it.each(ECRANS)('60 pièces : plusieurs pages, chaque pièce une seule fois, dans l’ordre du devis, à $nom', ecran => {
  const r = pages(liste(60), ecran);
  expect(r.pages.length).toBeGreaterThan(1);
  expect(r.pages.flatMap(piecesDePage)).toEqual(liste(60).map(p => p.id));
 });
 it('zone minuscule : au moins une rangée par page, jamais de boucle', () => {
  const r = pages(liste(5), { nom: 'mini', fenetre: 1366, l: 300, h: 40 });
  expect(r.pages.flatMap(piecesDePage)).toHaveLength(5);
  expect(r.pages.every(p => piecesDePage(p).length >= 1)).toBe(true);
 });
});

describe('Vue Objets des écrans : ordre et filtre', () => {
 const melange = [piece(1, { statut: 'termine' }), piece(2), piece(3, { statut: 'termine' }), piece(4)];
 it('« à faire » d’abord, puis dans l’ordre du devis', () => { expect(ordonnerPieces(melange, true).map(p => p.ordre)).toEqual([2, 4, 1, 3]); });
 it('le filtre « À faire » retire les pièces terminées', () => { expect(ordonnerPieces(melange, false).map(p => p.ordre)).toEqual([2, 4]); });
});

describe('Vue Objets des écrans : repères éclatés', () => {
 const reperes = Array.from({ length: 11 }, (_, i) => piece(i + 1, { code: `${String(i + 2).padStart(2, '0')}A`, nom: `${String(i + 2).padStart(2, '0')}A · Modules arrondis niveau 1` }));
 const autres = Array.from({ length: 13 }, (_, i) => piece(i + 20, { code: `${i + 20}B`, nom: `${i + 20}B · Élément fictif ${i}` }));
 it('les repères d’un même objet sont réunis sous un en-tête avec leur avancement', () => {
  const tous = [...reperes.map((p, i) => (i < 2 ? { ...p, statut: 'termine' as const } : p)), ...autres];
  expect(objetsEclates(tous).get('modules arrondis niveau 1')).toEqual({ titre: 'Modules arrondis niveau 1', total: 11, faites: 2 });
  const g = geometrieCartes('compacte', 1534, 1);
  const lignes = lignesObjets(tous, false, 'compacte', g);
  expect(lignes[0]).toMatchObject({ kind: 'titre', titre: 'Modules arrondis niveau 1', suite: false });
  expect(lignes[1]).toMatchObject({ kind: 'rangee', repere: true });
  expect(lignes.filter(l => l.kind === 'rangee' && l.repere).flatMap(l => (l.kind === 'rangee' ? l.ids : []))).toHaveLength(9);
  expect(g.colonnesRepere).toBeGreaterThan(g.colonnes);
 });
 it('pas de regroupement en cartes grandes ou moyennes, ni pour un repère isolé', () => {
  const g = geometrieCartes('moyenne', 1534, 1);
  expect(lignesObjets(reperes.slice(0, 8), false, 'moyenne', g).some(l => l.kind === 'titre')).toBe(false);
  expect(lignesObjets([...autres, reperes[0]!], false, 'compacte', geometrieCartes('compacte', 1534, 1)).some(l => l.kind === 'titre')).toBe(false);
 });
 it('un objet coupé par la pagination garde son en-tête, répété « (suite) », jamais seul en bas de page', () => {
  const beaucoup = Array.from({ length: 90 }, (_, i) => piece(i + 1, { code: `${i + 1}A`, nom: `${i + 1}A · Caisson fictif` }));
  const r = pages(beaucoup, ECRANS[1]!);
  expect(r.pages.length).toBeGreaterThan(1);
  for (const p of r.pages) { expect(p[0]?.kind).toBe('titre'); expect(p[p.length - 1]?.kind).toBe('rangee'); }
  expect(r.pages[1]![0]).toMatchObject({ kind: 'titre', suite: true });
  expect(r.pages.flatMap(piecesDePage)).toHaveLength(90);
 });
});
