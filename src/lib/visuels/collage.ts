/**
 * Des lignes collées depuis un mail ou un tableur : « Panneau A 2400x1200 x2 mat ». Rien n'est deviné :
 * une ligne dont on n'est pas sûr est montrée avec la raison, et n'est pas ajoutée.
 */
import { format } from "./regles";

export type LigneComprise = { nom: string; largeur_mm: number; hauteur_mm: number; exemplaires: number; matiere: string; finition: string };
export type Lecture = { texte: string; ligne: LigneComprise | null; raison: string };

const NOMBRE = "\\d+(?:[.,]\\d+)?";
const UNITE = "(mm|cm|m)(?![a-zà-ü0-9²])";
const FOIS = "\\s*(?:x|×|\\*|par)\\s*";
const FINITIONS = ["mat", "matte", "brillant", "brillante", "satin", "satiné", "satinée", "velours", "soft touch", "laminé", "lamination", "vernis", "anti-uv", "anti-rayures", "recto verso", "recto-verso", "recto"];
const MATIERES = ["pvc", "forex", "dibond", "bâche", "bache", "adhésif", "adhesif", "vinyle", "vinyl", "akilux", "carton", "plexi", "plexiglas", "pmma", "mdf", "contreplaqué", "medium", "médium", "tissu", "toile", "papier", "mesh", "komacel", "komadur", "alu", "aluminium", "bois", "kakemono", "dos bleu"];

const valeur = (s: string) => Number(s.replace(",", "."));
const FACTEUR: Record<string, number> = { mm: 1, cm: 10, m: 1000 };

/** Deux cotes et leurs unités éventuelles en millimètres, ou la raison du doute. */
export function enMillimetres(a: string, ua: string | undefined, b: string, ub: string | undefined): [number, number] | string {
  const x = valeur(a), y = valeur(b);
  const unite = (ub ?? ua)?.toLowerCase();
  let f: [number, number];
  if (unite) f = [FACTEUR[ua?.toLowerCase() ?? unite]!, FACTEUR[ub?.toLowerCase() ?? unite]!];
  // Sans unité : des millimètres entiers évidents (2400×1200), ou des mètres à virgule (2,40 × 1,20).
  else if (Number.isInteger(x) && Number.isInteger(y) && Math.max(x, y) >= 1000 && Math.min(x, y) >= 50) f = [1, 1];
  else if (/[.,]\d/.test(a) && /[.,]\d/.test(b) && x < 20 && y < 20) f = [1000, 1000];
  else return "Unité à préciser : écrivez mm, cm ou m";
  const r: [number, number] = [Math.round(x * f[0]), Math.round(y * f[1])];
  return r.every((n) => n >= 1 && n <= 100000) ? r : "Dimension impossible";
}

const DIMENSIONS = [
  // L2400 H1200, L 240 cm x H 120 cm
  new RegExp(`\\bL(?:argeur)?\\s*[:=]?\\s*(${NOMBRE})\\s*(?:${UNITE})?\\s*[x×*,;/-]?\\s*\\bH(?:aut(?:eur)?)?\\s*[:=]?\\s*(${NOMBRE})\\s*(?:${UNITE})?`, "i"),
  // 2400x1200, 2400*1200 mm, 2,40 x 1,20 m
  new RegExp(`(?<![\\d.,])(${NOMBRE})\\s*(?:${UNITE})?${FOIS}(${NOMBRE})\\s*(?:${UNITE})?`, "i"),
];

const MOT_EXEMPLAIRES = "(?:ex\\b\\.?|exemplaires?\\b|exs?\\b\\.?|unités?\\b|pièces?\\b|pcs?\\b)";

const QUANTITES = [
  new RegExp(`(?<![\\d.,a-z])(?:x|×)\\s*(\\d{1,3})(?![\\d.,]|\\s*(?:mm|cm|m)\\b|\\s*${MOT_EXEMPLAIRES})`, "i"),
  /(?<![\d.,a-z])(\d{1,3})\s*(?:x|×)(?![a-z\d])/i,
  /\b(?:qté|qte|quantité|quantite)\s*[:=]?\s*(\d{1,3})\b/i,
  new RegExp(`(?:(?<![a-z\\d])(?:x|×)\\s*|\\b)(\\d{1,3})\\s*${MOT_EXEMPLAIRES}`, "i"),
];

