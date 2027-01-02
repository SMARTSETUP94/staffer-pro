// Banc local du lot 2.35 : une fausse base (PostgreSQL en mémoire) avec la chaîne jusqu'à « Mon planning », la
// proposition appliquée telle quelle (ou pas, avec SANS_SQL=1), un faux stockage en mémoire et des personnes inventées.
// Aucune donnée réelle, aucune requête vers l'extérieur.   bun e2e/securite/banc.ts   (127.0.0.1:8094 ; tout disparaît à l'arrêt)
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { ADMIN, CHEF_ATELIER, LOGIS, MILA, POSTE, PROPOSITION, RH, monterSecurite, plusJours, semer } from "../../src/lib/securite/__tests__/banc-securite";

const SERVICE = "essai-service";
const avec = !process.env["SANS_SQL"];
const db = new PGlite({ extensions: { unaccent, pg_trgm } });
await monterSecurite(db);
const jour = await semer(db);
// Le lien permanent d'une tablette : la session s'ouvre dans la table du banc.
await db.exec(`
  ALTER TABLE public.fabrication_ecran_postes ADD COLUMN IF NOT EXISTS actif boolean NOT NULL DEFAULT true;
  CREATE OR REPLACE FUNCTION public.fabrication_ecran_session(_empreinte text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
  DECLARE p public.fabrication_ecran_postes;
  BEGIN
    SELECT x.* INTO p FROM public.banc_sessions s JOIN public.fabrication_ecran_postes x ON x.id = s.poste_id WHERE s.empreinte = _empreinte;
    IF p.id IS NULL THEN RAISE EXCEPTION 'Session écran refusée' USING ERRCODE = '42501'; END IF;
    RETURN jsonb_build_object('poste_id', p.id, 'libelle', p.libelle, 'metier_ids', jsonb_build_array(1), 'vue', 'poste');
  END $$;
  CREATE FUNCTION public.fabrication_ecran_lien_ouvrir(_lien text, _actuelle text, _nouvelle text, _navigateur text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
  BEGIN INSERT INTO public.banc_sessions VALUES (_nouvelle, '${POSTE}') ON CONFLICT DO NOTHING; RETURN jsonb_build_object('nouvelle', true); END $$;
  UPDATE public.heures_options SET valeur = 'ouvert' WHERE cle = 'telephone';
  INSERT INTO public.role_capabilities(role,capability,granted,scope) SELECT r::public.app_role, c, true, 'all'
    FROM unnest(ARRAY['employe','chef_chantier']) r, unnest(ARRAY['mes_heures.view','heures.personnelles.saisir']) c ON CONFLICT DO NOTHING;
  INSERT INTO public.role_capabilities(role,capability,granted,scope) VALUES ('atelier_chef','section.affaires',true,'all'), ('rh','section.affaires',true,'all') ON CONFLICT DO NOTHING;
`);
if (avec) await db.exec(PROPOSITION);

const objets = new Map<string, { octets: Uint8Array; type: string }>();
const appels: string[] = [];
let file: Promise<unknown> = Promise.resolve();
const enFile = <T>(f: () => Promise<T>) => {
  const p = file.then(f, f);
  file = p.catch(() => undefined);
  return p;
};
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

