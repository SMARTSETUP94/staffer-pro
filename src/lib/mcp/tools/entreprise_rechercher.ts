import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { readSuivi, suiviReadEnabled, suiviReadSchemas } from "../suivi";

export default defineTool.withAppContext<McpAppContext>()({
  name: "entreprise_rechercher", title: "Chercher une entreprise",
  description: "Annuaire officiel des entreprises (recherche-entreprises.api.gouv.fr) par nom, SIREN ou SIRET : raison sociale, SIREN, SIRET du siège, adresse, NAF, active, effectif, TVA intracommunautaire calculée, et deja_client si la fiche existe. Jamais les dirigeants ; pas d'adresse précise pour une entreprise individuelle. Droit Clients.",
  inputSchema: suiviReadSchemas.entreprise_rechercher, enabled: ({ appContext }) => suiviReadEnabled(appContext, "entreprise_rechercher"),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  handler: (args, ctx) => readSuivi(ctx.appContext, "entreprise_rechercher", args),
});
