/**
 * « Mon planning répond » par le connecteur, pour la personne connectée seulement : ce qui a bougé et ses demandes de
 * congé (lecture, sans rien noter comme vu), et préparer une demande après aperçu et accord. Accepter ou refuser se fait
 * dans Staffing.
 */
import { ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { compactResult, type McpAppContext } from "./policy";
import { confirmationSchema } from "./write-schemas";
import { argumentsHash } from "./write-policy";
import { causeJournal } from "./fichiers";
import { phraseBouge, phraseDemande, STATUT_DEMANDE, type Bouge, type Demande } from "@/lib/planning-repond";

const NOM = "conge_demander";
export const repondLectureEnabled = (c: McpAppContext) => c.repondPret === true && c.caps.has("heures.personnelles.saisir");
export const repondEcritureEnabled = (c: McpAppContext) => repondLectureEnabled(c) && c.repondEcrit === true;

const jour = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const monPlanningSchema = {};
export const congeDemanderSchema = {
  du: jour.describe("Premier jour demandé (AAAA-MM-JJ)."),
  au: jour.describe("Dernier jour demandé, égal à « du » pour un seul jour. 60 jours au plus."),
  type: z.enum(["conges", "rtt"]).describe("Congé ou RTT. Jamais un arrêt maladie : il se dit au chef et à la RH."),
  demi: z.enum(["AM", "PM"]).optional().describe("Matin ou après-midi, seulement pour un seul jour."),
  mot: z.string().max(200).optional().describe("Mot facultatif. Rien sur la santé."),
  ...confirmationSchema,
};

/** Des champs choisis un par un : ni identifiant technique, ni chemin. */
const demandeMcp = (d: Demande) => ({
  demande: phraseDemande(d),
  du: d.du,
  au: d.au,
  type: d.type,
  ...(d.demi ? { demi: d.demi } : {}),
  statut: STATUT_DEMANDE[d.statut],
  ...(d.mot ? { mot: d.mot } : {}),
  ...(d.reponse_mot ? { reponse: d.reponse_mot } : {}),
});

export async function lireMonPlanningMcp(ctx: McpAppContext) {
  if (!ctx.repondPret) throw new ToolError("« Mon planning répond » n'est pas encore en place");
  const { data, error } = await (ctx.db as any).rpc("mcp_repond_lire");
  if (error) throw new ToolError("Lecture de votre planning indisponible");
  const r = data as { acces: string; deja_ouvert?: boolean; changements?: Bouge[]; demandes?: Demande[] };
  if (r.acces !== "ouvert") throw new ToolError("Aucune fiche salarié n'est reliée à votre compte : voyez avec la RH.");
  const changements = (r.changements ?? []).map((b) => phraseBouge(b));
  return {
    rows: changements.map((p) => `${p.genre} : ${p.texte}`),
    demandes: (r.demandes ?? []).map(demandeMcp),
    ...(r.deja_ouvert ? {} : { a_savoir: "« Mon planning » n'a pas encore été ouvert : rien n'est comparé." }),
    consigne: "Lecture seule : « J'ai vu », répondre à une étape et retirer une demande se font dans Staffing.",
  };
}

export async function runCongeDemander(context: McpAppContext, args: Record<string, any>) {
  const db = context.db as any;
  let etape = "droits";
  try {
    if (!repondEcritureEnabled(context)) throw new ToolError("Écriture refusée par le connecteur");
    const demande = {
      du: String(args.du), au: String(args.au), type: String(args.type),
      ...(args.demi ? { demi: String(args.demi) } : {}), ...(args.mot ? { mot: String(args.mot) } : {}),
    };
    const hash = await argumentsHash(demande);
    if (typeof args.confirmation_id === "string") {
      etape = "confirmation";
      const { data, error } = await db.rpc("mcp_repond_confirmer", { _confirmation_id: args.confirmation_id, _arguments_hash: hash, _p: demande });
      if (error) throw new ToolError(`Confirmation indisponible : ${error.message}`.slice(0, 250));
      const out = data as { statut: string; error?: string; idempotent?: boolean; demandes?: Demande[] };
      if (out.error) return { ...compactResult({ statut: "refused", error: out.error }), isError: true };
      return compactResult({ statut: out.statut, idempotent: out.idempotent === true, demandes: (out.demandes ?? []).map(demandeMcp),
        consigne: "La demande attend la réponse de la RH : rien n'est encore dans les absences." });
    }
    etape = "aperçu";
    const { data, error } = await db.rpc("mcp_repond_apercu", { _arguments_hash: hash, _p: demande });
    if (error) throw new ToolError(`Aperçu refusé : ${error.message}`.slice(0, 250));
    const out = data as { confirmation_id: string; expires_at: string };
    return compactResult({ statut: "preview", demande: demandeMcp({ ...(demande as Pick<Demande, "du" | "au" | "type">), id: "", statut: "demandee" }),
      confirmation_id: out.confirmation_id, expires_at: out.expires_at,
      consigne: "Montrer cet aperçu à la personne et attendre son accord explicite, puis renvoyer les mêmes arguments avec confirmation_id sous 10 minutes." });
  } catch (error) {
    const cause = causeJournal(etape, error, {});
    if (!(error instanceof ToolError)) console.error(`[mcp ${NOM}] ${cause.etape} : ${cause.erreur_type} ${cause.erreur_message}`);
    const audit = await db.from("mcp_audit_log").insert({ user_id: context.userId, client_id: context.clientId, tool: NOM, statut: "refused", arguments: cause });
    if (audit.error) throw new ToolError("Journal indisponible : écriture interrompue");
    return { ...compactResult({ error: error instanceof ToolError ? error.message : `Erreur interne pendant l'étape « ${etape} »`, statut: "refused" }), isError: true };
  }
}
