import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { fabricationPiecesAjouterSchema, fabricationWriteEnabled, runFabricationPiecesAjouter } from "../fabrication";

export default defineTool.withAppContext<McpAppContext>()({
  name: "fabrication_pieces_ajouter", title: "Ajouter des pièces hors devis à la fabrication",
  description: "Ajouter de 1 à 30 pièces HORS DEVIS à la liste de fabrication d'un chantier signé (équivalent du bouton « Coller une liste » de la page Fabrication) ; les tablettes d'atelier les voient aussitôt. Pièces hors devis seulement : le devis ne change pas, aucune heure n'est créée, rien n'est supprimé ni modifié. Par pièce : nom et au moins un métier d'atelier (obligatoires), quantité (défaut 1), code, emplacement, dimensions, finition, note atelier. Premier appel : aperçu sans écriture (chaque pièce à créer, ses métiers, les pièces du chantier de même nom signalées en homonymes, nombre de pièces avant et après) avec confirmation_id ; après accord explicite de l'utilisateur, renvoyer exactement les mêmes arguments avec confirmation_id sous 10 minutes. Jamais en autonomie. Refusé : chantier non signé ou archivé, code déjà utilisé dans le chantier ou en double dans la liste, métier en double, pièce sans métier, liste des pièces modifiée depuis l'aperçu (refaire un aperçu). Jamais accepté : heures, lien 3D, groupe, repère, lien avec un devis. Droit Affaires (périmètre global) et droit de modifier la fabrication du chantier requis.",
  inputSchema: fabricationPiecesAjouterSchema, enabled: ({ appContext }) => fabricationWriteEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runFabricationPiecesAjouter(ctx.appContext, args),
});
