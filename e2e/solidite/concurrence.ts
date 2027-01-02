// Seulement PostgreSQL jetable local ; ne lit aucune variable PG* du projet.
import {Pool} from 'pg';
import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import {socle} from '../../src/lib/solidite/__tests__/socle';
const configuration={host:'127.0.0.1',port:55439,user:'nobody',ssl:false,max:2};
const gestion=new Pool({...configuration,database:'postgres'});const nom=`solidite_essai_${Date.now()}`;
await gestion.query(`CREATE DATABASE ${nom}`);const pool=new Pool({...configuration,database:nom});
const sql=readFileSync('docs/propositions/solidite-1-a-approuver.sql','utf8');
const retour=sql.split('\n').filter(l=>l.startsWith('--RETOUR ')).map(l=>l.slice(9)).join('\n');
try {
 await pool.query(socle.replace(/CREATE ROLE (anon|authenticated|service_role);/g,(_,r)=>`DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='${r}') THEN CREATE ROLE ${r}; END IF; END $$;`));
 await pool.query(retour.slice(retour.indexOf('CREATE OR REPLACE FUNCTION'),retour.indexOf('DROP FUNCTION')));
 const empreinte=async()=> (await pool.query("SELECT md5(string_agg(pg_get_functiondef(oid)||coalesce(proacl::text,''),'' ORDER BY proname)) v FROM pg_proc WHERE proname IN('opportunites_planning_lire','suivi_ecarts_lire')")).rows[0].v;
 const avant=await empreinte();await pool.query(sql);
 async function prendre(){const c=await pool.connect();try{await c.query('BEGIN; SET LOCAL ROLE service_role');const r=await c.query('SELECT solidite_releve_prendre() v');await c.query('COMMIT');return r.rows[0].v as string|null;}finally{c.release();}}
 const prises=await Promise.all([prendre(),prendre()]);assert.equal(prises.filter(Boolean).length,1);console.log('1 OK : deux prises simultanées, une seule autorisation de travail');
 const cle=prises.find(Boolean);await pool.query('SELECT solidite_releve_finir($1)',[cle]);assert.equal(await prendre(),null);console.log('2 OK : une minute sans nouveau relevé');
 await pool.query(retour);assert.equal(await empreinte(),avant);console.log('3 OK : définitions et grants restaurés exactement');
}finally{await pool.end();await gestion.query(`DROP DATABASE ${nom}`);await gestion.end();}
