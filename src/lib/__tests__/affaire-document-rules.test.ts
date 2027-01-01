import { describe, expect, it } from "vitest";
import { isDocumentAffaireCode, documentSearchMatches, validateEmailDocument, typeDocumentEmail, typeConfirme, estDessinTechnique, TAILLE_MAX_DESSIN } from "../affaire-document-rules";

describe("Documents par affaire", () => {
  it("inclut les opportunités 9XXX", () => { expect(isDocumentAffaireCode("9437")).toBe(true); });
  it("conserve les chantiers 4XXX", () => { expect(isDocumentAffaireCode("4130")).toBe(true); });
  it("conserve les chantiers 6XXX sans inclure les autres séries", () => {
    expect(isDocumentAffaireCode("6055")).toBe(true);
    expect(isDocumentAffaireCode("20000")).toBe(false);
  });
  it("recherche un chantier par numéro", () => {
    expect(documentSearchMatches(["9437", "Décor"], "9437")).toBe(true);
    expect(documentSearchMatches(["9437", "Décor"], "4130")).toBe(false);
  });
  it("recherche sans accents ni casse", () => { expect(documentSearchMatches(["Décor"], "DECOR")).toBe(true); });
  it("accepte PDF et Word mais refuse le contenu exécutable", () => {
    expect(() => validateEmailDocument("application/pdf", 1200)).not.toThrow();
    expect(() => validateEmailDocument("application/vnd.openxmlformats-officedocument.wordprocessingml.document", 1200)).not.toThrow();
    expect(() => validateEmailDocument("text/html", 1200)).toThrow();
  });
  it("respecte la limite de 15 Mo", () => {
    expect(() => validateEmailDocument("application/pdf", 15 * 1024 * 1024)).not.toThrow();
    expect(() => validateEmailDocument("application/pdf", 15 * 1024 * 1024 + 1)).toThrow();
  });
});

describe("pièces jointes du lot 2.24", () => {
  it("image.png en octet-stream devient image/png", () => {
    expect(typeDocumentEmail("image.png", "application/octet-stream")).toBe("image/png");
  });
  it("photo.jpeg en image/jpg devient image/jpeg", () => {
    expect(typeDocumentEmail("photo.jpeg", "image/jpg")).toBe("image/jpeg");
  });
  it.each(["skp", "3dm", "dwg", "dxf", "stp", "zip"])("garde .%s annoncé octet-stream, sans type image", (ext) => {
    const type = typeDocumentEmail(`dessin.${ext}`, "application/octet-stream");
    expect(type).not.toBeNull();
    expect(type?.startsWith("image/")).toBe(false);
    expect(() => validateEmailDocument(type!, 100)).not.toThrow();
    expect(estDessinTechnique(`dessin.${ext}`)).toBe(ext !== "zip");
  });
  it("refuse piege.skp en text/html", () => {
    expect(typeDocumentEmail("piege.skp", "text/html")).toBeNull();
  });
  it.each(["exe", "html", "svg", "mov", "docm", ""])("refuse l'extension non gardée '%s'", (ext) => {
    expect(typeDocumentEmail(ext ? `fichier.${ext}` : "fichier", "application/octet-stream")).toBeNull();
  });
  it("refuse un png qui commence par MZ", () => {
    expect(typeConfirme("image/png", new TextEncoder().encode("MZexecutable"))).toBeNull();
  });
  it("un png contenant un JPEG retrouve image/jpeg", () => {
    expect(typeConfirme("image/png", new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  });
  it("25 Mo passent pour un zip, pas un octet de plus", () => {
    expect(() => validateEmailDocument("application/zip", TAILLE_MAX_DESSIN)).not.toThrow();
    expect(() => validateEmailDocument("application/zip", TAILLE_MAX_DESSIN + 1)).toThrow("25 Mo");
  });
  it.each(["image/jpeg", "text/plain", "application/vnd.ms-excel"])("15 Mo restent la limite de %s", (type) => {
    expect(() => validateEmailDocument(type, 15 * 1024 * 1024)).not.toThrow();
    expect(() => validateEmailDocument(type, 15 * 1024 * 1024 + 1)).toThrow("15 Mo");
  });
});
