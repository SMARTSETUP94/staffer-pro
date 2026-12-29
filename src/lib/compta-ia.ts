/** « Dites-le en une phrase » : ce qu'on donne à l'IA, ce qu'elle doit rendre, et sa traduction en gestes. L'IA ne voit aucun montant : chaque nombre dont le sens n'est pas sûr est remplacé par un repère avant l'envoi, puis remis à sa place ici. */
import { z } from "zod";
import { lireMontant, titre, type Facture, type Geste, type Listes, type Piece } from "./compta";

export const phraseSchema = z.object({
  gestes: z.array(z.object({
    geste: z.enum(["preparer_facture", "facture_emise", "paiement_recu", "relance", "bon_de_commande_client", "piece_fournisseur", "bon_a_payer", "demander_accord", "bloquer", "payee", "demander_papier", "preparer_paiements"]),
    chantier: z.string().nullable(), facture: z.string().nullable(), piece: z.string().nullable(), personne: z.string().nullable(), fournisseur: z.string().nullable(), numero: z.string().nullable(), nature: z.enum(["acompte", "situation", "solde", "total", "libre"]).nullable(), genre: z.enum(["devis", "commande", "livraison", "facture", "avoir"]).nullable(),
    montant_ht: z.string().nullable(), montant_ttc: z.string().nullable(), pourcentage: z.number().nullable(), date: z.string().nullable(), echeance: z.string().nullable(), mode: z.enum(["virement", "prelevement", "carte", "cheque", "especes"]).nullable(), moyen: z.enum(["mail", "telephone", "courrier"]).nullable(), texte: z.string().nullable(),
  })),
  a_preciser: z.array(z.string()),
});
export type PhraseLue = z.infer<typeof phraseSchema>;
export type LignePreparee = { phrase: string; alertes: string[]; geste: Geste | null };
export type Prepare = { lignes: LignePreparee[]; doutes: string[] };

export const SYSTEME_PHRASE = `Tu aides la comptable d'un atelier de décors. Elle parle vite : transforme ce qu'elle dit en gestes, sans rien inventer.
Règles :
- Les nombres sont remplacés par des repères [M1], [M2]… : des sommes, mais aussi des numéros que tu ne connais pas ou des quantités. Recopie le repère tel quel, avec ses crochets, là où va ce nombre : montant_ht, montant_ttc, numero, chantier, fournisseur ou texte. Ne calcule rien, n'invente aucun nombre.
- Utilise seulement les codes fournis : chantiers par leur numéro, factures aux clients F1…, factures de fournisseurs A1…, personnes P1….
- « preparer_facture » : chantier et nature (acompte, situation avec pourcentage, solde, total ; libre avec texte et montant_ht). « facture_emise » : facture et numero.
- « paiement_recu » : un client a payé (facture ; montant_ttc seulement s'il n'a pas tout payé ; date, mode). « relance » : facture, moyen, date = paiement promis pour, texte = ce qu'il a dit. « bon_de_commande_client » : chantier et numero.
- « piece_fournisseur » : une pièce reçue ou une commande passée (genre, fournisseur, numero, date, echeance, montant_ht, montant_ttc, chantier, texte = l'objet).
- « bon_a_payer » : piece, texte = qui a donné son accord. « demander_accord » : piece, personne si elle la nomme. « bloquer » : piece, texte = pourquoi. « payee » : piece, date, mode.
- « demander_papier » : il manque un ticket ou une facture (personne, texte = quoi, fournisseur, montant_ttc, chantier). « preparer_paiements » : date du paiement.
- Les dates au format AAAA-MM-JJ. Laisse vide (null) ce qui n'est pas dit.
- Un nom porté par deux factures ou deux chantiers, une facture que tu ne retrouves pas : n'écris pas le geste, pose la question dans a_preciser, en une phrase courte et en vouvoyant.`;

