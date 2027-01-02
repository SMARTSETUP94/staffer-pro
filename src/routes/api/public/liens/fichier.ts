import { createFileRoute } from "@tanstack/react-router";

/** Un fichier joint à une réponse, reconnu à son contenu. */
export const Route = createFileRoute("/api/public/liens/fichier")({
  server: {
    handlers: {
      POST: async ({ request }) =>
        (await import("@/lib/liens/routes.server")).recevoirFichier(request),
    },
  },
});
