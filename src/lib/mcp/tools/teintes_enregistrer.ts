import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { carnetEcritureEnabled, runTeintesEnregistrer, teintesEnregistrerSchema } from "../carnet";

export default defineTool.withAppContext<McpAppContext>()({
  name: "teintes_enregistrer", title: "Écrire le carnet de teintes",
  description: "Ajouter ou corriger des fiches de teinte (10 au plus) et noter l'état des échantillons d'un chantier (demandé, fait, envoyé, accepté, refusé). Premier appel : aperçu sans écriture avec confirmation_id ; après accord explicite de l'utilisateur, renvoyer exactement les mêmes arguments avec confirmation_id sous 10 minutes. Jamais en autonomie. N'invente aucune recette ni aucune référence : seulement ce que l'utilisateur donne. Ne retire et ne supprime rien. Une correction garde l'ancienne version. Refusé : fiche ou échantillon changé entre-temps, chantier archivé, prix ou lien dans un texte. Droit Affaires (périmètre global) et droit d'écrire le carnet requis.",
  inputSchema: teintesEnregistrerSchema, enabled: ({ appContext }) => carnetEcritureEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runTeintesEnregistrer(ctx.appContext, args),
});
