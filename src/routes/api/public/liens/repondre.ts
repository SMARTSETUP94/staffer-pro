import { createFileRoute } from "@tanstack/react-router";

/** La réponse d'un lien : le jeton fait foi, la base vérifie tout. */
export const Route = createFileRoute("/api/public/liens/repondre")({
  server: {
    handlers: {
      POST: async ({ request }) =>
        (await import("@/lib/liens/routes.server")).recevoirReponse(request),
    },
  },
});
