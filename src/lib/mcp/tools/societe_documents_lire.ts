import { defineTool } from "@lovable.dev/mcp-js";
import { readTool, type McpAppContext } from "../policy";
import { lireSocieteDocuments, societeEnabled } from "../societe";

export default defineTool.withAppContext<McpAppContext>()({
  name: "societe_documents_lire", title: "Papiers de la société",
  description: "Lecture seule : les papiers de la société (Kbis, attestations, assurances…), la société concernée, « valable jusqu'au », l'état et qui s'en occupe, plus la date d'assurance des véhicules. Aucun fichier, lien ni chemin ; rien ne se modifie.",
  inputSchema: {}, enabled: ({ appContext }) => societeEnabled(appContext),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readTool(ctx.appContext, "societe_documents_lire", args, () => lireSocieteDocuments(ctx.appContext)),
});
