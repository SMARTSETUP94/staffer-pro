// Lot 2.33 : deux gestes au même instant sur une demande de congé, sur un vrai PostgreSQL à deux connexions (PGlite n'en a qu'une).
// Lancer : bun e2e/planning-repond/concurrence.ts (demande initdb, pg_ctl et psql ; la base est créée dans /tmp puis détruite).
// La table et les fonctions viennent de la proposition, mot pour mot ; seuls les alentours sont réduits à l'essentiel. Données inventées.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, chownSync } from "node:fs";
import { Client } from "pg";

const SQL = readFileSync("docs/propositions/planning-repond-a-approuver.sql", "utf8");
function extraire(debut: string, fin: RegExp) {
  const d = SQL.indexOf(debut);
  if (d < 0) throw new Error(`Absent de la proposition : ${debut}`);
  const reste = SQL.slice(d), m = fin.exec(reste);
  if (!m) throw new Error(`Fin introuvable : ${debut}`);
  return reste.slice(0, m.index + m[0].length);
}
const fonction = (nom: string) => extraire(`CREATE FUNCTION public.${nom}(`, /\$f\$;\n|\$f\$;$/m);

const ADMIN = "00000000-0000-4000-8000-000000000001", COMPTE = "00000000-0000-4000-8000-000000000002";
const NINA = "00000000-0000-4000-8000-000000000010";
const ALENTOURS = `
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('essai.compte', true), '')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
CREATE TYPE public.absence_type AS ENUM ('conges','formation','arret_maladie','rtt','autre');
CREATE TYPE public.demi_journee_type AS ENUM ('AM','PM','JOURNEE');
CREATE TYPE public.notification_type AS ENUM ('absence_demandee','absence_validee','system');
CREATE TABLE public.employes(id uuid PRIMARY KEY, profile_id uuid, prenom text, nom text, type_contrat text, actif boolean DEFAULT true, fusionne_dans uuid);
CREATE TABLE public.user_roles(user_id uuid, role text, status text DEFAULT 'actif');
CREATE TABLE public.absences(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employe_id uuid, date_debut date, date_fin date, type public.absence_type,
  demi_journee public.demi_journee_type, valide boolean, created_by uuid);
CREATE FUNCTION public.heures_int_compte_actif(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS $$ SELECT auth.uid() = '${ADMIN}'::uuid $$;
CREATE FUNCTION public.rh_int_compte() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.rh_int_absence_valide(uuid, boolean) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.heures_int_regime(uuid) RETURNS text LANGUAGE sql AS $$ SELECT 'permanent' $$;
CREATE FUNCTION public.heures_int_aujourdhui() RETURNS date LANGUAGE sql AS $$ SELECT '2027-01-12'::date $$;
CREATE FUNCTION public.create_notification(uuid, public.notification_type, text, text, text, jsonb) RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;
CREATE FUNCTION public.repond_conges_a_traiter() RETURNS jsonb LANGUAGE sql AS $$ SELECT '[]'::jsonb $$;
INSERT INTO public.employes VALUES ('${NINA}', '${COMPTE}', 'Nina', 'Peintre', 'CDI');
INSERT INTO public.user_roles VALUES ('${ADMIN}', 'admin'), ('${COMPTE}', 'employe');
`;
const base = [
  ALENTOURS,
  extraire("CREATE TABLE public.repond_conges (", /\n\);\n/),
  fonction("repond_int_peut_conge"), fonction("repond_int_conge"), fonction("repond_int_retirer"), fonction("repond_conge_decider"),
].join("\n");

const dossier = mkdtempSync("/tmp/repond-pg-");
const root = process.getuid?.() === 0;
if (root) chownSync(dossier, 65534, 65534);
const bin = process.env["PG_BIN"] ? `${process.env["PG_BIN"]}/` : "";
const lancer = (commande: string, args: string[]) =>
  execFileSync(root ? "runuser" : commande, root ? ["-u", "nobody", "--", bin + commande, ...args] : args, { stdio: "ignore", cwd: dossier });
