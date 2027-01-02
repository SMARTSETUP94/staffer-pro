/**
 * Le carnet de teintes : formes lues en base et règles pures (séchage, teintes proches, reprise d'une teinte de chantier).
 * Ni prix, ni heure de travail : un temps de séchage est celui du produit.
 */
import { z } from "zod";
import { ecrireReference, NUANCIERS, type Nuancier } from "../fabrication/fiche-finition";

export const EFFETS = ["patine", "faux_bois", "faux_marbre", "beton"] as const;
export type Effet = (typeof EFFETS)[number];
export const NOM_EFFET: Record<Effet, string> = { patine: "Patine", faux_bois: "Faux bois", faux_marbre: "Faux marbre", beton: "Béton" };
export const BRILLANCES = ["Mat", "Satiné", "Brillant", "Velours"] as const;
export const SUPPORTS = ["MDF", "Contreplaqué", "Bois massif", "Métal", "PVC", "Toile"] as const;
export const APPLICATIONS = ["Pistolet", "Rouleau", "Pinceau", "Éponge"] as const;
export const PHOTOS_MAX = 4;

const texte = (max: number) => z.string().max(max);
const heures = z.number().positive().max(720).nullable();
export const recetteSchema = z.array(z.object({ nom: z.string().trim().min(1).max(120), quantite: texte(20), unite: texte(20) }).strict()).max(30);
export type LigneRecette = z.infer<typeof recetteSchema>[number];

const champs = {
  nom: z.string().trim().min(1).max(120), nuancier: z.enum(NUANCIERS).nullable(), code: texte(60).nullable(),
  produit: texte(160), brillance: texte(60), support: texte(120), application: texte(120), couches: z.number().int().min(1).max(20).nullable(),
  sechage_couches_h: heures, sechage_manip_h: heures, recette: recetteSchema, effet: z.enum(EFFETS).nullable(), mot: texte(1000),
  couleur: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(),
};
/** Ce qu'on envoie : une fiche entière ou seulement les champs corrigés. */
export const saisieSchema = z.object(champs).strict().partial();
export type Saisie = z.infer<typeof saisieSchema>;
export type SaisieComplete = z.infer<z.ZodObject<typeof champs>>;

const photo = z.object({ id: z.string().uuid(), par: z.string(), le: z.string() });
export const ficheSchema = z.object({
  ...champs,
  id: z.string().uuid(), version: z.number().int(), cree_par: z.string(), cree_le: z.string(), maj_par: z.string(), maj_le: z.string(), retiree: z.boolean(),
  photos: z.array(photo), chantiers: z.array(z.object({ id: z.string().uuid(), numero: z.string().nullable(), nom: z.string().nullable() })),
});
export type Fiche = z.infer<typeof ficheSchema>;
export const pageSchema = z.object({ total: z.number().int(), lignes: z.array(ficheSchema) });
export type PageCarnet = z.infer<typeof pageSchema>;
export const couleursSchema = z.array(z.object({ id: z.string().uuid(), nom: z.string(), nuancier: z.enum(NUANCIERS).nullable(), code: z.string().nullable(), brillance: z.string().nullable(), couleur: z.string() }));
export type CouleurFiche = z.infer<typeof couleursSchema>[number];
export const versionsSchema = z.object({ ligne: ficheSchema, versions: z.array(z.object({ version: z.number().int(), fiche: z.object(champs), par: z.string(), le: z.string() })) });

