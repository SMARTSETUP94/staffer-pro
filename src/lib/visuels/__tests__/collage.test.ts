// Lot 2.31 : des lignes collées, écrites de façons différentes. Une ligne douteuse est montrée, jamais devinée.
import { describe, expect, it } from "vitest";
import { dimensionsPiece, lireCollage, lireLigne } from "../collage";

const comprises: [string, { nom: string; largeur_mm: number; hauteur_mm: number; exemplaires?: number; matiere?: string; finition?: string }][] = [
  ["Panneau A 2400x1200 x2 mat", { nom: "Panneau A", largeur_mm: 2400, hauteur_mm: 1200, exemplaires: 2, finition: "mat" }],
  ["Kakemono entrée 2,40 x 1,20 m", { nom: "entrée", largeur_mm: 2400, hauteur_mm: 1200, matiere: "Kakemono" }],
  ["Fond de scène L2400 H1200", { nom: "Fond de scène", largeur_mm: 2400, hauteur_mm: 1200 }],
  ["Bandeau 2400*1200 ép. 3", { nom: "Bandeau", largeur_mm: 2400, hauteur_mm: 1200, matiere: "ép. 3 mm" }],
  ["Totem, 600 x 1800 mm, 3 ex, brillant", { nom: "Totem", largeur_mm: 600, hauteur_mm: 1800, exemplaires: 3, finition: "brillant" }],
  ["Cimaise B\t2400\t1200\t2\tPVC\tmat", { nom: "Cimaise B", largeur_mm: 2400, hauteur_mm: 1200, exemplaires: 2, matiere: "PVC", finition: "mat" }],
  ["Cartel;120x80 cm;qté 4;forex", { nom: "Cartel", largeur_mm: 1200, hauteur_mm: 800, exemplaires: 4, matiere: "forex" }],
  ["Mur d'accueil 3 x 2,5 m", { nom: "Mur d'accueil", largeur_mm: 3000, hauteur_mm: 2500 }],
  ["- Vitrine nord 1500 × 900 mm ×5", { nom: "Vitrine nord", largeur_mm: 1500, hauteur_mm: 900, exemplaires: 5 }],
  ["2x Affiche 1189x841", { nom: "Affiche", largeur_mm: 1189, hauteur_mm: 841, exemplaires: 2 }],
  ["Stand 12 : 2000x1000 dibond satiné", { nom: "Stand 12", largeur_mm: 2000, hauteur_mm: 1000, matiere: "dibond", finition: "satiné" }],
  ["Signalétique 40cm x 60cm 10 exemplaires adhésif", { nom: "Signalétique", largeur_mm: 400, hauteur_mm: 600, exemplaires: 10, matiere: "adhésif" }],
  ["Largeur 1200 Hauteur 2000 Porte bâche", { nom: "Porte", largeur_mm: 1200, hauteur_mm: 2000, matiere: "bâche" }],
  ["Arche 2,4m x 2,1m, vinyle, recto verso", { nom: "Arche", largeur_mm: 2400, hauteur_mm: 2100, matiere: "vinyle", finition: "recto verso" }],
  // Des quantités : écrites autrement que les cotes, après une unité, devant le nom, ou dites en toutes lettres.
  ["Panneau G 2400x1200 x2", { nom: "Panneau G", largeur_mm: 2400, hauteur_mm: 1200, exemplaires: 2 }],
  ["Dalle 12 x 12 cm x 50", { nom: "Dalle", largeur_mm: 120, hauteur_mm: 120, exemplaires: 50 }],
  ["2 x Panneau 2400 x 1200", { nom: "Panneau", largeur_mm: 2400, hauteur_mm: 1200, exemplaires: 2 }],
  ["Panneau H 2400 x 1200 x2", { nom: "Panneau H", largeur_mm: 2400, hauteur_mm: 1200, exemplaires: 2 }],
  ["Panneau I 2400 x 1200 x 19 ex", { nom: "Panneau I", largeur_mm: 2400, hauteur_mm: 1200, exemplaires: 19, finition: "" }],
  ["Panneau J 2400x1200x19 exemplaires", { nom: "Panneau J", largeur_mm: 2400, hauteur_mm: 1200, exemplaires: 19, finition: "" }],
  ["Panneau K 2400 x 1200 ép. 19 mm", { nom: "Panneau K", largeur_mm: 2400, hauteur_mm: 1200, matiere: "ép. 19 mm" }],
  // Quand il ne reste que la matière, elle sert de nom.
  ["Bâche 3,20 x 2,00 m", { nom: "Bâche", largeur_mm: 3200, hauteur_mm: 2000, matiere: "Bâche" }],
];
const douteuses = [
  "Panneau C 240x120", "Panneau D 800 x 600 x2", "Logo central, à voir", "Panneau E 2400x1200 x2 3 ex", "2400x1200",
  "Panneau F 2400x1200 et 600x400 mm", "Panneau G 2400x1200 mm 35",
];

describe("collage", () => {
  it.each([
    ["Panneau 2400 x 1200 x 19", "19"], ["Panneau 2400x1200x19", "19"], ["Panneau 2400 x 1200 x 19 mm", "19"],
    ["Panneau 2400*1200*3, PVC", "3"], ["Panneau 2,40 × 1,20 × 3 m", "3"],
  ])("« %s » : épaisseur ou quantité, on demande", (texte, n) => {
    const lue = lireLigne(texte);
    expect(lue.ligne).toBeNull();
    expect(lue.raison).toBe(`Épaisseur ou quantité ? Écrivez « ép. ${n} mm » ou « ${n} ex ».`);
  });
  it.each(comprises)("comprend « %s »", (texte, attendu) => {
    const lue = lireLigne(texte);
    expect(lue.raison).toBe("");
    expect(lue.ligne).toMatchObject({ exemplaires: 1, ...attendu });
  });
  it.each(douteuses)("montre sans deviner « %s »", (texte) => {
    const lue = lireLigne(texte);
    expect(lue.ligne).toBeNull();
    expect(lue.raison).not.toBe("");
  });
  it("lit vingt lignes et plus d'un coup, sans les lignes vides", () => {
    const toutes = [...comprises.map(([t]) => t), ...douteuses];
    expect(toutes.length).toBeGreaterThanOrEqual(20);
    expect(lireCollage(toutes.join("\n\n"))).toHaveLength(toutes.length);
  });
  it("propose la dimension d'une pièce seulement quand son unité est claire", () => {
    expect(dimensionsPiece("1200 × 800 × 240 mm")).toEqual({ largeur_mm: 1200, hauteur_mm: 800 });
    expect(dimensionsPiece("2,4 x 1,2 m")).toEqual({ largeur_mm: 2400, hauteur_mm: 1200 });
    expect(dimensionsPiece("240 x 120")).toBeNull();
    expect(dimensionsPiece("voir plan")).toBeNull();
  });
});
