import { describe, expect, it } from "vitest";
import { baseNumeroDevis, cleBaseDevis, cleNumeroDevis, codeAffaireDuNumero, formatRang, lireNumeroDevis, mentionAncienNumero, numeroComplet, numeroCorrespond } from "../numero";

describe("numéro de devis XXXX-YY-RN", () => {
  it("lit le numéro d'affaire, le rang et la révision", () => {
    expect(lireNumeroDevis("9612-02-R1")).toEqual({ affaire: "9612", rang: 2, rangEcrit: true, revision: 1 });
    expect(lireNumeroDevis("9612-02-R2")).toMatchObject({ rang: 2, revision: 2 });
  });
  it("un ancien devis principal sans rang vaut rang 01", () => {
    expect(lireNumeroDevis("9542-R2")).toEqual({ affaire: "9542", rang: 1, rangEcrit: false, revision: 2 });
    expect(numeroComplet("9542-R2")).toBe("9542-01-R2");
    expect(cleNumeroDevis("9542-r2")).toBe(cleNumeroDevis("9542-01-R2"));
  });
  it("rang sur deux chiffres, trois au-delà de 99", () => {
    expect(formatRang(1)).toBe("01");
    expect(formatRang(12)).toBe("12");
    expect(formatRang(100)).toBe("100");
    expect(lireNumeroDevis("9704-100-R2")).toMatchObject({ affaire: "9704", rang: 100, revision: 2 });
  });
  it("la ligne Chantier garde le numéro d'affaire seul", () => {
    expect(codeAffaireDuNumero("9612-02-R1")).toBe("9612");
    expect(codeAffaireDuNumero("9529-R2")).toBe("9529");
    expect(codeAffaireDuNumero("21034-03-R1")).toBe("21034");
  });
  it("le numéro sans révision distingue deux devis d'une même affaire", () => {
    expect(baseNumeroDevis("9612-02-R1")).toBe("9612-02");
    expect(baseNumeroDevis("9542-R2")).toBe("9542");
    expect(cleBaseDevis("9612-02-R1")).not.toBe(cleBaseDevis("9612-03-R1"));
    expect(cleBaseDevis("9612-R3")).toBe(cleBaseDevis("9612-01-R1"));
  });
  it("la recherche trouve par ancien numéro et par l'autre écriture", () => {
    expect(numeroCorrespond("9610-R2", "9542-02-R2", ["9610-R2"])).toBe(true);
    expect(numeroCorrespond("9542-01-R2", "9542-R2")).toBe(true);
    expect(numeroCorrespond("9612-r1", "9612-01-R1")).toBe(true);
    expect(numeroCorrespond("9612-R1", "9612-02-R1")).toBe(false);
    expect(numeroCorrespond("9613", "9612-02-R1", ["9613-R1"])).toBe(true);
    expect(numeroCorrespond("9613", "9612-03-R1", ["9614-R1"])).toBe(false);
  });
  it("mention de l'ancien numéro : le dernier porté", () => {
    expect(mentionAncienNumero(["9702-03-R1", "9703-01-R1"])).toBe("anciennement 9703-01-R1");
    expect(mentionAncienNumero([])).toBeNull();
  });
});

import { codeChantier } from "../pdf-client";
import { consequencesDeplacement, type ConsequencesDeplacement } from "../deplacement";
import { grouperParFamille } from "../separes";

describe("numéro de devis : écrans et exports", () => {
  it("PDF client : la ligne Chantier affiche le numéro d'affaire seul", () => {
    expect(codeChantier("9612-02-R1")).toBe("9612");
    expect(codeChantier("9542-R2")).toBe("9542");
  });
  it("liste de l'affaire sans information de famille : le numéro de base garde le rang", () => {
    const g = grouperParFamille([{ id: "a", numero: "9612-02-R1", version: 2, statut_redaction: "brouillon" }], null);
    expect(g[0].numero_base).toBe("9612-02");
  });
  it("déplacement : le texte annonce le nouveau numéro seulement quand la nouvelle numérotation est en place", () => {
    const c: ConsequencesDeplacement = {
      devis: { id: "d", numero: "9702-03-R1", version: 3, statut: "brouillon" },
      famille: [{ id: "d", numero: "9702-03-R1", version: 3, statut: "brouillon", supprime: false }],
      origine: { id: "o", numero: "9702", nom: "Opportunité fictive 72", phase: "opportunite", client_nom: "Client fictif Un" },
      cible: { id: "c", numero: "9703", nom: "Opportunité fictive 73", phase: "opportunite", client_nom: "Client fictif Un" },
      contenu: { lignes: 2, images: 0, pieces_jointes: 0 },
      client: { different: false, devis_nom: "Client fictif Un", cible_nom: "Client fictif Un", cible_renseigne: true },
      pennylane: { transferes: 0, numeros: [], en_cours: false },
      fabrication: { pieces: 0, validations: 0, signalements: 0, objets_historiques: 0 },
      lies_devis: { affectations: 0, heures: 0 },
      restent_origine: { devis: 0, affectations: 0, heures: 0, notes_frais: 0, pieces: 0, objets_historiques: 0, etapes_logistiques: 0, documents: 0 },
      origine_vide: false, signe: false, reprise_fabrication: false, versions: [], blocages: [],
    };
    const texte = (actif: boolean) => consequencesDeplacement(c, actif).find((l) => l.cle === "famille")?.texte ?? "";
    expect(texte(false)).toContain("Le numéro est conservé.");
    expect(texte(true)).toContain("Il prend le numéro de l’affaire d’arrivée (9703) avec le rang suivant");
    expect(texte(true)).not.toContain("Le numéro est conservé");
  });
});
