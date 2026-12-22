/**
 * Regroupement des heures d'un devis par zone et par objet (module pur) : sert au détail d'un métier dans l'onglet
 * « Heures » et au « Tableau complet » objets × métiers. Part de compterHeures : les totaux égalent donc toujours
 * ceux de l'onglet. Aucun montant ici ; la feuille coût / vente de l'export n'est produite qu'avec le droit coûts.
 */
import { compterHeures, porteursHeures, TYPE_LABEL, type DetailHeure, type DetailLibre, type DetailLigne } from "./heures-detail";

export type LigneTableau = DetailLigne & { ordre?: number | null };
export interface ObjetTableau {
  /** Identifiant de la ligne qui porte les heures (objet de premier niveau, sinon la ligne elle-même) : celui des cases à cocher. */
  id: string; libelle: string; heures: number; parMetier: Record<string, number>;
}
export interface ZoneTableau {
  id: string;
  /** Libellé affiché (casse phrase si le libellé d'origine est tout en majuscules) et libellé d'origine. */
  libelle: string; titre: string;
  heures: number; parMetier: Record<string, number>; objets: ObjetTableau[];
}
export interface BlocTableau { zones: ZoneTableau[]; heures: number; parMetier: Record<string, number> }
export interface TableauHeures {
  /** Métiers ayant des heures, par heures retenues décroissantes. */
  metiers: string[];
  retenu: BlocTableau;
  /** Options non retenues : jamais comprises dans les totaux de `retenu`. */
  options: BlocTableau;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const SANS_ZONE = "_sans_zone";
export const OBJETS_VISIBLES = 5;

/**
 * Sigles gardés en majuscules par casePhrase. Liste à compléter au besoin (un sigle par entrée, en majuscules) ;
 * les mots avec un chiffre ou un « + » (R+1, BA13, 3D) et ceux de 2 à 3 lettres sans voyelle (RDC, PVC) le sont déjà.
 */
export const SIGLES: readonly string[] = ["RDC", "CP", "UV", "PVC", "MDF", "PMR", "BE", "BEM", "CNC", "LED", "DTU", "ERP", "SSI", "VIP", "OSB", "PLV", "HT", "TTC"];
const SIGLES_CONNUS = new Set(SIGLES.map((x) => x.toLocaleLowerCase("fr")));

const SEPARATEURS = /([\s'’\-–—/(),.;:!?«»"]+)/u;
const VOYELLE = /[aeiouyàâäéèêëîïôöùûüœæ]/iu;
const minuscule = (x: string) => x.toLocaleLowerCase("fr");
const enMajuscules = (t: string) => {
  const lettres = [...t].filter((c) => /\p{L}/u.test(c));
  const majuscules = lettres.filter((c) => c !== minuscule(c)).length;
  return (t.match(/\p{Lu}{2,}(?!\p{Ll})/gu) ?? []).length >= 2 && majuscules >= lettres.length * 0.7;
};

export interface MotsConnus {
  /** Sigles vus en majuscules dans un libellé en casse mixte du même devis (en minuscules). */
  sigles: ReadonlySet<string>;
  /** Noms propres vus capitalisés au milieu d'un libellé en casse mixte : minuscules → forme d'origine. */
  propres: ReadonlyMap<string, string>;
}

/** Relève, dans les libellés en casse mixte d'un devis, les sigles et les noms propres à respecter ailleurs. */
export function motsConnus(libelles: (string | null | undefined)[]): MotsConnus {
  const sigles = new Set<string>();
  const propres = new Map<string, string>();
  const communs = new Set<string>();
  for (const brut of libelles) {
    const t = brut?.trim();
    if (!t || enMajuscules(t)) continue;
    const morceaux = t.split(SEPARATEURS);
    morceaux.forEach((m, i) => {
      if (i % 2 || m.length < 2 || !/^\p{L}+$/u.test(m)) return;
      const avant = morceaux[i - 1] ?? "";
      // Début de libellé ou de segment (« Jour - Pose… », « … : Mise… ») : la majuscule ne dit rien.
      const debut = i === 0 || (i === 2 && morceaux[0] === "") || /[-–—:.!?/(«"]/u.test(avant);
      if (m === m.toLocaleUpperCase("fr")) { if (m.length <= 5) sigles.add(minuscule(m)); }
      else if (m === minuscule(m)) communs.add(m);
      else if (!debut && m.length >= 3 && /^\p{Lu}\p{Ll}+$/u.test(m)) propres.set(minuscule(m), m);
    });
  }
  // Un mot aussi rencontré en minuscules n'est pas un nom propre.
  for (const c of communs) propres.delete(c);
  return { sigles, propres };
}

/**
 * Affichage en casse phrase d'un libellé saisi en majuscules : au moins deux mots entièrement en majuscules et
 * 70 % de lettres majuscules (« ZONE 2 - RDC (h 2,20 à 3,25 m) » compte aussi). Un libellé en casse mixte ou un
 * sigle seul n'est pas touché ; la base n'est jamais modifiée. Restent en majuscules : les mots avec un chiffre ou
 * un « + », les mots de 2 à 3 lettres sans voyelle, la liste SIGLES et les sigles du devis ; les noms propres
 * du devis retrouvent leur majuscule.
 */
export function casePhrase(s: string, connus?: MotsConnus): string {
  const t = s.trim();
  if (!enMajuscules(t)) return t;
  const mot = (m: string, suite: string): string => {
    const bas = minuscule(m);
    if (!/\p{L}/u.test(m)) return m;
    if (m.length === 1) return VOYELLE.test(m) || /^['’]/u.test(suite) ? bas : m;
    if (SIGLES_CONNUS.has(bas) || connus?.sigles.has(bas) || (m.length <= 3 && !VOYELLE.test(m))) return m;
    return connus?.propres.get(bas) ?? bas;
  };
  const sortie = t.split(/(\s+)/u).map((bloc, i) => {
    if (i % 2) return bloc;
    // Mot avec un chiffre ou un « + » (R+1, BA13, R-1, 3D) : gardé tel quel, ponctuation comprise.
    if (/\p{L}/u.test(bloc) && /[\d+]/u.test(bloc)) return bloc;
    const morceaux = bloc.split(SEPARATEURS);
    return morceaux.map((m, j) => (j % 2 ? m : mot(m, morceaux[j + 1] ?? ""))).join("");
  }).join("");
  return sortie.replace(/\p{L}/u, (c) => c.toLocaleUpperCase("fr"));
}

const arrondir = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, r2(v)] as const));

export function construireTableau(lignes: LigneTableau[], heures: DetailHeure[], libres: DetailLibre[]): TableauHeures {
  const parId = new Map(lignes.map((l) => [l.id, l] as const));
  const porteur = porteursHeures(lignes);
  // Rang dans le document (parcours en profondeur, frères triés par ordre).
  const enfants = new Map<string | null, LigneTableau[]>();
  for (const l of lignes) { const k = l.parent_id ?? null; enfants.set(k, [...(enfants.get(k) ?? []), l]); }
  const rang = new Map<string, number>();
  const marcher = (parent: string | null) => {
    for (const l of [...(enfants.get(parent) ?? [])].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))) {
      if (rang.has(l.id)) continue;
      rang.set(l.id, rang.size);
      marcher(l.id);
    }
  };
  marcher(null);
  const nom = (l: LigneTableau) => l.libelle?.trim() || TYPE_LABEL[l.type];
  const connus = motsConnus(lignes.map((l) => l.libelle));
  /** Zone = ligne racine au-dessus du porteur ; libellé de l'objet = chemin sous cette racine, sans répéter la zone. */
  const situer = (id: string): { zone: string; titre: string; libelle: string } | null => {
    const chaine: LigneTableau[] = [];
    for (let l = parId.get(id), n = 0; l && n < 50; l = l.parent_id ? parId.get(l.parent_id) : undefined, n++) chaine.unshift(l);
    const racine = chaine[0];
    if (!racine) return null;
    if (chaine.length === 1) {
      return racine.type === "objet" ? { zone: SANS_ZONE, titre: "Sans zone", libelle: nom(racine) } : { zone: racine.id, titre: nom(racine), libelle: "(sans objet)" };
    }
    return { zone: racine.id, titre: nom(racine), libelle: chaine.slice(1).map(nom).join(" › ") };
  };

  type AccObjet = { id: string; libelle: string; parMetier: Record<string, number>; rang: number };
  type AccZone = { id: string; titre: string; objets: Map<string, AccObjet>; rang: number };
  const blocs = { retenu: new Map<string, AccZone>(), options: new Map<string, AccZone>() };
  const totaux = { retenu: {} as Record<string, number>, options: {} as Record<string, number> };
  for (const e of compterHeures(lignes, heures, libres)) {
    const p = porteur.get(e.ligne_id) ?? e.ligne_id;
    const lieu = situer(p);
    if (!lieu) continue;
    const quoi = e.option ? "options" : "retenu";
    const zone = blocs[quoi].get(lieu.zone) ?? { id: lieu.zone, titre: lieu.titre, objets: new Map<string, AccObjet>(), rang: rang.get(lieu.zone) ?? Infinity };
    // Objets placés à la racine (« Sans zone ») : rangés à la place de leur premier objet.
    if (lieu.zone === SANS_ZONE) zone.rang = Math.min(zone.rang, rang.get(p) ?? 0);
    blocs[quoi].set(lieu.zone, zone);
    const objet = zone.objets.get(p) ?? { id: p, libelle: lieu.libelle, parMetier: {}, rang: rang.get(p) ?? 0 };
    zone.objets.set(p, objet);
    objet.parMetier[e.cle] = (objet.parMetier[e.cle] ?? 0) + e.heures;
    totaux[quoi][e.cle] = (totaux[quoi][e.cle] ?? 0) + e.heures;
  }
  const somme = (m: Record<string, number>) => Object.values(m).reduce((s, v) => s + v, 0);
  const bloc = (zones: Map<string, AccZone>, total: Record<string, number>): BlocTableau => ({
    heures: r2(somme(total)), parMetier: arrondir(total),
    zones: [...zones.values()].sort((a, b) => a.rang - b.rang).map((z): ZoneTableau => {
      const pm: Record<string, number> = {};
      const objets = [...z.objets.values()].sort((a, b) => a.rang - b.rang).map((o): ObjetTableau => {
        for (const [k, v] of Object.entries(o.parMetier)) pm[k] = (pm[k] ?? 0) + v;
        return { id: o.id, libelle: o.libelle, heures: r2(somme(o.parMetier)), parMetier: arrondir(o.parMetier) };
      });
      return { id: z.id, libelle: casePhrase(z.titre, connus), titre: z.titre, heures: r2(somme(pm)), parMetier: arrondir(pm), objets };
    }),
  });
  const retenu = bloc(blocs.retenu, totaux.retenu);
  const options = bloc(blocs.options, totaux.options);
  const metiers = [...new Set([...Object.keys(totaux.retenu), ...Object.keys(totaux.options)])].sort((a, b) =>
    (retenu.parMetier[b] ?? 0) - (retenu.parMetier[a] ?? 0) || (options.parMetier[b] ?? 0) - (options.parMetier[a] ?? 0) || a.localeCompare(b, "fr"));
  return { metiers, retenu, options };
}

export interface ObjetMetier { id: string; libelle: string; heures: number; pct: number }
export interface ZoneMetier { id: string; libelle: string; titre: string; heures: number; pct: number; objets: ObjetMetier[] }
const pct = (h: number, total: number) => (total > 0 ? Math.round((h / total) * 1000) / 10 : 0);

/** Détail d'un métier : zones (heures décroissantes, part du métier) et leurs objets (heures décroissantes, part de la zone), hors options non retenues. */
export function zonesDuMetier(t: TableauHeures, cle: string): ZoneMetier[] {
  const total = t.retenu.parMetier[cle] ?? 0;
  return t.retenu.zones.filter((z) => (z.parMetier[cle] ?? 0) > 0).map((z): ZoneMetier => {
    const h = z.parMetier[cle] ?? 0;
    return {
      id: z.id, libelle: z.libelle, titre: z.titre, heures: h, pct: pct(h, total),
      objets: z.objets.filter((o) => (o.parMetier[cle] ?? 0) > 0)
        .map((o) => ({ id: o.id, libelle: o.libelle, heures: o.parMetier[cle] ?? 0, pct: pct(o.parMetier[cle] ?? 0, h) }))
        .sort((a, b) => b.heures - a.heures || a.libelle.localeCompare(b.libelle, "fr")),
    };
  }).sort((a, b) => b.heures - a.heures || a.libelle.localeCompare(b.libelle, "fr"));
}

/** Les plus gros objets d'abord ; au-delà de la limite, le reste est résumé (« + N autres · X h »). Un seul objet en trop reste affiché. */
export function couperObjets<T extends { heures: number }>(objets: T[], max = OBJETS_VISIBLES): { visibles: T[]; reste: { n: number; heures: number } | null } {
  if (objets.length <= max + 1) return { visibles: objets, reste: null };
  const autres = objets.slice(max);
  return { visibles: objets.slice(0, max), reste: { n: autres.length, heures: r2(autres.reduce((s, o) => s + o.heures, 0)) } };
}

/** Total des lignes du tableau cochées dans l'arborescence, options non retenues comprises (comme le bandeau « Sélection »). */
export function totalSelection(t: TableauHeures, coches: ReadonlySet<string>): { heures: number; parMetier: Record<string, number> } {
  const pm: Record<string, number> = {};
  for (const b of [t.retenu, t.options]) for (const z of b.zones) for (const o of z.objets) {
    if (!coches.has(o.id)) continue;
    for (const [k, v] of Object.entries(o.parMetier)) pm[k] = (pm[k] ?? 0) + v;
  }
  return { heures: r2(Object.values(pm).reduce((s, v) => s + v, 0)), parMetier: arrondir(pm) };
}

export type CelluleHeures = string | number | null;
export interface FeuilleHeures { nom: string; lignes: CelluleHeures[][]; gras: number[]; largeurs: number[] }
export interface CoutMetier { cle: string; heures: number; cout: number | null; vente: number | null; coutIncomplet: boolean }

/**
 * Feuilles de l'export Excel. « Heures » : objets groupés par zone, sous-totaux, total, options non retenues à part.
 * « Coût et vente » : seulement si `couts` est fourni, c'est-à-dire avec le droit coûts.
 */
export function feuillesTableau(t: TableauHeures, nomMetier: (cle: string) => string, opts: { couts?: CoutMetier[] | null; coches?: ReadonlySet<string> } = {}): FeuilleHeures[] {
  const sel = opts.coches && opts.coches.size > 0 ? opts.coches : null;
  const valeurs = (pm: Record<string, number>) => t.metiers.map((m): CelluleHeures => pm[m] || null);
  const tete = ["Zone", "Objet", ...(sel ? ["Sélection"] : []), ...t.metiers.map(nomMetier), "Total"];
  const lignes: CelluleHeures[][] = [tete];
  const gras = [0];
  const vide = sel ? [null] : [];
  const ecrire = (b: BlocTableau, suffixe: string) => {
    for (const z of b.zones) {
      for (const o of z.objets) lignes.push([z.titre, o.libelle, ...(sel ? [sel.has(o.id) ? "oui" : null] : []), ...valeurs(o.parMetier), o.heures]);
      gras.push(lignes.length);
      lignes.push([`Sous-total ${z.titre}${suffixe}`, null, ...vide, ...valeurs(z.parMetier), z.heures]);
    }
  };
  ecrire(t.retenu, "");
  gras.push(lignes.length);
  lignes.push([t.options.heures > 0 ? "Total (hors options non retenues)" : "Total", null, ...vide, ...valeurs(t.retenu.parMetier), t.retenu.heures]);
  if (sel) {
    const s = totalSelection(t, sel);
    gras.push(lignes.length);
    lignes.push(["Total de la sélection (options comprises)", null, ...vide, ...valeurs(s.parMetier), s.heures]);
  }
  if (t.options.heures > 0) {
    lignes.push([]);
    gras.push(lignes.length);
    lignes.push(["Options non retenues (hors total)"]);
    ecrire(t.options, " (option non retenue)");
    gras.push(lignes.length);
    lignes.push(["Total des options non retenues", null, ...vide, ...valeurs(t.options.parMetier), t.options.heures]);
  }
  const feuilles: FeuilleHeures[] = [{ nom: "Heures", lignes, gras, largeurs: [38, 50, ...(sel ? [10] : []), ...t.metiers.map(() => 14), 12] }];
  if (opts.couts) {
    const c: CelluleHeures[][] = [["Métier", "Heures", "Coût main-d'œuvre (€)", "Vente des heures (€)", "Écart vente − coût (€)", "Remarque"]];
    let h = 0, cout = 0, vente = 0;
    for (const m of opts.couts) {
      const co = m.cout ?? 0, ve = m.vente ?? 0;
      c.push([nomMetier(m.cle), m.heures, co, ve, r2(ve - co), m.coutIncomplet ? "Coût de revient manquant sur au moins un poste" : null]);
      h += m.heures; cout += co; vente += ve;
    }
    c.push(["Total", r2(h), r2(cout), r2(vente), r2(vente - cout), null]);
    feuilles.push({ nom: "Coût et vente", lignes: c, gras: [0, c.length - 1], largeurs: [28, 12, 22, 22, 22, 44] });
  }
  return feuilles;
}

export const nomFichierHeures = (numero: string) => `Heures_${numero.replace(/[^\p{L}\p{N}_-]+/gu, "_") || "devis"}.xlsx`;
