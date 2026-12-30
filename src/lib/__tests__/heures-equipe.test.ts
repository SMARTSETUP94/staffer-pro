import { describe, expect, it } from "vitest";
import {
  brouillonDuJour,
  calculHeures,
  chevauchements,
  csv,
  dePrenom,
  derniereTrace,
  duree,
  ecartPrevu,
  gestesDuJour,
  heuresDeJour,
  horaires,
  horairesSuite,
  ligneNeuve,
  lignesAEnvoyer,
  messageRelanceHeures,
  messageSansNouvelles,
  personnesLibres,
  alertesSemaine,
  cleLigne,
  saisieInitiale,
  resumeJour,
  repasPossible,
  totauxBrouillon,
  nbRenforts,
  renfortLeJour,
  renfortsAReprendre,
  type Renfort,
  type Besoin,
  type JourPerso,
  type LigneFeuille,
  type PersonneProchaine,
  type PersonneSemaine,
  type SansNouvelles,
} from "../heures-equipe";

const AFF = { id: "a1", numero: "7014", nom: "Plateau télé" };

describe("Durées et horaires", () => {
  it("en toutes lettres", () => {
    expect([duree(8), duree(7.5), duree(0.5), duree(0)]).toEqual([
      "8 h",
      "7 h 30",
      "30 min",
      "0 h",
    ]);
    expect(horaires("08:00", "17:00", 60)).toBe("8 h à 17 h, pause 1 h");
    expect(horaires("20:15", "01:00", 0)).toBe("20 h 15 à 1 h, sans pause");
  });
  it("même calcul que la base : lendemain et nuit de minuit à 6 h", () => {
    expect(calculHeures("08:00", "17:00", 60)).toEqual({ total: 8, nuit: 0 });
    expect(calculHeures("18:00", "01:30", 0)).toEqual({ total: 7.5, nuit: 1.5 });
    expect(calculHeures("04:00", "12:00", 30)).toEqual({ total: 7.5, nuit: 2 });
    expect(calculHeures("22:00", "07:00", 60)).toEqual({ total: 8, nuit: 6 });
    expect(calculHeures(null, null, 0)).toEqual({ total: 0, nuit: 0 });
  });
  it("écart avec le prévu", () => {
    expect(ecartPrevu(9, { heures: 8 })).toBe("1 h de plus que prévu");
    expect(ecartPrevu(7.5, { heures: 8 })).toBe("30 min de moins que prévu");
    expect(ecartPrevu(8, { heures: 8 })).toBe("comme prévu");
    expect(ecartPrevu(8, null)).toBeNull();
  });
});

const jour = (x: Partial<JourPerso> = {}): JourPerso => ({
  jour: "2027-01-05",
  ferme: false,
  repas_non_fourni: false,
  mot: null,
  envoye_le: null,
  lignes: [],
  prevu: [],
  ...x,
});

describe("Ma journée", () => {
  it("rien d'envoyé : remplie avec le prévu ; les congés partent sans horaire", () => {
    const b = brouillonDuJour(
      jour({
        prevu: [
          {
            affaire: AFF,
            code: null,
            lieu: "terrain",
            etape: "Montage",
            chef: "Raoul",
            debut: "08:00",
            fin: "17:00",
            pause: 60,
            heures: 8,
            nuit: 0,
            sur: true,
          },
          { affaire: null, code: "conge", lieu: null, etape: null, chef: null },
        ],
      }),
    );
    expect(lignesAEnvoyer(b)).toEqual([
      {
        affaire_id: "a1",
        debut: "08:00",
        fin: "17:00",
        pause: 60,
        lieu: "terrain",
        etape: "Montage",
      },
      { code: "conge" },
    ]);
    expect(totauxBrouillon(b)).toEqual({ total: 8, nuit: 0 });
    expect(repasPossible(b)).toBe(true);
  });
  it("déjà envoyée : seulement ce qui est enregistré ; les lignes validées restent hors de l'envoi", () => {
    const l = {
      genre: "affaire" as const,
      affaire: AFF,
      code: null,
      lieu: "atelier" as const,
      etape: null,
      debut: "08:00",
      fin: "12:00",
      pause: 0,
      heures: 4,
      nuit: 0,
      motif: null,
      chef: null,
    };
    const b = brouillonDuJour(
      jour({
        envoye_le: "x",
        lignes: [
          { ...l, id: "v", statut: "valide", affaire: { ...AFF, id: "a2" } },
          { ...l, id: "s", statut: "soumis" },
        ],
        prevu: [{ affaire: AFF, code: null, lieu: "terrain", etape: null, chef: null }],
      }),
    );
    expect(b.lignes.map((x) => x.id)).toEqual(["v", "s"]);
    expect(lignesAEnvoyer(b)).toEqual([
      { affaire_id: "a1", debut: "08:00", fin: "12:00", pause: 0, lieu: "atelier" },
    ]);
  });
});

