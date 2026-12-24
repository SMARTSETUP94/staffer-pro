import { defineTool } from "@lovable.dev/mcp-js";
import { readTool, type McpAppContext } from "../policy";
import { lirePersonnesDisponibles, personnesDisponiblesSchema } from "../affectations-terrain";

/** Qui est libre sur une période : sert à choisir une personne avant affecter_personne_etape. */
export default defineTool.withAppContext<McpAppContext>()({
  name: "personnes_disponibles", title: "Personnes disponibles sur une période",
  description: "Lecture seule. Salariés actifs (id, prénom, nom, métier principal) avec, pour chaque jour de la période (31 jours au plus) : libre, affecte (numéros d'affaire) ou indisponible (absence validée, sans motif). recherche filtre sur le nom ou le prénom ; pagination limit/cursor par personne. Aucun salaire, taux, contrat, statut, coordonnée ni motif d'absence. Les renforts extérieurs ne sont pas inclus.",
  inputSchema: personnesDisponiblesSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => readTool(ctx.appContext, "personnes_disponibles", args, () => lirePersonnesDisponibles(ctx.appContext, args)),
});
