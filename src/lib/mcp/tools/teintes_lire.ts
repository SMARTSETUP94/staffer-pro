import { defineTool } from "@lovable.dev/mcp-js";
import { readTool, type McpAppContext } from "../policy";
import { carnetLectureEnabled, lireTeintesMcp, teintesLireSchema } from "../carnet";

export default defineTool.withAppContext<McpAppContext>()({
  name: "teintes_lire", title: "Carnet de teintes",
  description: "Lecture seule. Le carnet de teintes de l'atelier : recherche par nom, référence (RAL, NCS, Pantone), produit, effet ou chantier, 30 fiches au plus par réponse (debut pour la suite), avec recette, brillance, couches et séchage du produit. Avec affaire_id ou numero : les teintes à peindre du chantier, leur référence, leurs fiches du carnet et l'état de leur échantillon. Ni lien, ni chemin de photo, ni prix.",
  inputSchema: teintesLireSchema, enabled: ({ appContext }) => carnetLectureEnabled(appContext),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readTool(ctx.appContext, "teintes_lire", args, () => lireTeintesMcp(ctx.appContext, args)),
});
