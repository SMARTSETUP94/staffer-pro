// Banc local « Mon chantier » (lot 2.28) : une base en mémoire avec les deux propositions telles quelles, un stockage en
// mémoire et des personnes inventées. Aucune donnée réelle, aucune requête vers l'extérieur.
//   bun e2e/chantier/banc.ts        (écoute 127.0.0.1:8090 ; tout disparaît à l'arrêt)
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import {
  deposer,
  monterChantier,
  semer,
  ADMIN,
  BE,
  LOGIS,
  NINA,
  PLATEAU,
  PROJET,
  TECH,
  u,
} from "../../src/lib/chantier/__tests__/banc-chantier";

export const CLE_SERVEUR = "essai-service";
const db = new PGlite({ extensions: { unaccent, pg_trgm } });
await monterChantier(db);
const jour = await semer(db);
const comptes = [ADMIN, BE, PROJET, LOGIS, NINA, TECH];
const stockage = new Map<string, { octets: Uint8Array; mime: string }>();

/** Un petit PDF d'une page, avec un titre lisible. */
function pdf(titre: string) {
  const objets = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "",
  ];
  const flux = `BT /F1 48 Tf 60 500 Td (${titre}) Tj ET 60 100 700 350 re S 60 100 m 760 450 l S`;
  objets[4] = `<< /Length ${flux.length} >>\nstream\n${flux}\nendstream`;
  let texte = "%PDF-1.4\n";
  const pos: number[] = [];
  objets.forEach((o, i) => {
    pos.push(texte.length);
    texte += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = texte.length;
  texte += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(texte);
}

async function document(
  id: string,
  categorie: string | null,
  nom: string,
  octets: Uint8Array,
  mime = "application/pdf",
) {
  const chemin = await deposer(db, id, PLATEAU, categorie, { nom, mime });
  stockage.set(chemin, { octets, mime });
  await db.query("UPDATE affaire_documents SET taille_bytes = $1 WHERE id = $2", [
    octets.length,
    id,
  ]);
  return chemin;
}
await document(u(501), "plan", "Plan coupe.pdf", pdf("Coupe A"));
await document(u(502), null, "Implantation.pdf", pdf("Implantation"));
await document(u(503), "devis_setup", "Devis 7014.pdf", pdf("Devis 12 000 EUR"));
await document(
  u(504),
  "visuel",
  "Vue salle.heic",
  new TextEncoder().encode("ceci n'est pas une vraie photo HEIC"),
  "image/heic",
);
await db.exec(
  `INSERT INTO chantier_documents_visibles(document_id,allume_par,sans_prix,fichier) VALUES ('${u(501)}','${ADMIN}',false,chantier_int_fichier('${PLATEAU}/${u(501)}.pdf'))`,
);

let file: Promise<unknown> = Promise.resolve();
const enFile = <T>(f: () => Promise<T>) => {
  const p = file.then(f, f);
  file = p.catch(() => undefined);
  return p;
};
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS,HEAD",
  "access-control-expose-headers": "content-range",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "content-type": "application/json" },
  });
