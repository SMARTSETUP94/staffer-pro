import { createFileRoute } from "@tanstack/react-router";

/** Un dépannage ou un relais, reçu une seule fois par clé ; le jeton ou la session est vérifié par la base. */
export const Route = createFileRoute("/api/public/permanence/envoi")({
  server: {
    handlers: {
      POST: async ({ request }) => (await import("@/lib/permanence/routes.server")).recevoirPermanence(request),
    },
  },
});
