import { ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { compactResult, type McpAppContext } from "./policy";
import { pageSchema } from "./schemas";
import { argumentsHash } from "./write-policy";
import { confirmationSchema } from "./write-schemas";
import { causeJournal, PHOTO_MIMES, sansSourceFichier, type Mime } from "./fichiers";
import { obtenirFichier } from "./devis";
import { documentsWriteEnabled, snapshotAffaire } from "./ecritures-complementaires";
import { ATELIER_METIERS, ajoutSchema, chantiersSchema, documentSchema, fabricationSchema, metierSchema, origineSchema, valeursPieceSchema } from "@/lib/fabrication/contracts";
import { chantierAVenir, checkFichier } from "@/lib/fabrication/helpers";
import { fichesParPiece } from "./fiche-atelier";

/**
 * Écran atelier pour le connecteur Claude : lecture des chantiers et des pièces (mêmes lecteurs que le bureau,
 * sous les droits de l'appelant), rattachement d'un plan à une pièce et modification d'une pièce, par aperçu puis confirmation.
 * Jamais de coût, d'heure ni de lien signé.
 */
const uuid = z.string().uuid();
const METIERS_TEXTE = "1 Menuiserie, 2 Métallerie, 3 Peinture, 4 Numérique, 5 Tapisserie, 9 Impression UV";
export const fabricationPiecesSchema = {
  affaire_id: uuid.optional().describe("Chantier visé ; sans affaire_id ni numero : liste des chantiers de l'écran atelier."),
  numero: z.string().regex(/^\d{4,5}$/).optional().describe("Numéro du chantier (4 ou 5 chiffres), à la place d'affaire_id."),
  metier: metierSchema.optional().describe(`Métier d'atelier : ${METIERS_TEXTE}. S'applique aux pièces d'un chantier.`),
  tout: z.boolean().default(false).describe("false (défaut) : seulement les pièces qui restent à faire ; true : toutes les pièces."),
  ...pageSchema,
};
export const USAGES_PLAN = ["plan", "3d", "photo", "document"] as const;
export const fabricationPlanSchema = {
  affaire_id: uuid,
  piece_id: uuid.nullable().default(null).describe("Pièce visée (id donné par fabrication_pieces) ; null pour rattacher au chantier entier."),
  usage: z.enum(USAGES_PLAN).default("plan"),
  document_id: uuid.optional().describe("Document déjà présent dans la boîte de l'affaire (documents_affaire)."),
  url: z.string().url().max(2000).optional().describe("Lien https de partage OneDrive / SharePoint, staffing.setup.paris ou stockage de l'application."),
  onedrive_chemin: z.string().min(1).max(400).optional().describe("Chemin relatif sous Staffing/ du OneDrive de smart@setup.paris, ex. 6094/plan_fond.pdf."),
  base64: z.string().min(8).optional().describe("Petit fichier JPG, PNG ou PDF en base64, avec nom_fichier ; à la confirmation, renvoyer fichier_ref à la place."),
  nom_fichier: z.string().trim().min(1).max(120).optional().describe("Nom du fichier avec son extension (obligatoire avec base64)."),
  fichier_ref: z.string().regex(/^[0-9a-f]{64}$/).optional().describe("Empreinte renvoyée par l'aperçu (10 minutes) : remplace le fichier à la confirmation."),
  ...confirmationSchema,
};

type Chantier = z.infer<typeof chantiersSchema>["lignes"][number];
type Fab = z.infer<typeof fabricationSchema>;
type Doc = z.infer<typeof documentSchema>;
type Origine = z.infer<typeof origineSchema>;
const nomMetier = (id: number) => ATELIER_METIERS.find(m => m.id === id)?.nom ?? "Métier";
const compteur = (metier_id: number, total: number, terminees: number) => ({ metier_id, nom: nomMetier(metier_id), total, terminees, a_faire: Math.max(0, total - terminees) });

/** Un chantier de l'écran atelier : compteurs en pièces, par métier. Aucun coût, aucune heure. */
export function chantierMcp(c: Chantier) {
  return { affaire_id: c.id, numero: c.numero, nom: c.nom, date_montage: c.date_montage, typologie: c.type, affiche: c.affiche,
    pieces_total: c.pieces, metiers: c.metiers.map(m => compteur(m.metier_id, m.total, m.terminees)) };
}
/**
 * Pièces d'un chantier comme sur la tablette (onglet « Tous ») : chaîne des métiers dans l'ordre de fabrication.
 * prete / attend_metier_ids suivent la règle de l'écran, pour le métier demandé, sinon pour le premier métier non terminé.
 */
export function piecesMcp(pieces: Fab["pieces"], etats: Fab["metiers"], origines: readonly Origine[], opts: { metier?: number | undefined; tout: boolean }) {
  const parPiece = new Map<string, Fab["metiers"]>();
  for (const e of etats) parPiece.set(e.piece_id, [...(parPiece.get(e.piece_id) ?? []), e]);
  const source = new Map(origines.map(o => [o.piece_id, o]));
  const out = [];
  for (const p of [...pieces].sort((a, b) => a.ordre - b.ordre || a.id.localeCompare(b.id))) {
    if (p.est_groupe) continue;
    const chaine = [...(parPiece.get(p.id) ?? [])].sort((a, b) => a.ordre - b.ordre || a.metier_id - b.metier_id);
    const i = opts.metier !== undefined ? chaine.findIndex(m => m.metier_id === opts.metier) : chaine.findIndex(m => m.statut === "a_faire");
    const vise = i >= 0 ? chaine[i] : undefined;
    if (opts.metier !== undefined && !vise) continue;
    if (!opts.tout && vise?.statut !== "a_faire") continue;
    const attend = vise?.statut === "a_faire" ? chaine.slice(0, i).filter(m => m.statut !== "termine").map(m => m.metier_id) : [];
    const o = source.get(p.id);
    out.push({ id: p.id, code: p.code, nom: p.nom, groupe_id: p.groupe_id, quantite: p.quantite, dimensions: p.dimensions, finition: p.finition,
      emplacement: p.emplacement, note_atelier: p.note_atelier, ordre: p.ordre,
      source: p.devis_ligne_id ? { devis_ligne_id: p.devis_ligne_id, devis_numero: o?.numero_devis ?? null, devis_statut: o?.statut_devis ?? null } : null,
      metiers: chaine.map(m => ({ metier_id: m.metier_id, nom: nomMetier(m.metier_id), statut: m.statut, par: m.par, termine_le: m.termine_le })),
      metier_reference: vise?.metier_id ?? null, prete: vise?.statut === "a_faire" && attend.length === 0, attend_metier_ids: attend });
  }
  return out;
}
/** Documents rattachés utiles aux pièces montrées : ceux du chantier entier, de la pièce ou de son groupe. Jamais de chemin ni de lien. */
export function documentsMcp(docs: readonly Doc[], pieces: readonly { id: string; groupe_id: string | null }[]) {
  const ids = new Set(pieces.flatMap(p => p.groupe_id ? [p.id, p.groupe_id] : [p.id]));
  return docs.filter(d => d.piece_id === null || ids.has(d.piece_id)).map(d => ({ document_id: d.document_id, filename: d.filename, mime_type: d.mime_type, usage: d.usage, piece_id: d.piece_id }));
}
function page<T>(rows: T[], args: Record<string, unknown>) {
  const debut = Number(args.cursor ?? 0), limite = Number(args.limit ?? 25);
  return { rows: rows.slice(debut, debut + limite), next_cursor: rows.length > debut + limite ? String(debut + limite) : null, total: rows.length };
}
const aujourdhuiParis = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export async function lireFabricationMcp(ctx: McpAppContext, args: Record<string, any>): Promise<{ rows: unknown[]; [key: string]: unknown }> {
  const rpc = async (name: string, a: Record<string, unknown>) => {
    const { data, error } = await (ctx.db.rpc as any)(name, a);
    if (error) throw new ToolError(error.code === "42501" ? "Fabrication : accès refusé pour ce chantier" : "Lecture fabrication indisponible");
    return data as unknown;
  };
  if (args.affaire_id && args.numero) throw new ToolError("Renseignez affaire_id ou numero, pas les deux.");
  if (!args.affaire_id && !args.numero) {
    // Même liste que « Écrans atelier » (filtre « à venir ») : tous les chantiers autorisés, puis la règle chantierAVenir.
    let total = 0; const lignes: Chantier[] = [];
    for (let debut = 0; debut === 0 || debut < total; debut += 200) {
      const p = chantiersSchema.parse(await rpc("fabrication_chantiers_lire", { _filtre: "tous", _debut: debut, _limite: 200 }));
      total = p.total; if (total > 10000) throw new ToolError("Plus de 10 000 chantiers : lecture refusée");
      lignes.push(...p.lignes);
    }
    const today = aujourdhuiParis();
    return page(lignes.filter(c => chantierAVenir(c, today)).map(chantierMcp), args);
  }
  let q = ctx.db.from("affaires").select("id,numero,nom,date_montage").is("archived_at", null);
  q = args.affaire_id ? q.eq("id", args.affaire_id) : q.eq("numero", args.numero);
  const aff = await q.limit(1).maybeSingle();
  if (aff.error || !aff.data) throw new ToolError("Affaire inaccessible ou introuvable");
  const affaire = aff.data as { id: string; numero: string | null; nom: string | null; date_montage: string | null };
  let fab = fabricationSchema.parse(await rpc("fabrication_lire", { _affaire: affaire.id, _debut: 0, _limite: 200 }));
  if (fab.total > 10000) throw new ToolError("Liste de fabrication trop longue : limite de lecture 10 000 lignes");
  for (let debut = 200; debut < fab.total; debut += 200) {
    const p = fabricationSchema.parse(await rpc("fabrication_lire", { _affaire: affaire.id, _debut: debut, _limite: 200 }));
    fab = { ...fab, pieces: [...fab.pieces, ...p.pieces], metiers: [...fab.metiers, ...p.metiers] };
  }
  const toutes = piecesMcp(fab.pieces, fab.metiers, [], { metier: args.metier, tout: args.tout === true });
  const vue = page(toutes, args);
  const ids = vue.rows.filter(p => p.source).map(p => p.id);
  const origines = ids.length ? z.array(origineSchema).parse(await rpc("fabrication_origines_lire", { _affaire: affaire.id, _pieces: ids })) : [];
  const parId = new Map(origines.map(o => [o.piece_id, o]));
  const rows = vue.rows.map(p => p.source ? { ...p, source: { ...p.source, devis_numero: parId.get(p.id)?.numero_devis ?? null, devis_statut: parId.get(p.id)?.statut_devis ?? null } } : p);
  const docPage = z.object({ total: z.number(), lignes: z.array(documentSchema) });
  let docs = docPage.parse(await rpc("fabrication_documents_lire", { _affaire: affaire.id, _piece: null, _debut: 0, _limite: 200 }));
  if (docs.total > 10000) throw new ToolError("Trop de documents de fabrication");
  for (let debut = 200; debut < docs.total; debut += 200) {
    const p = docPage.parse(await rpc("fabrication_documents_lire", { _affaire: affaire.id, _piece: null, _debut: debut, _limite: 200 }));
    docs = { ...docs, lignes: [...docs.lignes, ...p.lignes] };
  }
  const fiches = await fichesParPiece(ctx, affaire.id);
  return { affaire, filtre: { metier: args.metier ?? null, tout: args.tout === true },
    avancement: fab.avancement.map(a => compteur(a.metier_id, a.pieces_total, a.pieces_terminees)),
    ...vue, rows: fiches ? rows.map(p => ({ ...p, fiche_montage: fiches.get(p.id) ?? null })) : rows, documents: documentsMcp(docs.lignes, rows) };
}

/** Nom du fichier déposé : extension cohérente avec le contenu réel, mêmes contrôles que le dépôt du bureau (checkFichier). */
export function nomFichierPlan(nomFichier: string | undefined, nomSource: string | null, mime: Mime, taille: number, sha: string) {
  const ext = PHOTO_MIMES[mime];
  let nom = (nomFichier ?? nomSource ?? `plan-${sha.slice(0, 8)}`).trim().replace(/[\\/]/g, "_");
  if (!nom.includes(".")) nom = `${nom}.${ext}`;
  const recue = nom.split(".").at(-1)?.toLowerCase() ?? "";
  if (!(recue === ext || (ext === "jpg" && recue === "jpeg"))) throw new ToolError(`Le nom du fichier doit se terminer par .${ext} (contenu détecté : ${mime})`);
  if (nom.length > 120) nom = `${nom.slice(0, 119 - recue.length)}.${recue}`;
  try { checkFichier({ name: nom, size: taille, type: mime }); } catch (e) { throw new ToolError(e instanceof Error ? e.message : "Fichier refusé"); }
  return nom;
}
export const SOURCES_PLAN = ["document_id", "url", "onedrive_chemin", "base64", "fichier_ref"] as const;
/** Une seule source ; « base64 » devient la clé interne commune aux autres dépôts du connecteur. */
export function argumentsInternes(args: Record<string, any>) {
  const recues = SOURCES_PLAN.filter(k => args[k]);
  if (recues.length !== 1) throw new ToolError(`Fournir une seule source : document_id (boîte de l'affaire), url, onedrive_chemin, base64 + nom_fichier, ou fichier_ref à la confirmation${recues.length ? ` (reçu : ${recues.join(", ")})` : ""}`);
  if (args.base64 && !args.nom_fichier) throw new ToolError("nom_fichier est obligatoire avec base64");
  const { base64, ...reste } = args;
  return base64 ? { ...reste, fichier_base64: base64 } : reste;
}
export const fabricationWriteEnabled = (c: McpAppContext) => documentsWriteEnabled(c);

type Temp = { lireTemp: (userId: string, ref: string) => Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: Mime; source: string | null; nom: string | null }>;
  deposerTemp: (userId: string, bytes: Uint8Array<ArrayBuffer>, mime: Mime, fiche: { source: string | null; nom: string | null }) => Promise<string>;
  retirerTemp: (userId: string, ref: string, mime: Mime) => Promise<void>; purgerTemp: (userId: string) => Promise<void>;
  retirerDocumentOrphelin: (path: string) => Promise<boolean> };
