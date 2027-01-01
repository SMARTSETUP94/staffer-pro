/**
 * Le service worker (public/hors-ligne.js) et le manifeste « Staffing » : seulement quand l'interrupteur est ouvert
 * pour la personne, depuis les quatre pages. Le service worker ne s'inscrit que sur le site publié.
 */
export const FICHIER_SW = "/hors-ligne.js";
export const PREFIXE_COPIES = "staffing-hl-";
const SITES = ["staffing.setup.paris", "staffer-pro.lovable.app"];

/** Jamais dans l'aperçu Lovable, ni en développement, ni dans un cadre. localhost : une version construite, pour les essais. */
export function autorise(
  lieu: { hostname: string; search: string } = window.location,
  prod: boolean = import.meta.env.PROD,
  dansUnCadre: boolean = window.top !== window.self,
): boolean {
  const h = lieu.hostname.toLowerCase();
  if (!prod || dansUnCadre || new URLSearchParams(lieu.search).get("sw") === "off") return false;
  return SITES.includes(h) || h === "localhost" || h === "127.0.0.1";
}

const estNotre = (r: ServiceWorkerRegistration) => {
  const w = r.active ?? r.waiting ?? r.installing;
  return !!w && new URL(w.scriptURL).pathname === FICHIER_SW;
};

export async function installer(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  if (!autorise()) return desinscrire();
  await navigator.serviceWorker.register(FICHIER_SW, { scope: "/" });
  const r = await navigator.serviceWorker.ready;
  // La nouvelle version se garde entière, en arrière-plan ; l'ancienne sert jusque-là.
  r.active?.postMessage({ type: "verifier" });
}

export async function desinscrire(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const inscrits = await navigator.serviceWorker.getRegistrations();
  await Promise.all(inscrits.filter(estNotre).map((r) => r.unregister()));
  if (typeof caches !== "undefined")
    for (const nom of await caches.keys()) if (nom.startsWith(PREFIXE_COPIES)) await caches.delete(nom);
}

/** Le manifeste et l'icône, posés sur la page le temps qu'on y est. */
export function poserManifeste(page: "telephone" | "compte"): () => void {
  const poses: HTMLElement[] = [];
  const poser = (balise: "link" | "meta", attributs: Record<string, string>) => {
    const e = document.createElement(balise);
    for (const [k, v] of Object.entries(attributs)) e.setAttribute(k, v);
    e.setAttribute("data-hors-ligne", "");
    document.head.appendChild(e);
    poses.push(e);
  };
  poser("link", { rel: "manifest", href: `/staffing-${page}.webmanifest` });
  poser("link", { rel: "apple-touch-icon", href: "/staffing-apple.png" });
  poser("meta", { name: "apple-mobile-web-app-capable", content: "yes" });
  poser("meta", { name: "mobile-web-app-capable", content: "yes" });
  poser("meta", { name: "apple-mobile-web-app-title", content: "Staffing" });
  poser("meta", { name: "theme-color", content: "#2a1a78" });
  return () => poses.forEach((e) => e.remove());
}

// ---------------------------------------------------------------- Où la page est ouverte

export type Appareil = { ios: boolean; android: boolean; installe: boolean; messagerie: boolean };
export function appareil(ua: string = navigator.userAgent, tactile = navigator.maxTouchPoints, installe?: boolean): Appareil {
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && tactile > 1);
  const android = /Android/.test(ua);
  const dejaInstalle =
    installe ??
    ((navigator as Navigator & { standalone?: boolean }).standalone === true ||
      window.matchMedia?.("(display-mode: standalone)").matches === true);
  // WhatsApp, Messenger et autres ouvrent une page chez eux.
  const messagerie = (ios || android) && /FBAN|FBAV|FB_IAB|FBIOS|Messenger|Instagram|WhatsApp|; wv\)/.test(ua);
  return { ios, android, installe: dejaInstalle, messagerie };
}
