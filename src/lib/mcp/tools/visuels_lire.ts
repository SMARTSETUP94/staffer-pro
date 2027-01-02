import { defineTool } from "@lovable.dev/mcp-js";
import { readTool, type McpAppContext } from "../policy";
import { lireVisuelsMcp, visuelsLectureEnabled, visuelsLireSchema } from "../visuels";

export default defineTool.withAppContext<McpAppContext>()({
  name: "visuels_lire", title: "Visuels attendus",
  description: "Lecture seule. Avec affaire_id ou numero : la liste des visuels du chantier (nom, format fini en mm, exemplaires, matière, finition, pièce, attendu le, qui imprime, état Attendu / Reçu / Bon à imprimer / Imprimé / Posé, nom du fichier, résultat du contrôle). Sans argument : ce qui manque ou n'est pas encore bon dans les chantiers montés dans les trois prochaines semaines. Ni lien, ni chemin de fichier, ni prix.",
  inputSchema: visuelsLireSchema, enabled: ({ appContext }) => visuelsLectureEnabled(appContext),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readTool(ctx.appContext, "visuels_lire", args, () => lireVisuelsMcp(ctx.appContext, args)),
});
