import { ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { readTool, type McpAppContext } from "./policy";
import { confirmationSchema } from "./write-schemas";
import { dateSchema } from "./schemas";
import { fonctionAbsente, modeSchema, PAS_PRETE } from "./charge-affaires";
import { ecritureLot, type Preparation } from "./chef-projet";
import { aujourdhuiParis } from "@/lib/bons-commande";

/**
 * Lot « heures » : lire SES heures, et en enregistrer (les siennes, ou celles de son équipe) par aperçu puis confirmation.
 * Toutes les règles vivent en base (docs/propositions/mcp-heures-a-additif.sql), rejouées sous verrou à la confirmation.
 * Aucun taux, salaire ni coût. Les commentaires d'heures ne vont jamais dans le journal.
 */
const uuid = z.string().uuid();
export const LECTURE_HEURES_ATTENTE = "Mise à jour de Staffing en attente";
export const HEURES_CHANGEES = "Données changées : demander un nouvel aperçu et le montrer à l'utilisateur avant de confirmer.";
export const ETAPES_HEURES = ["Montage", "Démontage", "Rotation", "Permanence", "Finition", "Chargement", "Déchargement", "Traçage"] as const;
const heure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure au format HH:MM");

export const ligneHeuresSchema = z.object({
  employe_id: uuid.optional().describe("Absent : moi (le compte connecté)."),
  affaire_id: uuid.describe("Affaire signée (rechercher_affaires, ou jours_prevus de mes_heures)."),
  date: dateSchema,
  heures: z.number().min(0.25).max(24).multipleOf(0.25).describe("De 0,25 à 24, par quart d'heure."),
  heures_nuit: z.number().min(0).max(24).optional().describe("Dont heures de nuit."),
  heure_debut: heure.optional(), heure_fin: heure.optional(),
  pause_minutes: z.number().int().min(0).max(600).optional(),
  metier_id: z.number().int().positive().optional(),
  etape: z.enum(ETAPES_HEURES).optional(),
  commentaire: z.string().trim().min(1).max(300).optional(),
}).strict();

export const mesHeuresSchema = {
  du: dateSchema.optional().describe("Par défaut : lundi de la semaine en cours (heure de Paris)."),
  au: dateSchema.optional().describe("Par défaut : dimanche de la même semaine. 62 jours au plus."),
};
export const heuresEnregistrerSchema = {
  mode: modeSchema,
  statut: z.enum(["brouillon", "soumis", "valide"]).describe("Jamais « valide » pour ses propres heures."),
  remplacer: z.boolean().default(false).describe("Remplacer une ligne brouillon ou soumise déjà saisie. Une ligne validée ou rejetée n'est jamais touchée."),
  lignes: z.array(ligneHeuresSchema).min(1).max(60)
    .refine((l) => new Set(l.map((x) => `${x.employe_id ?? "moi"}|${x.date}|${x.affaire_id}`)).size === l.length, "Une seule ligne par personne, jour et affaire"),
  ...confirmationSchema,
} as const;

const jour = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
/** Semaine en cours (lundi → dimanche) par défaut ; 62 jours au plus. */
export function periodeHeures(args: { du?: string; au?: string }, aujourdhui = aujourdhuiParis()) {
  const lundi = jour(aujourdhui, -((new Date(`${aujourdhui}T00:00:00Z`).getUTCDay() + 6) % 7));
  const du = args.du ?? (args.au ? jour(args.au, -6) : lundi);
  const au = args.au ?? jour(du, 6);
  if (au < du || Date.parse(au) - Date.parse(du) > 61 * 86_400_000) throw new ToolError("Période invalide : « au » après « du », 62 jours au plus.");
  return { du, au };
}

export function readMesHeures(context: McpAppContext, args: Record<string, unknown>) {
  return readTool(context, "mes_heures", args, async () => {
    const { du, au } = periodeHeures(args as { du?: string; au?: string });
    const r = await (context.db as any).rpc("mcp_mes_heures", { _du: du, _au: au });
    if (r.error) throw new ToolError(fonctionAbsente(r.error) ? LECTURE_HEURES_ATTENTE : "Lecture des heures indisponible");
    return { du, au, ...(r.data as { rows: unknown[] }) };
  });
}

const droitHeures = (c: McpAppContext) => c.caps.has("heures.personnelles.saisir") || c.caps.has("heures.equipe.saisir");
/** Proposé seulement quand la base est prête (témoin lu à la connexion). Les droits fins sont contrôlés en base. */
export const heuresWriteEnabled = (c: McpAppContext) => c.heuresPretes === true && droitHeures(c);

type Analyse = {
  lignes: { personne: string; affaire: unknown; date: string; heures: number; metier: string | null; etat: string; raison: string | null; avant: unknown }[];
  totaux: unknown[]; a_ecrire: number; ignorees: number; avertissements: string[]; empreinte: string;
};

async function preparer(db: any, args: Record<string, any>): Promise<Preparation> {
  const demande = { statut: args["statut"], remplacer: args["remplacer"] === true, lignes: args["lignes"] };
  const payload = (empreinte: string) => ({ mode: "conversation", ...demande, empreinte });
  if (typeof args["confirmation_id"] === "string") {
    // Confirmation : l'empreinte de l'aperçu est reprise telle quelle ; la base la recalcule sous verrou et rejoue toutes les règles.
    const c = await db.from("mcp_write_confirmations").select("snapshot").eq("id", args["confirmation_id"]).maybeSingle();
    return { affaireId: null, snapshot: null, payload: payload(String(c.data?.snapshot ?? "")), vue: {} };
  }
  const r = await db.rpc("mcp_heures_analyser", { _p: demande });
  if (r.error) throw new ToolError(fonctionAbsente(r.error) ? PAS_PRETE : String(r.error.message ?? "Contrôle des heures indisponible").slice(0, 250));
  const d = r.data as Analyse;
  return { affaireId: null, snapshot: d.empreinte, payload: payload(d.empreinte), vue: {
    statut_demande: demande.statut,
    lignes: d.lignes.map((l) => ({ personne: l.personne, affaire: l.affaire, date: l.date, heures: l.heures, metier: l.metier, etat: l.etat, raison: l.raison, avant: l.avant })),
    totaux: d.totaux, a_ecrire: d.a_ecrire, ignorees: d.ignorees, avertissements: d.avertissements,
  } };
}

export function runHeures(context: McpAppContext, args: Record<string, any>) {
  return ecritureLot(context, "heures_enregistrer", args, {
    permis: context.caps.has("api.mcp.write") && context.writeScopes?.has("api.mcp.write") === true && droitHeures(context),
    refus: "Écriture refusée : droit de saisie des heures et droit d'écriture du connecteur requis",
    temoin: "mcp_heures_pretes", change: HEURES_CHANGEES,
    preparer: () => preparer(context.db as any, args),
  });
}
