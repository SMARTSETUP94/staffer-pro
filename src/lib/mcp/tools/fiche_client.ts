import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { v2ReadSchemas } from "../write-schemas";
import { readV2 } from "../v2-read-data";

export default defineTool.withAppContext<McpAppContext>()({
  name: "fiche_client", title: "Consulter une fiche client",
  description: "Fiche d'un client (par client_id, ou le client d'une affaire par affaire_id, exclusivement) : identité, adresse, contacts, facturation, informations manquantes pour facturer, affaires liées (20 dernières) et homonymes possibles (5 au plus). Aucun compte comptable, identifiant Pennylane, note interne ni historique. Lecture seule, droit Clients.",
  inputSchema: v2ReadSchemas.fiche_client,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readV2(ctx.appContext, "fiche_client", args),
});
