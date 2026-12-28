import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { heuresEquipeSchema, readHeuresEquipe } from "../heures";

export default defineTool.withAppContext<McpAppContext>()({
  name: "heures_equipe",
  title: "Heures de l'équipe",
  description:
    "Lire les heures : ma semaine, la journée ou la semaine de mon équipe (avec qui valide quoi), la semaine prochaine (besoins et dispos), les totaux d'un chantier sans nom, le mois et l'année pour la RH. Les droits sont ceux de Staffing. Aucun taux, salaire ni montant.",
  inputSchema: heuresEquipeSchema,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: (args, ctx) => readHeuresEquipe(ctx.appContext, args),
});
