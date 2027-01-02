// Banc local du lot 2.33 : une fausse base (PostgreSQL en mémoire) avec toute la chaîne des heures, la proposition
// appliquée telle quelle (ou pas, avec SANS_SQL=1) et des personnes inventées. Aucune donnée réelle, aucune requête
// vers l'extérieur.   bun e2e/planning-repond/banc.ts        (écoute 127.0.0.1:8091 ; la mémoire disparaît à l'arrêt)
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { monterBase } from "../../src/lib/hors-ligne/__tests__/banc-chaine";

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = u(1), RH = u(2), MILA = u(5), THEO = u(6);
const E = { admin: u(201), rh: u(202), mila: u(205), theo: u(206), yann: u(207), oscar: u(208) };
const SIGNE = u(100);
const T = { chargement: u(401), montage: u(402), demontage: u(403) };
const JETON = "a".repeat(64);
const hash = (j: string) => createHash("sha256").update(j).digest("hex");
const avec = !process.env["SANS_SQL"];

const db = new PGlite({ extensions: { unaccent, pg_trgm } });
await monterBase(db);
for (const v of ["mission_probleme", "absence_demandee", "absence_validee", "system"])
  await db.exec(`ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS '${v}'`);
// Les colonnes réelles que le banc n'avait pas.
await db.exec(`CREATE TABLE IF NOT EXISTS public.capabilities(key text);
  ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS label text, ADD COLUMN IF NOT EXISTS description text, ADD COLUMN IF NOT EXISTS category text, ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
  CREATE UNIQUE INDEX IF NOT EXISTS banc_capabilities_cle ON public.capabilities(key);
  CREATE UNIQUE INDEX IF NOT EXISTS banc_role_capabilities_cle ON public.role_capabilities(role, capability);
  ALTER TABLE public.assignations ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
  ALTER TABLE public.absences ADD COLUMN IF NOT EXISTS created_by uuid`);

const jour = (await db.query<{ d: string }>("SELECT public.heures_int_aujourdhui()::text d")).rows[0]!.d;
const plus = (n: number) => new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const comptes = [ADMIN, RH, MILA, THEO];
await db.exec(`
  INSERT INTO metiers(id,libelle,code,ordre) VALUES (1,'Construction','construction',1),(3,'Peinture','peinture',3) ON CONFLICT DO NOTHING;
  INSERT INTO user_roles(user_id,role) VALUES ('${ADMIN}','admin'),('${RH}','rh'),('${MILA}','employe'),('${THEO}','employe');
  INSERT INTO profiles(id,full_name) SELECT x::uuid,'Compte fictif' FROM unnest(ARRAY['${comptes.join("','")}']) x;
  INSERT INTO affaires(id,numero,nom,phase,statut,lieu) VALUES ('${SIGNE}','6101','Plateau fictif','signe','en_cours','12 rue Inventée, Paris');
  INSERT INTO employes(id,profile_id,prenom,nom,metier_principal_id,type_contrat) VALUES
    ('${E.admin}','${ADMIN}','Ada','Admin',NULL,'CDI'),('${E.rh}','${RH}','Rose','Hache',NULL,'CDI'),
    ('${E.mila}','${MILA}','Mila','Inventée',3,'Interim'),('${E.theo}','${THEO}','Théo','Fictif',3,'CDI'),
    ('${E.yann}',NULL,'Yann','Dessai',3,'Interim'),('${E.oscar}',NULL,'Oscar','Couleur',3,'CDI');
  DELETE FROM heures_chefs;
  INSERT INTO dispos_intervenants(id,prenom,nom,telephone,employe_id,jeton_hash) VALUES ('${u(300)}','Mila','Inventée','0611111111','${E.mila}','${hash(JETON)}');
  INSERT INTO heures_telephones(intervenant_id,jeton_hash,statut,demande_le) VALUES ('${u(300)}','${hash(JETON)}','confirme',now());
  INSERT INTO affaire_etapes_logistiques(id,affaire_id,type,date_debut,date_fin,heure_debut,heure_fin,statut) VALUES
    ('${T.chargement}','${SIGNE}','chargement','${plus(2)}',NULL,'14:00','17:00','valide'),
    ('${T.montage}','${SIGNE}','montage','${plus(3)}',NULL,'08:00','17:00','valide'),
    ('${T.demontage}','${SIGNE}','demontage','${plus(20)}',NULL,'08:00','17:00','valide');
  INSERT INTO absences(employe_id,date_debut,date_fin,type,valide) VALUES ('${E.oscar}','${plus(30)}','${plus(31)}','conges',true);
`);
for (const [e, etape, d] of [[E.mila, T.chargement, plus(2)], [E.mila, T.montage, plus(3)], [E.theo, T.montage, plus(3)], [E.yann, T.montage, plus(3)], [E.theo, T.demontage, plus(20)]])
  await db.exec(`INSERT INTO assignations(employe_id,affaire_id,date,demi_journee,etape_logistique_id,heures,terrain,created_at) VALUES ('${e}','${SIGNE}','${d}','JOURNEE','${etape}',7,true,now() - interval '30 days')`);
