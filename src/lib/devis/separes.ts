import { baseNumeroDevis } from "./numero";
/** Devis séparés sur une même affaire (décision de Gabin, 02/12/2026) : types, libellés, regroupement par famille
 *  de versions et totaux. Module pur : la base (devis_creer_separe, devis_affaire_totaux…) reste l'arbitre. */
export const TYPES_DEVIS = ["principal", "avenant", "option", "lot"] as const;
export type TypeDevis = (typeof TYPES_DEVIS)[number];
export const TYPES_DEVIS_SEPARES = ["avenant", "option", "lot"] as const;
export type TypeDevisSepare = (typeof TYPES_DEVIS_SEPARES)[number];
export const TYPE_DEVIS_LABEL: Record<TypeDevis, string> = { principal: "Principal", avenant: "Avenant", option: "Option", lot: "Lot" };
export const TYPE_DEVIS_AIDE: Record<TypeDevisSepare, string> = {
  avenant: "Complément à un devis déjà signé. Signé à part, il s’ajoute au devis de référence.",
  option: "Variante envoyée en même temps que d’autres. Une seule option du choix sera signée ; les autres passent en « Non retenue ».",
  lot: "Partie distincte de l’affaire, avec son propre envoi et sa propre signature.",
};
export const INTITULE_MIN = 3;
export const INTITULE_MAX = 80;

export type InfoFamilleDevis = {
  devis_id: string; famille_id: string; type: TypeDevis; intitule: string | null; revision: number | null; numero_base: string;
  reference_famille_id: string | null; reference_numero: string | null; groupe_options_id: string | null; non_retenue: boolean;
};
export type TotauxAffaireDevis = {
  signe_ht: number; nb_signes: number; ouvert_bas: number; ouvert_haut: number; nb_ouverts: number; total_bas: number; total_haut: number; nb_familles: number;
  groupes: { groupe_options_id: string; bas: number; haut: number; numeros: string[] }[];
};

/** « Avenant au devis 9570 », « Option du devis 9570 », « Lot » (lié ou non) ; rien pour un devis principal. */
export function mentionReference(f: { type: string; reference_numero?: string | null }): string | null {
  if (f.type === "avenant") return f.reference_numero ? `Avenant au devis ${f.reference_numero}` : "Avenant";
  if (f.type === "option") return f.reference_numero ? `Option du devis ${f.reference_numero}` : "Option";
  if (f.type === "lot") return f.reference_numero ? `Lot lié au devis ${f.reference_numero}` : "Lot";
  return null;
}
/** Mention complète pour l'éditeur et le PDF client : « Avenant au devis 9570 — Estrade supplémentaire ». */
export function mentionComplete(f: { type: string; intitule?: string | null; reference_numero?: string | null } | null | undefined): string | null {
  if (!f) return null;
  const m = mentionReference(f);
  return m ? [m, f.intitule?.trim()].filter(Boolean).join(" — ") : null;
}
/** Une option écartée est enregistrée « remplace » ; elle s'affiche « Non retenue ». */
export function libelleNonRetenue(statut: string, nonRetenue: boolean | null | undefined, sinon: string) {
  return statut === "remplace" && nonRetenue ? "Non retenue" : sinon;
}

export function erreurIntitule(intitule: string): string | null {
  const t = intitule.trim();
  if (t.length < INTITULE_MIN) return "Intitulé obligatoire (3 caractères au moins)";
  if (t.length > INTITULE_MAX) return "Intitulé trop long (80 caractères au plus)";
  return null;
}
type Reference = { famille_id: string; type: TypeDevis; signe: boolean };
/** Ce qui manque avant de créer ; miroir d'affichage des refus de devis_creer_separe. */
export function erreurCreationSepare(p: { type: TypeDevisSepare | null; intitule: string; reference: Reference | null; referenceDansGroupe: boolean }): string | null {
  if (!p.type) return "Choisissez le type du devis";
  const e = erreurIntitule(p.intitule);
  if (e) return e;
  if (p.type !== "lot" && !p.reference) return "Choisissez le devis de référence";
  if (p.type === "avenant" && p.reference && !p.reference.signe) return "Un avenant complète un devis signé : ce devis n’a pas de version signée (créez une option ou un lot)";
  if (p.type === "option" && p.referenceDansGroupe && p.reference?.signe) return "Ce devis est déjà signé : il ne peut plus faire partie du choix (créez un avenant)";
  return null;
}