/** « deux mille trois cent quatre-vingt-dix » → 2390, « une vingtaine » → 20, « un million et demi » → 1 500 000, « 5 mille 200 » → 5200. */
const LETTRES: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, septante: 70, huitante: 80, octante: 80, nonante: 90 };
const GROUPES: Record<string, number> = { huitaine: 8, dizaine: 10, douzaine: 12, quinzaine: 15, vingtaine: 20, trentaine: 30, quarantaine: 40, cinquantaine: 50, soixantaine: 60, centaine: 100, cent: 100 }, ECHELLES: Record<string, number> = { mil: 1000, mille: 1000, millier: 1000, million: 1_000_000, milliard: 1_000_000_000 };
export function nombreEnLettres(t: string): number | null {
  let total = 0, n = 0, echelle = 1; const mots = t.toLowerCase().split(/[\s\u2010-\u2015\u2212-]+/).filter(Boolean);
  for (const [i, m] of mots.entries()) {
    if (!m || m === "et") continue;
    const nu = m.replace(/s$/, ""), e = ECHELLES[nu], g = GROUPES[nu], v = /^\d+(?:[.,]\d+)?$/.test(m) ? Number(m.replace(",", ".")) : LETTRES[m];
    if (e) { total += (n || 1) * e; n = 0; echelle = e; } else if (g) { n = (n || 1) * g; } else if (/^demie?$/.test(m)) n = ECHELLES[(mots[i + 1] ?? "").replace(/s$/, "")] ? 0.5 : n + echelle / 2; else if (v !== undefined) n += v === 20 && n % 100 === 4 ? 76 : v; else return null;
  }
  return total + n;
}
const MOTS = [...Object.keys(LETTRES), ...[...Object.keys(GROUPES), ...Object.keys(ECHELLES)].flatMap((x) => [x, `${x}s`]), "demi", "demie", "et"].sort((a, b) => b.length - a.length), MOT = `(?:${MOTS.filter((x) => x !== "et").join("|")})`, SUITE = `${MOT}(?:(?:[\\s-]+et)?[\\s-]+${MOT})*`;
/** Les mots de nombre d'un seul mot, même collés : « deuxmille », « cinqcents », « milleeuros ». null dès qu'il s'y trouve autre chose. */
function enMots(mot: string): string[] | null {
  const suite = (t: string): string[] | null => { if (!t) return []; if (/^(?:euros?|eur?|f|balles|francs?)$/.test(t)) return ["€"]; if (/^k(?:e|euros?)?$/.test(t)) return ["k€"]; for (const p of MOTS) if (t.startsWith(p)) { const r = suite(t.slice(p.length)); if (r) return [p, ...r]; } return null; }, r = mot.length < 80 ? suite(mot.toLowerCase()) : null;
  return r && !argentDit(r[0]) ? r : null;
}
const argentDit = (w: string | undefined) => w === "€" || w === "k€";
const MOIS = "janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre", JOUR = "le|du|au|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche", FIN = "(?![\\p{L}\\d])", BLANC = " \\u00a0\\u2007\\u2009\\u202f", B = `[${BLANC}]`;
const DEVISE = "k€|k\\s?euros?|ke|k|m€|€|euros?|eur|eu|e|francs?|fr|f|balles", TAXE = "h\\.?\\s?t|t\\.?\\s?t\\.?\\s?c", ARGENT = `\\s?(?:(?:${DEVISE}|${TAXE})${FIN}|€)`;
const COMPTE = "fois|factures|devis|commandes|bons|livraisons|avoirs|relances|tickets|notes|papiers|documents|personnes|monteurs|clients|chantiers|affaires|fournisseurs|lignes|acomptes|situations|pi[eè]ces|panneaux|plaques|rouleaux|pots|bidons|camions|trajets|exemplaires|copies|cartons|colis|palettes|autres|premi[eè]re?s|derni[eè]re?s";
const DUREE = "jours?|semaines?|mois|ans?|ann[ée]es?", RANG = "relance|rappel|situation|acompte|[ée]tage|fois|facture|livraison|commande|semaine|trimestre|version|tranche|[ée]tape";
const NOMBRE = `\\d{1,3}(?:(?:[${BLANC}\\t]{1,4}|[.,'’])\\d{3})+(?!\\d)(?:[.,]\\d{1,2}(?!\\d))?|\\d+(?:[.,]\\d{1,2}(?!\\d))?`;
/** Tout ce qui porte un chiffre ou un nombre écrit en lettres, avec sa monnaie. */
const RANGS = `(?:mil(?:les?)?|milliers?|millions?|milliards?|cents?|centaines?|dizaines?|vingtaines?)${FIN}`, APRES = `(?:\\s(?:et\\s)?(?:\\d{1,3}(?![\\d.,/])|${SUITE}))?`;
const CHIFFRES = new RegExp(`(?:(?:€|(?<!\\p{L})eur(?:os?)?)\\s?)?(?:(?:${NOMBRE})(?:\\s?${RANGS}${APRES})*|(?<![\\p{L}\\d-])(?:${MOT}[\\s-]+)*${RANGS}\\s\\d{1,3}(?![\\d.,/]))(?:\\s?(?:(?:${DEVISE})(?![\\p{L}])|€)(?:\\s?\\d{1,3}(?![\\d/%.,:]|\\s?(?:${MOIS}|${DUREE}|${COMPTE}|%)))?)?`, "giu");
const IBAN = /(?<![\p{L}\d])[a-z]{2}\d{2}(?:[ \u00a0\u202f._/-]?[a-z\d]{4}){3,7}(?:[ \u00a0\u202f._/-]?[a-z\d]{1,3})?(?![\p{L}\d])/giu, PAYE = /(?:pay|vers|vir|encaiss|re[çc]u|r[ée]gl|montant|somme|total|reste|co[uû]t|doit|avance|rembours)[\p{L}]*(?:\s+\S+){0,2}\s*$/iu;
/** Ce que vaut un nombre écrit à la main ; null quand on ne peut pas en être sûr : la question sera posée. */
function valeur(brut: string): number | null {
  const t = brut.toLowerCase().replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\s'’]+/g, " ").trim(), echelle = new RegExp(`\\s?${RANGS}`, "iu");
  if (!/\d/.test(t) || echelle.test(t)) {
    let k = 1; const mots = t.replace(/^(?:€|euros?|eur)\s?/, "").replace(/(\d)[ .](?=\d{3}(?!\d))/g, "$1").replace(/(\d)(?=\p{L})/gu, "$1 ").replace(/€/g, " € ").split(/[\s-]+/).filter(Boolean).flatMap((w) => (/^(?:€|euros?|eur|balles|francs?)$/.test(w) ? [] : /^k(?:e|euros?|€)?$/.test(w) ? ["k€"] : enMots(w) ?? [w])).filter((w) => (w === "k€" && (k = 1000), !argentDit(w)));
    const v = nombreEnLettres(mots.join(" ")); return v === null ? null : v * k;
  }
  const m = t.match(new RegExp(`^(?:(?:€|eur(?:os?)?)\\s?)?([\\d .,]*\\d)(?:\\s?(${DEVISE})\\s?(\\d{1,3})?)?$`)); if (!m || /^\d{1,3}(?:,\d{3})+$/.test(m[1]!)) return null;
  const n = lireMontant(m[1]!); if (n === null) return null; const k = m[2]?.startsWith("k") ? 1000 : m[2] === "m€" ? 1_000_000 : 1, r = m[3]; let v = n * k; if (r) { if (k === 1 && r.length !== 2) return null; v += k === 1 ? Number(r) / 100 : (Number(r) * k) / 10 ** r.length; } return Math.round(v * 100) / 100;
}
/**
 * L'IA ne reçoit aucun montant. On ne cherche pas à reconnaître les sommes : tout nombre, en chiffres ou en lettres, devient un repère, sauf ce dont le sens est sûr (numéro déjà connu, date, heure, délai, pourcentage, petite quantité).
 * Un numéro inconnu est donc masqué lui aussi. Le texte exact revient à sa place après la réponse (« bruts ») ; « sommes » donne la valeur quand elle est sûre.
 */
