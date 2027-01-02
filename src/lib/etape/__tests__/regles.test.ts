import { describe, expect, it } from "vitest";
import { appliquer, phraseManque, type Liste } from "../regles";
import { pdfListe } from "../liste-pdf";
import { changementsDe, saisieDe } from "@/components/logistique/etape/ChampsEtape";

const liste = (n: number): Liste => ({
  etape_id: "e",
  generation: 1,
  nouvelles: 0,
  lignes: Array.from({ length: n }, (_, i) => ({ id: `l${i}`, genre: "piece", repere: `A${i}`, nom: `Pièce inventée au nom assez long numéro ${i}`, quantite: 2 })),
});

describe("« Il manque »", () => {
  it("dit ce qui manque, « Prêt à partir » si le type est réglé, rien sinon", () => {
    expect(phraseManque({ manque: ["le contact sur place", "le camion"], regle: true })).toBe("Il manque : le contact sur place, le camion");
    expect(phraseManque({ regle: true })).toBe("Prêt à partir");
    expect(phraseManque({})).toBe("");
    expect(phraseManque(undefined)).toBe("");
  });
});

describe("la liste", () => {
  it("s'imprime sur une page A4, même longue", () => {
    for (const n of [1, 40, 200]) expect(pdfListe(liste(n), { titre: "À emporter", sousTitre: "6101" }).getNumberOfPages(), `${n}`).toBe(1);
  });
  it("le premier prénom reste ; un manque porte son mot", () => {
    let l = appliquer(liste(1), "l0", "charge", true, "Mila");
    l = appliquer(l, "l0", "charge", true, "Yann");
    l = appliquer(l, "l0", "manque", true, "Yann", "Une seule");
    expect(l.lignes[0]).toMatchObject({ charge: "Mila", manque: "Une seule", manque_par: "Yann" });
    expect(appliquer(l, "l0", "charge", false, "Yann").lignes[0]!.charge).toBeUndefined();
  });
});

describe("la fiche de l'étape", () => {
  it("n'envoie que ce qui a changé : un portable non touché n'est pas réécrit", () => {
    const avant = saisieDe({ complet: { chauffeur: { transporteur: "T", nom: "Ali", portable: "06" }, sur_place: { contact_id: "c" } } });
    expect(changementsDe(avant, avant)).toEqual({});
    expect(changementsDe(avant, { ...avant, ouvre_a: "07:00" })).toEqual({ ouvre_a: "07:00" });
    expect(changementsDe(avant, { ...avant, mode: "" })).toMatchObject({ transporteur: "", chauffeur_portable: "" });
  });
});
