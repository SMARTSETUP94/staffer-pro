/**
 * Règles des heures : rend des heures, jamais un montant, sans nom ni taux.
 * Intermittents : à la semaine et au contrat. Permanents annualisés : à l'année.
 * Relevées et vérifiées le 28/12/2026 (67 contrats sur 67 identiques au classeur de novembre 2026). À faire valider par la RH avant chaque paie.
 * Dates « AAAA-MM-JJ », semaines du lundi au dimanche.
 */
const JOUR = 86_400_000;
const d = (s: string) => new Date(`${s}T12:00:00Z`);
const iso = (x: Date) => x.toISOString().slice(0, 10);
export const plusJours = (s: string, n: number) => iso(new Date(d(s).getTime() + n * JOUR));
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const demi = (n: number) => Math.round(n * 2 + 1e-9) / 2;
export const lundiDe = (s: string) => plusJours(s, -((d(s).getUTCDay() + 6) % 7));

/** Les onze jours fériés français d'une année. */
export function feries(a: number): Set<string> {
  const g = a % 19, c = Math.floor(a / 100);
  const h = (c - Math.floor(c / 4) - Math.floor((8 * c + 13) / 25) + 19 * g + 15) % 30;
  const i = h - Math.floor(h / 28) * (1 - Math.floor(29 / (h + 1)) * Math.floor((21 - g) / 11));
  const j = (a + Math.floor(a / 4) + i + 2 - c + Math.floor(c / 4)) % 7;
  const l = i - j, m = 3 + Math.floor((l + 40) / 44);
  const paques = `${a}-${String(m).padStart(2, "0")}-${String(l + 28 - 31 * Math.floor(m / 4)).padStart(2, "0")}`;
  return new Set([`${a}-01-01`, plusJours(paques, 1), `${a}-05-01`, `${a}-05-08`, plusJours(paques, 39), plusJours(paques, 50),
    `${a}-07-14`, `${a}-08-15`, `${a}-11-01`, `${a}-11-11`, `${a}-12-25`]);
}
const memoire = new Map<number, Set<string>>();
export function estFerie(s: string): boolean {
  const a = Number(s.slice(0, 4));
  let f = memoire.get(a);
  if (!f) { f = feries(a); memoire.set(a, f); }
  return f.has(s);
}
/** 1er janvier, 1er mai, 25 décembre : +100 % (article 6.2.2). */
export const estFerieDouble = (s: string) => ["01-01", "05-01", "12-25"].includes(s.slice(5));
const ouvre = (s: string) => { const j = d(s).getUTCDay(); return j > 0 && j < 6 && !estFerie(s); };
/** Jours ouvrés entre deux jours travaillés, le second compris. */
export function ecartOuvre(a: string, b: string): number {
  let n = 0;
  for (let x = plusJours(a, 1); x <= b; x = plusJours(x, 1)) if (ouvre(x)) n++;
  return n;
}

export type LigneHeures = { jour: string; heures: number; nuit?: number };
export const INTERMITTENT = { seuil: 35, seuil2: 43, jour: 12, coupe: 3 } as const;
export type Contrat = { du: string; au: string; jours: number; total: number; normales: number; hs25: number; hs50: number; dispo: number; nuit: number };
export type SemaineInter = { lundi: string; total: number; hs25: number; hs50: number; dispo: number; entiere: number };
export type ResultatInter = {
  total: number; normales: number; hs25: number; hs50: number; dispo: number; nuit: number; dimanche: number; ferie: number; ferie100: number; jours: number;
  semaines: SemaineInter[]; contrats: Contrat[];
};
type JourCumule = { jour: string; heures: number; nuit: number; contrat: number };

/**
 * semaineEntiere : les heures supplémentaires se comptent sur la semaine complète, même à cheval sur deux mois ;
 * seules celles faites dans le mois sont rendues. Sans elle, chaque mois coupe la semaine, comme l'ancien classeur.
 */
