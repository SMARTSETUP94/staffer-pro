import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { FIXTURE_SQL, SEED_SQL, ACTEUR } from './fixture';

// Proposition exacte des réglages de poste (taille des cartes, thème) et de la chaîne des métiers, sur PostgreSQL jetable ; chaque essai est annulé.
let db: PGlite;
let poste: string;
const lien = '1'.repeat(64);
const lienEntree = '3'.repeat(64);
const s1 = 'a'.repeat(64);
const s2 = 'b'.repeat(64);
async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
 const { rows } = await db.query<{ result: T }>(sql, args);
 const row = rows[0]; if (!row) throw new Error('Résultat absent'); return row.result;
}
async function refuses(sql: string, args: unknown[] = []) {
 await db.exec('SAVEPOINT refus');
 try { await db.query(sql, args); return false; }
 catch { await db.exec('ROLLBACK TO SAVEPOINT refus'); return true; }
 finally { await db.exec('RELEASE SAVEPOINT refus'); }
}
async function admin() { await db.exec(`SELECT set_config('request.jwt.claim.sub','${ACTEUR}',false); SELECT set_config('request.jwt.claims','{"role":"authenticated"}',false);`); }
async function inconnu() { await db.exec(`SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000dead',false); SELECT set_config('request.jwt.claims','{"role":"authenticated"}',false);`); }
async function service() { await db.exec(`SELECT set_config('request.jwt.claim.sub','',false); SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);`); }
beforeAll(async () => {
 db = new PGlite(); await db.exec(FIXTURE_SQL);
 await db.exec(`ALTER TABLE affaire_documents ADD COLUMN uploaded_by uuid;
 CREATE SCHEMA realtime; CREATE TABLE realtime.test_events(topic text,event text,payload jsonb,private boolean);
 CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS $$INSERT INTO realtime.test_events VALUES(topic,event,payload,private)$$;`);
 await db.exec(readFileSync('docs/propositions/fabrication-etape-1-v2.sql', 'utf8'));
 await db.exec(readFileSync('docs/propositions/fabrication-etape-2.sql', 'utf8'));
 await db.exec(readFileSync('docs/propositions/ecran-lien-permanent-a-approuver.sql', 'utf8'));
 await db.exec(SEED_SQL); await admin();
 await db.query(`SELECT fabrication_ecran_poste_enregistrer(NULL,'Poste antérieur fictif',ARRAY[1])`);
 await db.exec(readFileSync('docs/propositions/ecran-tous-metiers-a-approuver.sql', 'utf8'));
}, 30000);
beforeEach(async () => {
 await db.exec('BEGIN'); await admin();
 poste = await value<string>('SELECT fabrication_ecran_poste_enregistrer(NULL,\'Menuiserie fictive\',ARRAY[3]) result');
 await db.query('SELECT fabrication_ecran_lien_generer($1,$2)', [poste, lien]);
 await service(); await db.query('SELECT fabrication_ecran_lien_ouvrir($1,NULL,$2,$3)', [lien, s1, 'Chrome · Android']);
});
afterEach(async () => { await db.exec('ROLLBACK'); });
afterAll(async () => { await db.close(); });

