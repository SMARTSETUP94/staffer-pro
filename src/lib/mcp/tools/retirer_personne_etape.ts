import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { retirerPersonneSchema, runAffectationTerrain, terrainWriteEnabled } from "../affectations-terrain";

export default defineTool.withAppContext<McpAppContext>()({
  name: "retirer_personne_etape", title: "Retirer une personne d'une étape logistique",
  description: "Retirer un salarié d'une étape logistique du planning terrain, pour les jours donnés ou, sans jours, pour tous les jours de l'étape à partir d'aujourd'hui. Seules les affectations de cette étape et de cette personne, saisies à la main, à partir d'aujourd'hui, sans heures saisies ni réponse de la personne, peuvent être retirées ; sinon l'aperçu est refusé avec la raison, et le retrait se fait dans l'écran Planning. Le retrait supprime la ligne d'affectation, comme le bouton « Retirer » de l'écran. Réservé aux comptes admin ou logistique. Premier appel : aperçu sans écriture avec confirmation_id ; après accord explicite de l'utilisateur, renvoyer exactement les mêmes arguments avec confirmation_id sous 10 minutes. Jamais en autonomie.",
  inputSchema: retirerPersonneSchema, enabled: ({ appContext }) => terrainWriteEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runAffectationTerrain(ctx.appContext, "retirer_personne_etape", args),
});
