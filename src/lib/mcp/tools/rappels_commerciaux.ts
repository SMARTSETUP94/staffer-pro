import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { readSuivi, suiviReadEnabled, suiviReadSchemas } from "../suivi";

export default defineTool.withAppContext<McpAppContext>()({
  name: "rappels_commerciaux", title: "Rappels commerciaux",
  description: "Suivis rattachés à un client (prospect, ancien client, agence, avis, évènement, stockage, désaccord), avec ou sans affaire, triés par échéance : client, affaire, responsable, résultat. etat = ouverts (défaut) ou tous. Droit Clients. Créer, reporter ou terminer avec rappel_commercial_enregistrer.",
  inputSchema: suiviReadSchemas.rappels_commerciaux, enabled: ({ appContext }) => suiviReadEnabled(appContext, "rappels_commerciaux"),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readSuivi(ctx.appContext, "rappels_commerciaux", args),
});