const NOM = "fabrication_plan_rattacher";

export async function runFabricationPlan(context: McpAppContext, args: Record<string, any>, deps: { temp?: Temp | null } = {}) {
  let etape = "droits"; const mesure: Record<string, number | undefined> = { longueur_base64: typeof args.base64 === "string" ? args.base64.length : undefined };
  const temp: Temp | null = deps.temp !== undefined ? deps.temp : await import("./fichier-temp.server").catch(() => null);
  const db = context.db as any;
  try {
    if (!fabricationWriteEnabled(context)) throw new ToolError("Rattachement refusé : droit Affaires (périmètre global) requis");
    const fresh = await db.rpc("mcp_assert_write", { _tool: NOM });
    if (fresh.error) throw new ToolError("Écriture MCP refusée : droits ou connexion modifiés");
    const interne = argumentsInternes(args);
    const affaireId = String(args.affaire_id), pieceId = (args.piece_id ?? null) as string | null, usage = String(args.usage ?? "plan");
    etape = "lecture de l'affaire"; const aff = await snapshotAffaire(context, affaireId);
    etape = "droit fabrication";
    const droit = await db.rpc("mcp_fabrication_apercu_assert", { _affaire: affaireId });
    if (droit.error) throw new ToolError(droit.error.code === "42501" ? "Fabrication : modification refusée pour ce chantier" : `Contrôle des droits fabrication indisponible : ${droit.error.message}`.slice(0, 250));
    etape = "lecture de la pièce";
    let piece: { id: string; code: string | null; nom: string } | null = null;
    if (pieceId) {
      const p = await db.from("fabrication_pieces").select("id,code,nom").eq("id", pieceId).eq("affaire_id", affaireId).is("supprime_le", null).maybeSingle();
      if (p.error || !p.data) throw new ToolError("Pièce absente de ce chantier ou supprimée");
      piece = p.data;
    }
    let payload: Record<string, unknown>, hashArgs: Record<string, unknown>, filename: string, fichier: Record<string, unknown>;
    let depot: { path: string; bytes: Uint8Array<ArrayBuffer>; mime: Mime; sha: string; origine: string; nom: string | null; source: string | null } | null = null;
    let existant: { id: string; filename: string } | null = null;
    if (args.document_id) {
      etape = "lecture du document";
      const d = await db.from("affaire_documents").select("id,filename,mime_type,taille_bytes").eq("id", args.document_id).eq("affaire_id", affaireId).is("deleted_at", null).maybeSingle();
      if (d.error || !d.data) throw new ToolError("Document introuvable dans la boîte de cette affaire");
      filename = String(d.data.filename);
      payload = { piece_id: pieceId, usage, document_id: args.document_id };
      hashArgs = interne;
      fichier = { nom: filename, type: d.data.mime_type, taille_octets: d.data.taille_bytes, source: "document de l'affaire" };
    } else {
      etape = "contrôle du fichier"; if (temp) void temp.purgerTemp(context.userId);
      const f = await obtenirFichier(interne, { db, affaireId, userId: context.userId, temp: temp ? { lire: temp.lireTemp } : undefined }, { document: false });
      mesure.taille_octets = f.bytes.length;
      filename = nomFichierPlan(args.nom_fichier, f.nom, f.mime, f.bytes.length, f.sha);
      const path = `${affaireId}/mcp/${f.sha}.${PHOTO_MIMES[f.mime]}`;
      depot = { path, bytes: f.bytes, mime: f.mime, sha: f.sha, origine: f.origine, nom: f.nom, source: f.source };
      payload = { piece_id: pieceId, usage, storage_path: path, mime: f.mime, size_bytes: f.bytes.length, empreinte_sha256: f.sha, nom: filename, source: f.source };
      hashArgs = sansSourceFichier(interne, f.sha);
      const ex = await db.from("affaire_documents").select("id,filename").eq("affaire_id", affaireId).eq("empreinte_sha256", f.sha).is("deleted_at", null).limit(1);
      existant = ex.data?.[0] ?? null;
      if (existant) filename = String(existant.filename);
      fichier = { nom: filename, type: f.mime, taille_octets: f.bytes.length, source: f.source,
        ...(existant ? { deja_dans_les_documents: { document_id: existant.id, consigne: "Fichier identique déjà présent dans les documents du chantier : il sera rattaché sans nouvelle copie." } } : {}) };
    }
    etape = "recherche de doublon";
    const lies = await db.rpc("fabrication_documents_lire", { _affaire: affaireId, _piece: pieceId, _debut: 0, _limite: 200 });
    if (lies.error) throw new ToolError("Lecture des documents rattachés indisponible");
    const memeNom = (z.object({ lignes: z.array(documentSchema) }).parse(lies.data).lignes).find(d => d.piece_id === pieceId && d.filename.toLowerCase() === filename.toLowerCase());
    const vue = { affaire: { id: aff.id, numero: aff.numero, nom: aff.nom }, piece: piece ?? "chantier entier", fichier, usage,
      doublon: memeNom ? { document_id: memeNom.document_id, filename: memeNom.filename, usage: memeNom.usage, consigne: "Un fichier de même nom est déjà rattaché à cette cible : à signaler à l'utilisateur avant de confirmer." } : null };
    const hash = await argumentsHash(hashArgs);
    if (typeof args.confirmation_id === "string") {
      let depose = false;
      if (depot && !existant) {
        etape = "dépôt du fichier";
        const up = await db.storage.from("affaires-photos").upload(depot.path, depot.bytes, { contentType: depot.mime, upsert: false });
        if (up.error && !/exist|duplicate/i.test(up.error.message)) throw new ToolError(`Dépôt du fichier refusé : ${up.error.message}`.slice(0, 250));
        depose = !up.error;
      }
      etape = "confirmation";
      const { data, error } = await db.rpc("mcp_execute_write_locked", { _confirmation_id: args.confirmation_id, _tool: NOM, _arguments_hash: hash, _payload: payload, _diff: {} });
      if (error) throw new ToolError(`Confirmation indisponible : ${error.message}`.slice(0, 250));
      const out = (data ?? {}) as Record<string, any>;
      if (depot && depose && (out.error || out.document_deja_present)) await temp?.retirerDocumentOrphelin(depot.path);
      if (depot && !out.error && depot.origine === "temp" && temp) await temp.retirerTemp(context.userId, depot.sha, depot.mime);
      // Rattachement échoué après dépôt : le fichier reste dans les documents du chantier, et la réponse le dit.
      if (out.rattache === false) return { ...compactResult({ ...out, error: out.erreur_rattachement ?? "Fichier conservé dans les documents du chantier ; rattachement à refaire" }), isError: true };
      return { ...compactResult(out), ...(out.error ? { isError: true } : {}) };
    }
    let fichier_ref: string | undefined;
    if (depot && depot.origine === "direct" && temp) { etape = "zone temporaire"; fichier_ref = await temp.deposerTemp(context.userId, depot.bytes, depot.mime, { source: depot.source, nom: depot.nom }); }
    etape = "aperçu";
    const { data, error } = await db.rpc("mcp_write_preview", { _tool: NOM, _arguments_hash: hash, _payload: payload, _affaire_id: affaireId, _etape_id: null, _snapshot: aff.updated_at, _diff: {} });
    if (error) throw new ToolError(`Aperçu refusé : ${error.message}`.slice(0, 250));
    return compactResult({ statut: "preview", ...vue, ...(data as object),
      ...(fichier_ref ? { fichier_ref, consigne_fichier: "À la confirmation, remplacer la source du fichier par fichier_ref ; les autres arguments restent identiques." } : {}),
      consigne: "Montrer cet aperçu à l'utilisateur et attendre son accord explicite, puis renvoyer les mêmes arguments avec confirmation_id sous 10 minutes." });
  } catch (error) {
    const cause = causeJournal(etape, error, mesure);
    if (!(error instanceof ToolError)) console.error(`[mcp ${NOM}] ${cause.etape} : ${cause.erreur_type} ${cause.erreur_message}`);
    const audit = await db.from("mcp_audit_log").insert({ user_id: context.userId, client_id: context.clientId, tool: NOM, statut: "refused", arguments: cause });
    if (audit.error) throw new ToolError("Journal indisponible : écriture interrompue");
    return { ...compactResult({ error: error instanceof ToolError ? error.message : `Erreur interne pendant l'étape « ${etape} » (${cause.erreur_type})`, statut: "refused" }), isError: true };
  }
}