/**
 * « 2400 x 1200 x 19 » : un troisième nombre écrit comme les deux premiers, sans unité entre eux, est le plus
 * souvent une épaisseur. « 2400x1200 x2 » s'écrit autrement, et « 12 x 12 cm x 50 » a une unité avant.
 */
function troisiemeNombre(trouve: RegExpExecArray, suite: string) {
  const [tout, a, ua, b, ub] = trouve;
  if (ua || ub) return null;
  const serre = (s: string) => s.toLowerCase().replace(/×/g, "x").replace(/\s+/g, " ");
  const liaison = serre(tout.trimEnd().slice(a!.length, tout.trimEnd().length - b!.length));
  const t = /^(\s*(?:x|×|\*|par)\s*)(\d{1,3}(?:[.,]\d+)?)(?!\d|[.,]\d)/i.exec(suite);
  if (!t || serre(t[1]!) !== liaison) return null;
  return new RegExp(`^\\s*${MOT_EXEMPLAIRES}`, "i").test(suite.slice(t[0].length)) ? null : t[2]!;
}

function extraireMots(reste: string, liste: string[]): [string[], string] {
  const trouves: string[] = [];
  for (const m of [...liste].sort((a, b) => b.length - a.length)) {
    const r = new RegExp(`(?<![\\p{L}\\d])${m}(?![\\p{L}\\d])`, "iu");
    const t = r.exec(reste);
    if (t) { trouves.push(t[0]); reste = reste.slice(0, t.index) + " " + reste.slice(t.index + t[0].length); }
  }
  return [trouves, reste];
}

const propre = (s: string) => s.replace(/[\t;|]+/g, " ").replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").replace(/^[\s\-–—:,.•*]+|[\s\-–—:,.]+$/g, "").trim();

