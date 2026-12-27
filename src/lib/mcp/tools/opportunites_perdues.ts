import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { readSuivi, suiviReadEnabled, suiviReadSchemas } from "../suivi";

export default defineTool.withAppContext<McpAppContext>()({
  name: "opportunites_perdues", title: "Opportunités perdues",
  description: "Opportunités non signées perdues ou clôturées depuis une date (90 jours par défaut, 730 au plus) : raison et détail, note de clôture, nombre de devis, dernier envoi, jours ouverts ; synthèse par raison, sans raison, gagnées et perdues par mois. Mêmes droits que le pipeline. Aucun montant ni statistique par personne.",
  inputSchema: suiviReadSchemas.opportunites_perdues, enabled: ({ appContext }) => suiviReadEnabled(appContext, "opportunites_perdues"),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readSuivi(ctx.appContext, "opportunites_perdues", args),
});