const base = {
  personne: "Nina Test",
  prenom: "Nina",
  metier: null,
  metier_id: null,
  regime: "permanent",
  apprenti: false,
  genre: "affaire" as const,
  affaire: AFF,
  code: null,
  lieu: "terrain" as const,
  etape: "Montage",
  motif: null,
  source: "telephone",
  chef: null,
  chef_titre: null,
  droit: "valider" as const,
  ailleurs: false,
  repas_non_fourni: false,
  mot: null,
  dispo: null,
  prevu: { debut: "08:00", fin: "17:00", pause: 60, heures: 8 },
};
const feuille = (x: Partial<LigneFeuille>): LigneFeuille => {
  const l = {
    ...base,
    employe_id: "e1",
    id: null,
    debut: null,
    fin: null,
    pause: null,
    heures: null,
    nuit: null,
    statut: null,
    ...x,
  } as LigneFeuille;
  return { ...l, cle: cleLigne(l) };
};

describe("Feuille du jour", () => {
  const recue = feuille({
    id: "l1",
    debut: "08:00",
    fin: "17:00",
    pause: 60,
    heures: 8,
    statut: "soumis",
  });
  const rien = feuille({ employe_id: "e2" });
  it("une personne qui a envoyé est cochée, une personne sans envoi non", () => {
    expect([saisieInitiale(recue).on, saisieInitiale(rien).on]).toEqual([true, false]);
  });
  it("valider, corriger, saisir ; une ligne reçue non cochée n'est pas touchée", () => {
    expect(gestesDuJour("2027-01-05", [recue, rien], {})).toEqual([{ type: "valider", id: "l1" }]);
    expect(
      gestesDuJour("2027-01-05", [recue, rien], {
        [recue.cle]: { ...saisieInitiale(recue), fin: "18:00", repas: true },
        [rien.cle]: { ...saisieInitiale(rien), on: true },
      }),
    ).toEqual([
      { type: "corriger", id: "l1", debut: "08:00", fin: "18:00", pause: 60 },
      {
        type: "saisir",
        employe_id: "e2",
        jour: "2027-01-05",
        affaire_id: "a1",
        debut: "08:00",
        fin: "17:00",
        pause: 60,
        lieu: "terrain",
        etape: "Montage",
      },
      { type: "repas", employe_id: "e1", jour: "2027-01-05", valeur: true },
    ]);
    expect(
      gestesDuJour("2027-01-05", [recue], {
        [recue.cle]: { ...saisieInitiale(recue), on: false, fin: "18:00" },
      }),
    ).toEqual([]);
    expect(gestesDuJour("2027-01-05", [{ ...recue, droit: "voir" }], {})).toEqual([]);
    expect(
      resumeJour([recue, rien, { ...recue, cle: "autre", employe_id: "e3", droit: "voir" }], {}),
    ).toEqual({ personnes: 1, total: 8, sans: 1 });
  });
});

