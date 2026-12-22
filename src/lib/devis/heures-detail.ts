/**
 * Détail des heures d'un devis pour l'onglet « Heures » de l'éditeur (module pur).
 * Même règle de comptage que calculerDevis (heures_metier) : heures × quantité de la ligne si « par unité »,
 * options non retenues hors total. Aucun prix n'est calculé sans le droit coûts (avecCouts).
 */
import { montantHeure, type LigneType } from "./calcul";
import { objetPrincipalDe } from "../planning-devis-objets";

export const HEURES_PAR_JOUR = 7;
/** Métiers (table metiers) : 8 = Bureau d'étude, 6 = Machiniste (montage), 7 = Logistique. */
const METIER_BE = 8;
const METIERS_LOGISTIQUE = new Set([6, 7]);

export type PhaseHeures = "be" | "fabrication" | "logistique" | "autre";
export const PHASE_LABEL: Record<PhaseHeures, string> = {
  be: "Bureau d'étude", fabrication: "Fabrication", logistique: "Logistique / montage", autre: "Non classé",
};
const ORDRE_PHASE: PhaseHeures[] = ["be", "fabrication", "logistique", "autre"];
export const TYPE_LABEL: Record<LigneType, string> = {
  zone: "Zone", objet: "Objet", commentaire: "Commentaire", chapitre_suivi: "Suivi et plans",
  chapitre_pose: "Pose", chapitre_depose: "Dépose", option: "Option",
};

export interface DetailLigne { id: string; parent_id: string | null; type: LigneType; quantite: number; libelle?: string | null; option_incluse?: boolean }
export interface DetailHeure {
  ligne_id: string; heures: number; par_unite: boolean; metier_id?: number | null; niveau?: string | null; poste_libelle?: string | null;
  taux_vente?: number | null; montant_force?: number | null; cout_revient?: number | null;
}
export interface DetailLibre { ligne_id: string; par_unite: boolean; heures_info?: number | null; metier_info_id?: number | null }

