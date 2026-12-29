import { describe, expect, it } from "vitest";
import { cleNom, dates, depuisIA, enLignes, lireFacture, montants, repartir, type Contexte } from "../compta-lecture";

const X: Contexte = {
  aujourdhui: "2027-03-08", soi: { siren: "999888777", nom: "Atelier Exemple" }, chantiers: [{ id: "a", numero: "7015" }, { id: "b", numero: "7018" }, { id: "c", numero: "7022" }, { id: "d", numero: "94400" }],
  fournisseurs: [{ id: "f1", nom: "Métaux Berthe", cle: "metauxberthe", siren: "552100554", tva: "FR11552100554", delai_jours: 45, fin_de_mois: true, categorie: "matiere" }, { id: "f2", nom: "Bois du Canal", cle: "boisducanal", siren: null, tva: null, delai_jours: null, fin_de_mois: false, categorie: null }], personnes: [{ id: "p1", nom: "Bruno LESTANG" }],
};
const lire = (t: string, fichier = "") => lireFacture(t.trim().split("\n"), { ...X, fichier });

describe("les nombres et les dates d'une ligne", () => {
  it("lit les montants à la française et à l'anglaise, jamais un taux ni un numéro", () => {
    expect(montants("Total TTC 1 440,00 €")).toEqual([1440]); expect(montants("1 791,72 20,00 S")).toEqual([1791.72, 20]); expect(montants("20,00 % 32,00 160,00")).toEqual([32, 160]); expect(montants("2,095.00 net")).toEqual([2095]); expect(montants("Tél. 01.42.49.22.26")).toEqual([]); expect(montants("981,240 €")).toEqual([981.24]); expect(montants("1.450,00")).toEqual([1450]);
  });
  it("lit les dates écrites de toutes les façons", () => { expect(dates("Le 21/02/2027 et le 3 mars 2027, 2027-03-04, 05.03.27")).toEqual(["2027-02-21", "2027-03-03", "2027-03-04", "2027-03-05"]); expect(dates("31/02/2027")).toEqual([]); });
  it("a la même clé de nom que la base", () => { expect(cleNom("S.A.S. Métaux Berthe")).not.toBe(""); expect(cleNom("Métaux Berthe SAS")).toBe("metauxberthe"); expect(cleNom("Bois du Canal")).toBe("boisducanal"); });
  it("remet les mots en lignes", () => { expect(enLignes([{ t: "115,20", x: 300, y: 100, l: 30, h: 10, p: 1 }, { t: "Total", x: 10, y: 100.6, l: 25, h: 10, p: 1 }, { t: "TTC", x: 38, y: 100, l: 18, h: 10, p: 1 }, { t: "Facture", x: 10, y: 700, l: 40, h: 14, p: 1 }])).toEqual(["Facture", "Total TTC   115,20"]); });
});
describe("lire une facture", () => {
  it("la facture simple d'un fournisseur inconnu", () => {
    const r = lire("Panneaux Réunis\nZ.I. de la Doller\nFacture   FV2702-00111\nLe 21/02/2027\nRef. Désignation Qté Unité PU Montant\nY-50175N Jonc transparent 14 x 3 mm 1 Bobine(s) 76,00 76,00\nPORT Frais de livraison 1 20,00 20,00\nTotal EUR HT 96,00\nTVA 20% 19,20\nTotal EUR TTC 115,20\nDate d'échéance 30/04/2027\nSIRET 73282932000074 TVA FR44732829320");
    expect(r).toMatchObject({ genre: "facture", numero: "FV2702-00111", le: "2027-02-21", echeance: "2027-04-30", ht: 96, tva: 19.2, ttc: 115.2, siren: "732829320", tva_fournisseur: "FR44732829320", fournisseur: "Panneaux Réunis", fournisseur_id: null }); expect(r.incertain).toContain("chantier");
  });
  it("reconnaît le fournisseur par son SIREN et le chantier par son numéro, pas par le code postal", () => {
    const r = lire("FACTURE\nFacture N° AFA013965 du 28/02/27\nN° intracommunautaire client : FR20999888777\nchantier 7018\n94400 VITRY-SUR-SEINE\nCollier écrou 190 Pièce(s) 4,3037 817,70\nTotal HT 817,70 €\nTVA 20% 163,54 €\nNET A PAYER Total TTC 981,24 €\nSIRET 55210055400013");
    expect(r).toMatchObject({ fournisseur_id: "f1", fournisseur: "Métaux Berthe", numero: "AFA013965", le: "2027-02-28", ht: 817.7, ttc: 981.24 }); expect(r.chantiers).toEqual([{ id: "b", numero: "7018", ht: 817.7 }]); expect(r.reste).toBe(0);
  });
  it("prend le numéro dans le nom du fichier s'il est aussi dans la page", () => { const r = lire("28/02/2027 1177951\nFacture\nPeinture blanc 12 L 135,05\nTotal Hors taxes 135,05\nTotal T.V.A. 20.00% (1) 27.01\nNet à payer 162.06 €\nVIREMENT - 30 J FDM LE 15 Au 15/04/2027", "Couleurs Vallon Facture_1177951.pdf"); expect(r).toMatchObject({ numero: "1177951", fournisseur: "Couleurs Vallon", ttc: 162.06, ht: 135.05, le: "2027-02-28", echeance: "2027-04-15" }); });
  it("une facture mensuelle : la part de chaque chantier, d'après les références", () => {
    const r = lire("FACTURE 1S064136-202702\nDu 28/02/2027\nRéf. cde client 7015 QUAI DES EXEMPLES\nBon de livraison 1351038 du 05/02/2027\nTOLE ALU 27,50 KGM 5,53 152,08 20,00\nTRANSPORT 1 6,00 6,00 20,00\nRéf. cde client BON POUR ACCORD BRUNO\nTUBE CARRE 183,00 MTR 3,50 640,50 20,00\nRéf. cde client CHANTIER 7022\nCORNIERE 90,60 MTR 1,03 93,32 20,00\nTotal HT 891,90\nTotal TVA 178,38\nTotal TTC 1 070,28");
    expect(r.ht).toBe(891.9); expect(r.chantiers).toEqual([{ id: "a", numero: "7015", ht: 158.08 }, { id: "c", numero: "7022", ht: 93.32 }]); expect(r.reste).toBe(640.5); expect(r.incertain).toContain("chantier");
  });
  it("un chantier par ligne", () => { const r = lire("Facture N° 14942\nDate : 28/02/2027\n001 1 U 7015 rails alu découpe 150.00 150.00\n002 1 U supplément tôle 495.00 495.00\n003 1000 U 7018 Platines 1.45 1 450.00\nTotal HT : 2 095.00\nTVA (20%) : 419.00\nTTC : 2 514.00\nAcompte : 2 514.00\nReste à payer : 0.00"); expect(r.chantiers).toEqual([{ id: "a", numero: "7015", ht: 150 }, { id: "b", numero: "7018", ht: 1450 }]); expect(r.reste).toBe(495); expect(r.ttc).toBe(2514); });
  it("un acompte déjà payé se retire", () => { const r = lire("Facture N° FA27-245\nDate : 24/02/2027\nDate d'échéance : 26/03/2027\nTotal HT 2 840,00\nTotal TVA 568,00\nTotal TTC 3 408,00\nAcomptes 1 136,00\nNet à payer 2 272,00 €"); expect(r).toMatchObject({ ttc: 2272, ht: 1893.33, tva: 378.67, acompte: 1136, echeance: "2027-03-26" }); });
  it("un avoir, un devis, une commande", () => { expect(lire("AVOIR N° AV-331\nDate : 01/03/2027\nTotal HT 100,00\nTVA 20,00\nTotal TTC 120,00").genre).toBe("avoir"); expect(lire("Devis n° DV-9\nTotal HT 100,00").genre).toBe("devis"); expect(lire("Confirmation de commande 77", "").genre).toBe("commande"); });
  it("sans TVA quand la page le dit", () => { expect(lire("Facture n° 2027-06\nLe 02/03/2027\nPose sur site\nTotal 650,00 €\nTVA non applicable, article 293 B du CGI")).toMatchObject({ ht: 650, tva: 0, ttc: 650, numero: "2027-06" }); });
  it("rien d'inventé quand il n'y a rien", () => { const r = lire("Bonjour\nVoici la photo"); expect(r).toMatchObject({ ht: null, ttc: null, numero: null, le: null, chantiers: [] }); expect(r.incertain).toEqual(["fournisseur", "montants", "date", "numéro", "chantier"]); });
  it("un prénom de la maison dit à qui demander", () => { expect(lire("Facture 9-101\nVotre Référence BL : CMD BRUNO\nTotal HT 10,00\nTVA 2,00\nTTC 12,00").qui?.id).toBe("p1"); });
  it("répartit sans se tromper de colonne", () => { expect(repartir(["Réf. client 7015", "Vis 10,00 2,00 20,00", "Réf. client 7018", "Colle 5,00 3,00 15,00"], X.chantiers, 35).parts.map((p) => p.ht)).toEqual([20, 15]); expect(repartir(["Réf. client 7015", "Vis 20,00", "Réf. client 7018", "Colle 15,00"], X.chantiers, 40)).toMatchObject({ reste: null }); });
  it("contrôle aussi ce que rend l'IA", () => { expect(depuisIA({ fournisseur: "METAUX BERTHE SAS", ht: 100, tva: 20, ttc: 120, numero: "A1", date: "2027-03-01", references: ["chantier 7015"] }, X)).toMatchObject({ fournisseur_id: "f1", ht: 100, incertain: [] }); expect(depuisIA({ fournisseur: "X", ht: 100, tva: 20, ttc: 150, date: "2099-01-01" }, X).incertain).toEqual(["fournisseur", "montants", "numéro", "date", "chantier"]); });
});
