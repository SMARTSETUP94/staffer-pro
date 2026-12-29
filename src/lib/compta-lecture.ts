/**
 * Lire une facture de fournisseur sur l'appareil, sans l'envoyer nulle part : le texte du PDF suffit presque toujours.
 * Ici, que des règles : le fournisseur, le numéro, les dates, HT + TVA = TTC, et la part de chaque chantier quand la facture en réunit plusieurs.
 * Rien n'est jamais inventé : une valeur absente reste vide, et c'est la personne qui enregistre.
 */
import { ecartJours, lireMontant, type Genre, type Listes } from "./compta";

export type Mot = { t: string; x: number; y: number; l: number; h: number; p: number };
/** Remet les mots d'un PDF en lignes, de haut en bas et de gauche à droite : l'ordre du fichier n'est pas celui de la page. */
export function enLignes(mots: Mot[]): string[] {
  const m = mots.filter((w) => w.t.trim()).sort((a, b) => a.p - b.p || b.y - a.y || a.x - b.x), L: Mot[][] = [];
  for (const w of m) {
    const d = L[L.length - 1], r = d?.[0];
    if (d && r && r.p === w.p && Math.abs(r.y - w.y) <= Math.max(2, Math.min(r.h, w.h) * 0.5)) d.push(w); else L.push([w]);
  }
  return L.map((l) => l.sort((a, b) => a.x - b.x).reduce((s, w, i, t) => { const v = t[i - 1], e = v ? w.x - (v.x + v.l) : 0; return s + (i && e > Math.max(1, w.h * 0.18) ? (e > w.h * 2.5 ? "   " : " ") : "") + w.t; }, "").replace(/[\u00a0\u202f]/g, " ").trim()).filter(Boolean);
}
export type Contexte = { chantiers: Pick<Listes["chantiers"][number], "id" | "numero">[]; fournisseurs: Pick<Listes["fournisseurs"][number], "id" | "nom" | "cle" | "siren" | "tva" | "delai_jours" | "fin_de_mois" | "categorie">[]; personnes?: Listes["personnes"]; soi: { siren: string | null; nom?: string | null }; aujourdhui: string; fichier?: string };
export type Lecture = {
  genre: Genre; fournisseur_id: string | null; fournisseur: string | null; siren: string | null; tva_fournisseur: string | null; numero: string | null; le: string | null; echeance: string | null; ht: number | null; tva: number | null; ttc: number | null; acompte: number | null;
  chantiers: { id: string; numero: string; ht: number | null }[]; reste: number | null; vus: string[]; qui: { id: string; nom: string } | null; incertain: string[];
};
const plat = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** La même clé que la base : sans accents, sans « SAS » ni « SARL », sans ponctuation. */
export const cleNom = (s: string) => plat(s).replace(/\b(sarl|sasu|sas|eurl|sa|snc|scop|societe|ets|etablissements)\b/g, " ").replace(/[^a-z0-9]+/g, "") || plat(s).trim();
const MOIS: Record<string, string> = { janvier: "01", fevrier: "02", mars: "03", avril: "04", mai: "05", juin: "06", juillet: "07", aout: "08", septembre: "09", octobre: "10", novembre: "11", decembre: "12" };
const vraie = (a: string, m: string, j: string) => { const y = a.length === 2 ? `20${a}` : a, iso = `${y}-${m.padStart(2, "0")}-${j.padStart(2, "0")}`, d = new Date(`${iso}T12:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null; };
export function dates(l: string): string[] {
  const s = plat(l), r: [number, string][] = [];
  for (const m of s.matchAll(/(?<![\d.,/-])(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?![\d/-])/g)) { const d = vraie(m[3]!, m[2]!, m[1]!); if (d) r.push([m.index, d]); }
  for (const m of s.matchAll(/(?<!\d)(20\d\d)-(\d{2})-(\d{2})(?!\d)/g)) { const d = vraie(m[1]!, m[2]!, m[3]!); if (d) r.push([m.index, d]); }
  for (const m of s.matchAll(/(?<!\d)(\d{1,2})(?:er)?\s+(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\s+(20\d\d)/g)) { const d = vraie(m[3]!, MOIS[m[2]!]!, m[1]!); if (d) r.push([m.index, d]); }
  return r.sort((a, b) => a[0] - b[0]).map(([, d]) => d);
}
/** Les montants d'une ligne : deux décimales, séparateur de milliers accepté. « 981,240 € » (trois décimales) compte aussi. Jamais un pourcentage, une cote ou un numéro. */
export function montants(l: string): number[] {
  const r: number[] = [];
  for (const m of l.matchAll(/(?<![\w.,/-])-?(?:\d{1,3}(?:[ .,]\d{3})+|\d+)[.,]\d{2,3}(?![\d.,]*\d|\s*%|\s?mm\b|\s?ml\b)/g)) {
    // « 27,50 121,88 » ne se lit pas « 50 121,88 » : un groupe de milliers suit toujours un nombre entier.
    const v = lireMontant(m[0].replace(/([.,]\d{2})\d$/, "$1")); if (v !== null) r.push(v);
  }
  return r;
}
const FIN = /total|net\s*(a|à)\s*payer|montant\s*(ht|ttc|d[uû])|base\s*(ht|tva)|sous.?total|a reporter|reste\s*(a|à)\s*payer/i;
const c = (v: number) => Math.round(v * 100);

/** HT, TVA et TTC : trois nombres de la page qui s'additionnent, avec un taux français. Les libellés départagent. */
function totaux(L: string[]): { ht: number; tva: number; ttc: number; acompte: number | null } | null {
  const tous = L.map((l, i) => ({ i, l, p: plat(l), m: montants(l) })).filter((x) => x.m.length), poids = new Map<number, number>();
  const pese = (v: number, k: number) => poids.set(c(v), (poids.get(c(v)) ?? 0) + k);
  for (const x of tous) { for (const v of x.m) pese(v, 0.1 + x.i / (L.length * 20)); const d = x.m[x.m.length - 1]!; if (/t\.?t\.?c|toutes taxes|net a payer/.test(x.p)) pese(d, 3); if (/total.*(h\.?t|hors tax)|(h\.?t|hors tax).*total|net financier|base/.test(x.p)) pese(d, 1.5); if (/net a payer|total a payer|montant du|montant total/.test(x.p)) pese(d, 1.5); }
  const V = [...poids.keys()].filter((v) => v > 0).sort((a, b) => a - b), S = new Set(V); let best: { ht: number; tva: number; ttc: number; s: number } | null = null;
  for (const ttc of V) for (const ht of V) {
    if (ht >= ttc) break; const tva = ttc - ht, taux = tva / ht; const sur = [0.2, 0.1, 0.055, 0.085, 0.021].some((t) => Math.abs(ht * t - tva) <= Math.max(1.5, ht * 0.0002)); if (taux > 0.21 || !S.has(tva) || (!sur && taux > 0.2005)) continue;
    const s = (poids.get(ttc) ?? 0) + (poids.get(ht) ?? 0) + (poids.get(tva) ?? 0) + (sur ? 2 : 0) + Math.log10(ttc) / 2; if (!best || s > best.s) best = { ht, tva, ttc, s };
  }
  if (!best) { // Sans TVA : « autoliquidation », « TVA non applicable » : le total est à la fois le HT et le TTC.
    if (!L.some((l) => /auto.?liquidation|tva non applicable|exoner|293\s*b|intracommunautaire de biens/.test(plat(l)))) return null; const t = tous.filter((x) => FIN.test(x.l)).flatMap((x) => x.m); if (!t.length) return null; const m = Math.max(...t); return { ht: m, tva: 0, ttc: m, acompte: null };
  }
  // Un acompte déjà payé est retiré du reste à payer : la facture vaut le reste, l'acompte a eu sa propre facture.
  const ac = tous.filter((x) => /acompte/.test(x.p)).flatMap((x) => x.m).map(c).filter((v) => v > 0 && v < best!.ttc && S.has(best!.ttc - v)).sort((a, b) => b - a)[0];
  if (ac && L.some((l) => /net a payer|reste a payer|solde (du|a payer)/.test(plat(l)))) { const ttc = best.ttc - ac, ht = Math.round((best.ht * ttc) / best.ttc); return { ht: ht / 100, tva: (ttc - ht) / 100, ttc: ttc / 100, acompte: ac / 100 }; }
  return { ht: best.ht / 100, tva: best.tva / 100, ttc: best.ttc / 100, acompte: null };
}
const NUM = /[A-Z0-9][A-Z0-9]*(?:[-/_.][A-Z0-9]+)*/gi;
const bonNumero = (t: string) => /\d{2,}/.test(t) && t.length >= 3 && t.length <= 40 && !/^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/.test(t) && !/^(0\d|33)[\d.]{8,}$/.test(t) && !/^\d{14}$/.test(t) && !/^FR\d{11}$/i.test(t) && !/^\d{5}$/.test(t) && !/^\d+[.,]\d{2}$/.test(t);
function numero(L: string[], fichier: string, genre: Genre): string | null {
  const texte = L.join("\n"), dans = (t: string) => new RegExp(`(^|[^A-Za-z0-9])${t.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}($|[^A-Za-z0-9])`, "i").test(texte);
  // Le nom du fichier porte souvent le numéro (« Fournisseur Facture 1177951.pdf ») : s'il est aussi dans la page, c'est lui.
  const f = fichier.replace(/\.[a-z]{3,4}$/i, "").replace(/(facture|avoir|invoice|devis|commande)/gi, " ").replace(/[_()#]/g, " ").match(NUM)?.filter(bonNumero) ?? []; for (const t of f.sort((a, b) => b.length - a.length)) if (dans(t)) return t;
  const mot = genre === "avoir" ? "avoir|credit" : genre === "devis" ? "devis|offre|proposition|cotation" : genre === "commande" ? "commande|cde" : genre === "livraison" ? "livraison|bl" : "facture|invoice|fact";
  for (const [i, l] of L.entries()) { const p = plat(l), m = new RegExp(`(?:n(?:umero|°|o)?\\.?\\s*(?:de\\s+)?(?:la\\s+)?)?(?:${mot})(?:\\s+(?:d.?avoir|de solde|d.?acompte))?\\s*(?:n(?:umero|°|o|r)?\\.?)?\\s*[:#]*\\s*(.*)$`).exec(p); if (!m) continue; const reste = l.slice(l.length - m[1]!.length), t = (reste.match(NUM) ?? []).find(bonNumero); if (t) return t; const suiv = L[i + 1]; if (suiv && !reste.trim()) { const u = (suiv.match(NUM) ?? []).find(bonNumero); if (u) return u; } }
  const d = /#\s*([A-Z0-9-]{3,})/i.exec(texte); return d && bonNumero(d[1]!) ? d[1]! : null;
}
/** La part de chaque chantier : on cherche la colonne dont la somme fait le HT, puis on range chaque ligne sous la référence qui la précède. */
export function repartir(L: string[], chantiers: Contexte["chantiers"], ht: number | null): { parts: { id: string; numero: string; ht: number | null }[]; reste: number | null; vus: string[] } {
  const par = new Map(chantiers.map((x) => [x.numero, x])), cite = (l: string) => { for (const m of l.matchAll(/(?<![\d.,/-])(\d{4,5})(?![\d]|[.,]\d|\/\d)/g)) { const k = par.get(m[1]!); if (k && !/\b(bp|cs|tsa)\s*$/i.test(l.slice(0, m.index)) && !(m[1]!.length === 5 && /^\s+[A-ZÀ-Ý]/.test(l.slice(m.index + 5)))) return k; } return null; };
  type A = { k: Contexte["chantiers"][number] | null; m: number[] }; const art: A[] = [], vus = new Map<string, Contexte["chantiers"][number]>(); let cur: A["k"] = null;
  for (const l of L) { const k = cite(l), m = montants(l); if (k) vus.set(k.id, k); if (FIN.test(l) && m.length) continue; if (!m.length) { if (k) cur = k; else if (/r[ée]f[^a-z]{0,3}\s*(cde|commande|client|chantier|affaire)|votre\s+(commande|r[ée]f)/i.test(l)) cur = null; continue; } art.push({ k: k ?? cur, m }); }
  const V = [...vus.values()]; if (V.length < 2 || ht === null) return { parts: V.length === 1 ? [{ ...V[0]!, ht }] : V.map((x) => ({ ...x, ht: null })), reste: V.length === 1 ? 0 : null, vus: V.map((x) => x.numero) };
  for (const prend of [(a: number[]) => a[a.length - 1], (a: number[]) => a[a.length - 2], (a: number[]) => a[0], (a: number[]) => a[1], (a: number[]) => a[a.length - 3]]) {
    const S = art.map((a) => ({ k: a.k, v: prend(a.m) })).filter((x): x is { k: A["k"]; v: number } => x.v !== undefined); if (S.length < 2 || Math.abs(S.reduce((s, x) => s + c(x.v), 0) - c(ht)) > 2) continue;
    const t = new Map<string, number>(); let r = 0; for (const x of S) if (x.k) t.set(x.k.id, (t.get(x.k.id) ?? 0) + c(x.v)); else r += c(x.v);
    return { parts: V.filter((x) => t.has(x.id)).map((x) => ({ ...x, ht: t.get(x.id)! / 100 })), reste: r / 100, vus: V.map((x) => x.numero) };
  }
  return { parts: V.map((x) => ({ ...x, ht: null })), reste: null, vus: V.map((x) => x.numero) };
}
export function lireFacture(L: string[], x: Contexte): Lecture {
  const texte = L.join("\n"), p = plat(texte), tete = plat(L.slice(0, 40).join("\n")), fichier = x.fichier ?? "", pf = plat(fichier), incertain: string[] = [];
  const genre: Genre = /\bavoir\b/.test(pf) || /(^|\n)\s*(facture d.?)?avoir\b(?! )|note de credit|\bavoir\s*(n°|n\s*:|:|\d)/.test(tete) ? "avoir" : /facture|invoice/.test(tete) || /facture/.test(pf) ? "facture" : /bon de livraison|bordereau de livraison/.test(tete) ? "livraison" : /accuse de reception|confirmation de commande|bon de commande/.test(tete) ? "commande" : /\bdevis\b|proposition|offre de prix|cotation/.test(tete + pf) ? "devis" : "facture";
  // Le fournisseur : par son SIREN ou son numéro de TVA, jamais les nôtres ; sinon par son nom, sinon par le nom du fichier.
  const nous = x.soi.siren ?? "", S = new Map<string, number>(); for (const m of p.replace(/(\d)[ .](?=\d{3})/g, "$1").matchAll(/fr\s?(\d{2})\s?(\d{9})(?!\d)|(?<!\d)(\d{9})(\d{5})?(?!\d)/g)) { const s = m[2] ?? m[3]!; if (s !== nous && (m[2] || m[4] || /siren|rcs|siret/.test(p))) S.set(s, (S.get(s) ?? 0) + (m[2] || m[4] ? 2 : 1)); }
  const connu = x.fournisseurs.find((f) => f.siren && S.has(f.siren)) ?? x.fournisseurs.find((f) => f.cle.length >= 4 && (cleNom(fichier).startsWith(f.cle) || cleNom(texte).includes(f.cle))) ?? null, siren = connu?.siren ?? [...S.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null, tv = siren ? new RegExp(`fr\\s?(\\d{2})\\s?${siren}`).exec(p.replace(/(\d)[ .](?=\d{3})/g, "$1")) : null;
  const deFichier = fichier.replace(/\.[a-z]{3,4}$/i, "").split(/[\s_-]*(?:facture|avoir|invoice|fact?\b|fa\b|devis)/i)[0]!.replace(/[_]+/g, " ").trim(), nom = connu?.nom ?? (deFichier.length >= 3 && /[a-z]{3}/i.test(deFichier) && !/^(scan|img|image|document|facture|photo)/i.test(deFichier) ? deFichier : L.slice(0, 12).find((l) => /[a-zà-ÿ]{3}/i.test(l) && !/facture|date|page|t[ée]l|email|www|client|adresse|livraison|\d{5}|n°|num[ée]ro|r[ée]f/i.test(l) && l.length < 60 && !(x.soi.nom && cleNom(l).includes(cleNom(x.soi.nom))) && !/set.?up|smart restructuring/i.test(l)) ?? null); if (!connu) incertain.push("fournisseur");
  const t = totaux(L); if (!t) incertain.push("montants");
  // La date : celle qui touche le mot « facture » ou « date », sinon la première qui ne soit pas dans le futur.
  let le: string | null = null; const D = L.map((l) => ({ l, p: plat(l), d: dates(l) })).filter((y) => y.d.length), bonne = (d: string) => d <= x.aujourdhui && ecartJours(d, x.aujourdhui) < 1500;
  for (const re of [/date\s*(de\s*)?(la\s*)?(facture|facturation|d.?emission|du document)|(facture|avoir)[^\n]*\b(du|le)\b/, /(^|\s)(date|le|du)\s*:?\s*\d|^date/, /facture|avoir/]) { const y = D.find((z) => re.test(z.p) && !/echeance|livraison|commande|valid|bon de|traitee/.test(z.p) && z.d.some(bonne)); if (y) { le = y.d.find(bonne)!; break; } } le ??= D.filter((z) => !/echeance|livraison|loi|decret|janvier 2013/.test(z.p)).flatMap((z) => z.d).filter(bonne).sort().at(-1) ?? null; if (!le) incertain.push("date");
  let echeance: string | null = null; if (le) for (const re of [/echeance/, /a payer|avant le|au plus tard|regl|virement|prelev|\d+\s*(j|jours)\b/]) { const y = D.filter((z) => re.test(z.p)).flatMap((z) => z.d).filter((d) => d >= le! && ecartJours(le!, d) <= 150).sort().at(-1); if (y) { echeance = y; break; } }
  if (!echeance && le) { const i = L.findIndex((l) => /echeance/.test(plat(l))), y = i >= 0 ? L.slice(i, i + 3).flatMap(dates).find((d) => d >= le! && ecartJours(le!, d) <= 150) : undefined; echeance = y ?? null; }
  const num = numero(L, fichier, genre); if (!num) incertain.push("numéro"); const r = repartir(L, x.chantiers, t?.ht ?? null); if (!r.parts.length || r.reste === null || r.reste > 0.02) incertain.push("chantier");
  // Pas de chantier écrit : un prénom de la maison dans la référence dit souvent à qui demander.
  const refs = L.filter((l) => /r[ée]f|command|cde|accord|affaire|suivi/i.test(l)).map(plat).join(" "), qui = r.parts.length ? null : ((x.personnes ?? []).find((q) => q.nom.split(/\s+/).some((m) => m.length >= 4 && new RegExp(`\\b${plat(m)}\\b`).test(refs))) ?? null);
  return { genre, fournisseur_id: connu?.id ?? null, fournisseur: nom, siren, tva_fournisseur: connu?.tva ?? (tv ? `FR${tv[1]}${siren}` : null), numero: num, le, echeance, ht: t?.ht ?? null, tva: t?.tva ?? null, ttc: t?.ttc ?? null, acompte: t?.acompte ?? null, chantiers: r.parts, reste: r.reste, vus: r.vus, qui, incertain };
}
/** Une lecture par l'IA (photo, PDF scanné) passe par les mêmes contrôles que les règles : pas de montant bancal, pas de date impossible. */
export type LectureIA = { genre?: string | null; fournisseur?: string | null; siren?: string | null; numero?: string | null; date?: string | null; echeance?: string | null; ht?: number | null; tva?: number | null; ttc?: number | null; references?: string[] | null };
export function depuisIA(a: LectureIA, x: Contexte): Lecture {
  const s = (a.siren ?? "").replace(/\D/g, "").slice(0, 9), siren = s.length === 9 && s !== x.soi.siren ? s : null, k = a.fournisseur ? cleNom(a.fournisseur) : "", connu = x.fournisseurs.find((f) => (siren && f.siren === siren) || (k.length >= 4 && f.cle === k)) ?? null, iso = (d?: string | null) => (d && /^20\d\d-\d\d-\d\d$/.test(d) ? d : null), ok = a.ht != null && a.tva != null && a.ttc != null && Math.abs(a.ht + a.tva - a.ttc) <= 0.05;
  const r = repartir(a.references ?? [], x.chantiers, ok ? a.ht! : null), le = iso(a.date), incertain = [...(connu ? [] : ["fournisseur"]), ...(ok ? [] : ["montants"]), ...(a.numero ? [] : ["numéro"]), ...(le && le <= x.aujourdhui ? [] : ["date"]), ...(r.parts.length === 1 ? [] : ["chantier"])];
  return { genre: (["devis", "commande", "livraison", "facture", "avoir"] as const).find((g) => g === a.genre) ?? "facture", fournisseur_id: connu?.id ?? null, fournisseur: connu?.nom ?? a.fournisseur ?? null, siren: connu?.siren ?? siren, tva_fournisseur: connu?.tva ?? null, numero: a.numero ?? null, le: le && le <= x.aujourdhui ? le : null, echeance: iso(a.echeance), ht: ok ? a.ht! : null, tva: ok ? a.tva! : null, ttc: a.ttc ?? null, acompte: null, chantiers: r.parts, reste: r.parts.length === 1 ? 0 : null, vus: r.vus, qui: null, incertain };
}
