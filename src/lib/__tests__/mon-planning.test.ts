import { describe, expect, it } from "vitest";
import {
  aRetenirPlanning,
  changements,
  couleurMission,
  equipeDuChantier,
  horaireMission,
  insecable,
  joursAMontrer,
  morceauxTelephone,
  phraseAbsence,
  phraseEquipe,
  plansDuJour,
  prochaineJournee,
  quand,
  titreMission,
  type Mission,
  type MonPlanning,
} from "../mon-planning";

const chantier = (n: string) => ({ id: `c${n}`, numero: n, nom: "Vitrine" });
const mission = (id: string, m: Partial<Mission> = {}): Mission => ({
  id,
  type: "montage",
  affaire: chantier("7101"),
  debut: "07:30",
  fin: "17:00",
  lieu: "1 rue du Test",
  avec: [],
  ...m,
});
const jours = Array.from({ length: 14 }, (_, i) => `2027-01-${String(4 + i).padStart(2, "0")}`);
const planning = (
  par: Record<string, Mission[]>,
  aujourdhui = "2027-01-06",
  plus: Partial<MonPlanning> = {},
): MonPlanning => ({
  prenom: "Nina",
  intermittent: true,
  aujourdhui,
  du: jours[0]!,
  au: jours[13]!,
  lu_le: "2027-01-06T07:00:00+01:00",
  jours: jours.map((jour) => ({ jour, missions: par[jour] ?? [] })),
  etudes: [],
  ...plus,
});

describe("Mon planning : les mots", () => {
  it("les noms et les couleurs du planning logistique, le métier à l'atelier", () => {
    expect(titreMission({ type: "demontage" })).toBe("Démontage");
    expect(titreMission({ atelier: true, metier: "Peinture" })).toBe("Atelier · Peinture");
    expect(titreMission({})).toBe("Sur place");
    expect(couleurMission({ type: "montage" })).toContain("bg-log-montage");
    expect(couleurMission({ atelier: true })).not.toContain("bg-log");
  });
  it("les horaires : nuit, début seul, à confirmer ; rien d'inventé à l'atelier", () => {
    expect(horaireMission({ debut: "07:30", fin: "17:00" })).toBe("7 h 30 à 17 h");
    expect(horaireMission({ debut: "20:00", fin: "02:00" })).toBe("20 h à 2 h le lendemain");
    expect(horaireMission({ debut: "06:00" })).toBe("À partir de 6 h");
    expect(horaireMission({ fin: "12:00" })).toBe("Jusqu'à 12 h");
    expect(horaireMission({})).toBe("Horaire à confirmer");
    expect(horaireMission({ atelier: true })).toBe("");
    expect(insecable("7 h 30 à 17 h")).toBe("7\u00a0h\u00a030 à 17\u00a0h");
  });
  it("l'équipe, avec le chef et le référent", () => {
    expect(phraseEquipe([{ nom: "Théo B", chef: true, referent: true }, { nom: "Aya L" }])).toBe(
      "Théo B (chef d'équipe, référent du jour), Aya L",
    );
    expect(phraseAbsence({ code: "absent", demi: "AM" })).toBe("Absent, le matin");
  });
  it("un numéro de téléphone s'appelle, une longue suite de chiffres non", () => {
    expect(morceauxTelephone("Paul 06 11 00 09 01, ou +33 (0)6.11.00.09.02")).toEqual([
      { texte: "Paul " },
      { texte: "06 11 00 09 01", tel: "0611000901" },
      { texte: ", ou " },
      { texte: "+33 (0)6.11.00.09.02", tel: "+33611000902" },
    ]);
    expect(morceauxTelephone("SIRET 10611000901234")).toEqual([{ texte: "SIRET 10611000901234" }]);
    expect(morceauxTelephone("")).toEqual([]);
  });
});

describe("Mon équipe : la même chose que le planning", () => {
  const p = planning({
    "2027-01-06": [
      mission("a", { type: "chargement", chef: true, avec: [{ nom: "Théo B" }] }),
      mission("b", {
        avec: [
          { nom: "Théo B", referent: true },
          { nom: "Aya L", chef: true },
        ],
      }),
      mission("c", { affaire: chantier("7102"), avec: [{ nom: "Sami H" }] }),
    ],
  });
  it("toutes les étapes du chantier réunies, soi-même d'abord, chacun une fois", () => {
    expect(equipeDuChantier(p, "c7101", "2027-01-06")).toEqual([
      { nom: "Nina", chef: true, etapes: ["Chargement", "Montage"], moi: true },
      { nom: "Théo B", referent: true, etapes: ["Chargement", "Montage"] },
      { nom: "Aya L", chef: true, etapes: ["Montage"] },
    ]);
  });
  it("rien pour un chantier ou un jour où l'on n'est pas prévu", () => {
    expect(equipeDuChantier(p, "c7101", "2027-01-07")).toEqual([]);
    expect(equipeDuChantier(p, "c9999", "2027-01-06")).toEqual([]);
  });
});

