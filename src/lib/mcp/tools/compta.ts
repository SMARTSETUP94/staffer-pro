import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { comptaSchema, readCompta } from "../compta";

export default defineTool.withAppContext<McpAppContext>()({
  name: "compta",
  title: "La comptabilité",
  description:
    "Lire la comptabilité : ce qui attend, les acomptes et les soldes à facturer, les factures aux clients et leurs retards, les devis, commandes et factures des fournisseurs par chantier, les notes de frais, les papiers, l'espace des devis. Les droits sont ceux de Staffing : un chef de projet ne voit que ses chantiers. Aucun salaire, aucune coordonnée bancaire. Tout montant affiché est HT, sauf mention TTC.",
  inputSchema: comptaSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readCompta(ctx.appContext, args),
});
