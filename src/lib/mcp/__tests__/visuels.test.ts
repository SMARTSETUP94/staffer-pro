// Lot 2.31 : les outils des visuels, sur la vraie proposition (base jetable). Invisibles tant que le SQL manque.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ACTEUR, AFFAIRE, DOC, creerBanc } from "../../visuels/__tests__/banc-visuels";
import lire from "../tools/visuels_lire";
import enregistrer from "../tools/visuels_enregistrer";
import serveur from "../index";
import { oublierSondeVisuels, visuelsEnPlace } from "../sonde-visuels";
import type { McpAppContext } from "../policy";

let banc: Awaited<ReturnType<typeof creerBanc>>;
beforeAll(async () => { banc = await creerBanc(); }, 120_000);
afterAll(async () => { await banc.close(); });
beforeEach(async () => { await banc.db.exec("BEGIN"); });
afterEach(async () => { await banc.db.exec("ROLLBACK"); });

/** La base vue par le connecteur : les fonctions sous le jeton, et les deux lectures directes dont les outils ont besoin. */
function base() {
  return {
    async rpc(nom: string, args: Record<string, unknown> = {}) {
      await banc.db.exec("SAVEPOINT appel");
      try { const data = await banc.rpc("claude", nom, args); await banc.db.exec("RELEASE SAVEPOINT appel"); return { data, error: null }; }
      catch (e) { await banc.db.exec("ROLLBACK TO SAVEPOINT appel"); return { data: null, error: { code: (e as { code?: string }).code, message: (e as Error).message } }; }
    },
    from(table: string) {
      const q = {
        select: () => q, eq: () => q, is: () => q,
        maybeSingle: async () => ({ data: { id: AFFAIRE, numero: "REC-6001", nom: "Essai", updated_at: "x" }, error: null }),
        insert: async (l: Record<string, unknown>) => {
          if (table === "mcp_audit_log") await banc.db.query("INSERT INTO mcp_audit_log(user_id,client_id,tool,statut,arguments) VALUES($1,$2,$3,$4,$5)", [l.user_id, l.client_id, l.tool, l.statut, JSON.stringify(l.arguments ?? {})]);
          return { error: null };
        },
      };
      return q;
    },
  };
}
const contexte = (extra: Partial<McpAppContext> = {}): McpAppContext => ({
  db: base() as never, userId: ACTEUR, clientId: "claude", caps: new Set(["section.affaires", "api.mcp", "api.mcp.write"]),
  writeScopes: new Set(["section.affaires"]), canWrite: true, visuelsPrets: true, ...extra,
});
const appeler = async (outil: any, args: Record<string, unknown>, ctx = contexte()) => {
  const r = await outil.handler(args, { appContext: ctx });
  return { erreur: Boolean(r.isError), corps: JSON.parse(r.content[0].text) };
};

describe("outils des visuels", () => {
  it("n'apparaissent que si le SQL est appliqué, et l'écriture seulement avec le droit d'écrire", () => {
    const actifs = (o: any, c: McpAppContext) => o.enabled({ appContext: c });
    for (const o of [lire, enregistrer]) expect(actifs(o, contexte({ visuelsPrets: false }))).toBe(false);
    expect(actifs(lire, contexte({ canWrite: false }))).toBe(true);
    expect(actifs(enregistrer, contexte({ canWrite: false }))).toBe(false);
    expect(JSON.stringify(serveur)).toContain("visuels_enregistrer");
  });
  it("la sonde garde « oui », et ne redemande « non » qu'après dix minutes", async () => {
    let appels = 0, reponse: unknown = { data: null, error: { code: "PGRST202" } };
    const db = { rpc: async () => { appels++; return reponse; } };
    oublierSondeVisuels();
    expect(await visuelsEnPlace(db, 0)).toBe(false);
    expect(await visuelsEnPlace(db, 1000)).toBe(false);
    expect(appels).toBe(1);
    reponse = { data: true, error: null };
    expect(await visuelsEnPlace(db, 601_000)).toBe(true);
    expect(await visuelsEnPlace(db, 9_999_999)).toBe(true);
    expect(appels).toBe(2);
    oublierSondeVisuels();
  });
  it("aperçu, confirmation, puis lecture sans lien ni chemin de fichier", async () => {
    const args = { affaire_id: AFFAIRE, lignes: [{ nom: "Totem", largeur_mm: 600, hauteur_mm: 1800, exemplaires: 2, document_id: DOC }] };
    const apercu = await appeler(enregistrer, args);
    expect(apercu.corps).toMatchObject({ statut: "preview", lignes: [{ nouveau: true, apres: { nom: "Totem", etat: "recu", fichier: "panneau-v1.pdf" } }] });
    const fait = await appeler(enregistrer, { ...args, confirmation_id: apercu.corps.confirmation_id });
    expect(fait.corps.statut).toBe("executed");
    expect((await appeler(enregistrer, { ...args, confirmation_id: apercu.corps.confirmation_id })).corps.idempotent).toBe(true);
    const lu = await appeler(lire, { affaire_id: AFFAIRE });
    expect(lu.corps.rows).toHaveLength(1);
    expect(lu.corps.rows[0]).toMatchObject({ nom: "Totem", exemplaires: 2, etat: "recu" });
    for (const texte of [JSON.stringify(lu.corps), JSON.stringify(apercu.corps), JSON.stringify(fait.corps)]) expect(texte).not.toMatch(/https?:|essai\/|storage|vignette|data:image/);
  });
  it("règle et retire les lés par le même circuit", async () => {
    const poser = async (args: Record<string, unknown>) => { const a = await appeler(enregistrer, args); await appeler(enregistrer, { ...args, confirmation_id: a.corps.confirmation_id }); };
    await poser({ affaire_id: AFFAIRE, lignes: [{ nom: "Bâche", largeur_mm: 4000, hauteur_mm: 2500, les: { bobine: 1370, recouvrement: 10, sens: "vertical" } }] });
    let v = (await appeler(lire, { affaire_id: AFFAIRE })).corps.rows[0];
    expect(v.les).toEqual({ bobine: 1370, recouvrement: 10, sens: "vertical" });
    await poser({ affaire_id: AFFAIRE, lignes: [{ id: v.id, version: v.version, les: null }] });
    v = (await appeler(lire, { affaire_id: AFFAIRE })).corps.rows[0];
    expect(v.les).toBeNull();
  });
  it("refuse sans droit, avec des arguments changés, et le journalise", async () => {
    expect((await appeler(enregistrer, { affaire_id: AFFAIRE, lignes: [{ nom: "X" }] }, contexte({ canWrite: false }))).erreur).toBe(true);
    const a = await appeler(enregistrer, { affaire_id: AFFAIRE, lignes: [{ nom: "X" }] });
    const autre = await appeler(enregistrer, { affaire_id: AFFAIRE, lignes: [{ nom: "Y" }], confirmation_id: a.corps.confirmation_id });
    expect(autre).toMatchObject({ erreur: true, corps: { statut: "refused" } });
    const refus = (await banc.db.query("SELECT 1 FROM mcp_audit_log WHERE tool='visuels_enregistrer' AND statut='refused'")).rows.length;
    expect(refus).toBe(2);
  });
});