/** Champs d'une pièce que le connecteur peut modifier : sous-ensemble strict de ceux du bureau (ni nom, ni code, ni lien 3D). */
export const CHAMPS_PIECE_MCP = ["quantite", "dimensions", "finition", "emplacement", "note_atelier"] as const;
type ChampPiece = typeof CHAMPS_PIECE_MCP[number];
export const valeursPieceMcpSchema = valeursPieceSchema.pick({ quantite: true, dimensions: true, finition: true, emplacement: true, note_atelier: true }).strict()
  .refine(v => Object.keys(v).length > 0, "Au moins un champ à modifier : quantite, dimensions, finition, emplacement ou note_atelier");
export const fabricationPieceSchema = {
  affaire_id: uuid,
  piece_id: uuid.describe("Pièce visée (id donné par fabrication_pieces)."),
  valeurs: valeursPieceMcpSchema.describe("Champs à modifier, au moins un : quantite (nombre > 0), dimensions, finition, emplacement, note_atelier (texte, ou null pour vider)."),
  metiers: z.array(metierSchema).max(6).refine(m => new Set(m).size === m.length, "Métier en double").optional()
    .describe(`Facultatif : liste complète des métiers de la pièce après modification (${METIERS_TEXTE}). Omettre pour ne pas toucher aux métiers.`),
  ...confirmationSchema,
};
type PieceLue = { id: string; code: string | null; nom: string; quantite: number | string; dimensions: string | null; finition: string | null; emplacement: string | null;
  note_atelier: string | null; est_groupe: boolean; groupe_id: string | null; devis_ligne_id: string | null; version_liste: number };
