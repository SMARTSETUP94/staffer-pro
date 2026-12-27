import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { readChefProjet, chefProjetReadEnabled, chefProjetReadSchemas } from "../chef-projet";

export default defineTool.withAppContext<McpAppContext>()({
  name: "fabrication_avancement", title: "Avancement à l'atelier",
  description: "Avancement d'un chantier par métier d'atelier : pièces concernées, terminées et à faire, heures prévues (total et pièces terminées), date de la dernière validation, et signalements ouverts (identifiant, pièce, motif, note, date). Aucun coût, aucun taux, aucun nom de personne.",
  inputSchema: chefProjetReadSchemas.fabrication_avancement, enabled: ({ appContext }) => chefProjetReadEnabled(appContext, "fabrication_avancement"),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readChefProjet(ctx.appContext, "fabrication_avancement", args),
});
