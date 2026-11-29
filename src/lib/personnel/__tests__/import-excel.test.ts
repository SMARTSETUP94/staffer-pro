// Classeur entièrement fictif, avec les en-têtes exacts du fichier de référence (espaces finaux compris).
import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx-js-style";
import { lireClasseur, rapprocher, propositions, lignesAAppliquer, cleNom, cibleStatut, type Fiche } from "../import-excel";

const BDD = ["Nom ProGBAT", "Nom ", "Adresse ", "Code Postal", "Ville", "CP + Ville", "Date de Naissance ", "Poste", "Poste Bis", "Statut ", "Forfait ? ", "Taux horaire brut", "Taux chargé", "Email ", "Nom"];
const HIST = ["Date d'émission ", "NOM Prénom", "Email ", "Poste ", "Chantier", " Date début", "Date fin ", "Taux horaire", "Nom du fichier PDF ", "Statut"];
function classeur() {
  const l = (nom: string, statut: string, forfait: string | null, brut: number | null, charge: number | null, email: string | null, poste: unknown = "Menuisier") =>
    [nom, nom, "1 rue Fictive", 94400, "Vitry-sur-Seine", "94400 Vitry-sur-Seine", new Date(Date.UTC(1990, 4, 17)), poste, null, statut, forfait, brut, charge, email, nom];
  const lignes: unknown[][] = [BDD,
    l("DURAND-MARTIN Élodie", "Intermittent", "\u00a0", 11.11, 16.66, "elodie@exemple.test"),
    l("PETIT Jean", "intermittent  ", "OUI", 22.22, 33.33, null, 0),
    l("GRAND Paul", "Permanent", null, 33.33, 49.99, "paul@exemple.test"),
    l("SAVADOUX Valentin", "Permanent", null, 12.12, 18.18, null),
    l("CARVALHO Alberto", "Intermittent", null, 13.13, 19.69, null),
    l("NOUVEAU Sam", "Auto-entrepreneur", null, 14.14, null, "sam@exemple.test"),
    l("JUMEAU Alex", "Intermittent", null, 15.15, 22.72, null),
  ];
  for (let i = 0; i < 60; i++) lignes.push([]);
  lignes.push(l("FANTOME Hors Zone", "Intermittent", null, 1, 1, null));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["sans objet"]]), "Input Data");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(lignes, { cellDates: true }), "BDD");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([HIST, ["01/06/2026", "Élodie DURAND MARTIN", "elodie@exemple.test", "Menuisier", "Chantier fictif", "02/06/2026", "05/06/2026", 11.11, "CDD_fictif.pdf", "Signé"]]), "Historiques");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["masquée"]]), "liste");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}
const fiche = (id: string, nom: string, prenom: string, plus: Partial<Fiche> = {}): Fiche => ({ id, nom, prenom, email: null, adresse: null, code_postal: null, ville: null, date_naissance: null, poste_principal: null, type_contrat: "Interim", statut_contrat: "Intérim", agence_interim: null, actif: true, a_completer: false, taux_horaire_brut: null, taux_horaire_charge: null, forfait: false, ...plus });
const FICHES = [
  fiche("f1", "Durand Martin", "Elodie", { email: "ELODIE@exemple.test", taux_horaire_brut: 11.11, taux_horaire_charge: 16.67, adresse: "déjà saisie" }),
  fiche("f2", "PETIT", "Jean"),
  fiche("f3", "GRAND", "Paul", { email: "paul@exemple.test" }),
  fiche("f4", "SAVADOUX", "Valentin"),
  fiche("f5", "CARVALHO", "Alberto"),
  fiche("f6", "JUMEAU", "Alex"), fiche("f7", "Jumeau", "Alex"),
  fiche("f8", "MANPOWER", "Renfort", { agence_interim: "Manpower Bagnolet" }),
];

