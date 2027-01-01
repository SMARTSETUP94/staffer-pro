import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { readData } from "../read-data";
import { prepareWrite } from "../write-preview";
import type { McpAppContext } from "../policy";

type Row = Record<string, any>;
// Base fictive : applique vraiment les filtres et la pagination aux lignes de chaque table.
function dbFixture(tables: Record<string, Row[]>, errors: Record<string, unknown> = {}, tout = true) {
  const from = vi.fn((table: string) => {
    let rows = tables[table] ?? [];
    const q: any = {};
    q.select = () => q;
    q.eq = (key: string, value: unknown) => { rows = rows.filter(r => r[key] === value); return q; };
    q.in = (key: string, values: unknown[]) => { rows = rows.filter(r => values.includes(r[key])); return q; };
    q.is = (key: string, value: unknown) => { rows = rows.filter(r => (r[key] ?? null) === value); return q; };
    q.order = () => q;
    q.limit = (n: number) => { rows = rows.slice(0, n); return q; };
    q.range = (start: number, end: number) => { rows = rows.slice(start, end + 1); return q; };
    q.maybeSingle = async () => ({ data: rows[0] ?? null, error: errors[table] ?? null });
    q.then = (ok: (result: unknown) => unknown) => Promise.resolve({ data: rows, error: errors[table] ?? null }).then(ok);
    return q;
  });
  const rpc = vi.fn(async (name: string) => ({ data: name === "user_cap_scope" ? "all" : name === "heures_voit_tout" ? tout : null, error: null }));
  return { from, rpc };
}
function contexte(db: ReturnType<typeof dbFixture>, caps: string[] = []) {
  return { db, caps: new Set(caps), userId: "u", clientId: "c" } as unknown as McpAppContext;
}
const objets = [{ id: "o1", nom: "Objet un", archive: false, affaire_id: "a" }, { id: "o2", nom: "Objet deux", archive: false, affaire_id: "a" }];
function fiche(tout = true, errors: Record<string, unknown> = {}, audit = true, hours?: Row[]) {
  const db = dbFixture({
    affaires: [{ id: "a", numero: "6067", nom: "Décor", phase: "fabrication" }],
    fabrication_objets: objets,
    objet_heures_metier: objets.map(o => ({ objet_id: o.id, metier_id: 1, heures_prevues: 10 })),
    heures_saisies: hours ?? [
      { id: "h1", fabrication_objet_id: "o1", metier_id: 1, heures_reelles: 2, statut: "valide" },
      { id: "h2", fabrication_objet_id: "o1", metier_id: 1, heures_reelles: 3, statut: "valide" },
      { id: "h3", fabrication_objet_id: "o2", metier_id: 1, heures_reelles: 7, statut: "valide" },
      { id: "h4", fabrication_objet_id: "o1", metier_id: 1, heures_reelles: 100, statut: "soumis" },
    ],
  }, errors, tout);
  return { db, ctx: contexte(db, ["objet.view", ...(audit ? ["heures.audit"] : [])]) };
}
async function lireFiche(ctx: McpAppContext) {
  const r = await readData(ctx, "fiche_affaire", { affaire_id: "a", limit: 25, cursor: "0" });
  return r.rows[0] as Row;
}
describe("lot 2.24 — fiche avec objets", () => {
  it("additionne seulement les saisies validées des deux objets, sans demander la vue fermée", async () => {
    const { db, ctx } = fiche();
    const r = await lireFiche(ctx);
    expect(r.objets.map((o: Row) => o.heures_metier[0].heures_reelles_validees)).toEqual([5, 7]);
    expect(db.from).not.toHaveBeenCalledWith("v_objet_heures_consolidees");
  });
  it.each(["droit", "tout", "erreur"])("garde la fiche lisible et null pour %s", async (cas) => {
    const { db, ctx } = fiche(cas !== "tout", cas === "erreur" ? { heures_saisies: { message: "refus" } } : {}, cas !== "droit");
    const r = await lireFiche(ctx);
    expect(r.objets).toHaveLength(2);
    expect(r.objets.map((o: Row) => o.heures_metier[0].heures_reelles_validees)).toEqual([null, null]);
    expect(db.from).not.toHaveBeenCalledWith("v_objet_heures_consolidees");
    if (cas !== "erreur") expect(db.from).not.toHaveBeenCalledWith("heures_saisies");
  });
  it("lit au-delà de la première page", async () => {
    const { ctx } = fiche(true, {}, true, Array.from({ length: 1001 }, (_, i) => ({ id: String(i), fabrication_objet_id: "o1", metier_id: 1, heures_reelles: 1, statut: "valide" })));
    expect((await lireFiche(ctx)).objets[0].heures_metier[0].heures_reelles_validees).toBe(1001);
  });
  it("ne renvoie pas une somme partielle à la borne de 20 000", async () => {
    const { ctx } = fiche(true, {}, true, Array.from({ length: 20000 }, (_, i) => ({ id: String(i), fabrication_objet_id: "o1", metier_id: 1, heures_reelles: 1, statut: "valide" })));
    expect((await lireFiche(ctx)).objets[0].heures_metier[0].heures_reelles_validees).toBeNull();
  });
  it("le connecteur ne demande plus la vue consolidée", () => {
    expect(readFileSync("src/lib/mcp/read-data.ts", "utf8")).not.toContain('from("v_objet_heures_consolidees")');
  });
});
const client = (id: string, nom: string, extra: Row = {}) => ({ id, nom, actif: true, fusionne_dans: null, ...extra });
async function apercu(clients: Row[], args: Row, contacts: Row[] = []) {
  return prepareWrite(contexte(dbFixture({ clients, client_contacts: contacts })), "creer_opportunite", { intitule: "Nouveau stand", ...args });
}
describe("lot 2.24 — client et contact connus", () => {
  it("retrouve un nom sans accents ni ponctuation sans changer la charge utile", async () => {
    const p = await apercu([client("c1", "Société — Décor")], { client_nom: "societe decor" });
    expect(p.after.client_existant).toEqual({ id: "c1", nom: "Société — Décor" });
    expect(p.warnings).toContain("Client déjà connu : « Société — Décor » sera repris, aucun doublon ne sera créé.");
    expect(p.payload).toEqual({ intitule: "Nouveau stand", client_nom: "societe decor" });
  });
  it("suit une fiche fusionnée", async () => {
    const p = await apercu([client("ancien", "Ancien", { fusionne_dans: "nouveau" }), client("nouveau", "Conservé")], { client_id: "ancien" });
    expect(p.after.client_existant).toEqual({ id: "nouveau", nom: "Conservé" });
    expect(p.payload.client_id).toBe("ancien");
  });
  it("refuse une fiche archivée avec la phrase prévue", async () => {
    await expect(apercu([client("c1", "Archivé", { actif: false })], { client_nom: "Archivé" })).rejects.toThrow("Ce client existe déjà, mais sa fiche est archivée : « Archivé ». Réactivez-la dans Staffing, puis recommencez.");
  });
  it.each([false, true])("un client vraiment nouveau reste inchangé (creer_client=%s)", async (creer_client) => {
    const p = await apercu([], { client_nom: "Nouveau", creer_client });
    expect(p.after.client_existant).toBeNull();
    expect(p.warnings).toEqual([creer_client ? "Création du client incluse dans la confirmation." : "Client inconnu : refaire l’aperçu avec creer_client=true pour inclure sa création."]);
  });
  it.each(["email", "nom"])("annonce le contact connu par %s", async (cas) => {
    const contact = cas === "email" ? { email: " CONTACT@EXEMPLE.FR " } : { nom: "Jean Decor" };
    const p = await apercu([client("c1", "Client")], { client_id: "c1", contact }, [{ id: "k", client_id: "c1", prenom: "Jean", nom: "Décor", email: "contact@exemple.fr", actif: true }]);
    expect(p.warnings).toContain(`Contact déjà connu chez ce client (${cas === "email" ? "même e-mail" : "même nom"}) : il sera repris, seules ses cases vides seront complétées.`);
    expect(p.payload.contact).toEqual(contact);
  });
  it("un identifiant inconnu reste refusé", async () => {
    await expect(apercu([], { client_id: "absent" })).rejects.toThrow("Client introuvable");
  });
});
