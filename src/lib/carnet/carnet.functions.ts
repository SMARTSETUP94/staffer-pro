/**
 * Le carnet de teintes au bureau. Tout passe sous le compte connecté : la base vérifie le droit.
 * Tant que la proposition n'est pas appliquée, la sonde répond « non » et rien d'autre n'est appelé.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chantierSchema, couleursSchema, echantillonSchema, ficheSchema, pageSchema, saisieSchema, versionsSchema, type Saisie } from "./regles";

type Client = { rpc: (nom: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }> };
async function appeler(client: unknown, nom: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await (client as Client).rpc(nom, args);
  if (error) {
    // Les refus écrits par la base sont des phrases pour la personne ; le reste reste au serveur.
    if ((error.code === "P0001" || error.code === "42501") && error.message) throw new Error(error.message.slice(0, 200));
    console.error(`[carnet ${nom}] ${error.code ?? ""} ${error.message ?? ""}`);
    throw new Error("Carnet de teintes : opération impossible pour le moment.");
  }
  return data;
}
/** Lecture facultative : null si la fonction manque ou si ce compte n'y a pas droit. */
async function siPermis(client: unknown, nom: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const { data, error } = await (client as Client).rpc(nom, args);
  if (error?.code === "PGRST202" || error?.code === "42501") return null;
  if (error) throw new Error("Carnet de teintes indisponible pour le moment.");
  return data;
}
const id = z.string().uuid();
const cle = z.string().regex(/^[0-9a-f]{16}$/);

export const carnetPret = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await (context.supabase as unknown as Client).rpc("carnet_pret", {});
  return !error && data === true;
});
export const chercherCarnet = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { q: string; debut: number }) => z.object({ q: z.string().max(100), debut: z.number().int().min(0).max(100000) }).strict().parse(i))
  .handler(async ({ data, context }) => pageSchema.extend({ ecrire: z.boolean() }).nullable().parse(await siPermis(context.supabase, "carnet_lire", { _q: data.q, _debut: data.debut })));
export const lireFiche = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string }) => z.object({ id }).strict().parse(i))
  .handler(async ({ data, context }) => versionsSchema.nullable().parse(await appeler(context.supabase, "carnet_fiche_lire", { _teinte: data.id })));
export const couleursCarnet = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => couleursSchema.parse(await appeler(context.supabase, "carnet_couleurs", {})));

const ecriture = z.object({ operation: id, teinte: id.nullable(), version: z.number().int().min(1).nullable(), fiche: saisieSchema, affaireId: id.nullable(), cle: cle.nullable() }).strict();
export const enregistrerFiche = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { operation: string; teinte: string | null; version: number | null; fiche: Saisie; affaireId: string | null; cle: string | null }) => ecriture.parse(i))
  .handler(async ({ data, context }) => z.object({ conflit: z.boolean(), ligne: ficheSchema }).parse(await appeler(context.supabase, "carnet_enregistrer",
    { _operation: data.operation, _teinte: data.teinte, _version: data.version, _fiche: data.fiche, _affaire: data.affaireId, _cle: data.cle })));
export const retirerFiche = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string; version: number }) => z.object({ id, version: z.number().int().min(1) }).strict().parse(i))
  .handler(async ({ data, context }) => z.object({ conflit: z.boolean(), ligne: ficheSchema }).parse(await appeler(context.supabase, "carnet_retirer", { _teinte: data.id, _version: data.version })));
export const servirFiche = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string; affaireId: string; cle: string }) => z.object({ id, affaireId: id, cle }).strict().parse(i))
  .handler(async ({ data, context }) => z.boolean().parse(await appeler(context.supabase, "carnet_servir", { _teinte: data.id, _affaire: data.affaireId, _cle: data.cle })));

export const lireTeintesChantier = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { affaireId: string }) => z.object({ affaireId: id }).strict().parse(i))
  .handler(async ({ data, context }) => chantierSchema.nullable().parse(await siPermis(context.supabase, "carnet_chantier_lire", { _affaire: data.affaireId })));

const GESTES = ["demande", "fait", "envoye", "accepte", "refuse", "retour"] as const;
const geste = z.object({ affaireId: id, cle, version: z.number().int().min(0), etat: z.enum(GESTES).nullable(),
  champs: z.object({ voulu_le: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(), a_qui: z.string().max(120), mot: z.string().max(500) }).strict().partial() }).strict();
export const noterEchantillon = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: z.input<typeof geste>) => geste.parse(i))
  .handler(async ({ data, context }) => z.object({ conflit: z.boolean(), echantillon: echantillonSchema.nullable() }).parse(await appeler(context.supabase, "carnet_echantillon_noter",
    { _affaire: data.affaireId, _cle: data.cle, _version: data.version, _etat: data.etat, _champs: data.champs })));
export const noterDemandeAccord = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string; demandeId: string }) => z.object({ id, demandeId: id }).strict().parse(i))
  .handler(async ({ data, context }) => z.boolean().parse(await appeler(context.supabase, "carnet_echantillon_lien", { _echantillon: data.id, _demande: data.demandeId })));

const sechages = z.record(z.string().regex(/^[a-z0-9]{1,12}$/), z.number().positive().max(720).nullable());
export const lireSechages = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => z.record(z.number()).nullable().parse(await siPermis(context.supabase, "carnet_sechages_lire")));
export const enregistrerSechages = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { sechages: Record<string, number | null> }) => z.object({ sechages }).strict().parse(i))
  .handler(async ({ data, context }) => z.record(z.number()).parse(await appeler(context.supabase, "carnet_sechages_ecrire", { _sechages: data.sechages })));

export const retirerPhotoCarnet = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string }) => z.object({ id }).strict().parse(i))
  .handler(async ({ data, context }) => z.boolean().parse(await appeler(context.supabase, "carnet_photo_retirer", { _photo: data.id })));
export const envoyerPhotoBureau = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((f: FormData) => f)
  .handler(async ({ data, context }) => {
    const { deposerPhoto, lireCible, stockageCarnet } = await import("./photo.server");
    const cible = lireCible(data);
    if (!cible) return { refus: "Photo sans fiche." };
    try {
      return await deposerPhoto(data.get("photo"), cible, await stockageCarnet(), (chemin, taille) =>
        appeler(context.supabase, "carnet_photo_ajouter", { _photo: cible.photo, _teinte: cible.teinte, _echantillon: cible.echantillon, _chemin: chemin, _taille: taille }));
    } catch (e) {
      return { refus: e instanceof Error ? e.message : "Photo non enregistrée." };
    }
  });
