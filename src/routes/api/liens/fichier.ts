import { createFileRoute } from "@tanstack/react-router";

/** Au bureau : télécharger un fichier d'un lien (session et droits sur l'affaire vérifiés). */
export const Route = createFileRoute("/api/liens/fichier")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        (await import("@/lib/liens/routes.server")).lireFichierBureau(request),
    },
  },
});
