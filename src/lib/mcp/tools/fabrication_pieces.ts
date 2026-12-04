import { defineTool } from "@lovable.dev/mcp-js";
import { readTool, type McpAppContext } from "../policy";
import { fabricationPiecesSchema, lireFabricationMcp } from "../fabrication";

/** Écran atelier en lecture : chantiers affichables, puis pièces d'un chantier avec l'état de chaque métier. */
export default defineTool.withAppContext<McpAppContext>()({
  name: "fabrication_pieces", title: "Pièces de fabrication (écran atelier)",
  description: "Lecture seule. Sans affaire_id ni numero : chantiers de l'écran atelier (à venir ou non terminés) avec le nombre de pièces et, par métier, total, terminées et à faire. Avec affaire_id ou numero : pièces de fabrication du chantier comme sur la tablette (repère, nom, quantité, dimensions, finition, emplacement, note atelier, ligne de devis d'origine, état de chaque métier, prête ou en attente de métiers précédents) et documents déjà rattachés (nom, type, usage, pièce). metier filtre un métier d'atelier ; tout=true inclut les pièces terminées. Aucun coût, aucune heure, aucun lien de téléchargement.",
  inputSchema: fabricationPiecesSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readTool(ctx.appContext, "fabrication_pieces", args, () => lireFabricationMcp(ctx.appContext, args)),
});
