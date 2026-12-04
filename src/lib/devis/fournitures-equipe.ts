/**
 * Fournitures de la « version équipe » : ce qu'il faut commander ou réserver pour fabriquer,
 * à partir des matériaux du catalogue ET des lignes « achats spécifiques, sous-traitance, location, forfaits ».
 * Pur (aucune base, aucun prix) : les montants ne sont ni lus ni écrits ici, et tout fragment de prix
 * tapé dans une désignation est retiré à l'export (la base n'est jamais modifiée).
 *
 * Décisions de Gabin (04/12/2026) :
 *  A. un forfait sans clé n'est repris (en « Achat ») que si sa désignation contient un mot de matière ;
 *  B. les lignes « Budget matériaux » sont gardées, sans montant ;
 *  C. le transport est exclu partout, sauf dans les locations.
 */
export type CategorieFourniture = "Matériau" | "Achat" | "Sous-traitance" | "Location";
export const ORDRE_CATEGORIES: CategorieFourniture[] = ["Matériau", "Achat", "Sous-traitance", "Location"];

export type MotifExclusion = "quantite_nulle" | "regularisation" | "sans_designation" | "forfait_financier" | "financier" | "transport" | "forfait_sans_matiere" | "categorie_inconnue";
export const LIBELLE_MOTIF: Record<MotifExclusion, string> = {
  quantite_nulle: "quantité à 0", regularisation: "régularisation négative", sans_designation: "sans désignation",
  forfait_financier: "forfait repas, frais ou transport", financier: "frais, remise ou majoration", transport: "transport",
  forfait_sans_matiere: "forfait sans matière", categorie_inconnue: "catégorie inconnue",
};

/** Minuscules sans accents, pour comparer des désignations saisies à la main. */
const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const NOMBRE = "(?:\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+|\\d+)(?:[.,]\\d+)?";
const DEVISE = "(?:€|£|\\$|eur\\b|euros?\\b)";
/** « 98,65 € », « 20,60 € TTC/ml », « 85 € HT / cube », « dès 22,99 € », « € 40 ». */
const MONTANT = new RegExp(
  `(?:(?:dès|des|à partir de|a partir de|env\\.?|environ|≈|~)\\s*)?${NOMBRE}\\s*${DEVISE}(?:\\s*(?:HT|TTC|H\\.T\\.|T\\.T\\.C\\.))?(?:\\s*\\/\\s*[\\p{L}²³]+)?|[€£$]\\s*${NOMBRE}(?:\\s*\\/\\s*[\\p{L}²³]+)?`, "giu");
const SYMBOLES = /[€£$]/g;
const MOT_PRIX = /\b(prix|tarifs?)\b/i;

/** Mots de liaison restés seuls après le retrait d'un montant (« soit », « à », « × »…). */
const LIAISON = "(?:soit|à|a|au lieu de|x|×|de|pour|par|ou|et|≈|~|environ|env\\.?|estimation)";
const ebarber = (t: string) => {
  let avant = "", s = t.replace(/«\s*(?:à partir de|a partir de|dès|des)?\s*»/gi, "");
  while (s !== avant) { avant = s; s = s.replace(new RegExp(`[\\s,;:]+${LIAISON}\\s*$`, "iu"), "").replace(new RegExp(`^\\s*(?:soit|ou|et)\\s+`, "iu"), ""); }
  return new RegExp(`^\\s*${LIAISON}?\\s*$`, "iu").test(s) ? "" : s;
};
const ranger = (t: string) => t
  .replace(/[ \u00a0\u202f]{2,}/g, " ").replace(/\(\s*[,;:–—-]?\s*\)/g, "").replace(/\(\s*[,;]\s*/g, "(").replace(/\s*[,;]\s*\)/g, ")")
  .replace(/\s+([,;)])/g, "$1").replace(/\(\s+/g, "(").replace(/[ \u00a0\u202f]{2,}/g, " ")
  .replace(/[\s,;:–—«»"(-]+$/u, "").replace(/^[\s,;:–—»")-]+/u, "").trim();

