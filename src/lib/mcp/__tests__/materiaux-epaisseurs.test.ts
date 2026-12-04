import { describe, expect, it } from "vitest";
import { z } from "zod";
import { apercuEpaisseurs, avecEpaisseurs, devisSchemas, elementsVises, idsMateriaux } from "../devis";

const uuid = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`;
const remplir = z.object(devisSchemas.devis_remplir);
const base = { devis_id: uuid(1), mode: "conversation" as const };
const INFOS = [
  { id: uuid(19), produit: "Panneau fictif", format_texte: "2800×2070", unite: "m²", epaisseur_mm: 19, longueur_mm: 2800, largeur_mm: 2070, epaisseurs: [30, 12, 19, 19] },
  { id: uuid(27), produit: "Tasseau fictif", format_texte: "27×27", unite: "ml", epaisseur_mm: 27, longueur_mm: 2400, largeur_mm: null, epaisseurs: [27] },
];

describe("devis_remplir : épaisseur attendue d'un matériau", () => {
  it("accepte epaisseur_mm et epaisseur_supposee sur un matériau du catalogue", () => {
    expect(remplir.safeParse({ ...base, lignes: [{ ligne_id: uuid(2), materiaux: [{ materiau_id: uuid(19), quantite: 2, epaisseur_mm: 19, epaisseur_supposee: true }] }] }).success).toBe(true);
  });
  it("refuse une épaisseur sur une ligne hors catalogue (elle se met dans la désignation)", () => {
    expect(remplir.safeParse({ ...base, lignes: [{ ligne_id: uuid(2), materiaux: [{ designation: "Vis fictives", quantite: 2, epaisseur_mm: 4 }] }] }).success).toBe(false);
  });
  it("refuse une épaisseur nulle, négative ou non numérique", () => {
    for (const e of [0, -19, "19"]) expect(remplir.safeParse({ ...base, lignes: [{ ligne_id: uuid(2), materiaux: [{ materiau_id: uuid(19), quantite: 1, epaisseur_mm: e }] }] }).success).toBe(false);
  });
  it("remplacement d'un matériau : épaisseur acceptée avec materiau_id, refusée sans", () => {
    const mod = (champs: Record<string, unknown>) => remplir.safeParse({ ...base, modifications: [{ cible: "materiau", id: uuid(3), champs }] }).success;
    expect(mod({ materiau_id: uuid(19), epaisseur_mm: 19 })).toBe(true);
    expect(mod({ quantite: 3 })).toBe(true);
    expect(mod({ quantite: 3, epaisseur_mm: 19 })).toBe(false);
    expect(mod({ epaisseur_supposee: true })).toBe(false);
  });
});

describe("materiaux_rechercher : autres épaisseurs du même produit", () => {
  const rows = [{ id: uuid(19), produit: "Panneau fictif", epaisseur_mm: 19 }, { id: uuid(27), produit: "Tasseau fictif", epaisseur_mm: 27 }, { id: uuid(99), produit: "Inconnu" }];
  it("liste triée et dédoublonnée, avec l'indication « à préciser » à partir de deux épaisseurs", () => {
    const r = avecEpaisseurs(rows, INFOS) as Record<string, unknown>[];
    expect(r[0]).toMatchObject({ epaisseurs_disponibles_mm: [12, 19, 30], epaisseur_a_preciser: true });
    expect(r[1]).toMatchObject({ epaisseurs_disponibles_mm: [27], epaisseur_a_preciser: false });
    expect(r[2]).toEqual(rows[2]);
  });
  it("base sans la fonction (avant migration) : résultats inchangés", () => expect(avecEpaisseurs(rows, [])).toEqual(rows));
});

describe("aperçu de devis_remplir : épaisseur retenue de chaque matériau", () => {
  const args = {
    lignes: [{ ligne_id: uuid(2), materiaux: [{ materiau_id: uuid(19), quantite: 2, epaisseur_mm: 19, epaisseur_supposee: true }, { designation: "Vis fictives", quantite: 1 }] },
      { type: "objet", materiaux: [{ materiau_id: uuid(27), quantite: 4 }] }],
    modifications: [{ cible: "materiau", id: uuid(3), champs: { materiau_id: uuid(19), epaisseur_mm: 19 } }, { cible: "materiau", id: uuid(4), champs: { quantite: 2 } }, { cible: "heure", id: uuid(5), champs: { heures: 1 } }],
  };
  it("collecte les articles du catalogue visés", () => expect(idsMateriaux(args)).toEqual([uuid(19), uuid(27), uuid(19)]));
  it("liste ajouts et remplacements avec épaisseur retenue, demandée, supposée et autres épaisseurs", () => {
    expect(apercuEpaisseurs(args, INFOS)).toEqual([
      { action: "ajout", materiau_id: uuid(19), article: "Panneau fictif — 2800×2070", dimensions: "ép. 19 mm · 2800 × 2070 mm · m²", epaisseur_retenue_mm: 19, epaisseur_demandee_mm: 19, epaisseur_supposee: true, epaisseurs_disponibles_mm: [12, 19, 30] },
      { action: "ajout", materiau_id: uuid(27), article: "Tasseau fictif — 27×27", dimensions: "ép. 27 mm · 2400 mm · ml", epaisseur_retenue_mm: 27, epaisseur_demandee_mm: null, epaisseur_supposee: false },
      { action: "remplacement", materiau_id: uuid(19), article: "Panneau fictif — 2800×2070", dimensions: "ép. 19 mm · 2800 × 2070 mm · m²", epaisseur_retenue_mm: 19, epaisseur_demandee_mm: 19, epaisseur_supposee: false, epaisseurs_disponibles_mm: [12, 19, 30] },
    ]);
  });
  it("aucun prix ni coût dans l'aperçu des épaisseurs", () => expect(JSON.stringify(apercuEpaisseurs(args, INFOS))).not.toMatch(/prix|cout|coût|coef/i));
  it("avant migration : rien n'est ajouté à l'aperçu", () => expect(apercuEpaisseurs(args, [])).toEqual([]));
  it("« avant » d'un matériau modifié : les dimensions de la ligne sont montrées", () => {
    const lu = { materiaux: [{ id: uuid(3), ligne_id: uuid(2), designation: "Panneau fictif — 2800×2070", epaisseur_mm: 19, longueur_mm: 2800, largeur_mm: 2070, unite: "m²", quantite: 2, prix_achat: 15 }] };
    const [e] = elementsVises(lu, { modifications: [{ cible: "materiau", id: uuid(3), champs: { quantite: 5 } }] });
    expect(e?.avant).toEqual({ ligne_id: uuid(2), designation: "Panneau fictif — 2800×2070", epaisseur_mm: 19, longueur_mm: 2800, largeur_mm: 2070, unite: "m²", quantite: 2 });
  });
});