const porteur = (r: Request) => (r.headers.get("authorization") ?? "").replace(/^Bearer /, "");
const sujet = (jeton: string) => {
  const t = jeton.split(".");
  if (t.length !== 3) return "";
  return (JSON.parse(Buffer.from(t[1]!, "base64url").toString()) as { sub?: string }).sub ?? "";
};
const lundi = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
};
const plus = (n: number) =>
  new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function commeRole<T>(jeton: string, f: () => Promise<T>) {
  const serveur = jeton === CLE_SERVEUR;
  const sub = serveur ? "" : sujet(jeton);
  const role = serveur ? "service_role" : sub ? "authenticated" : "anon";
  return enFile(async () => {
    await db.exec("BEGIN");
    try {
      await db.query(
        "SELECT set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",
        [sub, JSON.stringify({ role, ...(sub ? { sub } : {}) })],
      );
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
  const semaineDispos = {
    debut: lundi(plus(7)),
    fin: plus(13),
    heure_limite: `${plus(6)}T12:00:00+01:00`,
    close: false,
  };
  if (nom === "dispos_public_semaine") return json(semaineDispos);
  if (nom === "dispos_public_moi")
    return json({
      prenom: "Nina",
      permis: [],
      caces: [],
      caces_autre: null,
      semaine: semaineDispos,
      jours: [],
      precedente: [],
      note: null,
      envoye_le: null,
    });
  const cles = Object.keys(args);
  if (!/^[a-z_0-9]+$/.test(nom) || cles.some((c) => !/^_[a-z_0-9]+$/.test(c)))
    return json({ message: "refusé" }, 400);
  try {
    const r = await commeRole(jeton, async () => {
      const valeurs = cles.map((c) => {
        const v = args[c];
        return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
      });
      return db.query<{ result: unknown }>(
        `SELECT public.${nom}(${cles.map((c, i) => `${c} => $${i + 1}`).join(",")}) result`,
        valeurs,
      );
    });
    return json(r.rows[0]?.result ?? null);
  } catch (e) {
    const x = e as { code?: string; message: string };
    if (x.code === "42883") return json({ code: "PGRST202", message: x.message }, 404);
    return json(
      { code: x.code, message: x.message },
      x.code === "42501" ? (sujet(jeton) ? 403 : 401) : 400,
    );
  }
}

const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");
const utilisateur = (sub: string) => ({
  id: sub,
  aud: "authenticated",
  role: "authenticated",
  email: `${sub.slice(-3)}@essai.local`,
  app_metadata: {},
  user_metadata: {},
  created_at: "2027-01-01T00:00:00Z",
});
function session(sub: string) {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  return {
    access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, exp, role: "authenticated" })}.c2lnbmF0dXJl`,
    refresh_token: `r-${sub}`,
    token_type: "bearer",
    expires_in: 86400,
    expires_at: exp,
    user: utilisateur(sub),
  };
}

async function stockageAppel(req: Request, url: URL) {
  const chemin = decodeURIComponent(url.pathname.slice("/storage/v1/object/".length));
  const jeton = porteur(req);
  if (chemin.startsWith("sign/affaires-photos")) {
    const reste = chemin.slice("sign/affaires-photos".length).replace(/^\//, "");
    if (req.method === "GET") {
      const f = stockage.get(reste);
      return f
        ? new Response(f.octets, { headers: { ...CORS, "content-type": f.mime } })
        : json({ message: "absent" }, 404);
    }
    const corps = (await req.json()) as { paths?: string[] };
    const signe = (p: string) => `/object/sign/affaires-photos/${encodeURI(p)}?token=essai`;
    return json(
      corps.paths
        ? corps.paths.map((p) => ({ path: p, signedURL: signe(p), error: null }))
        : { signedURL: signe(reste) },
    );
  }
  if (chemin === "copy") {
    const c = (await req.json()) as { sourceKey: string; destinationKey: string };
    const f = stockage.get(c.sourceKey);
    if (!f || jeton !== CLE_SERVEUR) return json({ message: "refusé" }, 400);
    stockage.set(c.destinationKey, f);
    await enFile(() =>
      db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('affaires-photos',$1)", [
        c.destinationKey,
      ]),
    );
    return json({ Key: c.destinationKey });
  }
  if (req.method === "DELETE") {
    const c = (await req.json()) as { prefixes: string[] };
    if (jeton !== CLE_SERVEUR) return json({ message: "refusé" }, 403);
    for (const p of c.prefixes) {
      stockage.delete(p);
      await enFile(() => db.query("DELETE FROM storage.objects WHERE name = $1", [p]));
    }
    return json(c.prefixes.map((name) => ({ name })));
  }
  if (req.method === "POST" && chemin.startsWith("affaires-photos/")) {
    const p = chemin.slice("affaires-photos/".length);
    if (jeton !== CLE_SERVEUR) return json({ message: "refusé" }, 403);
    if (stockage.has(p))
      return json(
        { statusCode: "409", error: "Duplicate", message: "The resource already exists" },
        400,
      );
    let octets: Uint8Array;
    if ((req.headers.get("content-type") ?? "").startsWith("multipart/")) {
      const f = await req.formData();
      const blob = [...f.values()].find((v) => typeof v !== "string") as Blob;
      octets = new Uint8Array(await blob.arrayBuffer());
    } else octets = new Uint8Array(await req.arrayBuffer());
    stockage.set(p, { octets, mime: "image/jpeg" });
    await enFile(() =>
      db.query(
        "INSERT INTO storage.objects(bucket_id,name,metadata) VALUES ('affaires-photos',$1,$2)",
        [p, JSON.stringify({ size: octets.length })],
      ),
    );
    return json({ Key: `affaires-photos/${p}` });
  }
  return json({ message: "non géré" }, 400);
}

async function table(req: Request, url: URL) {
  const nom = url.pathname.split("/").pop()!;
  const sub = sujet(porteur(req));
  const un = (req.headers.get("accept") ?? "").includes("vnd.pgrst.object");
  const eq = (c: string) => url.searchParams.get(c)?.replace(/^eq\./, "");
  const lignes = async <T>(sql: string, args: unknown[] = []) =>
    (await enFile(() => db.query<T>(sql, args))).rows;
  let r: unknown[] = [];
  if (nom === "user_roles")
    r = await lignes("SELECT role::text, status FROM user_roles WHERE user_id = $1", [sub || null]);
  else if (nom === "profiles")
    r = [
      {
        id: sub,
        full_name: "Compte fictif",
        password_set_done: true,
        password_set_at: "2027-01-01T00:00:00Z",
        profile_completed_at: "2027-01-01T00:00:00Z",
      },
    ];
  else if (nom === "role_capabilities")
    r = [
      ...(await lignes<object>(
        "SELECT role::text, capability, granted, scope FROM role_capabilities",
      )),
      // Les droits d'écran de tous les comptes inventés.
      ...["admin", "chef_chantier", "employe", "bureau_etude"].flatMap((role) =>
        ["mes_heures.view", "heures.personnelles.saisir", "section.affaires"].map((capability) => ({
          role,
          capability,
          granted: true,
          scope: "all",
        })),
      ),
    ];
  else if (nom === "affaires")
    r = await lignes("SELECT * FROM affaires WHERE ($1::uuid IS NULL OR id = $1)", [
      eq("id") ?? null,
    ]);
  else if (nom === "affaire_documents") {
    if (req.method === "POST") {
      const d = (await req.json()) as Record<string, unknown>;
      await commeRole(porteur(req), () =>
        db.query(
          `INSERT INTO affaire_documents(id,affaire_id,storage_path,filename,mime_type,taille_bytes,uploaded_by,categorie,categorie_source,description)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            "id",
            "affaire_id",
            "storage_path",
            "filename",
            "mime_type",
            "taille_bytes",
            "uploaded_by",
            "categorie",
            "categorie_source",
            "description",
          ].map((k) => d[k] ?? null),
        ),
      );
      return json(null, 201);
    }
    r = await lignes(
      "SELECT * FROM affaire_documents WHERE affaire_id = $1 AND deleted_at IS NULL ORDER BY filename",
      [eq("affaire_id") ?? null],
    );
  }
  return json(un ? (r[0] ?? null) : r);
}