describe("Mon planning : les jours", () => {
  it("un samedi vide ne s'affiche pas, sauf aujourd'hui ou s'il y a une mission", () => {
    const p = planning({ "2027-01-10": [mission("a")] });
    expect(joursAMontrer(p, 0).map((j) => j.jour)).toEqual([...jours.slice(0, 5), "2027-01-10"]);
    expect(joursAMontrer(planning({}, "2027-01-09"), 0).map((j) => j.jour)).toContain("2027-01-09");
    expect(joursAMontrer(p, 1)).toHaveLength(5);
  });
  it("la prochaine journée, et comment la nommer", () => {
    const p = planning({ "2027-01-06": [mission("a")], "2027-01-07": [mission("a")] });
    expect(prochaineJournee(p, p.aujourdhui)?.jour).toBe("2027-01-07");
    expect(prochaineJournee(p, "2027-01-07")).toBeNull();
    expect(quand("2027-01-07", p.aujourdhui)).toBe("Demain");
    expect(quand("2027-01-08", p.aujourdhui)).toBe("Vendredi 8 janvier");
  });
  it("les plans à faire, du lundi au vendredi", () => {
    const p = planning({}, undefined, {
      etudes: [{ affaire: chantier("7102"), du: "2027-01-07", au: "2027-01-11" }],
    });
    expect(jours.filter((j) => plansDuJour(p, j).length)).toEqual([
      "2027-01-07",
      "2027-01-08",
      "2027-01-11",
    ]);
  });
});

describe("Mon planning : ce qui a changé", () => {
  const avant = aRetenirPlanning(
    planning({
      "2027-01-05": [mission("hier")],
      "2027-01-07": [mission("a")],
      "2027-01-08": [mission("b", { type: "rotation", debut: undefined, fin: undefined })],
      "2027-01-12": [mission("c", { type: "demontage" })],
    }),
  );
  it("rien au premier passage, ni quand tout est pareil", () => {
    expect(changements(null, planning({ "2027-01-07": [mission("a")] }))).toEqual([]);
    expect(
      changements(
        avant,
        planning({
          "2027-01-07": [mission("a")],
          "2027-01-08": [mission("b", { type: "rotation", debut: undefined, fin: undefined })],
          "2027-01-12": [mission("c", { type: "demontage" })],
        }),
      ),
    ).toEqual([]);
  });
  it("horaire et lieu, retiré, nouveau, déplacé ; le passé ne compte pas", () => {
    const l = changements(
      avant,
      planning({
        "2027-01-07": [mission("a", { debut: "06:00", lieu: "2 rue Neuve" })],
        "2027-01-13": [mission("c", { type: "demontage" })],
        "2027-01-14": [mission("d")],
      }),
    );
    expect(l.map((c) => [c.genre, c.jour, c.texte])).toEqual([
      [
        "change",
        "2027-01-07",
        "Montage, 7101 Vitrine : 6 h à 17 h (avant : 7 h 30 à 17 h) ; nouveau lieu, 2 rue Neuve",
      ],
      ["retire", "2027-01-08", "Rotation, 7101 Vitrine"],
      ["change", "2027-01-13", "Démontage, 7101 Vitrine, 7 h 30 à 17 h (avant : mardi 12)"],
      ["nouveau", "2027-01-14", "Montage, 7101 Vitrine, 7 h 30 à 17 h"],
    ]);
  });
  it("une semaine jamais vue ne compte pas comme un changement", () => {
    const p = planning({ "2027-01-14": [mission("d")] });
    expect(changements({ au: "2027-01-10", missions: {} }, p)).toEqual([]);
    expect(changements({ au: "2027-01-17", missions: {} }, p)).toHaveLength(1);
  });
  it("l'appareil ne garde ni contact ni consigne", () => {
    const v = JSON.stringify(
      aRetenirPlanning(
        planning({
          "2027-01-07": [
            mission("a", { consigne: "Badge", contact: { nom: "Paul", tel: "0611000901" } }),
          ],
        }),
      ),
    );
    expect(v).not.toMatch(/Badge|Paul|0611/);
  });
});
