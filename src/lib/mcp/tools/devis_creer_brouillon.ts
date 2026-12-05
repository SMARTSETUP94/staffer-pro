import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { devisSchemas, devisWriteEnabled, runDevisWrite } from "../devis";
export default defineTool.withAppContext<McpAppContext>()({
  name: "devis_creer_brouillon", title: "Créer un brouillon de devis", description: "Créer un brouillon de devis depuis un modèle (défaut : modèle par défaut). type = principal (défaut) : le devis de l'affaire, refusé si elle a déjà un devis (utiliser alors devis_nouvelle_version, ou un devis séparé). type = avenant, option ou lot : devis séparé sur une affaire qui a déjà un devis : il garde le numéro de l'affaire avec le rang suivant (XXXX-YY-R1, ex. 9612-02-R1), sans prendre de numéro dans la suite des opportunités, et a ses propres révisions ; la confirmation renvoie numerotation (numero, rang, revision) ; intitule obligatoire, devis_reference_id obligatoire pour avenant (référence signée) et option. Idempotent par cle_externe. Brouillon uniquement. Premier appel : aperçu avant / après sans écriture (l'id du devis est attribué à la confirmation) ; après accord, renvoyer les mêmes arguments avec confirmation_id sous 10 minutes.",
  inputSchema: devisSchemas.devis_creer_brouillon, enabled: ({ appContext }) => devisWriteEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runDevisWrite(ctx.appContext, "devis_creer_brouillon", args),
});