/** Retire les montants d'un texte libre (description, commentaire) sans toucher au reste de la phrase. */
export function retirerMontants(t: string | null | undefined): string {
  if (!t) return "";
  if (!SYMBOLES.test(t) && !/\beur(os?)?\b/i.test(t)) { SYMBOLES.lastIndex = 0; return t; }
  SYMBOLES.lastIndex = 0;
  return t.split(/\r?\n/).map((l) => {
    const sans = l.replace(MONTANT, "").replace(SYMBOLES, "");
    // Texte libre : on ne retouche que les espaces et la ponctuation laissés par le montant retiré.
    return sans === l ? l : sans.replace(/[ \u00a0\u202f]{2,}/g, " ").replace(/\(\s*\)/g, "").replace(/ +([,.)])/g, "$1").replace(/[\s–—-]+$/u, "").replace(/^[\s,;:–—-]+/u, "");
  }).join("\n");
}

/**
 * Désignation d'une fourniture sans aucun fragment de prix : les montants sont retirés, ainsi que les
 * mentions « prix … » / « tarif … » (entre parenthèses ou après un tiret). Ex. :
 *  « Médium M1 10 mm (SM Bois, 98,65 €/panneau 2800 × 2070) » → « Médium M1 10 mm (SM Bois, 2800 × 2070) »
 *  « Moquette rouge (prix à confirmer, 12,70 €/m² dans ProGBat) » → « Moquette rouge (dans ProGBat) »
 *  « Laque (matière) – 15 €/m² » → « Laque (matière) »
 */
export function designationSansPrix(t: string | null | undefined): string {
  const src = (t ?? "").replace(/\s+/g, " ").trim();
  if (!src) return "";
  if (!SYMBOLES.test(src) && !MOT_PRIX.test(src) && !/\beur(os?)?\b/i.test(src)) { SYMBOLES.lastIndex = 0; return src; }
  SYMBOLES.lastIndex = 0;
  const propre = (clause: string) => {
    if (MOT_PRIX.test(clause)) return "";
    const sans = clause.replace(MONTANT, "").replace(SYMBOLES, "");
    return sans === clause ? clause : ebarber(ranger(sans).replace(/\s+(?:soit|à|a|x|×|≈|~)\s*(?=[(),;])/giu, " "));
  };
  // 1. Parenthèses : chaque élément séparé par « , » ou « ; » est traité à part.
  let res = src.replace(/\(([^()]*)\)/g, (_m, dedans: string) => {
    const gardes = dedans.split(/[,;]\s+/).map((c) => ranger(propre(c))).filter(Boolean);
    return gardes.length ? `(${gardes.join(", ")})` : "";
  });
  // 2. Hors parenthèses : segments séparés par un tiret entouré d'espaces.
  res = res.split(/\s+[–—-]\s+/).map((s) => ranger(propre(s))).filter(Boolean).join(" – ");
  return ranger(res.replace(SYMBOLES, ""));
}

/** Clés de forfait purement financières ou de transport : jamais dans la liste des équipes. */
export const FORFAITS_EXCLUS = ["repas", "frais_horaire", "coursier_22m3", "semi_remorque"] as const;

