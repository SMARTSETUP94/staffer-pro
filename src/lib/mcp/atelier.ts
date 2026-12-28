import { ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { readTool, type McpAppContext } from "./policy";
import { confirmationSchema } from "./write-schemas";
import { dateSchema } from "./schemas";
import { fonctionAbsente, modeSchema, PAS_PRETE } from "./charge-affaires";
import { ecritureLot, type Preparation } from "./chef-projet";

/**
 * L'atelier par Claude : lire la journée, les pièces, la semaine, et enregistrer des gestes par aperçu puis confirmation.
 * Toutes les règles vivent en base (fonctions atelier_*, les mêmes que l'écran « Mon atelier ») : un chef ne coche que son métier,
 * seuls le bureau d'études et le chargé d'affaires commandent. L'aperçu joue les gestes à blanc ; la confirmation les rejoue à blanc
 * et refuse si le résultat a changé. Aucun prix, aucun taux, aucune raison d'absence.
 */
const uuid = z.string().uuid();
export const LECTURE_ATELIER_ATTENTE = "Mise à jour de Staffing en attente";
export const ATELIER_CHANGE = "Données changées : demander un nouvel aperçu et le montrer à l'utilisateur avant de confirmer.";
export const VUES_ATELIER = ["jour", "pieces", "matieres", "semaine", "libres", "machines", "bilan", "compte"] as const;
export const GESTES_ATELIER = [
  "travail", "retirer", "fini", "rouvrir", "bloque", "repondre", "manque", "commande", "recu", "matiere_annuler", "renfort", "renfort_regler", "lancer", "clore", "reprendre", "ranger", "note", "priorite", "periode",
  "pieces_du_devis", "controle", "reprise", "machine", "entretien", "prevenir", "temps",
] as const;
const metier = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(9)]).describe("1 menuiserie, 2 métallerie, 3 peinture, 4 numérique, 5 tapisserie, 9 impression UV");

export const atelierSchema = {
  vue: z.enum(VUES_ATELIER).describe("jour : chantiers, équipe, blocages, matières, machines ; pieces : les pièces d'un chantier (affaire_id) ; matieres ; semaine : qui est où et ce qui reste à faire (date = lundi) ; libres : qui peut venir (metier_id, date) ; machines : machines, tours de sécurité, accueils ; bilan : temps du devis et reprises ; compte : combien de choses pressent."),
  date: dateSchema.optional().describe("Par défaut aujourd'hui (heure de Paris)."), affaire_id: uuid.optional(), metier_id: metier.optional(),
};
/** Un seul objet pour tous les gestes : la base dit en clair ce qui manque ou ce qui n'est pas permis. */
export const gesteAtelierSchema = z.object({
  geste: z.enum(GESTES_ATELIER), affaire_id: uuid.nullish(), piece_id: uuid.nullish(), pieces: z.array(uuid).min(1).max(400).optional(), metier_id: metier.nullish(),
  id: uuid.nullish().describe("Signalement, matière, renfort ou machine visés."), personnes: z.array(z.object({ id: uuid, origine: z.enum(["employe", "dispos"]).default("employe") }).strict()).min(1).max(40).optional(),
  jours: z.union([z.array(dateSchema).min(1).max(70), z.number().int().min(1).max(60)]).nullish().describe("travail, retirer : la liste des dates ; prevenir (retard) : un nombre de jours."), remplacer: z.boolean().optional().describe("travail : remplace ce qui était prévu à l'atelier ces jours-là."),
  du: dateSchema.nullish(), au: dateSchema.nullish(), pour_le: dateSchema.nullish(), promis_le: dateSchema.nullish(), retour_le: dateSchema.nullish(), le: dateSchema.nullish(),
  texte: z.string().trim().max(1000).nullish(), quantite: z.string().trim().max(60).nullish(), fournisseur: z.string().trim().max(120).nullish(), place: z.string().trim().max(60).nullish(), zone: z.string().trim().max(60).nullish(),
  motif: z.string().trim().max(300).nullish().describe("bloque : plan_manquant_illisible, cote_a_verifier, matiere_manquante ou piece_a_refaire ; rouvrir : la raison, en clair."), etat: z.enum(["complet", "partiel", "abime", "marche", "surveiller", "arret"]).nullish(), statut: z.enum(["trouve", "annule"]).nullish(),
  quoi: z.enum(["retard", "question", "date"]).nullish(), decision: z.enum(["refaire", "reparer"]).nullish(), cause: z.enum(["casse", "plan", "debit", "matiere", "finition", "transport", "client", "autre"]).nullish(), heures: z.number().min(0).max(400).nullish(), avis: z.enum(["juste", "court", "long"]).nullish(),
  nombre: z.number().int().min(1).max(20).nullish(), bloque: z.boolean().optional(), valeur: z.boolean().optional(), annuler: z.boolean().optional(), genre: z.enum(["depart", "revue", "ronde"]).nullish(),
  points: z.array(z.object({ texte: z.string().min(1).max(160), etat: z.enum(["bon", "a_reprendre", "sans_objet"]), note: z.string().max(300).optional() }).strict()).min(1).max(40).optional().describe("controle : la réponse de la personne à chaque point, jamais devinée."),
}).strict();
export const atelierEnregistrerSchema = { mode: modeSchema, actions: z.array(gesteAtelierSchema).min(1).max(80), ...confirmationSchema } as const;

