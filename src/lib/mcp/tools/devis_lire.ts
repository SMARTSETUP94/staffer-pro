import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { devisSchemas, devisReadEnabled, readDevis } from "../devis";
export default defineTool.withAppContext<McpAppContext>()({
  name: "devis_lire", title: "Lire un devis", description: "Lire un devis. Par défaut vue résumée : en-tête (dont charge_affaires : nom du chargé d'affaires seulement), totaux et arbre des lignes (id, type, libellé, quantité, total, nombre d'heures / matériaux / lignes libres / photos). ligne_ids : détail complet de 20 objets au plus. vue = complet : tout le devis (volumineux). famille : type (principal, avenant, option, lot), intitulé, numéro du devis de référence et révision. numerotation : numero, rang du devis dans l'affaire, revision et ancien_numero s'il a été renuméroté. Coûts, prix d'achat et marge seulement avec le droit coûts.",
  inputSchema: devisSchemas.devis_lire, enabled: ({ appContext }) => devisReadEnabled(appContext, "devis_lire"),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readDevis(ctx.appContext, "devis_lire", args),
});