describe("lecture du classeur", () => {
  const c = lireClasseur(classeur());
  it("lit la feuille BDD malgré les espaces des en-têtes et s'arrête après 50 lignes vides", () => {
    expect(c.bdd.map((l) => l.nom)).toEqual(["DURAND-MARTIN Élodie", "PETIT Jean", "GRAND Paul", "SAVADOUX Valentin", "CARVALHO Alberto", "NOUVEAU Sam", "JUMEAU Alex"]);
  });
  it("normalise statut, forfait, poste 0, code postal et date", () => {
    expect(c.bdd[1]).toMatchObject({ statut: "Intermittent", forfait: true, poste: null, tauxBrut: 22.22, codePostal: "94400" });
    expect(c.bdd[0]).toMatchObject({ statut: "Intermittent", forfait: false, dateNaissance: "1990-05-17", email: "elodie@exemple.test" });
  });
  it("retient les noms de la feuille Historiques, sans tenir compte de l'ordre ni des tirets", () => {
    expect(c.historiques.has(cleNom("DURAND-MARTIN Élodie"))).toBe(true);
  });
  it("refuse un classeur sans la feuille BDD", () => {
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["x"]]), "Autre");
    expect(() => lireClasseur(new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer))).toThrow(/BDD/);
  });
});

describe("rapprochement", () => {
  const r = rapprocher(lireClasseur(classeur()).bdd, FICHES);
  it("par e-mail puis par nom normalisé", () => {
    expect(r.paires.map((p) => [p.fiche.id, p.par])).toEqual([["f1", "email"], ["f2", "nom"], ["f3", "email"], ["f4", "nom"], ["f5", "nom"]]);
  });
  it("homonymes à trancher, inconnus à créer, fiches absentes de l'Excel listées sans action", () => {
    expect(r.ambigus.map((a) => a.candidats.map((c) => c.id))).toEqual([["f6", "f7"]]);
    expect(r.aCreer.map((l) => l.nom)).toEqual(["NOUVEAU Sam"]);
    expect(r.absents.map((f) => f.id)).toEqual(["f8"]);
  });
});

describe("propositions", () => {
  const lignes = lireClasseur(classeur()).bdd;
  const p = (i: number, f: Fiche) => propositions(lignes[i]!, f);
  it("intermittent : statut seul, le type reste", () => {
    expect(cibleStatut("Intermittent")).toEqual({ statut_contrat: "CDDU intermittent" });
    expect(p(1, FICHES[1]!).find((x) => x.categorie === "statut")?.apres).toEqual({ statut_contrat: "CDDU intermittent" });
  });
  it("permanent : CDI ; auto-entrepreneur : Independant", () => {
    expect(p(2, FICHES[2]!).find((x) => x.categorie === "statut")?.apres).toEqual({ statut_contrat: "CDI", type_contrat: "CDI" });
    expect(cibleStatut("Auto-entrepreneur")).toEqual({ statut_contrat: "Auto-entrepreneur", type_contrat: "Independant" });
  });
  it("dérogations de Gabin : Savadoux intermittent, Carvalho auto-entrepreneur", () => {
    expect(p(3, FICHES[3]!).find((x) => x.categorie === "statut")).toMatchObject({ apres: { statut_contrat: "CDDU intermittent" }, note: expect.stringContaining("Gabin") });
    expect(p(4, FICHES[4]!).find((x) => x.categorie === "statut")?.apres).toEqual({ statut_contrat: "Auto-entrepreneur", type_contrat: "Independant" });
  });
  it("taux et forfait marqués sensibles ; taux identique non proposé ; coordonnées seulement si vides", () => {
    const e = p(0, FICHES[0]!);
    expect(e.some((x) => x.categorie === "taux_brut")).toBe(false);
    expect(e.find((x) => x.categorie === "taux_charge")).toMatchObject({ sensible: true, avant: { taux_horaire_charge: 16.67 }, apres: { taux_horaire_charge: 16.66 } });
    expect(e.find((x) => x.categorie === "coordonnees")?.apres).toEqual({ code_postal: "94400", ville: "Vitry-sur-Seine", date_naissance: "1990-05-17" });
    expect(p(1, FICHES[1]!).find((x) => x.categorie === "forfait")).toMatchObject({ sensible: true, apres: { forfait: true } });
  });
  it("fiche rattachée à une agence : statut et type intacts", () => {
    expect(propositions({ ...lignes[1]!, nom: "MANPOWER Renfort" }, FICHES[7]!).some((x) => x.categorie === "statut")).toBe(false);
  });
  it("les cases cochées d'une même personne partent en une seule ligne, avec leurs valeurs d'avant", () => {
    const choisies = p(1, FICHES[1]!).filter((x) => ["statut", "taux_brut"].includes(x.categorie));
    expect(lignesAAppliquer(choisies)).toEqual([{ employe_id: "f2", avant: { statut_contrat: "Intérim", taux_horaire_brut: null }, apres: { statut_contrat: "CDDU intermittent", taux_horaire_brut: 22.22 } }]);
  });
});