const cible = { host: dossier, port: 55441, user: "nobody", database: "postgres", ssl: false };
let ouvert = false, echecs = 0;
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
const verifier = (quoi: string, vrai: boolean) => { console.log(`${vrai ? "ok " : "KO "} ${quoi}`); if (!vrai) echecs++; };
try {
  lancer("initdb", ["-D", `${dossier}/d`, "-A", "trust", "-U", "nobody", "-E", "UTF8", "--locale=C.UTF-8"]);
  lancer("pg_ctl", ["-D", `${dossier}/d`, "-o", `-p 55441 -k ${dossier} -h ''`, "-l", `${dossier}/log`, "-w", "start"]);
  ouvert = true;
  writeFileSync(`${dossier}/base.sql`, base);
  execFileSync("psql", ["-h", dossier, "-p", "55441", "-U", "nobody", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-f", `${dossier}/base.sql`], { stdio: "pipe" });
  const [a, b] = [new Client(cible), new Client(cible)];
  await a.connect();
  await b.connect();
  await a.query(`SET essai.compte = '${ADMIN}'`);
  await b.query(`SET essai.compte = '${ADMIN}'`);
  const nouvelle = async (du: string) =>
    (await a.query("SELECT public.repond_int_conge($1,$2,$2,NULL,'conges',NULL,NULL) id", [NINA, du])).rows[0].id as string;
  const compter = async (du: string) => Number((await a.query("SELECT count(*) n FROM public.absences WHERE date_debut=$1", [du])).rows[0].n);
  /** A agit sans valider, B agit au même instant et attend ; A valide ; on lit ce que B a reçu. */
  async function ensemble(gesteA: [string, unknown[]], gesteB: [string, unknown[]]) {
    await a.query("BEGIN");
    await a.query(gesteA[0], gesteA[1]);
    let fini = false;
    const attente = b.query(gesteB[0], gesteB[1]).then(() => "passé", (e: Error) => e.message).finally(() => { fini = true; });
    await attendre(300);
    const attendu = !fini;
    await a.query("COMMIT");
    return { attendu, reponse: await attente };
  }
  const accepter = (id: string): [string, unknown[]] => ["SELECT public.repond_conge_decider($1,true)", [id]];
  const retirer = (id: string): [string, unknown[]] => ["SELECT public.repond_int_retirer($1,$2)", [NINA, id]];

  let id = await nouvelle("2027-03-01");
  let r = await ensemble(accepter(id), accepter(id));
  verifier("acceptée deux fois au même instant : la seconde attend puis est refusée", r.attendu && r.reponse === "Cette demande est déjà acceptée.");
  verifier("une seule absence", (await compter("2027-03-01")) === 1);

  id = await nouvelle("2027-03-08");
  r = await ensemble(accepter(id), retirer(id));
  verifier("retirée pendant qu'on l'accepte : « Trop tard »", r.attendu && r.reponse.startsWith("Trop tard"));
  verifier("l'absence acceptée reste", (await compter("2027-03-08")) === 1);

  id = await nouvelle("2027-03-15");
  r = await ensemble(retirer(id), accepter(id));
  verifier("acceptée pendant qu'on la retire : refusée", r.attendu && r.reponse === "La personne a retiré sa demande.");
  verifier("aucune absence", (await compter("2027-03-15")) === 0);

  const demande: [string, unknown[]] = ["SELECT public.repond_int_conge($1,'2027-04-01','2027-04-02',NULL,'rtt',NULL,NULL)", [NINA]];
  r = await ensemble(demande, demande);
  verifier("deux demandes identiques au même instant : une seule", r.attendu && r.reponse === "Tu as déjà une demande sur ces jours-là.");
  await a.end();
  await b.end();
} finally {
  if (ouvert) lancer("pg_ctl", ["-D", `${dossier}/d`, "-m", "immediate", "stop"]);
  rmSync(dossier, { recursive: true, force: true });
}
console.log(echecs ? `${echecs} échec(s)` : "TOUT OK");
process.exit(echecs ? 1 : 0);
