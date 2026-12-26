import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { devisSchemas, devisWriteEnabled, runDevisWrite } from "../devis";
export default defineTool.withAppContext<McpAppContext>()({
  name: "devis_soumettre", title: "Demander une relecture", description: "Poser la mention « À relire » sur un brouillon et enregistrer la note d'hypothèses (points à confirmer). Ne change PAS le statut : le devis reste en brouillon, finalisé ensuite par un humain dans Staffing (ou par devis_finaliser à sa demande explicite) (contrôles « Avant de valider » joués à ce moment-là). Le statut « à valider » n'existe plus. Brouillon uniquement. Premier appel : aperçu avant / après sans écriture ; après accord, renvoyer les mêmes arguments avec confirmation_id sous 10 minutes.",
  inputSchema: devisSchemas.devis_soumettre, enabled: ({ appContext }) => devisWriteEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runDevisWrite(ctx.appContext, "devis_soumettre", args),
});
