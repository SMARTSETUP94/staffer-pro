import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { readSuivi, suiviReadEnabled, suiviReadSchemas } from "../suivi";

export default defineTool.withAppContext<McpAppContext>()({
  name: "mes_notes_de_frais", title: "Mes notes de frais",
  description: "Vos propres notes de frais uniquement (jamais celles des autres) : date, fournisseur, catégorie, montants, chantier, statut, motif de rejet.",
  inputSchema: suiviReadSchemas.mes_notes_de_frais, enabled: ({ appContext }) => suiviReadEnabled(appContext, "mes_notes_de_frais"),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readSuivi(ctx.appContext, "mes_notes_de_frais", args),
});
