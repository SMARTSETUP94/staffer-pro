/**
 * Le carnet de teintes par le connecteur : chercher des fiches (30 au plus), lire les teintes d'un chantier et leurs
 * échantillons ; ajouter ou corriger une fiche, noter l'état d'un échantillon, après aperçu et accord. Il n'invente
 * aucune recette, ne retire rien, et ne rend ni lien, ni chemin de photo, ni prix.
 */
import { ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { compactResult, type McpAppContext } from "./policy";
import { documentsWriteEnabled } from "./ecritures-complementaires";
import { confirmationSchema } from "./write-schemas";
import { argumentsHash } from "./write-policy";
import { causeJournal } from "./fichiers";
import { NUANCIERS } from "@/lib/fabrication/fiche-finition";
import { chantierSchema, echantillonSchema, ficheSchema, pageSchema, recetteSchema, EFFETS, referenceLisible, type Echantillon, type Fiche } from "@/lib/carnet/regles";

const NOM = "teintes_enregistrer";
const uuid = z.string().uuid();
const cle = z.string().regex(/^[0-9a-f]{16}$/);

export const carnetLectureEnabled = (c: McpAppContext) => c.carnetPret === true && c.caps.has("section.affaires");
export const carnetEcritureEnabled = (c: McpAppContext) => c.carnetPret === true && documentsWriteEnabled(c);

export const teintesLireSchema = {
  recherche: z.string().max(100).optional().describe("Nom, référence (RAL 5015…), produit, effet ou chantier. Vide : les plus récentes."),
  debut: z.number().int().min(0).max(100000).optional().describe("Pour la suite : 30, 60…"),
  affaire_id: uuid.optional().describe("Chantier : ajoute ses teintes à peindre et leurs échantillons."),
  numero: z.string().regex(/^\d{4,5}$/).optional().describe("Numéro du chantier (4 ou 5 chiffres), à la place d'affaire_id."),
};

/** Une fiche telle qu'elle sort du connecteur : des champs choisis un par un. */
const ficheMcp = (f: Fiche) => ({
  id: f.id, version: f.version, nom: f.nom, reference: referenceLisible(f), nuancier: f.nuancier, code: f.code, produit: f.produit, brillance: f.brillance,
  support: f.support, application: f.application, couches: f.couches, sechage_couches_h: f.sechage_couches_h, sechage_manip_h: f.sechage_manip_h,
  recette: f.recette, effet: f.effet, mot: f.mot, couleur: f.couleur, retiree: f.retiree, nombre_photos: f.photos.length,
  par: f.maj_par, le: f.maj_le, chantiers: f.chantiers.map((c) => ({ numero: c.numero, nom: c.nom })),
});
const echantillonMcp = (e: Echantillon) => ({
  cle: e.cle, nom: e.nom, etat: e.etat, version: e.version, voulu_le: e.voulu_le, a_qui: e.a_qui, mot: e.mot,
  jalons: Object.fromEntries(Object.entries(e.jalons).map(([k, j]) => [k, { par: j.par, le: j.le }])),
});

export async function lireTeintesMcp(ctx: McpAppContext, args: Record<string, any>) {
  if (!ctx.carnetPret) throw new ToolError("Le carnet de teintes n'est pas encore en place");
  if (args.affaire_id && args.numero) throw new ToolError("Renseignez affaire_id ou numero, pas les deux.");
  const db = ctx.db as any;
  const page = await db.rpc("carnet_lire", { _q: args.recherche ?? "", _debut: args.debut ?? 0 });
  if (page.error) throw new ToolError(page.error.code === "42501" ? "Carnet : lecture réservée à ceux qui lisent la fabrication" : "Lecture du carnet indisponible");
  const lu = pageSchema.parse(page.data);
  const reponse = { total: lu.total, debut: args.debut ?? 0, rows: lu.lignes.map(ficheMcp) };
  if (!args.affaire_id && !args.numero) return reponse;
  let id = args.affaire_id as string | undefined;
  if (!id) {
    const a = await db.from("affaires").select("id").eq("numero", args.numero).is("archived_at", null).maybeSingle();
    if (a.error || !a.data) throw new ToolError("Affaire introuvable ou accès refusé");
    id = a.data.id as string;
  }
  const r = await db.rpc("carnet_chantier_lire", { _affaire: id });
  if (r.error) throw new ToolError(r.error.code === "42501" ? "Fabrication : lecture refusée pour ce chantier" : "Lecture des teintes indisponible");
  const c = chantierSchema.parse(r.data);
  return {
    ...reponse,
    chantier: {
      affaire: c.affaire,
      teintes: c.teintes.map((t) => ({
        cle: t.cle, demande: t.demande, finition: t.finition, reference: referenceLisible(t), m2: t.m2, objets: t.objets.map((o) => o.nom),
        fiches: t.carnet.map((f) => ({ id: f.id, nom: f.nom, reference: referenceLisible(f) })),
        echantillon: t.echantillon ? echantillonMcp(t.echantillon) : null, version_echantillon: c.versions[t.cle] ?? 0,
      })),
    },
  };
}

const champsFiche = {
  nom: z.string().trim().min(1).max(120).optional(),
  nuancier: z.enum(NUANCIERS).nullable().optional().describe("RAL, NCS, Pantone ou libre. Sans code : « Sans référence ». Ne jamais deviner une référence."),
  code: z.string().max(60).nullable().optional(),
  produit: z.string().max(160).optional(), brillance: z.string().max(60).optional(), support: z.string().max(120).optional(), application: z.string().max(120).optional(),
  couches: z.number().int().min(1).max(20).nullable().optional(),
  sechage_couches_h: z.number().positive().max(720).nullable().optional(), sechage_manip_h: z.number().positive().max(720).nullable().optional(),
  recette: recetteSchema.optional().describe("Seulement la recette donnée par l'utilisateur, composant par composant. Ne rien inventer."),
  effet: z.enum(EFFETS).nullable().optional(), mot: z.string().max(1000).optional(), couleur: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
};
const fiche = z.object({
  id: uuid.optional().describe("Fiche à corriger (lue par teintes_lire). Absent : nouvelle fiche."),
  version: z.number().int().min(1).optional().describe("Version lue, obligatoire avec id."),
  cle: cle.optional().describe("Teinte du chantier où elle sert (teintes_lire), avec affaire_id."),
  ...champsFiche,
}).strict().refine((l) => (l.id ? l.version !== undefined : Boolean(l.nom)), "Nouvelle fiche : nom obligatoire. Correction : id et version.");
const echantillon = z.object({
  cle, version: z.number().int().min(0).describe("version_echantillon lue (0 si aucun)."),
  etat: z.enum(["demande", "fait", "envoye", "accepte", "refuse"]).optional().describe("Demandé, puis fait, envoyé, et accepté ou refusé."),
  voulu_le: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), a_qui: z.string().max(120).optional(), mot: z.string().max(500).optional(),
}).strict();

