import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { devisSchemas, devisWriteEnabled, runDevisWrite } from "../devis";
export default defineTool.withAppContext<McpAppContext>()({
  name: "devis_nouvelle_version", title: "Nouvelle version de devis", description: "Créer la version suivante en brouillon d'un devis validé ou envoyé ; l'original n'est jamais modifié ; seule la révision augmente (9612-02-R1 → 9612-02-R2), le rang du devis dans l'affaire ne change pas. Brouillon uniquement. Premier appel : aperçu avant / après sans écriture ; après accord, renvoyer les mêmes arguments avec confirmation_id sous 10 minutes.",
  inputSchema: devisSchemas.devis_nouvelle_version, enabled: ({ appContext }) => devisWriteEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: (args, ctx) => runDevisWrite(ctx.appContext, "devis_nouvelle_version", args),
});
