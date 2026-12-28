import { mentionComplete } from "./separes";
import { codeAffaireDuNumero } from "./numero";
import { ligneInterlocuteur } from "./entete-verrou";
import { mentionTvaZero as mentionTvaZeroDevis } from "./tva";
/**
 * PDF client d'un devis Staffing (format Set Up Paris), construit uniquement depuis devis_lire_client :
 * aucune heure, taux, coût, prix d'achat, coefficient, marge, ligne interne ni note de Claude n'y figure.
 * Module pur (navigateur et serveur) : les images sont passées en octets.
 */
import { prixLignes } from "./calcul";
import { retirerMontants } from "./fournitures-equipe";
import { enfants as enfantsArbre, trierRacines, sansNumeroSaisi, ordreArbre } from "./arbre";
import { jsPDF } from "jspdf";
import autoTable, { type RowInput } from "jspdf-autotable";

export type NiveauPdf = "detaille" | "synthetique";
export type LigneClient = {
  id: string; parent_id: string | null; type: string; ordre: number; libelle: string | null; quantite: number | null;
  descriptif_client: string | null; longueur_mm: number | null; largeur_mm: number | null; hauteur_mm: number | null;
  finition: string | null; texte: string | null; option_incluse?: boolean | null; montant: number | null; sous_total: number | null;
};
export type DevisClient = {
  id?: string; numero: string; numero_progbat?: string | null; version?: number; statut_redaction?: string; libelle: string | null; date_devis: string | null;
  validite_jours: number | null; date_validite?: string | null;
  societe?: { raison_sociale?: string | null; marque?: string | null; adresse?: string | null; code_postal?: string | null; ville?: string | null; siret?: string | null; email?: string | null } | null;
  client: { nom: string; adresse: string | null; code_postal: string | null; ville: string | null; pays?: string | null; siret?: string | null; tva_intracom?: string | null } | null;
  client_final: string | null; contact: { nom: string; email: string | null } | null;
  dates: Record<string, string | null> | null; lignes: LigneClient[];
  photos: { ligne_id: string; storage_path: string; thumb_path: string | null; legende: string | null; mime: string | null }[];
  total_ht: number; remise?: number; net_ht?: number; tva: number; tva_pct: number; ttc: number; options_ht?: number;
  /** Motif de TVA non applicable (tva_pct = 0), saisi sur le devis. */
  motif_tva?: string | null; motif_tva_texte?: string | null;
  /** Devis séparé (avenant, option, lot) : mention sous le numéro. Absent pour un devis principal. */
  separe?: { type: string; intitule: string | null; reference_numero: string | null } | null;
  /** Champs du modèle ProGBat, affichés seulement s'ils sont fournis par le lecteur client. */
  chantier?: { adresse?: string | null; travaux?: string | null; debut?: string | null; duree_jours?: number | null } | null;
  signataire?: { nom: string; email: string | null; telephone?: string | null } | null;
  /** Chargé d'affaires : nom + e-mail @setup.paris seulement. */
  interlocuteur?: { nom: string | null; email: string | null } | null;
  mentions_legales?: { forme?: string | null; capital?: string | null; telephone?: string | null; email?: string | null; ape?: string | null; tva?: string | null; iban?: string | null; bic?: string | null } | null;
  /** Encadré de mentions (paramètres entreprise), une ligne par mention ; défaut MENTIONS_MODELE. */
  mentions_devis?: string | null;
  cgv?: string | null;
  joindre_cgv?: boolean | null;
  cgv_date_effet?: string | null;
  logo_storage_path?: string | null;
  reglement?: { mode?: string | null; acompte_pct?: number | null; delai_jours?: number | null } | null;
};
export type ImagePdf = { bytes: Uint8Array; format: "JPEG" | "PNG" };

export const TYPE_RACINE: Record<string, string> = {
  zone: "Zone", chapitre_suivi: "Suivi et plans", chapitre_pose: "Pose", chapitre_depose: "Dépose", option: "Option", objet: "Objet",
};
const DATES: [string, string][] = [
  ["date_visite_technique", "Visite technique"], ["date_montage", "Montage"], ["date_evenement_debut", "Événement du"],
  ["date_evenement_fin", "Événement au"], ["date_demontage", "Démontage"],
];

/** Montant français sans espace insécable (non pris en charge par les polices PDF standard). */
export function eurPdf(v: number | null | undefined) {
  const n = Math.round(Number(v ?? 0) * 100) / 100;
  const [e, d] = Math.abs(n).toFixed(2).split(".");
  return `${n < 0 ? "-" : ""}${e.replace(/\B(?=(\d{3})+(?!\d))/g, " ")},${d} €`;
}
/** Montant hors taxes rappelé en clair (« 15 453,62 € HT »). */
export const eurHt = (v: number | null | undefined) => `${eurPdf(v)} HT`;
export const datePdf = (s: string | null | undefined) => {
  if (!s) return "";
  const [y, m, d] = s.slice(0, 10).split("-");
  return d && m && y ? `${d}/${m}/${y}` : s;
};