export interface MetierDetail {
  /** Identifiant du métier en texte, ou « aucun ». */
  cle: string; heures: number;
  /** Part du total du devis, en % (une décimale). */
  pct: number;
  objets: { ligne_id: string; chemin: string; heures: number }[];
  niveaux: { libelle: string; heures: number }[];
  /** Renseignés seulement avec le droit coûts. */
  cout: number | null; vente: number | null; coutIncomplet: boolean;
}
export interface HeuresDetail {
  total: number; jours: number;
  /** Heures des options non retenues : hors total, sauf sélection d'objets (inclureOptions) où elles sont comprises dans le total. */
  options: number;
  metiers: MetierDetail[];
  phases: { phase: PhaseHeures; heures: number; pct: number }[];
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const pct = (h: number, total: number) => (total > 0 ? Math.round((h / total) * 1000) / 10 : 0);
const parHeuresDesc = <T extends { heures: number }>(cle: (x: T) => string) => (a: T, b: T) => b.heures - a.heures || cle(a).localeCompare(cle(b), "fr");

/** Phase d'une ligne d'heures : le chapitre du devis fait foi (suivi → BE, pose / dépose → logistique-montage), sinon le métier du poste. */
export function phaseHeure(typeLigne: LigneType, metierId: number | null | undefined): PhaseHeures {
  if (typeLigne === "chapitre_suivi") return "be";
  if (typeLigne === "chapitre_pose" || typeLigne === "chapitre_depose") return "logistique";
  if (metierId == null) return "autre";
  if (metierId === METIER_BE) return "be";
  return METIERS_LOGISTIQUE.has(metierId) ? "logistique" : "fabrication";
}

export interface OptionsDetail {
  avecCouts?: boolean;
  /** Sélection d'objets : les options non retenues comptent dans le total, leur part reste indiquée dans `options`. */
  inclureOptions?: boolean;
}

export interface HeureComptee {
  ligne_id: string; type: LigneType; metier_id: number | null;
  /** Identifiant du métier en texte, ou « aucun ». */
  cle: string; heures: number;
  /** Vrai si la ligne ou l'un de ses parents est une option non retenue. */
  option: boolean; niveau: string;
  /** Nuls sans le droit coûts. */
  vente: number; cout: number; coutManquant: boolean;
}

/**
 * Règle unique de comptage des heures d'un devis (comme calculerDevis) : heures × quantité de la ligne si « par unité »,
 * heures indicatives des lignes libres comprises. Le détail par métier et le tableau complet partent tous deux de cette liste.
 */
export function compterHeures(lignes: DetailLigne[], heures: DetailHeure[], libres: DetailLibre[], avecCouts = false): HeureComptee[] {
  const parId = new Map(lignes.map((l) => [l.id, l] as const));
  const enfants = new Map<string | null, DetailLigne[]>();
  for (const l of lignes) { const k = l.parent_id ?? null; enfants.set(k, [...(enfants.get(k) ?? []), l]); }
  // Option non retenue : la ligne ou l'un de ses parents est une option non incluse (comme calculerDevis).
  const option = new Map<string, boolean>();
  const marcher = (parent: string | null, opt: boolean) => {
    for (const l of enfants.get(parent) ?? []) {
      const o = opt || (l.type === "option" && !l.option_incluse);
      option.set(l.id, o);
      marcher(l.id, o);
    }
  };
  marcher(null, false);
  const out: HeureComptee[] = [];
  const ajouter = (ligneId: string, metierId: number | null | undefined, h: number, niveau: string, vente: number, cout: number, coutManquant: boolean) => {
    const l = parId.get(ligneId);
    if (!l || !option.has(ligneId) || !h) return;
    out.push({ ligne_id: ligneId, type: l.type, metier_id: metierId ?? null, cle: metierId == null ? "aucun" : String(metierId), heures: h, option: !!option.get(ligneId), niveau, vente, cout, coutManquant });
  };
  for (const h of heures) {
    const l = parId.get(h.ligne_id);
    if (!l) continue;
    const k = h.par_unite ? Number(l.quantite) || 0 : 1;
    ajouter(h.ligne_id, h.metier_id, Number(h.heures) * k, `${h.poste_libelle?.trim() || "Poste"} · ${h.niveau?.trim() || "standard"}`,
      avecCouts ? montantHeure({ heures: Number(h.heures), taux_vente: Number(h.taux_vente ?? 0), montant_force: h.montant_force ?? null }) * k : 0,
      avecCouts ? Number(h.heures) * (h.cout_revient ?? 0) * k : 0,
      avecCouts && h.cout_revient == null && Number(h.heures) > 0);
  }
  for (const f of libres) {
    const l = parId.get(f.ligne_id);
    if (!l || !f.heures_info) continue;
    ajouter(f.ligne_id, f.metier_info_id, Number(f.heures_info) * (f.par_unite ? Number(l.quantite) || 0 : 1), "Ligne libre (heures indicatives)", 0, 0, false);
  }
  return out;
}

export function detaillerHeures(lignes: DetailLigne[], heures: DetailHeure[], libres: DetailLibre[], opts: OptionsDetail = {}): HeuresDetail {
  const parId = new Map(lignes.map((l) => [l.id, l] as const));
  const chemin = (id: string) => {
    const noms: string[] = [];
    for (let l = parId.get(id), n = 0; l && n < 50; l = l.parent_id ? parId.get(l.parent_id) : undefined, n++) noms.unshift(l.libelle?.trim() || TYPE_LABEL[l.type]);
    return noms.join(" › ");
  };

  type Acc = { heures: number; objets: Map<string, number>; niveaux: Map<string, number>; cout: number; vente: number; incomplet: boolean };
  const metiers = new Map<string, Acc>();
  const phases = new Map<PhaseHeures, number>();
  let total = 0, options = 0;
  for (const e of compterHeures(lignes, heures, libres, !!opts.avecCouts)) {
    if (e.option) { options += e.heures; if (!opts.inclureOptions) continue; }
    const acc = metiers.get(e.cle) ?? { heures: 0, objets: new Map(), niveaux: new Map(), cout: 0, vente: 0, incomplet: false };
    metiers.set(e.cle, acc);
    acc.heures += e.heures; total += e.heures;
    acc.objets.set(e.ligne_id, (acc.objets.get(e.ligne_id) ?? 0) + e.heures);
    acc.niveaux.set(e.niveau, (acc.niveaux.get(e.niveau) ?? 0) + e.heures);
    const ph = phaseHeure(e.type, e.metier_id);
    phases.set(ph, (phases.get(ph) ?? 0) + e.heures);
    acc.vente += e.vente; acc.cout += e.cout;
    if (e.coutManquant) acc.incomplet = true;
  }
  total = r2(total);
  return {
    total, jours: Math.round((total / HEURES_PAR_JOUR) * 10) / 10, options: r2(options),
    metiers: [...metiers].map(([cle, a]): MetierDetail => ({
      cle, heures: r2(a.heures), pct: pct(a.heures, total),
      objets: [...a.objets].map(([ligne_id, h]) => ({ ligne_id, chemin: chemin(ligne_id), heures: r2(h) })).sort(parHeuresDesc((x) => x.chemin)),
      niveaux: [...a.niveaux].map(([libelle, h]) => ({ libelle, heures: r2(h) })).sort(parHeuresDesc((x) => x.libelle)),
      cout: opts.avecCouts ? r2(a.cout) : null, vente: opts.avecCouts ? r2(a.vente) : null, coutIncomplet: !!opts.avecCouts && a.incomplet,
    })).sort(parHeuresDesc((x) => x.cle)),
    phases: ORDRE_PHASE.filter((p) => (phases.get(p) ?? 0) > 0).map((p) => ({ phase: p, heures: r2(phases.get(p) ?? 0), pct: pct(phases.get(p) ?? 0, total) })),
  };
}

export interface HeureSaisie { metier_id: number | null; heures_reelles: number | null; statut: string; devis_id?: string | null }
export interface RealiseMetier { realise: number; valide: number }

/**
 * Heures réalisées par métier sur l'affaire : heures soumises et validées (brouillons et rejets exclus),
 * hors heures rattachées à un autre devis de la même affaire.
 */
export function agregerRealise(saisies: HeureSaisie[], devisId: string): { total: number; parMetier: Record<string, RealiseMetier> } {
  const parMetier: Record<string, RealiseMetier> = {};
  let total = 0;
  for (const s of saisies) {
    if (s.statut !== "valide" && s.statut !== "soumis") continue;
    if (s.devis_id && s.devis_id !== devisId) continue;
    const h = Number(s.heures_reelles) || 0;
    if (!h) continue;
    const cle = s.metier_id == null ? "aucun" : String(s.metier_id);
    const m = (parMetier[cle] ??= { realise: 0, valide: 0 });
    m.realise = r2(m.realise + h);
    if (s.statut === "valide") m.valide = r2(m.valide + h);
    total += h;
  }
  return { total: r2(total), parMetier };
}

/** Écart réalisé − prévu (positif = dépassement). */
export const ecartHeures = (prevu: number, realise: number) => r2(realise - prevu);

export const formatHeures = (n: number) => `${n.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} h`;
export const formatEcart = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} h`;

/**
 * Ligne qui « porte » les heures d'une ligne pour la sélection : son objet de premier niveau (même règle que le
 * planning de chantier), sinon la ligne elle-même (chapitre, zone, option).
 */
export function porteursHeures(lignes: DetailLigne[]): Map<string, string> {
  const objet = objetPrincipalDe(lignes);
  return new Map(lignes.map((l) => [l.id, objet(l.id) ?? l.id] as const));
}

/** Lignes cochables de l'arborescence : objets de premier niveau, chapitres, zones et options (jamais les commentaires). */
export function lignesCochables(lignes: DetailLigne[]): string[] {
  const p = porteursHeures(lignes);
  return lignes.filter((l) => l.type !== "commentaire" && p.get(l.id) === l.id).map((l) => l.id);
}

/** Une ligne cochable et toutes les lignes cochables placées dessous (cocher une zone = tous ses objets). */
export function groupeCochable(lignes: DetailLigne[], id: string): string[] {
  const cochables = new Set(lignesCochables(lignes));
  const out: string[] = [];
  const pile = [id];
  const vus = new Set<string>();
  while (pile.length) {
    const cur = pile.pop()!;
    if (vus.has(cur)) continue;
    vus.add(cur);
    if (cochables.has(cur)) out.push(cur);
    for (const l of lignes) if (l.parent_id === cur) pile.push(l.id);
  }
  return out;
}

export interface SelectionHeures {
  /** Objets et chapitres cochés (les zones et options ne comptent pas comme objets). */
  nbObjets: number; libelles: string[];
  /** Heures de la sélection, options non retenues comprises (leur part est dans detail.options). */
  detail: HeuresDetail;
  /** Main-d'œuvre : renseignés seulement avec le droit coûts. */
  cout: number | null; vente: number | null; ecart: number | null; coutIncomplet: boolean;
}

/** Récapitulatif des lignes cochées, calculé par detaillerHeures sur les seules heures portées par ces lignes. */
export function resumerSelection(lignes: DetailLigne[], heures: DetailHeure[], libres: DetailLibre[], coches: ReadonlySet<string>, opts: { avecCouts?: boolean } = {}): SelectionHeures | null {
  const porteur = porteursHeures(lignes);
  const dedans = (ligneId: string) => coches.has(porteur.get(ligneId) ?? "");
  const objets = lignes.filter((l) => coches.has(l.id) && porteur.get(l.id) === l.id && l.type !== "zone" && l.type !== "option" && l.type !== "commentaire");
  if (!objets.length) return null;
  const detail = detaillerHeures(lignes, heures.filter((h) => dedans(h.ligne_id)), libres.filter((f) => dedans(f.ligne_id)), { avecCouts: !!opts.avecCouts, inclureOptions: true });
  const cout = opts.avecCouts ? r2(detail.metiers.reduce((s, m) => s + (m.cout ?? 0), 0)) : null;
  const vente = opts.avecCouts ? r2(detail.metiers.reduce((s, m) => s + (m.vente ?? 0), 0)) : null;
  return {
    nbObjets: objets.length, libelles: objets.map((l) => l.libelle?.trim() || TYPE_LABEL[l.type]), detail,
    cout, vente, ecart: cout != null && vente != null ? r2(vente - cout) : null, coutIncomplet: detail.metiers.some((m) => m.coutIncomplet),
  };
}

const eurTxt = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
export const titreSelection = (n: number) => `Sélection (${n} objet${n > 1 ? "s" : ""})`;
const joursTxt = (d: HeuresDetail) => `${d.jours.toLocaleString("fr-FR")} j à ${HEURES_PAR_JOUR} h`;

/** Récapitulatif en texte simple pour le bouton « Copier » ; les montants n'y figurent qu'avec le droit coûts. */
export function texteSelection(sel: SelectionHeures, numero: string, nomMetier: (cle: string) => string): string {
  const d = sel.detail;
  return [
    `Devis ${numero} — ${titreSelection(sel.nbObjets)}`,
    `Objets : ${sel.libelles.join(" ; ")}`,
    `Total : ${formatHeures(d.total)} (${joursTxt(d)})${d.options > 0 ? `, dont ${formatHeures(d.options)} en option` : ""}`,
    ...d.metiers.map((m) => `- ${nomMetier(m.cle)} : ${formatHeures(m.heures)}`),
    ...(sel.cout != null && sel.vente != null && sel.ecart != null ? [
      `Coût main-d'œuvre : ${eurTxt(sel.cout)}${sel.coutIncomplet ? " (incomplet)" : ""}`,
      `Vente des heures : ${eurTxt(sel.vente)}`,
      `Écart vente − coût : ${eurTxt(sel.ecart)}`,
    ] : []),
  ].join("\n");
}