export type LigneDevisFamille = { id: string; numero: string; version: number; statut_redaction: string };
export type GroupeFamille<T> = { cle: string; type: TypeDevis; intitule: string | null; numero_base: string; mention: string | null; groupe_options_id: string | null; lignes: (T & { revision: number; non_retenue: boolean })[] };
const RANG: Record<TypeDevis, number> = { principal: 0, avenant: 1, option: 2, lot: 3 };
/** Une entrée par famille : le principal d'abord, puis ses avenants et options, puis les lots ; dans une famille, la dernière révision en tête.
 *  Sans information de famille (base pas encore mise à jour), tout reste dans une seule liste « principal ». */
export function grouperParFamille<T extends LigneDevisFamille>(lignes: T[], infos: Map<string, InfoFamilleDevis> | null | undefined): GroupeFamille<T>[] {
  const groupes = new Map<string, GroupeFamille<T>>();
  for (const l of lignes) {
    const i = infos?.get(l.id);
    const cle = i?.famille_id ?? "sans-famille";
    let g = groupes.get(cle);
    if (!g) {
      g = { cle, type: i?.type ?? "principal", intitule: i?.intitule ?? null, numero_base: i?.numero_base ?? baseNumeroDevis(l.numero),
        mention: i ? mentionReference(i) : null, groupe_options_id: i?.groupe_options_id ?? null, lignes: [] };
      groupes.set(cle, g);
    }
    g.lignes.push({ ...l, revision: i?.revision ?? l.version, non_retenue: i?.non_retenue ?? false });
  }
  const out = [...groupes.values()];
  for (const g of out) g.lignes.sort((a, b) => b.revision - a.revision || b.version - a.version);
  // Les avenants et options suivent immédiatement leur référence.
  const refDe = new Map<string, string | null>();
  for (const i of infos?.values() ?? []) refDe.set(i.famille_id, i.reference_famille_id);
  const ancre = (g: GroupeFamille<T>) => (g.type === "avenant" || g.type === "option" ? refDe.get(g.cle) ?? g.cle : g.cle);
  const premier = (g: GroupeFamille<T>) => Math.min(...g.lignes.map((l) => l.version));
  const parCle = new Map(out.map((g) => [g.cle, g]));
  const rangAncre = (g: GroupeFamille<T>) => { const a = parCle.get(ancre(g)); return a ? [RANG[a.type] === 3 ? 1 : 0, premier(a)] as const : [0, premier(g)] as const; };
  return out.sort((a, b) => {
    const [ta, pa] = rangAncre(a), [tb, pb] = rangAncre(b);
    return ta - tb || pa - pb || Number(ancre(a) !== a.cle) - Number(ancre(b) !== b.cle) || RANG[a.type] - RANG[b.type] || premier(a) - premier(b);
  });
}

const eur0 = (v: number) => `${Math.round(v).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} €`;
/** « 12 000 à 18 000 € » quand les options d'un choix n'ont pas le même montant, sinon « 12 000 € ». */
export function fourchette(bas: number | null | undefined, haut: number | null | undefined): string {
  const b = Number(bas ?? 0), h = Number(haut ?? b);
  return h > b ? `${Math.round(b).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} à ${eur0(h)}` : eur0(b);
}
/** Montant d'une opportunité au pipeline : le potentiel de tous ses devis quand elle en a plusieurs, sinon son devis. */
export function montantPipeline(a: { net_ht: number | null; total_ht?: number | null }): number | null {
  return a.total_ht != null ? Number(a.total_ht) : a.net_ht != null ? Number(a.net_ht) : null;
}
/** Phrases du bandeau de totaux d'une affaire. */
export function resumeTotaux(t: TotauxAffaireDevis): { signe: string | null; ouvert: string | null; aide: string | null } {
  return {
    signe: t.nb_signes > 0 ? `Signé : ${eur0(t.signe_ht)} HT` : null,
    ouvert: t.nb_ouverts > 0 ? `En cours : ${fourchette(t.ouvert_bas, t.ouvert_haut)} HT` : null,
    aide: t.groupes.length > 0 ? "Options concurrentes : une seule est comptée (la moins élevée), la fourchette indique la plus élevée." : null,
  };
}
