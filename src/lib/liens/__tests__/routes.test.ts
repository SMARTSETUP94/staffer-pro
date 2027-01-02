/* eslint-disable @typescript-eslint/no-explicit-any -- Banc d'essai : réponses JSON libres. */
// Les adresses serveur des liens, sur le vrai SQL : page, réponse, fichiers, téléchargement au bureau.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import {
  allumer,
  CHARGE,
  creerLien,
  jeton as unJeton,
  monterLiens,
  REPONSE,
  rpc,
} from "./banc-liens";
import { doublureAdmin, JPEG, PDF, PNG, type Stockage } from "./banc-serveur";

const banc = vi.hoisted(() => ({ admin: {} as any, compte: null as null | string }));
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return banc.admin;
  },
}));
vi.mock("@/lib/chantier/serveur.server", async (original) => ({
  ...(await original<typeof import("@/lib/chantier/serveur.server")>()),
  appelant: async () => (banc.compte ? { jeton: null, compte: banc.compte, session: "s" } : null),
}));

import * as routes from "../routes.server";

let db: PGlite;
const fichiers: Stockage = new Map();
const H = "https://exemple.test";
const page = (j: string) => routes.pagePublique(new Request(`${H}/demande/${j}`), j);
const repondre = (jeton: string, contenu: unknown, cle = randomUUID()) => {
  const body = JSON.stringify({ jeton, cle, contenu });
  return routes.recevoirReponse(
    new Request(`${H}/api/public/liens/repondre`, { method: "POST", body }),
  );
};
async function deposer(
  jeton: string,
  octets: Uint8Array | null,
  plus: Record<string, string> = {},
) {
  const f = new FormData();
  f.append("jeton", jeton);
  f.append("cle", randomUUID());
  if (octets) f.append("fichier", new Blob([new Uint8Array(octets)]), "n-importe.pdf");
  for (const [k, v] of Object.entries(plus)) f.set(k, v);
  const requete = new Request(`${H}/api/public/liens/fichier`, { method: "POST", body: f });
  // Comme un navigateur : la taille est annoncée.
  const taille = (await requete.clone().arrayBuffer()).byteLength;
  const entetes = new Headers(requete.headers);
  entetes.set("content-length", String(taille));
  return routes.recevoirFichier(new Request(requete, { headers: entetes }));
}
const lire = async (r: Response) => ({ status: r.status, corps: (await r.json()) as any });

beforeAll(async () => {
  db = new PGlite();
  await monterLiens(db);
  banc.admin = doublureAdmin(() => db, fichiers);
}, 60_000);
afterAll(async () => {
  await db.close();
});
beforeEach(async () => {
  await allumer(db, "tous");
  banc.compte = null;
  await db.exec("TRUNCATE liens_limites");
});