describe('Taille des cartes par poste — SQL proposé exact, données fictives', () => {
 it('la migration laisse les postes existants en « automatique »', async () => {
  expect(await value<string>(`SELECT taille_cartes result FROM fabrication_ecran_postes WHERE libelle='Poste antérieur fictif'`)).toBe('automatique');
 });
 it('un nouveau poste est en automatique et l’écran lit ce réglage', async () => {
  expect(await value('SELECT fabrication_ecran_reglages($1) result', [s1])).toEqual({ taille_cartes: 'automatique', theme: 'clair', metier_defaut: null, tous_metiers: true });
 });
 it('l’admin force « compacte » puis « grande » : l’écran le lit, sans session révoquée', async () => {
  await admin(); await db.query('SELECT fabrication_ecran_poste_reglages($1,$2,\'clair\',NULL)', [poste, 'compacte']); await service();
  expect(await value('SELECT fabrication_ecran_reglages($1) result', [s1])).toEqual({ taille_cartes: 'compacte', theme: 'clair', metier_defaut: null, tous_metiers: true });
  await admin(); await db.query('SELECT fabrication_ecran_poste_reglages($1,$2,\'clair\',NULL)', [poste, 'grande']); await service();
  expect(await value('SELECT fabrication_ecran_reglages($1) result', [s1])).toEqual({ taille_cartes: 'grande', theme: 'clair', metier_defaut: null, tous_metiers: true });
  expect(await value<number>('SELECT count(*)::int result FROM fabrication_ecran_sessions WHERE poste_id=$1 AND revoque_le IS NULL', [poste])).toBe(1);
  expect(await value('SELECT fabrication_ecran_session($1) result', [s1])).toEqual({ poste_id: poste, libelle: 'Menuiserie fictive', metier_ids: [3], vue: 'poste' });
 });
 it('valeur inconnue, poste inconnu et écran d’entrée refusés', async () => {
  await admin();
  expect(await refuses('SELECT fabrication_ecran_poste_reglages($1,$2,\'clair\',NULL)', [poste, 'minuscule'])).toBe(true);
  expect(await refuses('SELECT fabrication_ecran_poste_reglages($1,NULL,\'clair\',NULL)', [poste])).toBe(true);
  expect(await refuses('SELECT fabrication_ecran_poste_reglages($1,$2,\'clair\',NULL)', ['00000000-0000-0000-0000-000000000001', 'grande'])).toBe(true);
  await db.query('SELECT fabrication_ecran_lien_generer(NULL,$1,true)', [lienEntree]);
  const entree = await value<string>('SELECT id result FROM fabrication_ecran_postes WHERE entree');
  expect(await refuses('SELECT fabrication_ecran_poste_reglages($1,$2,\'clair\',NULL)', [entree, 'grande'])).toBe(true);
  expect(await refuses(`UPDATE fabrication_ecran_postes SET taille_cartes='minuscule' WHERE id=$1`, [poste])).toBe(true);
 });
 it('réglage réservé aux admins ; lecture réservée au service', async () => {
  await inconnu(); expect(await refuses('SELECT fabrication_ecran_poste_reglages($1,$2,\'clair\',NULL)', [poste, 'grande'])).toBe(true);
  await service(); expect(await refuses('SELECT fabrication_ecran_poste_reglages($1,$2,\'clair\',NULL)', [poste, 'grande'])).toBe(true);
  expect(await value<boolean>(`SELECT has_function_privilege('authenticated','fabrication_ecran_reglages(text)','EXECUTE') OR has_function_privilege('anon','fabrication_ecran_reglages(text)','EXECUTE') OR has_function_privilege('anon','fabrication_ecran_poste_reglages(uuid,text,text,integer)','EXECUTE') result`)).toBe(false);
 });
 it('session inconnue ou révoquée : aucun réglage rendu', async () => {
  expect(await refuses('SELECT fabrication_ecran_reglages($1)', [s2])).toBe(true);
  await admin(); await db.query('SELECT fabrication_ecran_poste_revoquer($1,true)', [poste]); await service();
  expect(await refuses('SELECT fabrication_ecran_reglages($1)', [s1])).toBe(true);
 });
 it('thème : clair par défaut, « sombre » choisi par l’admin, valeur inconnue refusée, session conservée', async () => {
  expect(await value<string>(`SELECT theme result FROM fabrication_ecran_postes WHERE libelle='Poste antérieur fictif'`)).toBe('clair');
  await admin(); await db.query('SELECT fabrication_ecran_poste_reglages($1,$2,$3,NULL)', [poste, 'automatique', 'sombre']);
  expect(await refuses('SELECT fabrication_ecran_poste_reglages($1,$2,$3,NULL)', [poste, 'automatique', 'rose'])).toBe(true);
  expect(await refuses('SELECT fabrication_ecran_poste_reglages($1,$2,NULL,NULL)', [poste, 'automatique'])).toBe(true);
  await service();
  expect(await value('SELECT fabrication_ecran_reglages($1) result', [s1])).toEqual({ taille_cartes: 'automatique', theme: 'sombre', metier_defaut: null, tous_metiers: true });
  expect(await value<number>('SELECT count(*)::int result FROM fabrication_ecran_sessions WHERE poste_id=$1 AND revoque_le IS NULL', [poste])).toBe(1);
 });
 it('métier par défaut : repris du premier métier des postes existants, vide pour un nouveau poste, choisi par l’admin, valeur hors atelier refusée', async () => {
  expect(await value<number>(`SELECT metier_defaut result FROM fabrication_ecran_postes WHERE libelle='Poste antérieur fictif'`)).toBe(1);
  expect(await value<number[]>(`SELECT metier_ids result FROM fabrication_ecran_postes WHERE libelle='Poste antérieur fictif'`)).toEqual([1]);
  expect(await value<number | null>('SELECT metier_defaut result FROM fabrication_ecran_postes WHERE id=$1', [poste])).toBeNull();
  await admin(); await db.query('SELECT fabrication_ecran_poste_reglages($1,$2,$3,$4)', [poste, 'automatique', 'clair', 9]);
  expect(await refuses('SELECT fabrication_ecran_poste_reglages($1,$2,$3,$4)', [poste, 'automatique', 'clair', 7])).toBe(true);
  expect(await refuses('UPDATE fabrication_ecran_postes SET metier_defaut=8 WHERE id=$1', [poste])).toBe(true);
  await service();
  expect(await value('SELECT fabrication_ecran_reglages($1) result', [s1])).toEqual({ taille_cartes: 'automatique', theme: 'clair', metier_defaut: 9, tous_metiers: true });
  // Le métier par défaut ne restreint rien et ne change pas les métiers du poste.
  expect(await value('SELECT fabrication_ecran_session($1) result', [s1])).toEqual({ poste_id: poste, libelle: 'Menuiserie fictive', metier_ids: [3], vue: 'poste' });
 });
});