type MetierLu = { metier_id: number; statut: string; actif: boolean; ordre: number };
const memeValeur = (champ: ChampPiece, avant: unknown, apres: unknown) => champ === "quantite" ? Number(avant) === Number(apres) : (avant ?? null) === (apres ?? null);
/**
 * Aperçu pur d'une modification de pièce : avant → après par champ envoyé, métiers ajoutés / retirés.
 * Refuse d'emblée ce que le bureau refuse : quantité liée au devis ou aux repères, métiers d'un groupe, retrait d'un métier déjà terminé.
 */
export function apercuPieceMcp(piece: PieceLue, etats: readonly MetierLu[], valeurs: Record<string, unknown>, metiers: readonly number[] | undefined) {
  const champs = CHAMPS_PIECE_MCP.filter(k => k in valeurs);
  if (!champs.length) throw new ToolError("Au moins un champ à modifier : quantite, dimensions, finition, emplacement ou note_atelier");
  if ("quantite" in valeurs && (piece.devis_ligne_id || piece.est_groupe || piece.groupe_id)) throw new ToolError("Quantité liée au devis ou aux repères : non modifiable ici");
  const modifications = champs.map(champ => ({ champ, avant: champ === "quantite" ? Number(piece.quantite) : piece[champ] ?? null, apres: valeurs[champ] ?? null,
    inchange: memeValeur(champ, piece[champ], valeurs[champ]) }));
  let vueMetiers: { avant: { metier_id: number; nom: string; statut: string }[]; apres: { metier_id: number; nom: string }[]; ajoutes: string[]; retires: string[] } | null = null;
  if (metiers !== undefined) {
    if (piece.est_groupe) throw new ToolError("Modifiez les métiers des repères, pas le groupe");
    const actifs = etats.filter(m => m.actif).sort((a, b) => a.ordre - b.ordre || a.metier_id - b.metier_id);
    const termines = etats.filter(m => m.statut === "termine" && !metiers.includes(m.metier_id));
    if (termines.length) throw new ToolError(`Métier déjà terminé : rouvrir avant de le retirer (${termines.map(m => nomMetier(m.metier_id)).join(", ")})`);
    const avant = new Set(actifs.map(m => m.metier_id));
    vueMetiers = { avant: actifs.map(m => ({ metier_id: m.metier_id, nom: nomMetier(m.metier_id), statut: m.statut })),
      apres: [...metiers].sort((a, b) => a - b).map(id => ({ metier_id: id, nom: nomMetier(id) })),
      ajoutes: metiers.filter(id => !avant.has(id)).map(nomMetier), retires: actifs.filter(m => !metiers.includes(m.metier_id)).map(m => nomMetier(m.metier_id)) };
  }
  const aucunChangement = modifications.every(m => m.inchange) && (!vueMetiers || (!vueMetiers.ajoutes.length && !vueMetiers.retires.length));
  return { champs, modifications, metiers: vueMetiers, aucunChangement,
    groupe: piece.est_groupe ? "Cette pièce est un groupe : la modification porte sur le groupe lui-même, pas sur ses repères." : null };
}
const NOM_PIECE = "fabrication_piece_modifier";
const PIECE_CHANGEE = "La pièce a changé depuis l'aperçu : demander un nouvel aperçu et le montrer à l'utilisateur avant de confirmer.";

