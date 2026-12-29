/** « Dites-le en une phrase » : ce qu'on donne à l'IA, ce qu'elle doit rendre, et sa traduction en gestes. L'IA ne voit aucun montant : chaque somme est remplacée par un repère avant l'envoi, puis remise à sa place ici. */
import { z } from "zod";
import { eurosCourt, lireMontant, titre, type Facture, type Geste, type Listes, type Piece } from "./compta";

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
- Les sommes sont remplacées par des repères [M1], [M2]… Recopie le repère tel quel, avec ses crochets, dans montant_ht, montant_ttc ou texte. Ne calcule rien, n'invente aucune somme. Un numéro inconnu peut aussi être un repère : recopie-le alors dans numero.
- Utilise seulement les codes fournis : chantiers par leur numéro, factures aux clients F1…, factures de fournisseurs A1…, personnes P1….
- « preparer_facture » : chantier et nature (acompte, situation avec pourcentage, solde, total ; libre avec texte et montant_ht). « facture_emise » : facture et numero.
- « paiement_recu » : un client a payé (facture ; montant_ttc seulement s'il n'a pas tout payé ; date, mode). « relance » : facture, moyen, date = paiement promis pour, texte = ce qu'il a dit. « bon_de_commande_client » : chantier et numero.
- « piece_fournisseur » : une pièce reçue ou une commande passée (genre, fournisseur, numero, date, echeance, montant_ht, montant_ttc, chantier, texte = l'objet).
- « bon_a_payer » : piece, texte = qui a donné son accord. « demander_accord » : piece, personne si elle la nomme. « bloquer » : piece, texte = pourquoi. « payee » : piece, date, mode.
- « demander_papier » : il manque un ticket ou une facture (personne, texte = quoi, fournisseur, montant_ttc, chantier). « preparer_paiements » : date du paiement.
- Les dates au format AAAA-MM-JJ. Laisse vide (null) ce qui n'est pas dit.
- Un nom porté par deux factures ou deux chantiers, une facture que tu ne retrouves pas : n'écris pas le geste, pose la question dans a_preciser, en une phrase courte et en vouvoyant.`;

/** « deux mille trois cent quatre-vingt-dix » → 2390. */
const LETTRES: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, septante: 70, huitante: 80, octante: 80, nonante: 90 };
export function nombreEnLettres(t: string): number | null {
  let total = 0, n = 0;
  for (const m of t.toLowerCase().split(/[\s-]+/)) {
    if (!m || m === "et") continue;
    if (/^(?:cent|centaine)s?$/.test(m)) n = (n || 1) * 100; else if (/^dizaines?$/.test(m)) n = (n || 1) * 10; else if (/^(?:mille|milliers?)$/.test(m)) { total += (n || 1) * 1000; n = 0; } else if (/^millions?$/.test(m)) { total += (n || 1) * 1_000_000; n = 0; }
    else { const v = LETTRES[m]; if (v === undefined) return null; n += v === 20 && n % 100 === 4 ? 76 : v; }
  }
  return total + n;
}
const MOT = `(?:${Object.keys(LETTRES).sort((a, b) => b.length - a.length).join("|")}|dizaines?|centaines?|cents?|milliers?|mille|millions?)`, MOIS = "janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre";
const UNITE = "%|pour ?cent|jours?|j|mois|semaines?|ans?|ann[ée]es?|heures?|h|minutes?|min|mm|cm|m|m2|m²|m3|kg|litres?|km", COMPTE = "fois|factures|devis|commandes|bons|livraisons|avoirs|relances|tickets|notes|papiers|documents|personnes|monteurs|clients|chantiers|affaires|fournisseurs|lignes|acomptes|situations|pi[eè]ces|panneaux|plaques|rouleaux|pots|bidons|camions|trajets|exemplaires|copies|cartons|colis|palettes|autres|premi[eè]re?s|derni[eè]re?s";
const SOMME = new RegExp(`(?<![\\p{L}\\d_/.,])(?<![\\p{L}\\d]-)(\\d{1,3}(?:[ \\u00a0\\u202f.]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?|${MOT}(?:(?:\\s+et\\s+|[\\s-]+)${MOT})*)(?:(\\s?(?:k€|k|€|euros?|eur|balles))(?:\\s?(\\d{2})(?!\\s?(?:${UNITE}|${COMPTE}|${MOIS})(?!\\p{L})))?)?(\\s?(?:ht|ttc))?(?![\\p{L}\\d/]|[.,-]\\d)`, "giu");
const IBAN = /(?<![\p{L}\d])[a-z]{2}\d{2}(?:[ \u00a0]?[a-z\d]{4}){3,7}(?:[ \u00a0]?[a-z\d]{1,3})?(?![\p{L}\d])/giu;
/**
 * Remplace chaque nombre par un repère, écrit en chiffres ou en lettres : dans le doute, il est masqué. Restent lisibles les numéros déjà connus, les dates, les délais, les pourcentages, les quantités et ce qui suit « n° ».
 * Un numéro inconnu est donc masqué lui aussi : il revient à sa place après la réponse (« bruts »).
 */
