// Banc local du lot 2.34 : une fausse base (PostgreSQL en mémoire) avec toute la chaîne jusqu'à la comptabilité, la
// proposition appliquée telle quelle (ou pas, avec SANS_SQL=1), un faux stockage en mémoire et des personnes inventées.
// Aucune donnée réelle, aucune requête vers l'extérieur.   bun e2e/societe/banc.ts   (127.0.0.1:8093 ; tout disparaît à l'arrêt)
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { monterBase } from "../../src/lib/hors-ligne/__tests__/banc-chaine";
import { BANC_SOCIETE } from "../../src/lib/societe/__tests__/banc-societe";

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = u(1), COMPTABLE = u(2), RH = u(3), CHEF = u(5), SALARIE = u(7);
const C1 = u(100), C2 = u(101), CLIENT = u(110), FOURNISSEUR = u(120);
const SERVICE = "essai-service";
const avec = !process.env["SANS_SQL"];

const db = new PGlite({ extensions: { unaccent, pg_trgm } });
await monterBase(db);
await db.exec(BANC_SOCIETE);
const comptes: [string, string, string][] = [
  [ADMIN, "admin", "Gabin Fictif"], [COMPTABLE, "comptable", "Nora Compta"], [RH, "rh", "Sami Rh"], [CHEF, "chef_chantier", "Lou Chef"], [SALARIE, "employe", "Max Salarié"],
];
await db.exec(`
  INSERT INTO user_roles(user_id,role,status) VALUES ${comptes.map(([i, r]) => `('${i}','${r}','actif')`).join(",")};
  INSERT INTO profiles(id,full_name) VALUES ${comptes.map(([i, , n]) => `('${i}','${n}')`).join(",")} ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name;
  INSERT INTO clients(id,nom,nom_normalise) VALUES ('${CLIENT}','Maison Inventée','maison inventee');
  INSERT INTO compta_fournisseurs(id,nom,cle) VALUES ('${FOURNISSEUR}','Atelier Imaginaire','atelierimaginaire');
  INSERT INTO affaires(id,numero,nom,client_id,phase,statut,chef_projet_id) VALUES
    ('${C1}','7201','Stand inventé','${CLIENT}','signe','en_cours','${CHEF}'), ('${C2}','7202','Vitrine inventée','${CLIENT}','signe','en_cours',NULL);
  INSERT INTO parametres_entreprise(raison_sociale,marque_commerciale,adresse_ligne1,code_postal,ville,siret) VALUES ('SOCIETE FICTIVE','FICTIVE','2 rue Inventée','94400','Vitry','73282932000074');
  INSERT INTO vehicules(nom,immatriculation,date_expiration_assurance,actif) VALUES ('Fourgon fictif','AA-000-AA',current_date + 12,true);`);
const CAPS: Record<string, string[]> = {
  admin: ["section.affaires", "devis.view", "devis.couts", "action.export_data"], comptable: ["section.affaires", "devis.view"],
  rh: ["section.affaires"], chef_chantier: ["section.affaires", "devis.view"], employe: ["mes_heures.view"],
};
for (const [role, caps] of Object.entries(CAPS))
  for (const c of caps) await db.query("INSERT INTO role_capabilities(role,capability,granted,scope) VALUES ($1,$2,true,'all') ON CONFLICT DO NOTHING", [role, c]);
if (avec) await db.exec(readFileSync("docs/propositions/dossier-societe-a-approuver.sql", "utf8"));
const jour = (await db.query<{ d: string }>("SELECT heures_int_aujourdhui()::text d")).rows[0]!.d;

let file: Promise<unknown> = Promise.resolve();
const enFile = <T>(f: () => Promise<T>) => {
  const p = file.then(f, f);
  file = p.catch(() => undefined);
  return p;
};
const appels: string[] = [];
const objets = new Map<string, { octets: Uint8Array; type: string }>();
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS,HEAD", "access-control-expose-headers": "content-range" };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, "content-type": "application/json" } });
const jetonDe = (r: Request) => (r.headers.get("authorization") ?? "").replace(/^Bearer /, "") || (r.headers.get("apikey") ?? "");
const compteDe = (r: Request) => {
  const t = jetonDe(r).split(".");
  if (t.length !== 3) return "";
  return (JSON.parse(Buffer.from(t[1]!, "base64url").toString()) as { sub?: string }).sub ?? "";
};

async function sous<R>(qui: string, service: boolean, f: () => Promise<R>): Promise<R> {
  const role = service ? "service_role" : qui ? "authenticated" : "anon";
  await db.exec("BEGIN");
  try {
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)", [qui, JSON.stringify({ role, ...(qui ? { sub: qui } : {}) })]);
    await db.exec(`SET LOCAL ROLE ${role}`);
    const r = await f();
    await db.exec("COMMIT");
    return r;
  } catch (e) {
    await db.exec("ROLLBACK");
    throw e;
  }
}

