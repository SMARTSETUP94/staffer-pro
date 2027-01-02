// Deux réponses au même instant, sur un vrai PostgreSQL à deux connexions (PGlite n'en a qu'une).
// Lancer : bun e2e/liens/concurrence.ts (demande initdb et pg_ctl ; la base est créée dans /tmp puis détruite).
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, chownSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { Client } from "pg";
import { CHARGE, monterLiens } from "../../src/lib/liens/__tests__/banc-liens";

const dossier = mkdtempSync("/tmp/liens-pg-");
// initdb refuse de tourner en administrateur : on passe par l'utilisateur « nobody » quand il le faut.
const root = process.getuid?.() === 0;
if (root) chownSync(dossier, 65534, 65534);
// Le dossier des programmes, si ceux du système sont incomplets : PG_BIN=/chemin/bin.
const bin = process.env["PG_BIN"] ? `${process.env["PG_BIN"]}/` : "";
const lancer = (commande: string, args: string[]) =>
  execFileSync(
    root ? "runuser" : commande,
    root ? ["-u", "nobody", "--", bin + commande, ...args] : args,
    {
      stdio: "ignore",
      cwd: dossier,
    },
  );

const sql: string[] = [];
const collecte = {
  exec: async (s: string) => void sql.push(s),
  transaction: async (f: (tx: { exec: (s: string) => Promise<void> }) => Promise<void>) =>
    f({ exec: async (s: string) => void sql.push(s) }),
};
await monterLiens(collecte as never);

const base = { host: dossier, port: 55439, user: "nobody", database: "postgres", ssl: false };
let ouvert = false;
try {
  lancer("initdb", [
    "-D",
    `${dossier}/d`,
    "-A",
    "trust",
    "-U",
    "nobody",
    "-E",
    "UTF8",
    "--locale=C.UTF-8",
  ]);
  lancer("pg_ctl", [
    "-D",
    `${dossier}/d`,
    "-o",
    `-p 55439 -k ${dossier} -h ''`,
    "-l",
    `${dossier}/log`,
    "-w",
    "start",
  ]);
  ouvert = true;
  writeFileSync(`${dossier}/base.sql`, sql.join("\n;\n"));
  execFileSync(
    "psql",
    [
      "-h",
      dossier,
      "-p",
      "55439",
      "-U",
      "nobody",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-q",
      "-f",
      `${dossier}/base.sql`,
    ],
    { stdio: "pipe" },
  );

  const [a, b] = [new Client(base), new Client(base)];
  await a.connect();
  await b.connect();
  await a.query("UPDATE feature_flags SET enabled_globally=true WHERE flag_key='liens_externes'");

  const AFFAIRE = "00000000-0000-4000-8000-000000000100";
  const donnees = { projet: "Pavillon fictif", devis_id: "00000000-0000-4000-8000-000000000300" };
  const jeton = createHash("sha256").update(randomUUID()).digest("hex");
  const copie = (
    await a.query("SELECT liens_srv_preparer($1,$2,'commande',$3) r", [CHARGE, AFFAIRE, donnees])
  ).rows[0].r.copie;
  await a.query("SELECT liens_srv_creer($1,$2,'commande','fr',21,$3,$4,$5,'[]')", [
    CHARGE,
    AFFAIRE,
    donnees,
    copie,
    jeton,
  ]);

  const reponse = { sans_bon: true, societe: "Maison Fictive", nom: "Camille", fonction: "Achats" };
  const repondre = (c: Client, cle: string) =>
    c
      .query("SELECT liens_srv_repondre($1,$2,$3,'203.0.113.9') r", [jeton, cle, reponse])
      .then((r) => r.rows[0].r);

  await a.query("BEGIN");
  const premiere = await repondre(a, randomUUID());
  let finie = false;
  const seconde = repondre(b, randomUUID()).finally(() => (finie = true));
  await new Promise((r) => setTimeout(r, 500));
  const attendait = !finie;
  await a.query("COMMIT");
  const resultat = await seconde;
  const n = (await a.query("SELECT count(*)::int n FROM liens_reponses")).rows[0].n;
  await a.end();
  await b.end();

  console.log({ premiere, attendait, seconde: resultat, reponses: n });
  if (!premiere.ok || !attendait || resultat.ok !== false || n !== 1) throw new Error("ÉCHEC");
  console.log("TOUT OK : la seconde a attendu la première, puis a été refusée");
} finally {
  if (ouvert) lancer("pg_ctl", ["-D", `${dossier}/d`, "-m", "immediate", "stop"]);
  rmSync(dossier, { recursive: true, force: true });
}
