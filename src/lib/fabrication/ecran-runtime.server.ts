import { getCookie,setCookie,getRequest } from '@tanstack/react-start/server';
import { createScreenGateway,hashScreenToken,ScreenAccessError,estRevocation,type ScreenRPC } from './ecran-core.server';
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
  const {data,error}=await supabaseAdmin.rpc(name,args as never);
  if(error)throw new ScreenAccessError('Accès écran refusé ou opération indisponible',error.code);return data;
 }});
 const identity=await gateway.identity(hash);
 screenCookie(token);
 return {hash,identity,gateway,client:supabaseAdmin};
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
 try{return {identity:(await screenContext()).identity,etat:'active' as const};}
 catch(error){
  if(error instanceof ScreenAccessError&&error.code==='absente')return {identity:null,etat:'absente' as const};
  return {identity:null,etat:estRevocation(error)?'revoquee' as const:'indisponible' as const};
 }
}
