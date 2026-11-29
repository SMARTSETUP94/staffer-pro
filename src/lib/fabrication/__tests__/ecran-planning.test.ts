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
 it('actualisation toutes les deux minutes',()=>expect(PLANNING_REFRESH_MS).toBe(120000));
 it('DTO refuse les motifs et noms complets ajoutés',()=>{
  const row={date:'2026-11-30',demi_journee:'AM',prenom:'Alice',initiale:'M',metier_id:3,chantier_code:'6064',chantier_nom:'Projet',absent:false};
  const dto={jours:['2026-11-30','2026-12-01','2026-12-02'],total:1,lignes:[row]};
  expect(screenPlanningSchema.safeParse(dto).success).toBe(true);
  for(const field of ['nom','motif','telephone','taux','heures','salaire','contrat','prix'])expect(screenPlanningSchema.safeParse({...dto,lignes:[{...row,[field]:'SECRET'}]}).success).toBe(false);
  expect(metiersPlanning([{...row,demi_journee:'AM',metier_id:1},{...row,demi_journee:'AM'}],3)).toEqual([3,1]);
 });
});
let bank:Awaited<ReturnType<typeof createIsolatedDatabase>>;
let hash:string;
const read=()=>bank.gateway.planning(hash,3);
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date());
describe('Planning écran — migration exacte dans PostgreSQL jetable',()=>{
 beforeEach(async()=>{bank=await createIsolatedDatabase(process.cwd());const poste=bank.postes[0];if(!poste)throw new Error('Poste absent');hash='b'.repeat(64);await bank.gateway.pair(await hashScreenToken(poste.ticket),hash);},30000);
 afterEach(async()=>{await bank?.close();});
 it('matin et après-midi respectés, journée éclatée',async()=>{const p=await read();expect(p.lignes.filter(x=>x.prenom==='Alice')).toHaveLength(3);expect(p.lignes.filter(x=>x.prenom==='Bruno')).toHaveLength(3);expect(p.lignes.filter(x=>x.prenom==='Alice').every(x=>x.demi_journee==='AM')).toBe(true);expect(p.lignes.filter(x=>x.prenom==='Bruno').every(x=>x.demi_journee==='PM')).toBe(true);expect(p.lignes.filter(x=>x.prenom==='Camille'&&x.date===today())).toHaveLength(2);});
 it('absence validée retire seulement la demi-journée concernée et ne livre pas le motif',async()=>{const p=await read();expect(p.lignes.find(x=>x.prenom==='Camille'&&x.date===today()&&x.demi_journee==='AM')?.absent).toBe(false);expect(p.lignes.find(x=>x.prenom==='Camille'&&x.date===today()&&x.demi_journee==='PM')).toMatchObject({absent:true,chantier_code:'',chantier_nom:''});expect(JSON.stringify(p)).not.toContain('MOTIF_SECRET');});
 it('absence non validée ne retire personne',async()=>{await bank.db.exec('UPDATE absences SET valide=false');const p=await read();expect(p.lignes).toHaveLength(12);expect(p.lignes.every(x=>!x.absent)).toBe(true);});
 it('terrain et montages exclus',async()=>{await bank.db.exec("UPDATE assignations SET pole_planning='terrain'");expect((await read()).lignes).toEqual([]);});
 it('choix manuel masqué reste prioritaire',async()=>{await bank.db.exec('UPDATE fabrication_affichages SET affiche=false');expect((await read()).lignes).toEqual([]);});
 it('affectations refusées exclues',async()=>{await bank.db.exec("UPDATE assignations SET statut_confirmation='refusee'");expect((await read()).lignes).toEqual([]);});
 it('empreinte inconnue et métier non appairé refusés',async()=>{await expect(bank.gateway.planning('d'.repeat(64),3)).rejects.toThrow();await expect(bank.gateway.planning(hash,1)).rejects.toThrow();});
 it('révocation bloque le planning',async()=>{await bank.db.exec('UPDATE fabrication_ecran_sessions SET revoque_le=now()');await expect(read()).rejects.toThrow();});
 it('pagination relit toutes les lignes sans doublons',async()=>{const first=await bank.rpc('fabrication_ecran_planning',{_empreinte:hash,_metier:3,_debut:0,_limite:2}) as ScreenPlanning;expect(first.total).toBeGreaterThan(2);const next=await bank.rpc('fabrication_ecran_planning',{_empreinte:hash,_metier:3,_debut:2,_limite:2}) as ScreenPlanning;expect(first.lignes).toHaveLength(2);expect(next.lignes).toHaveLength(2);expect(JSON.stringify(first.lignes)).not.toEqual(JSON.stringify(next.lignes));});
 it('les comptes humains et anonymes ne peuvent invoquer le lecteur',async()=>{const r=await bank.db.query<{autorise:boolean}>("SELECT has_function_privilege('anon','fabrication_ecran_planning(text,integer,integer,integer)','EXECUTE') OR has_function_privilege('authenticated','fabrication_ecran_planning(text,integer,integer,integer)','EXECUTE') autorise");expect(r.rows[0]?.autorise).toBe(false);});
 it('la migration seule ne modifie pas les données',async()=>{
  const db=new PGlite();try{await db.exec(FIXTURE_SQL);await db.exec(PLANNING_FIXTURE_SQL);await db.exec(readFileSync('docs/propositions/fabrication-ecran-planning-additif.sql','utf8'));const r=await db.query<{n:number}>('SELECT count(*)::int n FROM assignations');expect(r.rows[0]?.n).toBe(0);}finally{await db.close();}
 });
});