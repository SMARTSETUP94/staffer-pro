// Les statuts de la liste et les écarts, tels que Gabin les a décrits.
import { describe, expect, it } from "vitest";
import {
  differences,
  ecartDates,
  etatDemande,
  lienOuvert,
  valeurProposee,
  type Demande,
  type FicheClient,
} from "../regles";

const base: Demande = {
  id: "d",
  affaire_id: "a",
  genre: "commande",
  langue: "fr",
  titre: "t",
  copie: { projet: "p", devis_numero: "1", devis_date: "2027-01-01" },
  devis_id: null,
  piece_id: null,
  date_voulue: null,
  cree_le: "2027-01-02",
  cree_par: null,
  expire_le: "2027-01-23",
  expire: false,
  ouvert_le: null,
  repondu_le: null,
  ferme_le: null,
  enregistre_le: null,
  enregistre: null,
  reponses: [],
  fichiers: [],
};
const r = (contenu: Record<string, unknown>, id = "r") => ({ id, cree_le: "2027-01-03", contenu });
const d = (x: Partial<Demande>): Demande => ({ ...base, ...x });

describe("les statuts", () => {
  it("sans réponse : en attente, expiré ou fermé", () => {
    expect(etatDemande(base)).toBe("attente");
    expect(etatDemande(d({ expire: true }))).toBe("expire");
    expect(etatDemande(d({ ferme_le: "2027-01-04" }))).toBe("ferme");
  });
  it("une réponse reçue reste à traiter, même après l'expiration", () => {
    expect(etatDemande(d({ reponses: [r({})], expire: true }))).toBe("a_enregistrer");
    expect(etatDemande(d({ reponses: [r({})], enregistre_le: "x" }))).toBe("enregistre");
  });
  it("accord : validé, c'est répondu ; un changement demande un geste", () => {
    const accord = { genre: "accord" as const };
    expect(etatDemande(d({ ...accord, reponses: [r({ decision: "valide" })] }))).toBe("repondu");
    expect(etatDemande(d({ ...accord, reponses: [r({ decision: "changement" })] }))).toBe(
      "a_enregistrer",
    );
  });
  it("livraison : un retard après la date notée redemande un geste", () => {
    const l = { genre: "livraison" as const, piece_id: "p", date_voulue: "2027-02-01" };
    const premiere = r({ type: "confirme", date: "2027-02-01" }, "1");
    expect(etatDemande(d({ ...l, reponses: [premiere] }))).toBe("a_enregistrer");
    const note = { reponse_id: "1" };
    expect(etatDemande(d({ ...l, reponses: [premiere], enregistre: note }))).toBe("enregistre");
    const retard = r({ type: "retard", date: "2027-02-08" }, "2");
    expect(etatDemande(d({ ...l, reponses: [premiere, retard], enregistre: note }))).toBe(
      "a_enregistrer",
    );
    // Sans commande en comptabilité, une confirmation à la date voulue n'attend rien.
    expect(etatDemande(d({ ...l, piece_id: null, reponses: [premiere] }))).toBe("repondu");
  });
  it("commande et accord se ferment après la réponse, pas la livraison", () => {
    expect(lienOuvert(d({ repondu_le: "x" }))).toBe(false);
    expect(lienOuvert(d({ genre: "livraison", repondu_le: "x" }))).toBe(true);
    expect(lienOuvert(d({ genre: "livraison", ferme_le: "x" }))).toBe(false);
  });
});

describe("dates et fiche client", () => {
  it("dit l'écart avec la date voulue", () => {
    expect(ecartDates("2027-02-04", "2027-02-01")).toBe("3 jours après la date voulue");
    expect(ecartDates("2027-01-31", "2027-02-01")).toBe("1 jour avant la date voulue");
    expect(ecartDates("2027-02-01", "2027-02-01")).toBe("à la date voulue");
  });
  it("une ligne par différence, ignorant espaces, casse et réponses vides", () => {
    const fiche: FicheClient = {
      id: "c",
      nom: "Maison Fictive",
      raison_sociale: null,
      adresse: "1 rue Inventée",
      code_postal: "75001",
      ville: "Paris",
      siren: "552100554",
      tva_intracom: "FR40303265045",
      emails_facturation: ["a@x.test", "b@x.test"],
    };
    const contenu = {
      societe: "maison  fictive",
      adresse: "",
      code_postal: "75002",
      ville: "PARIS",
      siren: "552 100 554",
      tva: "fr40 303265045",
      emails: ["B@x.test", "a@x.test"],
    };
    expect(differences(fiche, contenu)).toEqual([
      { champ: "code_postal", libelle: "Code postal", avant: "75001", apres: "75002" },
    ]);
    expect(valeurProposee("siren", contenu)).toBe("552100554");
  });
});