Bun.serve({
  hostname: "127.0.0.1",
  port: 8090,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === "/__banc/session") return json(session(url.searchParams.get("compte")!));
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
    // Un plan remplacé : l'ancien est retiré, le nouveau (même nom) est rendu visible.
    if (url.pathname === "/__banc/remplacer") {
      const chemin = await enFile(async () => {
        await db.exec(`UPDATE affaire_documents SET deleted_at = now() WHERE id = '${u(501)}'`);
        return null;
      });
      void chemin;
      await document(u(505), "plan", "Plan coupe.pdf", pdf("Coupe B"));
      await enFile(() =>
        db.exec(
          `INSERT INTO chantier_documents_visibles(document_id,allume_par,fichier) VALUES ('${u(505)}','${ADMIN}',chantier_int_fichier('${PLATEAU}/${u(505)}.pdf'))`,
        ),
      );
      return json({ ok: true });
    }
    if (url.pathname.startsWith("/storage/v1/object/")) return stockageAppel(req, url);
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const args =
        req.method === "POST"
          ? ((await req.json().catch(() => ({}))) as Record<string, unknown>)
          : {};
      return rpc(porteur(req), url.pathname.split("/").pop()!, args);
    }
    if (url.pathname.startsWith("/rest/v1/")) {
      try {
        return await table(req, url);
      } catch (e) {
        return json({ message: (e as Error).message }, 400);
      }
    }
    if (url.pathname === "/auth/v1/user") {
      const sub = sujet(porteur(req));
      return comptes.includes(sub) ? json(utilisateur(sub)) : json({ message: "inconnu" }, 401);
    }
    if (url.pathname === "/auth/v1/token") {
      const corps = (await req.json()) as { refresh_token?: string };
      const sub = corps.refresh_token?.slice(2);
      return sub && comptes.includes(sub)
        ? json(session(sub))
        : json({ error: "invalid_grant" }, 400);
    }
    if (url.pathname === "/auth/v1/logout")
      return new Response(null, { status: 204, headers: CORS });
    return json({}, 200);
  },
});
console.log(`Banc prêt sur http://127.0.0.1:8090 — aujourd'hui ${jour}`);