export function calculerIntermittent(lignes: LigneHeures[], o: { du: string; au: string; forfait?: boolean; semaineEntiere?: boolean }): ResultatInter {
  const { du, au, forfait = false, semaineEntiere = false } = o;
  const { seuil, seuil2, jour: plafond, coupe } = INTERMITTENT;
  const parJour = new Map<string, JourCumule>();
  for (const x of lignes.filter((l) => l.heures > 0 && (semaineEntiere || (l.jour >= du && l.jour <= au))).sort((a, b) => a.jour.localeCompare(b.jour))) {
    const j = parJour.get(x.jour) ?? { jour: x.jour, heures: 0, nuit: 0, contrat: 0 };
    j.heures += x.heures; j.nuit += x.nuit ?? 0;
    parJour.set(x.jour, j);
  }
  const jours = [...parJour.values()];
  const dedans = (j: JourCumule) => j.jour >= du && j.jour <= au;
  // Plus de trois jours ouvrés d'écart : nouveau contrat.
  let numero = 0, avant = "";
  for (const j of jours.filter(dedans)) {
    if (!avant || ecartOuvre(avant, j.jour) > coupe) numero++;
    j.contrat = numero; avant = j.jour;
  }
  const semaines = new Map<string, JourCumule[]>();
  for (const j of jours) { const w = lundiDe(j.jour); semaines.set(w, [...(semaines.get(w) ?? []), j]); }

  const r: ResultatInter = { total: 0, normales: 0, hs25: 0, hs50: 0, dispo: 0, nuit: 0, dimanche: 0, ferie: 0, ferie100: 0, jours: 0, semaines: [], contrats: [] };
  const contrats = new Map<number, Contrat>();
  const contratDe = (j: JourCumule) => {
    let c = contrats.get(j.contrat);
    if (!c) { c = { du: j.jour, au: j.jour, jours: 0, total: 0, normales: 0, hs25: 0, hs50: 0, dispo: 0, nuit: 0 }; contrats.set(j.contrat, c); }
    return c;
  };
  for (const [lundi, tous] of semaines) {
    const duMois = tous.filter(dedans);
    if (!duMois.length) continue;
    const entiere = tous.reduce((a, j) => a + j.heures, 0);
    const horsDispo = entiere - tous.reduce((a, j) => a + Math.max(0, j.heures - plafond), 0);
    let hs25 = forfait ? 0 : Math.min(Math.max(horsDispo - seuil, 0), seuil2 - seuil);
    let hs50 = forfait ? 0 : Math.max(horsDispo - seuil2, 0);
    if (!forfait && semaineEntiere && duMois.length < tous.length) {
      // Semaine à cheval : les heures supplémentaires sont les dernières faites, elles vont au mois où elles sont faites.
      let cumul = 0; hs25 = 0; hs50 = 0;
      for (const j of tous) {
        const e = Math.min(j.heures, plafond);
        const tranche = (n: number, m: number) => Math.max(0, Math.min(cumul + e, m) - Math.max(cumul, n));
        if (dedans(j)) { hs25 += tranche(seuil, seuil2); hs50 += tranche(seuil2, Number.POSITIVE_INFINITY); }
        cumul += e;
      }
    }
    const total = duMois.reduce((a, j) => a + j.heures, 0);
    const dispo = duMois.reduce((a, j) => a + Math.max(0, j.heures - plafond), 0);
    r.semaines.push({ lundi, total: r2(total), hs25: r2(hs25), hs50: r2(hs50), dispo: r2(dispo), entiere: r2(entiere) });
    r.total += total; r.hs25 += hs25; r.hs50 += hs50; r.dispo += dispo; r.normales += total - hs25 - hs50 - dispo;
    const parts = new Map<Contrat, number>();
    for (const j of duMois) {
      const c = contratDe(j);
      c.au = j.jour; c.jours++; c.total += j.heures; c.nuit += j.nuit; c.dispo += Math.max(0, j.heures - plafond);
      parts.set(c, (parts.get(c) ?? 0) + j.heures);
      r.jours++; r.nuit += j.nuit;
      if (d(j.jour).getUTCDay() === 0) r.dimanche += j.heures;
      if (estFerie(j.jour)) r.ferie += j.heures;
      if (estFerieDouble(j.jour)) r.ferie100 += j.heures;
    }
    // Deux contrats dans la semaine : au prorata, à la demi-heure ; le reste au dernier, pour ne rien perdre.
    let reste25 = hs25, reste50 = hs50, rang = 0;
    for (const [c, h] of parts) {
      const dernier = ++rang === parts.size;
      const a = dernier ? reste25 : Math.min(reste25, demi((hs25 * h) / total)), b = dernier ? reste50 : Math.min(reste50, demi((hs50 * h) / total));
      c.hs25 += a; c.hs50 += b; reste25 -= a; reste50 -= b;
    }
  }
  r.contrats = [...contrats.values()].map((c) => ({ ...c, total: r2(c.total), normales: r2(c.total - c.hs25 - c.hs50 - c.dispo), hs25: r2(c.hs25), hs50: r2(c.hs50), dispo: r2(c.dispo), nuit: r2(c.nuit) }));
  return { ...r, total: r2(r.total), normales: r2(r.normales), hs25: r2(r.hs25), hs50: r2(r.hs50), dispo: r2(r.dispo), nuit: r2(r.nuit), dimanche: r2(r.dimanche), ferie: r2(r.ferie), ferie100: r2(r.ferie100) };
}

