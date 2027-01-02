import { createFileRoute } from "@tanstack/react-router";
import { traiterRelevePlanifie } from "@/lib/solidite/releve.server";
export const Route = createFileRoute("/api/public/hooks/poll-shared-inboxes")({
  server: { handlers: { POST: ({ request }) => traiterRelevePlanifie(request) } },
});