describe("la page publique", () => {
  it("légère, sans rien d'un autre site, sans référencement ni cache", async () => {
    for (const genre of ["commande", "accord", "livraison"] as const) {
      const l = await creerLien(db, genre);
      const r = await page(l.jeton);
      const html = await r.text();
      expect(r.status).toBe(200);
      expect(r.headers.get("Referrer-Policy")).toBe("no-referrer");
      expect(r.headers.get("Cache-Control")).toBe("no-store");
      expect(r.headers.get("X-Robots-Tag")).toContain("noindex");
      const csp = r.headers.get("Content-Security-Policy")!;
      expect(csp).toContain("default-src 'none'");
      // Aucun script d'une autre adresse, mesure d'audience de l'hébergeur comprise.
      expect(csp).not.toMatch(/script-src[^;]*('self'|https?:)/);
      expect(new TextEncoder().encode(html).length).toBeLessThan(150 * 1024);
      expect(html).not.toMatch(/(src|href)="(https?:)?\/\//);
      expect(html).not.toMatch(/@import|url\(/);
      expect(html).toContain('name="robots" content="noindex,nofollow"');
      expect(html).toContain('<body class="sansjs">');
      expect(html).toContain("Cette page a besoin de JavaScript");
      expect(html).toContain("Set Up");
      expect(html).not.toMatch(/€|signature électronique/i);
    }
  }, 30_000);
  it("en anglais : deux-points sans espace, KB et MB ; le français ne change pas", async () => {
    const l = await creerLien(db, "accord", { langue: "en", tailles: [1024, 2097152] });
    const html = await (await page(l.jeton)).text();
    expect(html).toContain('<html lang="en">');
    expect(html).toContain("Your approval");
    expect(html).toContain("I ask for a change");
    expect(html).toContain("Project:");
    expect(html).toContain("Open:");
    expect(html).toContain("1 KB");
    expect(html).toContain("2.0 MB");
    expect(html).not.toMatch(/ :/);
    expect(html).not.toMatch(/\b\d+(?:[.,]\d+)? [KM]o\b/);

    const fr = await creerLien(db, "accord", { tailles: [1024, 2097152] });
    const francais = await (await page(fr.jeton)).text();
    expect(francais).toContain("Projet :");
    expect(francais).toContain("Ouvrir :");
    expect(francais).toContain("1 Ko");
    expect(francais).toContain("2,0 Mo");
  });
  it("le texte saisi au bureau est échappé", async () => {
    const l = await creerLien(db, "commande", {
      donnees: { projet: 'A & "B" > 2', devis_numero: "12", devis_date: "2027-01-02" },
    });
    expect(await (await page(l.jeton)).text()).toContain("A &amp; &quot;B&quot; &gt; 2");
  });
  it("inconnu, mal formé, fermé, éteint, SQL absent : même page, même code, même durée", async () => {
    const ferme = await creerLien(db, "commande");
    await rpc(db, "liens_srv_fermer", { _compte: CHARGE, _id: ferme.id });
    const eteint = await creerLien(db, "commande");
    const voir = async (j: string) => {
      const t = Date.now();
      const r = await page(j);
      return { status: r.status, html: await r.text(), ms: Date.now() - t };
    };
    const vus = [await voir(unJeton()), await voir("pas-un-jeton"), await voir(ferme.jeton)];
    await allumer(db, "aucun");
    vus.push(await voir(eteint.jeton));
    const complet = db;
    db = new PGlite();
    // La base d'avant la proposition : le rôle du serveur existe, la fonction non.
    await db.exec("CREATE ROLE service_role");
    try {
      vus.push(await voir(eteint.jeton));
    } finally {
      await db.close();
      db = complet;
    }
    for (const v of vus) {
      expect(v.status).toBe(404);
      expect(v.html).toBe(vus[0]!.html);
      expect(v.html).toContain("Ce lien n’est plus valable.");
      expect(v.ms).toBeGreaterThanOrEqual(590);
      expect(v.ms).toBeLessThan(1500);
    }
  }, 30_000);
});

describe("la réponse", () => {
  it("de bout en bout, rejouée sans doublon, puis le lien est fermé", async () => {
    const l = await creerLien(db, "accord");
    const cle = randomUUID();
    expect(await lire(await repondre(l.jeton, REPONSE.accord, cle))).toEqual({
      status: 200,
      corps: { ok: true },
    });
    expect((await lire(await repondre(l.jeton, REPONSE.accord, cle))).corps).toEqual({ ok: true });
    expect((await repondre(l.jeton, REPONSE.accord)).status).toBe(404);
    expect((await page(l.jeton)).status).toBe(404);
  }, 20_000);
  it("un refus dit quel champ, sans rien garder", async () => {
    const l = await creerLien(db, "accord");
    expect(await lire(await repondre(l.jeton, { ...REPONSE.accord, nom: "" }))).toEqual({
      status: 400,
      corps: { refus: "obligatoire", champ: "nom" },
    });
    expect((await repondre("zz", REPONSE.accord)).status).toBe(404);
  });
});

describe("les fichiers", () => {
  it("reconnus à leur contenu : HTML renommé en PDF, SVG et fichier trop gros refusés", async () => {
    const l = await creerLien(db, "commande");
    for (const texte of ["<!doctype html><p>x</p>", '<svg xmlns="x"><script/></svg>'])
      expect(await lire(await deposer(l.jeton, new TextEncoder().encode(texte)))).toEqual({
        status: 400,
        corps: { refus: "type" },
      });
    const gros = new Uint8Array(15 * 1024 * 1024 + 1);
    gros.set(PDF());
    expect(await lire(await deposer(l.jeton, gros))).toEqual({
      status: 400,
      corps: { refus: "taille" },
    });
  });
  it("PDF, PNG et JPEG rangés sous un nom réécrit ; le JPEG perd ses métadonnées ; le sixième est refusé", async () => {
    fichiers.clear();
    const l = await creerLien(db, "commande");
    for (const o of [PDF("a"), PNG, JPEG, PDF("b"), PDF("c")])
      expect((await deposer(l.jeton, o)).status).toBe(200);
    expect(await lire(await deposer(l.jeton, PDF("d")))).toEqual({
      status: 400,
      corps: { refus: "nombre" },
    });
    const ranges = [...fichiers.entries()];
    expect(
      ranges.every(([c]) =>
        /^liens-externes\/recu\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|png|jpg)$/.test(c),
      ),
    ).toBe(true);
    const jpg = ranges.find(([c]) => c.endsWith(".jpg"))![1];
    expect(new TextDecoder("latin1").decode(jpg)).not.toContain("Exif");
  });
  it("le jeton d'un autre lien et un lien fermé n'y touchent pas", async () => {
    fichiers.clear();
    const [l, autre] = [await creerLien(db, "commande"), await creerLien(db, "commande")];
    const { corps } = await lire(await deposer(l.jeton, PDF("garde")));
    await deposer(autre.jeton, null, { retirer: corps.id });
    expect(fichiers.size).toBe(1);
    await rpc(db, "liens_srv_fermer", { _compte: CHARGE, _id: l.id });
    expect((await deposer(l.jeton, PDF("tard"))).status).toBe(404);
    expect(fichiers.size).toBe(1);
  });
  it("au bureau : session et droits exigés, toujours téléchargé", async () => {
    fichiers.clear();
    const l = await creerLien(db, "commande");
    const { corps } = await lire(await deposer(l.jeton, PDF("bon")));
    const ouvrir = () =>
      routes.lireFichierBureau(new Request(`${H}/api/liens/fichier?f=${corps.id}`));
    banc.compte = CHARGE;
    // Pas encore envoyé avec une réponse : rien à lire.
    expect((await ouvrir()).status).toBe(404);
    await repondre(l.jeton, { ...REPONSE.commande, sans_bon: false, fichiers: [corps.id] });
    const r = await ouvrir();
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Disposition")).toMatch(
      /^attachment; filename\*=UTF-8''recu-6094-/,
    );
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(r.headers.get("Content-Type")).toBe("application/octet-stream");
    banc.compte = null;
    expect((await ouvrir()).status).toBe(404);
  }, 20_000);
  it("un document montré ne se lit que tant que son lien est ouvert", async () => {
    fichiers.clear();
    const l = await creerLien(db, "accord");
    const f = (
      await db.query<{ id: string; chemin: string }>(
        "SELECT id, chemin FROM liens_fichiers WHERE demande_id=$1 ORDER BY ordre LIMIT 1",
        [l.id],
      )
    ).rows[0]!;
    fichiers.set(`liens-externes/${f.chemin}`, PDF("plan"));
    const piece = () => routes.lirePiece(new Request(`${H}/x`), l.jeton, f.id);
    const r = await piece();
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("application/pdf");
    await rpc(db, "liens_srv_fermer", { _compte: CHARGE, _id: l.id });
    expect((await piece()).status).toBe(404);
  });
});
