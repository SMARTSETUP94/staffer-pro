import { beforeEach,afterEach,describe,it,expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { createIsolatedDatabase } from '../../../../e2e/fabrication/isolated-db';
import { hashScreenToken } from '../ecran-core.server';
import { joursPlanning,metiersPlanning,vueApresInactivite,PLANNING_REFRESH_MS,screenPlanningSchema,type ScreenPlanning } from '../ecran-planning';
import { FIXTURE_SQL } from './fixture';
import { PLANNING_FIXTURE_SQL } from './planning-fixture';

describe('Planning écran — règles de Gabin',()=>{
 it('trois jours glissants à partir du jour courant',()=>expect(joursPlanning('2026-11-30',[])).toEqual(['2026-11-30','2026-12-01','2026-12-02']));
 it('week-end vide sauté',()=>expect(joursPlanning('2026-11-27',[])).toEqual(['2026-11-27','2026-11-30','2026-12-01']));
 it('samedi affecté affiché',()=>expect(joursPlanning('2026-11-27',['2026-11-28'])).toEqual(['2026-11-27','2026-11-28','2026-11-30']));
 it('dimanche affecté affiché',()=>expect(joursPlanning('2026-11-29',['2026-11-29'])).toEqual(['2026-11-29','2026-11-30','2026-12-01']));
 it('retour après deux minutes exactement',()=>{expect(vueApresInactivite('planning',119999)).toBe('planning');expect(vueApresInactivite('planning',120000)).toBe('objets');});
 it('actualisation toutes les 30 secondes',()=>expect(PLANNING_REFRESH_MS).toBe(30000));
 it('métier du poste en premier',()=>{
  const row={date:'2026-11-30',prenom:'Alice',initiale:'M',metier_id:3,chantier_code:'6064',chantier_nom:'Projet',couleur:0,chef:false};
  expect(metiersPlanning([{...row,metier_id:1},row],3)).toEqual([3,1]);
 });
});
let bank:Awaited<ReturnType<typeof createIsolatedDatabase>>;
let hash:string;
const read=()=>bank.gateway.planning(hash,3);
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date());
describe('Planning écran — migration exacte dans PostgreSQL jetable',()=>{
 beforeEach(async()=>{bank=await createIsolatedDatabase(process.cwd());const poste=bank.postes[0];if(!poste)throw new Error('Poste absent');hash='b'.repeat(64);await bank.gateway.pair(await hashScreenToken(poste.ticket),hash);},30000);
 afterEach(async()=>{await bank?.close();});
 it('une ligne par personne, par jour et par affaire, sans demi-journée ni absence',async()=>{const p=await read();
  expect(p.lignes).toHaveLength(9);for(const n of ['Alice','Bruno','Camille'])expect(p.lignes.filter(x=>x.prenom===n)).toHaveLength(3);
  expect(JSON.stringify(p)).not.toMatch(/demi_journee|absent|AM|PM|JOURNEE/);expect(JSON.stringify(p)).not.toContain('MOTIF_SECRET');});
 it('absence validée d’une demi-journée : la personne reste présente ce jour-là',async()=>{const p=await read();expect(p.lignes.filter(x=>x.prenom==='Camille'&&x.date===today())).toHaveLength(1);});
 it('absence validée sur la journée entière : la personne n’apparaît pas ce jour-là',async()=>{await bank.db.exec("UPDATE absences SET demi_journee='JOURNEE'");const p=await read();expect(p.lignes.filter(x=>x.prenom==='Camille'&&x.date===today())).toHaveLength(0);expect(p.lignes.filter(x=>x.prenom==='Camille')).toHaveLength(2);});
 it('absence validée couvrant la seule demi-journée affectée : retirée',async()=>{await bank.db.exec("UPDATE absences SET demi_journee='AM',employe_id='00000000-0000-0000-0000-000000000101'");const p=await read();expect(p.lignes.filter(x=>x.prenom==='Alice'&&x.date===today())).toHaveLength(0);});
 it('absence non validée ne retire personne',async()=>{await bank.db.exec("UPDATE absences SET valide=false,demi_journee='JOURNEE'");expect((await read()).lignes).toHaveLength(9);});
 it('terrain et montages exclus',async()=>{await bank.db.exec("UPDATE assignations SET pole_planning='terrain'");expect((await read()).lignes).toEqual([]);});
 it('affaire masquée côté objets, non signée ou sans affichage : les personnes apparaissent quand même',async()=>{
  await bank.db.exec("UPDATE fabrication_affichages SET affiche=false;UPDATE affaires SET phase='opportunite'");expect((await read()).lignes).toHaveLength(9);
  await bank.db.exec('DELETE FROM fabrication_affichages');expect((await read()).lignes).toHaveLength(9);});
 it('affaire archivée exclue',async()=>{await bank.db.exec('UPDATE affaires SET archived_at=now()');expect((await read()).lignes).toEqual([]);});
 it('affectations refusées exclues',async()=>{await bank.db.exec("UPDATE assignations SET statut_confirmation='refusee'");expect((await read()).lignes).toEqual([]);});
 it('couleur par rang de numéro dans la fenêtre, stable pour une affaire, modulo 12 au-delà',async()=>{
  await bank.db.exec(`INSERT INTO affaires(id,phase,numero,nom) SELECT ('00000000-0000-0000-0001-'||lpad(n::text,12,'0'))::uuid,'opportunite','A'||lpad(n::text,2,'0'),'Affaire '||n FROM generate_series(1,13) n;
   INSERT INTO assignations(employe_id,affaire_id,metier_id,date,demi_journee,pole_planning) SELECT '00000000-0000-0000-0000-000000000101',('00000000-0000-0000-0001-'||lpad(n::text,12,'0'))::uuid,3,(clock_timestamp() AT TIME ZONE 'Europe/Paris')::date,'JOURNEE','atelier' FROM generate_series(1,13) n;`);
  const p=await read();const teintes=new Map<string,Set<number>>();for(const x of p.lignes){const set=teintes.get(x.chantier_code)??new Set<number>();set.add(x.couleur);teintes.set(x.chantier_code,set);}
  for(const set of teintes.values())expect(set.size).toBe(1);
  const codes=[...teintes.keys()].sort();expect(codes).toHaveLength(14);
  codes.forEach((code,rang)=>expect([...teintes.get(code)!][0]).toBe(rang%12));});
 it('chef du jour transmis mais jamais déduit',async()=>{expect((await read()).lignes.every(x=>x.chef===false)).toBe(true);await bank.db.exec("UPDATE assignations SET est_chef_jour=true WHERE employe_id='00000000-0000-0000-0000-000000000101'");const p=await read();expect(new Set(p.lignes.filter(x=>x.chef).map(x=>x.prenom))).toEqual(new Set(['Alice']));});
 it('empreinte inconnue et métier hors atelier refusés ; un autre métier de l’atelier est lisible',async()=>{await expect(bank.gateway.planning('d'.repeat(64),3)).rejects.toThrow();await expect(bank.gateway.planning(hash,7)).rejects.toThrow();expect((await bank.gateway.planning(hash,1)).total).toBeGreaterThan(0);});
 it('révocation bloque le planning',async()=>{await bank.db.exec('UPDATE fabrication_ecran_sessions SET revoque_le=now()');await expect(read()).rejects.toThrow();});
 it('pagination relit toutes les lignes sans doublons',async()=>{const first=await bank.rpc('fabrication_ecran_planning_couleurs',{_empreinte:hash,_metier:3,_debut:0,_limite:2}) as ScreenPlanning;expect(first.total).toBeGreaterThan(2);const next=await bank.rpc('fabrication_ecran_planning_couleurs',{_empreinte:hash,_metier:3,_debut:2,_limite:2}) as ScreenPlanning;expect(first.lignes).toHaveLength(2);expect(next.lignes).toHaveLength(2);expect(JSON.stringify(first.lignes)).not.toEqual(JSON.stringify(next.lignes));});
 it('les comptes humains et anonymes ne peuvent invoquer le lecteur',async()=>{const r=await bank.db.query<{autorise:boolean}>("SELECT has_function_privilege('anon','fabrication_ecran_planning_couleurs(text,integer,integer,integer)','EXECUTE') OR has_function_privilege('authenticated','fabrication_ecran_planning_couleurs(text,integer,integer,integer)','EXECUTE') autorise");expect(r.rows[0]?.autorise).toBe(false);});
 it('la migration seule ne modifie pas les données',async()=>{
  const db=new PGlite();try{await db.exec(FIXTURE_SQL);await db.exec(PLANNING_FIXTURE_SQL);await db.exec(readFileSync('docs/propositions/fabrication-ecran-planning-couleur-chef-additif.sql','utf8'));const r=await db.query<{n:number}>('SELECT count(*)::int n FROM assignations');expect(r.rows[0]?.n).toBe(0);}finally{await db.close();}
 });
});