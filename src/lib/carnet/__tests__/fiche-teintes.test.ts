// Lot 2.32 : la fiche des teintes d'un chantier, en A4. La version pour le client ne montre pas la recette.
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { blocsFiche, pdfTeintes, pourPdf } from "../fiche-teintes";
import type { TeinteDuChantier } from "../regles";

const teinte: TeinteDuChantier = {
  cle: "b679136a869dd7be", demande: "bleu nuit", ecran: "#3a7ca5", finition: "Peinture satinée", aspect: "Satiné", m2: 4, nuancier: "RAL", code: "5015", choisie_par: "Camille",
  objets: [{ nom: "Comptoir d’essai", code: "A", faces: [{ r: "A3", n: "Façade", q: 1, faces: 2 }, { r: "A8", n: "Étagère", q: 2, faces: 1 }] }], echantillon: null,
  carnet: [{ id: "00000000-0000-4000-8000-000000000001", version: 1, nom: "Bleu comptoir", nuancier: "RAL", code: "5015", produit: "Laque acrylique", brillance: "Satiné", support: "MDF",
    application: "Pistolet", couches: 2, sechage_couches_h: 4, sechage_manip_h: null, recette: [{ nom: "Base", quantite: "2", unite: "L" }], effet: null, mot: "", couleur: "#3a7ca5",
    cree_par: "Théo", cree_le: "2027-01-02T10:00:00Z", maj_par: "Théo", maj_le: "2027-01-02T10:00:00Z", retiree: false, photos: [], chantiers: [] }],
};

describe("fiche des teintes", () => {
  it("dit la référence, le produit, la brillance, la recette et les faces", () => {
    const t = blocsFiche([teinte])[0]!;
    const texte = t.lignes.map((l) => l.texte).join("\n");
    expect(t.titre).toBe("Bleu nuit");
    expect(texte).toContain("Référence : RAL 5015");
    expect(texte).toContain("Produit : Laque acrylique");
    expect(texte).toContain("Brillance : Satiné");
    expect(texte).toContain("Base — 2 L");
    expect(texte).toContain("A Comptoir d’essai : A3 Façade (2 faces), A8 Étagère (1 face, ×2)");
  });
  it("pour le client : ni recette, ni produit, ni faces ; sans fiche ni référence, elle le dit", () => {
    const client = blocsFiche([teinte], { client: true })[0]!.lignes.map((l) => l.texte).join("\n");
    expect(client).not.toMatch(/Recette|Produit|Faces|Base/);
    const nue = blocsFiche([{ ...teinte, nuancier: null, code: null, carnet: [] }])[0]!.lignes.map((l) => l.texte).join("\n");
    expect(nue).toContain("Sans référence");
    expect(nue).toContain("Teinte pas encore dans le carnet.");
  });
  it("produit des pages A4, autant qu'il en faut, même avec des textes longs et des caractères inconnus", async () => {
    const blocs = blocsFiche(Array.from({ length: 12 }, (_, i) => ({ ...teinte, cle: `${i}`, demande: `teinte ${i} ≈ « très longue » ${"x".repeat(200)}` })));
    const doc = await PDFDocument.load(await pdfTeintes("Fiche des teintes", "REC-6001 · Pavillon", blocs));
    expect(doc.getPageCount()).toBeGreaterThan(1);
    for (const p of doc.getPages()) expect([Math.round(p.getWidth()), Math.round(p.getHeight())]).toEqual([595, 842]);
    expect(pourPdf("≈ « œuvre » → 2")).toBe("? « œuvre » -> 2");
  });
});
