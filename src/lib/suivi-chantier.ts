/** Règles pures du suivi partagé d'un chantier et du carnet de sous-traitants (connecteur). La base refait les mêmes contrôles. */

export const SUJETS_SUIVI = ["retro", "plans", "achats", "acces", "montage", "demandes", "lance", "atelier", "heures", "soustraitance", "organisateur", "delais"] as const;
export const SUIVI_CARACTERES_MAX = 90_000;

const MOT_MONTANT = /(^| )(prix|montant|taux|cout|tarif)/;
const TEXTE_MONTANT = /€|(^|[^\p{L}])(eur|euros?)($|[^\p{L}])/iu;
/** Nombre suivi de HT / TTC : un montant même sans devise. */
const NOMBRE_HT = /\d[\s\u00a0\u202f]*(?:[km][\s\u00a0\u202f]*)?(?:h\.?t|t\.?t\.?c)(?!\p{L})/iu;
const motsDeCle = (k: string) => k.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[^\p{L}]+/gu, " ").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

/** Première raison de refuser un contenu (montant), ou null. */
export function contenuRefus(valeur: unknown): string | null {
  if (typeof valeur === "string") return TEXTE_MONTANT.test(valeur) ? "texte contenant « € » ou « EUR »" : NOMBRE_HT.test(valeur) ? "nombre suivi de « HT » ou « TTC »" : null;
  if (Array.isArray(valeur)) {
    for (const v of valeur) { const r = contenuRefus(v); if (r) return r; }
    return null;
  }
  if (valeur && typeof valeur === "object") {
    for (const [k, v] of Object.entries(valeur)) {
      if (MOT_MONTANT.test(motsDeCle(k))) return `clé interdite « ${k.slice(0, 60)} »`;
      const r = contenuRefus(k) ?? contenuRefus(v);
      if (r) return r;
    }
  }
  return null;
}

export const MASQUE_MONTANT = "[montant]";
const ESPACE = String.raw`[ \u00a0\u202f\t]*`;
const NOMBRE = String.raw`(?<!\d)(?<!\d[.,])(?:\d{1,3}(?:[ \u00a0\u202f.,']\d{3})+|\d+)(?:[.,]\d+)?`;
const DEVISE = String.raw`(?:€(?:uros?)?|(?:eur|euros?)(?!\p{L}))`;
/** Montant écrit avec sa devise (devant ou derrière, fourchette comprise), ou nombre suivi de HT / TTC. */
const MONTANT = new RegExp([
  String.raw`(?:(?<!/)${NOMBRE}${ESPACE}(?:à|-|–|—)${ESPACE})?${NOMBRE}(?:${ESPACE}[km](?=${ESPACE}(?:€|eur)))?${ESPACE}${DEVISE}(?:\d{2}(?!\d))?`,
  String.raw`(?:€|(?<!\p{L})(?:eur|euros?)(?!\p{L}))${ESPACE}${NOMBRE}(?:${ESPACE}[km](?!\p{L}))?`,
  String.raw`${NOMBRE}(?=${ESPACE}(?:[km]${ESPACE})?(?:h\.?t|t\.?t\.?c)(?!\p{L}))`,
].join("|"), "giu");

/** Remplace tout montant écrit dans un texte libre par « [montant] ». Un nombre sans devise ni HT/TTC n'est pas reconnu. */
export function masquerMontants(texte: string | null | undefined): string | null {
  return texte == null ? null : texte.replace(MONTANT, MASQUE_MONTANT);
}

/** Longueur du texte tel que la base le mesure (un espace après chaque « : » et « , »). */
export function tailleJsonb(valeur: unknown): number {
  if (Array.isArray(valeur)) return 2 + valeur.reduce<number>((n, v) => n + tailleJsonb(v), 0) + 2 * Math.max(0, valeur.length - 1);
  if (valeur && typeof valeur === "object") {
    const e = Object.entries(valeur).filter(([, v]) => v !== undefined);
    return 2 + e.reduce((n, [k, v]) => n + JSON.stringify(k).length + 2 + tailleJsonb(v), 0) + 2 * Math.max(0, e.length - 1);
  }
  return (JSON.stringify(valeur) ?? "null").length;
}

/** Ville d'une adresse en une ligne : ce qui suit le code postal. null si on ne la trouve pas. */
export function villeDepuisAdresse(adresse: string | null | undefined): string | null {
  const m = [...(adresse ?? "").matchAll(/(?<!\d)\d{5}\s+([^,;\n\d][^,;\n]*)/g)].at(-1);
  return m?.[1]?.replace(/\s+cedex.*$/i, "").trim() || null;
}
