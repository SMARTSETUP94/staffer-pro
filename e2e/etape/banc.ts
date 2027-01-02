// Banc local « L'étape complète » (lot 2.36) : le banc de « Mon chantier » (hors ligne 1 et 2) et la proposition du lot
// 2.36 telle quelle (ou pas, avec SANS_SQL=1), un stockage en mémoire et des personnes inventées. Aucune donnée réelle,
// aucune requête vers l'extérieur.   bun e2e/etape/banc.ts   (127.0.0.1:8096 ; tout disparaît à l'arrêt)
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { monterChantier, semer, ADMIN, BE, LOGIS, NINA, PROJET, TECH, PLATEAU, VITRINE, u } from "../../src/lib/chantier/__tests__/banc-chantier";
import { PROPOSITION } from "../../src/lib/etape/__tests__/banc-etape";
import { readFileSync } from "node:fs";

const SERVICE = "essai-service";
const avec = !process.env["SANS_SQL"];
const db = new PGlite({ extensions: { unaccent, pg_trgm } });
await monterChantier(db);
const jour = await semer(db);
const comptes = [ADMIN, BE, PROJET, LOGIS, NINA, TECH];
// Ce que la vraie base a et que le banc de « Mon chantier » n'a pas.
await db.exec(`
  ALTER TABLE public.contacts_logistiques ADD COLUMN IF NOT EXISTS fonction text, ADD COLUMN IF NOT EXISTS email text, ADD COLUMN IF NOT EXISTS societe text,
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
  ALTER TABLE public.contacts_logistiques ALTER COLUMN id SET DEFAULT gen_random_uuid(), ALTER COLUMN actif SET DEFAULT true;
  ALTER TABLE public.vehicules ADD COLUMN IF NOT EXISTS immatriculation text, ADD COLUMN IF NOT EXISTS actif boolean NOT NULL DEFAULT true;
  ALTER TABLE public.affaire_documents ADD COLUMN IF NOT EXISTS nom_lisible text, ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
  ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS label text, ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS category text, ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
  CREATE UNIQUE INDEX IF NOT EXISTS banc_capabilities_cle ON public.capabilities(key);
  CREATE UNIQUE INDEX IF NOT EXISTS banc_role_capabilities_cle ON public.role_capabilities(role, capability);
  ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'system';
  ALTER TABLE public.affaire_etapes_logistiques ADD COLUMN IF NOT EXISTS sens text, ADD COLUMN IF NOT EXISTS lieu_id uuid, ADD COLUMN IF NOT EXISTS horaire_libre text,
    ADD COLUMN IF NOT EXISTS lieu_libre text, ADD COLUMN IF NOT EXISTS nb_personnes smallint, ADD COLUMN IF NOT EXISTS nb_vehicules smallint, ADD COLUMN IF NOT EXISTS vehicule_id uuid,
    ADD COLUMN IF NOT EXISTS immatriculation_libre text, ADD COLUMN IF NOT EXISTS acces text, ADD COLUMN IF NOT EXISTS note text, ADD COLUMN IF NOT EXISTS commentaire_equipe text,
    ADD COLUMN IF NOT EXISTS responsable text, ADD COLUMN IF NOT EXISTS nb_chefs_equipe smallint NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS permis_requis text[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS caces_requis text[] NOT NULL DEFAULT '{}', ADD COLUMN IF NOT EXISTS caces_autre_requis text;
  DELETE FROM public.role_capabilities WHERE capability IN ('logistique.planning.view','logistique.etape.edit');
  INSERT INTO public.role_capabilities(role,capability,granted,scope) VALUES ('admin','logistique.etape.edit',true,'all'),('logistique','logistique.etape.edit',true,'all'),
    ('admin','logistique.planning.view',true,'all'),('logistique','logistique.planning.view',true,'all') ON CONFLICT DO NOTHING;
  INSERT INTO public.role_capabilities(role,capability,granted,scope) SELECT r::public.app_role, c, true, 'all'
    FROM unnest(ARRAY['employe','logistique','admin']) r, unnest(ARRAY['mes_heures.view','heures.personnelles.saisir']) c ON CONFLICT DO NOTHING;
  DROP POLICY IF EXISTS contacts_log_select ON public.contacts_logistiques;
  DROP POLICY IF EXISTS contacts_log_write ON public.contacts_logistiques;
  ALTER TABLE public.contacts_logistiques ENABLE ROW LEVEL SECURITY;
  CREATE POLICY contacts_log_select ON public.contacts_logistiques FOR SELECT TO authenticated USING (public.user_has_cap('logistique.planning.view'));
  CREATE POLICY contacts_log_write ON public.contacts_logistiques FOR ALL TO authenticated USING (public.user_has_cap('logistique.etape.edit')) WITH CHECK (public.user_has_cap('logistique.etape.edit'));
  GRANT SELECT ON public.contacts_logistiques TO authenticated;
`);
const MODIFIER = /CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?app_modifier_etape_logistique\b.*?AS (\$\w*\$).*?\1[^;]*;/s.exec(
  readFileSync("drizzle/migrations/0097_qualite_colonnes_et_planning_etape4.sql", "utf8"),
)![0];
await db.exec(MODIFIER);

