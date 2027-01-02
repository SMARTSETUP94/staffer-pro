import { z } from 'zod';
import { briques, type Coche } from './fiche-montage';

/**
 * Plan de débit d'un chantier : les panneaux tels qu'ils partent à la machine, et ce qui en sort.
 * Écrit par le Plateau (Ville Set Up), rangé par `fabrication_fiche_rattacher` pour le chantier entier, lu par la tablette.
 * Millimètres, origine en bas à gauche du panneau. Ni prix, ni heure, ni lien.
 */
const { nombre, texte, cle, repere, couleur } = briques;
const lettre = z.string().regex(/^[A-Z]{1,3}$/);
const point = z.tuple([nombre, nombre]);
const contour = z.array(point).min(3).max(4000);
/** Une couche d'usinage, comme dans le fichier de la machine : « RAINURE_P6 », « PERCAGE_D5_T ». */
const couche = z.string().regex(/^[A-Z][A-Z0-9_.,-]{0,39}$/);
const usinage = z.union([z.object({ c: couche, P: z.array(point).min(2).max(4000) }).strict(), z.object({ c: couche, x: nombre, y: nombre, d: nombre }).strict()]);
const pieceDebit = z.object({ n: texte(120), o: lettre, w: nombre, h: nombre, q: z.number().int().min(1).max(9999), g: contour, t: z.array(contour).max(400).optional(), u: z.array(usinage).max(600) }).strict();
/** `cle` vient du contenu du panneau : le même panneau garde la même clé d'une version du plan à l'autre. */
const panneau = z.object({ cle: z.string().regex(/^[0-9a-f]{16}$/), n: z.number().int().min(1).max(999), f: texte(120), pl: z.array(z.tuple([repere, nombre, nombre, z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)])])).min(1).max(600), ch: z.array(z.tuple([nombre, nombre, nombre, nombre])).max(6) }).strict();
const lot = z.object({ k: cle, e: nombre, m: z.enum(['cnc', 'co2', 'fibre', 'scie']), F: z.tuple([nombre, nombre]), tx: z.number().int().min(0).max(100), pan: z.array(panneau).min(1).max(800) }).strict();

export const ficheDebitSchema = z.object({
  genre: z.literal('debit'), version: z.literal(1),
  matieres: z.record(cle, z.object({ n: texte(80), c: couleur, f: z.union([z.literal(0), z.literal(1)]) }).strict()),
  objets: z.record(lettre, z.object({ nom: texte(160), piece: z.string().uuid().nullable() }).strict()),
  pieces: z.record(repere, pieceDebit), lots: z.array(lot).min(1).max(60),
}).strict()
  .refine(f => f.lots.every(l => l.k in f.matieres && l.pan.every(p => p.pl.every(q => q[0] in f.pieces))), 'Un panneau parle d’une pièce absente')
  .refine(f => Object.values(f.pieces).every(p => p.o in f.objets), 'Une pièce parle d’un objet absent')
  .refine(f => { const C = f.lots.flatMap(l => l.pan.map(p => p.cle)); return new Set(C).size === C.length; }, 'Deux panneaux portent la même clé');
export type FicheDebit = z.infer<typeof ficheDebitSchema>;
export type LotDebit = FicheDebit['lots'][number];
export type PanneauDebit = LotDebit['pan'][number];
export type PieceDebit = FicheDebit['pieces'][string];

/** Combien d'exemplaires d'un panneau sont découpés, et le prénom du dernier qui l'a dit. Jamais l'heure. */
export const panneauFaitSchema = z.object({ cle: z.string().max(16), faits: z.number().int().min(0), par: z.string().max(40).nullable() }).strict();
export type PanneauFait = z.infer<typeof panneauFaitSchema>;
export const etatDebitSchema = z.object({ id: z.string().uuid(), cree_le: z.string(), faits: z.array(panneauFaitSchema) }).strict();
export type EtatDebit = z.infer<typeof etatDebitSchema>;
/** `remplacee` : le plan a changé. `ecrit` faux : une autre tablette venait de toucher ce panneau, son compte est rendu. */
export const gestePanneauSchema = z.object({ remplacee: z.boolean(), ecrit: z.boolean(), faits: z.array(panneauFaitSchema) }).strict();
export type GestePanneau = z.infer<typeof gestePanneauSchema>;
/** Ce qui est déjà découpé pour un objet, repère par repère : [découpées, en tout, nom]. */
export const decoupeSchema = z.record(z.string(), z.tuple([z.number().int(), z.number().int(), z.string()]));
export type Decoupe = z.infer<typeof decoupeSchema>;

export function lireContenuDebit(lu: unknown): FicheDebit | null {
  if (lu === null || lu === undefined) return null;
  const r = ficheDebitSchema.safeParse(lu);
  if (!r.success) console.error('Plan de débit illisible :', r.error.issues[0]?.path.join('.'), r.error.issues[0]?.message);
  return r.success ? r.data : null;
}

export const ONGLETS_DEBIT = ['debit', 'matiere'] as const;
export type OngletDebit = (typeof ONGLETS_DEBIT)[number];
export const NOM_ONGLET_DEBIT: Record<OngletDebit, string> = { debit: 'Plan de débit', matiere: 'Matière' };
export const METIER_NUMERIQUE = 4;

