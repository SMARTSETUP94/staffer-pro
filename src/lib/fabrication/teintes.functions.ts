import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { etapesPeintureSchema, NUANCIERS, teinteBureauSchema, type EtapePeinture, type Nuancier, type TeinteBureau } from './fiche-finition';

/** Teintes et étapes de peinture, au bureau. Tout passe sous le compte connecté : la base vérifie le droit. */
type Client = { rpc: (nom: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }> };
/** Lecture : null si la fonction n'existe pas encore en base, ou si ce compte n'y a pas droit. Le bureau reste alors comme avant. */
async function lire(client: unknown, nom: string, args: Record<string, unknown>): Promise<unknown> {
 const { data, error } = await (client as Client).rpc(nom, args);
 if (error?.code === 'PGRST202' || error?.code === '42501') return null;
 if (error) throw new Error('Lecture indisponible.');
 return data;
}
async function ecrire(client: unknown, nom: string, args: Record<string, unknown>): Promise<unknown> {
 const { data, error } = await (client as Client).rpc(nom, args);
 if (error) throw new Error(error.code === 'P0001' && error.message ? error.message.slice(0, 200) : error.code === '42501' ? 'Ce compte ne peut pas le modifier.' : 'Enregistrement impossible.');
 return data;
}
const teintes = z.array(teinteBureauSchema); const affaireId = z.string().uuid();
export const lireTeintes = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: { affaireId: string }) => z.object({ affaireId }).strict().parse(input)).handler(async ({ data, context }): Promise<TeinteBureau[] | null> => teintes.nullable().parse(await lire(context.supabase, 'fabrication_teintes_lire', { _affaire: data.affaireId })));
/** `code` null : on revient à la référence du décor. */
export const choisirTeinte = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: { affaireId: string; cle: string; nuancier: Nuancier; code: string | null }) => z.object({ affaireId, cle: z.string().regex(/^[0-9a-f]{16}$/), nuancier: z.enum(NUANCIERS), code: z.string().trim().min(1).max(60).nullable() }).strict().parse(input)).handler(async ({ data, context }): Promise<TeinteBureau[]> => teintes.parse(await ecrire(context.supabase, 'fabrication_teinte_choisir', { _affaire: data.affaireId, _cle: data.cle, _nuancier: data.nuancier, _code: data.code })));
export const lireEtapesPeinture = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }): Promise<EtapePeinture[] | null> => etapesPeintureSchema.nullable().parse(await lire(context.supabase, 'fabrication_gamme_lire', { _metier: 3 })));
export const enregistrerEtapesPeinture = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: { etapes: EtapePeinture[] }) => z.object({ etapes: etapesPeintureSchema }).strict().parse(input)).handler(async ({ data, context }): Promise<EtapePeinture[]> => etapesPeintureSchema.parse(await ecrire(context.supabase, 'fabrication_gamme_ecrire', { _metier: 3, _etapes: data.etapes })));
