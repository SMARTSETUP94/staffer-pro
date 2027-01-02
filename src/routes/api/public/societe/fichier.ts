import { createFileRoute } from "@tanstack/react-router";

/** Un fichier du dossier de la société (session en en-tête) : la base vérifie le droit à chaque fois. */
export const Route = createFileRoute("/api/public/societe/fichier")({
  server: {
    handlers: {
      GET: async ({ request }) => (await import("@/lib/societe/serveur.server")).lireFichier(request),
    },
  },
});