export const teintesEnregistrerSchema = {
  affaire_id: uuid.optional().describe("Obligatoire pour un échantillon, ou pour relier une fiche à une teinte du chantier."),
  fiches: z.array(fiche).max(10).optional(),
  echantillons: z.array(echantillon).max(20).optional(),
  ...confirmationSchema,
};

const apercuSchema = z.object({
  fiches: z.array(z.object({ nouveau: z.boolean(), avant: ficheSchema.nullable(), apres: ficheSchema })),
  echantillons: z.array(z.object({ avant: echantillonSchema.nullable(), apres: echantillonSchema })),
});
const resume = (brut: unknown) => {
  const a = apercuSchema.parse(brut);
  return {
    fiches: a.fiches.map((f) => ({ nouveau: f.nouveau, avant: f.avant ? ficheMcp(f.avant) : null, apres: ficheMcp(f.apres) })),
    echantillons: a.echantillons.map((e) => ({ avant: e.avant ? echantillonMcp(e.avant) : null, apres: echantillonMcp(e.apres) })),
  };
};

export async function runTeintesEnregistrer(context: McpAppContext, args: Record<string, any>) {
  const db = context.db as any;
  let etape = "droits";
  try {
    if (!carnetEcritureEnabled(context)) throw new ToolError("Écriture refusée : droit Affaires (périmètre global) requis");
    const demande = { ...(args.affaire_id ? { affaire_id: String(args.affaire_id) } : {}), ...(args.fiches ? { fiches: args.fiches } : {}), ...(args.echantillons ? { echantillons: args.echantillons } : {}) };
    if (!args.fiches?.length && !args.echantillons?.length) throw new ToolError("Rien à enregistrer : donnez des fiches ou des échantillons.");
    const hash = await argumentsHash(demande);
    if (typeof args.confirmation_id === "string") {
      etape = "confirmation";
      const { data, error } = await db.rpc("mcp_carnet_confirmer", { _confirmation_id: args.confirmation_id, _arguments_hash: hash, _p: demande });
      if (error) throw new ToolError(`Confirmation indisponible : ${error.message}`.slice(0, 250));
      const out = data as { statut: string; error?: string; idempotent?: boolean };
      if (out.error) return { ...compactResult({ statut: "refused", error: out.error }), isError: true };
      return compactResult({ statut: out.statut, idempotent: out.idempotent === true, ...resume(out) });
    }
    etape = "aperçu";
    const { data, error } = await db.rpc("mcp_carnet_apercu", { _arguments_hash: hash, _p: demande });
    if (error) throw new ToolError(`Aperçu refusé : ${error.message}`.slice(0, 250));
    const out = data as { confirmation_id: string; expires_at: string };
    return compactResult({ statut: "preview", ...resume(out), confirmation_id: out.confirmation_id, expires_at: out.expires_at,
      consigne: "Montrer cet aperçu à l'utilisateur et attendre son accord explicite, puis renvoyer les mêmes arguments avec confirmation_id sous 10 minutes." });
  } catch (error) {
    const cause = causeJournal(etape, error, {});
    if (!(error instanceof ToolError)) console.error(`[mcp ${NOM}] ${cause.etape} : ${cause.erreur_type} ${cause.erreur_message}`);
    const audit = await db.from("mcp_audit_log").insert({ user_id: context.userId, client_id: context.clientId, tool: NOM, statut: "refused", arguments: cause });
    if (audit.error) throw new ToolError("Journal indisponible : écriture interrompue");
    return { ...compactResult({ error: error instanceof ToolError ? error.message : `Erreur interne pendant l'étape « ${etape} »`, statut: "refused" }), isError: true };
  }
}
