import { describe, expect, it } from "vitest";
import {
  cleSociete,
  nbRenforts,
  renfortLeJour,
  renfortsAReprendre,
  renfortsCroises,
  type Renfort,
} from "../heures-equipe";
import {
  ecartFactures,
  lignesCsvRenforts,
  quiEstCe,
  volume,
  type FactureNotee,
  type Prestataire,
} from "../heures-prestataires";

const renfort = (x: Partial<Renfort> = {}): Renfort => ({
  id: "r1",
  affaire: { id: "a1", numero: "6101", nom: "Vitrine" },
  societe: { id: "s1", nom: "Roads du Nord" },
  genre: "road",
  metier_id: 6,
  metier: "Machiniste",
  lieu: "terrain",
  nombre: 4,
  debut: "08:00",
  fin: "17:00",
  pause: 60,
  heures: 8,
  nuit: 0,
  total: 32,
  noms: null,
  mot: "Arrivés en retard",
  par: "Omar",
  maj: "2027-01-05T18:00:00Z",
  ...x,
});
const facture = (quantite: number, unite: "heures" | "jours" = "heures"): FactureNotee => ({
  id: "f",
  facture: "F-1",
  quantite,
  unite,
  note: null,
  par: null,
  le: "2027-01-31T10:00:00Z",
});
const prestataire = (x: Partial<Prestataire> = {}): Prestataire => ({
  sorte: "societe",
  id: "s1",
  nom: "Roads du Nord",
  genres: ["road"],
  jours: 3,
  personnes_jours: 11,
  heures: 88,
  a_valider: 0,
  chantiers: [],
  factures: [],
  suivi: true,
  papiers: [],
  ...x,
});

describe("Renforts du jour", () => {
  it("se comptent dans leurs mots", () => {
    expect(nbRenforts("road", 4)).toBe("4 roads");
    expect(nbRenforts("interim", 1)).toBe("1 intérimaire");
    expect(nbRenforts("independant", 2)).toBe("2 auto-entrepreneurs");
    expect(nbRenforts("autre", 3)).toBe("3 personnes");
  });
  it("une société écrite autrement reste la même, comme dans l'annuaire", () => {
    for (const n of [
      "Roads du Nord",
      "  ROADS du nord ",
      "SARL Roads du Nord",
      "roads-du-nord, SAS",
    ])
      expect(cleSociete(n)).toBe("roadsdunord");
    expect(cleSociete("Établissements Pérès & Fils")).toBe("peresfils");
    expect(cleSociete("Roads du Sud")).not.toBe(cleSociete("Roads du Nord"));
  });
  it("comme la veille : ce qui est déjà noté n'est pas repris", () => {
    const hier = [renfort(), renfort({ id: "r2", societe: { id: "s2", nom: "Intérim Sud" } })];
    expect(renfortsAReprendre(hier, []).map((h) => h.id)).toEqual(["r1", "r2"]);
    expect(renfortsAReprendre(hier, [renfort({ id: "r9", nombre: 5 })]).map((h) => h.id)).toEqual([
      "r2",
    ]);
    expect(renfortsAReprendre([renfort()], [renfort({ debut: "18:00" })])).toHaveLength(1);
  });
  it("la même société au même moment : sans doute les mêmes personnes", () => {
    const x = { affaire_id: "a1", societe: "SARL roads du nord", debut: "17:30", fin: "22:00" };
    const l = [renfort()];
    expect(renfortsCroises(x, l)).toHaveLength(0);
    expect(renfortsCroises({ ...x, debut: "16:45" }, l)).toHaveLength(1);
    expect(renfortsCroises({ ...x, debut: "16:45", affaire_id: "a2" }, l)).toHaveLength(0);
    expect(renfortsCroises({ ...x, debut: "16:45", societe: "Intérim Sud" }, l)).toHaveLength(0);
    // De nuit : 22 h à 6 h croise 23 h à 1 h.
    const nuit = [renfort({ debut: "22:00", fin: "06:00" })];
    expect(renfortsCroises({ ...x, debut: "23:00", fin: "01:00" }, nuit)).toHaveLength(1);
    // Une ligne qu'on change : ni elle-même, ni celles notées en plus d'elle.
    const plus = renfort({ id: "r2", en_plus: true });
    const moi = { ...x, id: "r1", debut: "08:00", fin: "18:00" };
    expect(renfortsCroises(moi, [renfort(), plus])).toHaveLength(0);
    expect(renfortsCroises({ ...moi, id: undefined }, [plus])).toHaveLength(1);
    expect(renfortLeJour(plus, "2027-01-06")).toMatchObject({ en_plus: true });
  });
  it("la ligne reprise garde l'équipe et les horaires, pas le mot ni l'identifiant", () => {
    expect(renfortLeJour(renfort({ noms: "Karim" }), "2027-01-06")).toEqual({
      type: "renfort",
      jour: "2027-01-06",
      affaire_id: "a1",
      societe_id: "s1",
      genre: "road",
      lieu: "terrain",
      metier_id: 6,
      nombre: 4,
      debut: "08:00",
      fin: "17:00",
      pause: 60,
      noms: "Karim",
    });
  });
});