export async function runFabricationPiece(context: McpAppContext, args: Record<string, any>) {
  let etape = "droits"; const db = context.db as any;
  try {
    if (!fabricationWriteEnabled(context)) throw new ToolError("Modification refusée : droit Affaires (périmètre global) requis");
    const fresh = await db.rpc("mcp_assert_write", { _tool: NOM_PIECE });
    if (fresh.error) throw new ToolError("Écriture MCP refusée : droits ou connexion modifiés");
    const affaireId = String(args.affaire_id), pieceId = String(args.piece_id);
    const valeurs = valeursPieceMcpSchema.parse(args.valeurs ?? {}) as Record<string, unknown>;
    const metiers = args.metiers === undefined ? undefined : [...(args.metiers as number[])].sort((a, b) => a - b);
    etape = "lecture de l'affaire"; const aff = await snapshotAffaire(context, affaireId);
    etape = "droit fabrication";
    const droit = await db.rpc("mcp_fabrication_apercu_assert", { _affaire: affaireId });
    if (droit.error) throw new ToolError(droit.error.code === "42501" ? "Fabrication : modification refusée pour ce chantier" : `Contrôle des droits fabrication indisponible : ${droit.error.message}`.slice(0, 250));
    const hash = await argumentsHash({ ...args, valeurs, ...(metiers ? { metiers } : {}) });
    let conf: { arguments_hash: string; executed_at: string | null; result: Record<string, unknown> | null } | null = null;
    if (typeof args.confirmation_id === "string") {
      // Confirmation déjà exécutée avec les mêmes arguments : même réponse, sans nouvelle écriture.
      etape = "lecture de la confirmation";
      const c = await db.from("mcp_write_confirmations").select("arguments_hash,executed_at,result").eq("id", args.confirmation_id).maybeSingle();
      conf = c.data ?? null;
      if (conf?.executed_at && conf.arguments_hash === hash) return compactResult({ ...(conf.result ?? {}), statut: "executed", idempotent: true });
    }
    etape = "lecture de la pièce";
    const p = await db.from("fabrication_pieces").select("id,code,nom,quantite,dimensions,finition,emplacement,note_atelier,est_groupe,groupe_id,devis_ligne_id,version_liste")
      .eq("id", pieceId).eq("affaire_id", affaireId).is("supprime_le", null).maybeSingle();
    if (p.error || !p.data) throw new ToolError("Pièce absente de ce chantier ou supprimée");
    const piece = p.data as PieceLue;
    let etats: MetierLu[] = [];
    if (metiers !== undefined) {
      const m = await db.from("fabrication_piece_metiers").select("metier_id,statut,actif,ordre").eq("piece_id", pieceId);
      if (m.error) throw new ToolError("Lecture des métiers de la pièce indisponible");
      etats = (m.data ?? []) as MetierLu[];
    }
    etape = "contrôle de la modification";
    const vue = apercuPieceMcp(piece, etats, valeurs, metiers);
    if (vue.aucunChangement) throw new ToolError("Aucune différence avec l'état actuel de la pièce : rien à modifier");
    // La version relevée ici fait partie de la charge confirmée : une pièce modifiée entre l'aperçu et la confirmation invalide la confirmation.
    const payload = { piece_id: pieceId, version_liste: piece.version_liste, valeurs, ...(metiers ? { metiers } : {}) };
    const diff = Object.fromEntries([...vue.champs, ...(metiers ? ["metiers"] : [])].map(k => [k, true]));
    if (typeof args.confirmation_id === "string") {
      etape = "confirmation";
      const { data, error } = await db.rpc("mcp_execute_write_locked", { _confirmation_id: args.confirmation_id, _tool: NOM_PIECE, _arguments_hash: hash, _payload: payload, _diff: diff });
      if (error) throw new ToolError(`Confirmation indisponible : ${error.message}`.slice(0, 250));
      const out = (data ?? {}) as Record<string, any>;
      if (out.error) {
        const changee = /Pièce modifiée/.test(String(out.error)) || (/Confirmation invalide/.test(String(out.error)) && conf?.arguments_hash === hash);
        return { ...compactResult({ ...out, error: changee ? PIECE_CHANGEE : out.error }), isError: true };
      }
      return compactResult(out);
    }
    etape = "aperçu";
    const { data, error } = await db.rpc("mcp_write_preview", { _tool: NOM_PIECE, _arguments_hash: hash, _payload: payload, _affaire_id: affaireId, _etape_id: null, _snapshot: aff.updated_at, _diff: diff });
    if (error) throw new ToolError(`Aperçu refusé : ${error.message}`.slice(0, 250));
    return compactResult({ statut: "preview", affaire: { id: aff.id, numero: aff.numero, nom: aff.nom },
      piece: { id: piece.id, code: piece.code, nom: piece.nom, est_groupe: piece.est_groupe }, ...(vue.groupe ? { groupe: vue.groupe } : {}),
      modifications: vue.modifications, metiers: vue.metiers, ...(data as object),
      consigne: "Montrer cet aperçu (avant → après) à l'utilisateur et attendre son accord explicite, puis renvoyer les mêmes arguments avec confirmation_id sous 10 minutes. Si la pièce change entre-temps, la confirmation est refusée : refaire un aperçu." });
  } catch (error) {
    const cause = causeJournal(etape, error, {});
    if (!(error instanceof ToolError)) console.error(`[mcp ${NOM_PIECE}] ${cause.etape} : ${cause.erreur_type} ${cause.erreur_message}`);
    const audit = await db.from("mcp_audit_log").insert({ user_id: context.userId, client_id: context.clientId, tool: NOM_PIECE, statut: "refused", arguments: cause });
    if (audit.error) throw new ToolError("Journal indisponible : écriture interrompue");
    return { ...compactResult({ error: error instanceof ToolError ? error.message : `Erreur interne pendant l'étape « ${etape} » (${cause.erreur_type})`, statut: "refused" }), isError: true };
  }
}

