// Banc local : SQL exact, comptes fictifs, stockage en mémoire ; aucun accès aux données réelles.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { socle, A,M,B } from '../../src/lib/fil/__tests__/banc-fil';
import { recevoirFil, fichierFil, corbeilleFil } from '../../src/lib/fil/routes.server';
const db=new PGlite();await db.exec(socle);const absent=!!process.env['SANS_SQL'];if(!absent)await db.exec(readFileSync('docs/propositions/fil-1-a-approuver.sql','utf8'));
const fichiers=new Map<string,Uint8Array>();let file=Promise.resolve();const serialized=<T>(f:()=>Promise<T>):Promise<T>=>{const p=file.then(f,f);file=p.then(()=>undefined,()=>undefined);return p;};
const j=(x:unknown,status=200)=>Response.json(x,{status});
const jeton=(sub:string)=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub,role:'authenticated',exp:2147483647,iat:1700000000})).toString('base64url'),'fictif'].join('.');
const uid=(r:Request)=>{try{return JSON.parse(Buffer.from((r.headers.get('authorization')??'').split('.')[1]??'','base64url').toString()).sub as string;}catch{return '';}};
const rpc=async(r:Request,n:string,a:Record<string,unknown>)=>serialized(async()=>{const u=uid(r);const service=r.headers.get('authorization')==='Bearer essai-service';await db.exec('BEGIN');try{await db.query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[u,JSON.stringify({sub:u,role:'authenticated'})]);await db.exec(`SET LOCAL ROLE ${service?'service_role':u?'authenticated':'anon'}`);const keys=Object.keys(a);if(!/^[a-z_]+$/.test(n)||keys.some(k=>!/^_[a-z_]+$/.test(k)))throw Error('Refus');const q=`SELECT ${n}(${keys.map((k,i)=>`${k} := $${i+1}`).join(',')}) v`;const v=(await db.query<{v:unknown}>(q,keys.map(k=>typeof a[k]==='object'&&a[k]!==null?JSON.stringify(a[k]):a[k]))).rows[0]?.v;await db.exec('COMMIT');return j(v);}catch(e){await db.exec('ROLLBACK');return j({message:(e as Error).message,code:'P0001'},400);}});
Bun.serve({port:8102,hostname:'127.0.0.1',async fetch(r){const url=new URL(r.url),p=url.pathname;
 if(p==='/__banc/setup'){const mode=url.searchParams.get('mode')??'ouvert';if(!absent)await serialized(async()=>{await db.exec(`UPDATE fil_options SET etat='${mode}'; INSERT INTO fil_accords VALUES('${A}','2027-01-02','${A}'),('${M}','2027-01-02','${A}'),('${B}','2027-01-02','${A}') ON CONFLICT DO NOTHING;`);});return j({ok:true});}
 if(p==='/__banc/token')return j({access_token:jeton(url.searchParams.get('compte')??A)});
 if(p==='/__banc/count')return serialized(async()=>j((await db.query('SELECT count(*) n FROM fil_publications')).rows));
 if(p==='/auth/v1/user')return j({id:uid(r),role:'authenticated',email:'fictif@example.test',app_metadata:{},user_metadata:{}});
 if(p==='/auth/v1/.well-known/jwks.json')return j({keys:[]});
 if(p.startsWith('/rest/v1/rpc/'))return rpc(r,p.slice('/rest/v1/rpc/'.length),r.method==='GET'?{}:await r.json() as Record<string,unknown>);
 if(p==='/api/public/fil/envoi')return recevoirFil(r);if(p==='/api/public/fil/photo')return fichierFil(r);if(p==='/api/public/fil/corbeille')return corbeilleFil(r);
 const prefix='/storage/v1/object/affaires-photos/';if(p.startsWith(prefix)){const path=decodeURIComponent(p.slice(prefix.length));if(r.method==='POST'){const b=new Uint8Array(await r.arrayBuffer());if(fichiers.has(path))return j({message:'duplicate exists',statusCode:'409'},409);fichiers.set(path,b);await serialized(()=>db.query("INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('affaires-photos',$1,$2::jsonb)",[path,JSON.stringify({size:b.length,mimetype:'image/jpeg'})]));return j({Key:path});}}
 const sign='/storage/v1/object/sign/affaires-photos/';if(p.startsWith(sign)){const path=decodeURIComponent(p.slice(sign.length));if(r.method==='POST')return j({signedURL:`/object/sign/affaires-photos/${path}?token=fictif`});const b=fichiers.get(path);return b?new Response(b,{headers:{'content-type':'image/jpeg'}}):j({},404);}
 if(p==='/storage/v1/object/affaires-photos'&&r.method==='DELETE'){const x=await r.json() as {prefixes:string[]};x.prefixes.forEach(p=>fichiers.delete(p));return j([]);}
 return j({message:'Introuvable'},404);
}});console.log('Banc Fil fictif prêt sur 8102');
