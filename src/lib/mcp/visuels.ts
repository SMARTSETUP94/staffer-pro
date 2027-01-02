/**
 * Les visuels attendus par le connecteur : lire la liste d'un chantier (ou ce qui manque partout), ajouter ou modifier des
 * lignes après aperçu et accord. Jamais « Bon à imprimer », jamais de suppression, ni lien ni chemin de fichier.
 */
import { ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { compactResult, type McpAppContext } from "./policy";
import { documentsWriteEnabled, snapshotAffaire } from "./ecritures-complementaires";
import { confirmationSchema } from "./write-schemas";
import { argumentsHash } from "./write-policy";
import { causeJournal } from "./fichiers";
import { aujourdhuiParis, champsVisuel, lesSchema, listeSchema, phraseManques, visuelSchema, type Visuel } from "@/lib/visuels/regles";

const NOM = "visuels_enregistrer";
const uuid = z.string().uuid();

export const visuelsLectureEnabled = (c: McpAppContext) => c.visuelsPrets === true && c.caps.has("section.affaires");
export const visuelsEcritureEnabled = (c: McpAppContext) => c.visuelsPrets === true && documentsWriteEnabled(c);

export const visuelsLireSchema = {
  affaire_id: uuid.optional().describe("Chantier visé. Sans affaire_id ni numero : ce qui manque dans tous les chantiers montés dans les trois prochaines semaines."),
  numero: z.string().regex(/^\d{4,5}$/).optional().describe("Numéro du chantier (4 ou 5 chiffres), à la place d'affaire_id."),
};

/** Une ligne telle qu'elle sort du connecteur : des champs choisis un par un. */
const ligneMcp = (v: Visuel) => ({
  id: v.id, version: v.version, nom: v.nom, largeur_mm: v.largeur_mm, hauteur_mm: v.hauteur_mm, exemplaires: v.exemplaires, matiere: v.matiere, finition: v.finition,
  piece: v.piece_id ? { id: v.piece_id, code: v.piece_code, nom: v.piece_nom } : null, attendu_le: v.attendu_le, imprimeur: v.imprimeur, imprimeur_nom: v.imprimeur_nom,
  promis_le: v.promis_le, mot: v.mot, les: v.les, format_a_verifier: v.a_verifier, etat: v.etat, imprimes: v.imprimes, fichier: v.fichier?.nom ?? null,
  controle: v.controle ? { niveau: v.controle.niveau, phrases: v.controle.phrases } : null, alerte: v.alerte,
  jalons: Object.fromEntries(Object.entries(v.jalons).map(([k, j]) => [k, { par: j!.par, le: j!.le }])),
});

export async function lireVisuelsMcp(ctx: McpAppContext, args: Record<string, any>) {
  if (!ctx.visuelsPrets) throw new ToolError("Les visuels ne sont pas encore en place");
  if (args.affaire_id && args.numero) throw new ToolError("Renseignez affaire_id ou numero, pas les deux.");
  const db = ctx.db as any, auj = aujourdhuiParis();
  if (!args.affaire_id && !args.numero) {
    const r = await db.rpc("visuels_manquants", { _jours: 21 });
    if (r.error) throw new ToolError("Lecture des visuels indisponible");
    const chantiers = z.array(z.object({ affaire: listeSchema.shape.affaire, lignes: z.array(visuelSchema) })).parse(r.data);
    return { periode_jours: 21, rows: chantiers.map((c) => ({ affaire: c.affaire, resume: phraseManques(c.lignes, c.affaire.date_montage, auj), lignes: c.lignes.map(ligneMcp) })) };
  }
  let id = args.affaire_id as string | undefined;
  if (!id) {
    const a = await db.from("affaires").select("id").eq("numero", args.numero).is("archived_at", null).maybeSingle();
    if (a.error || !a.data) throw new ToolError("Affaire introuvable ou accès refusé");
    id = a.data.id as string;
  }
  const r = await db.rpc("visuels_lire", { _affaire: id });
  if (r.error) throw new ToolError(r.error.code === "42501" ? "Fabrication : lecture refusée pour ce chantier" : "Lecture des visuels indisponible");
  const liste = listeSchema.parse(r.data);
  return { affaire: liste.affaire, resume: phraseManques(liste.lignes, liste.affaire.date_montage, auj), rows: liste.lignes.map(ligneMcp) };
}

const ligneEcriture = z.object({
  id: uuid.optional().describe("Ligne à modifier (lue par visuels_lire). Absent : nouvelle ligne."),
  version: z.number().int().min(1).optional().describe("Version lue de la ligne, obligatoire avec id."),
  ...champsVisuel,
  document_id: uuid.optional().describe("Document du chantier à relier comme fichier reçu (documents_affaire)."),
  imprimes: z.number().int().min(0).max(999).optional().describe("Nombre d'exemplaires imprimés, pour un visuel déjà « Bon à imprimer »."),
  geste: z.enum(["pose", "retour"]).optional().describe("pose : marquer posé. retour : revenir d'un pas."),
  mot_retour: z.string().trim().max(500).optional(),
  les: lesSchema.nullable().optional().describe("Réglage des lés (bobine et recouvrement en mm, sens vertical ou horizontal) ; null les retire."),
}).strict().refine((l) => (l.id ? l.version !== undefined : Boolean(l.nom)), "Nouvelle ligne : nom obligatoire. Modification : id et version.");

export const visuelsEnregistrerSchema = {
  affaire_id: uuid,
  lignes: z.array(ligneEcriture).min(1).max(60).describe("1 à 60 lignes. Formats finis en millimètres. imprimeur : atelier, smart_sery ou autre (avec imprimeur_nom)."),
  ...confirmationSchema,
};

type Apercu = { nouveau: boolean; avant: unknown; apres: unknown };
const resume = (lignes: Apercu[]) => lignes.map((l) => ({
  nouveau: l.nouveau,
  avant: l.avant ? ligneMcp(visuelSchema.parse({ vignette: null, controle: null, ...(l.avant as object) })) : null,
  apres: ligneMcp(visuelSchema.parse({ vignette: null, controle: null, ...(l.apres as object) })),
}));

export async function runVisuelsEnregistrer(context: McpAppContext, args: Record<string, any>) {
  const db = context.db as any;
  let etape = "droits";
  try {
    if (!visuelsEcritureEnabled(context)) throw new ToolError("Écriture refusée : droit Affaires (périmètre global) requis");
    const affaireId = String(args.affaire_id), lignes = args.lignes;
    const hash = await argumentsHash({ affaire_id: affaireId, lignes });
    if (typeof args.confirmation_id === "string") {
      etape = "confirmation";
      const { data, error } = await db.rpc("mcp_visuels_confirmer", { _confirmation_id: args.confirmation_id, _arguments_hash: hash, _lignes: lignes });
      if (error) throw new ToolError(`Confirmation indisponible : ${error.message}`.slice(0, 250));
      const out = data as { statut: string; error?: string; idempotent?: boolean; lignes?: Apercu[] };
      if (out.error) return { ...compactResult({ statut: "refused", error: out.error }), isError: true };
      return compactResult({ statut: out.statut, idempotent: out.idempotent === true, lignes: resume(out.lignes ?? []) });
    }
    etape = "lecture de l'affaire";
    const aff = await snapshotAffaire(context, affaireId);
    etape = "aperçu";
    const { data, error } = await db.rpc("mcp_visuels_apercu", { _affaire: affaireId, _arguments_hash: hash, _lignes: lignes });
    if (error) throw new ToolError(`Aperçu refusé : ${error.message}`.slice(0, 250));
    const out = data as { confirmation_id: string; expires_at: string; lignes: Apercu[] };
    return compactResult({ statut: "preview", affaire: { id: aff.id, numero: aff.numero, nom: aff.nom }, lignes: resume(out.lignes),
      confirmation_id: out.confirmation_id, expires_at: out.expires_at,
      consigne: "Montrer cet aperçu à l'utilisateur et attendre son accord explicite, puis renvoyer les mêmes arguments avec confirmation_id sous 10 minutes." });
  } catch (error) {
    const cause = causeJournal(etape, error, {});
    if (!(error instanceof ToolError)) console.error(`[mcp ${NOM}] ${cause.etape} : ${cause.erreur_type} ${cause.erreur_message}`);
    const audit = await db.from("mcp_audit_log").insert({ user_id: context.userId, client_id: context.clientId, tool: NOM, statut: "refused", arguments: cause });
    if (audit.error) throw new ToolError("Journal indisponible : écriture interrompue");
    return { ...compactResult({ error: error instanceof ToolError ? error.message : `Erreur interne pendant l'étape « ${etape} »`, statut: "refused" }), isError: true };
  }
}