/**
 * Une pièce hors devis à créer : sous-ensemble strict de la ligne du bouton « Coller une liste » (ajoutSchema).
 * Ni heures, ni lien 3D, ni groupe, ni repère, ni lien avec un devis ; au moins un métier, sinon la pièce n'apparaît sur aucun écran.
 */
export const lignePieceAjoutSchema = ajoutSchema.pick({ nom: true, code: true, quantite: true, emplacement: true, dimensions: true, finition: true, note_atelier: true, metiers: true })
  .extend({ code: z.string().trim().min(1).max(80).optional(), quantite: valeursPieceSchema.shape.quantite.unwrap().default(1),
    metiers: ajoutSchema.shape.metiers.min(1, "Au moins un métier par pièce : sans métier, elle n'apparaît sur aucun écran").refine(m => new Set(m).size === m.length, "Métier en double") }).strict();
const lignesAjoutSchema = z.array(lignePieceAjoutSchema).min(1, "De 1 à 30 pièces par ajout").max(30, "De 1 à 30 pièces par ajout");
export const fabricationPiecesAjouterSchema = {
  affaire_id: uuid,
  lignes: lignesAjoutSchema.describe(`De 1 à 30 pièces hors devis. Par pièce : nom (obligatoire), metiers (obligatoire, 1 à 6 métiers distincts : ${METIERS_TEXTE}), quantite (nombre > 0, défaut 1), code (repère court, unique dans le chantier), emplacement, dimensions, finition, note_atelier. Aucun autre champ n'est accepté.`),
  ...confirmationSchema,
};
type LigneAjout = z.infer<typeof lignePieceAjoutSchema>;
type PieceActive = { id: string; code: string | null; nom: string; quantite: number | string; est_groupe?: boolean };
/** Comparaison des noms pour les homonymes : casse, accents et espaces ignorés. */
export const cleNomPiece = (nom: string) => nom.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, "");
const cleCode = (code: string) => code.trim().toLowerCase();
/**
 * Aperçu pur d'un ajout de pièces hors devis : chaque ligne telle qu'elle sera créée, ses métiers nommés et les pièces actives de même nom
 * (signalées, jamais bloquantes). Refuse d'emblée un code déjà porté par une pièce active du chantier ou en double dans la liste, et un métier en double.
 */
