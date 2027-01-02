import { defineTool } from "@lovable.dev/mcp-js";
import { readTool, type McpAppContext } from "../policy";
import { lireMonPlanningMcp, monPlanningSchema, repondLectureEnabled } from "../repond";

export default defineTool.withAppContext<McpAppContext>()({
  name: "mon_planning", title: "Ce qui a bougé et mes congés",
  description: "Lecture seule, pour la personne connectée uniquement : ce qui a bougé dans son planning des quatorze prochains jours depuis son dernier « J'ai vu », et ses demandes de congé avec leur réponse. Ne note rien comme vu. Pour le planning complet, utiliser heures_equipe avec la vue mon_planning.",
  inputSchema: monPlanningSchema, enabled: ({ appContext }) => repondLectureEnabled(appContext),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readTool(ctx.appContext, "mon_planning", args, () => lireMonPlanningMcp(ctx.appContext)),
});
