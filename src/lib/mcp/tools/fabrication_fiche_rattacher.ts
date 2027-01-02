import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { fabricationFicheSchema, ficheWriteEnabled, runFabricationFiche } from "../fiche-atelier";

export default defineTool.withAppContext<McpAppContext>()({
  name: "fabrication_fiche_rattacher", title: "Rattacher une fiche d'atelier",
  description: "Rattacher, remplacer ou retirer (contenu null) une fiche d'atelier. genre montage (une pièce) : ce qu'il faut réunir, les étapes, ce qui tient ; les tablettes montrent Réunir, Monter et Guide. genre finition (une pièce) : teintes, surfaces, faces à peindre ; la Peinture voit Teintes et Où peindre. genre debit (tout le chantier, piece_id null) : les panneaux à découper ; le Numérique voit Plan de débit et Matière. La fiche est préparée par le Plateau de la Ville Set Up : ne jamais l'écrire ni la modifier. Premier appel : aperçu sans écriture (pièce visée, résumé de la fiche, fiche actuelle et ses lignes cochées) avec confirmation_id ; après accord explicite de l'utilisateur, renvoyer exactement les mêmes arguments avec confirmation_id sous 10 minutes. Jamais en autonomie. Une fiche remplacée est retirée, pas effacée ; ses lignes cochées repartent de zéro ; un panneau identique garde ce qui est découpé.",
  inputSchema: fabricationFicheSchema, enabled: ({ appContext }) => ficheWriteEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runFabricationFiche(ctx.appContext, args),
});
