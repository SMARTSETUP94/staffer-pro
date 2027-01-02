import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { metierSchema } from './contracts';
import { visuelEcranSchema,type VisuelEcran } from '../visuels/ecran';
import { lirePiecesTous,METIERS_ATELIER } from './ecran-tous';
import { lireSuiviMetiers } from './ecran-suivi';
import { screenRequestSchema,screenChainesRequestSchema,screenTousRequestSchema,type ScreenRequest,type ScreenChaine } from './ecran-contracts';
import { createApercuGateway,type ApercuArgs,type ApercuChainesArgs,type ApercuSuiviArgs,type ApercuFicheArgs,type ApercuAtelierArgs } from './apercu-gateway';

type Rpc = (name: string, args: ApercuArgs | ApercuChainesArgs | ApercuSuiviArgs | ApercuFicheArgs | ApercuAtelierArgs) => PromiseLike<{ data: unknown; error: { code?: string } | null }>;
// Lecture sous l'identité de l'utilisateur connecté : la base vérifie son rôle et n'écrit rien (fonction STABLE).
const passerelle = (client: unknown) => createApercuGateway(async args => {
 const { data, error } = await (client as { rpc: Rpc }).rpc('fabrication_ecran_apercu', args);
 if (error) throw new Error(error.code === '42501' ? 'Aperçu réservé aux admins, chefs et bureau d’études.' : 'Aperçu indisponible.');
 return data;
}, async args => {
 const { data, error } = await (client as { rpc: Rpc }).rpc('fabrication_ecran_apercu_chaines', args);
 // PGRST202 : fonction pas encore créée — les cartes gardent leur badge d'état, sans pastilles.
 if (error?.code === 'PGRST202') return { total: 0, lignes: [] };
 if (error) throw new Error(error.code === '42501' ? 'Aperçu réservé aux admins, chefs et bureau d’études.' : 'Aperçu indisponible.');
 return data;
}, async args => {
 const { data, error } = await (client as { rpc: Rpc }).rpc('fabrication_ecran_apercu_suivi', args);
 if (error?.code === 'PGRST202') return null;
 if (error) throw new Error('Suivi indisponible.');
 return data;
}, async args => {
 const { data, error } = await (client as { rpc: Rpc }).rpc('fabrication_ecran_apercu_fiche', args);
 if (error?.code === 'PGRST202') return null;
 if (error) throw new Error('Fiche de montage indisponible.');
 return data;
}, async args => {
 const { data, error } = await (client as { rpc: Rpc }).rpc('fabrication_ecran_apercu_atelier', args);
 if (error?.code === 'PGRST202') return null;
 if (error) throw new Error(args._quoi === 'finition' ? 'Teintes indisponibles.' : args._quoi === 'decoupe' ? 'Découpe indisponible.' : 'Plan de débit indisponible.');
 return data;
});
// Fiche de montage de l'aperçu : tout se voit, rien ne se coche.
export const readApercuFiche = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: { metier: number; piece: string }) => z.object({ metier: metierSchema, piece: z.string().uuid() }).strict().parse(input)).handler(async ({ data, context }) => passerelle(context.supabase).fiche(data.metier, data.piece));
export const readApercuFicheContenu = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: { metier: number; piece: string; fiche: string }) => z.object({ metier: metierSchema, piece: z.string().uuid(), fiche: z.string().uuid() }).strict().parse(input)).handler(async ({ data, context }) => passerelle(context.supabase).ficheContenu(data.metier, data.piece, data.fiche));
// Plan de débit, découpe et finition de l'aperçu : mêmes lectures que sur une tablette.
export const readApercuAtelier = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: { metier: number; piece: string; quoi: 'debit' | 'decoupe' | 'finition' }) => z.object({ metier: metierSchema, piece: z.string().uuid(), quoi: z.enum(['debit', 'decoupe', 'finition']) }).strict().parse(input)).handler(async ({ data, context }) => {
 const gateway = passerelle(context.supabase);
 return { debit: data.quoi === 'debit' ? await gateway.debit(data.metier, data.piece) : null, decoupe: data.quoi === 'decoupe' ? await gateway.decoupe(data.metier, data.piece) : null, finition: data.quoi === 'finition' ? await gateway.finition(data.metier, data.piece) : null };
});
export const readApercuAtelierContenu = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: { metier: number; piece: string; fiche: string; quoi: 'debit' | 'finition' }) => z.object({ metier: metierSchema, piece: z.string().uuid(), fiche: z.string().uuid(), quoi: z.enum(['debit', 'finition']) }).strict().parse(input)).handler(async ({ data, context }) => {
 const gateway = passerelle(context.supabase);
 return { debit: data.quoi === 'debit' ? await gateway.debitContenu(data.metier, data.piece, data.fiche) : null, finition: data.quoi === 'finition' ? await gateway.finitionContenu(data.metier, data.piece, data.fiche) : null };
});
// Suivi de l'aperçu : même forme que sur une tablette.
export const readApercuSuivi = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: { metier: number; affaire: string }) => z.object({ metier: z.union([z.literal(0), metierSchema]), affaire: z.string().uuid() }).strict().parse(input)).handler(async ({ data, context }) => {
 const gateway = passerelle(context.supabase);
 return lireSuiviMetiers(m => gateway.suivi(m, data.affaire), data.metier === 0 ? METIERS_ATELIER : [data.metier]);
});
export const readApercuChaines = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: { metier: number; affaire: string }) => screenChainesRequestSchema.parse(input)).handler(async ({ data, context }) => {
 const gateway = passerelle(context.supabase); const lignes: ScreenChaine[] = [];
 let total = 0; for (let debut = 0; debut === 0 || debut < total; debut += 200) { const page = await gateway.chaines(data.metier, data.affaire, debut); total = page.total; if (total > 10000) throw new Error('Trop de pièces'); lignes.push(...page.lignes); if (page.lignes.length === 0) break; }
 return lignes;
});
// Onglet « Tous » de l'aperçu : mêmes lectures par métier, assemblées par la même règle que sur une tablette.
export const readApercuTous = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: { affaire: string }) => screenTousRequestSchema.parse(input)).handler(async ({ data, context }) => {
 const gateway = passerelle(context.supabase);
 return lirePiecesTous({ pieces: (m, affaire, debut) => gateway.pieces(m, affaire, true, debut), chaines: (m, affaire, debut) => gateway.chaines(m, affaire, debut) }, data.affaire);
});
export const readApercu = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: ScreenRequest) => screenRequestSchema.parse(input)).handler(async ({ data, context }) => {
 const gateway = passerelle(context.supabase);
 if (data.piece) {
  const detail = await gateway.piece(data.metier, data.piece); const internes = [];
  let total = 0; for (let debut = 0; debut === 0 || debut < total; debut += 100) { const p = await gateway.documents(data.metier, data.piece, debut); total = p.total; if (total > 2000) throw new Error('Trop de documents'); internes.push(...p.lignes); }
  const { signerDocumentsApercu } = await import('./apercu.server');
  return { kind: 'piece' as const, detail, documents: await signerDocumentsApercu(internes) };
 }
 if (data.affaire) return { kind: 'pieces' as const, ...await gateway.pieces(data.metier, data.affaire, data.tout, data.debut) };
 return { kind: 'chantiers' as const, ...await gateway.chantiers(data.metier, data.debut) };
});
export const readApercuPlanning = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: { metier: number }) => z.object({ metier: metierSchema }).strict().parse(input)).handler(async ({ data, context }) => {
 const gateway = passerelle(context.supabase);
 const first = await gateway.planning(data.metier); const lignes = [...first.lignes];
 if (first.total > 10000) throw new Error('Planning trop volumineux');
 for (let debut = 200; debut < first.total; debut += 200) { const page = await gateway.planning(data.metier, debut); lignes.push(...page.lignes); }
 return { ...first, lignes };
});
// Visuels dans l'aperçu : la même lecture que la tablette, sous le compte connecté, en lecture seule.
export const readApercuVisuels = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: { piece: string | null }) => z.object({ piece: z.string().uuid().nullable() }).strict().parse(input)).handler(async ({ data, context }): Promise<VisuelEcran[] | null> => {
 const { data: lu, error } = await (context.supabase as unknown as { rpc: (n: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }> }).rpc('visuels_apercu_ecran', { _piece: data.piece });
 if (error?.code === 'PGRST202' || error?.code === '42501') return null;
 if (error) throw new Error('Visuels indisponibles.');
 return z.array(visuelEcranSchema).parse(lu);
});
