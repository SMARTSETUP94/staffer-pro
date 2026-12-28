import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { atelierEnregistrerSchema, atelierWriteEnabled, runAtelier } from "../atelier";

export default defineTool.withAppContext<McpAppContext>()({
  name: "atelier_enregistrer",
  title: "Noter un geste d'atelier",
  description:
    "De 1 à 80 gestes d'atelier, tout ou rien : donner ou retirer du travail, cocher ou rouvrir une pièce, signaler un blocage ou un manque et y répondre, commander, recevoir, demander un renfort, lancer, ranger ou clore un chantier, poser une période, noter un contrôle, une reprise, l'état d'une machine, prévenir le projet, dire si le temps du devis était juste. Lire d'abord avec atelier. Uniquement quand la personne le demande dans la conversation. Premier appel : aperçu joué à blanc avec la phrase de chaque geste, les alertes et confirmation_id ; après son accord, renvoyer exactement les mêmes arguments avec confirmation_id sous 10 minutes. Un chef ne coche que son métier. Une réponse de contrôle n'est jamais devinée. mode obligatoire : autonomie est toujours refusé.",
  inputSchema: atelierEnregistrerSchema,
  enabled: ({ appContext }) => atelierWriteEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runAtelier(ctx.appContext, args),
});