const stockage = new Map<string, Uint8Array>();
for (const [i, nom] of [[801, "billet.pdf"], [802, "arrete.pdf"]] as const) {
  const chemin = `${PLATEAU}/${u(i)}.pdf`;
  stockage.set(chemin, new TextEncoder().encode("%PDF-1.4 inventé %%EOF"));
  await db.exec(`INSERT INTO affaire_documents(id,affaire_id,filename,storage_path,mime_type,uploaded_by) VALUES ('${u(i)}','${PLATEAU}','${nom}','${chemin}','application/pdf','${ADMIN}')`);
}
await db.exec(`INSERT INTO fabrication_pieces(id,affaire_id,code,nom,quantite,est_groupe,ordre,cree_par) VALUES
  ('${u(500)}','${PLATEAU}','A1','Plateau de scène',4,false,1,'${ADMIN}'), ('${u(501)}','${PLATEAU}','B2','Cloison peinte',2,false,2,'${ADMIN}')`);
if (avec) await db.exec(PROPOSITION);

let file: Promise<unknown> = Promise.resolve();
const enFile = <T>(f: () => Promise<T>) => {
  const p = file.then(f, f);
  file = p.catch(() => undefined);
  return p;
};
const appels: string[] = [];
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS,HEAD", "access-control-expose-headers": "content-range" };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, "content-type": "application/json" } });
const porteur = (r: Request) => (r.headers.get("authorization") ?? "").replace(/^Bearer /, "");
const sujet = (jeton: string) => {
  const t = jeton.split(".");
  if (t.length !== 3) return "";
  return (JSON.parse(Buffer.from(t[1]!, "base64url").toString()) as { sub?: string }).sub ?? "";
};
const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const lundi = (iso: string) => plus(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));

async function commeRole<T>(jeton: string, f: () => Promise<T>) {
  const serveur = jeton === SERVICE;
  const sub = serveur ? "" : sujet(jeton);
  const role = serveur ? "service_role" : sub ? "authenticated" : "anon";
  return enFile(async () => {
    await db.exec("BEGIN");
    try {
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)", [sub, JSON.stringify({ role, ...(sub ? { sub } : {}) })]);
      await db.exec(`SET LOCAL ROLE ${role}`);
      const r = await f();
      await db.exec("COMMIT");
      return r;
    } catch (e) {
      await db.exec("ROLLBACK");
      throw e;
    }
  });
}

async function rpc(jeton: string, nom: string, args: Record<string, unknown>) {
  appels.push(nom);
  const semaine = { debut: lundi(plus(jour, 7)), fin: plus(lundi(plus(jour, 7)), 6), heure_limite: `${plus(jour, 5)}T12:00:00+01:00`, close: false };
  if (nom === "dispos_public_semaine") return json(semaine);
  if (nom === "dispos_public_moi") return json({ prenom: "Nina", permis: [], caces: [], caces_autre: null, semaine, jours: [], precedente: [], note: null, envoye_le: null });
  const cles = Object.keys(args);
  if (!/^[a-z_0-9]+$/.test(nom) || cles.some((c) => !/^_[a-z_0-9]+$/.test(c))) return json({ message: "refusé" }, 400);
  try {
    const r = await commeRole(jeton, async () => {
      const valeurs = cles.map((c) => {
        const v = args[c];
        if (c === "_criteres" && Array.isArray(v)) return `{${v.join(",")}}`;
        if (c === "_etapes" && Array.isArray(v)) return `{${v.join(",")}}`;
        return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
      });
      return db.query<{ result: unknown }>(`SELECT public.${nom}(${cles.map((c, i) => `${c} => $${i + 1}`).join(",")}) result`, valeurs);
    });
    return json(r.rows[0]?.result ?? null);
  } catch (e) {
    const x = e as { code?: string; message: string };
    if (x.code === "42883") return json({ code: "PGRST202", message: x.message }, 404);
    return json({ code: x.code, message: x.message }, x.code === "42501" ? (sujet(jeton) ? 403 : 401) : 400);
  }
}

const ETAPES = `SELECT e.*, (SELECT jsonb_build_object('id',a.id,'numero',a.numero,'nom',a.nom,'client',a.client,'lieu',a.lieu) FROM affaires a WHERE a.id=e.affaire_id) affaire,
  (SELECT jsonb_build_object('id',v.id,'nom',v.nom,'immatriculation',v.immatriculation) FROM vehicules v WHERE v.id=e.vehicule_id) vehicule FROM affaire_etapes_logistiques e`;
