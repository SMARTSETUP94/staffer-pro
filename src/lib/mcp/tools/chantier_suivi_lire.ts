import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { readChefProjet, chefProjetReadEnabled, chefProjetReadSchemas } from "../chef-projet";

export default defineTool.withAppContext<McpAppContext>()({
  name: "chantier_suivi_lire", title: "Suivi d'un chantier",
  description: "Suivi partagé d'un chantier par sujet (rétroplanning, plans, achats, accès, montage, demandes, lancement, atelier, heures, sous-traitance, organisateur, délais) avec la révision de chacun. Quand la permanence est ouverte, chaque affaire porte aussi « permanence » : rondes (ce qui n'allait pas), dépannages et relais, sans photo ni lien, en lecture seule. Sans affaire_id : toutes les affaires en cours visibles, par pages, et la ligne unique « delais ».",
  inputSchema: chefProjetReadSchemas.chantier_suivi_lire, enabled: ({ appContext }) => chefProjetReadEnabled(appContext, "chantier_suivi_lire"),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readChefProjet(ctx.appContext, "chantier_suivi_lire", args),
});
