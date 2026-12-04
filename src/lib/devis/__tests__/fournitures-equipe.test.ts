import { describe, expect, it } from "vitest";
import { classerLibre, classerMateriau, contientMontant, designationSansPrix, retirerMontants } from "../fournitures-equipe";
import { cellulesAvecMontant, construireExportEquipe, fournituresPdf, syntheseEquipePdf, type DonneesEquipe, type LibreEquipe } from "../export-equipe";

const libre = (categorie: string, designation: string, x: Partial<{ forfait_cle: string | null; quantite: number; negatif: boolean }> = {}) =>
  classerLibre({ categorie, designation, forfait_cle: x.forfait_cle ?? null, quantite: x.quantite ?? 1, negatif: x.negatif ?? false });

describe("Fournitures équipe : catégories reprises", () => {
  it("achat, sous-traitance et location sortent sous leur catégorie", () => {
    expect(libre("achat", "Cadre 1000 x 700 mm").categorie).toBe("Achat");
    expect(libre("sous_traitance", "Découpe laser 165 pièces acier 8 mm").categorie).toBe("Sous-traitance");
    expect(libre("location", "Location 12 praticables").categorie).toBe("Location");
  });

  it("un matériau du catalogue sort en « Matériau »", () => {
    expect(classerMateriau({ designation: "Médium 19 mm", quantite: 3 }).categorie).toBe("Matériau");
  });
});

describe("Fournitures équipe : exclusions communes", () => {
  it("quantité à 0 : jamais listée, quelle que soit la catégorie", () => {
    expect(libre("achat", "Tasseau sapin", { quantite: 0 }).motif).toBe("quantite_nulle");
    expect(classerMateriau({ designation: "Médium 19 mm", quantite: 0 }).motif).toBe("quantite_nulle");
  });

  it("ligne de régularisation négative : écartée", () => {
    expect(libre("achat", "Reprise panneau", { negatif: true }).motif).toBe("regularisation");
    expect(classerMateriau({ designation: "Médium 19 mm", quantite: 2, negatif: true }).motif).toBe("regularisation");
  });

  it("désignation vide ou « Ligne libre » : écartée", () => {
    expect(libre("achat", "  ").motif).toBe("sans_designation");
    expect(libre("achat", "Ligne libre").motif).toBe("sans_designation");
  });

  it("forfaits à clé (repas, frais horaires, coursier, semi-remorque) : toujours dehors", () => {
    for (const cle of ["repas", "frais_horaire", "coursier_22m3", "semi_remorque"]) expect(libre("forfait", "Forfait", { forfait_cle: cle }).motif).toBe("forfait_financier");
  });

  it("frais, remises, majorations, régularisations : dehors même en achat ou sous-traitance", () => {
    for (const d of ["Frais techniques", "Remise commerciale", "Majoration de nuit 25 %", "Régularisation", "Provision métrés 15 %", "Repas équipe"]) {
      expect(libre("achat", d).motif).toBe("financier");
      expect(libre("sous_traitance", d).motif).toBe("financier");
    }
  });

  it("plus-value ou moins-value : écart de prix en forfait, fourniture en achat ou sous-traitance", () => {
    expect(libre("forfait", "Moins-value moquette").motif).toBe("financier");
    expect(libre("forfait", "Plus-value fabrication et finitions").motif).toBe("financier");
    expect(libre("sous_traitance", "Plus-value toile occultante 48 m²").categorie).toBe("Sous-traitance");
  });

  it("« remise en peinture » n'est pas une remise de prix", () => {
    expect(libre("location", "Location et remise en peinture").categorie).toBe("Location");
  });
});

describe("Décision A : forfaits sans clé", () => {
  it("repris en « Achat » quand la désignation contient un mot de matière", () => {
    for (const d of ["Rouleau moquette aiguilletée noire", "Sol PVC Smoothy noir", "Films neutres", "Médium 19 mm, contreplaqué 18 mm et peinture", "Fourniture rotolocks (8 pièces) et quincaillerie", "LED anneau", "Logo laiton"]) {
      expect(libre("forfait", d)).toEqual({ categorie: "Achat", motif: null });
    }
  });

  it("les autres forfaits restent dehors", () => {
    for (const d of ["Suivi de projet", "Montage + démontage", "Stockage mensuel 25 m²", "Études", "Permanence", "PSE1", "Conception scénographie + graphisme"]) {
      expect(libre("forfait", d).motif).toBe("forfait_sans_matiere");
    }
  });

  it("un forfait qui compte des heures n'est pas une fourniture, même s'il nomme une matière", () => {
    expect(libre("forfait", "Peinture - nombre d'heures").motif).toBe("forfait_sans_matiere");
    expect(libre("forfait", "Métallerie - heures").motif).toBe("forfait_sans_matiere");
  });
});

