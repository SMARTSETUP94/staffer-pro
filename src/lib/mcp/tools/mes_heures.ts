import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { mesHeuresSchema, readMesHeures } from "../heures";

export default defineTool.withAppContext<McpAppContext>()({
  name: "mes_heures", title: "Mes heures",
  description: "Mes heures saisies (jamais celles d'une autre personne) sur une période, par défaut la semaine en cours : lignes avec statut et motif de rejet, jours où je suis prévu au planning, et ce que je peux faire (saisir pour l'équipe, valider). Aucun taux ni salaire.",
  inputSchema: mesHeuresSchema, enabled: ({ appContext }) => appContext.caps.has("heures.personnelles.saisir"),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readMesHeures(ctx.appContext, args),
});
