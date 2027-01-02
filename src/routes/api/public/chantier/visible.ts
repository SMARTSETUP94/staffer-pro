import { createFileRoute } from "@tanstack/react-router";

/** Rendre visible un HEIC : le JPEG fait par le navigateur arrive ici (comptes seulement). */
export const Route = createFileRoute("/api/public/chantier/visible")({
  server: {
    handlers: {
      POST: async ({ request }) =>
        (await import("@/lib/chantier/routes.server")).allumerHeic(request),
    },
  },
});
