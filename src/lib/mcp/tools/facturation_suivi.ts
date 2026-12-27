import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { readSuivi, suiviReadEnabled, suiviReadSchemas } from "../suivi";

export default defineTool.withAppContext<McpAppContext>()({
  name: "facturation_suivi", title: "Suivi de facturation",
  description: "Devis signés des affaires non archivées : affaire, client, dates, montant net HT, bons de commande et mentions, demandes de facturation et part demandée, coordonnées de facturation. etat = a_demander (défaut), demandees, facturees, toutes ; sans_devis liste les demandes sans devis. Droit de voir les devis (jamais l'atelier).",
  inputSchema: suiviReadSchemas.facturation_suivi, enabled: ({ appContext }) => suiviReadEnabled(appContext, "facturation_suivi"),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readSuivi(ctx.appContext, "facturation_suivi", args),
});