export const ETATS = ["demande", "fait", "envoye", "accepte", "refuse", "annule"] as const;
export type EtatEchantillon = (typeof ETATS)[number];
export const NOM_ETAT: Record<EtatEchantillon, string> = { demande: "Demandé", fait: "Fait", envoye: "Envoyé", accepte: "Accepté", refuse: "Refusé", annule: "Annulé" };
const jalon = z.object({ par: z.string(), le: z.string() });
export const echantillonSchema = z.object({
  id: z.string().uuid(), affaire_id: z.string().uuid(), cle: z.string(), nom: z.string(), couleur: z.string().nullable(), etat: z.enum(ETATS),
  voulu_le: z.string().nullable(), a_qui: z.string(), mot: z.string(), jalons: z.record(jalon), version: z.number().int(),
  lien_demande: z.string().uuid().nullable(), photos: z.array(photo),
});
export type Echantillon = z.infer<typeof echantillonSchema>;
/** Les gestes possibles depuis un état, au bureau (la base refuse les autres). */
export function gestesDepuis(etat: EtatEchantillon | null): EtatEchantillon[] {
  if (etat === null || etat === "annule") return ["demande"];
  if (etat === "demande") return ["fait"];
  if (etat === "fait") return ["envoye", "accepte", "refuse"];
  if (etat === "envoye") return ["accepte", "refuse"];
  return ["demande"];
}

export const sechageSchema = z.array(z.object({ cle: z.string(), fin: z.string() }));
export const ecranTeintesSchema = z.object({
  teintes: z.array(z.object({ cle: z.string(), carnet: z.array(ficheSchema) })),
  demandes: z.array(echantillonSchema),
  sechage: sechageSchema,
});
export type EcranTeintes = z.infer<typeof ecranTeintesSchema>;
export const caSecheSchema = z.array(z.object({ piece_id: z.string().uuid(), code: z.string().nullable(), piece: z.string(), numero: z.string().nullable(), chantier: z.string().nullable(), etape: z.string(), fin: z.string() }));
export type CaSeche = z.infer<typeof caSecheSchema>[number];

const face = z.object({ r: z.string(), n: z.string(), q: z.number(), faces: z.number() });
export const teinteChantierSchema = z.object({
  cle: z.string(), demande: z.string(), ecran: z.string(), finition: z.string(), aspect: z.string().nullable(), m2: z.number(),
  nuancier: z.enum(NUANCIERS).nullable(), code: z.string().nullable(), choisie_par: z.string().nullable(),
  objets: z.array(z.object({ nom: z.string(), code: z.string().nullable(), faces: z.array(face) })),
  carnet: z.array(ficheSchema), echantillon: echantillonSchema.nullable(),
});
export type TeinteDuChantier = z.infer<typeof teinteChantierSchema>;
export const chantierSchema = z.object({
  modifier: z.boolean(), ecrire: z.boolean(), affaire: z.object({ id: z.string().uuid(), numero: z.string().nullable(), nom: z.string().nullable() }),
  teintes: z.array(teinteChantierSchema), versions: z.record(z.number().int()),
});
export type ChantierTeintes = z.infer<typeof chantierSchema>;

/** « RAL 5015 », ou « Sans référence » : une référence n'est jamais devinée. */
export const referenceLisible = (f: { nuancier: Nuancier | null; code: string | null }) => (f.nuancier && f.code ? ecrireReference({ nuancier: f.nuancier, code: f.code }) : "Sans référence");

const majuscule = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
/** Ce qu'on sait déjà d'une teinte du chantier, pour « Garder cette teinte ». Rien de plus. */
export function depuisTeinte(t: { demande: string; ecran: string; finition: string; aspect?: string | null; nuancier: Nuancier | null; code: string | null }): SaisieComplete {
  const avecRef = t.nuancier && t.code;
  return {
    nom: (majuscule(t.demande) || (avecRef ? ecrireReference({ nuancier: t.nuancier!, code: t.code! }) : majuscule(t.finition))).slice(0, 120),
    nuancier: avecRef ? t.nuancier : null, code: avecRef ? t.code : null, produit: "", brillance: (t.aspect ?? "").slice(0, 60), support: "",
    application: t.finition.slice(0, 120), couches: null, sechage_couches_h: null, sechage_manip_h: null, recette: [], effet: null, mot: "",
    couleur: /^#[0-9a-fA-F]{6}$/.test(t.ecran) ? t.ecran.toLowerCase() : null,
  };
}
export const FICHE_VIDE: SaisieComplete = { nom: "", nuancier: null, code: null, produit: "", brillance: "", support: "", application: "", couches: null,
  sechage_couches_h: null, sechage_manip_h: null, recette: [], effet: null, mot: "", couleur: null };

