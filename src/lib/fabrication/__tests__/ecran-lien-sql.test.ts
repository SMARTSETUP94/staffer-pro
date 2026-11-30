import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { FIXTURE_SQL, SEED_SQL, AFFAIRE, ACTEUR } from './fixture';

// Proposition exacte du lien permanent, sur PostgreSQL jetable ; chaque essai est annulé.
let db: PGlite;
let piece: string;
let poste: string;
const lien = '1'.repeat(64);
const lien2 = '2'.repeat(64);
const s1 = 'a'.repeat(64);
const s2 = 'b'.repeat(64);
const s3 = 'c'.repeat(64);
const qr = 'd'.repeat(64);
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
async function service() { await db.exec(`SELECT set_config('request.jwt.claim.sub','',false); SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);`); }
const ouvrir = (l: string, actuelle: string | null, nouvelle: string, nav = 'Chrome · Android') =>
 value<{ nouvelle: boolean }>('SELECT fabrication_ecran_lien_ouvrir($1,$2,$3,$4) result', [l, actuelle, nouvelle, nav]);
beforeAll(async () => {
 db = new PGlite(); await db.exec(FIXTURE_SQL);
 await db.exec(`ALTER TABLE affaire_documents ADD COLUMN uploaded_by uuid;
 CREATE SCHEMA realtime; CREATE TABLE realtime.test_events(topic text,event text,payload jsonb,private boolean);
 CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS $$INSERT INTO realtime.test_events VALUES(topic,event,payload,private)$$;`);
 await db.exec(readFileSync('docs/propositions/fabrication-etape-1-v2.sql', 'utf8'));
 await db.exec(readFileSync('docs/propositions/fabrication-etape-2.sql', 'utf8'));
 await db.exec(SEED_SQL); await admin();
 await db.query(`SELECT fabrication_ecran_poste_enregistrer(NULL,'Poste antérieur fictif',ARRAY[1])`);
 await db.exec(readFileSync('docs/propositions/ecran-lien-permanent-a-approuver.sql', 'utf8'));
}, 30000);
beforeEach(async () => {
 await db.exec('BEGIN'); await admin();
 await db.query('UPDATE affaires SET phase=\'signe\' WHERE id=$1', [AFFAIRE]);
 const ids = await value<string[]>('SELECT fabrication_liste_ajouter($1,$2::jsonb) result', [AFFAIRE, JSON.stringify([{ nom: 'Panneau fictif', quantite: 2, metiers: [3] }])]);
 const id = ids[0]; if (!id) throw new Error('Pièce absente'); piece = id;
 poste = await value<string>('SELECT fabrication_ecran_poste_enregistrer(NULL,\'Peinture fictive\',ARRAY[3]) result');
 await db.query('SELECT fabrication_ecran_lien_generer($1,$2)', [poste, lien]);
 await service();
});
afterEach(async () => { await db.exec('ROLLBACK'); });
afterAll(async () => { await db.close(); });