describe("Une deuxième ligne pour la même personne", () => {
  const autre = { id: "a2", numero: "6101", nom: "Décor fictif" };
  const ajoutee = feuille({ affaire: autre, ajoutee: true, repas_non_fourni: true });
  it("ajoutée sur un deuxième chantier : le repas noté sur la première n'est pas renvoyé", () => {
    const premiere = feuille({ id: "l1", statut: "soumis", repas_non_fourni: true });
    const g = gestesDuJour("2027-01-05", [premiere, ajoutee], {}).find((x) => x.type === "saisir");
    expect(g).toMatchObject({ affaire_id: "a2" });
    expect(g).not.toHaveProperty("repas_non_fourni");
  });
  it("le repas ne part que si le chef le change : un autre chef l'a peut-être déjà noté", () => {
    const seule = feuille({ affaire: autre, ajoutee: true });
    expect(gestesDuJour("2027-01-05", [seule], {})[0]).not.toHaveProperty("repas_non_fourni");
    expect(
      gestesDuJour("2027-01-05", [seule], {
        [seule.cle]: { ...saisieInitiale(seule), repas: true },
      })[0],
    ).toMatchObject({ type: "saisir", repas_non_fourni: true });
  });
  const matin = feuille({
    id: "l1",
    debut: "08:00",
    fin: "12:00",
    pause: 0,
    heures: 4,
    nuit: 0,
    statut: "soumis",
  });
  it("commence où la première finit, sauf si son horaire prévu est libre", () => {
    expect(horairesSuite(null, [matin])).toEqual({ debut: "12:00", fin: "17:00", pause: 0 });
    expect(horairesSuite(null, [{ debut: "08:00", fin: "18:00" }])).toEqual({
      debut: "18:00",
      fin: "19:00",
      pause: 0,
    });
    expect(horairesSuite({ debut: "14:00", fin: "20:00", heures: 6 }, [matin])).toBeNull();
    expect(horairesSuite(null, [])).toBeNull();
    expect(horairesSuite(null, [{ debut: "16:00", fin: "02:00" }])).toBeNull();
  });
  it("deux lignes au même moment : dit sur celle que le chef ajoute ou change", () => {
    const soir = feuille({ affaire: autre, ajoutee: true, prevu: null });
    const a = (x: object) => ({ [soir.cle]: { ...saisieInitiale(soir), ...x } });
    expect(chevauchements([matin, soir], a({ debut: "12:00" }))).toEqual({});
    expect(chevauchements([matin, soir], a({ debut: "10:00" }))).toEqual({
      [soir.cle]: "7014, 8 h à 12 h",
    });
    expect(chevauchements([matin, soir], a({ debut: "10:00", on: false }))).toEqual({});
    expect(chevauchements([matin, { ...soir, employe_id: "e2" }], a({ debut: "10:00" }))).toEqual(
      {},
    );
  });
  it("le repas se demande sur les heures de la journée, pas de la ligne", () => {
    const soir = feuille({ affaire: autre, ajoutee: true, debut: "12:00", fin: "17:00", pause: 0 });
    expect(heuresDeJour("e1", [matin, soir], {})).toBe(9);
    expect(heuresDeJour("e2", [matin, soir], {})).toBe(0);
  });
});

describe("Pas prévus, et rien reçu", () => {
  const p = (x: object) => x as SansNouvelles["personnes"][number];
  it("dit la dernière trace, la plus récente", () => {
    expect(derniereTrace(p({ heures_le: "2027-01-08", prevu_le: "2027-01-05" }))).toBe(
      "dernières heures le 8 janvier",
    );
    expect(derniereTrace(p({ heures_le: null, prevu_le: "2026-12-01" }))).toBe(
      "au planning le 1er décembre",
    );
    expect(derniereTrace(p({ heures_le: null, prevu_le: null }))).toBe("vient de s'inscrire");
  });
  it("demande sans accuser", () => {
    expect(messageSansNouvelles("Nina", "du 4 au 10 janvier", "lien")).toBe(
      "Bonjour Nina, si vous avez travaillé chez SET UP du 4 au 10 janvier, il manque vos heures. Vous pouvez les envoyer ici : lien Sinon, rien à faire. Merci !",
    );
  });
});