export function apercuPiecesAjoutMcp(lignes: readonly LigneAjout[], actives: readonly PieceActive[]) {
  if (lignes.length < 1 || lignes.length > 30) throw new ToolError("De 1 à 30 pièces par ajout");
  const codes = new Map<string, number>();
  for (const l of lignes) {
    if (new Set(l.metiers).size !== l.metiers.length) throw new ToolError(`Métier en double pour « ${l.nom} »`);
    if (l.code) codes.set(cleCode(l.code), (codes.get(cleCode(l.code)) ?? 0) + 1);
  }
  const doubles = lignes.filter(l => l.code && (codes.get(cleCode(l.code)) ?? 0) > 1).map(l => l.code);
  if (doubles.length) throw new ToolError(`Code en double dans la liste : ${[...new Set(doubles)].join(", ")}`);
  const pris = actives.filter(p => p.code && codes.has(cleCode(p.code))).map(p => p.code);
  if (pris.length) throw new ToolError(`Code déjà utilisé par une pièce du chantier : ${[...new Set(pris)].join(", ")}`);
  const parNom = new Map<string, PieceActive[]>();
  for (const p of actives) parNom.set(cleNomPiece(p.nom), [...(parNom.get(cleNomPiece(p.nom)) ?? []), p]);
  const avant = actives.filter(p => !p.est_groupe).length;
  return { pieces_avant: avant, pieces_apres: avant + lignes.length,
    lignes: lignes.map(l => ({ nom: l.nom, code: l.code ?? null, quantite: l.quantite, dimensions: l.dimensions ?? null, finition: l.finition ?? null,
      emplacement: l.emplacement ?? null, note_atelier: l.note_atelier ?? null,
      metiers: l.metiers.map(id => ({ metier_id: id, nom: nomMetier(id) })),
      homonymes: (parNom.get(cleNomPiece(l.nom)) ?? []).map(p => ({ piece_id: p.id, code: p.code, nom: p.nom, quantite: Number(p.quantite) })) })) };
}
const NOM_AJOUT = "fabrication_pieces_ajouter";
const LISTE_CHANGEE = "La liste des pièces a changé depuis l'aperçu : demander un nouvel aperçu et le montrer à l'utilisateur avant de confirmer.";

