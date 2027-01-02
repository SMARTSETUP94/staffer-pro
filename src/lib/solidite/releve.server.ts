import type { SupabaseClient } from '@supabase/supabase-js';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { pollSharedInboxes } from './poll-shared.server';
export type ReleveResultat = { ok: true; deja_fait: boolean };
type Etat = { garde: boolean } | null;
export type ReleveServices = {
 etat: () => Promise<Etat>;
 planification: (request: Request) => Promise<Response | null>;
 ancien: (request: Request) => boolean;
 prendre: () => Promise<{ existe: boolean; cle: string | null }>;
 finir: (cle: string) => Promise<void>;
 relever: () => Promise<unknown>;
};
const absent = (code: string | undefined) => code === 'PGRST202' || code === '42883';
function services(): ReleveServices {
 const rpc = async (nom: string, args: Record<string, unknown> = {}) => {
  const r = await (supabaseAdmin.rpc as unknown as (n:string,a:Record<string,unknown>)=>PromiseLike<{data:unknown;error:{code?:string;message:string}|null}>).call(supabaseAdmin,nom,args);
  if(r.error && !absent(r.error.code)) throw new Error('Le contrôle du relevé est indisponible');
  return r;
 };
 return {
  etat: async () => {const r=await rpc('solidite_releve_etat');return r.error?null:r.data as Etat;},
  planification: authenticateCronRequest,
  ancien: request => !!process.env['SUPABASE_PUBLISHABLE_KEY'] && request.headers.get('apikey') === process.env['SUPABASE_PUBLISHABLE_KEY'],
  prendre: async () => {const r=await rpc('solidite_releve_prendre');return {existe:!r.error,cle:r.data as string|null};},
  finir: async cle => {await rpc('solidite_releve_finir',{_cle:cle});},
  relever: pollSharedInboxes,
 };
}
export async function executerReleve(s: ReleveServices): Promise<ReleveResultat> {
 const prise=await s.prendre();
 if(prise.existe && !prise.cle) return {ok:true,deja_fait:true};
 try {await s.relever();return {ok:true,deja_fait:false};}
 finally {if(prise.cle) await s.finir(prise.cle);}
}
export async function traiterRelevePlanifie(request:Request,s=services()):Promise<Response>{
 try {
  const etat=await s.etat();
  const refus=await s.planification(request);
  if(refus && (etat?.garde || !s.ancien(request))) return refus;
  // Le callback ne livre aucun détail métier, même au caller planifié.
  return Response.json(await executerReleve(s),{headers:{'Cache-Control':'no-store'}});
 } catch {return Response.json({ok:false,error:'Le relevé est indisponible'},{status:503});}
}
export async function comptePeutRelever(client:SupabaseClient,userId:string,claims:Record<string,unknown>):Promise<boolean>{
 if(claims['client_id'] != null) return false;
 const {data:droit,error}=await client.rpc('current_user_has_capability',{_cap_key:'logistique.planning.view'});
 if(error || droit!==true) return false;
 const {data:roles,error:erreur}=await client.from('user_roles').select('user_id').eq('user_id',userId).eq('status','actif').limit(1);
 return !erreur && !!roles?.length;
}
export async function releverDepuisCompte(client:SupabaseClient,userId:string,claims:Record<string,unknown>,s=services()):Promise<ReleveResultat>{
 if(!await comptePeutRelever(client,userId,claims)) throw new Error('Relevé réservé aux comptes actifs ayant accès aux demandes logistiques');
 return executerReleve(s);
}
