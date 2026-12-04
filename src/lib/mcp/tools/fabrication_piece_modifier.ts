import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { fabricationPieceSchema, fabricationWriteEnabled, runFabricationPiece } from "../fabrication";

export default defineTool.withAppContext<McpAppContext>()({
  name: "fabrication_piece_modifier", title: "Modifier une pièce de fabrication",
  description: "Modifier une pièce de fabrication existante : quantité, dimensions, finition, emplacement et note atelier (au moins un champ dans valeurs ; null vide un texte), et, seulement si metiers est fourni, la liste complète de ses métiers d'atelier ; les tablettes d'atelier voient le changement aussitôt. Premier appel : aperçu sans écriture (pièce visée, avant → après pour chaque champ, métiers ajoutés et retirés, signalement si la pièce est un groupe) avec confirmation_id ; après accord explicite de l'utilisateur, renvoyer exactement les mêmes arguments avec confirmation_id sous 10 minutes. Jamais en autonomie. Refusé : retrait d'un métier déjà terminé (à rouvrir d'abord au bureau), quantité d'une pièce liée au devis ou à des repères, métiers d'un groupe, pièce modifiée depuis l'aperçu (refaire un aperçu). Ne crée, ne supprime et ne renomme aucune pièce ; ne valide ni ne rouvre aucun métier. Droit Affaires (périmètre global) et droit de modifier la fabrication du chantier requis.",
  inputSchema: fabricationPieceSchema, enabled: ({ appContext }) => fabricationWriteEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runFabricationPiece(ctx.appContext, args),
});
