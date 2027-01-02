// Lot 2.36 : deux personnes cochent au même instant, sur un vrai PostgreSQL à deux connexions (PGlite n'en a qu'une).
// Lancer : PG_BIN=<dossier de initdb> bun e2e/etape/concurrence.ts (base créée dans /tmp puis détruite). Données inventées.
// Les tables, etape_int_liste et etape_cocher viennent de la proposition, mot pour mot ; les droits sont réduits à « placée ».
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, chownSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

const SQL = readFileSync("docs/propositions/etape-complete-a-approuver.sql", "utf8");
function extraire(debut: string, fin: RegExp) {
  const d = SQL.indexOf(debut);
  if (d < 0) throw new Error(`Absent de la proposition : ${debut}`);
  const reste = SQL.slice(d), m = fin.exec(reste);
  if (!m) throw new Error(`Fin introuvable : ${debut}`);
  return reste.slice(0, m.index + m[0].length);
}
const table = (nom: string) => extraire(`CREATE TABLE public.${nom} (`, /\n\);\n/);
const fonction = (nom: string) => extraire(`CREATE FUNCTION public.${nom}(`, /\$f\$;\n|\$f\$;$/m);

const E = "00000000-0000-4000-8000-000000000001", L = "00000000-0000-4000-8000-000000000002";
const base = `
CREATE TABLE public.affaire_etapes_logistiques(id uuid PRIMARY KEY, affaire_id uuid, statut text DEFAULT 'valide', date_debut date);
CREATE TABLE public.fabrication_pieces(id uuid PRIMARY KEY, affaire_id uuid, quantite numeric, est_groupe boolean DEFAULT false, supprime_le timestamptz);
CREATE FUNCTION public.etape_int_qui(_jeton text, OUT acces text, OUT employe uuid, OUT compte uuid, OUT prenom text) LANGUAGE sql AS $$ SELECT 'ouvert', NULL::uuid, NULL::uuid, _jeton $$;
CREATE FUNCTION public.etape_int_place(uuid, uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION public.etape_int_modifie(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
${table("etape_listes")}${table("etape_lignes")}${table("etape_gestes")}
${fonction("etape_int_liste")}
${fonction("etape_cocher")}
INSERT INTO public.affaire_etapes_logistiques(id, date_debut) VALUES ('${E}', '2027-01-12');
INSERT INTO public.etape_listes(etape_id) VALUES ('${E}');
INSERT INTO public.etape_lignes(id, etape_id, genre, nom) VALUES ('${L}', '${E}', 'materiel', 'Visseuse');
`;

const dossier = mkdtempSync("/tmp/etape-pg-");
const root = process.getuid?.() === 0;
if (root) chownSync(dossier, 65534, 65534);
const bin = process.env["PG_BIN"] ? `${process.env["PG_BIN"]}/` : "";
const lancer = (commande: string, args: string[]) =>
  execFileSync(root ? "runuser" : commande, root ? ["-u", "nobody", "--", bin + commande, ...args] : args, { stdio: "ignore", cwd: dossier });
const cible = { host: dossier, port: 55442, user: "nobody", database: "postgres", ssl: false };
let ouvert = false, echecs = 0;
const verifier = (quoi: string, vrai: boolean) => { console.log(`${vrai ? "ok " : "KO "} ${quoi}`); if (!vrai) echecs++; };
try {
  lancer("initdb", ["-D", `${dossier}/d`, "-A", "trust", "-U", "nobody", "-E", "UTF8", "--locale=C.UTF-8"]);
  lancer("pg_ctl", ["-D", `${dossier}/d`, "-o", `-p 55442 -k ${dossier} -h ''`, "-l", `${dossier}/log`, "-w", "start"]);
  ouvert = true;
  const [a, b] = [new Client(cible), new Client(cible)];
  await a.connect(); await b.connect();
  await a.query(base);
  const cocher = (c: Client, qui: string, quoi: string, cle = randomUUID()) =>
    c.query("SELECT public.etape_cocher($1,$2,$3,$4,true,NULL,1) v", [qui, cle, L, quoi]).then((r) => r.rows[0].v as { ok?: boolean; rejoue?: boolean });
  const ligne = async () => (await a.query("SELECT charge_par, decharge_par FROM public.etape_lignes")).rows[0];
  const vider = () => a.query("UPDATE public.etape_lignes SET charge_par=NULL, decharge_par=NULL");

  // Le second attend que le premier ait fini : sa case ne remplace pas celle du premier.
  await a.query("BEGIN");
  await cocher(a, "Mila", "charge");
  const attend = cocher(b, "Yann", "decharge");
  await new Promise((r) => setTimeout(r, 400));
  await a.query("COMMIT");
  await attend;
  verifier("deux cases différentes au même instant : les deux restent", JSON.stringify(await ligne()) === '{"charge_par":"Mila","decharge_par":"Yann"}');

  await vider();
  await a.query("BEGIN");
  await cocher(a, "Mila", "charge");
  const meme = cocher(b, "Yann", "charge");
  await new Promise((r) => setTimeout(r, 400));
  await a.query("COMMIT");
  await meme;
  verifier("la même case au même instant : le premier prénom reste", (await ligne()).charge_par === "Mila");

  const cle = randomUUID();
  await vider();
  const deux = await Promise.all([cocher(a, "Mila", "charge", cle), cocher(b, "Mila", "charge", cle)]);
  verifier("le même envoi deux fois au même instant : une seule fois", deux.every((r) => r.ok) && deux.filter((r) => r.rejoue).length === 1);
  await a.end(); await b.end();
} finally {
  if (ouvert) lancer("pg_ctl", ["-D", `${dossier}/d`, "-m", "immediate", "stop"]);
  rmSync(dossier, { recursive: true, force: true });
}
console.log(echecs ? `${echecs} KO` : "TOUT OK");
process.exit(echecs ? 1 : 0);