export function masquer(texte: string, connus: Iterable<string>): { texte: string; sommes: Map<string, number>; bruts: Map<string, string> } {
  const sommes = new Map<string, number>(), bruts = new Map<string, string>(), K = new Set([...connus].map((x) => x.toLowerCase())), net = texte.replace(IBAN, "(coordonnées bancaires retirées)").replace(/(\d)([x×*])(?=\d)/gi, "$1 $2 ").replace(/(\d{3,})\/(?=\d)/g, "$1 / "), suit = (l: string, t: string) => new RegExp(`^\\s?(?:${l})(?!\\p{L})`, "iu").test(t), precede = (l: string, t: string) => new RegExp(`(?<!\\p{L})(?:${l})\\s*$`, "iu").test(t);
  const t = net.replace(SOMME, (tout, nb: string, dev: string | undefined, cts: string | undefined, ht: string | undefined, pos: number) => {
    const lettres = !/\d/.test(nb), v = lettres ? nombreEnLettres(nb) : lireMontant(nb), avant = net.slice(0, pos), apres = net.slice(pos + tout.length); if (v === null) return tout;
    if (!dev && !ht) {
      if (suit(UNITE, apres) || v <= 30 && suit(COMPTE, apres) || v <= 31 && (precede("le|du|au|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche", avant) || suit(MOIS, apres)) || v > 2019 && v < 2050 && precede(`${MOIS}|en|ann[ée]e|exercice|fin|d[ée]but`, avant)) return tout;
      if (lettres ? /^une?$/i.test(nb) || /^cents?$/i.test(nb) && precede("pour", avant) || v < 10 && !/(?:pay|vers|vir|encaiss|re[çc]u|r[ée]gl|montant|somme|total)[\p{L}]*(?:\s+\S+){0,3}\s*$/iu.test(avant) : K.has(nb.toLowerCase()) || precede("n°|num[ée]ros?|chantiers?|affaires?", avant)) return tout;
    }
    const k = `M${sommes.size + 1}`; sommes.set(k, Math.round((v * (/k/i.test(dev ?? "") ? 1000 : 1) + Number(cts ?? 0) / 100) * 100) / 100); bruts.set(k, nb.replace(/[ \u00a0\u202f]/g, "")); return `[${k}]${ht ?? (dev ? " €" : "")}`;
  });
  return { texte: t, sommes, bruts };
}
export type Reperes = { chantiers: Map<string, string>; factures: Map<string, Facture>; pieces: Map<string, Piece>; personnes: Map<string, string>; sommes: Map<string, number>; bruts?: Map<string, string> };
export function contextePhrase(texte: string, aujourdhui: string, l: Listes, factures: Facture[], pieces: Piece[]): { contenu: string; reperes: Reperes } {
  const r: Reperes = { chantiers: new Map(l.chantiers.map((x) => [x.numero, x.id])), factures: new Map(), pieces: new Map(), personnes: new Map(), sommes: new Map() };
  const connus = [...l.chantiers.map((x) => x.numero), ...factures.map((f) => f.numero ?? ""), ...factures.map((f) => f.devis?.numero ?? ""), ...pieces.map((p) => p.numero ?? "")].filter(Boolean), m = masquer(texte, connus); r.sommes = m.sommes; r.bruts = m.bruts;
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
  // Ce qui était masqué revient à sa place : une somme dans une phrase, un numéro dans son champ.
  const phrase = (t: string) => t.replace(/\[(M\d+)\](?:\s?(?:€|euros?))?/g, (tout, k: string) => (r.sommes.has(k) ? eurosCourt(r.sommes.get(k)) : tout)), brut = (t: string | null | undefined) => (t ? r.bruts?.get(t.replace(/[[\]\s]/g, "")) ?? t.trim() : null);
  const gestes: Geste[] = [], doutes = l.a_preciser.map((d) => phrase(d.trim())).filter(Boolean).slice(0, 6), somme = (t: string | null) => (t ? r.sommes.get(t.replace(/[[\]\s€]|ht|ttc/gi, "")) ?? null : null), d = (t: string | null) => (t && DATE.test(t) ? t : null);
  for (const x of l.gestes.slice(0, 30)) {
    const chantier = brut(x.chantier), numero = brut(x.numero), num = chantier?.match(/^\S+/)?.[0], aff = num ? r.chantiers.get(num) ?? null : null, f = x.facture ? r.factures.get(x.facture.trim()) : undefined, p = x.piece ? r.pieces.get(x.piece.trim()) : undefined, qui = x.personne ? r.personnes.get(x.personne.trim()) : undefined, texte = (x.texte ? phrase(x.texte.trim()).slice(0, 500) : "") || null, ht = somme(x.montant_ht), ttc = somme(x.montant_ttc);
    if (chantier && !aff) { doutes.push(`Quel est le chantier « ${chantier} » ?`); continue; }
    if (["facture_emise", "paiement_recu", "relance"].includes(x.geste) && !f) { doutes.push("De quelle facture parlez-vous ?"); continue; }
    if (["bon_a_payer", "demander_accord", "bloquer", "payee"].includes(x.geste) && !p) { doutes.push(`Quelle facture de fournisseur${x.fournisseur ? ` (${x.fournisseur})` : ""} ?`); continue; }
    if (x.geste === "preparer_facture") { if (!aff) { doutes.push("Une facture pour quel chantier ?"); continue; } gestes.push({ geste: "facture_preparer", affaire_id: aff, nature: x.nature ?? "acompte", ...(x.pourcentage ? { pourcentage: x.pourcentage } : {}), ...(x.nature === "libre" ? { texte, ht } : {}), devis: x.nature !== "libre" }); }
    else if (x.geste === "facture_emise") { if (!numero) { doutes.push("Quel est le numéro de cette facture ?"); continue; } gestes.push({ geste: "facture_emise", id: f!.id, numero, ...(d(x.date) ? { le: d(x.date) } : {}) }); }
    else if (x.geste === "paiement_recu") gestes.push({ geste: "reglement", id: f!.id, ...(ttc ?? ht ? { montant: ttc ?? ht } : {}), ...(d(x.date) ? { le: d(x.date) } : {}), mode: x.mode ?? "virement" });
    else if (x.geste === "relance") gestes.push({ geste: "relance", id: f!.id, moyen: x.moyen ?? "telephone", ...(d(x.date) ? { promis_le: d(x.date) } : {}), texte });
    else if (x.geste === "bon_de_commande_client") { if (!aff || !numero) { doutes.push("Quel bon de commande, pour quel chantier ?"); continue; } gestes.push({ geste: "bon_client", affaire_id: aff, numero, ...(d(x.date) ? { le: d(x.date) } : {}) }); }
    else if (x.geste === "piece_fournisseur") {
      if (!x.fournisseur) { doutes.push("De quel fournisseur ?"); continue; } const g = x.genre ?? "facture"; if (g === "facture" && ht === null && ttc === null) { doutes.push(`Quel est le montant de la facture de ${x.fournisseur} ?`); continue; }
      // Une facture demande HT et TTC : quand un seul est dit, la TVA de 20 % est comptée et l'écran le signale.
      const seul = (g === "facture" || g === "avoir") && (ht === null) !== (ttc === null), h = ht ?? (ttc !== null && seul ? Math.round((ttc / 1.2) * 100) / 100 : null), t = ttc ?? (ht !== null && seul ? Math.round(ht * 120) / 100 : null);
      gestes.push({ geste: "piece_deposer", genre: g, fournisseur: x.fournisseur, numero, le: d(x.date), echeance: d(x.echeance), ht: h, ttc: t, objet: texte, chantiers: aff ? [{ id: aff }] : [], ...(seul ? { suppose_tva: true } : {}) });
    } else if (x.geste === "bon_a_payer") gestes.push({ geste: "bon_a_payer", id: p!.id, texte });
    else if (x.geste === "demander_accord") gestes.push({ geste: "accord_demander", id: p!.id, ...(qui ? { a: [qui] } : {}), texte });
    else if (x.geste === "bloquer") { if (!texte) { doutes.push(`Pourquoi bloquer la facture de ${p!.fournisseur.nom} ?`); continue; } gestes.push({ geste: "piece_litige", id: p!.id, texte }); }
    else if (x.geste === "payee") gestes.push({ geste: "piece_payee", id: p!.id, ...(d(x.date) ? { le: d(x.date) } : {}), ...(x.mode ? { mode: x.mode } : {}) });
    else if (x.geste === "demander_papier") { if (!qui || !texte) { doutes.push("À qui demander, et quel papier ?"); continue; } gestes.push({ geste: "manque_demander", a: qui, texte, fournisseur: x.fournisseur, montant: ttc ?? ht, affaire_id: aff, achat_le: d(x.date) }); }
    else gestes.push({ geste: "lot_creer", ...(d(x.date) ? { prevu_le: d(x.date) } : {}) });
  }
  return { gestes, doutes: [...new Set(doutes)].slice(0, 6) };
}
/** Une facture se prépare sur le devis signé du chantier : s'il y en a plusieurs, on prend celui que la base propose, sinon on demande. */
export function rattacherDevis(g: Geste, a: { cle: string; affaire: { id: string }; devis: { id: string } | null; nature: string; demande_id: string | null }[], devis: { id: string; affaire: { id: string } }[]): Geste | null {
  if (g["devis"] !== true) { const { devis: _, ...r } = g; return r as Geste; } const { devis: _, ...r } = g, p = a.filter((x) => x.affaire.id === g["affaire_id"] && x.devis), n = p.find((x) => x.nature === g["nature"]) ?? (p.length === 1 ? p[0] : undefined), d = devis.filter((x) => x.affaire.id === g["affaire_id"]);
  if (n?.demande_id) return { ...r, demande_id: n.demande_id } as Geste; const id = n?.devis?.id ?? (d.length === 1 ? d[0]!.id : null); return id ? ({ ...r, devis_id: id } as Geste) : null;
}