async function rpc(qui: string, service: boolean, nom: string, args: Record<string, unknown>) {
  appels.push(nom);
  const cles = Object.keys(args);
  if (!/^[a-z_0-9]+$/.test(nom) || cles.some((c) => !/^_[a-z_0-9]+$/.test(c))) return json({ message: "refusé" }, 400);
  return enFile(async () => {
    try {
      const valeurs = cles.map((c) => {
        const v = args[c];
        if (c === "_envois") return `{${(v as string[]).join(",")}}`;
        return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
      });
      const r = await sous(qui, service, () => db.query<{ result: unknown }>(`SELECT public.${nom}(${cles.map((c, i) => `${c} => $${i + 1}`).join(",")}) result`, valeurs));
      return json(r.rows[0]?.result ?? null);
    } catch (e) {
      const x = e as { code?: string; message: string };
      if (x.code === "42883") return json({ code: "PGRST202", message: x.message }, 404);
      return json({ code: x.code, message: x.message }, x.code === "42501" ? (qui ? 403 : 401) : 400);
    }
  });
}

async function table(nom: string, qui: string): Promise<unknown[]> {
  const q = async (sql: string, p: unknown[] = []) => enFile(async () => (await db.query<{ l: unknown }>(`SELECT to_jsonb(t) l FROM (${sql}) t`, p)).rows.map((r) => r.l));
  if (nom === "user_roles") return qui ? q("SELECT role, status FROM user_roles WHERE user_id::text = $1", [qui]) : [];
  if (nom === "profiles") return [{ id: qui, password_set_done: true, password_set_at: "2027-01-01T00:00:00Z", profile_completed_at: "2027-01-01T00:00:00Z", full_name: "Compte fictif" }];
  if (nom === "role_capabilities")
    return q("SELECT c.role, c.capability, c.granted, c.scope FROM role_capabilities c JOIN user_roles r ON r.role = c.role WHERE r.user_id::text = $1 AND c.granted", [qui]);
  return [];
}

/** Le stockage : en mémoire, réservé à la clé du serveur (comme un espace privé sans règle d'accès). */
async function stockage(req: Request, chemin: string, url: URL) {
  if (chemin.startsWith("object/sign/")) {
    const cle = decodeURIComponent(chemin.slice("object/sign/".length));
    if (req.method === "GET") {
      const o = url.searchParams.get("t") === "essai" ? objets.get(cle) : undefined;
      return o ? new Response(o.octets as Uint8Array<ArrayBuffer>, { headers: { ...CORS, "content-type": o.type } }) : json({ message: "absent" }, 404);
    }
    if (jetonDe(req) !== SERVICE || !objets.has(cle)) return json({ message: "Object not found" }, 404);
    return json({ signedURL: `/object/sign/${cle}?t=essai` });
  }
  if (jetonDe(req) !== SERVICE) return json({ message: "refusé" }, 403);
  if (req.method === "DELETE") {
    const seau = chemin.split("/")[1]!, { prefixes } = (await req.json()) as { prefixes: string[] };
    for (const p of prefixes) objets.delete(`${seau}/${p}`);
    return json([]);
  }
  const cle = decodeURIComponent(chemin.slice("object/".length));
  if (objets.has(cle)) return json({ statusCode: "409", error: "Duplicate", message: "The resource already exists" }, 400);
  const type = req.headers.get("content-type") ?? "";
  let octets: Uint8Array;
  if (type.startsWith("multipart/")) {
    const f = [...(await req.formData()).values()].find((v) => typeof v !== "string") as Blob;
    octets = new Uint8Array(await f.arrayBuffer());
    objets.set(cle, { octets, type: f.type });
  } else {
    octets = new Uint8Array(await req.arrayBuffer());
    objets.set(cle, { octets, type });
  }
  return json({ Key: cle });
}

const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");
function sessionFictive(sub: string) {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  const user = { id: sub, aud: "authenticated", role: "authenticated", email: `${sub.slice(-3)}@essai.local`, app_metadata: {}, user_metadata: {}, created_at: "2027-01-01T00:00:00Z" };
  return { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, exp, role: "authenticated" })}.c2lnbmF0dXJl`, refresh_token: `r-${sub}`, token_type: "bearer", expires_in: 86400, expires_at: exp, user };
}

Bun.serve({
  hostname: "127.0.0.1",
  port: 8093,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === "/__banc/session") return json(sessionFictive(url.searchParams.get("compte")!));
    if (url.pathname === "/__banc/appels") return json(appels.splice(0));
    if (url.pathname === "/__banc/objets") return json([...objets.keys()]);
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
      return rpc(compteDe(req), jetonDe(req) === SERVICE, url.pathname.split("/").pop()!, args);
    }
    if (url.pathname.startsWith("/rest/v1/")) {
      const lignes = await table(url.pathname.split("/").pop()!, compteDe(req));
      return json((req.headers.get("accept") ?? "").includes("vnd.pgrst.object") ? (lignes[0] ?? null) : lignes);
    }
    if (url.pathname.startsWith("/storage/v1/")) return stockage(req, url.pathname.slice("/storage/v1/".length), url);
    if (url.pathname === "/auth/v1/user") return json(sessionFictive(compteDe(req)).user);
    if (url.pathname === "/auth/v1/logout") return new Response(null, { status: 204, headers: CORS });
    return json({}, 200);
  },
});
console.log(`Banc prêt sur http://127.0.0.1:8093 — aujourd'hui ${jour}${avec ? "" : " (sans la proposition)"}`);