describe("Le mois face aux factures", () => {
  it("dit le volume, pour une société ou pour une personne", () => {
    expect(volume(prestataire())).toBe("88 h · 11 journées sur 3 jours");
    expect(volume(prestataire({ sorte: "personne", jours: 3, heures: 14, a_valider: 7 }))).toBe(
      "21 h · 3 jours",
    );
    expect(quiEstCe(prestataire({ genres: ["road", "autre"] }))).toBe("Roads, Autre sous-traitant");
    expect(quiEstCe(prestataire({ sorte: "personne", genres: ["independant"] }))).toBe(
      "Auto-entrepreneur",
    );
    expect(quiEstCe(prestataire({ sorte: "personne", genres: ["interim"] }))).toBe(
      "Intérimaire d'agence",
    );
  });
  it("compare dans l'unité de la facture", () => {
    expect(ecartFactures(prestataire()).ton).toBe("gris");
    expect(ecartFactures(prestataire({ factures: [facture(88)] }))).toEqual({
      ton: "vert",
      texte: "Facturé comme noté",
    });
    expect(ecartFactures(prestataire({ factures: [facture(60), facture(40)] })).texte).toBe(
      "Facturé 12 h de plus que noté",
    );
    expect(ecartFactures(prestataire({ factures: [facture(10.5, "jours")] })).texte).toBe(
      "Facturé 0,5 jour de moins que noté",
    );
    expect(ecartFactures(prestataire({ factures: [facture(11, "jours")] })).ton).toBe("vert");
    expect(
      ecartFactures(prestataire({ factures: [facture(88), facture(11, "jours")] })).texte,
    ).toMatch(/à comparer à la main/);
  });
  it("les heures à valider comptent : elles sont faites", () => {
    expect(
      ecartFactures(
        prestataire({ sorte: "personne", heures: 14, a_valider: 7, factures: [facture(21)] }),
      ).ton,
    ).toBe("vert");
  });
  it("l'export : une ligne par déclaration, le total pour la facture", () => {
    const [entete, ligne] = lignesCsvRenforts([
      {
        societe: "Roads du Nord",
        genre: "road",
        jour: "2027-01-05",
        affaire: "6101",
        chantier: "Vitrine",
        lieu: "terrain",
        metier: "Machiniste",
        nombre: 4,
        debut: "08:00",
        fin: "17:00",
        pause: 60,
        heures: 8,
        nuit: 0,
        total: 32,
        noms: null,
        par: "Omar",
      },
    ]);
    expect(ligne).toHaveLength(entete!.length);
    expect(ligne![entete!.indexOf("Total des heures")]).toBe(32);
    expect(ligne![entete!.indexOf("Date")]).toBe("05/01/2027");
    expect(entete!.join(" ")).not.toMatch(/€|taux|montant|prix/i);
  });
});
