import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { readSuivi, suiviReadEnabled, suiviReadSchemas } from "../suivi";

export default defineTool.withAppContext<McpAppContext>()({
  name: "stockages_suivi", title: "Suivi des stockages",
  description: "Affaires de stockage non terminées : période courante (début, fin, surface, emplacement, périodicité), historique, jours restants, contact, devis, notes (montant et notes seulement avec le droit de voir les devis). Droit Affaires, périmètre global.",
  inputSchema: suiviReadSchemas.stockages_suivi, enabled: ({ appContext }) => suiviReadEnabled(appContext, "stockages_suivi"),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readSuivi(ctx.appContext, "stockages_suivi", args),
});
