import { describe, expect, it } from "vitest";
import { bandeauxDevisNonSignes, consequencesAffichees, erreurMotif, refusPossible, type ConsequencesRefus } from "../refus-signe";
import { actionsStatutListe } from "../actions-liste";

const base: ConsequencesRefus = {
  devis: { id: "d", numero: "DS-FICTIF-1", version: 1, statut: "signe" },
  affaire: { id: "a", numero: "6001", nom: "Chantier fictif", phase: "signe" },
  autres_signes: 0,
  pennylane: { transfere: false, en_cours: false, numero: null, lien: null },
  fabrication: { pieces: 0, validations: 0, objets_historiques: 0 },
  facturation: { statut_historique: "brouillon", bloquant: false },
};
const texte = (c: ConsequencesRefus, cle: string) => consequencesAffichees(c).find((x) => x.cle === cle)!;

describe("devis signé → refusé", () => {
  it("le motif est obligatoire, avec un texte pour « Autre »", () => {
    expect(erreurMotif(null, "")).toBe("Choisissez un motif.");
    expect(erreurMotif("nimporte", "")).toBe("Choisissez un motif.");
    expect(erreurMotif("autre", "  ")).toBe("Précisez le motif.");
    expect(erreurMotif("autre", "Doublon")).toBeNull();
    expect(erreurMotif("erreur_saisie", "")).toBeNull();
    expect(erreurMotif("renegociation", "x".repeat(1001))).toMatch(/trop long/);
  });
  it("la transition n'est proposée que sur un devis signé disponible, à qui peut valider", () => {
    expect(actionsStatutListe("signe", true, true, null, null, true)).toEqual(["refuse_signe", "revision"]);
    expect(actionsStatutListe("signe", true, true, null, null)).toEqual(["revision"]);
    expect(actionsStatutListe("signe", true, false, null, null, true)).toEqual(["revision"]);
    expect(actionsStatutListe("valide", true, true, null, null, true)).not.toContain("refuse_signe");
    expect(actionsStatutListe("refuse", true, true, null, null, true)).not.toContain("refuse_signe");
  });
  it("devis transféré à Pennylane : avertissement, sans action automatique", () => {
    const c = { ...base, pennylane: { transfere: true, en_cours: false, numero: "D-FICTIF-0001", lien: null } };
    expect(texte(c, "pennylane")).toMatchObject({ niveau: "alerte" });
    expect(texte(c, "pennylane").texte).toContain("à annuler ou corriger aussi dans Pennylane");
    expect(texte(base, "pennylane").niveau).toBe("info");
  });
  it("seul devis signé du chantier, ou supplément restant", () => {
    expect(texte(base, "affaire")).toMatchObject({ niveau: "alerte" });
    expect(texte(base, "affaire").texte).toContain("seul devis signé du chantier 6001");
    expect(texte(base, "affaire").texte).toContain("Le chantier reste signé");
    expect(texte({ ...base, autres_signes: 1 }, "affaire").texte).not.toContain("Le chantier reste signé");
    expect(texte({ ...base, autres_signes: 1 }, "affaire").texte).toBe("1 autre devis signé reste sur ce chantier.");
    expect(texte({ ...base, autres_signes: 2 }, "affaire").texte).toBe("2 autres devis signés restent sur ce chantier.");
  });
  it("objets de fabrication : nombre de pièces et de validations, rien n'est supprimé", () => {
    const c = { ...base, fabrication: { pieces: 12, validations: 3, objets_historiques: 0 } };
    expect(texte(c, "fabrication").texte).toBe("12 pièces de fabrication reprises de ce devis, dont 3 validations atelier. Rien n’est supprimé ni modifié.");
    expect(texte(base, "fabrication").niveau).toBe("info");
  });
  it("devis facturé ou en production : refus impossible", () => {
    const c = { ...base, facturation: { statut_historique: "facture", bloquant: true } };
    expect(texte(c, "facturation").niveau).toBe("bloquant");
    expect(refusPossible(c)).toBe(false);
    expect(refusPossible(base)).toBe(true);
    expect(refusPossible({ ...base, devis: { ...base.devis, statut: "refuse" } })).toBe(false);
  });
  it("bandeau Fabrication : présent sans devis signé, levé dès qu'une version est signée", () => {
    expect(bandeauxDevisNonSignes([], [{ numero: "DS-1", numero_retenu: null, statut_retenu: null }])).toEqual([
      { numero: "DS-1", texte: "Devis DS-1 non signé (refusé après signature) — objets conservés à titre indicatif" }]);
    expect(bandeauxDevisNonSignes([], [{ numero: "DS-1", numero_retenu: "DS-1-R2", statut_retenu: "valide" }])[0]!.texte).toContain("DS-1-R2 n’est pas encore signée");
    expect(bandeauxDevisNonSignes([], [{ numero: "DS-1", numero_retenu: "DS-1-R2", statut_retenu: "signe" }])).toEqual([]);
    expect(bandeauxDevisNonSignes([{ statut_devis: "valide", numero_devis: "DS-2" }, { statut_devis: "valide", numero_devis: "DS-2" }, { statut_devis: "signe", numero_devis: "DS-3" }], []))
      .toEqual([{ numero: "DS-2", texte: "Devis DS-2 non signé — affiché à titre indicatif" }]);
  });
});
