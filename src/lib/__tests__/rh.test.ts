import { describe, expect, it } from "vitest";
import * as R from "../rh";
import type { MoisHeures } from "../heures-mois";
import { blocs, nomFichierContrat, pdfContrat } from "../rh-pdf";

// Personnes et chantiers inventés.
const G = [["a", "Léa", "Martin"], ["b", "Jean-Marie", "Costes"], ["c", "Mia", "Petit"], ["d", "Ulysse", "De Vries"], ["e", "Théo", "Noir"]].map(([employe_id, prenom, nom]) => ({ employe_id, prenom, nom }));
const C = ["6028", "6053", "6060", "6061", "6063", "6064"].map((n) => ({ id: n, numero: n, nom: `${n}_X` }));

describe("Demande de contrat écrite en français", () => {
  const cas: [string, [string, string | null, string | null, string, number], string?][] = [["Merci de faire un contrat pour Jean Marie Costes le 08/12 pour le 6028",["b","2026-12-08","2026-12-08","6028",0]],["faire un contrat pour Léa Martin, Mia Petit et Ulysse De Vries du 09/11 au 30/11 sur le 6063",["acd","2026-11-09","2026-11-30","6063",0]],["contrat pour Théo Noir et Léa Martin sur le 6053, 6061,6060 du 09/11 au 30/11",["ae","2026-11-09","2026-11-30","6053 6060 6061",0]],
["établir un contrat pour PETIT MIA du 24/11 au 27/11 sur 6061_ROTATION.",["c","2026-11-24","2026-11-27","6061",0]],["Contrats pour martin lea pour une journée le 18 novembre 2026 sur 6064",["a","2026-11-18","2026-11-18","6064",0]],["contrat pour Théo Noir pour 6064 à partir de ce jour (lundi 9) jusqu'à la fin du mois",["e","2026-11-09","2026-11-30","6064",0]],
["contrat pour Mia Petit du 0211 au 27/11 - 6061",["c","2026-11-02","2026-11-27","6061",1]],["prolonger le contrat de Mia Petit jusqu'au 29/10 - 6060_POD",["c",null,"2026-10-29","6060",1]],["contrat pour Léa Martin du 28/12 au 08/01 sur 6028",["a","2026-12-28","2027-01-08","6028",0],"2026-12-28"],["contrat pour Zoé Inconnue le 32/13 sur 9999",["",null,null,"",3]]];
  it.each(cas)("%s", (texte, attendu, aujourdhui = "2026-11-09") => {
    const r = R.lireDemande(texte, G, C, aujourdhui);
    expect([r.personnes.map((x) => x.employe_id).join(""), r.du, r.au, r.chantiers.map((x) => x.numero).join(" "), r.doutes.length]).toEqual(attendu);
  });
});

describe("Textes", () => {
  it("période et pluriel", () => {
    expect(R.periode("2027-03-01", "2027-03-05")).toBe("du 1er au 5 mars");
    expect(R.periode("2027-03-30", "2027-04-02")).toBe("du 30 mars au 2 avril");
    expect(R.periode("2027-03-03", "2027-03-03")).toBe("le 3 mars");
    expect(R.nombre(2, "contrat")).toBe("2 contrats");
  });
});

describe("Paie du mois", () => {
  const ligne = (jour: string, heures: number, nuit = 0, statut = "valide") => ({ jour, affaire: "1", code: null, heures, nuit, statut });
  const mois = { mois: "2027-03-01", du: "2027-03-01", au: "2027-03-31", aujourdhui: "2027-04-02", arrete: null, personnes: [{ employe_id: "a", regime: "intermittent", regime_connu: true, lignes: [1, 2, 3, 4, 5].map((j) => ligne(`2027-03-0${j}`, 10)).concat(ligne("2027-03-15", 8, 3), ligne("2027-03-16", 8, 0, "soumis")), repas: ["2027-03-01"], manques: ["2027-03-17"] }] } as unknown as MoisHeures;
  const personne = { employe_id: "a", nom: "MARTIN", prenom: "Léa", taux: 20, forfait: false, statut: "intermittent", matricule: null, etapes: {}, contrats: [{ id: "k", numero: "C27-0001", du: "2027-03-01", au: "2027-03-05", statut: "signe", taux: 20, forfait: false, dpae: true, chantiers: C.slice(0, 2) }] } as unknown as R.PaieLue["personnes"][number];
  const bilan = R.bilanPaie(personne, mois);
  it("compte la semaine du contrat", () => expect(bilan.lignes[0]).toMatchObject({ normales: 35, hs25: 8, hs50: 7, equivalent: 55.5, brut: 1110 }));
  it("signale les heures sans contrat et celles à valider", () => {
    expect(bilan.lignes[1].contrat).toBeNull();
    expect(bilan.lignes[1].equivalent).toBe(8.75);
    expect(bilan.alertes.some((x) => /sans contrat/.test(x))).toBe(true);
    expect(bilan.aValider).toBe(1);
  });
  it("n'exporte aucun montant", () => {
    const v = R.lignesCsvPaie([bilan]);
    expect(v).toHaveLength(3);
    expect(JSON.stringify(v)).not.toContain("1110");
  });
  it("au forfait, une journée compte huit heures", () => expect(R.bilanPaie({ ...personne, forfait: true, contrats: [] }, mois).lignes[0].equivalent).toBe(40));
});

describe("Reprise du générateur Excel", () => {
  it("reconnaît les personnes et écarte les dates impossibles", () => {
    const h = R.lireHistorique([["x"], [new Date(2026, 3, 22), "MARTIN Léa", null, "Peintre", "7001", new Date(2026, 3, 22), new Date(2026, 3, 24), 20], [null, "Costes Jean Marie", null, null, null, new Date(2026, 4, 1), new Date(2026, 3, 24), 20], [null, "QUI Donc"]], G);
    expect(h.pretes[0]).toMatchObject({ du: "2026-04-22", au: "2026-04-24" });
    expect(h.inconnus).toEqual(["QUI Donc"]);
    expect(h.invalides).toBe(1);
  });
});

describe("PDF du contrat", () => {
  const texte = "# CONTRAT\nEntre les soussignés :\n## Durée\n- du 8 au 12 mars ;\n===\n# CONDITIONS\nTexte.";
  it("lit les blocs", () => expect(blocs(texte).map((b) => b.genre)).toEqual(["titre", "texte", "rubrique", "puce", "page", "titre", "texte"]));
  it("donne deux pages et un nom de fichier sans accent", () => {
    const d = pdfContrat({ numero: "C27-0001", texte, empreinte: "ab".repeat(32), nom: "MARTIN Léa", brouillon: true, signature_salarie: null, signe_salarie_le: null, signature_employeur: null, signe_employeur_le: null, mention_employeur: "Direction" });
    expect(d.getNumberOfPages()).toBe(2);
    expect(nomFichierContrat("MARTIN Léa", "2027-03-08", "C27-0001")).toBe("CDD_MARTIN-Lea_2027-03-08_C27-0001.pdf");
  });
});