describe("Décision B : lignes « Budget matériaux »", () => {
  it("gardées en achat comme en forfait", () => {
    expect(libre("achat", "Budget matériaux (apprêt, laque RAL 9010, enduits, abrasifs)").categorie).toBe("Achat");
    expect(libre("forfait", "Budget matériaux").categorie).toBe("Achat");
  });

  it("sortent sans montant", () => {
    expect(designationSansPrix("Budget matériaux – 1 250 € HT")).toBe("Budget matériaux");
    expect(designationSansPrix("Budget matériaux (bois et quincaillerie, 3 400,50 €)")).toBe("Budget matériaux (bois et quincaillerie)");
  });
});

describe("Décision C : transport", () => {
  it("exclu en achat, sous-traitance et forfait", () => {
    for (const cat of ["achat", "sous_traitance", "forfait"]) {
      for (const d of ["Transport aller porteur 20 m³", "Livraison et mise en place", "Camion 22 m³ avec chauffeur", "Semi-remorque retour", "Coursier 20 m³"]) expect(libre(cat, d).motif).toBe("transport");
    }
  });

  it("gardé dans les locations", () => {
    expect(libre("location", "Location de nacelle, transport inclus").categorie).toBe("Location");
    expect(libre("location", "Camion 22 m³ avec chauffeur").categorie).toBe("Location");
  });

  it("« support » ou « porte » ne sont pas du transport", () => {
    expect(libre("achat", "Support d'impression et porte coulissante").categorie).toBe("Achat");
  });
});

describe("Aucun montant dans les désignations", () => {
  it.each([
    ["Médium M1 10 mm (SM Bois, 98,65 €/panneau 2800 × 2070)", "Médium M1 10 mm (SM Bois, 2800 × 2070)"],
    ["Cadre 1000 x 700 mm (40 € TTC)", "Cadre 1000 x 700 mm"],
    ["Moquette tuftée RDC 130 m² (28,35 €/m², prix D-0000)", "Moquette tuftée RDC 130 m²"],
    ["Laque (matière) – 15 €/m²", "Laque (matière)"],
    ["Ruban LED 24V 5 m – Fournisseur 54,90 € TTC (exemple.fr)", "Ruban LED 24V 5 m – Fournisseur (exemple.fr)"],
    ["Cornière alu 50x50x5 – prix public web (20,60 € TTC/ml), à négocier", "Cornière alu 50x50x5"],
    ["Embouts carrés 40 × 40 noirs – prix web « à partir de 0,25 € HT »", "Embouts carrés 40 × 40 noirs"],
    ["Peinture RAL 9010 25 € le pot", "Peinture RAL 9010 le pot"],
    ["Panneau 1 250,00 € / u", "Panneau"],
    ["Tissu importé £12.50 / m", "Tissu importé"],
    ["Visserie $ 8", "Visserie"],
    ["Toile (prix à confirmer)", "Toile"],
    ["Ampoule LED globe (Enseigne, 6,99 € TTC soit 5,83 € HT)", "Ampoule LED globe (Enseigne)"],
    ["Usinage des panneaux plaqués (11.6 m² × 320 €)", "Usinage des panneaux plaqués (11.6 m²)"],
    ["Pliage sous-traité : 4 plis par stèle à 10,10 € HT (16 stèles)", "Pliage sous-traité : 4 plis par stèle (16 stèles)"],
    ["Contreplaqué 18 mm", "Contreplaqué 18 mm"],
  ])("%s → %s", (avant, apres) => {
    expect(designationSansPrix(avant)).toBe(apres);
    expect(contientMontant(designationSansPrix(avant))).toBe(false);
  });

  it("un texte libre perd ses montants mais garde sa phrase", () => {
    expect(retirerMontants("Habillage complet, budget 1 200 € HT, pose comprise")).toBe("Habillage complet, budget, pose comprise");
    expect(retirerMontants("Hauteur 2400 mm, 3 faces")).toBe("Hauteur 2400 mm, 3 faces");
  });
});

/** Devis fictif : un objet, une option non retenue, une ligne à la corbeille. */
const L = (x: Partial<LibreEquipe> & { designation: string; categorie: string }): LibreEquipe =>
  ({ ligne_id: "o1", unite: "u", quantite: 1, par_unite: false, heures_info: null, metier_id: null, forfait_cle: null, negatif: false, ...x });
