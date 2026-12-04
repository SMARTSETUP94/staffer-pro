import { describe, expect, it } from "vitest";
import { prepareWrite } from "../write-preview";
import type { McpAppContext } from "../policy";

// Aperçu du passage en perdu : données fictives, aucune base.
const ID = "00000000-0000-4000-8000-000000000001";
const affaire = { id: ID, numero: "9990", nom: "Stand fictif", client: "Client fictif", phase: "opportunite", statut_opportunite: "envoye", ca_estime_ht: 1000, updated_at: "2026-12-04T10:00:00Z" };
function contexte(o: { affaire?: Record<string, unknown>; signes?: number; ouverts?: number; retenu?: unknown[] } = {}) {
  const chaine = (table: string) => {
    let ouvert = false;
    const q: any = { select: () => q, eq: () => q, is: () => q, or: () => q, in: () => { ouvert = true; return q; },
      maybeSingle: async () => ({ data: table === "affaires" ? (o.affaire ?? affaire) : null, error: null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ count: ouvert ? (o.ouverts ?? 0) : (o.signes ?? 0), error: null }).then(ok) };
    return q;
  };
  return { db: { from: chaine, rpc: async (name: string) => ({ data: name === "devis_retenu_pipeline" ? (o.retenu ?? []) : null, error: null }) }, caps: new Set<string>() } as unknown as McpAppContext;
}
const args = (extra: Record<string, unknown> = {}) => ({ affaire_id: ID, champs: { statut: "perdu", motif: "Budget annulé" }, mode: "conversation", ...extra });

describe("aperçu du passage en perdu", () => {
  it("montre numéro, intitulé, client, montant retenu et statut actuel, et prévient pour les devis ouverts", async () => {
    const p = await prepareWrite(contexte({ ouverts: 2, retenu: [{ numero: "9990-R1", net_ht: 4200, source_montant: "devis" }] }), "mettre_a_jour_opportunite", args());
    expect(p.after["a_verifier"]).toEqual({ numero: "9990", intitule: "Stand fictif", client: "Client fictif", montant_retenu_ht: 4200, source_montant: "devis", devis_retenu: "9990-R1", statut_actuel: "envoye" });
    expect(p.payload).toEqual({ patch: { statut_opportunite: "perdu" }, motif: "Budget annulé", mode: "conversation" });
    expect(p.warnings.join(" ")).toContain("2 devis encore ouvert(s) passeront automatiquement en « Refusé »");
  });
  it("sans devis : le montant retenu est l'estimation", async () => {
    const p = await prepareWrite(contexte(), "mettre_a_jour_opportunite", args());
    expect(p.after["a_verifier"]).toMatchObject({ montant_retenu_ht: 1000, source_montant: "estime" });
  });
  it.each([["autonomie", "autonomie"], ["mode absent", undefined]])("refuse en %s", async (_n, mode) => {
    await expect(prepareWrite(contexte(), "mettre_a_jour_opportunite", args({ mode }))).rejects.toThrow("refusé en autonomie");
  });
  it("refuse si un devis est signé", async () => {
    await expect(prepareWrite(contexte({ signes: 1 }), "mettre_a_jour_opportunite", args())).rejects.toThrow("devis est signé");
  });
  it("refuse si l'affaire n'est plus une opportunité", async () => {
    await expect(prepareWrite(contexte({ affaire: { ...affaire, phase: "signe" } }), "mettre_a_jour_opportunite", args())).rejects.toThrow("déjà signée");
  });
  it.each(["perdu", "gagne", "termine"])("refuse si déjà %s", async (s) => {
    await expect(prepareWrite(contexte({ affaire: { ...affaire, statut_opportunite: s } }), "mettre_a_jour_opportunite", args())).rejects.toThrow("déjà gagnée, perdue ou clôturée");
  });
  it("la confirmation renvoie exactement le même contenu à écrire que l'aperçu", async () => {
    const apercu = await prepareWrite(contexte(), "mettre_a_jour_opportunite", args());
    const confirmation = await prepareWrite(contexte(), "mettre_a_jour_opportunite", args({ confirmation_id: ID }));
    expect(confirmation.payload).toEqual(apercu.payload);
  });
  it("les autres statuts ne demandent pas de mode", async () => {
    const p = await prepareWrite(contexte(), "mettre_a_jour_opportunite", { affaire_id: ID, champs: { statut: "presque_gagne" } });
    expect(p.payload).toEqual({ patch: { statut_opportunite: "presque_gagne" } });
  });
});
