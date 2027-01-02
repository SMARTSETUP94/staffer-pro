import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  avance, couleurUsinage, encombrement, faitsDuPanneau, ficheDebitSchema, gestePanneauSchema, lettresDeLaPiece, lireContenuDebit, nomUsinage, panneauxDuPlan, phraseDecoupe, poser, sortDuPanneau,
} from '../fiche-debit';

// Le plan de débit des deux objets inventés du lot 2.27 : le comptoir est relié à une pièce, la cloison à aucune.
const PIECE = 'a1000000-0000-4000-8000-000000000001';
const brut = (): any => JSON.parse(readFileSync(fileURLToPath(new URL('./fiches/debit-essai.json', import.meta.url)), 'utf8'));
const plan = ficheDebitSchema.parse(brut());
const change = (f: (x: any) => void) => { const x = brut(); f(x); return ficheDebitSchema.safeParse(x).success; };

describe('plan de débit : le schéma', () => {
  it('accepte l’exemple, sans rien lui ôter', () => { expect(plan).toEqual(brut()); });
  it.each<[string, (x: any) => void]>([
    ['un champ en trop', x => { x.prix = 12; }], ['une heure sur un panneau', x => { x.lots[0].pan[0].temps = 12; }], ['un lien dans le nom du fichier', x => { x.lots[0].pan[0].f = 'https://exemple.fr/a.dxf'; }],
    ['une balise', x => { x.objets.A.nom = '<b>Comptoir</b>'; }], ['un nombre infini', x => { x.lots[0].F[0] = Infinity; }], ['un autre genre', x => { x.genre = 'montage'; }], ['une autre version', x => { x.version = 2; }],
    ['un panneau qui parle d’une pièce absente', x => { x.lots[0].pan[0].pl[0][0] = 'Z9'; }], ['une pièce d’un objet absent', x => { Object.values<any>(x.pieces)[0].o = 'Z'; }], ['une matière absente', x => { x.lots[0].k = 'inconnue'; }],
    ['deux panneaux à la même clé', x => { x.lots[1].pan[0].cle = x.lots[0].pan[0].cle; }], ['une clé qui n’en est pas une', x => { x.lots[0].pan[0].cle = 'P1'; }], ['un quart de tour inconnu', x => { x.lots[0].pan[0].pl[0][3] = 4; }],
    ['zéro exemplaire', x => { x.lots[0].pan[0].n = 0; }], ['une pièce reliée à autre chose qu’un identifiant', x => { x.objets.A.piece = 'C05'; }], ['aucun panneau', x => { x.lots = []; }],
  ])('refuse %s', (_, f) => { expect(change(f)).toBe(false); });
  it('illisible vaut « pas de plan »', () => { const dire = console.error; console.error = () => undefined; try { expect(lireContenuDebit({ genre: 'debit' })).toBeNull(); expect(lireContenuDebit(null)).toBeNull(); } finally { console.error = dire; } });
  it('un geste rendu par la base ne porte jamais d’heure', () => { expect(gestePanneauSchema.safeParse({ remplacee: false, ecrit: true, faits: [{ cle: 'a'.repeat(16), faits: 1, par: 'Théo' }] }).success).toBe(true); expect(gestePanneauSchema.safeParse({ remplacee: false, ecrit: true, faits: [{ cle: 'a'.repeat(16), faits: 1, par: 'Théo', maj_le: '2027-01-04' }] }).success).toBe(false); });
});

