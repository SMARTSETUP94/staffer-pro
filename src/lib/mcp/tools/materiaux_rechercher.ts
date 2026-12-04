import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { devisSchemas, devisReadEnabled, readDevis } from "../devis";
export default defineTool.withAppContext<McpAppContext>()({
  name: "materiaux_rechercher", title: "Rechercher des matériaux", description: "Recherche tolérante dans le catalogue matériaux (mots-clés, famille, épaisseur, fournisseur). Chaque résultat donne épaisseur, longueur, largeur (mm) et unité, plus epaisseurs_disponibles_mm : les épaisseurs dans lesquelles le même produit existe ; quand epaisseur_a_preciser est vrai, choisir l'article de la bonne épaisseur et la passer à devis_remplir (epaisseur_mm). Prix d'achat seulement avec le droit coûts.",
  inputSchema: devisSchemas.materiaux_rechercher, enabled: ({ appContext }) => devisReadEnabled(appContext, "materiaux_rechercher"),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readDevis(ctx.appContext, "materiaux_rechercher", args),
});
