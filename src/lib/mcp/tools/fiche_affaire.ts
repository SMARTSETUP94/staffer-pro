import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { pageSchema, dateSchema, rangeSchema } from "../schemas";
import { readTool, type McpAppContext } from "../policy";
import { readData } from "../read-data";
export default defineTool.withAppContext<McpAppContext>()({
 name: "fiche_affaire", title: "Consulter une affaire", description: "Identité, dates, équipe projet (7 rôles avec nom et période), équipe terrain, objets et devis autorisés, client et contact, accès et consignes, moyens de montage, ancien code d'opportunité, date de signature et bons de commande ; avec le droit de voir les devis, budget annoncé par le client et demandes de facturation actives ; raison et détail de perte. Un ancien code 9XXX retrouve l'affaire signée. Aucun salaire individuel ni code d'accès.",
 inputSchema: { affaire_id: z.string().uuid().optional(), numero: z.string().regex(/^\d{4,5}$/).optional(), ...pageSchema },
 annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
 handler: (args, ctx) => readTool(ctx.appContext, "fiche_affaire", args, () => readData(ctx.appContext, "fiche_affaire", args)),
});
