import { createFileRoute } from "@tanstack/react-router";

/** La page d'un lien, pour le client ou le fournisseur : du HTML simple, sans compte ni l'application. */
export const Route = createFileRoute("/demande/$jeton")({
  server: {
    handlers: {
      GET: async ({ request, params }) =>
        (await import("@/lib/liens/routes.server")).pagePublique(request, params.jeton),
    },
  },
});
