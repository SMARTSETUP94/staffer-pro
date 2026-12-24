import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { affecterPersonneSchema, runAffectationTerrain, terrainWriteEnabled } from "../affectations-terrain";

export default defineTool.withAppContext<McpAppContext>()({
  name: "affecter_personne_etape", title: "Affecter une personne à une étape logistique",
  description: "Affecter un salarié actif à une étape logistique du planning terrain, pour les jours donnés (compris dans l'étape, jamais dans le passé, 31 au plus) ou, sans jours, pour tous les jours de l'étape à partir d'aujourd'hui ; rôle equipier (défaut) ou chef_equipe. Réservé aux comptes admin ou logistique. Premier appel : aperçu sans écriture, avec les avertissements (déjà affecté ailleurs ce jour-là avec le numéro d'affaire, indisponibilité validée, jour passé) et confirmation_id ; après accord explicite de l'utilisateur, renvoyer exactement les mêmes arguments avec confirmation_id sous 10 minutes. Jamais en autonomie. Si la personne est déjà sur l'étape un jour donné, rien n'est créé ce jour-là et la réponse le dit. Ne touche ni aux heures, ni aux contrats, ni aux renforts extérieurs.",
  inputSchema: affecterPersonneSchema, enabled: ({ appContext }) => terrainWriteEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runAffectationTerrain(ctx.appContext, "affecter_personne_etape", args),
});
