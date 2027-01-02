/**
 * « Le dossier de la société » par le connecteur : lire les papiers et leurs dates, sans lien ni chemin. Rien ne s'écrit.
 * L'outil n'existe que si le droit « societe.dossier » est en base (SQL appliqué) ; la base revérifie la personne.
 */
import { ToolError } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "./policy";

export const societeEnabled = (c: McpAppContext) => c.caps.has("societe.dossier");

type Lu = {
  aujourdhui: string;
  papiers: { type: string; societe: string; precision: string | null; valable_jusquau: string | null; etat: string; version: number; depose_le: string; s_en_occupe: string | null }[];
  vehicules: { vehicule: string; assurance_jusquau: string | null; etat: string }[];
};
const ETATS: Record<string, string> = { perime: "périmé", bientot: "à renouveler dans un mois", bon: "à jour", sans_date: "sans date" };

export async function lireSocieteDocuments(ctx: McpAppContext) {
  const { data, error } = await (ctx.db as any).rpc("societe_documents_lire");
  if (error) throw new ToolError(/Accès refusé/.test(error.message) ? "Le dossier de la société n'est pas ouvert à ce compte." : "Lecture du dossier indisponible");
  const d = data as Lu;
  return {
    rows: d.papiers.map((p) => ({ ...p, etat: ETATS[p.etat] ?? p.etat })),
    vehicules: d.vehicules.map((v) => ({ ...v, etat: ETATS[v.etat] ?? v.etat })),
    aujourdhui: d.aujourdhui,
    consigne: "Lecture seule : les fichiers se téléchargent et les envois se préparent dans Staffing.",
  };
}