describe('Lien permanent des écrans — SQL proposé exact, données fictives', () => {
 it('la migration ne crée aucun poste, lien ni session et laisse le poste existant inchangé', async () => {
  expect(await value<number>(`SELECT count(*)::int result FROM fabrication_ecran_postes WHERE libelle='Poste antérieur fictif' AND NOT entree AND actif`)).toBe(1);
  expect(await value<number>(`SELECT count(*)::int result FROM fabrication_ecran_postes WHERE entree`)).toBe(0);
 });
 it('table des liens : RLS active, illisible aux comptes humains et aux anonymes', async () => {
  expect(await value<boolean>(`SELECT relrowsecurity result FROM pg_class WHERE relname='fabrication_ecran_liens'`)).toBe(true);
  expect(await value<boolean>(`SELECT has_table_privilege('authenticated','fabrication_ecran_liens','SELECT') OR has_table_privilege('anon','fabrication_ecran_liens','SELECT') result`)).toBe(false);
  expect(await value<number>(`SELECT count(*)::int result FROM pg_policies WHERE tablename='fabrication_ecran_liens'`)).toBe(0);
 });
 it('ouverture et identité réservées au service', async () => {
  expect(await value<boolean>(`SELECT has_function_privilege('authenticated','fabrication_ecran_lien_ouvrir(text,text,text,text)','EXECUTE') OR has_function_privilege('anon','fabrication_ecran_lien_ouvrir(text,text,text,text)','EXECUTE') OR has_function_privilege('authenticated','fabrication_ecran_session(text)','EXECUTE') OR has_function_privilege('anon','fabrication_ecran_lien_generer(uuid,text,boolean)','EXECUTE') OR has_function_privilege('anon','fabrication_ecran_liens_etat()','EXECUTE') result`)).toBe(false);
  await admin(); expect(await refuses('SELECT fabrication_ecran_lien_ouvrir($1,NULL,$2,$3)', [lien, s1, 'x'])).toBe(true);
 });
 it('le lien ouvre une session ordinaire du poste, limitée à son métier', async () => {
  expect(await ouvrir(lien, null, s1)).toEqual({ nouvelle: true });
  expect(await value('SELECT fabrication_ecran_session($1) result', [s1])).toEqual({ poste_id: poste, libelle: 'Peinture fictive', metier_ids: [3], vue: 'poste' });
  expect(await value<{ deja_termine: boolean }>('SELECT fabrication_ecran_terminer($1,3,$2) result', [s1, piece])).toMatchObject({ deja_termine: false });
  expect(await refuses('SELECT fabrication_ecran_piece($1,1,$2)', [s1, piece])).toBe(true);
 });
 it('le lien reste valable : il ouvre plusieurs navigateurs', async () => {
  await ouvrir(lien, null, s1); await ouvrir(lien, null, s2, 'Safari · iPad');
  expect(await value<number>('SELECT count(*)::int result FROM fabrication_ecran_sessions WHERE poste_id=$1 AND revoque_le IS NULL', [poste])).toBe(2);
 });
 it('recharger la page garde la session : ni nouvelle session ni ligne de journal', async () => {
  await ouvrir(lien, null, s1);
  expect(await ouvrir(lien, s1, s2)).toEqual({ nouvelle: false });
  expect(await value<number>('SELECT count(*)::int result FROM fabrication_ecran_sessions WHERE poste_id=$1', [poste])).toBe(1);
 });
 it('une session d’un autre lien ou révoquée n’est pas reprise', async () => {
  await ouvrir(lien, null, s1); await db.query('UPDATE fabrication_ecran_sessions SET revoque_le=clock_timestamp() WHERE empreinte=$1', [s1]);
  expect(await ouvrir(lien, s1, s2)).toEqual({ nouvelle: true });
 });
 it('lien inconnu refusé', async () => expect(await refuses('SELECT fabrication_ecran_lien_ouvrir($1,NULL,$2,$3)', ['9'.repeat(64), s1, 'x'])).toBe(true));
 it('régénérer invalide l’ancien lien et coupe ses sessions, pas celles du QR code', async () => {
  await ouvrir(lien, null, s1);
  await admin(); await db.query('SELECT fabrication_ecran_appairage_creer($1,$2)', [poste, qr]);
  await service(); await db.query('SELECT fabrication_ecran_appairer($1,$2)', [qr, s2]);
  await db.exec('DELETE FROM realtime.test_events');
  await admin(); await db.query('SELECT fabrication_ecran_lien_generer($1,$2)', [poste, lien2]); await service();
  expect(await refuses('SELECT fabrication_ecran_identite($1)', [s1])).toBe(true);
  expect(await refuses('SELECT fabrication_ecran_lien_ouvrir($1,NULL,$2,$3)', [lien, s3, 'x'])).toBe(true);
  expect(await value<{ vue: string }>('SELECT fabrication_ecran_session($1) result', [s2])).toMatchObject({ vue: 'poste' });
  expect(await ouvrir(lien2, null, s3)).toEqual({ nouvelle: true });
  expect(await value<number>(`SELECT count(*)::int result FROM realtime.test_events WHERE event='controle' AND topic=$1`, [`fabrication:poste:${poste}`])).toBeGreaterThan(0);
  expect(await value<number>('SELECT count(*)::int result FROM fabrication_ecran_liens WHERE poste_id=$1 AND revoque_le IS NULL', [poste])).toBe(1);
 });
 it('désactiver le poste coupe le lien et ses sessions ; le réactiver le rétablit', async () => {
  await ouvrir(lien, null, s1);
  await admin(); await db.query('SELECT fabrication_ecran_poste_revoquer($1,true)', [poste]); await service();
  expect(await refuses('SELECT fabrication_ecran_identite($1)', [s1])).toBe(true);
  expect(await refuses('SELECT fabrication_ecran_lien_ouvrir($1,NULL,$2,$3)', [lien, s2, 'x'])).toBe(true);
  await admin(); expect(await refuses('SELECT fabrication_ecran_lien_generer($1,$2)', [poste, lien2])).toBe(true);
  await db.query('SELECT fabrication_ecran_poste_revoquer($1,false)', [poste]); await service();
  expect(await refuses('SELECT fabrication_ecran_identite($1)', [s1])).toBe(true);
  expect(await ouvrir(lien, null, s2)).toEqual({ nouvelle: true });
 });
 it('journal : poste, date et navigateur résumé (60 caractères au plus), jamais le jeton', async () => {
  await ouvrir(lien, null, s1, `  ${'N'.repeat(90)}  `); await ouvrir(lien, null, s2, 'Safari · iPad');
  await admin();
  const etat = await value<{ poste_id: string; entree: boolean; lien_cree_le: string | null; sessions_ouvertes: number; ouvertures: { le: string; navigateur: string }[] }[]>('SELECT fabrication_ecran_liens_etat() result');
  const ligne = etat.find(e => e.poste_id === poste);
  expect(ligne?.sessions_ouvertes).toBe(2); expect(ligne?.lien_cree_le).toBeTruthy();
  expect(ligne?.ouvertures.map(o => o.navigateur).sort()).toEqual(['N'.repeat(60), 'Safari · iPad']);
  expect(JSON.stringify(etat)).not.toContain(lien); expect(JSON.stringify(etat)).not.toContain(s1);
  expect(etat.find(e => e.poste_id !== poste)?.lien_cree_le ?? null).toBeNull();
 });
 it('état et génération réservés aux administrateurs', async () => {
  await service();
  expect(await refuses('SELECT fabrication_ecran_liens_etat()')).toBe(true);
  expect(await refuses('SELECT fabrication_ecran_lien_generer($1,$2)', [poste, lien2])).toBe(true);
 });
 it('empreinte mal formée refusée', async () => {
  await admin(); expect(await refuses('SELECT fabrication_ecran_lien_generer($1,$2)', [poste, 'abc'])).toBe(true);
 });
 it('écran d’entrée : un seul poste « Qui est où – Atelier », vue atelier, lien régénérable', async () => {
  await admin(); await db.query('SELECT fabrication_ecran_lien_generer(NULL,$1,true)', [lien2]);
  await db.query('SELECT fabrication_ecran_lien_generer(NULL,$1,true)', ['3'.repeat(64)]);
  expect(await value<number>('SELECT count(*)::int result FROM fabrication_ecran_postes WHERE entree')).toBe(1);
  const entree = await value<string>('SELECT id result FROM fabrication_ecran_postes WHERE entree');
  expect(await refuses('SELECT fabrication_ecran_lien_generer($1,$2)', [entree, '4'.repeat(64)])).toBe(true);
  expect(await refuses('SELECT fabrication_ecran_lien_generer($1,$2,true)', [poste, '4'.repeat(64)])).toBe(true);
  await service();
  expect(await refuses('SELECT fabrication_ecran_lien_ouvrir($1,NULL,$2,$3)', [lien2, s1, 'x'])).toBe(true);
  await ouvrir('3'.repeat(64), null, s1);
  expect(await value('SELECT fabrication_ecran_session($1) result', [s1])).toEqual({ poste_id: entree, libelle: 'Qui est où – Atelier', metier_ids: [1, 2, 3, 4, 5, 9], vue: 'atelier' });
 });
});
