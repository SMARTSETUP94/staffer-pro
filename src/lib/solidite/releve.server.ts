import type { SupabaseClient } from '@supabase/supabase-js';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { pollSharedInboxes } from './poll-shared.server';
export type ReleveResultat = { ok: boolean; deja_fait: boolean; nouveaux: number; soucis: number };
type Etat = { garde: boolean } | null;
export type ReleveServices = {
 etat: () => Promise<Etat>;
 planification: (request: Request) => Promise<Response | null>;
 ancien: (request: Request) => boolean;
 prendre: () => Promise<{ existe: boolean; cle: string | null }>;
 finir: (cle: string, reussi: boolean) => Promise<void>;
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
  finir: async (cle,reussi) => {await rpc('solidite_releve_finir',{_cle:cle,_reussi:reussi});},
  relever: pollSharedInboxes,
 };
}
export async function executerReleve(s: ReleveServices): Promise<ReleveResultat> {
 const prise=await s.prendre();
 if(prise.existe && !prise.cle) return {ok:true,deja_fait:true,nouveaux:0,soucis:0};
 let reussi=false;
 try {
  const resultat=resumerRapport(await s.relever());
  reussi=resultat.ok;
  if(resultat.soucis) console.error('Relevé : morceaux en erreur', {soucis:resultat.soucis});
  return resultat;
 } catch {
  console.error('Relevé : appel interrompu, aucune boîte confirmée');
  return {ok:false,deja_fait:false,nouveaux:0,soucis:1};
 } finally {if(prise.cle) await s.finir(prise.cle,reussi);}
}
function objet(v:unknown):Record<string,unknown> {return v!==null && typeof v==='object' ? v as Record<string,unknown> : {};}
export function resumerRapport(v:unknown):ReleveResultat {
 const rapport=objet(objet(v)['report']);
 let lues=0,soucis=0;
 for(const source of ['logistique','devis']) {
  const boite=objet(rapport[source]);
  if(typeof boite['fetched']==='number') {lues++;if(boite['error']) soucis++;}
  else soucis++;
  if(Array.isArray(boite['errors'])) soucis+=boite['errors'].length;
 }
 const outlook=objet(rapport['outlook']);
 if(outlook['error']) soucis++;
 if(Array.isArray(outlook['errors'])) soucis+=outlook['errors'].length;
 for(const [cle,etat] of Object.entries(objet(rapport['classement_pj']))) {
  if(cle==='error' || (typeof etat==='string' && (etat.startsWith('erreur:') || etat==='a_reprendre' || etat==='partiel' || etat==='error' || etat==='echec'))) soucis++;
 }
 const logistique=objet(rapport['logistique']);
 return {ok:lues>0,deja_fait:false,nouveaux:typeof logistique['inserted']==='number'?logistique['inserted']:0,soucis};
}
export async function traiterRelevePlanifie(request:Request,s=services()):Promise<Response>{
 try {
  const etat=await s.etat();
  const refus=await s.planification(request);
  if(refus && (etat?.garde || !s.ancien(request))) return refus;
  // Le callback ne livre aucun détail métier, même au caller planifié.
  const {ok,deja_fait,soucis}=await executerReleve(s);
  return Response.json({ok,deja_fait,soucis,...(!ok?{error:'Le relevé est indisponible'}:{})},{status:ok?200:503,headers:{'Cache-Control':'no-store'}});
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
