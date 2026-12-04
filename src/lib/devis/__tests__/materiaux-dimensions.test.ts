import { describe, expect, it } from "vitest";
import { colonnesDimensions, dimensionsDisponibles, epaisseurAVerifier, epaisseurTexte, ligneDimensions, mentionEpaisseurs, mmTexte, plusieursEpaisseurs } from "../materiaux-dimensions";

describe("ligne de dimensions d'un matériau", () => {
  it("épaisseur, format et unité : « ép. 19 mm · 2800 × 2070 mm · m² »", () => {
    expect(ligneDimensions({ epaisseur_mm: 19, longueur_mm: 2800, largeur_mm: 2070, unite: "m²" })).toBe("ép. 19 mm · 2800 × 2070 mm · m²");
  });
  it("un champ absent n'apparaît pas", () => {
    expect(ligneDimensions({ epaisseur_mm: null, longueur_mm: 2400, largeur_mm: null, unite: "ml" })).toBe("2400 mm · ml");
    expect(ligneDimensions({ epaisseur_mm: 3, unite: null })).toBe("ép. 3 mm");
    expect(ligneDimensions({ largeur_mm: 1220 })).toBe("larg. 1220 mm");
    expect(ligneDimensions({ unite: "u" })).toBe("u");
  });
  it("rien de connu : pas de ligne", () => {
    expect(ligneDimensions({})).toBeNull();
    expect(ligneDimensions({ epaisseur_mm: null, longueur_mm: undefined, largeur_mm: "", unite: "  " })).toBeNull();
  });
  it("jamais « null », « undefined », « NaN » ni zéro", () => {
    for (const m of [{ epaisseur_mm: 0, longueur_mm: "abc", largeur_mm: null, unite: "m²" }, { epaisseur_mm: "19.00", longueur_mm: "2800", largeur_mm: "2070" }]) {
      const t = ligneDimensions(m) ?? "";
      expect(t).not.toMatch(/null|undefined|NaN/);
    }
    expect(ligneDimensions({ epaisseur_mm: 0, longueur_mm: "abc", unite: "m²" })).toBe("m²");
    expect(ligneDimensions({ epaisseur_mm: "19.00", longueur_mm: "2800", largeur_mm: "2070" })).toBe("ép. 19 mm · 2800 × 2070 mm");
  });
  it("décimales à la française, sans zéro inutile", () => {
    expect(mmTexte(0.8)).toBe("0,8"); expect(mmTexte("12.50")).toBe("12,5"); expect(epaisseurTexte(19)).toBe("19 mm"); expect(epaisseurTexte(null)).toBeNull();
  });
});

describe("produit vendu en plusieurs épaisseurs", () => {
  it("mention triée et dédoublonnée", () => {
    expect(mentionEpaisseurs([19, 6, "10", 19, 30, 12, 16, 22])).toBe("existe en 6 · 10 · 12 · 16 · 19 · 22 · 30 mm");
  });
  it("une seule épaisseur ou aucune : pas de mention", () => {
    expect(mentionEpaisseurs([19, 19])).toBeNull(); expect(mentionEpaisseurs([])).toBeNull(); expect(mentionEpaisseurs(null)).toBeNull();
    expect(plusieursEpaisseurs([19])).toBe(false); expect(plusieursEpaisseurs([12, 19])).toBe(true);
  });
});

describe("pastille « épaisseur à vérifier »", () => {
  const ligne = { ajoute_par_mcp: true, epaisseur_supposee: true, epaisseur_verifiee_le: null };
  it("brouillon, ligne de Claude à confirmer, non vérifiée : pastille", () => expect(epaisseurAVerifier(ligne, "brouillon")).toBe(true));
  it.each(["valide", "transfere", "signe", "refuse", "remplace", null])("devis %s : jamais de pastille", (st) => expect(epaisseurAVerifier(ligne, st)).toBe(false));
  it("ligne ajoutée par une personne : pas de pastille", () => expect(epaisseurAVerifier({ ...ligne, ajoute_par_mcp: false }, "brouillon")).toBe(false));
  it("épaisseur confirmée par Claude : pas de pastille", () => expect(epaisseurAVerifier({ ...ligne, epaisseur_supposee: false }, "brouillon")).toBe(false));
  it("après « Vérifié » : pastille levée", () => expect(epaisseurAVerifier({ ...ligne, epaisseur_verifiee_le: "2026-12-04T10:00:00Z" }, "brouillon")).toBe(false));
  it("base sans les nouvelles colonnes : rien ne s'affiche", () => {
    expect(epaisseurAVerifier({}, "brouillon")).toBe(false);
    expect(dimensionsDisponibles({ id: "x", designation: "y" })).toBe(false);
    expect(dimensionsDisponibles({ id: "x", epaisseur_supposee: false })).toBe(true);
  });
});

describe("export interne", () => {
  it("trois colonnes en mm, tiret si inconnu", () => {
    expect(colonnesDimensions({ epaisseur_mm: 19, longueur_mm: "2800", largeur_mm: null })).toEqual([19, 2800, "—"]);
  });
});