export async function runFabricationPiecesAjouter(context: McpAppContext, args: Record<string, any>) {
  let etape = "droits"; const db = context.db as any;
  try {
    if (!fabricationWriteEnabled(context)) throw new ToolError("Ajout refusé : droit Affaires (périmètre global) requis");
    const fresh = await db.rpc("mcp_assert_write", { _tool: NOM_AJOUT });
    if (fresh.error) throw new ToolError("Écriture MCP refusée : droits ou connexion modifiés");
    const affaireId = String(args.affaire_id);
    etape = "contrôle des lignes";
    const lues = lignesAjoutSchema.safeParse(args.lignes);
    if (!lues.success) { const i = lues.error.issues[0]; throw new ToolError(`Lignes refusées${i?.path.length ? ` (${i.path.join(".")})` : ""} : ${i?.message ?? "format invalide"}`.slice(0, 250)); }
    // Métiers triés : leur ordre d'envoi ne change ni le hash ni la charge confirmée (l'ordre de fabrication est celui du bureau).
    const lignes = lues.data.map(l => ({ ...l, metiers: [...l.metiers].sort((a, b) => a - b) }));
    etape = "lecture de l'affaire";
    const a = await db.from("affaires").select("id,numero,nom,updated_at,phase,archived_at").eq("id", affaireId).maybeSingle();
    if (a.error || !a.data) throw new ToolError("Affaire introuvable ou accès refusé");
    const aff = a.data as { id: string; numero: string | null; nom: string | null; updated_at: string; phase: string | null; archived_at: string | null };
    if (aff.archived_at) throw new ToolError("Chantier archivé : modification impossible");
    if (aff.phase !== "signe") throw new ToolError("Chantier signé requis : avant la signature, les pièces viennent du devis");
    etape = "droit fabrication";
    const droit = await db.rpc("mcp_fabrication_apercu_assert", { _affaire: affaireId });
    if (droit.error) throw new ToolError(droit.error.code === "42501" ? "Fabrication : modification refusée pour ce chantier" : `Contrôle des droits fabrication indisponible : ${droit.error.message}`.slice(0, 250));
    const hash = await argumentsHash({ ...args, lignes });
    let conf: { arguments_hash: string; executed_at: string | null; result: Record<string, unknown> | null } | null = null;
    if (typeof args.confirmation_id === "string") {
      // Confirmation déjà exécutée avec les mêmes arguments : même réponse, sans nouvelle écriture.
      etape = "lecture de la confirmation";
      const c = await db.from("mcp_write_confirmations").select("arguments_hash,executed_at,result").eq("id", args.confirmation_id).maybeSingle();
      conf = c.data ?? null;
      if (conf?.executed_at && conf.arguments_hash === hash) return compactResult({ ...(conf.result ?? {}), statut: "executed", idempotent: true });
    }
    etape = "lecture de la liste";
    // L'empreinte est relevée avant les pièces : une pièce ajoutée entre les deux lectures invalide la confirmation, jamais l'inverse.
    const e = await db.rpc("mcp_fabrication_liste_empreinte", { _affaire_id: affaireId });
    if (e.error || typeof e.data !== "string") throw new ToolError("Lecture de la liste de fabrication indisponible");
    const actives: PieceActive[] = [];
    for (let debut = 0; ; debut += 1000) {
      const p = await db.from("fabrication_pieces").select("id,code,nom,quantite,est_groupe").eq("affaire_id", affaireId).is("supprime_le", null).order("id").range(debut, debut + 999);
      if (p.error) throw new ToolError("Lecture des pièces du chantier indisponible");
      const recues = (p.data ?? []) as PieceActive[];
      actives.push(...recues);
      if (recues.length < 1000) break;
      if (actives.length >= 10000) throw new ToolError("Liste de fabrication trop longue : limite de lecture 10 000 lignes");
    }
    etape = "contrôle de l'ajout";
    const vue = apercuPiecesAjoutMcp(lignes, actives);
    // L'empreinte relevée ici fait partie de la charge confirmée : une liste modifiée entre l'aperçu et la confirmation invalide la confirmation.
    const payload = { lignes, empreinte: e.data };
    const diff = { pieces_ajoutees: true };
    if (typeof args.confirmation_id === "string") {
      etape = "confirmation";
      const { data, error } = await db.rpc("mcp_execute_write_locked", { _confirmation_id: args.confirmation_id, _tool: NOM_AJOUT, _arguments_hash: hash, _payload: payload, _diff: diff });
      if (error) throw new ToolError(`Confirmation indisponible : ${error.message}`.slice(0, 250));
      const out = (data ?? {}) as Record<string, any>;
      if (out.error) {
        const changee = /liste des pièces a changé/.test(String(out.error)) || (/Confirmation invalide/.test(String(out.error)) && conf?.arguments_hash === hash);
        return { ...compactResult({ ...out, error: changee ? LISTE_CHANGEE : out.error }), isError: true };
      }
      return compactResult(out);
    }
    etape = "aperçu";
    const { data, error } = await db.rpc("mcp_write_preview", { _tool: NOM_AJOUT, _arguments_hash: hash, _payload: payload, _affaire_id: affaireId, _etape_id: null, _snapshot: aff.updated_at, _diff: diff });
    if (error) throw new ToolError(`Aperçu refusé : ${error.message}`.slice(0, 250));
    return compactResult({ statut: "preview", affaire: { id: aff.id, numero: aff.numero, nom: aff.nom }, lignes: vue.lignes,
      pieces_avant: vue.pieces_avant, pieces_apres: vue.pieces_apres, ...(data as object),
      consigne: "Montrer cet aperçu (pièces à créer, métiers, homonymes éventuels) à l'utilisateur et attendre son accord explicite, puis renvoyer les mêmes arguments avec confirmation_id sous 10 minutes. Si la liste des pièces change entre-temps, la confirmation est refusée : refaire un aperçu." });
  } catch (error) {
    const cause = causeJournal(etape, error, {});
    if (!(error instanceof ToolError)) console.error(`[mcp ${NOM_AJOUT}] ${cause.etape} : ${cause.erreur_type} ${cause.erreur_message}`);
    const audit = await db.from("mcp_audit_log").insert({ user_id: context.userId, client_id: context.clientId, tool: NOM_AJOUT, statut: "refused", arguments: cause });
    if (audit.error) throw new ToolError("Journal indisponible : écriture interrompue");
    return { ...compactResult({ error: error instanceof ToolError ? error.message : `Erreur interne pendant l'étape « ${etape} » (${cause.erreur_type})`, statut: "refused" }), isError: true };
  }
}