export function masquer(texte: string, connus: Iterable<string>, noms: Iterable<string> = []): { texte: string; sommes: Map<string, number>; bruts: Map<string, string> } {
  const sommes = new Map<string, number>(), bruts = new Map<string, string>(), gardes: string[] = [], garde = (x: string) => (gardes.push(x), String.fromCharCode(0xe000 + gardes.length)), sur = (r: string) => new RegExp(r, "giu"), tel = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let t = texte.slice(0, 4000).replace(/[\ue000-\uf8ff]/g, "").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\[/g, "(").replace(/\]/g, ")").replace(IBAN, (x) => (x.replace(/\D/g, "").length < 10 ? x : "(coordonnées bancaires retirées)"));
  const proteger = (r: string, ok: (x: string, avant: string, apres: string) => boolean = () => true) => { t = t.replace(sur(r), (x: string, ...a: unknown[]) => { const i = a.findIndex((v) => typeof v === "number") as number, p = a[i] as number, c = a.slice(0, i).filter((v): v is string => typeof v === "string"), nu = c[0] ?? x; return ok(nu, t.slice(0, p), t.slice(p + x.length)) ? x.replace(nu, () => garde(nu)) : x; }); }, argent = new RegExp(`^${ARGENT}`, "iu"), petit = (max: number) => (x: string) => Number(x.match(/\d+/)?.[0] ?? 0) <= max;
  const chiffre = (x: string) => /\d/.test(x) || new RegExp(`(?<![\\p{L}-])${MOT}(?![\\p{L}-])`, "iu").test(x);
  // Ce dont le sens est sûr, du plus précis au plus vague.
  for (const x of [...new Set([...noms].filter((v) => v && v.length > 5 && chiffre(v)))].sort((a, b) => b.length - a.length)) proteger(`(?<![\\p{L}\\d])${tel(x)}${FIN}`, (_, __, apres) => !argent.test(apres));
  for (const x of [...new Set([...connus].filter((v) => /\d/.test(v)))].sort((a, b) => b.length - a.length)) proteger(`(?<![\\p{L}\\d]|\\d[ .,/-])${tel(x)}(?![\\p{L}\\d]|[ .,/-]\\d)`, (_, avant, apres) => !argent.test(apres) && (!/^\d+$/.test(x) || new RegExp(`(?<!\\p{L})(?:le|la|les|du|au|et|n°|num[ée]ros?|chantiers?|affaires?|factures?|devis|commandes?|bons?|pi[èe]ces?)\\s?$`, "iu").test(avant) && !PAYE.test(avant.replace(/\S+\s?$/, "")) || new RegExp("(?<!\\p{L})(?:chantier|affaire|n°|num[ée]ro|pour le|du)\\s?$", "iu").test(avant)));
  proteger("(?<![\\d-])20\\d\\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])(?![\\d-])");
  proteger("(?<![\\d/.,-])(?:0?[1-9]|[12]\\d|3[01])/(?:0?[1-9]|1[0-2])/(?:20)?(?:2\\d|3[0-5])(?![\\d/]|[.,]\\d)"); proteger("(?<![\\d/.,-])(?:0?[1-9]|[12]\\d|3[01])/(?:0[1-9]|1[0-2])(?![\\d/]|[.,]\\d)", (_, __, apres) => !argent.test(apres));
  proteger(`(?<![\\d.,'’/-]|\\d${B})(?:[12]?\\d|3[01])(?:er)?\\s(?:${MOIS})(?:\\s20(?:2\\d|3[0-5]))?${FIN}`); proteger(`(?<!\\p{L})(?:${MOIS}|en|ann[ée]e|exercice|fin|d[ée]but)\\s(20(?:2\\d|3[0-5]))(?![\\d.,%]|${B}\\d)`, (_, __, apres) => !argent.test(apres));
  proteger(`(?<!\\p{L})(?:${JOUR})\\s((?:[12]?\\d|3[01])(?:er)?)(?![\\p{L}\\d/%-]|[.,'’]\\d|${B}\\d)`, (_, __, apres) => !argent.test(apres) && !new RegExp(`^\\s?${MOT}`, "iu").test(apres));
  proteger(`(?<![\\d.,/-])(?:[01]?\\d|2[0-3])\\s?h\\s?[0-5]\\d(?!\\d|${B}\\d)`, (_, __, apres) => !argent.test(apres)); proteger("(?<!\\p{L})(?:à|vers|avant|apr[èe]s|d[èe]s)\\s((?:[01]?\\d|2[0-3])\\s?h)(?![\\p{L}\\d.'’])", (_, avant) => !PAYE.test(avant));
  proteger(`(?<![\\d.,/-]|\\d${B})(?:100|\\d{1,2})(?:[.,]\\d{1,2})?\\s?(?:%|pour\\s?cent${FIN})`); proteger(`(?<![\\d.,/-]|\\d${B})\\d{1,3}\\s?(?:${DUREE})${FIN}`, petit(120));
  proteger(`(?<![\\d.,/-]|\\d${B})\\d{1,2}\\s(?:${COMPTE})${FIN}`, petit(30)); proteger(`(?<![\\d.,/-]|\\d${B})[1-9](?:e|[èe]me|[èe]?re|er|nde?)\\s(?:${RANG})${FIN}`); proteger("(?<!\\p{L})(?:1re|1[èe]re|1er|2nde?)(?![\\p{L}\\d])");
  const repere = (x: string, devise: boolean) => { const k = `M${bruts.size + 1}`, v = valeur(x); bruts.set(k, x); if (v !== null) sommes.set(k, v); return `[${k}]${devise ? " €" : ""}`; }, lu = new RegExp(`(?:€|\\d\\s?(?:${DEVISE})(?:\\s?\\d+)?$|euros?|^eur|balles|francs?)`, "iu");
  t = t.replace(CHIFFRES, (x) => repere(x, lu.test(x)));
  // Les nombres en lettres : on suit les mots tant que ce sont des nombres, séparés par des espaces ou des traits d'union.
  const J = [...t.matchAll(/\p{L}+|[^\p{L}]+/gu)].map((m) => ({ m: m[0], p: m.index })), nombre = (i: number) => (J[i] && /^\p{L}/u.test(J[i]!.m) ? enMots(J[i]!.m) : null), joint = (i: number) => !!J[i] && /^[\s\u2010-\u2015\u2212-]+$/.test(J[i]!.m), sorties: [number, number, string][] = [];
  for (let i = 0; i < J.length; i++) {
    const mots = nombre(i); if (!mots || mots[0] === "et") continue; let j = i;
    while (joint(j + 1) && !mots.some(argentDit)) { const k = nombre(j + 2); if (!k) { if (/^(?:k|keuros?|euros?|balles|francs?)$/i.test(J[j + 2]?.m ?? "")) { mots.push("€"); j += 2; } break; } if (k.length === 1 && k[0] === "et") { const q = joint(j + 3) ? nombre(j + 4) : null; if (!q || q[0] === "et") break; mots.push("et", ...q); j += 4; } else { mots.push(...k); j += 2; } }
    const p = J[i]!.p, f = J[j]!.p + J[j]!.m.length, x = t.slice(p, f), avant = t.slice(0, p), apres = t.slice(f), devise = mots.some(argentDit), v = nombreEnLettres(mots.filter((w) => !argentDit(w)).join(" ")), suit = (l: string) => new RegExp(`^\\s?(?:de\\s|d['’])?(?:${l})${FIN}`, "iu").test(apres); i = j;
    const argentApres = devise || argent.test(apres) || /^\s(?:de\s|d['’])(?:euros?|balles)/iu.test(apres), rien = mots.every((w) => /^(?:une?|et|demie?)$/.test(w));
    if (!argentApres && v !== null && (rien || /^cents?$/i.test(x) && /pour\s?$/i.test(avant) || suit("pour\\s?cent") && v <= 100 || suit(`${DUREE}|heures?`) && v <= 120 || v <= 31 && (suit(MOIS) || new RegExp(`(?<!\\p{L})(?:${JOUR})\\s$`, "iu").test(avant)) || v <= 30 && suit(COMPTE) || v < 10 && !PAYE.test(avant))) continue;
    sorties.push([p, f, repere(x, devise)]);
  }
  for (const [p, f, x] of sorties.reverse()) t = t.slice(0, p) + x + t.slice(f);
  // Filet : plus aucun chiffre, d'aucune écriture, en dehors des repères.
  t = t.replace(/\[M\d+\]|(?:(?![²³])[\p{Nd}\p{No}])+/gu, (x) => (x.startsWith("[") ? x : repere(x, false))).replace(/[\ue001-\uf8ff]/g, (c) => gardes[c.charCodeAt(0) - 0xe001] ?? "");
  // Les repères se suivent dans l'ordre de la phrase.
  const S = new Map<string, number>(), R = new Map<string, string>(); t = t.replace(/\[(M\d+)\]/g, (_, k: string) => { const q = `M${R.size + 1}`; R.set(q, bruts.get(k)!); if (sommes.has(k)) S.set(q, sommes.get(k)!); return `[${q}]`; });
  return { texte: t, sommes: S, bruts: R };
}
/** Remet le texte exact de la personne à la place des repères. */
export const demasquer = (t: string, bruts: Map<string, string> | undefined) => t.replace(/^\s*(M\d+)\s*$/i, "[$1]").replace(/\[(M\d+)\](\s?(?:€|euros?(?!\p{L})))?/giu, (tout, k: string, dev: string | undefined) => { const b = bruts?.get(k.toUpperCase()); return b === undefined ? tout : /€|euros?|balles|francs?|\d\s?(?:k|ke|e|eu|eur|f|fr)\d*$|^eur|\sk$/i.test(b) || enMots(b.match(/\p{L}+$/u)?.[0] ?? "")?.some(argentDit) ? b : b + (dev ?? ""); });
export type Reperes = { chantiers: Map<string, string>; factures: Map<string, Facture>; pieces: Map<string, Piece>; personnes: Map<string, string>; sommes: Map<string, number>; bruts?: Map<string, string> };
export function contextePhrase(texte: string, aujourdhui: string, l: Listes, factures: Facture[], pieces: Piece[]): { contenu: string; reperes: Reperes } {
  const r: Reperes = { chantiers: new Map(l.chantiers.map((x) => [x.numero, x.id])), factures: new Map(), pieces: new Map(), personnes: new Map(), sommes: new Map() };
  const connus = [...l.chantiers.map((x) => x.numero), ...factures.map((f) => f.numero ?? ""), ...factures.map((f) => f.devis?.numero ?? ""), ...pieces.map((p) => p.numero ?? "")].filter(Boolean), m = masquer(texte, connus, [...l.chantiers.flatMap((x) => [x.nom, x.client ?? ""]), ...l.fournisseurs.map((x) => x.nom), ...factures.map((f) => f.client.nom ?? ""), ...pieces.map((p) => p.fournisseur.nom), ...l.personnes.map((x) => x.nom)]); r.sommes = m.sommes; r.bruts = m.bruts;
  factures.slice(0, 80).forEach((f, i) => r.factures.set(`F${i + 1}`, f)); pieces.slice(0, 80).forEach((p, i) => r.pieces.set(`A${i + 1}`, p)); l.personnes.slice(0, 80).forEach((p, i) => r.personnes.set(`P${i + 1}`, p.id));
  const nus = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), dit = nus(texte), mots = (t: string) => nus(t).split(/[^a-z0-9]+/).filter((x) => x.length > 3), cites = l.chantiers.filter((x) => dit.includes(x.numero) || mots(`${x.nom} ${x.client ?? ""}`).some((w) => dit.includes(w))), reste = l.chantiers.filter((x) => x.ouvert && !cites.includes(x));
  const jours = Array.from({ length: 14 }, (_, i) => { const d = new Date(`${aujourdhui}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + i - 3); return `${new Intl.DateTimeFormat("fr-FR", { weekday: "long", timeZone: "UTC" }).format(d)} = ${d.toISOString().slice(0, 10)}`; }).join(", ");
  const contenu = [`Aujourd'hui : ${aujourdhui}. ${jours}.`, `Chantiers :\n${[...cites, ...reste].slice(0, 90).map((x) => `${titre(x)}${x.client ? `, client ${x.client}` : ""}`).join("\n")}`,
    factures.length ? `Factures aux clients :\n${[...r.factures].map(([k, f]) => `${k} ${f.numero ?? "sans numéro"}, ${f.nature}, ${f.client.nom ?? "?"}, chantier ${f.affaire.numero}, ${f.etat}, à payer le ${f.echeance}`).join("\n")}` : "",
    pieces.length ? `Factures de fournisseurs :\n${[...r.pieces].map(([k, p]) => `${k} ${p.fournisseur.nom} ${p.numero ?? "sans numéro"}, ${p.statut}${p.chantiers.length ? `, chantier ${p.chantiers.map((x) => x.numero).join(" et ")}` : ""}${p.echeance ? `, à payer le ${p.echeance}` : ""}`).join("\n")}` : "",
    l.personnes.length ? `Personnes :\n${[...r.personnes.keys()].map((k, i) => `${k} ${l.personnes[i]!.nom}`).join("\n")}` : "", `Fournisseurs connus : ${l.fournisseurs.slice(0, 120).map((f) => f.nom).join(", ") || "aucun"}.`, `Ce que dit la comptable :\n${m.texte}`].filter(Boolean).join("\n\n");
  return { contenu, reperes: r };
}
const DATE = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** Traduit la réponse de l'IA en gestes de la base. Un repère inconnu devient une question, jamais une invention. */
export function gestesDePhrase(l: PhraseLue, r: Reperes): { gestes: Geste[]; doutes: string[] } {
  // Ce qui était masqué revient à sa place, tel que la personne l'a écrit.
  const phrase = (t: string) => demasquer(t, r.bruts), brut = (t: string | null | undefined) => (t ? demasquer(t, r.bruts).trim() || null : null);
  const gestes: Geste[] = [], doutes = l.a_preciser.map((d) => phrase(d.trim())).filter(Boolean).slice(0, 6), somme = (t: string | null) => (t ? r.sommes.get(t.match(/M\d+/i)?.[0].toUpperCase() ?? "") ?? null : null), d = (t: string | null) => (t && DATE.test(t) ? t : null);
  for (const x of l.gestes.slice(0, 30)) {
    const chantier = brut(x.chantier), numero = brut(x.numero), fournisseur = brut(x.fournisseur), num = chantier?.match(/^\S+/)?.[0], aff = num ? r.chantiers.get(num) ?? null : null, f = x.facture ? r.factures.get(x.facture.trim()) : undefined, p = x.piece ? r.pieces.get(x.piece.trim()) : undefined, qui = x.personne ? r.personnes.get(x.personne.trim()) : undefined, texte = (x.texte ? phrase(x.texte.trim()).slice(0, 500) : "") || null, ht = somme(x.montant_ht), ttc = somme(x.montant_ttc);
    if (chantier && !aff) { doutes.push(`Quel est le chantier « ${chantier} » ?`); continue; }
    if (["facture_emise", "paiement_recu", "relance"].includes(x.geste) && !f) { doutes.push("De quelle facture parlez-vous ?"); continue; }
    if (["bon_a_payer", "demander_accord", "bloquer", "payee"].includes(x.geste) && !p) { doutes.push(`Quelle facture de fournisseur${fournisseur ? ` (${fournisseur})` : ""} ?`); continue; }
    if (x.geste === "preparer_facture") { if (!aff) { doutes.push("Une facture pour quel chantier ?"); continue; } gestes.push({ geste: "facture_preparer", affaire_id: aff, nature: x.nature ?? "acompte", ...(x.pourcentage ? { pourcentage: x.pourcentage } : {}), ...(x.nature === "libre" ? { texte, ht } : {}), devis: x.nature !== "libre" }); }
    else if (x.geste === "facture_emise") { if (!numero) { doutes.push("Quel est le numéro de cette facture ?"); continue; } gestes.push({ geste: "facture_emise", id: f!.id, numero, ...(d(x.date) ? { le: d(x.date) } : {}) }); }
    else if (x.geste === "paiement_recu") gestes.push({ geste: "reglement", id: f!.id, ...(ttc ?? ht ? { montant: ttc ?? ht } : {}), ...(d(x.date) ? { le: d(x.date) } : {}), mode: x.mode ?? "virement" });
    else if (x.geste === "relance") gestes.push({ geste: "relance", id: f!.id, moyen: x.moyen ?? "telephone", ...(d(x.date) ? { promis_le: d(x.date) } : {}), texte });
    else if (x.geste === "bon_de_commande_client") { if (!aff || !numero) { doutes.push("Quel bon de commande, pour quel chantier ?"); continue; } gestes.push({ geste: "bon_client", affaire_id: aff, numero, ...(d(x.date) ? { le: d(x.date) } : {}) }); }
    else if (x.geste === "piece_fournisseur") {
      if (!fournisseur) { doutes.push("De quel fournisseur ?"); continue; } const g = x.genre ?? "facture"; if (g === "facture" && ht === null && ttc === null) { doutes.push(`Quel est le montant de la facture de ${fournisseur} ?`); continue; }
      // Une facture demande HT et TTC : quand un seul est dit, la TVA de 20 % est comptée et l'écran le signale.
      const seul = (g === "facture" || g === "avoir") && (ht === null) !== (ttc === null), h = ht ?? (ttc !== null && seul ? Math.round((ttc / 1.2) * 100) / 100 : null), t = ttc ?? (ht !== null && seul ? Math.round(ht * 120) / 100 : null);
      gestes.push({ geste: "piece_deposer", genre: g, fournisseur, numero, le: d(x.date), echeance: d(x.echeance), ht: h, ttc: t, objet: texte, chantiers: aff ? [{ id: aff }] : [], ...(seul ? { suppose_tva: true } : {}) });
    } else if (x.geste === "bon_a_payer") gestes.push({ geste: "bon_a_payer", id: p!.id, texte });
    else if (x.geste === "demander_accord") gestes.push({ geste: "accord_demander", id: p!.id, ...(qui ? { a: [qui] } : {}), texte });
    else if (x.geste === "bloquer") { if (!texte) { doutes.push(`Pourquoi bloquer la facture de ${p!.fournisseur.nom} ?`); continue; } gestes.push({ geste: "piece_litige", id: p!.id, texte }); }
    else if (x.geste === "payee") gestes.push({ geste: "piece_payee", id: p!.id, ...(d(x.date) ? { le: d(x.date) } : {}), ...(x.mode ? { mode: x.mode } : {}) });
    else if (x.geste === "demander_papier") { if (!qui || !texte) { doutes.push("À qui demander, et quel papier ?"); continue; } gestes.push({ geste: "manque_demander", a: qui, texte, fournisseur, montant: ttc ?? ht, affaire_id: aff, achat_le: d(x.date) }); }
    else gestes.push({ geste: "lot_creer", ...(d(x.date) ? { prevu_le: d(x.date) } : {}) });
  }
  return { gestes, doutes: [...new Set(doutes)].slice(0, 6) };
}
/** Une facture se prépare sur le devis signé du chantier : s'il y en a plusieurs, on prend celui que la base propose, sinon on demande. */
export function rattacherDevis(g: Geste, a: { cle: string; affaire: { id: string }; devis: { id: string } | null; nature: string; demande_id: string | null }[], devis: { id: string; affaire: { id: string } }[]): Geste | null {
  if (g["devis"] !== true) { const { devis: _, ...r } = g; return r as Geste; } const { devis: _, ...r } = g, p = a.filter((x) => x.affaire.id === g["affaire_id"] && x.devis), n = p.find((x) => x.nature === g["nature"]) ?? (p.length === 1 ? p[0] : undefined), d = devis.filter((x) => x.affaire.id === g["affaire_id"]);
  if (n?.demande_id) return { ...r, demande_id: n.demande_id } as Geste; const id = n?.devis?.id ?? (d.length === 1 ? d[0]!.id : null); return id ? ({ ...r, devis_id: id } as Geste) : null;
}
