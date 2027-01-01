import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { fabricationFicheSchema, ficheWriteEnabled, runFabricationFiche } from "../fiche-atelier";

export default defineTool.withAppContext<McpAppContext>()({
  name: "fabrication_fiche_rattacher", title: "Rattacher une fiche de montage à une pièce",
  description: "Rattacher, remplacer ou retirer (contenu null) la fiche de montage d'une pièce de fabrication : ce qu'il faut réunir, les étapes dans l'ordre, ce qui tient. Les tablettes d'atelier montrent alors Réunir, Monter et Guide. La fiche est préparée par le Plateau de la Ville Set Up : ne jamais l'écrire ni la modifier. Premier appel : aperçu sans écriture (pièce visée, nombre de pièces et d'étapes, fixation, fiche actuelle et ses lignes cochées) avec confirmation_id ; après accord explicite de l'utilisateur, renvoyer exactement les mêmes arguments avec confirmation_id sous 10 minutes. Jamais en autonomie. Une fiche remplacée est retirée, pas effacée ; ses lignes cochées repartent de zéro.",
  inputSchema: fabricationFicheSchema, enabled: ({ appContext }) => ficheWriteEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runFabricationFiche(ctx.appContext, args),
});
