/** Banc PostgreSQL local uniquement ; lancer avec HEURES_BANC_SOCKET sous /tmp après le montage du banc complet. */
import assert from "node:assert/strict";
import pg from "pg";

const host = process.env["HEURES_BANC_SOCKET"];
if (!host?.startsWith("/tmp/")) throw new Error("Ce test demande un banc local jetable, jamais Lovable Cloud");
const configuration = { host, port: 55432, user: "nobody", database: "postgres", ssl: false };
const a = new pg.Client(configuration), b = new pg.Client(configuration), controle = new pg.Client(configuration);
const RH = "00000000-0000-4000-8000-000000000002";
const affaire = "00000000-0000-4000-8000-000000000100";
try {
  await Promise.all([a.connect(), b.connect(), controle.connect()]);
  for (const c of [a,b]) await c.query(`SELECT set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claims','{"role":"authenticated"}',false), set_config('banc.maintenant','2027-01-12 20:00:00+01',false)`, [RH]);
  const simultane = async (sql: string, args: unknown[], attente: RegExp) => {
    await a.query("BEGIN; SET ROLE authenticated");
    await b.query("BEGIN; SET ROLE authenticated");
    await a.query(sql,args);
    const pid = (await b.query("SELECT pg_backend_pid() pid")).rows[0].pid as number;
    const second = b.query(sql,args).then(() => ({ ok: true, erreur: "" }), (e: Error) => ({ ok: false, erreur: e.message }));
    let bloque = false;
    for (let i=0;i<100;i++) {
      const r = await controle.query("SELECT wait_event FROM pg_stat_activity WHERE pid=$1", [pid]);
      if (r.rows[0]?.wait_event === "advisory") { bloque=true; break; }
      await new Promise((resolve) => setTimeout(resolve,10));
    }
    assert.ok(bloque, "La seconde connexion doit attendre le verrou de la première");
    await a.query("COMMIT; RESET ROLE");
    const r = await second;
    assert.equal(r.ok,false); assert.match(r.erreur,attente);
    await b.query("ROLLBACK; RESET ROLE");
  };
  await simultane("SELECT heures_equipe_enregistrer($1::jsonb)", [JSON.stringify([{ type:"renfort", jour:"2027-01-11", affaire_id:affaire, societe:"Concurrence fictive", genre:"road", lieu:"terrain", nombre:4, debut:"22:00",fin:"06:00",pause:0 }])], /est déjà noté/);
  const societe = (await controle.query("SELECT id FROM compta_fournisseurs WHERE nom='Concurrence fictive'")).rows[0].id as string;
  assert.equal((await controle.query("SELECT count(*)::int n FROM heures_renforts WHERE fournisseur_id=$1",[societe])).rows[0].n,1);
  console.log("Deux déclarations simultanées : une seule, seconde connexion réellement bloquée par le verrou.");
  await simultane("SELECT heures_controle_enregistrer($1::jsonb)", [JSON.stringify({ mois:"2027-01-01",societe_id:societe,facture:"SIM-1",quantite:32,unite:"heures" })], /déjà notée/);
  assert.equal((await controle.query("SELECT count(*)::int n FROM heures_controles WHERE fournisseur_id=$1",[societe])).rows[0].n,1);
  console.log("Deux factures simultanées : une seule, seconde connexion réellement bloquée par le verrou.");
} finally {
  await Promise.allSettled([a.query("ROLLBACK"),b.query("ROLLBACK")]);
  await Promise.all([a.end(),b.end(),controle.end()]);
}
