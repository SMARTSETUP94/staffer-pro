import {describe,it,expect,beforeAll,afterAll} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {FIXTURE_SQL,SEED_SQL,AFFAIRE,DEVIS,LIGNE,POSTE} from './fixture';
import {quantiteFabrication,uniteVenteLibelle,nomRepere,dimensionsCompletes,chantierAVenir,evenementAtelier} from '../helpers';
describe('Recette 6064 — règles pures',()=>{
 it.each(['u','ens','pce'])('unité comptable %s préserve la quantité',unite=>expect(quantiteFabrication(11,unite)).toBe(11));
 it.each(['ml','m²','m³','h','forfait'])('unité non comptable %s devient un lot',unite=>expect(quantiteFabrication(120,unite)).toBe(1));
 it('120 ml et 180 m² deviennent deux lots',()=>{expect(quantiteFabrication(120,uniteVenteLibelle('Glissières (prix au mètre linéaire)'))).toBe(1);expect(quantiteFabrication(180,uniteVenteLibelle('Lino (prix au m²)'))).toBe(1);});
 it('ne déduit pas l’unité du matériau ou des cotes',()=>expect(uniteVenteLibelle('Modules 2500 x 2500 mm')).toBe('u'));
 it('nettoie la liste de codes sans perdre le nom ni le code individuel',()=>{expect(nomRepere('Modules arrondis niveau 1 – 02A, 03A, 06A, 11B-bis','02A')).toBe('Modules arrondis niveau 1');expect(nomRepere('02A Modules arrondis niveau 1 – 02A, 03A','02A')).toBe('Modules arrondis niveau 1');expect(nomRepere('Module niveau 1 01A – grand module droit 3500 x 1800 mm',null)).toContain('3500 x 1800 mm');});
 it('1850 isolé n’est pas une dimension complète',()=>expect(dimensionsCompletes('1850')).toBeNull());
 it('garde L × l et L × l × h',()=>{expect(dimensionsCompletes('2205 × 995')).toBe('2205 × 995');expect(dimensionsCompletes('2500 × 1850 × 650 mm')).toBe('2500 × 1850 × 650 mm');});
 it('chantier avec pièce à faire reste dans À venir même après montage',()=>expect(chantierAVenir({date_montage:'2026-11-01',metiers:[{total:8,terminees:7}]},'2026-11-29')).toBe(true));
 it('chantier terminé ancien sort du filtre À venir',()=>expect(chantierAVenir({date_montage:'2026-11-01',metiers:[{total:8,terminees:8}]},'2026-11-29')).toBe(false));
 it('historique atelier inclut terminé, rouvert et signalement, pas création ou éclatement',()=>{for(const e of ['termine','rouvert','signalement'])expect(evenementAtelier(e)).toBe(true);for(const e of ['cree','eclate'])expect(evenementAtelier(e)).toBe(false);});
});
let db:PGlite;
beforeAll(async()=>{db=new PGlite();await db.exec(FIXTURE_SQL);await db.exec(readFileSync('docs/propositions/fabrication-etape-1-v2.sql','utf8'));await db.exec(readFileSync('docs/propositions/fabrication-quantites-sources-additif.sql','utf8'));await db.exec(readFileSync('docs/propositions/fabrication-reprise-correction-a-approuver.sql','utf8'));await db.exec(SEED_SQL);},30000);
afterAll(async()=>{await db.close();});
async function rows(sql:string,args:unknown[]=[]){return (await db.query<Record<string,unknown>>(sql,args)).rows;}
describe('Proposition SQL — PostgreSQL jetable seulement',()=>{
 it('ml reprend un lot, maintient 120 h et ne reprend pas BE sans métier',async()=>{
 await db.exec('BEGIN');try{
 await db.query(`UPDATE devis_lignes SET quantite=120,libelle='Glissières (prix au mètre linéaire)' WHERE id=$1`,[LIGNE]);
 await db.query(`UPDATE devis_heures SET heures=1,par_unite=true WHERE ligne_id=$1`,[LIGNE]);
 await db.query(`INSERT INTO devis_lignes(id,devis_id,libelle,quantite,ordre) VALUES ('00000000-0000-0000-0000-000000000099',$1,'Bureau d’études',1,2)`,[DEVIS]);
 await db.query(`UPDATE devis SET statut_redaction='valide' WHERE id=$1`,[DEVIS]);await db.query(`UPDATE affaires SET phase='signe' WHERE id=$1`,[AFFAIRE]);
 const p=await rows('SELECT quantite FROM fabrication_pieces');expect(p).toHaveLength(1);expect(Number(p[0]?.['quantite'])).toBe(1);
 const h=await rows('SELECT heures_unite FROM fabrication_piece_heures');expect(Number(h[0]?.['heures_unite'])).toBe(120);
 const meta=await rows(`SELECT fabrication_quantites_sources_lire($1,ARRAY(SELECT id FROM fabrication_pieces)) AS result`,[AFFAIRE]);expect(meta[0]?.['result']).toEqual([expect.objectContaining({quantite_source:120,unite_source:'ml'})]);
 }finally{await db.exec('ROLLBACK');}
 });
 it('ordre global suit les parents plutôt que le numéro local de ligne',async()=>{
 await db.exec('BEGIN');try{
 const z1='00000000-0000-0000-0000-000000000070',z2='00000000-0000-0000-0000-000000000071',l2='00000000-0000-0000-0000-000000000072';
 await db.query(`INSERT INTO devis_lignes(id,devis_id,type,libelle,ordre) VALUES ($1,$3,'zone','Famille 1',1),($2,$3,'zone','Famille 2',2)`,[z1,z2,DEVIS]);
 await db.query('UPDATE devis_lignes SET parent_id=$1,ordre=3 WHERE id=$2',[z1,LIGNE]);
 await db.query(`INSERT INTO devis_lignes(id,devis_id,parent_id,libelle,ordre) VALUES ($1,$2,$3,'Objet famille 2',1)`,[l2,DEVIS,z2]);
 await db.query(`INSERT INTO devis_heures(ligne_id,poste_id,heures) VALUES ($1,$2,1)`,[l2,POSTE]);await db.query(`UPDATE devis SET statut_redaction='valide' WHERE id=$1`,[DEVIS]);
 const s=await rows('SELECT ligne_id,ordre FROM fabrication_sources_interne($1) ORDER BY ordre',[AFFAIRE]);expect(s.map(r=>r['ligne_id'])).toEqual([LIGNE,l2]);expect(s.map(r=>Number(r['ordre']))).toEqual([1,2]);
 }finally{await db.exec('ROLLBACK');}
 });
 it('dimensions incomplètes non reprises, affichage manuel conservé',async()=>{
 await db.exec('BEGIN');try{
 await db.query('UPDATE devis_lignes SET largeur_mm=1850 WHERE id=$1',[LIGNE]);await db.query(`UPDATE devis SET statut_redaction='valide' WHERE id=$1`,[DEVIS]);await db.query(`UPDATE affaires SET phase='signe' WHERE id=$1`,[AFFAIRE]);
 expect((await rows('SELECT dimensions FROM fabrication_pieces'))[0]?.['dimensions']).toBeNull();
 await db.query('SELECT fabrication_affichage_enregistrer($1,false)',[AFFAIRE]);await db.query('SELECT fabrication_reprendre_devis($1)',[AFFAIRE]);expect((await rows('SELECT affiche,choix_manuel FROM fabrication_affichages'))[0]).toEqual({affiche:false,choix_manuel:true});
 }finally{await db.exec('ROLLBACK');}
 });
});
