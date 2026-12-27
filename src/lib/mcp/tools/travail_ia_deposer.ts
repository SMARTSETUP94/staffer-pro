import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { runCollegues, colleguesWriteEnabled, colleguesWriteSchemas } from "../collegues-ia";

export default defineTool.withAppContext<McpAppContext>()({
  name: "travail_ia_deposer", title: "Déposer un travail à valider",
  description: "Laisse un travail préparé au nom d'un agent, à valider par une personne sous 14 jours. Refusé au niveau 0, au-delà du plafond du jour, si l'agent n'est pas en service ou si les collègues IA sont éteints. Rien n'est exécuté. Aucun montant dans le titre, le résumé, le contenu ou les actions. Premier appel : aperçu sans écriture avec confirmation_id ; renvoyer ensuite exactement les mêmes arguments avec confirmation_id sous 10 minutes.",
  inputSchema: colleguesWriteSchemas.travail_ia_deposer, enabled: ({ appContext }) => colleguesWriteEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runCollegues(ctx.appContext, "travail_ia_deposer", args),
});
