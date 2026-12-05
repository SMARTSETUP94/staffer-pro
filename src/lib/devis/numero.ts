/** Numéro d'un devis Staffing : XXXX-YY-RN (numéro d'affaire – rang du devis dans l'affaire – révision).
 *  Les devis principaux créés avant le 05/12/2026 gardent l'ancienne écriture XXXX-RN, qui vaut rang 01.
 *  Source unique de lecture du numéro : aucun autre fichier ne doit retirer « -RN » à la main. */
export type NumeroDevis = { affaire: string; rang: number; rangEcrit: boolean; revision: number | null };

const AVEC_RANG = /^(.+?)-(\d{2,3})-R(\d+)$/i;
const SANS_RANG = /^(.+)-R(\d+)$/i;
const BASE_AVEC_RANG = /^(.+?)-(\d{2,3})$/;

export function lireNumeroDevis(numero: string | null | undefined): NumeroDevis | null {
  const n = (numero ?? "").trim();
  if (!n) return null;
  const a = AVEC_RANG.exec(n);
  if (a) return { affaire: a[1], rang: Number(a[2]), rangEcrit: true, revision: Number(a[3]) };
  const s = SANS_RANG.exec(n);
  if (s) return { affaire: s[1], rang: 1, rangEcrit: false, revision: Number(s[2]) };
  const b = BASE_AVEC_RANG.exec(n);
  if (b) return { affaire: b[1], rang: Number(b[2]), rangEcrit: true, revision: null };
  return { affaire: n, rang: 1, rangEcrit: false, revision: null };
}

/** Rang sur deux chiffres, trois au-delà de 99. */
export const formatRang = (rang: number) => (rang < 10 ? `0${rang}` : String(rang));

/** Numéro sans sa révision : « 9612-02 » pour 9612-02-R1, « 9542 » pour 9542-R2. */
export const baseNumeroDevis = (numero: string) => numero.trim().replace(/-R\d+$/i, "");

/** Numéro de l'affaire porté par le devis (ligne « Chantier » du PDF) : « 9612 » pour 9612-02-R1. */
export const codeAffaireDuNumero = (numero: string) => lireNumeroDevis(numero)?.affaire ?? numero;

/** Écriture complète, rang toujours visible : 9542-R2 → 9542-01-R2. */
export function numeroComplet(numero: string): string {
  const n = lireNumeroDevis(numero);
  if (!n) return numero;
  return `${n.affaire}-${formatRang(n.rang)}${n.revision != null ? `-R${n.revision}` : ""}`;
}

/** Clé de comparaison : deux écritures du même devis donnent la même clé (9542-R2 = 9542-01-R2). */
export const cleNumeroDevis = (numero: string) => numeroComplet(numero.toUpperCase().replace(/\s+/g, ""));

/** Clé sans révision, pour rapprocher un devis d'un registre externe sans confondre deux devis d'une même affaire. */
export const cleBaseDevis = (numero: string) => cleNumeroDevis(baseNumeroDevis(numero.toUpperCase().replace(/\s+/g, "")));

/** Toutes les écritures sous lesquelles on peut chercher un devis : numéro actuel, écriture courte ou complète, anciens numéros. */
export function ecrituresNumero(numero: string, anciens: readonly string[] = []): string[] {
  const out = new Set<string>();
  for (const x of [numero, ...anciens]) {
    const u = x.toUpperCase().trim();
    if (!u) continue;
    out.add(u);
    out.add(numeroComplet(u));
    const n = lireNumeroDevis(u);
    if (n && n.rang === 1) out.add(`${n.affaire}${n.revision != null ? `-R${n.revision}` : ""}`);
  }
  return [...out];
}

/** Vrai si la saisie correspond au numéro actuel, à son autre écriture ou à un ancien numéro du devis. */
export function numeroCorrespond(recherche: string, numero: string, anciens: readonly string[] = []): boolean {
  const q = recherche.toUpperCase().replace(/\s+/g, "");
  if (!q) return true;
  return ecrituresNumero(numero, anciens).some((e) => e.includes(q));
}

/** « anciennement 9610-R2 » : le dernier numéro porté avant l'actuel, ou rien. */
export function mentionAncienNumero(anciens: readonly string[] | null | undefined): string | null {
  const dernier = anciens?.length ? anciens[anciens.length - 1] : null;
  return dernier ? `anciennement ${dernier}` : null;
}