const CAPS: Record<string, string[]> = {
  admin: ["logistique.planning.view", "logistique.etape.edit", "section.equipes", "heures.personnelles.saisir", "mes_heures.view", "dispos.view"],
  rh: ["section.equipes", "heures.personnelles.saisir", "logistique.planning.view"],
  employe: ["heures.personnelles.saisir", "mes_heures.view", "logistique.planning.view"],
};
for (const [role, caps] of Object.entries(CAPS))
  for (const c of caps) await db.query("INSERT INTO role_capabilities(role,capability,granted,scope) VALUES ($1,$2,true,'all') ON CONFLICT DO NOTHING", [role, c]);
if (avec) await db.exec(readFileSync("docs/propositions/planning-repond-a-approuver.sql", "utf8"));

/** Une demande à la fois : la base en mémoire n'a qu'une connexion. */
let file: Promise<unknown> = Promise.resolve();
const enFile = <T>(f: () => Promise<T>) => {
  const p = file.then(f, f);
  file = p.catch(() => undefined);
  return p;
};
const appels: string[] = [];
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS,HEAD",
  "access-control-expose-headers": "content-range",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, "content-type": "application/json" } });
const compteDe = (r: Request) => {
  const t = (r.headers.get("authorization") ?? "").replace(/^Bearer /, "").split(".");
  if (t.length !== 3) return "";
  return (JSON.parse(Buffer.from(t[1]!, "base64url").toString()) as { sub?: string }).sub ?? "";
};
const lundi = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
};

/** Sous le rôle et le compte de l'appelant, comme la vraie base. */
async function sous<R>(qui: string, f: () => Promise<R>): Promise<R> {
  await db.exec("BEGIN");
  try {
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)", [
      qui,
      JSON.stringify({ role: qui ? "authenticated" : "anon" }),
    ]);
    await db.exec(`SET LOCAL ROLE ${qui ? "authenticated" : "anon"}`);
    const r = await f();
    await db.exec("COMMIT");
    return r;
  } catch (e) {
    await db.exec("ROLLBACK");
    throw e;
  }
}

async function rpc(qui: string, nom: string, args: Record<string, unknown>) {
  appels.push(nom);
  const semaineDispos = { debut: lundi(plus(7)), fin: plus(13), heure_limite: `${plus(6)}T12:00:00+01:00`, close: false };
  if (nom === "dispos_public_semaine") return json(semaineDispos);
  if (nom === "dispos_public_moi")
    return args["_jeton"] === JETON
      ? json({ prenom: "Mila", permis: [], caces: [], caces_autre: null, semaine: semaineDispos, jours: [], precedente: [], note: null, envoye_le: null })
      : json({ code: "P0002", message: "Session inconnue" }, 400);
  const cles = Object.keys(args);
  if (!/^[a-z_0-9]+$/.test(nom) || cles.some((c) => !/^_[a-z_0-9]+$/.test(c))) return json({ message: "refusé" }, 400);
  return enFile(async () => {
    try {
      const valeurs = cles.map((c) => {
        const v = args[c];
        if (c === "_etapes") return `{${(v as string[]).join(",")}}`;
        return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
      });
      const r = await sous(qui, () =>
        db.query<{ result: unknown }>(`SELECT public.${nom}(${cles.map((c, i) => `${c} => $${i + 1}`).join(",")}) result`, valeurs),
      );
      return json(r.rows[0]?.result ?? null);
    } catch (e) {
      const x = e as { code?: string; message: string };
      if (x.code === "42883") return json({ code: "PGRST202", message: x.message }, 404);
      return json({ code: x.code, message: x.message }, x.code === "42501" ? (qui ? 403 : 401) : 400);
    }
  });
}

