import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { runVisuelsEnregistrer, visuelsEcritureEnabled, visuelsEnregistrerSchema } from "../visuels";

export default defineTool.withAppContext<McpAppContext>()({
  name: "visuels_enregistrer", title: "Ajouter ou modifier des visuels attendus",
  description: "Ajouter ou modifier jusqu'à 60 lignes de la liste des visuels d'un chantier : les mêmes gestes qu'au bureau (champs, relier un document comme fichier reçu, compter les imprimés, marquer posé, revenir d'un pas, régler les lés). Premier appel : aperçu sans écriture avec confirmation_id ; après accord explicite de l'utilisateur, renvoyer exactement les mêmes arguments avec confirmation_id sous 10 minutes. Jamais en autonomie. Ne dit jamais « Bon à imprimer » (une personne le dit au bureau), ne retire et ne supprime rien. Refusé : ligne changée entre-temps, chantier archivé, document d'un autre chantier. Droit Affaires (périmètre global) et droit de modifier la fabrication du chantier requis.",
  inputSchema: visuelsEnregistrerSchema, enabled: ({ appContext }) => visuelsEcritureEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runVisuelsEnregistrer(ctx.appContext, args),
});
