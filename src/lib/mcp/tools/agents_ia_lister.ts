import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { readCollegues, colleguesReadEnabled, colleguesReadSchemas } from "../collegues-ia";

export default defineTool.withAppContext<McpAppContext>()({
  name: "agents_ia_lister", title: "Collègues IA",
  description: "Agents IA déclarés : métier, statut, personne responsable, adresse, niveau et plafond par tâche, et état du drapeau. Lecture seule : aucun agent ne se crée ni ne se règle par le connecteur.",
  inputSchema: colleguesReadSchemas.agents_ia_lister, enabled: ({ appContext }) => colleguesReadEnabled(appContext),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readCollegues(ctx.appContext, "agents_ia_lister", args),
});