describe("Semaine et semaine prochaine", () => {
  it("alertes de la semaine", () => {
    const p = {
      manques: ["2027-01-05"],
      plus_46: true,
      plus_12: true,
      lignes: [{ jour: "2027-01-07", droit: "voir", statut: "soumis", heures: 13 }],
    } as unknown as PersonneSemaine;
    expect(alertesSemaine(p)).toEqual(["il manque mardi", "plus de 46 h", "plus de 12 h jeudi"]);
  });
  it("une absence et presque toute une journée : à regarder avant de valider", () => {
    const p = (heures: number, code = "conge") =>
      ({
        manques: [],
        plus_46: false,
        plus_12: false,
        lignes: [
          { jour: "2027-01-05", droit: "valider", id: "a", code, statut: "soumis", heures: 0 },
          { jour: "2027-01-05", droit: "valider", id: "b", code: null, statut: "soumis", heures },
        ],
      }) as unknown as PersonneSemaine;
    expect(alertesSemaine(p(4))).toEqual([]);
    expect(alertesSemaine(p(8))).toEqual(["absence et heures le même jour, mardi"]);
    expect(alertesSemaine(p(8, "absent"))).toEqual(["absence et heures le même jour, mardi"]);
    expect(alertesSemaine(p(8, "ecole"))).toEqual([]);
  });
  it("libres : dispo qui convient à l'horaire, rien de prévu, pas d'absence", () => {
    const p = (id: string, x: Partial<PersonneProchaine["jours"][number]>): PersonneProchaine =>
      ({
        employe_id: id,
        personne: id,
        prenom: id,
        jours: [{ jour: "2027-01-12", dispo: "journee", absence: null, prevu: [], ...x }],
      }) as unknown as PersonneProchaine;
    const equipe = [
      p("libre", {}),
      p("tout", { dispo: "tout" }),
      p("soir", { dispo: "soiree" }),
      p("pris", { prevu: ["7014"] }),
      p("absent", { absence: "conge" }),
      p("muet", { dispo: null }),
      p("deja", {}),
    ];
    const b = {
      jour: "2027-01-12",
      soir: false,
      prevus: [{ employe_id: "deja" }],
      demandes: [],
    } as unknown as Besoin;
    expect(personnesLibres(b, equipe).map((x) => x.employe_id)).toEqual(["libre", "tout"]);
    expect(personnesLibres({ ...b, soir: true }, equipe).map((x) => x.employe_id)).toEqual([
      "tout",
      "soir",
    ]);
  });
  it("CSV : BOM, point-virgule, virgule décimale, pas de formule", () => {
    expect(
      csv([
        ["Nom", "Total"],
        ["=1+1", 7.5],
      ]),
    ).toBe("\uFEFFNom;Total\r\n'=1+1;7,5");
  });
});

describe("Retouches d'écran", () => {
  it("« d' » ou « de » devant un prénom", () => {
    expect(["Omar", "Yanis", "Yves", "Hugo", "Hamza", "Élise"].map(dePrenom)).toEqual([
      "d'Omar",
      "de Yanis",
      "d'Yves",
      "d'Hugo",
      "de Hamza",
      "d'Élise",
    ]);
  });
  it("un deuxième chantier commence où le premier finit, sans pause", () => {
    const neuve = (apres?: string) => {
      const l = ligneNeuve("c", { affaire: AFF }, apres);
      return [l.debut, l.fin, l.pause];
    };
    expect(neuve("12:00")).toEqual(["12:00", "17:00", 0]);
    expect(neuve("18:00")).toEqual(["18:00", "19:00", 0]);
    expect(neuve()).toEqual(["08:00", "17:00", 60]);
  });
  it("les milliers d'heures sont séparés par une espace fine", () => {
    expect(duree(2778.25)).toBe("2\u202f778 h 15");
  });
  it("relance : « du » pour un jour, « des » pour plusieurs", () => {
    expect(messageRelanceHeures("Nina", ["2027-02-09"], "lien")).toBe(
      "Bonjour Nina, il manque vos heures du mardi 9. Vous pouvez les envoyer ici : lien Merci !",
    );
    expect(messageRelanceHeures("Nina", ["2027-02-10", "2027-02-09"], "lien")).toBe(
      "Bonjour Nina, il manque vos heures des mardi 9 et mercredi 10. Vous pouvez les envoyer ici : lien Merci !",
    );
  });
});

describe("Les renforts de la veille", () => {
  const renfort = (x: Partial<Renfort> = {}): Renfort => ({
    id: "r1",
    affaire: AFF,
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
    mot: null,
    par: null,
    maj: "2027-01-11T18:00:00Z",
    ...x,
  });
  it("ne propose que ce qui n'est pas déjà noté : même chantier, même société, même début", () => {
    const hier = [renfort(), renfort({ id: "r2", debut: "18:00", fin: "23:00" })];
    expect(renfortsAReprendre(hier, [renfort({ id: "r3" })]).map((r) => r.id)).toEqual(["r2"]);
    expect(renfortsAReprendre(hier, [])).toHaveLength(2);
  });
  it("reprend la même ligne un autre jour, comme une déclaration neuve", () => {
    const g = renfortLeJour(renfort(), "2027-01-12");
    expect(g).toEqual({
      type: "renfort",
      jour: "2027-01-12",
      affaire_id: "a1",
      societe_id: "s1",
      genre: "road",
      lieu: "terrain",
      metier_id: 6,
      nombre: 4,
      debut: "08:00",
      fin: "17:00",
      pause: 60,
    });
  });
  it("compte au singulier et au pluriel", () => {
    expect(nbRenforts("road", 4)).toBe("4 roads");
    expect(nbRenforts("interim", 1)).toBe("1 intérimaire");
  });
});
