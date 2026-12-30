import { describe, expect, it } from "vitest";
import {
  alertesSemaine,
  aRetenir,
  avecManquants,
  etatJourPerso,
  gestesDuJour,
  lienSms,
  ligneNeuve,
  marquerAttendus,
  phraseDerniere,
  type JourPerso,
  type LigneFeuille,
  type Manquants,
  type PersonneSemaine,
  type SemainePerso,
} from "../heures-equipe";
import {
  bilanMois,
  lignesCsvMois,
  moisComplet,
  phraseAbsences,
  type MoisHeures,
} from "../heures-mois";
import { duree } from "../heures-equipe";

const AFF = { id: "a1", numero: "7014", nom: "Plateau télé" };
const personne = (id: string, nom: string, regime = "permanent") => ({
  employe_id: id,
  personne: nom,
  prenom: nom.split(" ")[0]!,
  metier: "Peinture",
  metier_id: 3,
  regime,
  apprenti: false,
});
const manquants: Manquants = {
  du: "2027-01-04",
  au: "2027-01-10",
  jusqu_au: "2027-01-08",
  total: true,
  personnes: [
    {
      ...personne("e2", "Yann TEST", "annualise"),
      jours: ["2027-01-04", "2027-01-05"],
      chef: null,
      compte: false,
      telephone: "0611000314",
      acces: "ouvert",
      matricule: "M2",
    },
    {
      ...personne("e1", "Sami TEST"),
      jours: ["2027-01-08"],
      chef: null,
      compte: false,
      telephone: null,
      acces: "jamais",
      matricule: null,
    },
  ],
};

describe("Ce que voit une personne", () => {
  const jour = (j: string): JourPerso => ({
    jour: j,
    ferme: false,
    repas_non_fourni: false,
    mot: null,
    envoye_le: null,
    lignes: [],
    prevu: [],
  });
  it("un jour attendu sans rien au planning est marqué comme oublié", () => {
    const s = {
      lundi: "2027-01-04",
      aujourdhui: "2027-01-06",
      total: 0,
      jours: ["2027-01-04", "2027-01-05", "2027-01-06"].map(jour),
    } as SemainePerso;
    const m = marquerAttendus(s, ["2027-01-04"]);
    expect(m.jours.map((x) => etatJourPerso(x, s.aujourdhui))).toEqual(["manque", "", "auj"]);
  });
  it("le lieu d'une ligne ajoutée est celui du métier ; inconnu, la base décide", () => {
    expect(ligneNeuve("c", { affaire: AFF }, null, "terrain").lieu).toBe("terrain");
    expect(ligneNeuve("c", { affaire: AFF }).lieu).toBeNull();
    expect(ligneNeuve("c", { code: "bureau" }, null, "bureau").lieu).toBeNull();
  });
  it("« Comme hier » garde le chantier et les horaires, jamais un congé", () => {
    const l = { ...ligneNeuve("c", { affaire: AFF }, null, "atelier"), statut: "soumis" as const };
    const d = aRetenir("2027-01-04", { lignes: [l], repas: true, mot: "x" })!;
    expect(d.lignes).toHaveLength(1);
    expect(d.lignes[0]).toMatchObject({ debut: "08:00", fin: "17:00", pause: 60, lieu: "atelier" });
    expect(d.lignes[0]).not.toHaveProperty("statut");
    expect(phraseDerniere(d)).toBe("lundi 4 : 7014 Plateau télé, 8 h à 17 h");
    expect(
      aRetenir("2027-01-04", {
        lignes: [ligneNeuve("c", { code: "conge" })],
        repas: false,
        mot: "",
      }),
    ).toBeNull();
  });
});

