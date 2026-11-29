import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
export const Route=createFileRoute('/api/public/atelier/direct')({server:{handlers:{GET:async({request})=>{
 try {
  const metier=z.coerce.number().int().refine(n=>[1,2,3,4,5,9].includes(n)).parse(new URL(request.url).searchParams.get('metier'));
  const {screenContext,makeScreenRealtimeClient}=await import('@/lib/fabrication/ecran-runtime.server');
  const {estRevocation}=await import('@/lib/fabrication/ecran-core.server');
  const {hash,identity,gateway}=await screenContext();if(!identity.metier_ids.some(m=>m===metier))throw new Error('Métier refusé');
  const {screenLiveStream}=await import('@/lib/fabrication/ecran-live.server');
  const realtime=makeScreenRealtimeClient();
  const stream=screenLiveStream({
   verify:async()=>{try{const current=await gateway.identity(hash);return current.metier_ids.some(m=>m===metier);}catch(error){if(estRevocation(error))return false;throw error;}},
   subscribe:async(change,ready,fail)=>{
    let count=0;const subscriptions=[`fabrication:metier:${metier}`,`fabrication:poste:${identity.poste_id}`].map(topic=>realtime.channel(topic,{config:{private:true}}).on('broadcast',{event:topic.includes(':poste:')?'controle':'changement'},change).subscribe(status=>{if(status==='SUBSCRIBED'){count++;if(count===2)ready();}else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')fail();}));
    return ()=>{void Promise.all(subscriptions.map(channel=>realtime.removeChannel(channel))).finally(()=>realtime.realtime.disconnect());};
   },
  },request.signal);
  return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch{return new Response('Accès écran refusé',{status:401,headers:{'Cache-Control':'no-store'}});}
}}}});
