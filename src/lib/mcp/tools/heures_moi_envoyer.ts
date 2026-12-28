import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { heuresMoiEnvoyerSchema, heuresWriteEnabled, runHeures } from "../heures";

export default defineTool.withAppContext<McpAppContext>()({
  name: "heures_moi_envoyer",
  title: "Envoyer ma journée",
  description:
    "Envoie MA journée d'heures (1 à 6 lignes), comme le bouton « C'est ça, envoyer » : elle remplace ce qui n'est pas encore validé. Lire d'abord heures_equipe (vue « moi »). Uniquement quand la personne le demande dans la conversation. Premier appel : aperçu joué à blanc (la semaine recalculée) avec confirmation_id ; après son accord, renvoyer exactement les mêmes arguments avec confirmation_id sous 10 minutes. mode obligatoire : autonomie est toujours refusé.",
  inputSchema: heuresMoiEnvoyerSchema,
  enabled: ({ appContext }) => heuresWriteEnabled(appContext),
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: (args, ctx) => runHeures(ctx.appContext, "heures_moi_envoyer", args),
});
