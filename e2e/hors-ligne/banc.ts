// Banc local « Hors ligne » : une fausse base (PostgreSQL en mémoire) avec toute la chaîne des heures, la proposition
// appliquée telle quelle et des personnes inventées. Aucune donnée réelle, aucune requête vers l'extérieur.
//   bun e2e/hors-ligne/banc.ts        (écoute 127.0.0.1:8090 ; la mémoire disparaît à l'arrêt)
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { monterBase } from "../../src/lib/hors-ligne/__tests__/banc-chaine";

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const ADMIN = u(1),
  CHEF = u(3),
  NINA = u(5);
const E = { admin: u(201), chef: u(203), nina: u(205), yann: u(206), karim: u(207) };
const SIGNE = u(100),
  VITRINE = u(101),
  JETON = "a".repeat(64);
const hash = (j: string) => createHash("sha256").update(j).digest("hex");

const db = new PGlite({ extensions: { unaccent, pg_trgm } });
await monterBase(db);
const comptes = [ADMIN, CHEF, NINA];
const jour = (await db.query<{ d: string }>("SELECT public.heures_int_aujourdhui()::text d")).rows[0]!.d;
const plus = (n: number) => new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
// Nina travaille aussi le lundi qui vient, quel que soit le jour où la recette tourne (étape 7).
const lundiQuiVient = plus(7 - ((new Date(`${jour}T12:00:00Z`).getUTCDay() + 6) % 7));
const semaine = [...new Set([...[0, 3, 4, 5, 10].map(plus), lundiQuiVient])];
await db.exec(`
  INSERT INTO metiers(id,libelle,code,ordre) VALUES (1,'Construction','construction',1),(3,'Peinture','peinture',3) ON CONFLICT DO NOTHING;
  INSERT INTO user_roles(user_id,role) VALUES ('${ADMIN}','admin'),('${CHEF}','employe'),('${NINA}','employe');
  INSERT INTO profiles(id,full_name) SELECT x::uuid,'Compte fictif' FROM unnest(ARRAY['${comptes.join("','")}']) x;
  INSERT INTO affaires(id,numero,nom,phase,statut,lieu) VALUES ('${SIGNE}','7014','Plateau fictif','signe','en_cours','12 rue Inventée, Paris'),
    ('${VITRINE}','7015','Vitrine fictive','signe','en_cours','3 rue Imaginée, Paris');
  INSERT INTO employes(id,profile_id,prenom,nom,metier_principal_id,type_contrat) VALUES
    ('${E.admin}','${ADMIN}','Ada','Admin',NULL,'CDI'),('${E.chef}','${CHEF}','Oscar','Couleur',3,'CDI'),
    ('${E.nina}','${NINA}','Nina','Peintre',3,'CDI'),('${E.yann}',NULL,'Yann','Fictif',3,'Interim'),('${E.karim}',NULL,'Karim','Inventé',3,'CDI');
  DELETE FROM heures_chefs; INSERT INTO heures_chefs(perimetre,metier_id,employe_id) VALUES ('atelier',3,'${E.chef}');
  INSERT INTO dispos_intervenants(id,prenom,nom,telephone,employe_id,jeton_hash) VALUES ('${u(300)}','Nina','Peintre','0611111111','${E.nina}','${hash(JETON)}');
  INSERT INTO heures_telephones(intervenant_id,jeton_hash,statut,demande_le) VALUES ('${u(300)}','${hash(JETON)}','confirme',now());
`);
for (const d of semaine)
  await db.exec(`INSERT INTO assignations(employe_id,affaire_id,metier_id,date,demi_journee,pole_planning,heures,terrain) VALUES
    ('${E.nina}','${SIGNE}',3,'${d}','JOURNEE','atelier',0,true),('${E.yann}','${SIGNE}',3,'${d}','JOURNEE','atelier',0,true)`).catch((e) => console.error("assignation", (e as Error).message));
// Un deuxième chantier au planning (pas pour Nina) : de quoi en choisir un autre.
await db.exec(`INSERT INTO assignations(employe_id,affaire_id,metier_id,date,demi_journee,pole_planning,heures,terrain) VALUES
  ('${E.karim}','${VITRINE}',3,'${jour}','JOURNEE','atelier',0,true)`);
await db.exec(readFileSync("docs/propositions/hors-ligne-1-a-approuver.sql", "utf8"));