export const NOM_MACHINE: Record<LotDebit['m'], string> = { cnc: 'Découpe numérique', co2: 'Découpe laser', fibre: 'Laser métal', scie: 'Scie à panneaux' };
const COULEURS: Record<string, string> = { RAINURE: '#2b62c4', FEUILLURE: '#0f7f98', GRAVURE: '#9a7400', PERCAGE: '#1f8a3b', POCHE: '#b0308f' };
const NOMS: Record<string, string> = { RAINURE: 'Rainure', FEUILLURE: 'Feuillure', GRAVURE: 'Gravure de repérage', PERCAGE: 'Perçage', POCHE: 'Poche' };
export const couleurUsinage = (c: string) => COULEURS[c.split('_')[0] ?? ''] ?? '#4b4554';
/** « Perçage Ø 5 mm, 12 mm de profondeur ». */
export function nomUsinage(c: string): string {
  const a = c.split('_'); const valeur = (l: string) => a.find(x => new RegExp(`^${l}[\\d.,]`).test(x))?.slice(1).replace('.', ',');
  const d = valeur('D'); const p = valeur('P'); const nom = NOMS[a[0] ?? ''] ?? (a[0] ?? '').toLowerCase();
  return `${nom}${d ? ` Ø ${d} mm` : ''}${p ? `, ${p} mm de profondeur` : a.includes('T') ? ', traversant' : ''}`;
}

export type PanneauPlace = { lot: LotDebit; p: PanneauDebit; numero: number; sien: boolean };
/** Les objets du plan reliés à cette pièce de Staffing. */
export const lettresDeLaPiece = (f: FicheDebit, piece: string | null): ReadonlySet<string> => new Set(piece ? Object.entries(f.objets).filter(([, o]) => o.piece === piece).map(([l]) => l) : []);
/** Tous les panneaux du chantier, dans l'ordre des machines. `sien` : au moins une pièce de l'objet ouvert en sort. */
export const panneauxDuPlan = (f: FicheDebit, lettres: ReadonlySet<string>): PanneauPlace[] => f.lots.flatMap(l => l.pan.map((p, i) => ({ lot: l, p, numero: i + 1, sien: p.pl.some(q => lettres.has(f.pieces[q[0]]?.o ?? '')) })));
export type Faits = ReadonlyMap<string, number>;
export const faitsDuPanneau = (p: PanneauDebit, faits: Faits) => Math.min(p.n, faits.get(p.cle) ?? 0);
export function avance(liste: readonly { p: PanneauDebit }[], faits: Faits): { faits: number; total: number } {
  return liste.reduce((s, x) => ({ faits: s.faits + faitsDuPanneau(x.p, faits), total: s.total + x.p.n }), { faits: 0, total: 0 });
}
/** Ce qui sort d'un panneau : chaque repère une fois, avec son compte. */
export function sortDuPanneau(f: FicheDebit, p: PanneauDebit): Array<{ r: string; ici: number; piece: PieceDebit }> {
  const combien = new Map<string, number>(); for (const q of p.pl) combien.set(q[0], (combien.get(q[0]) ?? 0) + 1);
  return [...combien].flatMap(([r, ici]) => { const piece = f.pieces[r]; return piece ? [{ r, ici, piece }] : []; }).sort((a, b) => a.r.localeCompare(b.r, 'fr', { numeric: true }));
}
/** Une seule phrase par repère, la même partout : « Découpée », « 2 sur 4 découpées », « Pas encore découpée ». */
export function phraseDecoupe(d: Decoupe | null, r: string, nom: string): { texte: string; etat: 'fait' | 'partiel' | 'attente' } | null {
  const x = d?.[r]; if (!x || x[2] !== nom || x[1] < 1) return null;
  const [faites, total] = x;
  if (faites >= total) return { texte: total > 1 ? 'Découpées' : 'Découpée', etat: 'fait' };
  return faites > 0 ? { texte: `${faites} sur ${total} découpées`, etat: 'partiel' } : { texte: total > 1 ? 'Pas encore découpées' : 'Pas encore découpée', etat: 'attente' };
}

/** Un point de la pièce, une fois posée sur le panneau (quart de tour : 0 à 3). */
export function poser(g: Pick<PieceDebit, 'w' | 'h'>, q: PanneauDebit['pl'][number], x: number, y: number): [number, number] {
  if (q[3] === 3) return [q[1] + y, q[2] + g.w - x];
  if (q[3] === 2) return [q[1] + g.w - x, q[2] + g.h - y];
  if (q[3] === 1) return [q[1] + g.h - y, q[2] + x];
  return [q[1] + x, q[2] + y];
}
/** L'encombrement d'une pièce posée. */
export const encombrement = (g: Pick<PieceDebit, 'w' | 'h'>, q: PanneauDebit['pl'][number]) => ({ x: q[1], y: q[2], w: q[3] % 2 ? g.h : g.w, h: q[3] % 2 ? g.w : g.h });

export type { Coche };