async function table(url: URL, jeton: string, un: boolean) {
  const nom = url.pathname.split("/").pop()!;
  const sub = sujet(jeton);
  const eq = (c: string) => url.searchParams.get(c)?.replace(/^eq\./, "") ?? null;
  const lignes = async (sql: string, args: unknown[] = []) => (await enFile(() => db.query<{ l: unknown }>(`SELECT to_jsonb(t) l FROM (${sql}) t`, args))).rows.map((r) => r.l);
  let r: unknown[] = [];
  if (nom === "user_roles") r = await lignes("SELECT role::text, status FROM user_roles WHERE user_id::text = $1", [sub]);
  else if (nom === "profiles") r = [{ id: sub, full_name: "Compte fictif", password_set_done: true, password_set_at: "2027-01-01T00:00:00Z", profile_completed_at: "2027-01-01T00:00:00Z" }];
  else if (nom === "role_capabilities") r = await lignes("SELECT DISTINCT c.role::text, c.capability, c.granted, c.scope FROM role_capabilities c JOIN user_roles u ON u.role = c.role WHERE u.user_id::text = $1 AND c.granted", [sub]);
  else if (nom === "affaire_etapes_logistiques") r = await lignes(`${ETAPES} WHERE ($1::text IS NULL OR e.id::text = $1) AND e.statut::text <> 'annule' ORDER BY e.date_debut, e.heure_debut`, [eq("id")]);
  else if (nom === "affaires") r = await lignes("SELECT * FROM affaires WHERE ($1::text IS NULL OR id::text = $1) ORDER BY numero DESC", [eq("id")]);
  else if (nom === "vehicules") r = await lignes("SELECT * FROM vehicules");
  return json(un ? (r[0] ?? null) : r);
}

const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");
const utilisateur = (sub: string) => ({ id: sub, aud: "authenticated", role: "authenticated", email: `${sub.slice(-3)}@essai.local`, app_metadata: {}, user_metadata: {}, created_at: "2027-01-01T00:00:00Z" });
function session(sub: string) {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  return { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, exp, role: "authenticated" })}.c2lnbmF0dXJl`, refresh_token: `r-${sub}`, token_type: "bearer", expires_in: 86400, expires_at: exp, user: utilisateur(sub) };
}

Bun.serve({
  hostname: "127.0.0.1",
  port: 8096,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === "/__banc/session") return json(session(url.searchParams.get("compte")!));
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
    // Comme le vrai stockage : le serveur demande une adresse signée courte, puis la lit.
    if (url.pathname.startsWith("/storage/v1/object/sign/affaires-photos/")) {
      const chemin = decodeURIComponent(url.pathname.slice("/storage/v1/object/sign/affaires-photos/".length));
      if (req.method === "POST")
        return porteur(req) === SERVICE && stockage.has(chemin) ? json({ signedURL: `/object/sign/affaires-photos/${encodeURI(chemin)}?token=essai` }) : json({ message: "absent" }, 404);
      const f = url.searchParams.get("token") === "essai" ? stockage.get(chemin) : undefined;
      return f ? new Response(f as Uint8Array<ArrayBuffer>, { headers: { ...CORS, "content-type": "application/pdf" } }) : json({ message: "absent" }, 404);
    }
    if (url.pathname.startsWith("/storage/v1/object/")) {
      const chemin = decodeURIComponent(url.pathname.slice("/storage/v1/object/".length)).replace(/^authenticated\//, "").replace(/^affaires-photos\//, "");
      const f = porteur(req) === SERVICE ? stockage.get(chemin) : undefined;
      return f ? new Response(f as Uint8Array<ArrayBuffer>, { headers: { ...CORS, "content-type": "application/pdf" } }) : json({ message: "Object not found" }, 404);
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const args = req.method === "POST" ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {};
      return rpc(porteur(req), url.pathname.split("/").pop()!, args);
    }
    if (url.pathname.startsWith("/rest/v1/")) {
      try {
        return await table(url, porteur(req), (req.headers.get("accept") ?? "").includes("vnd.pgrst.object"));
      } catch (e) {
        return json({ message: (e as Error).message }, 400);
      }
    }
    if (url.pathname === "/auth/v1/user") {
      const sub = sujet(porteur(req));
      return comptes.includes(sub) ? json(utilisateur(sub)) : json({ message: "inconnu" }, 401);
    }
    if (url.pathname === "/auth/v1/token") {
      const sub = ((await req.json()) as { refresh_token?: string }).refresh_token?.slice(2);
      return sub && comptes.includes(sub) ? json(session(sub)) : json({ error: "invalid_grant" }, 400);
    }
    if (url.pathname === "/auth/v1/logout") return new Response(null, { status: 204, headers: CORS });
    return json({}, 200);
  },
});
console.log(`Banc prêt sur http://127.0.0.1:8096 — aujourd'hui ${jour} — ${VITRINE}`);