export const ANNUALISE = { seuil: 1607, plafond: 46 } as const;
export type AbsenceHeures = { jour: string; type: "maladie" | "maternite" | "assimilee" | "repos"; heures: number };
export type ResultatAnnuel = {
  compteur: number; dela: number; seuil: number; reste: number; reposAcquis: number; reposPris: number; solde: number; aPayer: number;
  excedent: number; a25: number; a50: number; traitement: "" | "repos" | "a_payer"; aCrediter: number;
};
/** semaines : { lundi: heures validées }. accord : au-delà de 46 h, repos si accord écrit, sinon à payer dans le mois. */
export function calculerAnnee(semaines: Record<string, number>, absences: AbsenceHeures[], o: {
  an: number; entree?: string | null; sortie?: string | null; accord?: boolean; seuilImpose?: number | null; reposBaisseSeuil?: boolean; soldeDepart?: number;
}): ResultatAnnuel {
  const { an, accord = true, seuilImpose = null, reposBaisseSeuil = true, soldeDepart = 0 } = o;
  const debut = `${an}-01-01`, fin = `${an}-12-31`;
  const e = o.entree && o.entree > debut ? o.entree : debut, s = o.sortie && o.sortie < fin ? o.sortie : fin;
  const nbJours = (a: string, b: string) => Math.round((d(b).getTime() - d(a).getTime()) / JOUR) + 1;
  const travaillees = Object.values(semaines).filter((h) => h > 0);
  const absence = (t: AbsenceHeures["type"]) => absences.filter((x) => x.type === t && x.jour >= debut && x.jour <= fin).reduce((a, x) => a + x.heures, 0);
  const brut = travaillees.reduce((a, h) => a + h, 0), dela = travaillees.reduce((a, h) => a + Math.max(0, h - ANNUALISE.plafond), 0);
  const compteur = brut - dela + absence("assimilee"), pris = absence("repos");
  const seuil = Math.max(0, (seuilImpose ?? r2((ANNUALISE.seuil * Math.max(0, nbJours(e, s))) / nbJours(debut, fin))) - absence("maladie") - absence("maternite") - (reposBaisseSeuil ? pris : 0));
  const excedent = Math.max(0, compteur - seuil), a25 = Math.min(excedent, 8 * travaillees.length), a50 = excedent - a25, acquis = accord ? dela * 1.5 : 0;
  const enRepos = accord && !o.sortie;
  return {
    compteur: r2(compteur), dela: r2(dela), seuil: r2(seuil), reste: r2(Math.max(0, seuil - compteur)), reposAcquis: r2(acquis), reposPris: r2(pris), solde: r2(soldeDepart + acquis - pris),
    aPayer: accord ? 0 : r2(dela), excedent: r2(excedent), a25: r2(a25), a50: r2(a50), traitement: !excedent ? "" : enRepos ? "repos" : "a_payer", aCrediter: enRepos && excedent ? r2(a25 * 1.25 + a50 * 1.5) : 0,
  };
}