const lundi = (iso: string) => plusJours(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
async function rpc(qui: string, service: boolean, nom: string, args: Record<string, unknown>) {
  appels.push(nom);
  const semaine = { debut: lundi(plusJours(jour, 7)), fin: plusJours(lundi(plusJours(jour, 7)), 6), heure_limite: `${plusJours(jour, 5)}T12:00:00+01:00`, close: false };
  if (nom === "dispos_public_semaine") return json(semaine);
  if (nom === "dispos_public_moi") return json({ prenom: "Yann", permis: [], caces: [], caces_autre: null, semaine, jours: [], precedente: [], note: null, envoye_le: null });
  // La tablette : ses propres lectures, vides ici.
  if (nom === "fabrication_ecran_chantiers" || nom === "fabrication_ecran_pieces") return json({ total: 0, lignes: [] });
  const cles = Object.keys(args);
  if (!/^[a-z_0-9]+$/.test(nom) || cles.some((c) => !/^_[a-z_0-9]+$/.test(c))) return json({ message: "refusé" }, 400);
  return enFile(async () => {
    try {
      const valeurs = cles.map((c) => {
        const v = args[c];
        // Comme la vraie passerelle : un paramètre jsonb reçoit du JSON, même pour un simple texte.
        return c === "_valeur" || (v !== null && typeof v === "object") ? JSON.stringify(v) : v;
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

async function table(nom: string, qui: string, url: URL): Promise<unknown[]> {
  const q = async (sql: string, p: unknown[] = []) => enFile(async () => (await db.query<{ l: unknown }>(`SELECT to_jsonb(t) l FROM (${sql}) t`, p)).rows.map((r) => r.l));
  const eq = (c: string) => url.searchParams.get(c)?.replace(/^eq\./, "") ?? null;
  if (nom === "user_roles") return qui ? q("SELECT role, status FROM user_roles WHERE user_id::text = $1", [qui]) : [];
  if (nom === "profiles") return [{ id: qui, password_set_done: true, password_set_at: "2027-01-01T00:00:00Z", profile_completed_at: "2027-01-01T00:00:00Z", full_name: "Compte fictif" }];
  if (nom === "role_capabilities")
    return q("SELECT c.role, c.capability, c.granted, c.scope FROM role_capabilities c JOIN user_roles r ON r.role = c.role WHERE r.user_id::text = $1 AND c.granted", [qui]);
  if (nom === "affaires") return q("SELECT * FROM affaires WHERE ($1::text IS NULL OR id::text = $1)", [eq("id")]);
  if (nom === "affaire_documents") return q("SELECT * FROM affaire_documents WHERE affaire_id::text = $1 AND deleted_at IS NULL ORDER BY uploaded_at DESC NULLS LAST", [eq("affaire_id")]);
  return [];
}

/** Le stockage : en mémoire, réservé à la clé du serveur ; chaque dépôt laisse sa ligne dans storage.objects. */
async function stockage(req: Request, chemin: string) {
  if (jetonDe(req) !== SERVICE) return json({ message: "refusé" }, 403);
  if (req.method === "DELETE") {
    const seau = chemin.split("/")[1]!, { prefixes } = (await req.json()) as { prefixes: string[] };
    for (const p of prefixes) {
      objets.delete(`${seau}/${p}`);
      await enFile(() => db.query("DELETE FROM storage.objects WHERE bucket_id = $1 AND name = $2", [seau, p]));
    }
    return json([]);
  }
  const cle = decodeURIComponent(chemin.replace(/^object\/(authenticated\/)?/, ""));
  const [seau, ...reste] = cle.split("/");
  if (req.method === "GET") {
    const o = objets.get(cle);
    return o ? new Response(o.octets as Uint8Array<ArrayBuffer>, { headers: { ...CORS, "content-type": o.type } }) : json({ message: "Object not found" }, 404);
  }
  if (objets.has(cle)) return json({ statusCode: "409", error: "Duplicate", message: "The resource already exists" }, 400);
  const type = req.headers.get("content-type") ?? "";
  let octets: Uint8Array, mime = type;
  if (type.startsWith("multipart/")) {
    const f = [...(await req.formData()).values()].find((v) => typeof v !== "string") as Blob;
    octets = new Uint8Array(await f.arrayBuffer());
    mime = f.type;
  } else octets = new Uint8Array(await req.arrayBuffer());
  objets.set(cle, { octets, type: mime });
  await enFile(() => db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ($1,$2)", [seau, reste.join("/")]));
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
  port: 8094,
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
      try {
        const lignes = await table(url.pathname.split("/").pop()!, compteDe(req), url);
        return json((req.headers.get("accept") ?? "").includes("vnd.pgrst.object") ? (lignes[0] ?? null) : lignes);
      } catch (e) {
        return json({ message: (e as Error).message }, 400);
      }
    }
    if (url.pathname.startsWith("/storage/v1/")) return stockage(req, url.pathname.slice("/storage/v1/".length));
    if (url.pathname === "/auth/v1/user") return json(sessionFictive(compteDe(req)).user);
    if (url.pathname === "/auth/v1/logout") return new Response(null, { status: 204, headers: CORS });
    return json({}, 200);
  },
});
console.log(`Banc prêt sur http://127.0.0.1:8094 — aujourd'hui ${jour}${avec ? "" : " (sans la proposition)"} — comptes ${[ADMIN, RH, LOGIS, CHEF_ATELIER, MILA].join(" ")}`);