/** Une demande à la fois : la base en mémoire n'a qu'une connexion. */
let file: Promise<unknown> = Promise.resolve();
const enFile = <T>(f: () => Promise<T>) => {
  const p = file.then(f, f);
  file = p.catch(() => undefined);
  return p;
};
const CAPS = ["mes_heures.view", "heures.personnelles.saisir", "action.validate_hours", "heures.valider"];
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

async function rpc(qui: string, nom: string, args: Record<string, unknown>) {
  const debut = plus(7);
  const semaineDispos = { debut: lundi(debut), fin: plus(13), heure_limite: `${plus(6)}T12:00:00+01:00`, close: false };
  if (nom === "dispos_public_semaine") return json(semaineDispos);
  if (nom === "dispos_public_moi")
    return args["_jeton"] === JETON
      ? json({ prenom: "Nina", permis: [], caces: [], caces_autre: null, semaine: semaineDispos, jours: [], precedente: [], note: null, envoye_le: null })
      : json({ code: "P0002", message: "Session inconnue" }, 400);
  const cles = Object.keys(args);
  if (!/^[a-z_0-9]+$/.test(nom) || cles.some((c) => !/^_[a-z_0-9]+$/.test(c))) return json({ message: "refusé" }, 400);
  return enFile(async () => {
    await db.exec("BEGIN");
    try {
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)", [
        qui,
        JSON.stringify({ role: qui ? "authenticated" : "anon" }),
      ]);
      await db.exec(`SET LOCAL ROLE ${qui ? "authenticated" : "anon"}`);
      const valeurs = cles.map((c) => {
        const v = args[c];
        return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
      });
      const r = await db.query<{ result: unknown }>(
        `SELECT public.${nom}(${cles.map((c, i) => `${c} => $${i + 1}`).join(",")}) result`,
        valeurs,
      );
      await db.exec("COMMIT");
      return json(r.rows[0]?.result ?? null);
    } catch (e) {
      await db.exec("ROLLBACK");
      const x = e as { code?: string; message: string };
      if (x.code === "42883") return json({ code: "PGRST202", message: x.message }, 404);
      return json({ code: x.code, message: x.message }, x.code === "42501" ? (qui ? 403 : 401) : 400);
    }
  });
}

const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");
export function sessionFictive(sub: string, dureeSecondes = 3600 * 24) {
  const exp = Math.floor(Date.now() / 1000) + dureeSecondes;
  const user = { id: sub, aud: "authenticated", role: "authenticated", email: `${sub.slice(-3)}@essai.local`, app_metadata: {}, user_metadata: {}, created_at: "2027-01-01T00:00:00Z" };
  return { access_token: `${b64({ alg: "HS256" })}.${b64({ sub, exp, role: "authenticated" })}.signature`, refresh_token: `r-${sub}`, token_type: "bearer", expires_in: dureeSecondes, expires_at: exp, user };
}

Bun.serve({
  hostname: "127.0.0.1",
  port: 8090,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === "/__banc/session") return json(sessionFictive(url.searchParams.get("compte")!, Number(url.searchParams.get("duree") ?? 86400)));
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
      const table = url.pathname.split("/").pop()!;
      const qui = compteDe(req);
      const un = (req.headers.get("accept") ?? "").includes("vnd.pgrst.object");
      let lignes: unknown[] = [];
      if (table === "user_roles") lignes = qui ? [{ role: qui === ADMIN ? "admin" : "employe", status: "actif" }] : [];
      if (table === "profiles") lignes = [{ password_set_done: true, password_set_at: "2027-01-01T00:00:00Z", profile_completed_at: "2027-01-01T00:00:00Z" }];
      if (table === "role_capabilities") lignes = CAPS.map((capability) => ({ capability, granted: true, scope: "all" }));
      return json(un ? (lignes[0] ?? null) : lignes);
    }
    if (url.pathname === "/auth/v1/token") {
      const corps = (await req.json()) as { refresh_token?: string };
      const sub = corps.refresh_token?.slice(2);
      return sub && comptes.includes(sub) ? json(sessionFictive(sub)) : json({ error: "invalid_grant", error_description: "Refusé" }, 400);
    }
    if (url.pathname === "/auth/v1/logout") return new Response(null, { status: 204, headers: CORS });
    return json({}, 200);
  },
});
console.log(`Banc prêt sur http://127.0.0.1:8090 — aujourd'hui ${jour}`);
