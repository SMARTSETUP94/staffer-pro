import { z } from 'zod';
import { briques, cocheSchema } from './fiche-montage';

/**
 * Teintes et faces à peindre d'une pièce. Écrite par le Plateau, lue par la tablette en Peinture.
 * Une référence n'est jamais devinée : elle vient du décor ou du chef, sinon l'écran dit qu'elle manque.
 */
const { nombre, texte, repere, couleur } = briques;
const cleTeinte = z.string().regex(/^[0-9a-f]{16}$/);
export const NUANCIERS = ['RAL', 'NCS', 'Pantone', 'libre'] as const;
export type Nuancier = (typeof NUANCIERS)[number];
const reference = z.object({ nuancier: z.enum(NUANCIERS), code: texte(60) }).strict();
const teinte = z.object({ cle: cleTeinte, demande: texte(80), ecran: couleur, finition: texte(80), aspect: texte(60), peinture: z.boolean(), m2: nombre, reference: reference.nullable() }).strict();
export const ficheFinitionSchema = z.object({
  genre: z.literal('finition'), version: z.literal(1),
  objet: z.object({ L: z.string().regex(/^[A-Z]{1,3}$/), nom: texte(160), q: z.number().int().min(1).max(999) }).strict(),
  teintes: z.array(teinte).max(12),
  pieces: z.array(z.object({ r: repere, n: texte(120), q: z.number().int().min(1).max(9999), faces: z.union([z.literal(0), z.literal(1), z.literal(2)]), t: z.number().int().min(0).max(11).nullable() }).strict()).max(600),
}).strict().refine(f => f.pieces.every(p => p.t === null || p.t < f.teintes.length), 'Une pièce parle d’une teinte absente');
export type FicheFinition = z.infer<typeof ficheFinitionSchema>;
export type Teinte = FicheFinition['teintes'][number];

/** La référence choisie par le chef pour tout le chantier : elle passe devant celle du décor. */
export const referenceChoisieSchema = z.object({ cle: z.string().max(16), nuancier: z.enum(NUANCIERS), code: z.string().max(60), par: z.string().max(40) }).strict();
export type ReferenceChoisie = z.infer<typeof referenceChoisieSchema>;
/** Une étape de peinture, réglée par le chef. Aucune tant qu'il n'a rien réglé. */
export const etapePeintureSchema = z.object({ cle: z.string().regex(/^[a-z0-9]{1,12}$/), t: z.string().min(1).max(80), x: z.string().max(160) }).strict();
export type EtapePeinture = z.infer<typeof etapePeintureSchema>;
/** La même teinte sur tout le chantier : sa surface, et combien d'objets la portent. */
export const teinteChantierSchema = z.object({ cle: z.string().max(16), demande: z.string(), ecran: z.string(), finition: z.string(), m2: z.number(), objets: z.number().int() }).strict();
export type TeinteChantier = z.infer<typeof teinteChantierSchema>;
/** Au bureau : une teinte du chantier, la référence du décor, et celle que le chef a choisie. */
export const teinteBureauSchema = teinteChantierSchema.omit({ objets: true }).extend({ objets: z.array(z.string()), decor: reference.nullable(), choisie: z.object({ nuancier: z.enum(NUANCIERS), code: z.string().max(60), par: z.string().max(40) }).strict().nullable() }).strict();
export type TeinteBureau = z.infer<typeof teinteBureauSchema>;
export const ETAPES_MAX = 20;
export const etapesPeintureSchema = z.array(etapePeintureSchema).max(ETAPES_MAX);
export const etatFinitionSchema = z.object({ id: z.string().uuid(), cree_le: z.string(), coches: z.array(cocheSchema), references: z.array(referenceChoisieSchema), etapes: z.array(etapePeintureSchema), chantier: z.array(teinteChantierSchema) }).strict();
export type EtatFinition = z.infer<typeof etatFinitionSchema>;

export function lireContenuFinition(lu: unknown): FicheFinition | null {
  if (lu === null || lu === undefined) return null;
  const r = ficheFinitionSchema.safeParse(lu);
  if (!r.success) console.error('Fiche de finition illisible :', r.error.issues[0]?.path.join('.'), r.error.issues[0]?.message);
  return r.success ? r.data : null;
}

export const ONGLETS_FINITION = ['teintes', 'ou', 'etapes'] as const;
export type OngletFinition = (typeof ONGLETS_FINITION)[number];
export const NOM_ONGLET_FINITION: Record<OngletFinition, string> = { teintes: 'Teintes', ou: 'Où peindre', etapes: 'Étapes' };
export const METIER_PEINTURE = 3;
/** « Étapes » ne se montre que si le chef en a réglé. */
export const ongletsFinition = (e: Pick<EtatFinition, 'etapes'>): OngletFinition[] => ONGLETS_FINITION.filter(o => o !== 'etapes' || e.etapes.length > 0);

export const cleEtape = (e: EtapePeinture) => `e:${e.cle}`;
const majuscule = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
/** « RAL 9005 », « NCS S 0502-Y », « Noir mat ». */
export const ecrireReference = (r: { nuancier: Nuancier; code: string }) => (r.nuancier === 'libre' || r.code.toLowerCase().startsWith(r.nuancier.toLowerCase()) ? r.code : `${r.nuancier} ${r.code}`);
/** Ce qui vaut pour une teinte : le choix du chef d'abord, sinon la référence du décor, sinon rien. */
export function referenceDe(t: Pick<Teinte, 'cle' | 'reference'>, choisies: readonly ReferenceChoisie[]): { texte: string; par: string | null } | null {
  const c = choisies.find(x => x.cle === t.cle); if (c) return { texte: ecrireReference(c), par: c.par };
  return t.reference ? { texte: ecrireReference(t.reference), par: null } : null;
}
export const nomTeinte = (t: Pick<Teinte, 'demande'>) => (t.demande ? majuscule(t.demande) : 'Teinte sans nom');
export const motFaces = (n: number) => (n > 1 ? '2 faces' : n === 1 ? '1 face' : 'Rien');
/** Surface × couches ÷ rendement du pot, au demi-litre supérieur. Rien tant qu'un des deux n'est pas donné. */
export const litres = (m2: number, couches: number | null, rendement: number | null) => (couches && rendement && m2 > 0 ? Math.max(0.5, Math.ceil((m2 * couches * 2) / rendement - 1e-9) / 2) : null);
/** Couleur d'une pièce dans « Où peindre ». */
export const COULEUR_FACES = { 2: '#e0592a', 1: '#f2b441', 0: '#d9c6a4' } as const;
