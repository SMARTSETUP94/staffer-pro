import { describe, expect, it } from "vitest";
import { csv } from "../heures-equipe";
import {
  absencesAVerifier,
  lignesCsvDetail,
  semaineIso,
  type LigneDetail,
  type LigneMois,
  type PersonneMois,
} from "../heures-mois";

const ligne = (x: Partial<LigneDetail>): LigneDetail => ({
  employe_id: "e1",
  matricule: "12",
  nom: "ESSAI",
  prenom: "Nina",
  metier: "Machiniste",
  regime: "intermittent",
  jour: "2027-01-04",
  affaire: "7014",
  chantier: "Plateau fictif",
  code: null,
  lieu: "terrain",
  etape: "Montage",
  debut: "20:00",
  fin: "06:00",
  pause: 60,
  heures: 9,
  nuit: 6,
  statut: "valide",
  valide_par: "Yann Essai",
  posee: false,
  part: 1,
  repas: false,
  ...x,
});

describe("Export du détail", () => {
  it("semaines européennes, comme ProGBat", () => {
    expect(
      ["2027-01-01", "2027-01-03", "2027-01-04", "2027-12-31", "2026-12-31"].map(semaineIso),
    ).toEqual([53, 53, 1, 52, 53]);
  });
  it("une ligne par personne, par jour et par chantier, en heures seulement", () => {
    const [entete, l] = lignesCsvDetail([ligne({})]);
    expect(Object.fromEntries(entete!.map((k, i) => [k, l![i]]))).toMatchObject({
      Matricule: "12",
      Nom: "ESSAI",
      Régime: "Intermittent",
      Semaine: 1,
      Date: "04/01/2027",
      Jour: "lundi",
      Chantier: "7014",
      Lieu: "Sur place",
      Début: "20:00",
      Fin: "06:00",
      Pause: 1,
      Heures: 9,
      "Dont nuit": 6,
      État: "validé",
      "Validé par": "Yann Essai",
    });
    expect(entete!.join(" ")).not.toMatch(/taux|montant|salaire|€/i);
  });
  it("un seul repas par journée, même avec deux chantiers", () => {
    const [entete, ...l] = lignesCsvDetail([
      ligne({ repas: true }),
      ligne({ repas: true, affaire: "6101", statut: "soumis", valide_par: null }),
      ligne({ repas: true, jour: "2027-01-05" }),
    ]);
    const i = entete!.indexOf("Repas demandé");
    expect(l.map((x) => x[i])).toEqual([1, null, 1]);
  });
  it("une demi-journée d'absence posée se dit, et ne compte aucune heure", () => {
    const [entete, l] = lignesCsvDetail([
      ligne({
        affaire: null,
        chantier: null,
        code: "conge",
        lieu: null,
        etape: null,
        debut: null,
        fin: null,
        pause: 0,
        heures: 0,
        nuit: 0,
        posee: true,
        part: 0.5,
        valide_par: null,
      }),
    ]);
    const x = Object.fromEntries(entete!.map((k, i) => [k, l![i]]));
    expect(x["Hors chantier"]).toBe("Congé, RTT ou récupération, demi-journée");
    expect([x["Pause"], x["Heures"], x["État"]]).toEqual([null, 0, "posé"]);
    expect(csv([l!])).toContain(";0;0;;posé;");
  });
});

describe("Une absence et presque toute une journée", () => {
  const p = (...lignes: Partial<LigneMois>[]) =>
    ({
      lignes: lignes.map((l) => ({
        affaire: null,
        code: null,
        heures: 0,
        nuit: 0,
        statut: "valide",
        ...l,
      })),
    }) as unknown as PersonneMois;
  const voir = (x: PersonneMois) => absencesAVerifier(x, "2027-01-01", "2027-01-31");
  it("signalée au-delà de 5 h le même jour, dans le mois seulement", () => {
    const conge = { jour: "2027-01-12", code: "conge" };
    expect(voir(p(conge, { jour: "2027-01-12", heures: 7 }))).toEqual(["2027-01-12"]);
    expect(voir(p(conge, { jour: "2027-01-12", heures: 4 }))).toEqual([]);
    expect(voir(p(conge, { jour: "2027-01-12", heures: 7, statut: "rejete" }))).toEqual([]);
    expect(
      voir(p({ jour: "2026-12-31", code: "conge" }, { jour: "2026-12-31", heures: 7 })),
    ).toEqual([]);
    expect(voir(p({ ...conge, code: "ecole" }, { jour: "2027-01-12", heures: 7 }))).toEqual([]);
  });
});
