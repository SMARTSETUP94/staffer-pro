import { ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { readTool, type McpAppContext } from "./policy";
import { confirmationSchema } from "./write-schemas";
import { dateSchema } from "./schemas";
import { fonctionAbsente, modeSchema, PAS_PRETE } from "./charge-affaires";
import { ecritureLot, type Preparation } from "./chef-projet";
import { aujourdhuiParis } from "@/lib/bons-commande";

/**
 * Heures par Claude : lire ses heures et celles de son équipe, et les enregistrer par aperçu puis confirmation.
 * Toutes les règles vivent en base (fonctions heures_* de la migration 0201, les mêmes que les écrans) : qui valide quoi,
 * tout ou rien, mois arrêté. L'aperçu joue les gestes à blanc (_essai) ; l'empreinte des journées visées est rejouée à la
 * confirmation. Aucun taux, salaire ni coût. Ni motif ni mot dans le journal.
 */
const uuid = z.string().uuid();
export const LECTURE_HEURES_ATTENTE = "Mise à jour de Staffing en attente";
export const HEURES_CHANGEES =
  "Données changées : demander un nouvel aperçu et le montrer à l'utilisateur avant de confirmer.";
export const ETAPES_HEURES = [
  "Montage",
  "Démontage",
  "Rotation",
  "Permanence",
  "Finition",
  "Chargement",
  "Déchargement",
  "Traçage",
] as const;
export const CODES_HEURES = [
  "atelier",
  "bureau",
  "ecole",
  "conge",
  "maladie",
  "non_travaille",
] as const;
export const GENRES_RENFORT = ["road", "interim", "independant", "autre"] as const;
export const VUES_HEURES = [
  "moi",
  "jour",
  "semaine",
  "prochaine",
  "personnes",
  "chantiers",
  "compte",
  "affaire",
  "mois",
  "annee",
  "reglages",
  "oublis",
  "mes_oublis",
  "demarrage",
  "mon_planning",
] as const;
/** Vues lues par mcp_heures_suivi (sans numéro de téléphone ni matricule d'un collègue). */
const VUES_SUIVI: readonly string[] = ["oublis", "mes_oublis", "demarrage", "mon_planning"];
const quart = z
  .string()
  .regex(/^([01]\d|2[0-3]):(00|15|30|45)$/, "Heure au quart d'heure, format HH:MM");
const pause = z.number().int().min(0).max(300).multipleOf(15);
const lieu = z.enum(["atelier", "terrain", "bureau"]);
const motif = z.string().trim().min(1).max(300);

export const mesHeuresSchema = {
  du: dateSchema.optional().describe("Par défaut : lundi de la semaine en cours (heure de Paris)."),
  au: dateSchema.optional().describe("Par défaut : dimanche de la même semaine. 62 jours au plus."),
};

const champsLigne = {
  affaire_id: uuid
    .optional()
    .describe("Chantier signé (vue « chantiers » ou « jour »). Soit affaire_id, soit code."),
  code: z
    .enum(CODES_HEURES)
    .optional()
    .describe("Hors chantier. conge, maladie et non_travaille sans horaire."),
  debut: quart.optional(),
  fin: quart.optional(),
  pause: pause.optional().describe("Minutes."),
  lieu: lieu.optional(),
  etape: z.enum(ETAPES_HEURES).optional(),
};
const unSeulCible = (l: { affaire_id?: string; code?: string }) =>
  (l.affaire_id === undefined) !== (l.code === undefined);
const CIBLE = "Indiquer soit affaire_id, soit code";
export const ligneEnvoiSchema = z.object(champsLigne).strict().refine(unSeulCible, CIBLE);

export const gesteSchema = z.union([
  z.object({ type: z.literal("valider"), id: uuid }).strict(),
  z
    .object({
      type: z.literal("corriger"),
      id: uuid,
      debut: quart,
      fin: quart,
      pause,
      lieu: lieu.optional(),
      motif: motif.optional().describe("Obligatoire si la ligne était validée."),
    })
    .strict(),
  z.object({ type: z.literal("demander"), id: uuid, motif }).strict(),
  z
    .object({
      type: z.literal("retirer"),
      id: uuid,
      motif: motif.describe("Obligatoire, la personne le lit. La ligne reste en base."),
    })
    .strict(),
  z
    .object({
      type: z.literal("saisir"),
      employe_id: uuid,
      jour: dateSchema,
      ...champsLigne,
      repas_non_fourni: z.boolean().optional(),
    })
    .strict()
    .refine(unSeulCible, CIBLE),
  z
    .object({ type: z.literal("repas"), employe_id: uuid, jour: dateSchema, valeur: z.boolean() })
    .strict(),
  z
    .object({
      type: z.literal("demander_personne"),
      etape_id: uuid,
      jour: dateSchema,
      employe_id: uuid,
    })
    .strict(),
  z
    .object({
      type: z.literal("renfort"),
      jour: dateSchema,
      affaire_id: uuid,
      societe_id: uuid.optional().describe("Vue « jour », renforts.societes : à préférer au nom."),
      societe: z.string().trim().min(2).max(120).optional().describe("Société pas encore connue."),
      genre: z.enum(GENRES_RENFORT).describe("road, interim (agence), independant ou autre."),
      nombre: z.number().int().min(1).max(60),
      lieu: z.enum(["atelier", "terrain"]),
      metier_id: z
        .number()
        .int()
        .optional()
        .describe("Vue « jour », renforts.metiers. Sur place, machiniste par défaut."),
      debut: quart,
      fin: quart,
      pause,
      noms: z.string().trim().max(300).optional(),
      en_plus: z
        .boolean()
        .optional()
        .describe(
          "Société déjà notée sur ce chantier à ces heures : true seulement si la personne confirme que ce sont d'autres gens.",
        ),
    })
    .strict()
    .refine(
      (r) => (r.societe_id === undefined) !== (r.societe === undefined),
      "Indiquer soit societe_id, soit societe",
    )
    .describe(
      "Des personnes d'une autre société : roads, intérimaires, sous-traitants. Jamais quelqu'un qui a une fiche.",
    ),
  z
    .object({
      type: z.literal("renfort"),
      id: uuid,
      nombre: z.number().int().min(1).max(60).optional(),
      debut: quart.optional(),
      fin: quart.optional(),
      pause: pause.optional(),
      en_plus: z.boolean().optional(),
    })
    .strict()
    .describe("Changer des renforts déjà notés."),
  z.object({ type: z.literal("renfort_retirer"), id: uuid, motif }).strict(),
]);

export const heuresEquipeSchema = {
  vue: z
    .enum(VUES_HEURES)
    .describe(
      "moi : ma semaine ; jour / semaine : heures de mon équipe (date = jour ou lundi), et les renforts du jour ; prochaine : besoins et dispos ; personnes : pour ajouter quelqu'un ; chantiers : chercher un chantier ; compte : ce qui m'attend ; affaire : totaux par métier (affaire_id) ; mois et annee : RH et administrateurs ; reglages : chefs par défaut ; oublis : qui n'a rien envoyé dans la semaine de date (la RH voit tout le monde, un chef son équipe) ; mes_oublis : mes jours sans heures et mon lieu habituel ; demarrage : ce qui reste à régler (RH et administrateurs) ; mon_planning : où je vais, à quelle heure et avec qui, cette semaine et la suivante, lu dans les plannings de Staffing (sans date).",
    ),
  date: dateSchema.optional().describe("Par défaut aujourd'hui (heure de Paris)."),
  affaire_id: uuid.optional(),
  recherche: z
    .string()
    .trim()
    .max(60)
    .optional()
    .describe("Vue « chantiers » : numéro ou nom, 3 caractères au moins."),
};
export const heuresEquipeEnregistrerSchema = {
  mode: modeSchema,
  actions: z.array(gesteSchema).min(1).max(120),
  ...confirmationSchema,
} as const;
export const heuresMoiEnvoyerSchema = {
  mode: modeSchema,
  jour: dateSchema,
  lignes: z
    .array(ligneEnvoiSchema)
    .min(1)
    .max(6)
    .describe("La journée entière : elle remplace ce qui n'est pas encore validé."),
  repas_non_fourni: z.boolean().optional(),
  mot: z.string().trim().max(300).optional().describe("Un mot pour le chef."),
  ...confirmationSchema,
} as const;

const jour = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
/** Semaine en cours (lundi → dimanche) par défaut ; 62 jours au plus. */
export function periodeHeures(args: { du?: string; au?: string }, aujourdhui = aujourdhuiParis()) {
  const lundi = jour(aujourdhui, -((new Date(`${aujourdhui}T00:00:00Z`).getUTCDay() + 6) % 7));
  const du = args.du ?? (args.au ? jour(args.au, -6) : lundi);
  const au = args.au ?? jour(du, 6);
  if (au < du || Date.parse(au) - Date.parse(du) > 61 * 86_400_000)
    throw new ToolError("Période invalide : « au » après « du », 62 jours au plus.");
  return { du, au };
}

export function readMesHeures(context: McpAppContext, args: Record<string, unknown>) {
  return readTool(context, "mes_heures", args, async () => {
    const { du, au } = periodeHeures(args as { du?: string; au?: string });
    const r = await (context.db as any).rpc("mcp_mes_heures", { _du: du, _au: au });
    if (r.error)
      throw new ToolError(
        fonctionAbsente(r.error) ? LECTURE_HEURES_ATTENTE : "Lecture des heures indisponible",
      );
    return { du, au, ...(r.data as { rows: unknown[] }) };
  });
}

/** Lecture unique, rendue telle quelle ; les refus viennent de la base et leur message est rendu. */
export function readHeuresEquipe(context: McpAppContext, args: Record<string, any>) {
  return readTool(context, "heures_equipe", args, async () => {
    if (args["vue"] === "affaire" && !args["affaire_id"])
      throw new ToolError("affaire_id obligatoire pour la vue « affaire ».");
    const db = context.db as any;
    const r = VUES_SUIVI.includes(args["vue"])
      ? await db.rpc("mcp_heures_suivi", { _vue: args["vue"], _date: args["date"] ?? null })
      : await db.rpc("mcp_heures_lire", {
          _vue: args["vue"],
          _date: args["date"] ?? null,
          _affaire: args["affaire_id"] ?? null,
          _recherche: args["recherche"] ?? null,
        });
    if (r.error)
      throw new ToolError(
        fonctionAbsente(r.error)
          ? LECTURE_HEURES_ATTENTE
          : String(r.error.message ?? "Lecture des heures indisponible").slice(0, 250),
      );
    return { ...(r.data as Record<string, unknown>), rows: [] };
  });
}

/** Proposés seulement quand la base est prête (témoin lu à la connexion). Les droits fins sont contrôlés en base. */
export const heuresWriteEnabled = (c: McpAppContext) =>
  c.heuresPretes === true && c.caps.has("api.mcp.write");

type NomEcriture = "heures_equipe_enregistrer" | "heures_moi_envoyer";
const erreurBase = (e: { code?: string; message?: string }) =>
  new ToolError(
    fonctionAbsente(e)
      ? PAS_PRETE
      : String(e.message ?? "Contrôle des heures indisponible").slice(0, 250),
  );

async function preparer(
  db: any,
  name: NomEcriture,
  args: Record<string, any>,
): Promise<Preparation> {
  const demande: Record<string, unknown> =
    name === "heures_equipe_enregistrer"
      ? { actions: args["actions"] }
      : {
          jour: args["jour"],
          lignes: args["lignes"],
          repas_non_fourni: args["repas_non_fourni"] === true,
          ...(args["mot"] ? { mot: args["mot"] } : {}),
        };
  const payload = (empreinte: string) => ({ mode: "conversation", ...demande, empreinte });
  if (typeof args["confirmation_id"] === "string") {
    // Confirmation : l'empreinte de l'aperçu est reprise telle quelle ; la base la recalcule et rejoue toutes les règles.
    const c = await db
      .from("mcp_write_confirmations")
      .select("snapshot")
      .eq("id", args["confirmation_id"])
      .maybeSingle();
    return {
      affaireId: null,
      snapshot: null,
      payload: payload(String(c.data?.snapshot ?? "")),
      vue: {},
    };
  }
  const e = await db.rpc("heures_equipe_empreinte", {
    _actions: name === "heures_equipe_enregistrer" ? args["actions"] : [{ jour: args["jour"] }],
  });
  if (e.error) throw erreurBase(e.error);
  const r =
    name === "heures_equipe_enregistrer"
      ? await db.rpc("heures_equipe_enregistrer", { _actions: args["actions"], _essai: true })
      : await db.rpc("heures_moi_envoyer", {
          _jour: args["jour"],
          _lignes: args["lignes"],
          _repas: args["repas_non_fourni"] === true,
          _mot: args["mot"] ?? null,
          _essai: true,
        });
  if (r.error) throw erreurBase(r.error);
  const d = r.data as Record<string, unknown>;
  const vue =
    name === "heures_equipe_enregistrer"
      ? {
          gestes: d["phrases"],
          validees: d["validees"],
          corrigees: d["corrigees"],
          demandees: d["demandees"],
          saisies: d["saisies"],
          retirees: d["retirees"],
          repas: d["repas"],
          equipe: d["equipe"],
          renforts: d["renforts"],
        }
      : { jour: args["jour"], semaine: d["semaine"] };
  return { affaireId: null, snapshot: String(e.data), payload: payload(String(e.data)), vue };
}

export function runHeures(context: McpAppContext, name: NomEcriture, args: Record<string, any>) {
  return ecritureLot(context, name, args, {
    permis: context.caps.has("api.mcp.write") && context.writeScopes?.has("api.mcp.write") === true,
    refus: "Écriture refusée : droit d'écriture du connecteur requis",
    temoin: "mcp_heures_equipe_prete",
    change: HEURES_CHANGEES,
    preparer: () => preparer(context.db as any, name, args),
  });
}
