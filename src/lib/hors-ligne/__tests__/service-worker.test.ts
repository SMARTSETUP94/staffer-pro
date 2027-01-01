// @vitest-environment node
// public/hors-ligne.js exécuté tel quel avec un faux navigateur : liste fermée, réseau d'abord, version entière.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const CODE = readFileSync("public/hors-ligne.js", "utf8");
const ORIGINE = "https://staffing.setup.paris";

type Cache = Map<string, Response>;
let stock: Map<string, Cache>;
let reseau: (url: string) => Promise<Response>;
let ecoutes: Record<string, (e: any) => void>;

const chemin = (x: string | Request) => {
  const u = new URL(typeof x === "string" ? x : x.url, ORIGINE);
  return u.pathname + u.search;
};
function fauxCaches() {
  const ouvrir = async (nom: string) => {
    let c = stock.get(nom);
    if (!c) stock.set(nom, (c = new Map()));
    return {
      match: async (x: string) => c.get(chemin(x))?.clone(),
      put: async (x: string, r: Response) => void c.set(chemin(x), r),
      keys: async () => [...c.keys()].map((k) => ({ url: ORIGINE + k })),
    };
  };
  return {
    open: ouvrir,
    keys: async () => [...stock.keys()],
    has: async (n: string) => stock.has(n),
    delete: async (n: string) => stock.delete(n),
    match: async (x: string) => {
      for (const c of stock.values()) {
        const r = c.get(chemin(x));
        if (r) return r.clone();
      }
      return undefined;
    },
  };
}
function charger() {
  ecoutes = {};
  const self = {
    addEventListener: (t: string, f: (e: any) => void) => (ecoutes[t] = f),
    skipWaiting: () => undefined,
    clients: { claim: async () => undefined },
    registration: { scope: `${ORIGINE}/`, unregister: async () => true },
    location: new URL(ORIGINE),
  };
  vm.runInNewContext(CODE, {
    self,
    caches: fauxCaches(),
    fetch: (x: string | Request) => reseau(chemin(x as string)),
    Response,
    Headers,
    URL,
    setTimeout,
    clearTimeout,
    Promise,
    Set,
    Number,
    String,
    Date,
  });
}
const html = (t: string) => new Response(t, { headers: { "content-type": "text/html" } });
const naviguer = async (url: string) => {
  let reponse: Promise<Response> | null = null;
  ecoutes["fetch"]!({
    request: { method: "GET", mode: "navigate", url: ORIGINE + url },
    respondWith: (r: Promise<Response>) => (reponse = r),
  });
  return reponse as Promise<Response> | null;
};
const POLICE = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter&amp;display=swap"/>';
const garder = async (version: string, fichiers: string[], manque?: string) => {
  reseau = async (u) => {
    if (u === "/hors-ligne-liste.json") return new Response(JSON.stringify({ version, fichiers }));
    if (u === manque) return new Response("non", { status: 404 });
    return html(`<html><head>${POLICE}</head><body>${version}:${u}</body></html>`);
  };
  let fin: Promise<unknown> = Promise.resolve();
  ecoutes["message"]!({ data: { type: "verifier" }, waitUntil: (p: Promise<unknown>) => (fin = p) });
  await fin;
};
const coupe = () => (reseau = async () => Promise.reject(new TypeError("Failed to fetch")));

beforeEach(() => {
  stock = new Map();
  coupe();
  charger();
});

describe("public/hors-ligne.js", () => {
  it("les autres pages, la base et les documents ne passent jamais par lui", async () => {
    for (const u of ["/", "/affaires", "/atelier-ecran", "/atelier-ecran/l/abc", "/login", "/planning", "/heures-analyse"])
      expect(await naviguer(u), u).toBeNull();
    for (const request of [
      { method: "POST", mode: "cors", url: `${ORIGINE}/mon-planning` },
      { method: "GET", mode: "cors", url: "https://x.supabase.co/rest/v1/rpc/heures_moi" },
      { method: "GET", mode: "cors", url: `${ORIGINE}/documents/plan.pdf` },
    ]) {
      const respondWith = vi.fn();
      ecoutes["fetch"]!({ request, respondWith });
      expect(respondWith, request.url).not.toHaveBeenCalled();
    }
  });
  it("sans aucune copie : « Ouvre Staffing une fois avec du réseau »", async () => {
    expect(await (await naviguer("/mon-planning"))!.text()).toContain("Ouvre Staffing une fois avec du réseau");
  });
  it("garde les pages et les fichiers ensemble, puis les sert sans réseau, sans attendre la police", async () => {
    await garder("v1", ["/assets/a.js"]);
    coupe();
    const page = await (await naviguer("/dispos?vue=planning"))!.text();
    expect(page).toContain("v1:/dispos?vue=planning");
    expect(page).toContain('media="print"');
    expect(await (await naviguer("/mes-heures?scope=mine"))!.text()).toContain("v1:/mes-heures");
    const r = await naviguer("/heures");
    expect([r!.status, r!.headers.get("location")]).toEqual([302, `${ORIGINE}/dispos?vue=heures`]);
    let fichier: Promise<Response> | null = null;
    ecoutes["fetch"]!({ request: { method: "GET", mode: "cors", url: `${ORIGINE}/assets/a.js` }, respondWith: (p: Promise<Response>) => (fichier = p) });
    expect(await (await fichier!).text()).toContain("v1:/assets/a.js");
  });
  it("une nouvelle version incomplète ne remplace pas l'ancienne", async () => {
    await garder("v1", ["/assets/a.js"]);
    await garder("v2", ["/assets/b.js"], "/assets/b.js");
    expect([...stock.keys()]).toEqual(["staffing-hl-v1"]);
    await garder("v3", ["/assets/c.js"]);
    expect([...stock.keys()]).toEqual(["staffing-hl-v3"]);
  });
  it("réseau trop lent : la copie après trois secondes", { timeout: 10_000 }, async () => {
    await garder("v1", []);
    reseau = () => new Promise<Response>(() => undefined);
    const debut = Date.now();
    expect(await (await naviguer("/heures-equipe"))!.text()).toContain("v1:/heures-equipe");
    expect(Date.now() - debut).toBeGreaterThanOrEqual(2900);
  });
});
