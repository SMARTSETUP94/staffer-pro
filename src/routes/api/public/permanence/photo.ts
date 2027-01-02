import { createFileRoute } from "@tanstack/react-router";

/** La photo d'un relais ou d'un dépannage, seulement à qui la base l'autorise. */
export const Route = createFileRoute("/api/public/permanence/photo")({
  server: {
    handlers: {
      GET: async ({ request }) => (await import("@/lib/permanence/routes.server")).lirePhotoPermanence(request),
    },
  },
});
