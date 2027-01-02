import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCapability } from '@/hooks/use-capability';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/integrations/supabase/client';
import type { AccesFil, BrouillonFil } from './types';
export async function rpcFil<T>(n: string, args: Record<string,unknown> = {}): Promise<T> {
  const {data,error} = await (supabase.rpc as unknown as (n:string,a:Record<string,unknown>)=>PromiseLike<{data:unknown;error:{message:string}|null}>).call(supabase,n,args);
  if(error) throw new Error(error.message); return data as T;
}
export function useFilAcces(){
  const cap=useCapability('fil.voir'); const {user}=useAuth();
  return useQuery({queryKey:['fil','acces',user?.id],enabled:cap&&!!user,staleTime:Infinity,retry:false,refetchOnWindowFocus:q=>q.state.data?.voir===true,queryFn:()=>rpcFil<AccesFil>('fil_etat')});
}
export function useRelireFil(){const q=useQueryClient();return ()=>q.invalidateQueries({queryKey:['fil']});}
async function headers(){ const {data}=await supabase.auth.getSession();if(!data.session)throw new Error('Reconnectez-vous.');return {Authorization:`Bearer ${data.session.access_token}`}; }
export async function lirePhotoFil(id:string):Promise<Blob>{const r=await fetch(`/api/public/fil/photo?id=${encodeURIComponent(id)}`,{headers:await headers(),cache:'no-store'});if(!r.ok)throw new Error('Photo retirée ou fil fermé.');return r.blob();}
export async function posterFil(b:BrouillonFil){
  // Aucun octet photo ne part avant que la base ait accepté le chantier/client et le texte.
  await rpcFil('fil_preparer',{_affaire:b.affaire,_texte:b.texte});
  const form=new FormData();form.set('cle',b.cle);form.set('affaire',b.affaire??'');form.set('texte',b.texte);b.photos.forEach((p,i)=>form.append('photo',p,`photo-${i+1}.jpg`));
  const r=await fetch('/api/public/fil/envoi',{method:'POST',headers:await headers(),body:form,cache:'no-store'});
  const data=await r.json() as {id?:string;refus?:string};if(!r.ok||data.refus||!data.id)throw new Error(data.refus??'Envoi interrompu. Les photos restent sur cet appareil.');return data.id;
}
export async function viderPhotoFil(id:string){const r=await fetch('/api/public/fil/corbeille',{method:'POST',headers:{...await headers(),'Content-Type':'application/json'},body:JSON.stringify({id})});if(!r.ok)throw new Error('La corbeille n’a pas été vidée.');}
