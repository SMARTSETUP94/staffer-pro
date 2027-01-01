import { ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { compactResult, type McpAppContext } from "./policy";
import { argumentsHash } from "./write-policy";
import { confirmationSchema } from "./write-schemas";
import { causeJournal } from "./fichiers";
import { documentsWriteEnabled, snapshotAffaire } from "./ecritures-complementaires";
import { FICHE_POIDS_MAX, ficheMontageSchema, type FicheMontage } from "@/lib/fabrication/fiche-montage";

/**
 * Fiche de montage d'une pièce, pour la tablette d'atelier (Réunir, Monter, Guide). Préparée par le Plateau de la Ville Set Up,
 * contrôlée ici par le schéma que la tablette relit, rangée par aperçu puis confirmation. Ni prix, ni heure, ni lien.
 */
const uuid = z.string().uuid();
const NOM = "fabrication_fiche_rattacher";
const CHANGEE = "La fiche de cette pièce a changé depuis l'aperçu : demander un nouvel aperçu et le montrer à l'utilisateur avant de confirmer.";
export const fabricationFicheSchema = {
  affaire_id: uuid,
  piece_id: uuid.describe("Pièce visée (id donné par fabrication_pieces)."),
  genre: z.enum(["montage"]).default("montage"),
  contenu: z.record(z.string(), z.unknown()).nullable().describe("Fiche préparée par le Plateau de la Ville Set Up, telle quelle (300 Ko au plus) ; null pour retirer la fiche de la pièce. Ne jamais l'écrire ni la modifier."),
  ...confirmationSchema,
};
const ficheActuelleSchema = z.object({ fiche_id: uuid, piece_id: uuid.nullable(), genre: z.string(), cree_le: z.string(), coches: z.number() });
type FicheActuelle = z.infer<typeof ficheActuelleSchema>;
/** Code rendu par l'API de la base quand une fonction n'existe pas encore. */
const FONCTION_ABSENTE = "PGRST202";

/** L'outil n'est proposé que si la base est prête ; mêmes droits que le rattachement d'un plan. */
export const ficheWriteEnabled = (c: McpAppContext) => c.fichesPretes === true && documentsWriteEnabled(c);

/** Ce que l'aperçu dit d'une fiche : de quoi la reconnaître, sans la recopier. */
export function resumeFiche(f: FicheMontage) {
  const enModules = f.modules.some(m => m.nom !== "");
  return { objet: f.objet.nom, exemplaires: f.objet.q, pieces_differentes: f.reunir.pieces.length, pieces_en_tout: f.reunir.pieces.reduce((n, p) => n + p.q, 0),
    modules: enModules ? f.modules.reduce((n, m) => n + m.q, 0) : null, etapes: f.modules.reduce((n, m) => n + m.S.length, 0),
    fixation: f.fixation ? f.fixation.nom : null, jonctions_sans_fixation: f.achoisir, avis: f.reunir.avis };
}
/** Contrôle une fiche reçue : poids, puis schéma. Le refus dit où. */
export function controlerFiche(contenu: unknown): FicheMontage {
  if (JSON.stringify(contenu).length > FICHE_POIDS_MAX) throw new ToolError(`Fiche trop lourde : ${FICHE_POIDS_MAX / 1000} Ko au plus`);
  const lue = ficheMontageSchema.safeParse(contenu);
  if (lue.success) return lue.data;
  const i = lue.error.issues[0];
  throw new ToolError(`Fiche refusée${i?.path.length ? ` (${i.path.join(".")})` : ""} : ${i?.message ?? "format inattendu"}`.slice(0, 250));
}
/** Fiches actives d'un chantier ; null tant que la fonction manque en base. */
async function fichesActives(db: McpAppContext["db"], affaireId: string): Promise<FicheActuelle[] | null> {
  const { data, error } = await (db.rpc as any)("fabrication_fiches_lire", { _affaire: affaireId });
  if (error?.code === FONCTION_ABSENTE) return null;
  if (error) throw new ToolError("Lecture des fiches de montage indisponible");
  return z.array(ficheActuelleSchema).parse(data);
}
/** Pour `fabrication_pieces` : par pièce, sa fiche de montage (date, lignes cochées). null tant que la fonction manque : la réponse reste comme avant. */
export async function fichesParPiece(ctx: McpAppContext, affaireId: string) {
  const fiches = await fichesActives(ctx.db, affaireId);
  return fiches && new Map(fiches.filter(f => f.piece_id && f.genre === "montage").map(f => [f.piece_id as string, { deposee_le: f.cree_le, lignes_cochees: f.coches }]));
}

export async function runFabricationFiche(context: McpAppContext, args: Record<string, any>) {
  let etape = "droits"; const db = context.db as any;
  try {
    if (!ficheWriteEnabled(context)) throw new ToolError("Rattachement refusé : droit Affaires (périmètre global) requis");
    const fresh = await db.rpc("mcp_assert_write", { _tool: NOM });
    if (fresh.error) throw new ToolError("Écriture MCP refusée : droits ou connexion modifiés");
    const affaireId = String(args.affaire_id), pieceId = String(args.piece_id), genre = "montage" as const;
    etape = "contrôle de la fiche"; const fiche = args.contenu === null ? null : controlerFiche(args.contenu);
    etape = "lecture de l'affaire"; const aff = await snapshotAffaire(context, affaireId);
    etape = "droit fabrication";
    const droit = await db.rpc("mcp_fabrication_apercu_assert", { _affaire: affaireId });
    if (droit.error) throw new ToolError(droit.error.code === "42501" ? "Fabrication : modification refusée pour ce chantier" : `Contrôle des droits fabrication indisponible : ${droit.error.message}`.slice(0, 250));
    const hash = await argumentsHash({ affaire_id: affaireId, piece_id: pieceId, genre, contenu: fiche });
    let conf: { arguments_hash: string; executed_at: string | null; result: Record<string, unknown> | null } | null = null;
    if (typeof args.confirmation_id === "string") {
      // Confirmation déjà exécutée avec les mêmes arguments : même réponse, sans nouvelle écriture.
      etape = "lecture de la confirmation";
      const c = await db.from("mcp_write_confirmations").select("arguments_hash,executed_at,result").eq("id", args.confirmation_id).maybeSingle();
      conf = c.data ?? null;
      if (conf?.executed_at && conf.arguments_hash === hash) return compactResult({ ...(conf.result ?? {}), statut: "executed", idempotent: true });
    }
    etape = "lecture de la pièce";
    const p = await db.from("fabrication_pieces").select("id,code,nom,est_groupe").eq("id", pieceId).eq("affaire_id", affaireId).is("supprime_le", null).maybeSingle();
    if (p.error || !p.data) throw new ToolError("Pièce absente de ce chantier ou supprimée");
    const piece = p.data as { id: string; code: string | null; nom: string; est_groupe: boolean };
    if (piece.est_groupe) throw new ToolError("Une fiche se rattache à une pièce, pas à un groupe");
    etape = "lecture de la fiche actuelle";
    const actuelle = (await fichesActives(context.db, affaireId) ?? []).find(f => f.piece_id === pieceId && f.genre === genre) ?? null;
    if (!fiche && !actuelle) throw new ToolError("Aucune fiche à retirer sur cette pièce");
    // La fiche vue à l'aperçu fait partie de la charge confirmée : si elle a changé entre-temps, la confirmation est refusée.
    const payload = { piece_id: pieceId, genre, contenu: fiche, fiche_vue: actuelle?.fiche_id ?? null };
    const diff = { fiche: true };
    if (typeof args.confirmation_id === "string") {
      etape = "confirmation";
      const { data, error } = await db.rpc("mcp_execute_write_locked", { _confirmation_id: args.confirmation_id, _tool: NOM, _arguments_hash: hash, _payload: payload, _diff: diff });
      if (error) throw new ToolError(`Confirmation indisponible : ${error.message}`.slice(0, 250));
      const out = (data ?? {}) as Record<string, any>;
      if (out.error) {
        const changee = /a changé depuis l'aperçu/.test(String(out.error)) || (/Confirmation invalide/.test(String(out.error)) && conf?.arguments_hash === hash);
        return { ...compactResult({ ...out, error: changee ? CHANGEE : out.error }), isError: true };
      }
      return compactResult(out);
    }
    etape = "aperçu";
    const { data, error } = await db.rpc("mcp_write_preview", { _tool: NOM, _arguments_hash: hash, _payload: payload, _affaire_id: affaireId, _etape_id: null, _snapshot: aff.updated_at, _diff: diff });
    if (error) throw new ToolError(`Aperçu refusé : ${error.message}`.slice(0, 250));
    return compactResult({ statut: "preview", affaire: { id: aff.id, numero: aff.numero, nom: aff.nom }, piece: { id: piece.id, code: piece.code, nom: piece.nom }, genre,
      ...(fiche ? { fiche: resumeFiche(fiche) } : { retrait: "La tablette ne montrera plus Réunir, Monter et Guide pour cette pièce." }),
      fiche_actuelle: actuelle ? { deposee_le: actuelle.cree_le, lignes_cochees: actuelle.coches, consigne: "Elle sera retirée, pas effacée ; ses lignes cochées repartent de zéro. À dire à l'utilisateur." } : null,
      ...(data as object),
      consigne: "Montrer cet aperçu à l'utilisateur et attendre son accord explicite, puis renvoyer les mêmes arguments avec confirmation_id sous 10 minutes." });
  } catch (error) {
    const cause = causeJournal(etape, error, {});
    if (!(error instanceof ToolError)) console.error(`[mcp ${NOM}] ${cause.etape} : ${cause.erreur_type} ${cause.erreur_message}`);
    const audit = await db.from("mcp_audit_log").insert({ user_id: context.userId, client_id: context.clientId, tool: NOM, statut: "refused", arguments: cause });
    if (audit.error) throw new ToolError("Journal indisponible : écriture interrompue");
    return { ...compactResult({ error: error instanceof ToolError ? error.message : `Erreur interne pendant l'étape « ${etape} » (${cause.erreur_type})`, statut: "refused" }), isError: true };
  }
}
