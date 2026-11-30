import { getCookie,setCookie,getRequest } from '@tanstack/react-start/server';
import { createScreenGateway,hashScreenToken,newScreenToken,ScreenAccessError,estRevocation,FONCTION_ABSENTE,type ScreenRPC } from './ecran-core.server';
import { resumeNavigateur } from './ecran-contracts';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
export const SCREEN_COOKIE='setup_atelier_session';
export function screenOriginGuard(request:Request) {
 const origin=request.headers.get('origin');
 if(!origin||origin!==new URL(request.url).origin)throw new Error('Origine refusée');
}
export function screenCookie(token:string) {
 setCookie(SCREEN_COOKIE,token,{httpOnly:true,secure:true,sameSite:'none',path:'/',maxAge:30*24*60*60});
}
export async function screenContext() {
 const token=getCookie(SCREEN_COOKIE);
 if(!token||!/^[0-9a-f]{64}$/.test(token))throw new ScreenAccessError('Session écran requise','absente');
 const hash=await hashScreenToken(token);
 // Privileged client only inside server request. Every fixed RPC authenticates this opaque session.
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const gateway=createScreenGateway({rpc:async(name:ScreenRPC,args)=>{
  const {data,error}=await supabaseAdmin.rpc(name as never,args as never);
  if(error)throw new ScreenAccessError('Accès écran refusé ou opération indisponible',error.code);return data as unknown;
 }});
 const {vue,...identity}=await gateway.session(hash);
 screenCookie(token);
 return {hash,identity,vue,gateway,client:supabaseAdmin};
}
/** Contexte d'un poste de fabrication : l'écran d'entrée (« Qui est où – Atelier ») n'a accès qu'au planning. */
export async function screenPosteContext() {
 const context=await screenContext();
 if(context.vue!=='poste')throw new ScreenAccessError('Écran d’entrée : planning uniquement','entree');
 return context;
}
/** Ouvre l'écran par lien permanent : reprend la session du navigateur si elle vient de ce lien, sinon en crée une (journalisée). Le jeton n'est jamais journalisé. */
export async function screenOpenLink(jeton:string) {
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const gateway=createScreenGateway({rpc:async(name:ScreenRPC,args)=>{
  const {data,error}=await supabaseAdmin.rpc(name as never,args as never);
  if(error)throw new ScreenAccessError('Lien indisponible',error.code);return data as unknown;
 }});
 try{
  const actuel=getCookie(SCREEN_COOKIE);const actuelValide=actuel&&/^[0-9a-f]{64}$/.test(actuel)?actuel:null;
  const nouveau=newScreenToken();
  const ouverture=await gateway.openLink(await hashScreenToken(jeton),actuelValide?await hashScreenToken(actuelValide):null,await hashScreenToken(nouveau),resumeNavigateur(getRequest().headers.get('user-agent')));
  const token=ouverture.nouvelle||!actuelValide?nouveau:actuelValide;
  const {vue,...identity}=await gateway.session(await hashScreenToken(token));
  screenCookie(token);
  return {identity,vue,etat:'active' as const};
 }catch(error){
  // 42501 = lien régénéré ou poste désactivé ; fonction absente = lien permanent pas encore en service.
  const refuse=error instanceof ScreenAccessError&&(error.code==='42501'||error.code===FONCTION_ABSENTE);
  return {identity:null,vue:'poste' as const,etat:refuse?'revoquee' as const:'indisponible' as const};
 }
}
export function screenWriteGuard(){screenOriginGuard(getRequest());}
export function makeScreenRealtimeClient() {
 // Per-connection client: identical private topics must not reuse a globally subscribed channel.
 const url=process.env['SUPABASE_URL'];const key=process.env['SUPABASE_SERVICE_ROLE_KEY'];
 if(!url||!key)throw new Error('Connexion temps réel indisponible');
 return createClient<Database>(url,key,{auth:{persistSession:false,autoRefreshToken:false},realtime:{params:{eventsPerSecond:2}}});
}
/** État de la session du poste : seule une révocation confirmée par la base (ou un cookie absent) fait quitter l'écran. */
export async function screenSessionState() {
 try{const context=await screenContext();return {identity:context.identity,vue:context.vue,etat:'active' as const};}
 catch(error){
  if(error instanceof ScreenAccessError&&error.code==='absente')return {identity:null,vue:'poste' as const,etat:'absente' as const};
  return {identity:null,vue:'poste' as const,etat:estRevocation(error)?'revoquee' as const:'indisponible' as const};
 }
}
