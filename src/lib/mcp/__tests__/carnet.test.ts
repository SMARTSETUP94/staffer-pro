// Lot 2.32 : les outils du carnet, sur les vraies propositions (base jetable). Invisibles tant que le SQL manque.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ACTEUR, AFFAIRE, CLE, creerBanc } from "../../carnet/__tests__/banc-carnet";
import lire from "../tools/teintes_lire";
import enregistrer from "../tools/teintes_enregistrer";
import serveur from "../index";
import { carnetEnPlace, oublierSondeCarnet } from "../sonde-carnet";
import type { McpAppContext } from "../policy";

let banc: Awaited<ReturnType<typeof creerBanc>>;
beforeAll(async () => { banc = await creerBanc(); }, 120_000);
afterAll(async () => { await banc.close(); });
beforeEach(async () => { await banc.db.exec("BEGIN"); await banc.peinture(AFFAIRE, "Comptoir fictif"); });
afterEach(async () => { await banc.db.exec("ROLLBACK"); });

/** La base vue par le connecteur : les fonctions sous le jeton, et l'écriture du journal. */
function base() {
  return {
    async rpc(nom: string, args: Record<string, unknown> = {}) {
      await banc.db.exec("SAVEPOINT appel");
      try { const data = await banc.rpc("claude", nom, args); await banc.db.exec("RELEASE SAVEPOINT appel"); return { data, error: null }; }
      catch (e) { await banc.db.exec("ROLLBACK TO SAVEPOINT appel"); return { data: null, error: { code: (e as { code?: string }).code, message: (e as Error).message } }; }
    },
    from(table: string) {
      return {
        insert: async (l: Record<string, unknown>) => {
          if (table === "mcp_audit_log") await banc.db.query("INSERT INTO mcp_audit_log(user_id,client_id,tool,statut,arguments) VALUES($1,$2,$3,$4,$5)", [l.user_id, l.client_id, l.tool, l.statut, JSON.stringify(l.arguments ?? {})]);
          return { error: null };
        },
      };
    },
  };
}
const contexte = (extra: Partial<McpAppContext> = {}): McpAppContext => ({
  db: base() as never, userId: ACTEUR, clientId: "claude", caps: new Set(["section.affaires", "api.mcp", "api.mcp.write"]),
  writeScopes: new Set(["section.affaires"]), canWrite: true, carnetPret: true, ...extra,
});
const appeler = async (outil: any, args: Record<string, unknown>, ctx = contexte()) => {
  const r = await outil.handler(args, { appContext: ctx });
  return { erreur: Boolean(r.isError), corps: JSON.parse(r.content[0].text) };
};
const compter = async () => (await banc.db.query<{ n: number }>("SELECT count(*)::int n FROM carnet_teintes")).rows[0]!.n;

describe("outils du carnet de teintes", () => {
  it("n'apparaissent que si le SQL est appliqué, et l'écriture seulement avec le droit d'écrire", () => {
    const actifs = (o: any, c: McpAppContext) => o.enabled({ appContext: c });
    for (const o of [lire, enregistrer]) expect(actifs(o, contexte({ carnetPret: false }))).toBe(false);
    expect(actifs(lire, contexte({ canWrite: false }))).toBe(true);
    expect(actifs(enregistrer, contexte({ canWrite: false }))).toBe(false);
    expect(JSON.stringify(serveur)).toContain("teintes_enregistrer");
  });
  it("la sonde garde « oui », et ne redemande « non » qu'après dix minutes", async () => {
    let appels = 0, reponse: unknown = { data: null, error: { code: "PGRST202" } };
    const db = { rpc: async () => { appels++; return reponse; } };
    oublierSondeCarnet();
    expect(await carnetEnPlace(db, 0)).toBe(false);
    expect(await carnetEnPlace(db, 1000)).toBe(false);
    expect(appels).toBe(1);
    reponse = { data: true, error: null };
    expect(await carnetEnPlace(db, 601_000)).toBe(true);
    expect(await carnetEnPlace(db, 9_999_999)).toBe(true);
    expect(appels).toBe(2);
    oublierSondeCarnet();
  });
  it("aperçu sans rien écrire, confirmation, puis lecture sans lien ni chemin de photo", async () => {
    const args = { affaire_id: AFFAIRE, fiches: [{ nom: "Bleu Claude", nuancier: "RAL", code: "5015", cle: CLE, recette: [{ nom: "Base", quantite: "2", unite: "L" }] }],
      echantillons: [{ cle: CLE, version: 0, etat: "demande", a_qui: "Client fictif" }] };
    const apercu = await appeler(enregistrer, args);
    expect(apercu.corps).toMatchObject({ statut: "preview", fiches: [{ nouveau: true, avant: null, apres: { nom: "Bleu Claude", reference: "RAL 5015" } }], echantillons: [{ apres: { etat: "demande" } }] });
    expect(await compter()).toBe(0);
    const fait = await appeler(enregistrer, { ...args, confirmation_id: apercu.corps.confirmation_id });
    expect(fait.corps.statut).toBe("executed");
    expect((await appeler(enregistrer, { ...args, confirmation_id: apercu.corps.confirmation_id })).corps.idempotent).toBe(true);
    expect(await compter()).toBe(1);
    const lu = await appeler(lire, { affaire_id: AFFAIRE, recherche: "claude" });
    expect(lu.corps.rows[0]).toMatchObject({ nom: "Bleu Claude", par: "Camille · Claude", chantiers: [{ numero: "REC-6001" }] });
    expect(lu.corps.chantier.teintes[0]).toMatchObject({ cle: CLE, version_echantillon: 1, echantillon: { etat: "demande", a_qui: "Client fictif" } });
    for (const texte of [JSON.stringify(lu.corps), JSON.stringify(apercu.corps), JSON.stringify(fait.corps)]) expect(texte).not.toMatch(/https?:|carnet-teintes|storage|chemin|data:image/);
  });
  it("refuse : autres arguments à la confirmation, fiche changée, prix, retrait", async () => {
    const args = { fiches: [{ nom: "Gris" }] };
    const a = await appeler(enregistrer, args);
    const autre = await appeler(enregistrer, { fiches: [{ nom: "Noir" }], confirmation_id: a.corps.confirmation_id });
    expect(autre.erreur).toBe(true);
    expect(autre.corps.error).toMatch(/différents/);
    await appeler(enregistrer, { ...args, confirmation_id: a.corps.confirmation_id });
    const id = (await appeler(lire, {})).corps.rows[0].id;
    const vieille = await appeler(enregistrer, { fiches: [{ id, version: 4, mot: "x" }] });
    expect(vieille.corps.error).toMatch(/changé entre-temps/);
    expect((await appeler(enregistrer, { fiches: [{ id, version: 1, mot: "Pot à 30 €" }] })).corps.error).toMatch(/Ni prix/);
    expect((await appeler(enregistrer, {})).corps.error).toMatch(/Rien à enregistrer/);
    const journal = (await banc.db.query<{ statut: string }>("SELECT statut FROM mcp_audit_log WHERE tool='teintes_enregistrer'")).rows.map((r) => r.statut);
    expect(journal).toContain("refused");
  });
});
