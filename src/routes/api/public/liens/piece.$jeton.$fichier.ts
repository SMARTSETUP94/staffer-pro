import { createFileRoute } from "@tanstack/react-router";

/** Un document montré par un lien, tant qu'il est ouvert. */
export const Route = createFileRoute("/api/public/liens/piece/$jeton/$fichier")({
  server: {
    handlers: {
      GET: async ({ request, params }) =>
        (await import("@/lib/liens/routes.server")).lirePiece(
          request,
          params.jeton,
          params.fichier,
        ),
    },
  },
});
