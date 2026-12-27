import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { readChefProjet, chefProjetReadEnabled, chefProjetReadSchemas } from "../chef-projet";

export default defineTool.withAppContext<McpAppContext>()({
  name: "sous_traitants_rechercher", title: "Sous-traitants",
  description: "Carnet des sous-traitants (transport, manutention, fabrication, autre) : nom, contact, e-mail, téléphone, ville, notes, actif. Jamais aucun tarif ; un montant écrit dans les notes est remplacé par « [montant] ». Réservé aux chefs d'équipe et aux administrateurs, comme l'écran.",
  inputSchema: chefProjetReadSchemas.sous_traitants_rechercher, enabled: ({ appContext }) => chefProjetReadEnabled(appContext, "sous_traitants_rechercher"),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readChefProjet(ctx.appContext, "sous_traitants_rechercher", args),
});
