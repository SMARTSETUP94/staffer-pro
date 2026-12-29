import { describe, expect, it } from "vitest";
import { z } from "zod";
import serveur from "../index";
import { TOOL_CAPS } from "../config";
import { atelierEnregistrerSchema, atelierSchema, atelierWriteEnabled } from "../atelier";

const s = serveur as unknown as { version: string; instructions: string; tools: { name: string; annotations: { readOnlyHint: boolean }; enabled?: (c: unknown) => boolean }[] };
const ID = "11111111-1111-4111-8111-111111111111", ecrit = z.object(atelierEnregistrerSchema).strict(), lit = z.object(atelierSchema).strict(), gestes = (...actions: unknown[]) => ecrit.safeParse({ mode: "conversation", actions }).success;

describe("Serveur MCP 2.20.0 : atelier", () => {
  it("une lecture, une écriture, la consigne", () => {
    expect(s.version).toBe("2.20.0"); for (const n of ["atelier", "atelier_enregistrer"]) expect(s.tools.filter((t) => t.name === n)).toHaveLength(1);
    expect(s.tools.find((t) => t.name === "atelier")!.annotations.readOnlyHint).toBe(true); expect(TOOL_CAPS.atelier).toBe("section.affaires");
    expect(s.instructions).toContain("Atelier : atelier_enregistrer, seulement sur demande explicite de la personne dans la conversation, après aperçu et accord, jamais en autonomie.");
  });
  it("l'écriture n'est proposée que si la base est prête et avec le droit d'écriture", () => {
    const outil = s.tools.find((t) => t.name === "atelier_enregistrer")!, c = (atelierPret: boolean, caps: string[]) => ({ appContext: { atelierPret, caps: new Set(caps) } });
    expect(outil.enabled!(c(true, ["api.mcp.write"]))).toBe(true); expect(outil.enabled!(c(false, ["api.mcp.write"]))).toBe(false); expect(atelierWriteEnabled({ caps: new Set(["api.mcp"]), atelierPret: true } as never)).toBe(false);
  });
});
describe("Arguments stricts", () => {
  it("accepte les gestes connus", () => expect(gestes({ geste: "travail", affaire_id: ID, metier_id: 1, jours: ["2027-03-08"], personnes: [{ id: ID }], remplacer: true }, { geste: "fini", piece_id: ID, metier_id: 9 }, { geste: "prevenir", affaire_id: ID, quoi: "retard", jours: 2 }, { geste: "machine", id: ID, etat: "arret", texte: "Broche", retour_le: "2027-03-09" }, { geste: "controle", genre: "depart", affaire_id: ID, points: [{ texte: "Peinture sèche", etat: "bon" }] })).toBe(true));
  it("refuse le reste", () => { for (const g of [{ geste: "supprimer" }, { geste: "option", cle: "points_depart" }, { geste: "fini", piece_id: ID, metier_id: 6 }, { geste: "note", affaire_id: ID, texte: "x", taux: 1 }, { geste: "travail", personnes: [] }, { geste: "renfort", nombre: 40 }, { geste: "accueil", signature: "x" }]) expect(gestes(g), JSON.stringify(g)).toBe(false); expect(gestes()).toBe(false); expect(gestes(...Array(81).fill({ geste: "note", affaire_id: ID, texte: "x" }))).toBe(false); });
  it("lecture : vues connues seulement", () => { expect(lit.safeParse({ vue: "jour", date: "2027-03-08" }).success).toBe(true); expect(lit.safeParse({ vue: "journal" }).success).toBe(false); expect(lit.safeParse({ vue: "jour", employe_id: ID }).success).toBe(false); });
});
