// PostgreSQL jetable local seulement. Ne lit aucun paramètre PG* du projet.
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { socle, id, A, M, B, CH } from '../../src/lib/fil/__tests__/banc-fil';
const connexion={host:'127.0.0.1',port:55439,user:'nobody',max:4,ssl:false};
const gestion=new Pool({...connexion,database:'postgres'});const nom=`fil_essai_${Date.now()}`;await gestion.query(`CREATE DATABASE ${nom}`);
const pool=new Pool({...connexion,database:nom});
const sql=readFileSync('docs/propositions/fil-1-a-approuver.sql','utf8');
const retour=sql.split('\n').filter(l=>l.startsWith('--RETOUR ')).map(l=>l.slice(9)).join('\n');
async function comme(u:string,q:string,args:unknown[]=[]){const c=await pool.connect();try{await c.query('BEGIN');await c.query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims','{}',true)",[u]);await c.query('SET LOCAL ROLE authenticated');const r=await c.query(q,args);await c.query('COMMIT');return r.rows;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
const photo=`fil/${M}/${id(20)}/${'a'.repeat(64)}.jpg`;
try{
 await pool.query(socle.replace(/CREATE ROLE (anon|authenticated|service_role);/g,(_,r)=>`DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='${r}') THEN CREATE ROLE ${r}; END IF; END $$;`));const avant=(await pool.query("SELECT md5(string_agg(pg_get_functiondef(oid),'' ORDER BY oid::regprocedure::text)) v FROM pg_proc WHERE pronamespace='public'::regnamespace")).rows[0].v;
 await pool.query(sql);await comme(A,'SELECT fil_reglages($1)',[{etat:'ouvert'}]);for(const u of [A,M,B])await comme(A,'SELECT fil_reglages($1)',[{accord_personne:u,accord_date:'2027-01-02'}]);
 await pool.query("INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('affaires-photos',$1,'{\"mimetype\":\"image/jpeg\",\"size\":123}')",[photo]);
 const poster=()=>comme(M,'SELECT fil_poster($1,$2,$3,$4) id',[id(20),CH,'Décor collectif',JSON.stringify([{chemin:photo}])]);
 const posts=await Promise.all([poster(),poster()]);assert.equal(posts[0]?.[0].id,posts[1]?.[0].id);const p=posts[0]?.[0].id as string;
 assert.equal((await pool.query('SELECT count(*)::int n FROM fil_publications')).rows[0].n,1);console.log('1 OK PostgreSQL : deux publications simultanées, une seule ligne');
 await Promise.all([21,22].map(n=>comme(M,'SELECT fil_geste($1,$2)',[id(n),JSON.stringify({genre:'clou',id:p,valeur:true})])));assert.equal((await pool.query('SELECT count(*)::int n FROM fil_clous')).rows[0].n,1);console.log('2 OK PostgreSQL : deux clous simultanés, un seul clou');
 const f=(await pool.query('SELECT id FROM fil_photos')).rows[0].id;
 await Promise.all([comme(M,'SELECT fil_geste($1,$2)',[id(23),JSON.stringify({genre:'retrait',id:f})]),comme(B,'SELECT fil_geste($1,$2)',[id(24),JSON.stringify({genre:'retrait',id:f})]).catch(e=>{assert.match(e.message,/retirée/);})]);assert.equal((await pool.query('SELECT etat FROM fil_photos')).rows[0].etat,'retrait');console.log('3 OK PostgreSQL : demandes de retrait simultanées, photo cachée');
 await pool.query(retour);const apres=(await pool.query("SELECT md5(string_agg(pg_get_functiondef(oid),'' ORDER BY oid::regprocedure::text)) v FROM pg_proc WHERE pronamespace='public'::regnamespace")).rows[0].v;assert.equal(apres,avant);console.log('4 OK PostgreSQL : retour des fonctions à l’identique');
}finally{await pool.end();await gestion.query(`DROP DATABASE ${nom}`);await gestion.end();}