const FINANCIER = /\b(regul\w*|regule|remise(?!\s+en\b)|majoration|provision|ajustement|arrondi|coefficient|surcout|frais|repas|per diem|deplacements?|hebergement|hotel|nuitees?|peages?|parking|gestion|assurance|acompte)\b/;
/** Plus-value / moins-value : écart de prix quand c'est un forfait ; en achat ou sous-traitance, la ligne nomme ce qu'il faut fournir. */
const ECART_PRIX = /\b(moins[- ]value|plus[- ]value)\b/;
const TRANSPORT = /\b(transports?|livraisons?|coursiers?|camions?|semi|semis|semies|semi-remorques?|porteurs?|chauffeurs?|utilitaires?|fret|messagerie|port|expedition|affretement)\b/;
const HEURES = /\b(heures?|main[- ]d'?oeuvre|vacations?)\b/;
/** Mots de matière (décision A). Comparés sans accents, en mots entiers. */
export const MOTS_MATIERE = [
  "materiau", "materiaux", "matiere", "matieres", "fourniture", "fournitures", "consommable", "consommables",
  "bois", "medium", "mdf", "contreplaque", "cp", "panneau", "panneaux", "tasseau", "tasseaux", "placage", "stratifie", "melamine", "agglomere", "osb", "liege",
  "moquette", "pvc", "lino", "toile", "toiles", "textile", "tissu", "tissus", "mousse", "velours", "coton",
  "peinture", "peintures", "laque", "vernis", "appret", "enduit", "enduits", "papier peint", "vinyle", "vinyles", "film", "films", "adhesif", "adhesifs",
  "plexi", "plexiglas", "pmma", "polycarbonate", "verre", "miroir", "dibond", "forex", "carton", "polystyrene",
  "acier", "alu", "aluminium", "laiton", "inox", "tole", "toles", "tube", "tubes", "corniere", "cornieres", "profile", "profiles",
  "quincaillerie", "visserie", "vis", "boulonnerie", "rotolock", "rotolocks", "roulette", "roulettes", "charniere", "charnieres",
  "led", "ruban", "eclairage", "cable", "cables", "ampoule", "ampoules", "colle", "emballage", "emballages",
] as const;
const MATIERE = new RegExp(`\\b(${MOTS_MATIERE.join("|")})\\b`);

export type LibreAClasser = {
  categorie: string | null; forfait_cle: string | null; designation: string | null; quantite: number | null;
  /** Vrai quand la ligne porte un montant négatif (régularisation) ; le montant lui-même n'entre pas ici. */
  negatif?: boolean | null;
};
export type Classement = { categorie: CategorieFourniture; motif: null } | { categorie: null; motif: MotifExclusion };
const hors = (motif: MotifExclusion): Classement => ({ categorie: null, motif });

/** Une ligne libre entre-t-elle dans la liste des fournitures, et sous quelle catégorie ? */
export function classerLibre(l: LibreAClasser): Classement {
  const d = norm((l.designation ?? "").trim());
  if (!(Number(l.quantite ?? 0) > 0)) return hors("quantite_nulle");
  if (l.negatif) return hors("regularisation");
  if (!d || d === "ligne libre") return hors("sans_designation");
  if (l.forfait_cle) return hors("forfait_financier");
  const cat = (l.categorie ?? "").trim();
  if (!["achat", "sous_traitance", "location", "forfait"].includes(cat)) return hors("categorie_inconnue");
  if (FINANCIER.test(d)) return hors("financier");
  if (cat !== "location" && TRANSPORT.test(d)) return hors("transport");
  if (cat === "achat") return { categorie: "Achat", motif: null };
  if (cat === "sous_traitance") return { categorie: "Sous-traitance", motif: null };
  if (cat === "location") return { categorie: "Location", motif: null };
  // Forfait sans clé : seulement s'il décrit de la matière, et pas des heures ni un écart de prix.
  if (ECART_PRIX.test(d)) return hors("financier");
  if (HEURES.test(d) || !MATIERE.test(d)) return hors("forfait_sans_matiere");
  return { categorie: "Achat", motif: null };
}

/** Un matériau du catalogue sort sauf quantité à 0, montant négatif ou désignation vide. */
export function classerMateriau(m: { designation: string | null; quantite: number | null; negatif?: boolean | null }): Classement {
  if (!(Number(m.quantite ?? 0) > 0)) return hors("quantite_nulle");
  if (m.negatif) return hors("regularisation");
  if (!(m.designation ?? "").trim()) return hors("sans_designation");
  return { categorie: "Matériau", motif: null };
}

/** Détection finale : un texte porte-t-il encore un montant ? (contrôle des fichiers produits) */
export const contientMontant = (t: string): boolean => /[€£$]/.test(t) || new RegExp(`${NOMBRE}\\s*(?:eur\\b|euros?\\b)`, "i").test(t);
