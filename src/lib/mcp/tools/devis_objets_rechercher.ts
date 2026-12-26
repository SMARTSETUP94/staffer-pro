import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { devisSchemas, devisReadEnabled, readDevis } from "../devis";

export default defineTool.withAppContext<McpAppContext>()({
  name: "devis_objets_rechercher", title: "Rechercher des objets déjà chiffrés",
  description: "Cherche dans les objets et options des devis Staffing déjà rédigés (une version par famille : la signée, sinon la plus récente), mot par mot et selon les cotes. Chaque résultat : devis, affaire, libellé, descriptif, dimensions, finition, score de 0 à 100, heures par code de poste pour un exemplaire et jusqu'à 12 matières (quantités pour un exemplaire). Aucun prix, taux, coût ni montant. Lecture seule : sert à s'appuyer sur un objet semblable avant d'en chiffrer un nouveau.",
  inputSchema: devisSchemas.devis_objets_rechercher, enabled: ({ appContext }) => devisReadEnabled(appContext, "devis_objets_rechercher"),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readDevis(ctx.appContext, "devis_objets_rechercher", args),
});