const d: DonneesEquipe = {
  numero: "9999", version: 1, libelle: "Stand fictif (budget 12 000 €)", client: "Client fictif", affaire: "9999 · Fictif",
  date_devis: "2026-12-01", date_validite: "2026-12-31", total_ht: 12000, net_ht: 12000,
  lignes: [
    { id: "o1", parent_id: null, type: "objet", ordre: 1, libelle: "Comptoir", quantite: 2, descriptif_client: "Comptoir laqué, valeur 3 000 € pièce" },
    { id: "op", parent_id: null, type: "option", ordre: 2, libelle: "Éclairage", quantite: 1, option_incluse: false },
    { id: "o2", parent_id: "op", type: "objet", ordre: 1, libelle: "Rampe", quantite: 1 },
  ],
  heures: [],
  materiaux: [
    { ligne_id: "o1", designation: "Médium fictif 19 mm (Fournisseur, 98,65 €/panneau 2800 × 2070)", fournisseur: "Fournisseur", ref: "MF19", unite: "panneau", quantite: 3, epaisseur_mm: 19, longueur_mm: 2800, largeur_mm: 2070 },
    { ligne_id: "o1", designation: "Tasseau à zéro", fournisseur: null, ref: null, unite: "ml", quantite: 0 },
    { ligne_id: "zz", designation: "Corbeille", fournisseur: null, ref: null, unite: "u", quantite: 1 },
  ],
  libres: [
    L({ categorie: "location", designation: "Nacelle 12 m, transport inclus", unite: "jour", quantite: 2 }),
    L({ categorie: "sous_traitance", designation: "Thermolaquage noir mat", unite: "ens" }),
    L({ categorie: "achat", designation: "Poignées laiton (prix public 12,90 € TTC)", unite: "u", quantite: 4, par_unite: true }),
    L({ categorie: "forfait", designation: "Budget matériaux" }),
    L({ categorie: "forfait", designation: "Suivi de projet" }),
    L({ categorie: "forfait", designation: "Repas", forfait_cle: "repas", quantite: 6 }),
    L({ categorie: "achat", designation: "Transport aller" }),
    L({ categorie: "achat", designation: "Régularisation", negatif: true }),
    L({ categorie: "achat", designation: "Quincaillerie", quantite: 0 }),
    L({ ligne_id: "o2", categorie: "achat", designation: "Ruban LED 5 m – 54,90 €", unite: "u", quantite: 2 }),
    L({ ligne_id: "zz", categorie: "achat", designation: "Achat à la corbeille" }),
  ],
  metiers: [],
};
const res = construireExportEquipe(d);

describe("Feuille « Fournitures » de la version équipe", () => {
  it("regroupe par objet, dans l'ordre Matériau, Achat, Sous-traitance, Location", () => {
    expect(res.fournitures[0]).toEqual(["N°", "Objet", "Catégorie", "Désignation", "Fournisseur", "Réf", "Unité", "Épaisseur (mm)", "Longueur (mm)", "Largeur (mm)", "Quantité", "Inclus"]);
    expect(res.fournitures.slice(1).map((l) => [l[0], l[2], l[3]])).toEqual([
      ["1", "Matériau", "Médium fictif 19 mm (Fournisseur, 2800 × 2070)"],
      ["1", "Achat", "Poignées laiton"],
      ["1", "Achat", "Budget matériaux"],
      ["1", "Sous-traitance", "Thermolaquage noir mat"],
      ["1", "Location", "Nacelle 12 m, transport inclus"],
      ["2.1", "Achat", "Ruban LED 5 m"],
    ]);
  });

  it("donne unité, dimensions et quantité ; fournisseur « — » quand il n'est pas connu", () => {
    expect(res.fournitures[1]).toEqual(["1", "1 Comptoir", "Matériau", "Médium fictif 19 mm (Fournisseur, 2800 × 2070)", "Fournisseur", "MF19", "panneau", 19, 2800, 2070, 3, "oui"]);
    // Achat « par unité » : 4 poignées × 2 comptoirs.
    expect(res.fournitures[2]).toEqual(["1", "1 Comptoir", "Achat", "Poignées laiton", "—", "—", "u", "—", "—", "—", 8, "oui"]);
  });

  it("une option non retenue reste listée et marquée, comme dans le reste de l'export", () => {
    expect(res.fournitures.at(-1)?.at(-1)).toBe("non (option)");
    expect(fournituresPdf(res).at(-1)).toMatchObject({ objet: "2.1 Rampe", hors_total: true });
  });

  it("compte ce qui est repris et ce qui est laissé de côté, avec le motif", () => {
    expect(res.fiche.nb_fournitures).toBe(6);
    expect(res.fiche.fournitures_par_categorie).toEqual([{ categorie: "Matériau", nombre: 1 }, { categorie: "Achat", nombre: 3 }, { categorie: "Sous-traitance", nombre: 1 }, { categorie: "Location", nombre: 1 }]);
    expect(Object.fromEntries(res.fiche.fournitures_exclues.map((x) => [x.motif, x.nombre]))).toEqual(
      { quantite_nulle: 2, forfait_sans_matiere: 1, forfait_financier: 1, transport: 1, regularisation: 1 });
    // Les éléments d'une ligne à la corbeille ne sont ni listés ni comptés comme exclus : ils sont « ignorés ».
    expect(res.fiche.nb_ignores).toBe(2);
  });

  it("aucun montant dans aucune feuille, ni dans la synthèse et les fournitures du PDF", () => {
    expect(cellulesAvecMontant(res)).toEqual([]);
    const pdf = [...syntheseEquipePdf(res).flat(), ...fournituresPdf(res).flatMap((g) => [g.objet, ...g.lignes.flat()])];
    expect(pdf.filter(contientMontant)).toEqual([]);
    expect(JSON.stringify([res.synthese, res.descriptions, res.objets, res.detail, res.fournitures])).not.toMatch(/12000|98,65|54,90|12,90|3 000/);
  });
});
