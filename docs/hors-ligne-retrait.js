/*
 * Retour en arrière du lot 2.26 : copier ce fichier à la place de public/hors-ligne.js, puis publier.
 * À la prochaine ouverture avec du réseau, le service worker s'en va et vide ses copies. Les saisies en attente,
 * rangées à part dans le téléphone, ne sont pas touchées : fermer d'abord l'interrupteur et les laisser partir.
 */
"use strict";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      try {
        for (const nom of await caches.keys()) if (nom.startsWith("staffing-hl-")) await caches.delete(nom);
        await self.clients.claim();
        const fenetres = await self.clients.matchAll({ type: "window" });
        await Promise.allSettled(fenetres.map((f) => f.navigate(f.url)));
      } finally {
        await self.registration.unregister();
      }
    })(),
  ),
);
