// Banc local du lot 2.30 : les vraies adresses serveur et le vrai écran, la proposition SQL sur une base en mémoire,
// des données inventées, aucun accès à Lovable Cloud. Lancer : bun e2e/liens/serveur-isole.ts (port 8082).
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { AFFAIRE, allumer, CHARGE, monterLiens } from "../../src/lib/liens/__tests__/banc-liens";
import {
  doublureAdmin,
  doublureCompte,
  doublureMetier,
  PDF,
  PNG,
  type Stockage,
} from "../../src/lib/liens/__tests__/banc-serveur";

const projet = process.cwd();
const temp = "/tmp/browser/liens-isole/runtime";
mkdirSync(temp, { recursive: true });
writeFileSync(
  resolve(temp, "index.html"),
  `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Banc des liens</title></head><body><div id="root"></div><script type="module" src="/@fs/${projet}/e2e/liens/bureau-app.tsx"></script></body></html>`,
);

const db = new PGlite();
await monterLiens(db);
await allumer(db, "tous");
const fichiers: Stockage = new Map();
fichiers.set(`affaires-photos/${AFFAIRE}/plan.pdf`, PDF("plan du stand"));
fichiers.set(`affaires-photos/${AFFAIRE}/teinte.png`, PNG);
fichiers.set(`affaires-photos/${AFFAIRE}/photo.jpg`, PNG);
(globalThis as any).__liensAdmin = doublureAdmin(() => db, fichiers);
const appels: Record<string, Record<string, unknown>[]> = {};
const compte = {
  compte: CHARGE,
  db: doublureCompte(
    () => db,
    fichiers,
    doublureMetier(() => db, appels),
  ),
};

// PGlite n'a qu'une connexion : une requête à la fois.
let file: Promise<unknown> = Promise.resolve();
const alaSuite = <T>(f: () => Promise<T>) => {
  const r = file.then(f, f);
  file = r.catch(() => undefined);
  return r;
};

const serveur = await createServer({
  configFile: false,
  envFile: false,
  root: temp,
  logLevel: "warn",
  plugins: [
    react(),
    tailwind(),
    {
      name: "banc-liens",
      configureServer(vite) {
        vite.middlewares.use((req, res, next) => {
          const url = new URL(req.url ?? "/", "http://127.0.0.1:8082");
          const p = url.pathname;
          if (!/^\/(demande\/|api\/|__recette\/)/.test(p)) return next();
          void alaSuite(async () => {
            const morceaux: Buffer[] = [];
            for await (const m of req) morceaux.push(Buffer.from(m));
            const corps = Buffer.concat(morceaux);
            const entetes = new Headers();
            for (const [k, v] of Object.entries(req.headers))
              if (typeof v === "string") entetes.set(k, v);
            entetes.set("cf-connecting-ip", "203.0.113.50");
            const requete = new Request(url, {
              method: req.method ?? "GET",
              headers: entetes,
              ...(corps.length ? { body: corps } : {}),
            });
            const rendre = async (r: Response) => {
              res.statusCode = r.status;
              r.headers.forEach((v, k) => res.setHeader(k, v));
              res.end(Buffer.from(await r.arrayBuffer()));
            };
            const routes = (await vite.ssrLoadModule(
              `${projet}/src/lib/liens/routes.server.ts`,
            )) as typeof import("../../src/lib/liens/routes.server");
            const bureau = (await vite.ssrLoadModule(
              `${projet}/src/lib/liens/bureau.server.ts`,
            )) as typeof import("../../src/lib/liens/bureau.server");
            let m: RegExpExecArray | null;
            if ((m = /^\/demande\/([^/]+)$/.exec(p)))
              return rendre(await routes.pagePublique(requete, m[1]!));
            if (p === "/api/public/liens/repondre")
              return rendre(await routes.recevoirReponse(requete));
            if (p === "/api/public/liens/fichier")
              return rendre(await routes.recevoirFichier(requete));
            if ((m = /^\/api\/public\/liens\/piece\/([^/]+)\/([^/]+)$/.exec(p)))
              return rendre(await routes.lirePiece(requete, m[1]!, m[2]!));
            const json = (x: unknown) =>
              rendre(
                new Response(JSON.stringify(x), {
                  headers: { "Content-Type": "application/json" },
                }),
              );
            if (p === "/__recette/etat") {
              const n = async (sql: string) => (await db.query<{ v: number }>(sql)).rows[0]!.v;
              return json({
                reponses: await n("SELECT count(*)::int v FROM liens_reponses"),
                bons: await n(
                  "SELECT count(*)::int v FROM affaire_bons_commande WHERE numero <> 'BC-ANCIEN'",
                ),
                client: (await db.query("SELECT adresse, code_postal FROM clients")).rows[0],
                promis: (await db.query("SELECT promis_le::text v FROM compta_pieces")).rows[0],
                fichiers: [...fichiers.keys()],
              });
            }
            const nom = p.replace("/__recette/bureau/", "");
            const d = JSON.parse(corps.toString() || "{}");
            const s = JSON.stringify;
            const gestes: Record<string, () => Promise<unknown>> = {
              droits: () => bureau.droits(compte, d.affaireId),
              formulaire: () => bureau.formulaireDemande(compte, d.affaireId),
              liste: async () => s(await bureau.liste(compte, d.affaireId)),
              apercu: async () => s(await bureau.apercu(compte, d)),
              creer: () => bureau.creer(compte, d),
              fermer: async () => s(await bureau.fermer(compte, d.id)),
              verifier: async () => s(await bureau.verifierFichiers(compte, d.id)),
              enregistrer: () => bureau.enregistrerCommande(compte, d),
              traiter: async () => s(await bureau.traiter(compte, d.id)),
              noter: async () => s(await bureau.noterDatePromise(compte, d.id, d.reponseId)),
            };
            if (!gestes[nom]) return rendre(new Response("inconnu", { status: 404 }));
            return json(await gestes[nom]!());
          }).catch((e) => {
            console.error("banc :", (e as Error).message);
            res.statusCode = 500;
            res.end((e as Error).message);
          });
        });
      },
    },
  ],
  resolve: {
    alias: [
      { find: "@tanstack/react-start", replacement: resolve(projet, "e2e/liens/isole-start.ts") },
      {
        find: "@/lib/liens/liens.functions",
        replacement: resolve(projet, "e2e/liens/isole-fonctions.ts"),
      },
      { find: "@/lib/auth-context", replacement: resolve(projet, "e2e/liens/isole-auth.ts") },
      {
        find: "@/integrations/supabase/client.server",
        replacement: resolve(projet, "e2e/liens/isole-admin.ts"),
      },
      {
        find: "@/integrations/supabase/client",
        replacement: resolve(projet, "e2e/liens/isole-supabase.ts"),
      },
      { find: "@", replacement: resolve(projet, "src") },
    ],
  },
  server: { host: "127.0.0.1", port: 8082, strictPort: true, fs: { allow: [projet, temp] } },
});
await serveur.listen();
console.log("Banc isolé prêt sur 127.0.0.1:8082 — base en mémoire uniquement");
let fin = false;
const fermer = async () => {
  if (fin) return;
  fin = true;
  await serveur.close();
  await db.close();
  rmSync(temp, { recursive: true, force: true });
  console.log("Banc détruit");
  process.exit(0);
};
process.on("SIGTERM", () => void fermer());
process.on("SIGINT", () => void fermer());
