import { createFileRoute } from "@tanstack/react-router";

/** Un plan visible sur le chantier (jeton en en-tête ou session) : la base vérifie à chaque fois. */
export const Route = createFileRoute("/api/public/chantier/fichier")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        (await import("@/lib/chantier/routes.server")).lireFichier(request),
    },
  },
});
