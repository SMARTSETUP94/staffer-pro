/*
 * Staffing sans réseau (lot 2.26), écrit à la main, sans bibliothèque.
 * Une liste fermée : les quatre pages, « Mon chantier » (lot 2.28), l'adresse /heures, et les fichiers /assets/ qu'elles chargent.
 * Il ne touche à rien d'autre : ni la base, ni les autres pages, ni les documents.
 * Le réseau d'abord (trois secondes au plus), puis la copie gardée. Une version se garde entière, pages et fichiers
 * ensemble ; l'ancienne sert jusque-là. Retour en arrière : docs/hors-ligne-retrait.js à la place de ce fichier.
 */
"use strict";
const PREFIXE = "staffing-hl-";
/** Les copies des pages, sans aucune donnée de personne : le serveur les rend vides. */
const PAGES = [
  "/dispos",
  "/dispos?vue=heures",
  "/dispos?vue=planning",
  "/mon-planning",
  "/mes-heures",
  "/heures-equipe",
  "/dispos?vue=chantier",
  "/mon-chantier",
];
const CHEMINS = new Set(["/dispos", "/mon-planning", "/mes-heures", "/heures-equipe", "/heures", "/mon-chantier"]);
const COMPLET = "/__complet";
const DELAI = 3000;
const versHeures = () => Response.redirect(new URL("/dispos?vue=heures", self.location.origin).href, 302);

/** Les fichiers de la version gardée ; null tant qu'on ne les a pas relus. */
let fichiers = null;

async function versionGardee() {
  const noms = (await caches.keys()).filter((n) => n.startsWith(PREFIXE));
  let meilleur = null;
  for (const nom of noms) {
    const c = await caches.open(nom);
    const marque = await c.match(COMPLET);
    if (!marque) continue;
    const le = Number(await marque.text());
    if (!meilleur || le > meilleur.le) meilleur = { nom, cache: c, le };
  }
  return meilleur;
}
async function relireListe() {
  const v = await versionGardee();
  if (!v) return;
  const cles = await v.cache.keys();
  fichiers = new Set(cles.map((r) => new URL(r.url).pathname).filter((p) => p.startsWith("/assets/")));
}
relireListe().catch(() => undefined);

/** La police de Google ne retarde jamais l'écran : celle du téléphone suffit en attendant. */
const sansAttendrePolice = (html) =>
  html.replace(
    /<link([^>]*?)rel="stylesheet"([^>]*?href="https:\/\/fonts\.googleapis\.com[^"]*"[^>]*?)\/?>/g,
    '<link$1rel="stylesheet"$2 media="print" onload="this.media=\'all\'"/>',
  );
async function page(reponse) {
  const type = reponse.headers.get("content-type") || "";
  if (!type.includes("text/html")) return reponse;
  const entetes = new Headers(reponse.headers);
  entetes.delete("content-length");
  entetes.delete("content-encoding");
  return new Response(sansAttendrePolice(await reponse.text()), { status: reponse.status, headers: entetes });
}

let enCours = null;
async function garderVersion() {
  const liste = await fetch("/hors-ligne-liste.json", { cache: "no-store" });
  if (!liste.ok) return;
  const { version, fichiers: aGarder } = await liste.json();
  const nom = PREFIXE + version;
  if (await caches.has(nom)) {
    const c = await caches.open(nom);
    if (await c.match(COMPLET)) return;
    await caches.delete(nom);
  }
  const c = await caches.open(nom);
  try {
    await Promise.all(
      [...PAGES, ...aGarder].map(async (url) => {
        const estFichier = url.startsWith("/assets/");
        const r = await fetch(url, { cache: estFichier ? "default" : "no-store", credentials: "omit" });
        if (!r.ok) throw new Error(url);
        // Une réponse redirigée ne peut pas servir une navigation : on garde son contenu.
        const entetes = new Headers(r.headers);
        const copie = estFichier
          ? new Response(await r.blob(), { status: 200, headers: entetes })
          : await page(r);
        await c.put(url, copie);
      }),
    );
    await c.put(COMPLET, new Response(String(Date.now())));
  } catch {
    await caches.delete(nom);
    return;
  }
  for (const autre of await caches.keys()) if (autre.startsWith(PREFIXE) && autre !== nom) await caches.delete(autre);
  await relireListe();
}
const verifier = () => (enCours ??= garderVersion().finally(() => (enCours = null)));

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "verifier") e.waitUntil(verifier().catch(() => undefined));
});

const PAGE_COURTE = () =>
  new Response(
    '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Staffing</title></head>' +
      '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;background:#f4f6f8;color:#1d1d1b;padding:24px;text-align:center">' +
      '<div><p style="font-size:20px;font-weight:600">Ouvre Staffing une fois avec du réseau</p>' +
      '<button onclick="location.reload()" style="min-height:48px;padding:0 20px;font-size:16px;font-weight:600;border:0;border-radius:10px;background:#2f5bff;color:#fff">Réessayer</button></div></body></html>',
    { status: 200, headers: { "content-type": "text/html; charset=utf-8" } },
  );

async function copieDe(url) {
  const v = await versionGardee();
  if (!v) return null;
  const vue = url.searchParams.get("vue");
  return (
    (await v.cache.match(url.pathname + url.search)) ||
    (url.pathname === "/dispos" && vue ? await v.cache.match(`/dispos?vue=${vue}`) : undefined) ||
    (await v.cache.match(url.pathname)) ||
    null
  );
}

async function navigation(requete, url) {
  const reseau = fetch(requete).then((r) => {
    if (r.status >= 500) throw new Error("serveur");
    return r;
  });
  let minuteur;
  const attente = new Promise((ok) => (minuteur = setTimeout(() => ok(null), DELAI)));
  try {
    let r = await Promise.race([reseau, attente]);
    if (!r) {
      // Le réseau traîne : la copie, s'il y en a une ; sinon on attend la réponse.
      const copie = url.pathname === "/heures" ? await versionGardee() : await copieDe(url);
      if (copie) {
        reseau.catch(() => undefined);
        return url.pathname === "/heures" ? versHeures() : copie;
      }
      r = await reseau;
    }
    return r.type === "opaqueredirect" || url.pathname === "/heures" ? r : await page(r);
  } catch {
    if (url.pathname === "/heures") {
      return (await versionGardee()) ? versHeures() : PAGE_COURTE();
    }
    return (await copieDe(url)) || PAGE_COURTE();
  } finally {
    clearTimeout(minuteur);
  }
}

self.addEventListener("fetch", (e) => {
  const requete = e.request;
  if (requete.method !== "GET") return;
  const url = new URL(requete.url);
  if (url.origin !== self.location.origin) return;
  const chemin = url.pathname.replace(/(.)\/$/, "$1");
  if (requete.mode === "navigate") {
    if (CHEMINS.has(chemin)) e.respondWith(navigation(requete, url));
    return;
  }
  if (url.pathname.startsWith("/assets/") && (!fichiers || fichiers.has(url.pathname)))
    e.respondWith(caches.match(url.pathname, { ignoreVary: true }).then((r) => r || fetch(requete)));
});
