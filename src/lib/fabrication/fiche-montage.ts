import { z } from 'zod';

/**
 * Fiche de montage d'une pièce : ce qu'il faut réunir, chaque élément en volume, l'ordre, ce qui tient.
 * Écrite par le Plateau (Ville Set Up), rangée par `fabrication_fiche_rattacher`, lue par la tablette et son aperçu.
 * Un seul schéma pour les trois. Ni prix, ni heure, ni lien : une fiche qui en contient est refusée.
 * Millimètres, hauteur en y, côté public vers +z.
 */
export const FICHE_POIDS_MAX = 300_000;
export const CLE_COCHE_MAX = 60;

const nombre = z.number().finite().min(-1_000_000).max(1_000_000);
const rang = z.number().int().min(0).max(1999);
const point = z.tuple([nombre, nombre, nombre]);
/** Du texte et rien d'autre : ni balise, ni adresse, ni prix. Il est toujours affiché comme du texte. */
const INTERDIT = /[<>]|https?:|www\.|€|\beuros?\b/i;
const texte = (max: number) => z.string().max(max).refine(t => !INTERDIT.test(t), 'Ni balise, ni lien, ni prix dans une fiche');
const cle = z.string().regex(/^[a-z0-9_-]{1,24}$/i);
const repere = z.string().regex(/^[A-Z]{1,3}\d{0,4}$/);
const couleur = z.string().regex(/^#[0-9a-f]{6}$/i);

/** Les mêmes briques pour les autres fiches de l'atelier (plan de débit, finition). */
export const briques = { nombre, texte, cle, repere, couleur };

/** Ce qui tient deux pièces : rainure, taquets, avant-trous, repéré, au choix du chef, métal, plaque fine. */
export const TENUES = ['r', 't', 'v', 'c', 'x', 'm', 'g'] as const;
export type Tenue = (typeof TENUES)[number];
/** Par où une pièce arrive : dessus, avant, arrière, gauche, droite, dessous. */
export const ARRIVEES = ['top', 'av', 'ar', 'g', 'dr', 'bas'] as const;
export type Arrivee = (typeof ARRIVEES)[number];

const plaque = z.object({ o: point, u: point, v: point, w: point, e: nombre, x: z.array(z.tuple([nombre, nombre])).min(3).max(2000), t: z.array(z.array(z.tuple([nombre, nombre])).min(3).max(2000)).max(400) }).strict();
const volume = z.object({ r: repere, n: texte(120), c: cle, h: z.array(nombre).min(24).max(4800).optional(), p: plaque.optional() }).strict()
  .refine(v => (v.h === undefined) !== (v.p === undefined), 'Un volume ou une plaque, pas les deux')
  .refine(v => v.h === undefined || v.h.length % 24 === 0, 'Huit points par volume');
const jonction = z.object({ a: rang, b: rang, k: z.enum(TENUES), l: nombre, n: z.number().int().min(0).max(500).optional(), s: z.array(z.tuple([nombre, nombre, nombre, nombre, nombre, nombre])).min(1).max(60) }).strict();
const ligneTenue = z.object({ k: z.enum(TENUES), n: texte(160), x: texte(240) }).strict();
const etape = z.object({
  t: texte(300), n: texte(120), I: z.array(rang).max(400), V: z.array(rang).max(2000).optional(), d: z.array(z.enum(ARRIVEES)).max(400), j: z.array(jonction).max(1500),
  pl: z.union([z.literal(0), z.literal(1), z.literal(2)]), az: z.number().min(-360).max(360), el: z.number().min(-90).max(90), T: z.array(ligneTenue).max(8),
  dg: z.number().int().min(0).max(20_000).optional(), kg: z.number().int().min(0).max(20_000).optional(), dit: texte(200).optional(),
}).strict().refine(e => e.d.length === e.I.length, 'Une arrivée par pièce ajoutée');
const moduleFiche = z.object({ nom: texte(80), q: z.number().int().min(1).max(999), kg: z.number().min(0).max(20_000), dim: point, b: z.tuple([point, point]), pcs: z.array(volume).min(1).max(2000), S: z.array(etape).min(1).max(80) }).strict()
  .refine(m => m.S.every(s => [...s.I, ...(s.V ?? []), ...s.j.flatMap(j => [j.a, j.b])].every(i => i < m.pcs.length)), 'Une étape parle d’une pièce absente');

export const ficheMontageSchema = z.object({
  genre: z.literal('montage'), version: z.literal(1),
  matieres: z.record(cle, z.object({ n: texte(80), c: couleur, f: z.union([z.literal(0), z.literal(1)]) }).strict()).refine(m => Object.keys(m).length <= 60),
  objet: z.object({ L: repere, nom: texte(160), q: z.number().int().min(1).max(999), t: cle, dim: point, kg: z.number().min(0).max(50_000), zone: texte(160), consigne: texte(600), np: z.number().int().min(0).max(5000) }).strict(),
  reunir: z.object({
    pieces: z.array(z.object({ r: repere, n: texte(120), q: z.number().int().min(1).max(9999), k: cle, e: nombre, L: nombre, l: nombre, m: cle, us: z.array(texte(40)).max(20) }).strict()).max(400),
    barres: z.array(z.object({ k: cle, F: nombre, nb: z.number().int().min(0).max(9999) }).strict()).max(40),
    quinc: z.array(z.object({ n: texte(160), q: texte(60), x: texte(160) }).strict()).max(60),
    outils: z.array(texte(80)).max(30), tient: z.array(texte(240)).max(12), avis: z.array(texte(400)).max(20),
  }).strict(),
  fixation: z.object({ nom: texte(60), pas: z.number().int().min(0).max(2000), colle: z.boolean(), par: texte(40).optional(), le: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).strict().nullable(),
  achoisir: z.number().int().min(0).max(20_000), modules: z.array(moduleFiche).min(1).max(80),
}).strict().refine(f => f.modules.every(m => m.pcs.every(p => p.c in f.matieres)) && f.reunir.pieces.every(p => p.k in f.matieres), 'Une matière manque à la fiche');
export type FicheMontage = z.infer<typeof ficheMontageSchema>;
export type ModuleFiche = FicheMontage['modules'][number];
export type EtapeFiche = ModuleFiche['S'][number];
export type PieceReunir = FicheMontage['reunir']['pieces'][number];

/** Une ligne cochée, et le prénom de qui l'a cochée. Jamais d'heure : rien ne mesure le travail d'une personne. */
export const cocheSchema = z.object({ cle: z.string().max(CLE_COCHE_MAX), par: z.string().max(40) }).strict();
export type Coche = z.infer<typeof cocheSchema>;
/** Lecture légère, refaite souvent : quelle fiche est active, et ce qui est coché. Le contenu se lit une fois par fiche. */
export const etatFicheSchema = z.object({ id: z.string().uuid(), cree_le: z.string(), coches: z.array(cocheSchema) }).strict();
export type EtatFiche = z.infer<typeof etatFicheSchema>;
/** Réponse à une coche. `remplacee` : la fiche a changé entre-temps, rien n'est écrit, la tablette relit. */
export const gesteCocheSchema = z.object({ remplacee: z.boolean(), coches: z.array(cocheSchema) }).strict();
export type GesteCoche = z.infer<typeof gesteCocheSchema>;

/** Contenu rendu par la base, relu avec le même schéma. Une fiche illisible ne montre rien de plus qu'une pièce sans fiche. */
export function lireContenuFiche(lu: unknown): FicheMontage | null {
  if (lu === null || lu === undefined) return null;
  const r = ficheMontageSchema.safeParse(lu);
  if (!r.success) console.error('Fiche de montage illisible :', r.error.issues[0]?.path.join('.'), r.error.issues[0]?.message);
  return r.success ? r.data : null;
}

export const ONGLETS_FICHE = ['reunir', 'monter', 'guide'] as const;
export type OngletFiche = (typeof ONGLETS_FICHE)[number];
export const NOM_ONGLET_FICHE: Record<OngletFiche, string> = { reunir: 'Réunir', monter: 'Monter', guide: 'Guide' };
/** Sur ces onglets, la pièce reste ouverte une demi-heure sans toucher l'écran : on a les mains prises. */
export const FICHE_IDLE_MS = 30 * 60_000;

const mille = (v: number) => Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
const virgule = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',');
/** Une cote garde son demi-millimètre : « 1 887,5 ». */
const mesure = (v: number) => { const d = Math.round(Math.abs(v) * 10) % 10; return mille(Math.trunc(Math.round(v * 10) / 10)) + (d ? `,${d}` : ''); };
/** Les espaces insécables du français, pour qu'un « : » ne commence jamais une ligne. */
export const francais = (t: string) => t.replace(/ ([:;?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
export const pluriel = (n: number, un: string, des: string) => `${mille(n)} ${n > 1 ? des : un}`;
/** « 2 000 × 600 mm », ou « 1 800 mm de long » pour une barre. */
export const cotes = (p: Pick<PieceReunir, 'L' | 'l'>) => (p.l > 0 ? `${mesure(p.L)} × ${mesure(p.l)} mm` : `${mesure(p.L)} mm de long`);
export const matiere = (f: FicheMontage, p: Pick<PieceReunir, 'k' | 'e'>) => `${f.matieres[p.k]?.n ?? ''}${p.e > 0 ? ` ${virgule(p.e)} mm` : ''}`;

/** Une fenêtre de question ne se voit pas par-dessus un élément en plein écran : on en sort d'abord. */
export const sortirPleinEcran = () => { if (typeof document !== 'undefined' && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); };

export type LigneReunir = { cle: string; genre: 'piece' | 'quinc' | 'outil'; titre: string; detail: string; note: string; combien: string; piece?: PieceReunir };
/** Tout ce qui se coche, dans l'ordre : les pièces, la quincaillerie, les outils. La clé ne dépend que de la ligne. */
export function lignesReunir(f: FicheMontage): LigneReunir[] {
  const cleDe = (p: string, t: string) => `${p}:${t}`.slice(0, CLE_COCHE_MAX);
  return [
    ...f.reunir.pieces.map((p): LigneReunir => ({ cle: cleDe('p', p.r), genre: 'piece', titre: p.n, detail: cotes(p), note: matiere(f, p), combien: mille(p.q), piece: p })),
    ...f.reunir.quinc.map((q): LigneReunir => ({ cle: cleDe('q', q.n), genre: 'quinc', titre: q.n, detail: q.x, note: '', combien: q.q })),
    ...f.reunir.outils.map((o): LigneReunir => ({ cle: cleDe('o', o), genre: 'outil', titre: o, detail: '', note: '', combien: '' })),
  ];
}

/** Un objet fait de modules se compte par module : « 2 sur 4 montés ». Une clé par exemplaire de module. */
export const cleModule = (module: number, exemplaire: number) => `m:${module}:${exemplaire}`;
export const estEnModules = (f: FicheMontage) => f.modules.some(m => m.nom !== '');
/** Combien d'exemplaires d'un module sont montés. */
export function modulesMontes(f: FicheMontage, module: number, coches: { has: (cle: string) => boolean }): number {
  let n = 0;
  for (let k = 1; k <= (f.modules[module]?.q ?? 0); k += 1) if (coches.has(cleModule(module, k))) n += 1;
  return n;
}
/** La clé à toucher pour en compter un de plus (la première libre) ou un de moins (la dernière prise). */
export function cleModuleSuivante(f: FicheMontage, module: number, coches: { has: (cle: string) => boolean }, pas: 1 | -1): string | null {
  const q = f.modules[module]?.q ?? 0;
  const rangs = Array.from({ length: q }, (_, k) => k + 1);
  const n = pas === 1 ? rangs.find(k => !coches.has(cleModule(module, k))) : rangs.reverse().find(k => coches.has(cleModule(module, k)));
  return n === undefined ? null : cleModule(module, n);
}

/** Les pièces à prendre pour une étape, regroupées par repère. */
export function piecesDeLEtape(f: FicheMontage, m: ModuleFiche, e: EtapeFiche): Array<PieceReunir & { ici: number }> {
  const combien = new Map<string, number>();
  for (const i of e.I) { const r = m.pcs[i]?.r; if (r) combien.set(r, (combien.get(r) ?? 0) + 1); }
  return [...combien].flatMap(([r, ici]) => { const p = f.reunir.pieces.find(x => x.r === r); return p ? [{ ...p, ici }] : []; });
}

/** Ce qui se voit à une étape en plus des pièces ajoutées : tout ce qui est posé, sauf quand une partie se monte à part. */
export function dejaPosees(m: ModuleFiche, n: number): number[] {
  const e = m.S[n];
  if (e?.V) return e.V;
  const vus = new Set<number>();
  for (let k = 0; k < n; k += 1) for (const i of m.S[k]?.I ?? []) vus.add(i);
  return [...vus];
}

/** Couleur et mot de ce qui tient ; la même partout : dessin, légende, texte. */
export function aspectTenue(k: Tenue, f: FicheMontage): { couleur: string; mot: string } {
  if (k === 'r') return { couleur: '#1f9d5b', mot: 'Colle' };
  if (k === 't') return { couleur: '#2456b8', mot: 'Taquet' };
  if (k === 'v') return { couleur: '#c62f1d', mot: 'Vis' };
  if (k === 'm') return { couleur: '#5d6b78', mot: 'Métal' };
  if (k === 'g') return { couleur: '#8a4fbf', mot: 'Plaque fine' };
  if (!f.fixation) return { couleur: '#f0b400', mot: 'À fixer' };
  return f.fixation.colle ? { couleur: '#1f9d5b', mot: 'Colle' } : { couleur: '#c62f1d', mot: 'Vis' };
}

/** Deux vis par jonction de moins de 12 cm, sinon la longueur divisée par l'écartement, arrondie au-dessus, plus une. */
export const nombreDeVis = (longueur: number, pas: number) => (longueur < 120 ? 2 : Math.max(2, Math.ceil(longueur / pas) + 1));

/** « Étape 4 sur 7, « Emboîte les 3 montants ». » : le début d'un signalement ouvert depuis le montage. */
export const phraseEtape = (m: ModuleFiche, n: number) => francais(`Étape ${n + 1} sur ${m.S.length}${m.nom ? `, ${m.nom}` : ''}, « ${(m.S[n]?.t ?? '').replace(/\.$/, '')} ».`);

/** Ce qui se lit à voix haute : la phrase, les pièces, ce qui tient, le contrôle. */
export function texteALire(f: FicheMontage, m: ModuleFiche, n: number): string {
  const e = m.S[n];
  if (!e) return '';
  const p = piecesDeLEtape(f, m, e).map(x => `${x.ici} ${x.n}, repère ${x.r}`).join('. ');
  return [e.t, e.dit ?? (p ? `Tu prends : ${p}.` : ''), ...e.T.map(t => `${t.n}. ${t.x}`), e.dg ? `Contrôle les deux diagonales : ${e.dg} millimètres.` : ''].filter(Boolean).join(' ');
}
