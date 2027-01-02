import { createFileRoute } from "@tanstack/react-router";

/** Une photo ou un problème du chantier, reçu une seule fois par clé. */
export const Route = createFileRoute("/api/public/chantier/envoi")({
  server: {
    handlers: {
      POST: async ({ request }) =>
        (await import("@/lib/chantier/routes.server")).recevoirEnvoi(request),
    },
  },
});
