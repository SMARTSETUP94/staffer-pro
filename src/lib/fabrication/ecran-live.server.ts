import { SCREEN_CONTROL_MS } from './ecran-contracts';
export interface ScreenLiveSource {
 verify():Promise<boolean>;
 subscribe(onChange:()=>void,onReady:()=>void,onFailure:()=>void):Promise<()=>void>;
}
// Per HTTP connection only; no global session or business-state cache.
export function screenLiveStream(source:ScreenLiveSource,signal:AbortSignal,controlMs=SCREEN_CONTROL_MS,maxMs=120_000) {
 let stop=()=>{};
 return new ReadableStream<Uint8Array>({
  start(controller) {
   let ended=false;let dispose: (()=>void)|undefined;let debounce:ReturnType<typeof setTimeout>|undefined;
   let checking=false;
   const encoder=new TextEncoder();
   const send=(event:string)=>{if(!ended)controller.enqueue(encoder.encode(`event: ${event}\ndata: {}\n\n`));};
   const heartbeat=setInterval(()=>{void verify(false);},controlMs);
   const lifetime=setTimeout(()=>{send('reconnect');stop();},maxMs);
   stop=()=>{if(ended)return;ended=true;clearInterval(heartbeat);clearTimeout(lifetime);if(debounce)clearTimeout(debounce);dispose?.();signal.removeEventListener('abort',stop);try{controller.close();}catch{/* disconnected */}};
   async function verify(changed:boolean) {
    if(checking||ended)return;checking=true;
    try {if(!await source.verify()){send('revoked');stop();}else send(changed?'reload':'heartbeat');}
    catch {send('offline');stop();}finally{checking=false;}
   }
   signal.addEventListener('abort',stop,{once:true});
   if(signal.aborted){stop();return;}
   void source.subscribe(()=>{if(debounce)clearTimeout(debounce);debounce=setTimeout(()=>{void verify(true);},150);},()=>{send('ready');void verify(true);},()=>{send('offline');stop();}).then(d=>{if(ended)d();else dispose=d;}).catch(()=>{send('offline');stop();});
  },
  cancel(){stop();},
 });
}
