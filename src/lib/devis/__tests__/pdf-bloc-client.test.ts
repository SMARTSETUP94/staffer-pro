import { describe, expect, it } from "vitest";
import { ajusterNomClient, construireDevisPdf, couperElements, TAILLES_NOM_CLIENT, type DevisClient } from "../pdf-client";

/** Mesure fictive : 1 caractère = 1 unité, coupe au mot puis au caractère. */
const couper = (t: string, largeur: number): string[] => {
  const out: string[] = []; let cours = "";
  for (const mot of t.split(" ").flatMap((m) => m.match(new RegExp(`.{1,${largeur}}`, "g")) ?? [])) {
    if (!cours) cours = mot; else if (`${cours} ${mot}`.length <= largeur) cours += ` ${mot}`; else { out.push(cours); cours = mot; }
  }
  if (cours) out.push(cours);
  return out;
};

describe("PDF devis — bloc client", () => {
  it("garde la taille normale tant que le nom tient en deux lignes", () => {
    const r = ajusterNomClient((taille) => couper("SOCIETE D'EXPLOITATION DE LA GRANDE EPICERIE DE PARIS", Math.round(300 / taille)));
    expect(r.taille).toBe(10.5); expect(r.lignes).toHaveLength(2);
    expect(r.lignes.join(" ")).toBe("SOCIETE D'EXPLOITATION DE LA GRANDE EPICERIE DE PARIS");
  });
  it("réduit la taille seulement au-delà de deux lignes, jamais sous la taille minimale, sans rien tronquer", () => {
    const nom = "SOCIETE D'EXPLOITATION ET DE COMMERCIALISATION INTERNATIONALE DES ETABLISSEMENTS REUNIS DE PARIS ET D'ILE-DE-FRANCE";
    const r = ajusterNomClient((taille) => couper(nom, Math.round(300 / taille)));
    expect(r.taille).toBe(TAILLES_NOM_CLIENT[TAILLES_NOM_CLIENT.length - 1]); expect(r.taille).toBe(8.5);
    expect(r.lignes.length).toBeGreaterThan(2);
    expect(r.lignes.join(" ")).toBe(nom); expect(r.lignes.join("")).not.toContain("…");
  });
  it("coupe la ligne nom – e-mail – téléphone entre deux éléments", () => {
    const l = couperElements(["Francoise Dilasser", "fdilasser@exemple.fr", "+33600000000"], " – ", 42, (t) => t.length, (t) => couper(t, 42));
    expect(l).toEqual(["Francoise Dilasser – fdilasser@exemple.fr", "+33600000000"]);
  });
  it("coupe un élément trop long en dernier recours, sans perte", () => {
    const l = couperElements(["A", "x".repeat(25)], " – ", 10, (t) => t.length, (t) => couper(t, 10));
    expect(l.every((x) => x.length <= 10)).toBe(true); expect(l.join("")).toBe(`A${"x".repeat(25)}`);
  });
  it("imprime le pays étranger sous le code postal et la ville", () => {
    const vc: DevisClient = { numero: "9661-01-R3", libelle: "Essai", date_devis: "2026-12-28", validite_jours: 30, client_final: null, contact: null, dates: {}, photos: [], lignes: [],
      client: { nom: "Jeisys Medical Inc.", adresse: null, code_postal: "08506", ville: "Seoul", pays: "KR" }, total_ht: 0, tva: 0, tva_pct: 20, ttc: 0 };
    const txt = new TextDecoder("latin1").decode(new Uint8Array(construireDevisPdf(vc, "synthetique")));
    expect(txt).toContain("(08506 Seoul) Tj");
    expect(txt).toContain("(Republic of Korea) Tj");
    expect(txt).not.toContain("08506 Seoul France");
  });
  it("le PDF contient le nom entier, sur plusieurs lignes", () => {
    const vc: DevisClient = { numero: "T-R1", libelle: "Essai", date_devis: "2026-12-08", validite_jours: 30, client_final: null, contact: { nom: "Personne Fictive", email: null }, dates: {}, photos: [], lignes: [],
      client: { nom: "SOCIETE D'EXPLOITATION DE LA GRANDE EPICERIE DE PARIS", adresse: "5 rue fictive", code_postal: "75007", ville: "PARIS" }, total_ht: 0, tva: 0, tva_pct: 20, ttc: 0 };
    const txt = new TextDecoder("latin1").decode(new Uint8Array(construireDevisPdf(vc, "synthetique")));
    expect(txt).not.toContain("(SOCIETE D'EXPLOITATION DE LA GRANDE EPICERIE DE PARIS)");
    expect(txt).toContain("GRANDE EPICERIE DE PARIS) Tj");
  });
});
