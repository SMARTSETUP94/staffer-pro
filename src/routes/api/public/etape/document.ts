import { createFileRoute } from "@tanstack/react-router";

/** Le document d'un voyage ou d'un stationnement (jeton en en-tête ou session) : la base vérifie à chaque fois. */
export const Route = createFileRoute("/api/public/etape/document")({
  server: {
    handlers: {
      GET: async ({ request }) => (await import("@/lib/etape/routes.server")).lireDocumentEtape(request),
    },
  },
});
