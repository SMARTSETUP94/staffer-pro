import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { devisSchemas, devisReadEnabled, readDevis } from "../devis";
export default defineTool.withAppContext<McpAppContext>()({
  name: "devis_lister", title: "Lister les devis", description: "Devis Staffing d'une affaire ou de toutes les affaires : numéro (XXXX-YY-RN = affaire – rang du devis dans l'affaire – révision ; les anciens devis principaux gardent XXXX-RN, rang 01), rang, ancien_numero quand le devis a été renuméroté (recherche possible par ancien numéro), version, type (principal, avenant, option, lot), intitule et reference_numero (devis de référence), revision, non_retenue (option écartée, affichée « Non retenue »), statut (brouillon, valide = Finalisé, transfere = Envoyé, signe, refuse, remplace en lecture seule ; statut_libelle donne le libellé affiché), net HT, date d'envoi, numéros ProGBat et Pennylane (informations, pas des statuts), rédigé par Claude, a_relire (mention « À relire ») et retenu_pipeline (version retenue du pipeline actif).",
  inputSchema: devisSchemas.devis_lister, enabled: ({ appContext }) => devisReadEnabled(appContext, "devis_lister"),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readDevis(ctx.appContext, "devis_lister", args),
});
