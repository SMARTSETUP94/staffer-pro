import { describe, expect, it } from "vitest";
import { calculerAnnee, calculerIntermittent, feries, type LigneHeures } from "../regles-heures";

// Cas inventés. Mars 2027 commence un lundi.
const mars = (jours: number[], heures: number, nuit = 0): LigneHeures[] => jours.map((j) => ({ jour: `2027-03-${String(j).padStart(2, "0")}`, heures, nuit }));
const mois = { du: "2027-03-01", au: "2027-03-31" };

describe("Intermittents", () => {
  it.each([
    ["5 jours de 8 h", mars([1, 2, 3, 4, 5], 8), { normales: 35, hs25: 5, hs50: 0, dispo: 0 }],
    ["5 jours de 10 h", mars([1, 2, 3, 4, 5], 10), { normales: 35, hs25: 8, hs50: 7, dispo: 0 }],
    ["1 jour de 14 h puis 4 de 8 h", [...mars([1], 14), ...mars([2, 3, 4, 5], 8)], { normales: 35, hs25: 8, hs50: 1, dispo: 2 }],
    ["2 jours de 8 h dont 3 h de nuit", mars([1, 2], 8, 3), { normales: 16, hs25: 0, hs50: 0, nuit: 6 }],
  ])("%s", (_nom, lignes, attendu) => { expect(calculerIntermittent(lignes, mois)).toMatchObject(attendu); });
  it("trois jours ouvrés d'écart gardent le contrat, quatre l'arrêtent", () => {
    expect(calculerIntermittent(mars([1, 2, 5], 8), mois).contrats).toHaveLength(1);
    expect(calculerIntermittent(mars([1, 2, 8], 8), mois).contrats).toHaveLength(2);
  });
  it("au forfait, aucune heure supplémentaire", () => { expect(calculerIntermittent(mars([1, 2, 3, 4, 5], 10), { ...mois, forfait: true })).toMatchObject({ hs25: 0, hs50: 0, jours: 5 }); });
  it("1er mai : 8 h de majoration en plus", () => { expect(calculerIntermittent([{ jour: "2027-05-01", heures: 8 }], { du: "2027-05-01", au: "2027-05-31" })).toMatchObject({ total: 8, ferie100: 8 }); });
  it("semaine à cheval sur deux mois : entière, les heures en plus vont au mois où elles sont faites", () => {
    const l: LigneHeures[] = ["2027-06-28", "2027-06-29", "2027-06-30", "2027-07-01", "2027-07-02"].map((jour) => ({ jour, heures: 10 }));
    expect(calculerIntermittent(l, { du: "2027-07-01", au: "2027-07-31", semaineEntiere: true })).toMatchObject({ total: 20, hs25: 8, hs50: 7 });
    expect(calculerIntermittent(l, { du: "2027-06-01", au: "2027-06-30", semaineEntiere: true })).toMatchObject({ total: 30, hs25: 0, hs50: 0 });
    expect(calculerIntermittent(l, { du: "2027-07-01", au: "2027-07-31" })).toMatchObject({ hs25: 0, hs50: 0 });
  });
  it("rien ne se perd entre les contrats et le total", () => {
    const r = calculerIntermittent([...mars([1, 2, 3], 12), ...mars([10, 11, 12, 13], 11.5), ...mars([22], 15)], mois);
    for (const k of ["total", "normales", "hs25", "hs50", "dispo"] as const) expect(r.contrats.reduce((a, c) => a + c[k], 0)).toBeCloseTo(r[k], 5);
  });
  it("onze jours fériés par an, lundi de Pâques 2027 compris", () => { expect(feries(2027).size).toBe(11); expect(feries(2027).has("2027-03-29")).toBe(true); });
});

describe("Permanents annualisés", () => {
  const semaine = { "2027-03-01": 50 };
  it("une semaine de 50 h : 46 au compteur, 6 h de repos avec accord, 4 h à payer sinon", () => {
    expect(calculerAnnee(semaine, [], { an: 2027 })).toMatchObject({ compteur: 46, reposAcquis: 6, aPayer: 0 });
    expect(calculerAnnee(semaine, [], { an: 2027, accord: false })).toMatchObject({ compteur: 46, reposAcquis: 0, aPayer: 4 });
  });
  it("46 semaines de 35 h : 3 h d'excédent, 3 h 45 de repos", () => {
    const s = Object.fromEntries(Array.from({ length: 46 }, (_, i) => [new Date(Date.UTC(2027, 0, 4 + 7 * i)).toISOString().slice(0, 10), 35]));
    expect(calculerAnnee(s, [], { an: 2027 })).toMatchObject({ compteur: 1610, excedent: 3, a25: 3, aCrediter: 3.75, traitement: "repos" });
  });
  it("départ au 30 juin : seuil de 796,9 h ; la maladie le baisse encore", () => {
    expect(calculerAnnee({}, [], { an: 2027, sortie: "2027-06-30" }).seuil).toBeCloseTo(796.9, 1);
    expect(calculerAnnee({}, [{ jour: "2027-02-01", type: "maladie", heures: 7 }], { an: 2027 }).seuil).toBe(1600);
  });
});
