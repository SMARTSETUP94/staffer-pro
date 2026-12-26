import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { devisSchemas, devisReadEnabled, readDevis } from "../devis";

export default defineTool.withAppContext<McpAppContext>()({
  name: "devis_controles", title: "Contrôles avant finalisation",
  description: "Contrôles « Avant de valider » d'un devis : points (code, niveau bloquant ou avertissement, cible, ligne, message), nombres, empreinte à redonner à devis_finaliser, statut du devis et peut_finaliser (compte chargé d'affaires de l'affaire ou admin). Aucun montant ajouté. Lecture seule : ne finalise rien.",
  inputSchema: devisSchemas.devis_controles, enabled: ({ appContext }) => devisReadEnabled(appContext, "devis_controles"),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readDevis(ctx.appContext, "devis_controles", args),
});