// ── Les plus proches ────────────────────────────────────────────────────────
/** sRGB vers L*a*b* (D65) : la distance y ressemble à ce que l'œil perçoit, mais l'écran ne suffit pas. */
function lab(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return null;
  const [r, g, b] = [1, 2, 3].map((i) => { const c = parseInt(m[i]!, 16) / 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; }) as [number, number, number];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), y = f(r * 0.2126 + g * 0.7152 + b * 0.0722), z2 = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z2)];
}
/** Les `n` teintes du carnet les plus voisines. Sans couleur : rien. À distance égale, l'ordre reçu (les plus récentes) reste. */
export function plusProches<T extends { couleur: string | null }>(cible: string | null | undefined, fiches: readonly T[], n = 5): T[] {
  const c = cible ? lab(cible) : null;
  if (!c) return [];
  return fiches.map((f, i) => { const l = f.couleur ? lab(f.couleur) : null; return l ? { f, i, d: Math.hypot(l[0] - c[0], l[1] - c[1], l[2] - c[2]) } : null; })
    .filter((x): x is { f: T; i: number; d: number } => x !== null).sort((a, b) => a.d - b.d || a.i - b.i).slice(0, n).map((x) => x.f);
}

// ── Le séchage ──────────────────────────────────────────────────────────────
const PARIS = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function paris(d: Date) {
  const p = Object.fromEntries(PARIS.formatToParts(d).map((x) => [x.type, x.value]));
  return { jour: Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)) / 86_400_000, h: Number(p.hour), min: Number(p.minute) };
}
const QUART = 15 * 60_000;
/** « 8 h », « demain 8 h », « lundi 8 h 30 » : à l'heure de Paris, arrondi au quart d'heure suivant. null : c'est sec. */
export function momentSec(fin: string | Date, maintenant: Date): string | null {
  const f = new Date(fin);
  if (!(f.getTime() > maintenant.getTime())) return null;
  const a = new Date(Math.ceil(f.getTime() / QUART) * QUART);
  const x = paris(a), ecart = x.jour - paris(maintenant).jour;
  const heure = x.min ? `${x.h} h ${String(x.min).padStart(2, "0")}` : `${x.h} h`;
  if (ecart === 1 && x.h === 0 && x.min === 0) return "minuit";
  if (ecart <= 0) return heure;
  if (ecart === 1) return `demain ${heure}`;
  if (ecart < 7) return `${new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long" }).format(a)} ${heure}`;
  return `le ${new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long" }).format(a)} à ${heure}`;
}
export function phraseSechage(fin: string | Date, maintenant: Date): string | null {
  const m = momentSec(fin, maintenant);
  if (m === null) return null;
  return m.startsWith("le ") ? `Sèche jusqu’au ${m.slice(3)}` : `Sèche jusqu’à ${m}`;
}
/** La dernière fin de séchage encore à venir. */
export function finDeSechage(sechage: readonly { cle: string; fin: string }[], maintenant: Date): string | null {
  const apres = sechage.map((s) => s.fin).filter((f) => Date.parse(f) > maintenant.getTime());
  return apres.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
}
/** L'étape qui suit celle qui sèche encore : on peut la faire, avec l'avertissement. null : aucune. */
export function etapeAVerifier(cles: readonly string[], cochees: ReadonlySet<string>, sechage: readonly { cle: string; fin: string }[], maintenant: Date): string | null {
  const frais = new Set(sechage.filter((s) => Date.parse(s.fin) > maintenant.getTime() && cochees.has(s.cle)).map((s) => s.cle));
  let vu = false;
  for (const c of cles) {
    if (vu && !cochees.has(c)) return c;
    if (frais.has(c)) vu = true;
  }
  return null;
}
