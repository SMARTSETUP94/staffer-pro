import { createFileRoute } from "@tanstack/react-router";

/** Ranger une photo reçue dans les documents de l'affaire (comptes seulement). */
export const Route = createFileRoute("/api/public/chantier/ranger")({
  server: {
    handlers: {
      POST: async ({ request }) =>
        (await import("@/lib/chantier/routes.server")).rangerPhoto(request),
    },
  },
});
