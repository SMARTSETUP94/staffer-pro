import { ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { compactResult, type McpAppContext } from "./policy";
import { argumentsHash } from "./write-policy";
import { confirmationSchema } from "./write-schemas";
import { causeJournal } from "./fichiers";
import { documentsWriteEnabled, snapshotAffaire } from "./ecritures-complementaires";
import { FICHE_POIDS_MAX, ficheMontageSchema, type FicheMontage } from "@/lib/fabrication/fiche-montage";
import { ficheDebitSchema, type FicheDebit } from "@/lib/fabrication/fiche-debit";
import { ecrireReference, ficheFinitionSchema, nomTeinte, type FicheFinition } from "@/lib/fabrication/fiche-finition";

/**
 * Fiches pour la tablette d'atelier : le montage d'une pièce (Réunir, Monter, Guide), sa finition (Teintes, Où peindre), et le plan
 * de débit du chantier entier (Plan de débit, Matière). Préparées par le Plateau de la Ville Set Up,
 * contrôlée ici par le schéma que la tablette relit, rangée par aperçu puis confirmation. Ni prix, ni heure, ni lien.
 */
const uuid = z.string().uuid();
const NOM = "fabrication_fiche_rattacher";
const CHANGEE = "La fiche de cette pièce a changé depuis l'aperçu : demander un nouvel aperçu et le montrer à l'utilisateur avant de confirmer.";
export const fabricationFicheSchema = {
  affaire_id: uuid,
  piece_id: uuid.nullable().describe("Pièce visée (id donné par fabrication_pieces) ; null seulement pour genre « debit », qui vaut pour le chantier entier."),
  genre: z.enum(["montage", "debit", "finition"]).default("montage").describe("montage ou finition d'une pièce ; debit : plan de débit du chantier, chaque objet relié à sa pièce."),
  contenu: z.record(z.string(), z.unknown()).nullable().describe("Fiche préparée par le Plateau de la Ville Set Up, telle quelle (300 Ko au plus) ; null pour retirer la fiche. Ne jamais l'écrire ni la modifier."),
  ...confirmationSchema,
};
const ficheActuelleSchema = z.object({ fiche_id: uuid, piece_id: uuid.nullable(), genre: z.string(), cree_le: z.string(), coches: z.number() });
type FicheActuelle = z.infer<typeof ficheActuelleSchema>;
/** Code rendu par l'API de la base quand une fonction n'existe pas encore. */
const FONCTION_ABSENTE = "PGRST202";

/** L'outil n'est proposé que si la base est prête ; mêmes droits que le rattachement d'un plan. */
export const ficheWriteEnabled = (c: McpAppContext) => c.fichesPretes === true && documentsWriteEnabled(c);

export type Fiche = FicheMontage | FicheDebit | FicheFinition;
type Genre = Fiche["genre"];
const SCHEMAS = { montage: ficheMontageSchema, debit: ficheDebitSchema, finition: ficheFinitionSchema } as const;
const RETRAIT: Record<Genre, string> = {
  montage: "La tablette ne montrera plus Réunir, Monter et Guide pour cette pièce.",
  debit: "La tablette ne montrera plus le plan de débit de ce chantier. Les panneaux déjà découpés restent notés.",
  finition: "La tablette ne montrera plus Teintes et Où peindre pour cette pièce.",
};
const REMPLACEE: Record<Genre, string> = {
  montage: "Elle sera retirée, pas effacée ; ses lignes cochées repartent de zéro. À dire à l'utilisateur.",
  debit: "Il sera retiré, pas effacé ; un panneau identique garde ce qui est déjà découpé, un panneau qui a changé repart de zéro. À dire à l'utilisateur.",
  finition: "Elle sera retirée, pas effacée ; ses étapes cochées repartent de zéro. À dire à l'utilisateur.",
};
const resumeDebit = (f: FicheDebit) => ({
  panneaux: f.lots.reduce((n, l) => n + l.pan.reduce((m, p) => m + p.n, 0), 0), panneaux_differents: f.lots.reduce((n, l) => n + l.pan.length, 0),
  matieres: f.lots.map(l => `${f.matieres[l.k]?.n ?? l.k}${l.e > 0 ? ` ${l.e} mm` : ""} : ${l.pan.reduce((m, p) => m + p.n, 0)}`),
  objets_relies: Object.values(f.objets).filter(o => o.piece).length, objets_sans_piece: Object.values(f.objets).filter(o => !o.piece).map(o => o.nom).slice(0, 20),
});
const resumeFinition = (f: FicheFinition) => ({
  objet: f.objet.nom, exemplaires: f.objet.q, pieces_a_peindre: f.pieces.filter(p => p.faces > 0 && p.t !== null && f.teintes[p.t]?.peinture).reduce((n, p) => n + p.q, 0),
  teintes: f.teintes.map(t => ({ teinte: nomTeinte(t), finition: t.finition, m2: t.m2, reference: t.reference ? ecrireReference(t.reference) : null })),
});
/** Ce que l'aperçu dit d'une fiche : de quoi la reconnaître, sans la recopier. */
export function resumeFiche(f: Fiche) {
  if (f.genre === "debit") return resumeDebit(f);
  if (f.genre === "finition") return resumeFinition(f);
  const enModules = f.modules.some(m => m.nom !== "");
  return { objet: f.objet.nom, exemplaires: f.objet.q, pieces_differentes: f.reunir.pieces.length, pieces_en_tout: f.reunir.pieces.reduce((n, p) => n + p.q, 0),
    modules: enModules ? f.modules.reduce((n, m) => n + m.q, 0) : null, etapes: f.modules.reduce((n, m) => n + m.S.length, 0),
    fixation: f.fixation ? f.fixation.nom : null, jonctions_sans_fixation: f.achoisir, avis: f.reunir.avis };
}
/** Contrôle une fiche reçue : poids, puis schéma. Le refus dit où. */
export function controlerFiche(contenu: unknown, genre: Genre = "montage"): Fiche {
  if (new TextEncoder().encode(JSON.stringify(contenu)).byteLength > FICHE_POIDS_MAX) throw new ToolError(`Fiche trop lourde : ${FICHE_POIDS_MAX / 1000} Ko au plus`);
  const lue = SCHEMAS[genre].safeParse(contenu);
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
/** Genres ouverts en base : « debit » et « finition » seulement si leur proposition est appliquée. */
async function genreOuvert(db: McpAppContext["db"], genre: Genre): Promise<boolean> {
  if (genre === "montage") return true;
  const { data, error } = await (db.rpc as any)("mcp_fiches_atelier_genres");
  return !error && Array.isArray(data) && data.includes(genre);
}
/** Un plan de débit relie ses objets à des pièces : toutes de ce chantier, jamais un groupe. Le refus nomme l'objet. */
async function controlerPieces(db: any, affaireId: string, f: FicheDebit) {
  const ids = [...new Set(Object.values(f.objets).flatMap(o => (o.piece ? [o.piece] : [])))];
  if (!ids.length) return;
  const { data, error } = await db.from("fabrication_pieces").select("id,est_groupe").eq("affaire_id", affaireId).is("supprime_le", null).in("id", ids);
  if (error) throw new ToolError("Lecture des pièces indisponible");
  const bonnes = new Set((data as { id: string; est_groupe: boolean }[]).filter(p => !p.est_groupe).map(p => p.id));
  const mal = Object.values(f.objets).find(o => o.piece && !bonnes.has(o.piece));
  if (mal) throw new ToolError(`« ${mal.nom} » est relié à une pièce absente de ce chantier, supprimée, ou à un groupe`.slice(0, 250));
}
/** Panneaux déjà découpés que le plan proposé ne reprend pas : à dire avant de confirmer. */
async function panneauxPerdus(db: McpAppContext["db"], affaireId: string, f: FicheDebit): Promise<number> {
  const { data, error } = await (db.rpc as any)("fabrication_panneaux_decoupes", { _affaire: affaireId });
  if (error) throw new ToolError("Lecture des panneaux déjà découpés indisponible");
  const repris = new Set(f.lots.flatMap(l => l.pan.map(p => p.cle)));
  return Object.keys(z.record(z.string(), z.number()).parse(data)).filter(c => !repris.has(c)).length;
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
    const genre: Genre = args.genre === "debit" || args.genre === "finition" ? args.genre : "montage";
    const affaireId = String(args.affaire_id), pieceId = args.piece_id === null || args.piece_id === undefined ? null : String(args.piece_id);
    if (genre === "debit" && pieceId) throw new ToolError("Un plan de débit vaut pour le chantier entier : piece_id doit être null");
    if (genre !== "debit" && !pieceId) throw new ToolError("piece_id est requis : cette fiche se rattache à une pièce");
    if (!(await genreOuvert(context.db, genre))) throw new ToolError("Plan de débit et finition : la base n'est pas encore prête");
    etape = "contrôle de la fiche"; const fiche = args.contenu === null ? null : controlerFiche(args.contenu, genre);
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
    let piece: { id: string; code: string | null; nom: string; est_groupe: boolean } | null = null;
    if (pieceId) {
      etape = "lecture de la pièce";
      const p = await db.from("fabrication_pieces").select("id,code,nom,est_groupe").eq("id", pieceId).eq("affaire_id", affaireId).is("supprime_le", null).maybeSingle();
      if (p.error || !p.data) throw new ToolError("Pièce absente de ce chantier ou supprimée");
      piece = p.data as { id: string; code: string | null; nom: string; est_groupe: boolean };
      if (piece.est_groupe) throw new ToolError("Une fiche se rattache à une pièce, pas à un groupe");
    }
    if (fiche?.genre === "debit") { etape = "lecture des pièces reliées"; await controlerPieces(db, affaireId, fiche); }
    etape = "lecture de la fiche actuelle";
    const actuelle = (await fichesActives(context.db, affaireId) ?? []).find(f => f.piece_id === pieceId && f.genre === genre) ?? null;
    if (!fiche && !actuelle) throw new ToolError(genre === "debit" ? "Aucun plan de débit à retirer sur ce chantier" : "Aucune fiche à retirer sur cette pièce");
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
    etape = "panneaux déjà découpés"; const perdus = actuelle && fiche?.genre === "debit" ? await panneauxPerdus(context.db, affaireId, fiche) : null;
    etape = "aperçu";
    const { data, error } = await db.rpc("mcp_write_preview", { _tool: NOM, _arguments_hash: hash, _payload: payload, _affaire_id: affaireId, _etape_id: null, _snapshot: aff.updated_at, _diff: diff });
    if (error) throw new ToolError(`Aperçu refusé : ${error.message}`.slice(0, 250));
    return compactResult({ statut: "preview", affaire: { id: aff.id, numero: aff.numero, nom: aff.nom }, piece: piece ? { id: piece.id, code: piece.code, nom: piece.nom } : null, genre,
      ...(fiche ? { fiche: resumeFiche(fiche) } : { retrait: RETRAIT[genre] }),
      fiche_actuelle: actuelle ? { deposee_le: actuelle.cree_le, lignes_cochees: actuelle.coches, ...(perdus === null ? {} : { panneaux_decoupes_perdus: perdus }), consigne: REMPLACEE[genre] } : null,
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
