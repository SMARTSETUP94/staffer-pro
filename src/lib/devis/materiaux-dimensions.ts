// Règle unique d'affichage des dimensions d'un matériau de devis (éditeur, recherche, export interne, aperçu Claude).
// Pure : aucune lecture de base, aucun prix.

type Nombre = number | string | null | undefined;
export type DimensionsMateriau = { epaisseur_mm?: Nombre; longueur_mm?: Nombre; largeur_mm?: Nombre; unite?: string | null };
export type SuiviEpaisseur = { ajoute_par_mcp?: boolean | null; epaisseur_supposee?: boolean | null; epaisseur_verifiee_le?: string | null };

const nombre = (v: Nombre): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** 19 → « 19 », 0.8 → « 0,8 », 12.50 → « 12,5 » (écriture française, sans zéro inutile). */
export const mmTexte = (v: Nombre): string | null => {
  const n = nombre(v);
  return n === null ? null : String(Math.round(n * 1000) / 1000).replace(".", ",");
};

/** Pastille d'épaisseur : « 19 mm », ou null si l'épaisseur n'est pas connue. */
export const epaisseurTexte = (v: Nombre): string | null => { const t = mmTexte(v); return t ? `${t} mm` : null; };

/** « 2800 × 2070 mm », « 2400 mm » (longueur seule), « larg. 1220 mm » (largeur seule) ou null. */
export function formatTexte(m: DimensionsMateriau): string | null {
  const lo = mmTexte(m.longueur_mm), la = mmTexte(m.largeur_mm);
  if (lo && la) return `${lo} × ${la} mm`;
  if (lo) return `${lo} mm`;
  if (la) return `larg. ${la} mm`;
  return null;
}

/** Ligne de dimensions sous la désignation : « ép. 19 mm · 2800 × 2070 mm · m² ». Un champ absent n'apparaît pas ; null si rien n'est connu. */
export function ligneDimensions(m: DimensionsMateriau): string | null {
  const ep = epaisseurTexte(m.epaisseur_mm);
  const parts = [ep ? `ép. ${ep}` : null, formatTexte(m), m.unite?.trim() || null].filter((x): x is string => !!x);
  return parts.length ? parts.join(" · ") : null;
}

/** Épaisseurs distinctes, triées. */
export const epaisseursTriees = (eps: Nombre[] | null | undefined): number[] =>
  [...new Set((eps ?? []).map(nombre).filter((n): n is number => n !== null))].sort((a, b) => a - b);

/** Un produit « existe en plusieurs épaisseurs » à partir de deux épaisseurs distinctes. */
export const plusieursEpaisseurs = (eps: Nombre[] | null | undefined): boolean => epaisseursTriees(eps).length >= 2;

/** « existe en 6 · 10 · 12 · 19 mm », ou null quand le produit n'a qu'une épaisseur. */
export function mentionEpaisseurs(eps: Nombre[] | null | undefined): string | null {
  const t = epaisseursTriees(eps);
  return t.length >= 2 ? `existe en ${t.map((n) => mmTexte(n)).join(" · ")} mm` : null;
}

/** La base connaît-elle les dimensions par ligne ? (colonnes ajoutées par la migration ; absentes avant) */
export const dimensionsDisponibles = (m: object | null | undefined): boolean => !!m && "epaisseur_supposee" in m;

/** Pastille « épaisseur à vérifier » : brouillon uniquement, ligne de Claude dont l'épaisseur reste à confirmer, pas encore vérifiée. */
export function epaisseurAVerifier(m: SuiviEpaisseur, statutDevis: string | null | undefined): boolean {
  return statutDevis === "brouillon" && m.ajoute_par_mcp === true && m.epaisseur_supposee === true && !m.epaisseur_verifiee_le;
}

export const LIBELLE_A_VERIFIER = "épaisseur à vérifier";

/** Colonnes Épaisseur / Longueur / Largeur de l'export interne : nombre en mm, ou « — ». */
export const colonnesDimensions = (m: DimensionsMateriau): (number | string)[] =>
  [nombre(m.epaisseur_mm) ?? "—", nombre(m.longueur_mm) ?? "—", nombre(m.largeur_mm) ?? "—"];