const PAYS_CLIENT_SURCHARGE: Record<string, string> = { KR: "Republic of Korea" };
/** Pays imprimé dans le PDF client : les codes ISO sont traduits en anglais, les textes libres sont conservés. */
export function libellePaysClient(pays: string | null | undefined): string {
  const brut = (pays ?? "").trim();
  if (!brut || brut.toUpperCase() === "FR") return "France";
  if (!/^[A-Za-z]{2}$/.test(brut)) return brut;
  const code = brut.toUpperCase();
  const surcharge = PAYS_CLIENT_SURCHARGE[code];
  if (surcharge) return surcharge;
  try {
    const libelle = new Intl.DisplayNames(["en"], { type: "region" }).of(code);
    return libelle && libelle !== "Unknown Region" ? libelle : code;
  } catch {
    return code;
  }
}
/** Référence affichée : le numéro porte déjà la version (9484-R2) ou on l'ajoute. */
export const refDevis = (vc: Pick<DevisClient, "numero" | "version">) => /-R\d+$/.test(vc.numero) || !vc.version ? vc.numero : `${vc.numero}-R${vc.version}`;
export const avecFiligrane = (statut?: string) => statut === "brouillon" || statut === "a_valider";
export const nomFichierPdf = (vc: Pick<DevisClient, "numero" | "version">, niveau: NiveauPdf) =>
  `Devis ${refDevis(vc)}${niveau === "synthetique" ? " (synthèse)" : ""}.pdf`.replace(/[\\/:*?"<>|]/g, "-");

const aDims = (t: string) => /dimensions\s*:/i.test(t);
const aFinition = (t: string) => /finition\s*:/i.test(t);
/** Détail d'un objet : dimensions et finition une seule fois (le descriptif du modèle les contient souvent déjà). */
/** Glyphes imprimables par les polices du PDF (Inter/Sora sous-ensemble, Helvetica WinAnsi). */
const GLYPHE_OK = /[\n\r\t\u0020-\u007e\u00a0-\u00ff\u0152\u0153\u0178\u2009\u2013\u2014\u2018-\u201e\u2022\u2026\u202f\u20ac]/;
const GLYPHES_REMPLACES: Record<string, string> = {
  "→": "–", "←": "–", "↔": "–", "⇒": "–", "⇐": "–", "⇔": "–", "➜": "–", "➔": "–", "➝": "–", "⟶": "–", "⟵": "–", "▶": "–", "►": "–",
  "−": "-", "‐": "-", "‑": "-", "‒": "–", "―": "—", "≥": ">=", "≤": "<=", "≠": "<>", "≈": "~", "✓": "oui", "✔": "oui", "✗": "non", "✘": "non",
  "▪": "•", "●": "•", "◦": "•", "‣": "•", "·": "·", "\u2002": " ", "\u2003": " ", "\u200a": " ", "\u2007": " ", "\u200b": "", "\u2060": "", "\ufeff": "",
  "‚": ",", "′": "'", "″": "\"", "ﬁ": "fi", "ﬂ": "fl", "Ω": "ohm", "µ": "µ", "μ": "µ", "∅": "Ø", "⌀": "Ø",
};
/** Remplace à l'impression les glyphes absents des polices (→ devient « – ») plutôt que de les perdre. */
export function textePdf(t: string): string {
  let out = "";
  for (const ch of t) {
    if (GLYPHE_OK.test(ch)) { out += ch; continue; }
    const r = GLYPHES_REMPLACES[ch];
    if (r !== undefined) { out += r; continue; }
    const base = ch.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    out += base && [...base].every((c) => GLYPHE_OK.test(c)) ? base : "?";
  }
  return out;
}
/** Capital social au format français (« 40000.00 € » → « 40 000,00 € ») ; un texte libre est conservé. */
export function capitalFr(c: string): string {
  const m = c.trim().match(/^([\d\s\u00a0\u202f]+(?:[.,]\d{1,2})?)\s*(?:€|eur(?:os?)?)?$/i);
  if (!m?.[1]) return c;
  const v = Number(m[1].replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
  return Number.isFinite(v) ? eurPdf(v) : c;
}

export function detailObjet(l: LigneClient) {
  const desc = (l.descriptif_client ?? "").trim();
  const d = [l.longueur_mm, l.largeur_mm, l.hauteur_mm].filter((x) => x != null && Number(x) > 0).map((x) => String(Number(x)));
  return [!aDims(desc) && d.length ? `${d.join(" × ")} mm` : "", !aFinition(desc) ? (l.finition ?? "").trim() : "", desc].filter(Boolean).join("\n");
}
const enfants = (vc: DevisClient, p: string) => enfantsArbre(vc.lignes, p);
/** Prix de chaque ligne (montant propre + enfants, options non incluses exclues) — calcul partagé prixLignes. */
const cachePrix = new WeakMap<object, Record<string, number>>();
export function prixClient(vc: Pick<DevisClient, "lignes">): Record<string, number> {
  let p = cachePrix.get(vc.lignes);
  if (!p) { const m = new Map(vc.lignes.map((l) => [l.id, Number(l.montant ?? 0)])); p = prixLignes(vc.lignes, (id) => m.get(id) ?? 0); cachePrix.set(vc.lignes, p); }
  return p;
}
/** Montant d'une ligne : sous-total serveur, sinon montant propre + enfants. */
function montantDeIn(vc: DevisClient | null, l: LigneClient): number {
  if (l.sous_total != null) return Number(l.sous_total);
  return vc ? prixClient(vc)[l.id] ?? 0 : Number(l.montant ?? 0);
}
/** Prix d'une option : son montant propre + celui de ses objets (jamais 0 quand seuls les enfants sont chiffrés). */
export const montantOption = (vc: DevisClient, o: LigneClient) => montantDeIn(vc, o);
/** Options non incluses sous une ligne : leur montant est exclu des sous-totaux affichés. */
export function optionsNonIncluses(vc: DevisClient, l: LigneClient): number {
  return enfants(vc, l.id).reduce((s, k) => s + (k.type === "option" ? (k.option_incluse ? 0 : montantOption(vc, k)) : optionsNonIncluses(vc, k)), 0);
}
export const totalAffiche = (vc: DevisClient, l: LigneClient) =>
  Math.round((l.sous_total != null ? Number(l.sous_total) - optionsNonIncluses(vc, l) : montantDeIn(vc, l)) * 100) / 100;
/** Titre client d'un chapitre : jamais le libellé interne. */
export function titreCourt(r: Pick<LigneClient, "type" | "libelle">) {
  const lib = (r.libelle ?? "").trim();
  if (r.type === "zone") return sansNumeroSaisi(lib) || lib || TYPE_RACINE[r.type];
  if (r.type === "objet") return lib || TYPE_RACINE[r.type];
  if (lib && r.type.startsWith("chapitre_")) return lib.split(/\s[–—]\s|\s*\(/)[0].trim() || lib;
  if (r.type === "chapitre_suivi") return "Études et suivi de projet";
  if (r.type === "chapitre_pose") return "Pose et mise en place";
  if (r.type === "chapitre_depose") return "Reprise";
  if (r.type === "option") return lib || "Option";
  return TYPE_RACINE[r.type] ?? (lib || "Chapitre");
}
/** Libellé interne complet (conservé en commentaire dans l'Excel ProGBat). */
export const descriptifChapitre = (r: Pick<LigneClient, "type" | "libelle">) => {
  const lib = (r.libelle ?? "").trim();
  return lib && lib.toLocaleLowerCase("fr") !== titreCourt(r).toLocaleLowerCase("fr") && lib !== TYPE_RACINE[r.type] ? lib : "";
};
/** Descriptif court client d'un chapitre : date, lieu, moyens (lus dans le libellé), en casse normale. */
export function descriptifClientChapitre(vc: Pick<DevisClient, "dates" | "chantier">, r: Pick<LigneClient, "type" | "libelle" | "descriptif_client">) {
  const lib = (r.libelle ?? "").trim();
  const moyens = /\(([^)]+)\)\s*$/.exec(lib)?.[1]?.trim();
  const date = r.type === "chapitre_pose" ? vc.dates?.date_montage : r.type === "chapitre_depose" ? vc.dates?.date_demontage : null;
  const dateLib = /(veille|matin|soir|nuit)[^,()]*\d{2}\/\d{2}\/\d{4}/i.exec(lib)?.[0];
  const dateBrute = /\b\d{2}\/\d{2}\/\d{4}\b/.exec(lib)?.[0];
  const lieu = vc.chantier?.adresse || (r.type === "chapitre_pose"
    ? (/\s–\s([^,()]+)/.exec(lib)?.[1] ?? /\ben ((?:Île|Ile|[A-ZÉÈ])[^,()]*?)(?=\s+le\s+\d|\s*[,(]|$)/.exec(lib)?.[1])?.trim() : undefined);
  const parts = [
    dateLib ? dateLib.charAt(0).toUpperCase() + dateLib.slice(1) : date ? `Le ${datePdf(date)}` : dateBrute ? `Le ${dateBrute}` : "",
    lieu && r.type !== "chapitre_suivi" ? `Lieu : ${lieu}` : "",
    moyens ? `Moyens : ${moyens}` : "",
    (r.descriptif_client ?? "").trim(),
  ].filter(Boolean);
  // À défaut d'éléments repérés, un libellé court et lisible sert de descriptif (casse d'origine).
  if (!parts.length && lib && lib.length <= 90 && !/\(/.test(lib) && lib.toLocaleLowerCase("fr") !== titreCourt(r).toLocaleLowerCase("fr") && lib !== TYPE_RACINE[r.type]) parts.push(lib);
  return parts.join("\n");
}
/** Nom propre du chantier : sans préfixe interne « 9500_ », soulignés remplacés. */
export function nomPropreChantier(libelle: string | null | undefined) {
  return (libelle ?? "").replace(/^\s*\d{4,5}\s*[_\-–:]\s*/, "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
}
/** Numéro d'affaire seul, sans rang ni révision : « 9612 » pour 9612-02-R1. */
export const codeChantier = (numero: string) => codeAffaireDuNumero(numero);

export type LigneTableau = { n: string; designation: string; detail?: string; unite: string; qte: string; pu: string; total: string; style: "objet" | "commentaire" | "sous" | "forfait"; ligneId?: string };

/** Lignes du tableau sous une racine (zone ou chapitre), numérotées N.1, N.1.1… — options exclues (section dédiée). */
export function lignesTableau(vc: DevisClient, racine: LigneClient, niveau: NiveauPdf, prefixe = "") {
  const rows: LigneTableau[] = [];
  const walk = (p: string, pre: string) => {
    let k = 0;
    for (const l of enfants(vc, p)) {
      if (l.type === "option" && !l.option_incluse) continue;
      if (l.type === "commentaire") { if (l.texte?.trim()) rows.push({ n: "", designation: l.texte.trim(), unite: "", qte: "", pu: "", total: "", style: "commentaire" }); continue; }
      k += 1; const n = pre ? `${pre}.${k}` : String(k);
      const q = Number(l.quantite ?? 1) || 1;
      const total = totalAffiche(vc, l);
      const objet = l.type === "objet", incl = l.type === "option";
      const prix = niveau === "detaille";
      rows.push({
        n, designation: l.type === "zone" ? titreCourt(l) : l.libelle ?? (incl ? "Option" : ""), ligneId: l.id,
        detail: prix ? (objet ? detailObjet(l) : (l.descriptif_client ?? "").trim()) : "",
        unite: objet ? "u" : l.type === "zone" ? "" : "ens", qte: l.type === "zone" ? "" : String(objet ? q : 1),
        pu: prix && l.type !== "zone" ? eurPdf(objet ? total / q : total) : "", total: prix || l.type === "zone" ? eurPdf(total) : "",
        style: objet ? "objet" : incl ? "forfait" : "sous",
      });
      walk(l.id, n);
    }
  };
  walk(racine.id, prefixe);
  return rows;
}

/** Option incluse placée hors zone : une ligne forfait (désignation, ens, 1, prix), jamais un intertitre de zone vide. */
export function ligneOptionRacine(vc: DevisClient, r: LigneClient, niveau: NiveauPdf, n: string): LigneTableau {
  const total = totalAffiche(vc, r), prix = niveau === "detaille";
  return { n, designation: r.libelle?.trim() || "Option", ligneId: r.id, detail: prix ? (r.descriptif_client ?? "").trim() : "",
    unite: "ens", qte: "1", pu: prix ? eurPdf(total) : "", total: eurPdf(total), style: "forfait" };
}

/** Toutes les options (racine ou dans une zone), avec leur zone de rattachement. */
export function optionsDevis(vc: DevisClient) {
  const parent = (l: LigneClient) => vc.lignes.find((x) => x.id === l.parent_id);
  return ordreArbre(vc.lignes).filter((l) => l.type === "option" && !l.option_incluse).map((o) => {
    let z = parent(o); while (z && z.parent_id) z = parent(z);
    return { ligne: o, zone: z ? titreCourt(z) : null, montant: montantOption(vc, o), incluse: !!o.option_incluse };
  });
}

/** Fiche client incomplète : champs exigés par ProGBat et par le bloc client du PDF (avertissement, non bloquant). */
export function champsClientManquants(c: DevisClient["client"]) {
  if (!c) return ["client"];
  return ([["adresse", c.adresse], ["code postal", c.code_postal], ["ville", c.ville], ["SIRET", c.siret], ["TVA intracommunautaire", c.tva_intracom]] as const).filter(([, v]) => !String(v ?? "").trim()).map(([k]) => k);
}

export const MENTIONS_MODELE = [
  "Ce devis est établi sur les informations disponibles à ce jour et ne constitue pas une offre forfaitaire. Toute modification ou ajout entraînera un coût additionnel.",
  "• L'éclairage n'est pas inclus.",
  "• Le décor n'est pas classé résistant au feu.",
  "• Les options ne sont pas comprises dans le total.",
];
export const CONDITIONS_REGLEMENT = [
  "En cas de retard de paiement, des pénalités sont exigibles au taux de trois fois le taux d'intérêt légal, ainsi qu'une indemnité forfaitaire de 40 € pour frais de recouvrement (art. L441-10 du Code de commerce).",
];
const nf2 = (v: number) => eurPdf(v).replace(" €", "");

export function reglementDevis(vc: Pick<DevisClient, "ttc" | "reglement">) {
  const pct = Number(vc.reglement?.acompte_pct ?? 50);
  return { pct, acompte: Math.round(Number(vc.ttc) * pct) / 100, mode: vc.reglement?.mode ?? "virement", delai: vc.reglement?.delai_jours ?? 30 };
}

/** Descriptifs : 8,4 pt, gris foncé (contraste ≥ 4,5:1 sur fond bleu clair et gris). */
export const TAILLE_DESCRIPTIF = 8.4;
export const LARGEUR_ENTETE_DROITE = 95;
/** Nom du client dans son cadre : taille normale, réduite seulement s'il dépasse deux lignes (jamais sous 8,5 pt). */
export const TAILLES_NOM_CLIENT = [10.5, 9.5, 8.5] as const;
/** Retour à la ligne du nom à la plus grande taille qui tient en deux lignes ; sinon taille minimale, toutes les lignes gardées. */
export function ajusterNomClient(couper: (taille: number) => string[]): { taille: number; lignes: string[] } {
  let dernier = { taille: TAILLES_NOM_CLIENT[0] as number, lignes: [] as string[] };
  for (const taille of TAILLES_NOM_CLIENT) {
    dernier = { taille, lignes: couper(taille) };
    if (dernier.lignes.length <= 2) return dernier;
  }
  return dernier;
}
/** Ligne « nom – e-mail – téléphone » : coupée de préférence entre deux éléments, jamais au milieu d'un e-mail s'il tient seul. */
export function couperElements(elements: string[], sep: string, largeur: number, mesurer: (t: string) => number, couper: (t: string) => string[]): string[] {
  const lignes: string[] = [];
  let cours = "";
  for (const e of elements) {
    const essai = cours ? `${cours}${sep}${e}` : e;
    if (mesurer(essai) <= largeur) { cours = essai; continue; }
    if (cours) lignes.push(cours);
    if (mesurer(e) <= largeur) { cours = e; continue; }
    const morceaux = couper(e); cours = morceaux.pop() ?? ""; lignes.push(...morceaux);
  }
  if (cours) lignes.push(cours);
  return lignes;
}
/** Évite un dernier mot court isolé (« 02/12 ») : le mot précédent descend avec lui. */
export function sansOrphelin(lignes: string[], minCar = 8): string[] {
  if (lignes.length < 2) return lignes;
  const l = [...lignes], der = l[l.length - 1]!.trim(), avant = l[l.length - 2]!.trim();
  if (der.length >= minCar) return l;
  const i = avant.lastIndexOf(" ");
  if (i <= 0) return l;
  l[l.length - 2] = avant.slice(0, i); l[l.length - 1] = `${avant.slice(i + 1)} ${der}`;
  return l;
}
/** Cadre « Pour SET UP » : signataire, sinon interlocuteur Set Up (nom + e-mail pro). */
export function pourSetUp(vc: Pick<DevisClient, "signataire" | "interlocuteur">): string[] {
  if (vc.signataire?.nom?.trim()) return [vc.signataire.nom.trim()];
  const i = vc.interlocuteur;
  return i?.nom?.trim() ? [i.nom.trim(), ...(i.email?.trim() ? [i.email.trim()] : [])] : [];
}
/** Rappel en haut des pages 2 et suivantes. */
export function rappelEntete(vc: Pick<DevisClient, "client">, ref: string, equipe = false): string {
  return [equipe ? `Version équipe · ${ref}` : `Devis n° ${ref}`, vc.client?.nom?.trim()].filter(Boolean).join(" · ");
}

/** Charte SET UP. */
type RGB = [number, number, number];
export const CHARTE = {
  encre: [29, 29, 27] as RGB, bleu: [21, 56, 169] as RGB, bleuVif: [47, 91, 255] as RGB, gris: [92, 96, 104] as RGB, grisTexte: [62, 66, 74] as RGB,
  filet: [221, 225, 230] as RGB, fond: [244, 246, 248] as RGB, bleuClair: [232, 237, 251] as RGB,
  points: [[228, 80, 26], [247, 196, 48], [141, 193, 85], [125, 203, 238]] as RGB[],
};
export type PolicesPdf = { interRegular: string; interBold: string; interItalic: string; soraBold: string };
/** Version équipe : même lecture que le PDF client, sans aucun montant ; la colonne de droite porte les heures. */
export type EquipePdf = { heuresParLigne: Record<string, number>; synthese: [string, string][];
  /** Fournitures par objet (catégorie, désignation, dimensions, fournisseur, unité, quantité) — jamais de prix. */
  fournitures?: { objet: string; hors_total: boolean; lignes: string[][] }[] };
export type OptionsPdf = { polices?: PolicesPdf; logo?: ImagePdf | null; equipe?: EquipePdf };

export function construireDevisPdf(vc: DevisClient, niveau: NiveauPdf, images: Record<string, ImagePdf> = {}, opts: OptionsPdf = {}): ArrayBuffer {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  { // Toute écriture et toute mesure passent par textePdf : aucun glyphe absent de la police n'est perdu.
    const d = doc as any, txt = d.text.bind(doc), split = d.splitTextToSize.bind(doc), larg = d.getTextWidth.bind(doc);
    const san = (t: unknown): any => (typeof t === "string" ? textePdf(t) : Array.isArray(t) ? t.map(san) : t);
    d.text = (t: unknown, ...a: unknown[]) => txt(san(t), ...a);
    d.splitTextToSize = (t: unknown, ...a: unknown[]) => split(san(t), ...a);
    d.getTextWidth = (t: unknown) => larg(san(t));
  }
  const W = 210, M = 15, BAS = 270;
  const C = CHARTE;
  // Polices : Inter (texte) et Sora (titres) si fournies, sinon Helvetica.
  let T = "helvetica", H = "helvetica";
  if (opts.polices) {
    const P = opts.polices;
    doc.addFileToVFS("Inter-Regular.ttf", P.interRegular); doc.addFont("Inter-Regular.ttf", "Inter", "normal");
    doc.addFileToVFS("Inter-Bold.ttf", P.interBold); doc.addFont("Inter-Bold.ttf", "Inter", "bold");
    doc.addFileToVFS("Inter-Italic.ttf", P.interItalic); doc.addFont("Inter-Italic.ttf", "Inter", "italic");
    doc.addFileToVFS("Sora-Bold.ttf", P.soraBold); doc.addFont("Sora-Bold.ttf", "Sora", "bold");
    T = "Inter"; H = "Sora";
  }
  const font = (f: "t" | "tb" | "ti" | "h", size: number, color: RGB = C.encre) => {
    doc.setFont(f === "h" ? H : T, f === "tb" || f === "h" ? "bold" : f === "ti" ? "italic" : "normal"); doc.setFontSize(size); doc.setTextColor(...color);
  };
  const s = vc.societe ?? {}, ml = vc.mentions_legales ?? {};
  const ref = refDevis(vc);
  const validite = vc.date_validite ?? vc.dates?.date_validite ?? null;

  // ── En-tête gauche : logo (ou marque) + émetteur
  let yL = 14;
  if (opts.logo) {
    try { const pr = doc.getImageProperties(opts.logo.bytes); const w = 46, h = Math.min(22, (pr.height / pr.width) * w); doc.addImage(opts.logo.bytes, opts.logo.format, M, yL, (pr.width / pr.height) * h, h, "logo", "FAST"); yL += h + 4; }
    catch { yL += 0; }
  } else {
    font("h", 20); doc.text("SET UP", M, yL + 7);
    C.points.forEach((c, i) => { doc.setFillColor(...c); doc.circle(M + doc.getTextWidth("SET UP") + 3 + i * 3.4, yL + 5.6, 1.2, "F"); });
    font("ti", 8.5, C.gris); doc.text("constructeur d'imaginaire", M, yL + 12); yL += 18;
  }
  font("tb", 8.5); doc.text([s.raison_sociale || "Smart Restructuring", s.marque || "SET UP"].join(" – "), M, yL);
  font("t", 8.5, C.gris);
  const emet = [s.adresse, [s.code_postal, s.ville].filter(Boolean).join(" "), ml.telephone, ml.email].filter(Boolean) as string[];
  const emetL = emet.flatMap((l) => doc.splitTextToSize(l, 78) as string[]);
  doc.text(emetL, M, yL + 4.2); yL += 4.2 + emetL.length * 3.8;

  // ── En-tête droit : devis, chantier, travaux, validité, début, signataire
  const X = W - M;
  font("h", 14, C.bleu); doc.text(opts.equipe ? `Version équipe · ${ref}` : `Devis n° ${ref}`, X, 20, { align: "right" });
  font("t", 9, C.gris); doc.text(`du ${datePdf(vc.date_devis) || "—"}`, X, 25, { align: "right" });
  const debut = vc.chantier?.debut ?? null;
  const mention = mentionComplete(vc.separe);
  const lignesD: [string, string][] = [
    ...(mention ? [["Objet", mention] as [string, string]] : []),
    ["Chantier", `${codeChantier(vc.numero)} ${nomPropreChantier(vc.libelle)}`.trim()],
    ...(vc.chantier?.adresse ? [["Lieu", vc.chantier.adresse] as [string, string]] : []),
    ["Travaux", vc.chantier?.travaux || "Fabrication décor"],
    ["Validité", datePdf(validite) || (vc.validite_jours ? `${vc.validite_jours} jours` : "—")],
    ...(vc.dates?.date_evenement_debut ? [["Événement", `${datePdf(vc.dates.date_evenement_debut)}${vc.dates?.date_evenement_fin && vc.dates.date_evenement_fin !== vc.dates.date_evenement_debut ? ` au ${datePdf(vc.dates.date_evenement_fin)}` : ""}`] as [string, string]] : []),
    ...(debut ? [["Début des travaux", `${datePdf(debut)}${vc.chantier?.duree_jours ? ` · ${vc.chantier.duree_jours} jours` : ""}`] as [string, string]] : []),
  ];
  let yR = 31;
  for (const [k, v] of lignesD) {
    font("t", 8.8); const lv = sansOrphelin(doc.splitTextToSize(v, LARGEUR_ENTETE_DROITE));
    doc.text(lv, X, yR, { align: "right" });
    font("tb", 8.8, C.gris); doc.text(`${k} : `, X - Math.max(...lv.map((x: string) => { font("t", 8.8); return doc.getTextWidth(x); })), yR, { align: "right" });
    yR += lv.length * 4.1;
  }
  if (vc.signataire) { font("tb", 8.8, C.bleu); 
    const ls = couperElements([vc.signataire.nom, vc.signataire.email, vc.signataire.telephone].filter(Boolean).map((x) => textePdf(String(x))), " – ", LARGEUR_ENTETE_DROITE,
      (t) => doc.getTextWidth(t), (t) => doc.splitTextToSize(t, LARGEUR_ENTETE_DROITE) as string[]);
    doc.text(ls, X, yR + 1, { align: "right" }); yR += 5 + (ls.length - 1) * 4.1; }
  const li = ligneInterlocuteur(vc.interlocuteur);
  if (li) { font("t", 8.3, C.gris); const l2 = doc.splitTextToSize(textePdf(li), LARGEUR_ENTETE_DROITE); doc.text(l2, X, yR + 1, { align: "right" }); yR += l2.length * 3.8 + 1; }
  if (vc.numero_progbat && /^D-\d{6}-\d{4}$/.test(vc.numero_progbat)) { font("t", 7.5, C.gris); doc.text(`Réf. ProGBat : ${vc.numero_progbat}`, X, yR + 1, { align: "right" }); yR += 4; }

  // ── Bloc client
  let y = Math.max(yL, yR) + 5;
  const c = vc.client;
  const paysBrut = c?.pays?.trim() ?? "";
  const pays = libellePaysClient(paysBrut);
  const etranger = !!paysBrut && paysBrut.toUpperCase() !== "FR";
  const ville = [c?.code_postal, c?.ville].filter(Boolean).join(" ");
  const cl = [c?.adresse, ville ? ville + (etranger ? "" : ` ${pays}`) : "", etranger ? pays : "",
    c?.tva_intracom ? `T.V.A. : ${c.tva_intracom}` : "", vc.client_final ? `Client final : ${vc.client_final}` : ""].map((x) => (x ?? "").trim()).filter(Boolean) as string[];
  const att = vc.contact?.nom?.trim() ? `À l'attention de ${vc.contact.nom.trim()}` : "";
  const xc = W / 2 + 5, wc = W / 2 - M - 5, wt = wc - 9;
  // Tout le texte du cadre revient à la ligne dans sa largeur utile ; le cadre grandit en hauteur.
  const nomC = ajusterNomClient((t) => { font("h", t); return c?.nom?.trim() ? (doc.splitTextToSize(c.nom.trim(), wt) as string[]) : []; });
  const pasNom = nomC.taille * 0.43, hNom = Math.max(0, nomC.lignes.length - 1) * pasNom;
  font("t", 8.8); const clL = cl.flatMap((l) => doc.splitTextToSize(l, wt) as string[]);
  font("ti", 8.8); const attL = att ? (doc.splitTextToSize(att, wt) as string[]) : [];
  const hc = 11 + hNom + clL.length * 4 + (attL.length ? 1 + attL.length * 4 : 0);
  doc.setFillColor(...C.fond); doc.roundedRect(xc, y, wc, hc, 1.5, 1.5, "F");
  doc.setFillColor(...C.bleu); doc.rect(xc, y, 1.2, hc, "F");
  font("h", nomC.taille); nomC.lignes.forEach((l, i) => doc.text(l, xc + 5, y + 6.5 + i * pasNom));
  font("t", 8.8); clL.forEach((l, i) => doc.text(l, xc + 5, y + 11.5 + hNom + i * 4));
  font("ti", 8.8, C.gris); attL.forEach((l, i) => doc.text(l, xc + 5, y + 11.5 + hNom + clL.length * 4 + 1 + i * 4));
  y += hc + 6;

  // ── Encadré des mentions
  const eq = opts.equipe;
  if (eq) {
    font("h", 10.5, C.bleu); doc.text("Synthèse", M, y); y += 2;
    autoTable(doc, { startY: y, margin: { left: M, right: M }, body: eq.synthese.map(([k, v]) => [{ content: k, styles: { fontStyle: "bold" } }, v]),
      styles: { font: T, fontSize: 8.6, cellPadding: { top: 1.4, bottom: 1.4, left: 2, right: 2 }, textColor: C.encre, lineColor: C.filet, lineWidth: { bottom: 0.15 } },
      columnStyles: { 0: { cellWidth: 60 } } });
    y = (doc as any).lastAutoTable.finalY + 6;
    font("t", 8, C.gris); doc.text("Document interne : lecture du devis objet par objet, sans prix, coûts ni marges. Heures = objet et ses sous-lignes.", M, y); y += 6;
  }
  const mentions = vc.mentions_devis?.trim() ? vc.mentions_devis.trim().split(/\r?\n/).filter(Boolean) : MENTIONS_MODELE;
  if (!eq) {
  font("t", 8); const lm = doc.splitTextToSize(mentions.join("\n"), W - 2 * M - 10);
  const hm = lm.length * 3.6 + 5;
  doc.setDrawColor(...C.filet); doc.setFillColor(255, 255, 255); doc.setLineWidth(0.3); doc.roundedRect(M, y, W - 2 * M, hm, 1.5, 1.5, "S");
  doc.setFillColor(...C.points[1]); doc.rect(M, y + 2, 1, hm - 4, "F");
  font("t", 8, C.gris); doc.text(lm, M + 5, y + 4.6); y += hm + 6;
  }

  // ── Tableau
  const racines = trierRacines(vc.lignes.filter((l) => !l.parent_id && l.type !== "commentaire" && !(l.type === "option" && !l.option_incluse)));
  const comRacine = vc.lignes.filter((l) => !l.parent_id && l.type === "commentaire" && l.texte?.trim()).sort((a, b) => a.ordre - b.ordre);
  const detaille = niveau === "detaille";
  const corps: any[] = [];
  const vide = { content: "" };
  /** Ligne rattachée à la ligne qui la précède (descriptif, vignettes) : jamais séparée d'elle par un saut de page. */
  const rattache = (row: any[]) => Object.assign(row, { att: true });
  const descr = (texte: string) => corps.push(rattache([vide, { content: texte, colSpan: 5, styles: { font: T, fontStyle: "italic", textColor: C.grisTexte, fontSize: TAILLE_DESCRIPTIF, cellPadding: { top: 0.6, bottom: 2.4, left: 3, right: 3 } } }]));
  const vignettes = (ligneId?: string) => {
    if (!detaille || !ligneId) return;
    const ph = vc.photos.filter((p) => p.ligne_id === ligneId && images[p.thumb_path ?? p.storage_path]).slice(0, 3);
    if (ph.length) corps.push(rattache([vide, { content: "", colSpan: 5, styles: { minCellHeight: 30 }, imgs: ph.map((p) => images[p.thumb_path ?? p.storage_path]) }]));
  };
  const ligne = (r: LigneTableau) => {
    if (r.style === "commentaire") { descr(r.designation); return; }
    if (r.style === "sous") {
      const st = { font: H, fontStyle: "bold", textColor: C.encre, fontSize: 8.8, cellPadding: { top: 2.6, bottom: 1.2, left: 2, right: 2 } };
      corps.push(Object.assign([{ content: r.n, styles: { ...st, textColor: C.gris } }, { content: r.designation, colSpan: 4, styles: st }, { content: r.total, styles: { ...st, halign: "right" } }], { ligneId: r.ligneId }));
      if (r.detail) descr(r.detail);
      return;
    }
    const fond = r.style === "objet" || r.style === "forfait" ? { fillColor: C.bleuClair } : {};
    corps.push(Object.assign([{ content: r.n, styles: { ...fond, textColor: C.gris } }, { content: r.designation, styles: { ...fond, fontStyle: "bold" } }, { content: r.unite, styles: fond }, { content: r.qte, styles: fond },
      { content: r.pu, styles: fond }, { content: r.total, styles: { ...fond, fontStyle: "bold" } }], { ligneId: r.ligneId }));
    if (r.detail) descr(r.detail);
    vignettes(r.ligneId);
  };
  /** Chapitre ne contenant que des options : son total affiché = somme de ses options (hors Total HT). */
  const seulementOptions = (r: LigneClient) => totalAffiche(vc, r) === 0 && optionsNonIncluses(vc, r) > 0;
  const suffixeOptions = (r: LigneClient, t: string) => (seulementOptions(r) ? (/option/i.test(t) ? `${t} — non comprises` : `${t} (options, non comprises)`) : t);
  let N = 0;
  for (const r of racines) {
    N += 1; const n = String(N);
    if (!detaille) {
      corps.push(Object.assign([{ content: n }, { content: suffixeOptions(r, titreCourt(r)), styles: { fontStyle: "bold", fillColor: C.bleuClair } }, "ens", "1", "", seulementOptions(r)
        ? { content: eurHt(optionsNonIncluses(vc, r)), styles: { halign: "right", fontStyle: "italic", textColor: C.gris } }
        : { content: eurPdf(totalAffiche(vc, r)), styles: { halign: "right", fontStyle: "bold" } }], { ligneId: r.id }));
      continue;
    }
    const kids = enfants(vc, r.id).filter((k) => k.type !== "commentaire" && !(k.type === "option" && !k.option_incluse));
    const titre = titreCourt(r), total = totalAffiche(vc, r);
    const chap = r.type.startsWith("chapitre_");
    const dchap = chap ? descriptifClientChapitre(vc, r) : "";
    if (r.type === "option") {
      ligne(ligneOptionRacine(vc, r, niveau, n));
      for (const row of lignesTableau(vc, r, niveau, n)) ligne(row);
      continue;
    }
    if (r.type === "objet") {
      const q = Number(r.quantite ?? 1) || 1;
      ligne({ n, designation: r.libelle ?? "", ligneId: r.id, detail: detaille ? detailObjet(r) : "", unite: "u", qte: String(q), pu: detaille ? eurPdf(total / q) : "", total: detaille ? eurPdf(total) : "", style: "objet" });
      for (const row of lignesTableau(vc, r, niveau, n)) ligne(row);
      continue;
    }
    if (chap && kids.length === 0) {
      ligne({ n, designation: titre, ligneId: r.id, unite: "ens", qte: "1", pu: eurPdf(total), total: eurPdf(total), style: "forfait" });
      if (dchap) descr(dchap);
      continue;
    }
    // Intertitre sobre de zone ou de chapitre détaillé
    corps.push(Object.assign([{ content: n, styles: { font: H, fontStyle: "bold", textColor: C.bleu, fontSize: 9.5, cellPadding: { top: 3.5, bottom: 1.5, left: 2, right: 2 }, lineWidth: { bottom: 0.4 }, lineColor: C.bleu } },
      { content: suffixeOptions(r, titre), colSpan: 4, styles: { font: H, fontStyle: "bold", textColor: C.bleu, fontSize: 9.5, cellPadding: { top: 3.5, bottom: 1.5, left: 2, right: 2 }, lineWidth: { bottom: 0.4 }, lineColor: C.bleu } },
      { content: seulementOptions(r) ? eurHt(optionsNonIncluses(vc, r)) : eurPdf(total), styles: { font: H, fontStyle: seulementOptions(r) ? "italic" : "bold", textColor: seulementOptions(r) ? C.gris : C.bleu, fontSize: 8.6, halign: "right", cellPadding: { top: 3.5, bottom: 1.5, left: 2, right: 2 }, lineWidth: { bottom: 0.4 }, lineColor: C.bleu } }], { ligneId: r.id }));
    if (dchap) descr(dchap);
    const forfait = chap ? Number(r.montant ?? 0) : 0;
    let decal = 0;
    if (forfait) { decal = 1; ligne({ n: `${n}.1`, designation: `Forfait ${titre.toLocaleLowerCase("fr")}`, unite: "ens", qte: "1", pu: detaille ? eurPdf(forfait) : "", total: detaille ? eurPdf(forfait) : "", style: "forfait" }); }
    for (const row of lignesTableau(vc, r, niveau, n)) {
      if (decal && row.n) row.n = row.n.replace(new RegExp(`^${n}\\.(\\d+)`), (_m, k) => `${n}.${Number(k) + decal}`);
      ligne(row);
    }
  }
  const tableStyles = { font: T, fontSize: 8.6, cellPadding: { top: 1.8, bottom: 1.8, left: 2, right: 2 }, textColor: C.encre, lineColor: C.filet, lineWidth: { bottom: 0.15 }, valign: "top" as const };
  const colonnes = { 0: { cellWidth: 13 }, 1: { cellWidth: 94 }, 2: { cellWidth: 10, halign: "center" as const }, 3: { cellWidth: 12, halign: "right" as const }, 4: { cellWidth: 24, halign: "right" as const }, 5: { cellWidth: 27, halign: "right" as const } };
  /** Regroupe chaque ligne et ses lignes rattachées : la cellule N° couvre le groupe (rowSpan), qu'autoTable ne coupe pas. */
  const grouper = (rows: any[]) => {
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].att) continue;
      let k = 0; while (rows[i + 1 + k]?.att) k++;
      if (!k) continue;
      const c0 = rows[i][0], cell = c0 && typeof c0 === "object" ? c0 : { content: c0 ?? "" };
      const { lineWidth: _lw, lineColor: _lc, ...st } = (cell.styles ?? {}) as Record<string, unknown>;
      rows[i][0] = { ...cell, rowSpan: k + 1, styles: st };
      for (let j = 1; j <= k; j++) rows[i + j].shift();
      i += k;
    }
    return rows;
  };
  const dessinerImages = (data: any) => {
    const imgs = data.cell?.raw?.imgs as ImagePdf[] | undefined;
    if (!imgs?.length || data.section !== "body") return;
    let x = data.cell.x + 3;
    for (const img of imgs) {
      try { const pr = doc.getImageProperties(img.bytes); const h = 26, w = Math.min(40, (pr.width / pr.height) * h); doc.addImage(img.bytes, img.format, x, data.cell.y + 2, w, (pr.height / pr.width) * w > h ? h : (pr.height / pr.width) * w, undefined, "FAST"); x += w + 3; } catch { /* image illisible : omise */ }
    }
  };
  /** Version équipe : toute cellule de montant est vidée ; la dernière cellule d'une ligne porte ses heures. */
  const heuresTxt = (id?: string) => { const h = id ? eq?.heuresParLigne[id] : 0; return h ? `${h.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/[\u202f\u00a0]/g, " ")} h` : ""; };
  const sansPrix = (rows: any[]) => {
    if (!eq) return rows;
    for (const row of rows) {
      row.forEach((c: any, i: number) => {
        const txt = c && typeof c === "object" ? c.content : c;
        if (typeof txt !== "string") return;
        if (i >= 2 && /€/.test(txt)) { if (c && typeof c === "object") c.content = ""; else row[i] = ""; return; }
        // Désignations, descriptifs et commentaires : un montant tapé dans le texte ne sort pas non plus.
        const net = retirerMontants(txt);
        if (net !== txt) { if (c && typeof c === "object") c.content = net; else row[i] = net; }
      });
      if (row.ligneId && row.length >= 3) { const last = row[row.length - 1]; const h = heuresTxt(row.ligneId); if (last && typeof last === "object") last.content = h; else row[row.length - 1] = h; }
    }
    return rows;
  };
  sansPrix(corps);
  autoTable(doc, {
    startY: y, margin: { left: M, right: M, bottom: 300 - BAS },
    head: [eq ? ["N°", "Désignation", "U", "Qté", "", "Heures"] : ["N°", "Désignation", "U", "Qté", "PU HT", "Total HT"]],
    body: corps.length ? grouper(corps) : [[vide, { content: "Aucune ligne chiffrée", colSpan: 5 }]], rowPageBreak: "avoid",
    styles: tableStyles, headStyles: { fillColor: C.bleu, textColor: [255, 255, 255], font: T, fontStyle: "bold", lineWidth: 0 },
    columnStyles: colonnes, didDrawCell: dessinerImages,
  });
  y = (doc as any).lastAutoTable.finalY + 6;
  const place = (h: number) => { if (y + h > BAS) { doc.addPage(); y = 20; } };

  // ── Options (non comprises dans le total)
  const opts2 = optionsDevis(vc);
  if (opts2.length) {
    place(20); font("h", 10, C.bleu); doc.text(eq ? "Options (non comprises)" : "Options HT (non comprises dans le total)", M, y); y += 2;
    const corpsO: any[] = [];
    const opt = { fillColor: C.fond };
    opts2.forEach((o, i) => {
      const q = Number(o.ligne.quantite ?? 1) > 0 ? Number(o.ligne.quantite) : 1;
      corpsO.push(Object.assign([{ content: `O${i + 1}`, styles: { textColor: C.gris } }, { content: o.ligne.libelle ?? "Option", styles: { fontStyle: "bold" } }, "ens", String(q),
        detaille ? eurPdf(Math.round((o.montant / q) * 100) / 100) : "", { content: eurPdf(o.montant), styles: { fontStyle: "bold" } }], { ligneId: o.ligne.id }));
      if (!detaille) return; // synthétique : la seule ligne d'option avec son total
      const d = (o.ligne.descriptif_client ?? "").trim(); if (d) corpsO.push(rattache([vide, { content: d, colSpan: 5, styles: { fontStyle: "italic", textColor: C.grisTexte, fontSize: TAILLE_DESCRIPTIF } }]));
      // Objets de l'option (n°, désignation, descriptif, U, Qté, PU, Total), marqués « option ».
      for (const r of lignesTableau(vc, o.ligne, niveau, `O${i + 1}`)) {
        if (r.style === "commentaire") { corpsO.push([vide, { content: r.designation, colSpan: 5, styles: { fontStyle: "italic", textColor: C.grisTexte, fontSize: TAILLE_DESCRIPTIF } }]); continue; }
        corpsO.push(Object.assign([{ content: r.n, styles: { ...opt, textColor: C.gris } }, { content: `${r.designation}  · option`, styles: opt }, { content: r.unite, styles: opt }, { content: r.qte, styles: opt }, { content: r.pu, styles: opt }, { content: r.total, styles: opt }], { ligneId: r.ligneId }));
        if (r.detail) corpsO.push(rattache([vide, { content: r.detail, colSpan: 5, styles: { fontStyle: "italic", textColor: C.grisTexte, fontSize: TAILLE_DESCRIPTIF } }]));
      }
    });
    autoTable(doc, { startY: y, margin: { left: M, right: M, bottom: 300 - BAS }, body: grouper(sansPrix(corpsO)), rowPageBreak: "avoid", styles: tableStyles, columnStyles: colonnes });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  // ── Version équipe : fournitures par objet (matériaux, achats, sous-traitance, location), sans prix
  if (eq?.fournitures?.length) {
    place(30); font("h", 10, C.bleu); doc.text("Fournitures par objet", M, y); y += 2;
    const entete = { fillColor: C.bleuClair, fontStyle: "bold" as const };
    const corpsF: any[] = [];
    for (const g of eq.fournitures) {
      corpsF.push([{ content: `${g.objet}${g.hors_total ? "  · option non comprise" : ""}`, colSpan: 6, styles: entete }]);
      for (const l of g.lignes) corpsF.push(l.map((c, i) => (i === 0 ? { content: c, styles: { textColor: C.gris } } : c)));
    }
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, bottom: 300 - BAS }, rowPageBreak: "avoid",
      head: [["Catégorie", "Désignation", "Dimensions", "Fournisseur", "U", "Qté"]], body: corpsF,
      styles: tableStyles, headStyles: { fillColor: C.bleu, textColor: [255, 255, 255], font: T, fontStyle: "bold", lineWidth: 0 },
      columnStyles: { 0: { cellWidth: 26 }, 2: { cellWidth: 34 }, 3: { cellWidth: 26 }, 4: { cellWidth: 14, halign: "center" }, 5: { cellWidth: 14, halign: "right" } },
    });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  if (!eq) {
  // ── Totaux : tableau TVA + encadré
  const remise = Math.abs(Number(vc.remise ?? 0)), net = Number(vc.net_ht ?? vc.total_ht);
  const tvaZero = Number(vc.tva_pct ?? 20) === 0;
  const mentionTvaZero = mentionTvaZeroDevis(vc.motif_tva, vc.motif_tva_texte, vc.client?.tva_intracom);
  if (tvaZero) font("t", 7.6, C.gris);
  const lignesTva: string[] = tvaZero ? doc.splitTextToSize(mentionTvaZero, W - 2 * M) : [];
  // Totaux et récapitulatif des options restent sur la même page : s'ils ne tiennent pas, le bloc entier passe.
  place(52 + (tvaZero ? Math.max(14, 8 + lignesTva.length * 3.3) : 0) + (opts2.length ? 12 + opts2.length * 8 : 0));
  const xT = W - M - 72;
  const ligneTot = (l: string, v: string, fort = false): RowInput => [{ content: l, styles: fort ? { fontStyle: "bold" } : {} }, { content: v, styles: { halign: "right", ...(fort ? { fontStyle: "bold" } : {}) } }];
  autoTable(doc, {
    startY: y, margin: { left: xT, right: M }, tableWidth: 72,
    body: [ligneTot("Total HT", eurPdf(vc.total_ht)), ...(remise >= 0.005 ? [ligneTot("Remise", eurPdf(-remise))] : []), ligneTot("Total net HT", eurPdf(net), true), ...(tvaZero ? [] : [ligneTot(`TVA ${Number(vc.tva_pct)} %`, eurPdf(vc.tva))]),
      [{ content: tvaZero ? "Net à payer" : "Total TTC", styles: { fontStyle: "bold", fillColor: C.bleu, textColor: [255, 255, 255], font: H } }, { content: eurPdf(tvaZero ? net : vc.ttc), styles: { halign: "right", fontStyle: "bold", fillColor: C.bleu, textColor: [255, 255, 255], font: H } }]],
    styles: { ...tableStyles, fontSize: 9, fillColor: C.fond },
  });
  const finTot = (doc as any).lastAutoTable.finalY;
  if (tvaZero) {
    font("t", 7.6, C.gris);
    doc.text(lignesTva, M, finTot + 4);
    y = finTot + 4 + lignesTva.length * 3.3 + 3;
  } else {
    autoTable(doc, {
      startY: y, margin: { left: M, right: W - xT + 8 },
      head: [["% TVA", "Base HT", "Montant TVA"]], body: [[`${Number(vc.tva_pct).toFixed(2).replace(".", ",")} %`, eurPdf(net), eurPdf(vc.tva)]],
      styles: { ...tableStyles, fontSize: 8.6 }, headStyles: { fillColor: C.fond, textColor: C.gris, font: T, fontStyle: "bold" },
      columnStyles: { 1: { halign: "right" }, 2: { halign: "right" } },
    });
    y = Math.max(finTot, (doc as any).lastAutoTable.finalY) + 7;
  }
  // ── Récapitulatif des options (hors Total HT et hors TVA)
  if (opts2.length) {
    place(10 + opts2.length * 6);
    autoTable(doc, {
      startY: y, margin: { left: xT, right: M }, tableWidth: 72,
      head: [[{ content: "Options (non comprises) — montants HT", colSpan: 2 }]],
      body: opts2.map((o, i) => [`O${i + 1}`, { content: eurHt(o.montant), styles: { halign: "right" } }]),
      styles: { ...tableStyles, fontSize: 8.6 }, headStyles: { fillColor: C.fond, textColor: C.gris, font: T, fontStyle: "bold" },
    });
    y = (doc as any).lastAutoTable.finalY + 7;
  }

  // ── Règlement
  const reglement = reglementDevis(vc);
  place(26);
  font("tb", 9); doc.text(`Acompte ${reglement.pct} % à la signature, soit ${eurPdf(reglement.acompte)} TTC`, M, y); y += 4.6;
  font("t", 8.5); doc.text([`Mode de règlement : ${reglement.mode}`, `Délai de règlement : ${reglement.delai} jours`], M, y); y += 8.6;
  font("t", 7.6, C.gris); const lr = doc.splitTextToSize(CONDITIONS_REGLEMENT.join("\n"), W - 2 * M); doc.text(lr, M, y); y += lr.length * 3.3 + 3;
  // Remarques du devis, sans redire l'acompte ni la mention « modification » déjà présents
  const remarques = comRacine.flatMap((x) => x.texte!.split(/\r?\n/)).map((t) => t.trim()).filter((t) => t && !/acompte|modification ou (demande|ajout)/i.test(t));
  if (remarques.length) {
    font("t", 8.2); const lc = doc.splitTextToSize(remarques.join("\n"), W - 2 * M);
    place(lc.length * 3.7 + 3); doc.text(lc, M, y); y += lc.length * 3.7 + 3;
  }

  // ── Signatures
  place(44);
  const bw = (W - 2 * M - 6) / 2;
  doc.setDrawColor(...C.filet); doc.setLineWidth(0.3); doc.roundedRect(M, y, bw, 40, 1.5, 1.5, "S"); doc.roundedRect(M + bw + 6, y, bw, 40, 1.5, 1.5, "S");
  font("h", 9.5); doc.text("Signature du client", M + 4, y + 6.5); doc.text("Pour SET UP", M + bw + 10, y + 6.5);
  font("t", 7.6, C.gris);
  doc.text(doc.splitTextToSize("Bon pour accord — date, mention « lu et approuvé », signature et cachet. Les travaux ne pourront pas débuter sans devis signé ou bon de commande.", bw - 8), M + 4, y + 11.5);
  { const p = pourSetUp(vc); if (p.length) { font("t", 8.5); doc.text(p, M + bw + 10, y + 11.5); } }

  // ── Conditions générales de vente
  if (vc.cgv?.trim()) {
    doc.addPage(); y = 20;
    font("h", 12, C.bleu); doc.text("Conditions générales de vente SET UP", M, y); y += 7;
    font("t", 7.4);
    for (const l of doc.splitTextToSize(vc.cgv.trim(), W - 2 * M)) { if (y > BAS) { doc.addPage(); y = 20; font("t", 7.4); } doc.text(l, M, y); y += 3.3; }
  }

  }

  // ── Pied de page + filigrane
  const pied = [[s.raison_sociale, ml.forme, ml.capital ? `au capital de ${capitalFr(ml.capital)}` : null, ml.telephone ? `Tél. ${ml.telephone}` : null, ml.email].filter(Boolean).join(" · "),
    [ml.ape ? `APE ${ml.ape}` : null, s.siret ? `SIRET ${s.siret}` : null, ml.tva ? `TVA intracom. ${ml.tva}` : null, ml.iban ? `IBAN ${ml.iban}` : null, ml.bic ? `BIC ${ml.bic}` : null].filter(Boolean).join(" · ")].filter(Boolean);
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    if (i > 1) { font("tb", 7.4, C.gris); doc.text(textePdf(rappelEntete(vc, ref, !!eq)), M, 9); }
    doc.setDrawColor(...C.filet); doc.setLineWidth(0.3); doc.line(M, 276, W - M, 276);
    font("t", 6.6, C.gris); doc.text(pied, W / 2, 280, { align: "center" });
    font("tb", 7.4, C.gris); doc.text(ref, M, 290); font("t", 7.4, C.gris); doc.text(`page ${i} / ${n}`, W - M, 290, { align: "right" });
    if (eq) { font("tb", 7.4, C.bleu); doc.text("Version équipe — sans prix", W / 2, 290, { align: "center" }); }
    if (avecFiligrane(vc.statut_redaction)) {
      doc.saveGraphicsState();
      doc.setGState(new (doc as any).GState({ opacity: 0.1 }));
      doc.setFont(H, "bold"); doc.setFontSize(110); doc.setTextColor(...C.points[0]);
      doc.text("PROJET", W / 2, 175, { align: "center", angle: 35 });
      doc.restoreGraphicsState();
    }
  }
  return doc.output("arraybuffer");
}
