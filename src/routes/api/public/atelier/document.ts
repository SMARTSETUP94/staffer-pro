import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
export const Route=createFileRoute('/api/public/atelier/document')({server:{handlers:{GET:async({request})=>{
 try {
  const params=Object.fromEntries(new URL(request.url).searchParams);
  const input=z.object({piece:z.string().uuid(),document:z.string().uuid(),metier:z.coerce.number().int().refine(n=>[1,2,3,4,5,9].includes(n))}).parse(params);
  const {screenPosteContext}=await import('@/lib/fabrication/ecran-runtime.server');const {hash,gateway,client}=await screenPosteContext();
  let document:Awaited<ReturnType<typeof gateway.documents>>['lignes'][number]|undefined,total=0;
  for(let debut=0;debut===0||debut<total;debut+=100){const p=await gateway.documents(hash,input.metier,input.piece,debut);total=p.total;if(total>2000)throw new Error('Trop de documents');document=p.lignes.find(d=>d.id===input.document);if(document)break;}
  if(!document)return new Response('Document non rattaché',{status:404,headers:{'Cache-Control':'no-store'}});
  const result=await client.storage.from('affaires-photos').download(document.storage_path);if(result.error||!result.data)throw new Error('Document absent');
  const blob=result.data;const size=blob.size;const range=request.headers.get('range');let start=0,end=size-1,status=200;
  if(range){const match=/^bytes=(\d*)-(\d*)$/.exec(range);if(!match)return new Response(null,{status:416});
   const from=match[1],to=match[2];if(!from){start=Math.max(0,size-Number(to));}else{start=Number(from);if(to)end=Math.min(end,Number(to));}
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>end||start>=size)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${size}`}});status=206;
  }
  const headers=new Headers({'Content-Type':document.mime_type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Content-Length':String(end-start+1),'Content-Disposition':`inline; filename*=UTF-8''${encodeURIComponent(document.filename)}`,'Content-Security-Policy':"sandbox; default-src 'none'; img-src 'self' blob:; style-src 'unsafe-inline'"});
  if(status===206)headers.set('Content-Range',`bytes ${start}-${end}/${size}`);
  return new Response(blob.slice(start,end+1).stream(),{status,headers});
 }catch{return new Response('Accès écran refusé',{status:401,headers:{'Cache-Control':'no-store'}});}
}}}});