export function readAtelier(context: McpAppContext, args: Record<string, unknown>) {
  return readTool(context, "atelier", args, async () => {
    if (args["vue"] === "pieces" && !args["affaire_id"]) throw new ToolError("affaire_id obligatoire pour la vue « pieces ».");
    if (args["vue"] === "libres" && !args["metier_id"]) throw new ToolError("metier_id obligatoire pour la vue « libres ».");
    const rpc = context.db.rpc.bind(context.db) as unknown as (n: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
    const r = await rpc("mcp_atelier_lire", { _vue: args["vue"], _date: args["date"] ?? null, _affaire: args["affaire_id"] ?? null, _metier: args["metier_id"] ?? null });
    if (r.error) throw new ToolError(fonctionAbsente(r.error) ? LECTURE_ATELIER_ATTENTE : String(r.error.message ?? "Lecture de l'atelier indisponible").slice(0, 250));
    return { ...(r.data as Record<string, unknown>), rows: [] };
  });
}
/** Proposé seulement quand la base est prête (témoin lu à la connexion). Les droits fins sont contrôlés en base. */
export const atelierWriteEnabled = (c: McpAppContext) => c.atelierPret === true && c.caps.has("api.mcp.write");
const erreurBase = (e: { code?: string; message?: string }) => new ToolError(fonctionAbsente(e) ? PAS_PRETE : String(e.message ?? "Contrôle de l'atelier indisponible").slice(0, 250));

async function preparer(db: McpAppContext["db"], args: Record<string, unknown>): Promise<Preparation> {
  const payload = (empreinte: string) => ({ mode: "conversation", actions: args["actions"], empreinte }), rpc = db.rpc.bind(db) as unknown as (n: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
  if (typeof args["confirmation_id"] === "string") {
    // Confirmation : l'empreinte de l'aperçu est reprise telle quelle ; la base la recalcule et rejoue toutes les règles.
    const c = await db.from("mcp_write_confirmations").select("snapshot").eq("id", args["confirmation_id"]).maybeSingle();
    return { affaireId: null, snapshot: null, payload: payload(String(c.data?.snapshot ?? "")), vue: {} };
  }
  const r = await rpc("atelier_enregistrer", { _actions: args["actions"], _essai: true }); if (r.error) throw erreurBase(r.error);
  const e = await rpc("atelier_empreinte", { _actions: args["actions"] }); if (e.error) throw erreurBase(e.error);
  const d = r.data as { phrases: string[]; alertes: string[] };
  return { affaireId: null, snapshot: String(e.data), payload: payload(String(e.data)), vue: { gestes: d.phrases, alertes: d.alertes } };
}
export function runAtelier(context: McpAppContext, args: Record<string, unknown>) {
  return ecritureLot(context, "atelier_enregistrer", args, {
    permis: context.caps.has("api.mcp.write") && context.writeScopes?.has("api.mcp.write") === true, refus: "Écriture refusée : droit d'écriture du connecteur requis", temoin: "mcp_atelier_pret", change: ATELIER_CHANGE, preparer: () => preparer(context.db, args),
  });
}
