/**
 * La liste des visuels, au bureau. Tout passe sous le compte connecté : la base vérifie le droit.
 * Tant que la proposition n'est pas appliquée, la sonde répond « non » et rien d'autre n'est appelé.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { controleSchema } from "./controle-contrat";
import { historiqueSchema, lesSchema, ligneSchema, listeSchema, visuelSchema, type LigneVisuel } from "./regles";

type Client = { rpc: (nom: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }> };
async function appeler(client: unknown, nom: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await (client as Client).rpc(nom, args);
  if (error) {
    // Les refus écrits par la base sont des phrases pour la personne ; le reste reste au serveur.
    if ((error.code === "P0001" || error.code === "42501") && error.message) throw new Error(error.message.slice(0, 200));
    if (error.code === "23514") throw new Error("Une valeur de la ligne n’est pas acceptée (format, nombre ou longueur).");
    console.error(`[visuels ${nom}] ${error.code ?? ""} ${error.message ?? ""}`);
    throw new Error("Visuels : opération impossible pour le moment.");
  }
  return data;
}
const uuid = z.string().uuid();
const affaire = z.object({ affaireId: uuid }).strict();
const cible = z.object({ id: uuid, version: z.number().int().min(1) });
const retour = z.object({ conflit: z.boolean(), retire_par: z.string().nullable(), ligne: visuelSchema });
export type RetourVisuel = z.infer<typeof retour>;

export const visuelsPrets = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await (context.supabase as unknown as Client).rpc("visuels_pret", {});
  return !error && data === true;
});

export const lireVisuels = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { affaireId: string }) => affaire.parse(i))
  .handler(async ({ data, context }) => {
    // Sans droit de lecture sur la fabrication de ce chantier : pas d'onglet.
    const r = await (context.supabase as unknown as Client).rpc("visuels_lire", { _affaire: data.affaireId });
    if (r.error?.code === "42501" || r.error?.code === "PGRST202") return null;
    if (r.error) throw new Error("La liste des visuels est indisponible pour le moment.");
    return listeSchema.parse(r.data);
  });

export const historiqueVisuels = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { affaireId: string }) => affaire.parse(i))
  .handler(async ({ data, context }) => historiqueSchema.parse(await appeler(context.supabase, "visuels_historique_lire", { _affaire: data.affaireId })));

const ecriture = z.object({ affaireId: uuid, lignes: z.array(ligneSchema).min(1).max(200) }).strict();
export const enregistrerVisuels = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { affaireId: string; lignes: LigneVisuel[] }) => ecriture.parse(i))
  .handler(async ({ data, context }) => {
    const r = await appeler(context.supabase, "visuels_enregistrer", { _affaire: data.affaireId, _lignes: data.lignes });
    return z.object({
      ajoutes: z.array(uuid), modifies: z.array(uuid),
      conflits: z.array(z.object({ id: uuid, voulu: ligneSchema.innerType(), actuel: visuelSchema, retire_par: z.string().nullable() })),
    }).parse(r);
  });

export const relierVisuel = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string; version: number; documentId: string }) => cible.extend({ documentId: uuid }).strict().parse(i))
  .handler(async ({ data, context }) => retour.parse(await appeler(context.supabase, "visuels_relier", { _visuel: data.id, _version: data.version, _document: data.documentId })));

const geste = cible.extend({ cible: z.enum(["bon", "imprime", "pose", "retour"]), mot: z.string().trim().max(500).optional(), imprimes: z.number().int().min(0).max(999).optional() }).strict();
export const etatVisuel = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: z.input<typeof geste>) => geste.parse(i))
  .handler(async ({ data, context }) => retour.parse(await appeler(context.supabase, "visuels_etat", { _visuel: data.id, _version: data.version, _cible: data.cible, _mot: data.mot ?? null, _imprimes: data.imprimes ?? null })));

export const retirerVisuel = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string; version: number }) => cible.strict().parse(i))
  .handler(async ({ data, context }) => retour.parse(await appeler(context.supabase, "visuels_retirer", { _visuel: data.id, _version: data.version })));

const controle = z.object({ id: uuid, documentId: uuid, controle: controleSchema, vignette: z.string().max(60000).startsWith("data:image/jpeg;base64,").nullable() }).strict();
export const controlerVisuel = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: z.input<typeof controle>) => controle.parse(i))
  .handler(async ({ data, context }) => retour.parse(await appeler(context.supabase, "visuels_controle", { _visuel: data.id, _document: data.documentId, _controle: data.controle, _vignette: data.vignette })));

export const reglerLes = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string; version: number; les: z.input<typeof lesSchema> | null }) => cible.extend({ les: lesSchema.nullable() }).strict().parse(i))
  .handler(async ({ data, context }) => retour.parse(await appeler(context.supabase, "visuels_les", { _visuel: data.id, _version: data.version, _les: data.les })));

export const noterDemandeBat = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string; demandeId: string }) => z.object({ id: uuid, demandeId: uuid }).strict().parse(i))
  .handler(async ({ data, context }) => retour.parse(await appeler(context.supabase, "visuels_lien", { _visuel: data.id, _demande: data.demandeId })));

const documentSchema = z.object({ id: uuid, filename: z.string(), mime_type: z.string(), taille_bytes: z.coerce.number(), categorie: z.string().nullable() });
export type DocumentChantier = z.infer<typeof documentSchema>;
/** Les documents du chantier qu'on peut relier : fichiers d'origine seulement, jamais un devis ni une offre. */
export const documentsPourVisuel = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { affaireId: string }) => affaire.parse(i))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.from("affaire_documents").select("id,filename,mime_type,taille_bytes,categorie")
      .eq("affaire_id", data.affaireId).is("deleted_at", null).is("document_parent_id", null)
      .order("uploaded_at", { ascending: false }).order("id").limit(500);
    if (r.error) throw new Error("Documents du chantier indisponibles.");
    return z.array(documentSchema).parse(r.data).filter((d) => d.categorie !== "devis_setup" && d.categorie !== "offre_fournisseur");
  });

/** Lien court et temporaire vers un fichier relié, sous les droits du compte. */
export const adresseFichierVisuel = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { affaireId: string; documentId: string }) => z.object({ affaireId: uuid, documentId: uuid }).strict().parse(i))
  .handler(async ({ data, context }) => {
    const d = await context.supabase.from("affaire_documents").select("storage_path,filename,mime_type").eq("id", data.documentId).eq("affaire_id", data.affaireId).is("deleted_at", null).maybeSingle();
    if (d.error || !d.data) throw new Error("Fichier introuvable.");
    const s = await context.supabase.storage.from("affaires-photos").createSignedUrl(d.data.storage_path, 600);
    if (s.error || !s.data) throw new Error("Fichier indisponible.");
    return { url: s.data.signedUrl, nom: d.data.filename, mime: d.data.mime_type };
  });
