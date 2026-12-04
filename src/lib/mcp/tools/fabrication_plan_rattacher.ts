import { defineTool } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "../policy";
import { fabricationPlanSchema, fabricationWriteEnabled, runFabricationPlan } from "../fabrication";

export default defineTool.withAppContext<McpAppContext>()({
  name: "fabrication_plan_rattacher", title: "Rattacher un plan à une pièce de fabrication",
  description: "Rattacher un plan, une vue 3D, une photo ou un document (JPG, PNG ou PDF, 10 Mo, fichier complet contrôlé) à une pièce de fabrication, ou au chantier entier avec piece_id null ; les tablettes d'atelier l'affichent aussitôt. Une seule source : document_id (document déjà dans la boîte de l'affaire), onedrive_chemin (dossier Staffing de smart@), url de partage, ou base64 + nom_fichier pour un très petit fichier. Premier appel : aperçu sans écriture (pièce visée, fichier, usage, doublon de même nom) avec confirmation_id, et fichier_ref quand un fichier est envoyé ; après accord explicite de l'utilisateur, renvoyer exactement les mêmes arguments avec confirmation_id (et fichier_ref à la place du fichier) sous 10 minutes. Jamais en autonomie. Aucune suppression ni remplacement. Si le rattachement échoue après le dépôt, le fichier reste dans les documents du chantier et l'erreur le dit.",
  inputSchema: fabricationPlanSchema, enabled: ({ appContext }) => fabricationWriteEnabled(appContext),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runFabricationPlan(ctx.appContext, args),
});