export function lireLigne(texteBrut: string): Lecture {
  const texte = texteBrut.trim();
  const doute = (raison: string): Lecture => ({ texte, ligne: null, raison });
  // Colonnes d'un tableur : « Nom ⇥ 2400 ⇥ 1200 ⇥ 2 ⇥ PVC ».
  const cellules = texte.split("\t").map((c) => c.trim());
  let source = texte, qteColonne: number | null = null;
  if (cellules.length >= 3 && !DIMENSIONS.some((r) => r.test(texte))) {
    const nu = new RegExp(`^(${NOMBRE})\\s*(${UNITE.replace("(?![a-zà-ü0-9²])", "")})?$`, "i");
    const i = cellules.findIndex((c, k) => nu.test(c) && nu.test(cellules[k + 1] ?? ""));
    if (i >= 0) {
      const apres = cellules[i + 2];
      if (apres && /^\d{1,3}$/.test(apres)) { qteColonne = Number(apres); cellules.splice(i + 2, 1); }
      cellules.splice(i, 2, `${cellules[i]} x ${cellules[i + 1]}`);
      source = cellules.join("\t");
    }
  }
  let reste = source.replace(/^\s*(?:[-•*]|\d{1,2}[.)])\s+/, "");
  // L'épaisseur est une matière, pas une cote.
  const epaisseurs: string[] = [];
  reste = reste.replace(/(?<![\p{L}\d])(?:ép\.?|ep\.?|épaisseur|epaisseur)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?/giu, (_, e: string) => { epaisseurs.push(`ép. ${e} mm`); return " "; });
  let trouve: RegExpExecArray | null = null;
  for (const r of DIMENSIONS) { trouve = r.exec(reste); if (trouve) break; }
  if (!trouve) return doute("Aucune dimension « largeur × hauteur » reconnue");
  const dims = enMillimetres(trouve[1]!, trouve[2], trouve[3]!, trouve[4]);
  if (typeof dims === "string") return doute(dims);
  const troisieme = troisiemeNombre(trouve, reste.slice(trouve.index + trouve[0].trimEnd().length));
  if (troisieme) return doute(`Épaisseur ou quantité ? Écrivez « ép. ${troisieme} mm » ou « ${troisieme} ex ».`);
  reste = reste.slice(0, trouve.index) + "\t" + reste.slice(trouve.index + trouve[0].trimEnd().length);
  // « 2400x1200x3 » collé : une troisième cote, ou une épaisseur ; « 2400x1200 x2 » avec une espace : une quantité.
  const colle = reste.split("\t")[1] ?? "";
  const dit = new RegExp(`^(?:x|×)\\s*\\d{1,3}\\s*${MOT_EXEMPLAIRES}`, "i").test(colle);
  if (DIMENSIONS.some((r) => r.test(reste)) || (!dit && /^(?:x|×|\*)\s*\d/i.test(colle))) return doute("Plusieurs dimensions sur la même ligne");
  let exemplaires = qteColonne ?? 1, vues = qteColonne === null ? 0 : 1;
  for (const r of QUANTITES) {
    const t = r.exec(reste);
    if (t) { exemplaires = Number(t[1]); vues++; reste = reste.slice(0, t.index) + " " + reste.slice(t.index + t[0].length); }
  }
  if (vues > 1) return doute("Deux quantités différentes sur la même ligne");
  if (exemplaires < 1) return doute("Quantité nulle");
  const [finitions, r1] = extraireMots(reste, FINITIONS);
  const [matieres, r2] = extraireMots(r1, MATIERES);
  reste = r2;
  // Un nombre isolé qui reste (pas un repère collé à un mot) n'est pas compris.
  const isole = /(?<![\p{L}\d#°.-])\d+(?:[.,]\d+)?\s*(?:mm|cm)?(?![\p{L}\d])/u.exec(propre(reste).replace(/^(.*?\b(?:n°|no|stand|hall|zone|salle|niveau|lot|face|visuel|panneau|mur|totem|kakémono)\s*)\d+/iu, "$1"));
  if (isole) return doute(`Le nombre « ${isole[0].trim()} » n’est pas compris`);
  const morceaux = reste.split(/[\t;|]|,(?!\d)/).map(propre).filter(Boolean);
  // « Bâche 3,20 x 2,00 m » : quand il ne reste que la matière, elle sert de nom.
  const nom = (morceaux[0] ?? matieres.join(" ")).slice(0, 200);
  if (!nom) return doute("Aucun nom pour ce visuel");
  const autres = morceaux.slice(1).join(", ");
  return {
    texte, raison: "",
    ligne: {
      nom, largeur_mm: dims[0], hauteur_mm: dims[1], exemplaires,
      matiere: [...matieres, ...epaisseurs].join(", ").slice(0, 200),
      finition: [...finitions, autres].filter(Boolean).join(", ").slice(0, 200),
    },
  };
}

export const lireCollage = (texte: string) => texte.split(/\r?\n/).filter((l) => l.trim()).slice(0, 200).map(lireLigne);
export const resumeLigne = (l: LigneComprise) =>
  `${l.nom}, ${format(l)}, ${l.exemplaires} ex.${l.matiere ? `, ${l.matiere}` : ""}${l.finition ? `, ${l.finition}` : ""}`;

/** La dimension écrite sur une pièce (« 2400 × 1200 × 240 mm ») : proposée, toujours « à vérifier ». */
export function dimensionsPiece(texte: string | null | undefined): { largeur_mm: number; hauteur_mm: number } | null {
  if (!texte) return null;
  const t = new RegExp(`(${NOMBRE})\\s*(?:${UNITE})?${FOIS}(${NOMBRE})\\s*(?:${UNITE})?(?:${FOIS}${NOMBRE}\\s*(?:${UNITE})?)?`, "i").exec(texte);
  if (!t) return null;
  const unite = t[5] ?? t[4] ?? t[2];
  const d = enMillimetres(t[1]!, t[2] ?? unite, t[3]!, t[4] ?? unite);
  return typeof d === "string" ? null : { largeur_mm: d[0], hauteur_mm: d[1] };
}
