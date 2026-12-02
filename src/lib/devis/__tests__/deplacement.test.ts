import { describe, expect, it } from "vitest";
import { aideArchivage, consequencesDeplacement, deplacementPossible, erreurMotifDeplacement, restesOrigine, type ConsequencesDeplacement } from "../deplacement";

const restesVides = { devis: 0, affectations: 0, heures: 0, notes_frais: 0, pieces: 0, objets_historiques: 0, etapes_logistiques: 0, documents: 0 };
const base: ConsequencesDeplacement = {
  devis: { id: "d", numero: "9907-R1", version: 1, statut: "signe" },
  famille: [{ id: "d", numero: "9907-R1", version: 1, statut: "signe", supprime: false }],
  origine: { id: "o", numero: "6091", nom: "Affaire fictive créée par erreur", phase: "signe", client_nom: "Client fictif Un" },
  cible: { id: "c", numero: "6050", nom: "Affaire fictive existante", phase: "signe", client_nom: "Client fictif Un" },
  contenu: { lignes: 4, images: 0, pieces_jointes: 0 },
  client: { different: false, devis_nom: "Client fictif Un", cible_nom: "Client fictif Un", cible_renseigne: true },
  pennylane: { transferes: 0, numeros: [], en_cours: false },
  fabrication: { pieces: 0, validations: 0, signalements: 0, objets_historiques: 0 },
  lies_devis: { affectations: 0, heures: 0 },
  restent_origine: restesVides, origine_vide: true, signe: true, reprise_fabrication: true, versions: [], blocages: [],
};
const ligne = (c: ConsequencesDeplacement, cle: string) => consequencesDeplacement(c).find((x) => x.cle === cle);

describe("déplacer un devis vers une autre affaire", () => {
  it("le motif est obligatoire, avec un texte pour « Autre »", () => {
    expect(erreurMotifDeplacement(null, "")).toBe("Choisissez un motif.");
    expect(erreurMotifDeplacement("erreur_saisie", "")).toBe("Choisissez un motif.");
    expect(erreurMotifDeplacement("autre", " ")).toBe("Précisez le motif.");
    expect(erreurMotifDeplacement("autre", "Deux commandes")).toBeNull();
    expect(erreurMotifDeplacement("erreur_rattachement", "")).toBeNull();
    expect(erreurMotifDeplacement("regroupement", "x".repeat(1001))).toMatch(/trop long/);
  });
  it("sans affaire cible ou avec un blocage, la confirmation est impossible", () => {
    expect(deplacementPossible(null, null)).toBe(false);
    expect(deplacementPossible({ ...base, cible: null }, null)).toBe(false);
    expect(deplacementPossible(base, null)).toBe(true);
    const bloque = { ...base, blocages: ["Un devis de cette famille est en production, livré ou facturé : il ne peut pas être déplacé."] };
    expect(deplacementPossible(bloque, null)).toBe(false);
    expect(consequencesDeplacement(bloque)[0]).toMatchObject({ niveau: "bloquant", texte: bloque.blocages[0] });
  });
  it("client différent : avertissement, et choix obligatoire entre le client du devis et celui de l'affaire cible", () => {
    const c = { ...base, client: { different: true, devis_nom: "Client fictif Un", cible_nom: "Client fictif Deux", cible_renseigne: true } };
    expect(ligne(c, "client")).toMatchObject({ niveau: "alerte" });
    expect(ligne(c, "client")!.texte).toContain("« Client fictif Un »");
    expect(deplacementPossible(c, null)).toBe(false);
    expect(deplacementPossible(c, "garder")).toBe(true);
    expect(deplacementPossible(c, "cible")).toBe(true);
    expect(deplacementPossible({ ...c, client: { ...c.client, cible_renseigne: false } }, "cible")).toBe(false);
    expect(ligne(base, "client")).toBeUndefined();
  });
  it("Pennylane : avertissement « à corriger aussi dans Pennylane », sans action automatique", () => {
    const c = { ...base, pennylane: { transferes: 1, numeros: ["D-FICTIF-0001"], en_cours: false } };
    expect(ligne(c, "pennylane")).toEqual({ cle: "pennylane", niveau: "alerte", texte: "Devis déjà transféré à Pennylane (D-FICTIF-0001) : à corriger aussi dans Pennylane. Staffing n’y fait aucune action." });
    expect(ligne(base, "pennylane")!.niveau).toBe("info");
  });
  it("fabrication : nombre de pièces et de validations qui suivent le devis", () => {
    const c = { ...base, fabrication: { pieces: 2, validations: 1, signalements: 1, objets_historiques: 3 } };
    expect(ligne(c, "fabrication")!.texte).toContain("2 pièces de fabrication reprises de ce devis, dont 1 validation atelier et 1 signalement ; 3 objets de l’ancienne fabrication : ils suivent le devis");
    expect(ligne(base, "fabrication")!.texte).toBe("Aucun objet de fabrication repris de ce devis.");
  });
  it("ce qui ne référence que l'affaire est signalé et n'est pas déplacé ; l'archivage ne vaut que pour une affaire vide", () => {
    const c = { ...base, origine_vide: false, restent_origine: { ...restesVides, devis: 1, notes_frais: 2, affectations: 3 } };
    expect(restesOrigine(c.restent_origine)).toEqual(["1 autre devis", "3 affectations du planning", "2 notes de frais"]);
    expect(ligne(c, "restes")).toMatchObject({ niveau: "alerte" });
    expect(aideArchivage(c)).toContain("ne sera pas archivée");
    expect(ligne(base, "restes")!.niveau).toBe("info");
    expect(aideArchivage(base)).toContain("Archivage réversible");
  });
  it("la famille entière part, le numéro est conservé même si le rang change", () => {
    const c = { ...base, famille: [...base.famille, { id: "e", numero: "9907-R2", version: 2, statut: "brouillon", supprime: false }],
      versions: [{ id: "d", numero: "9907-R1", de: 1, vers: 3 }, { id: "e", numero: "9907-R2", de: 2, vers: 4 }] };
    expect(ligne(c, "famille")!.texte).toContain("2 versions (9907-R1, 9907-R2)");
    expect(ligne(c, "famille")!.texte).toContain("Le numéro est conservé.");
    expect(ligne(c, "versions")!.texte).toContain("9907-R1 passe du rang R1 au rang R3");
  });
  it("devis signé vers une affaire signée : il compte dans le chiffre signé de la cible", () => {
    expect(ligne(base, "signe")!.texte).toContain("chiffre signé de l’affaire 6050");
    expect(ligne({ ...base, signe: false }, "signe")).toBeUndefined();
  });
});
