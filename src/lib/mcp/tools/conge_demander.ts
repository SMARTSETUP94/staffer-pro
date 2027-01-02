import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { congeDemanderSchema, repondEcritureEnabled, runCongeDemander } from "../repond";

export default defineTool.withAppContext<McpAppContext>()({
  name: "conge_demander", title: "Demander un congé",
  description: "Préparer la demande de congé ou de RTT de la personne connectée (jamais pour quelqu'un d'autre), comme dans « Mon planning ». Premier appel : aperçu sans écriture avec confirmation_id ; après accord explicite de la personne, renvoyer exactement les mêmes arguments avec confirmation_id sous 10 minutes. Jamais en autonomie. La demande attend la réponse de la RH : rien n'entre dans les absences avant. Ni accepter ni refuser par ici. Jamais pour un arrêt maladie, et rien sur la santé. Réservé aux salariés en CDI ou CDD. Refusé : date passée, plus de 60 jours, demande ou absence déjà notée ces jours-là.",
  inputSchema: congeDemanderSchema, enabled: ({ appContext }) => repondEcritureEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runCongeDemander(ctx.appContext, args),
});