describe('plan de débit : ce qu’on montre', () => {
  const A = lettresDeLaPiece(plan, PIECE); const tous = panneauxDuPlan(plan, A);
  it('les panneaux de la pièce ouverte, et ceux des autres objets', () => { expect([...A]).toEqual(['A']); expect(tous).toHaveLength(3); expect(tous.filter(x => x.sien)).toHaveLength(2); expect(lettresDeLaPiece(plan, null).size).toBe(0); expect(lettresDeLaPiece(plan, 'b2000000-0000-4000-8000-000000000002').size).toBe(0); });
  it('les numéros repartent à 1 pour chaque matière', () => { expect(tous.map(x => x.numero)).toEqual([1, 1, 2]); });
  it('compte ce qui est découpé, jamais plus que prévu', () => { const trois = tous.find(x => x.p.n === 3)!; const faits = new Map([[trois.p.cle, 7]]); expect(faitsDuPanneau(trois.p, faits)).toBe(3); expect(avance(tous, faits)).toEqual({ faits: 3, total: 5 }); expect(avance(tous, new Map())).toEqual({ faits: 0, total: 5 }); });
  it('dit ce qui sort d’un panneau, repère par repère', () => { const p = plan.lots[1]!.pan[0]!; const sort = sortDuPanneau(plan, p); expect(sort.reduce((n, x) => n + x.ici, 0)).toBe(p.pl.length); expect(new Set(sort.map(x => x.r)).size).toBe(sort.length); });
  it('une pièce tournée reste dans son encombrement, aux quatre quarts de tour', () => {
    const g = { w: 700, h: 300 };
    for (const q of [0, 1, 2, 3] as const) { const pose: ['A1', number, number, 0 | 1 | 2 | 3] = ['A1', 100, 50, q]; const b = encombrement(g, pose); expect([b.x, b.y, b.w, b.h]).toEqual([100, 50, q % 2 ? 300 : 700, q % 2 ? 700 : 300]); for (const [x, y] of [[0, 0], [700, 0], [700, 300], [0, 300]] as const) { const [X, Y] = poser(g, pose, x, y); expect(X).toBeGreaterThanOrEqual(b.x); expect(X).toBeLessThanOrEqual(b.x + b.w); expect(Y).toBeGreaterThanOrEqual(b.y); expect(Y).toBeLessThanOrEqual(b.y + b.h); } }
  });
  it('toutes les pièces tiennent dans leur panneau', () => { for (const { lot, p } of tous) for (const q of p.pl) { const b = encombrement(plan.pieces[q[0]]!, q); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.y).toBeGreaterThanOrEqual(0); expect(b.x + b.w).toBeLessThanOrEqual(lot.F[0] + 0.5); expect(b.y + b.h).toBeLessThanOrEqual(lot.F[1] + 0.5); } });
  it('les usinages se lisent en français, chacun sa couleur', () => { expect(nomUsinage('RAINURE_P6')).toBe('Rainure, 6 mm de profondeur'); expect(nomUsinage('PERCAGE_D5_T')).toMatch(/5 mm, traversant$/); expect(couleurUsinage('RAINURE_P6')).not.toBe(couleurUsinage('FEUILLURE_P6')); expect(couleurUsinage('INCONNU')).toMatch(/^#/); });
});

describe('« Découpée », dans Réunir', () => {
  const d = { A1: [1, 1, 'Plateau'], A5: [2, 4, 'Montant'], A7: [4, 4, 'Étagère'], A8: [0, 1, 'Fond'], A9: [0, 2, 'Plinthe'] } as Record<string, [number, number, string]>;
  it.each([['A1', 'Plateau', 'Découpée', 'fait'], ['A5', 'Montant', '2 sur 4 découpées', 'partiel'], ['A7', 'Étagère', 'Découpées', 'fait'], ['A8', 'Fond', 'Pas encore découpée', 'attente'], ['A9', 'Plinthe', 'Pas encore découpées', 'attente']])('%s', (r, nom, texte, etat) => { expect(phraseDecoupe(d, r, nom)).toEqual({ texte, etat }); });
  it('ne dit rien si le repère ou le nom ne correspond pas, ou sans plan', () => { expect(phraseDecoupe(d, 'A1', 'Façade')).toBeNull(); expect(phraseDecoupe(d, 'B1', 'Plateau')).toBeNull(); expect(phraseDecoupe(null, 'A1', 'Plateau')).toBeNull(); });
});