/** Les quelques lectures de tables que ces écrans font, servies par la base (sans les règles d'accès : données inventées). */
async function table(nom: string, qui: string): Promise<unknown[]> {
  const q = async (sql: string, p: unknown[] = []) => enFile(async () => (await db.query<{ l: unknown }>(`SELECT to_jsonb(t) l FROM (${sql}) t`, p)).rows.map((r) => r.l));
  if (nom === "user_roles") return qui ? q("SELECT role, status FROM user_roles WHERE user_id::text = $1", [qui]) : [];
  if (nom === "profiles") return [{ id: qui, password_set_done: true, password_set_at: "2027-01-01T00:00:00Z", profile_completed_at: "2027-01-01T00:00:00Z", full_name: "Compte fictif" }];
  if (nom === "role_capabilities")
    return q("SELECT c.role, c.capability, c.granted, c.scope FROM role_capabilities c JOIN user_roles r ON r.role = c.role WHERE r.user_id::text = $1 AND c.granted", [qui]);
  if (nom === "affaire_etapes_logistiques")
    return q(`SELECT e.*, jsonb_build_object('id',a.id,'numero',a.numero,'nom',a.nom,'lieu',a.lieu) affaire, NULL::jsonb vehicule
      FROM affaire_etapes_logistiques e JOIN affaires a ON a.id = e.affaire_id WHERE e.statut::text <> 'annule' ORDER BY e.date_debut`);
  if (nom === "absences")
    return q(`SELECT a.*, jsonb_build_object('prenom',e.prenom,'nom',e.nom,'type_contrat',e.type_contrat) employes, NULL::jsonb absences_reserve
      FROM absences a JOIN employes e ON e.id = a.employe_id ORDER BY a.date_debut DESC`);
  if (nom === "employes") return q("SELECT id, prenom, nom, type_contrat, profile_id, actif FROM employes WHERE actif ORDER BY nom");
  if (nom === "affaires") return q("SELECT id, numero, nom, lieu FROM affaires");
  return [];
}

const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");
function sessionFictive(sub: string) {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  const user = { id: sub, aud: "authenticated", role: "authenticated", email: `${sub.slice(-3)}@essai.local`, app_metadata: {}, user_metadata: {}, created_at: "2027-01-01T00:00:00Z" };
  return { access_token: `${b64({ alg: "HS256" })}.${b64({ sub, exp, role: "authenticated" })}.signature`, refresh_token: `r-${sub}`, token_type: "bearer", expires_in: 86400, expires_at: exp, user };
}

Bun.serve({
  hostname: "127.0.0.1",
  port: 8091,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === "/__banc/session") return json(sessionFictive(url.searchParams.get("compte")!));
    if (url.pathname === "/__banc/appels") return json(appels.splice(0));
    if (url.pathname === "/__banc/sql") {
      const { sql } = (await req.json()) as { sql: string };
      return enFile(async () => {
        try {
          return json((await db.query(sql)).rows);
        } catch (e) {
          return json({ message: (e as Error).message }, 400);
        }
      });
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const args = req.method === "POST" ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {};
      return rpc(compteDe(req), url.pathname.split("/").pop()!, args);
    }
    if (url.pathname.startsWith("/rest/v1/")) {
      const lignes = await table(url.pathname.split("/").pop()!, compteDe(req));
      const un = (req.headers.get("accept") ?? "").includes("vnd.pgrst.object");
      return json(un ? (lignes[0] ?? null) : lignes);
    }
    if (url.pathname === "/auth/v1/user") return json(sessionFictive(compteDe(req)).user);
    if (url.pathname === "/auth/v1/logout") return new Response(null, { status: 204, headers: CORS });
    return json({}, 200);
  },
});
console.log(`Banc prêt sur http://127.0.0.1:8091 — aujourd'hui ${jour}${avec ? "" : " (sans la proposition)"}`);
