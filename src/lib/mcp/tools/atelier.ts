import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { atelierSchema, readAtelier } from "../atelier";

export default defineTool.withAppContext<McpAppContext>()({
  name: "atelier",
  title: "L'atelier",
  description:
    "Lire l'atelier : ce qui part et ce qui reste à faire par métier, qui travaille où, ce qui bloque, les matières demandées ou en route, les machines, les pièces d'un chantier avec leur état. Les droits sont ceux de Staffing. Aucun prix ni taux ; une absence est indiquée sans raison.",
  inputSchema: atelierSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readAtelier(ctx.appContext, args),
});
