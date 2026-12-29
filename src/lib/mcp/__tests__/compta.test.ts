import { describe, expect, it } from "vitest";
import { z } from "zod";
import serveur from "../index";
import { TOOL_CAPS } from "../config";
import { comptaEnregistrerSchema, comptaSchema, comptaWriteEnabled, GESTES_COMPTA } from "../compta";

const s = serveur as unknown as { version: string; instructions: string; tools: { name: string; annotations: { readOnlyHint: boolean }; enabled?: (c: unknown) => boolean }[] };
const ID = "11111111-1111-4111-8111-111111111111", ecrit = z.object(comptaEnregistrerSchema).strict(), lit = z.object(comptaSchema).strict(), gestes = (...actions: unknown[]) => ecrit.safeParse({ mode: "conversation", actions }).success;

describe("Serveur MCP 2.20.0 : comptabilité", () => {
  it("une lecture, une écriture, la consigne", () => {
    expect(s.version).toBe("2.20.0"); for (const n of ["compta", "compta_enregistrer"]) expect(s.tools.filter((t) => t.name === n)).toHaveLength(1);
    expect(s.tools.find((t) => t.name === "compta")!.annotations.readOnlyHint).toBe(true); expect(TOOL_CAPS.compta).toBe("section.affaires");
    expect(s.instructions).toContain("Comptabilité : compta_enregistrer, seulement sur demande explicite de la personne dans la conversation, après aperçu et accord, jamais en autonomie.");
  });
  it("l'écriture n'est proposée que si la base est prête et avec le droit d'écriture", () => {
    const outil = s.tools.find((t) => t.name === "compta_enregistrer")!, c = (comptaPret: boolean, caps: string[]) => ({ appContext: { comptaPret, caps: new Set(caps) } });
    expect(outil.enabled!(c(true, ["api.mcp.write"]))).toBe(true); expect(outil.enabled!(c(false, ["api.mcp.write"]))).toBe(false); expect(comptaWriteEnabled({ caps: new Set(["api.mcp"]), comptaPret: true } as never)).toBe(false);
  });
  it("ce qui engage l'entreprise reste à l'écran", () => { for (const g of ["lot_valider", "lot_paye", "frais_valider", "frais_rembourser", "frais_rejeter", "reglage", "facture_emise", "reglement_annuler", "papier_retirer"]) expect((GESTES_COMPTA as readonly string[]).includes(g), g).toBe(false); });
});
describe("Arguments stricts", () => {
  it("accepte les gestes connus", () => expect(gestes({ geste: "facture_preparer", affaire_id: ID, devis_id: ID, nature: "acompte", pourcentage: 50 }, { geste: "piece_deposer", genre: "facture", fournisseur: "Bois du Canal", numero: "FA-1", le: "2027-03-04", ht: "1 200,00", tva: 240, ttc: 1440, chantiers: [{ id: ID }] }, { geste: "accord_demander", id: ID, a: [ID] }, { geste: "manque_demander", a: ID, texte: "La facture du loueur" }, { geste: "lot_creer", prevu_le: "2027-03-11" }, { geste: "relance", id: ID, niveau: 2, moyen: "mail" })).toBe(true));
  it("refuse le reste", () => { for (const g of [{ geste: "supprimer" }, { geste: "lot_valider", id: ID }, { geste: "facture_emise", id: ID, numero: "1" }, { geste: "reglement", id: ID, montant: 10, iban: "FR76" }, { geste: "piece_deposer", genre: "contrat" }, { geste: "facture_preparer", pourcentage: 120 }, { geste: "piece_deposer", ht: -5 }]) expect(gestes(g), JSON.stringify(g)).toBe(false); expect(gestes()).toBe(false); expect(gestes(...Array(61).fill({ geste: "lot_annuler", id: ID }))).toBe(false); });
  it("lecture : vues connues seulement", () => { expect(lit.safeParse({ vue: "factures", sous: "retard" }).success).toBe(true); expect(lit.safeParse({ vue: "reglages" }).success).toBe(false); expect(lit.safeParse({ vue: "accueil", iban: "x" }).success).toBe(false); });
});