describe("Ce que voit un chef", () => {
  const sami = {
    ...personne("e1", "Sami TEST"),
    total: 28,
    manques: ["2027-01-07"],
    plus_46: false,
    plus_12: false,
    lignes: [],
    journees: {},
  } as PersonneSemaine;
  it("les jours oubliés s'ajoutent, et une personne sans rien apparaît", () => {
    const s = avecManquants([sami], manquants);
    expect(s.map((p) => [p.personne, p.manques, p.total])).toEqual([
      ["Sami TEST", ["2027-01-07", "2027-01-08"], 28],
      ["Yann TEST", ["2027-01-04", "2027-01-05"], 0],
    ]);
    expect(alertesSemaine(s[1]!)).toEqual(["il manque lundi et mardi"]);
    expect(s[1]).not.toHaveProperty("telephone");
    expect(avecManquants([sami], undefined)).toEqual([sami]);
  });
  it("une personne ajoutée sans lieu : la base prend celui de son métier", () => {
    const l = {
      ...personne("e1", "Sami TEST"),
      cle: "x",
      id: null,
      affaire: AFF,
      code: null,
      lieu: null,
      etape: null,
      droit: "valider",
      repas_non_fourni: false,
      ajoutee: true,
    } as unknown as LigneFeuille;
    expect(gestesDuJour("2027-01-11", [l], {})[0]).not.toHaveProperty("lieu");
  });
  it("le SMS est prêt, il ne part pas", () => {
    expect(lienSms("0611000314", "Bonjour, à vous")).toBe(
      "sms:0611000314?&body=Bonjour%2C%20%C3%A0%20vous",
    );
  });
});

describe("Ce que voit la RH", () => {
  const mois: MoisHeures = {
    mois: "2027-01-01",
    du: "2027-01-01",
    au: "2027-01-31",
    aujourdhui: "2027-01-30",
    arrete: null,
    personnes: [
      {
        ...personne("e1", "Sami TEST", "annualise"),
        matricule: "M1",
        contrat: "CDI",
        regime_connu: true,
        repas: [],
        manques: [],
        lignes: [
          { jour: "2027-01-04", affaire: "7014", code: null, heures: 8, nuit: 0, statut: "valide" },
          {
            jour: "2027-01-05",
            affaire: null,
            code: "conge",
            heures: 0,
            nuit: 0,
            statut: "valide",
          },
          {
            jour: "2027-01-06",
            affaire: null,
            code: "conge",
            heures: 0,
            nuit: 0,
            statut: "soumis",
          },
          {
            jour: "2027-01-07",
            affaire: null,
            code: "maladie",
            heures: 0,
            nuit: 0,
            statut: "valide",
          },
          {
            jour: "2027-01-08",
            affaire: null,
            code: "ecole",
            heures: 7,
            nuit: 0,
            statut: "valide",
          },
        ],
      },
    ],
  };
  it("congés, maladie et école : seulement ce qui est validé", () => {
    const b = bilanMois(mois.personnes[0]!, mois.du, mois.au);
    expect([b.conges, b.maladie, b.ecole, b.total]).toEqual([1, 1, 7, 15]);
    expect(phraseAbsences(b, duree)).toBe("1 jour de congé · 1 jour de maladie · dont 7 h d'école");
  });
  it("le mois montre aussi qui n'a rien envoyé, et l'export le compte", () => {
    const m = moisComplet(mois, manquants);
    expect(m.personnes.map((p) => [p.personne, p.manques.length, p.regime_connu])).toEqual([
      ["Sami TEST", 1, true],
      ["Yann TEST", 2, true],
    ]);
    const [entete, sami, yann] = lignesCsvMois(m);
    const col = (l: (string | number | null)[] | undefined, n: string) => l?.[entete!.indexOf(n)];
    expect(entete!.join(" ")).not.toMatch(/€|taux|montant/i);
    expect([
      col(sami, "Jours de congé"),
      col(sami, "Jours de maladie"),
      col(sami, "Dont école"),
    ]).toEqual([1, 1, 7]);
    expect([col(yann, "Matricule"), col(yann, "Total"), col(yann, "Jours manquants")]).toEqual([
      "M2",
      0,
      2,
    ]);
    expect(moisComplet(mois, undefined)).toBe(mois);
  });
});
