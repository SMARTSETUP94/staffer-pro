import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { FIXTURE_SQL, SEED_SQL, AFFAIRE, ACTEUR } from './fixture';

// Exact approved migration; every example is rolled back in this disposable PostgreSQL.
let db: PGlite;
let piece: string;
let poste: string;
let initialRowCount = -1;
const ticket = 'a'.repeat(64);
const session1 = 'b'.repeat(64);
const session2 = 'c'.repeat(64);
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
async function pair(hash: string) {
 const pairingTicket = hash === session1 ? ticket : 'f'.repeat(64);
 await admin(); await db.query('SELECT fabrication_ecran_appairage_creer($1,$2)', [poste, pairingTicket]);
 await service(); return value<string>('SELECT fabrication_ecran_appairer($1,$2) result', [pairingTicket, hash]);
}
beforeAll(async () => {
 db = new PGlite(); await db.exec(FIXTURE_SQL);
 await db.exec(`ALTER TABLE affaire_documents ADD COLUMN uploaded_by uuid;
 CREATE SCHEMA realtime; CREATE TABLE realtime.test_events(topic text,event text,payload jsonb,private boolean);
 CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS $$INSERT INTO realtime.test_events VALUES(topic,event,payload,private)$$;`);
 await db.exec(readFileSync('docs/propositions/fabrication-etape-1-v2.sql', 'utf8'));
 await db.exec(readFileSync('docs/propositions/fabrication-etape-2.sql', 'utf8'));
 initialRowCount = await value<number>(`SELECT ((SELECT count(*) FROM fabrication_ecran_postes)
  +(SELECT count(*) FROM fabrication_ecran_sessions)+(SELECT count(*) FROM fabrication_ecran_appairages)
  +(SELECT count(*) FROM fabrication_pieces)+(SELECT count(*) FROM fabrication_piece_metiers)
  +(SELECT count(*) FROM fabrication_piece_heures)+(SELECT count(*) FROM fabrication_journal)
  +(SELECT count(*) FROM fabrication_documents)+(SELECT count(*) FROM fabrication_signalements)
  +(SELECT count(*) FROM fabrication_affichages))::int result`);
}, 30000);
beforeEach(async () => {
 await db.exec('BEGIN'); await db.exec(SEED_SQL); await admin();
 await db.query('UPDATE affaires SET phase=\'signe\' WHERE id=$1', [AFFAIRE]);
 const ids = await value<string[]>('SELECT fabrication_liste_ajouter($1,$2::jsonb) result', [AFFAIRE, JSON.stringify([{ nom: 'Panneau fictif', quantite: 2, metiers: [1, 3], dimensions: '120 × 80', finition: 'Mat' }])]);
 const id = ids[0]; if (!id) throw new Error('Pièce absente'); piece = id;
 poste = await value<string>('SELECT fabrication_ecran_poste_enregistrer(NULL,\'Peinture 2 fictive\',ARRAY[3]) result');
 await pair(session1);
});
afterEach(async () => { await db.exec('ROLLBACK'); });
afterAll(async () => { await db.close(); });

describe('Étape 2 — SQL proposé exact, données fictives uniquement', () => {
 it('migration seule ne crée aucune ligne dans les dix tables du lot', () => expect(initialRowCount).toBe(0));
 it('trois nouvelles tables ont RLS active', async () => expect(await value<number>(`SELECT count(*)::int result FROM pg_class WHERE relname IN ('fabrication_ecran_postes','fabrication_ecran_appairages','fabrication_ecran_sessions') AND relrowsecurity`)).toBe(3));
 it('anon et authenticated ne peuvent invoquer aucune fonction API écran', async () => expect(await value<number>(`SELECT count(*)::int result FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('fabrication_ecran_appairer','fabrication_ecran_identite','fabrication_ecran_chantiers','fabrication_ecran_pieces','fabrication_ecran_piece','fabrication_ecran_documents','fabrication_ecran_terminer','fabrication_ecran_annuler','fabrication_ecran_signaler','fabrication_ecran_photo','fabrication_ecran_direct') AND (has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('authenticated',oid,'EXECUTE'))`)).toBe(0));
 it('empreintes des sessions illisibles aux comptes humains', async () => expect(await value<boolean>(`SELECT has_table_privilege('authenticated','fabrication_ecran_sessions','SELECT') result`)).toBe(false));
 it('identité ne retourne que poste/libellé/métiers', async () => expect(await value('SELECT fabrication_ecran_identite($1) result', [session1])).toEqual({ poste_id: poste, libelle: 'Peinture 2 fictive', metier_ids: [3] }));
 it('session inconnue refusée', async () => expect(await refuses('SELECT fabrication_ecran_piece($1,3,$2)', ['d'.repeat(64), piece])).toBe(true));
 it('un poste Peinture ne lit pas Menuiserie', async () => expect(await refuses('SELECT fabrication_ecran_piece($1,1,$2)', [session1, piece])).toBe(true));
 it('appairage à usage unique', async () => expect(await refuses('SELECT fabrication_ecran_appairer($1,$2)', [ticket, session2])).toBe(true));
 it('appairage expiré après 5 minutes refusé', async () => {
 await admin(); await db.query('SELECT fabrication_ecran_appairage_creer($1,$2)', [poste, 'e'.repeat(64)]);
 await db.exec(`UPDATE fabrication_ecran_appairages SET expire_le=clock_timestamp()-interval '1 second' WHERE utilise_le IS NULL`);
 await service(); expect(await refuses('SELECT fabrication_ecran_appairer($1,$2)', ['e'.repeat(64), session2])).toBe(true);
 });
 it('session expire après 30 jours sans renouvellement', async () => {
 await db.query(`UPDATE fabrication_ecran_sessions SET expire_le=clock_timestamp()-interval '1 second' WHERE empreinte=$1`, [session1]);
 expect(await refuses('SELECT fabrication_ecran_identite($1)', [session1])).toBe(true);
 });
 it('activité renouvelle la session à 30 jours', async () => {
 await db.query(`UPDATE fabrication_ecran_sessions SET derniere_activite=clock_timestamp()-interval '2 days',expire_le=clock_timestamp()+interval '1 day' WHERE empreinte=$1`, [session1]);
 await db.query('SELECT fabrication_ecran_identite($1)', [session1]);
 expect(await value<boolean>(`SELECT expire_le>clock_timestamp()+interval '29 days' result FROM fabrication_ecran_sessions WHERE empreinte=$1`, [session1])).toBe(true);
 });
 it('désactivation révoque aussi les sessions existantes', async () => {
 await admin(); await db.query('SELECT fabrication_ecran_poste_revoquer($1,true)', [poste]); await service();
 expect(await refuses('SELECT fabrication_ecran_piece($1,3,$2)', [session1, piece])).toBe(true);
 });
 it('pièce de chantier masqué refusée', async () => {
 await admin(); await db.query('SELECT fabrication_affichage_enregistrer($1,false)', [AFFAIRE]); await service();
 expect(await refuses('SELECT fabrication_ecran_piece($1,3,$2)', [session1, piece])).toBe(true);
 });
 it('écran sans JWT humain ne lit ni bureau ni heures', async () => {
 await db.exec(`SELECT set_config('request.jwt.claims','{}',false)`);
 expect(await refuses('SELECT fabrication_lire($1)', [AFFAIRE])).toBe(true);
 expect(await refuses('SELECT fabrication_heures_lire($1)', [AFFAIRE])).toBe(true);
 });
 it('API détail ne contient ni référence devis ni heures ni client', async () => {
 const result = await value<Record<string, unknown>>('SELECT fabrication_ecran_piece($1,3,$2) result', [session1, piece]);
 expect(Object.keys(result).sort()).toEqual(['id','code','nom','quantite','emplacement','dimensions','finition','description','note_atelier','lien_3d','metiers'].sort());
 });
 it('attend Menuiserie avant Peinture', async () => {
 const result = await value<{lignes: {prete: boolean; attend_metier_ids: number[]}[]}>('SELECT fabrication_ecran_pieces($1,3,$2) result', [session1, AFFAIRE]);
 expect(result.lignes[0]?.prete).toBe(false); expect(result.lignes[0]?.attend_metier_ids).toEqual([1]);
 });
 it('attente informative : Peinture peut terminer avant Menuiserie', async () => {
 const result = await value<{deja_termine:boolean}>('SELECT fabrication_ecran_terminer($1,3,$2) result', [session1, piece]);
 expect(result.deja_termine).toBe(false);
 expect(await value<string>('SELECT statut result FROM fabrication_piece_metiers WHERE piece_id=$1 AND metier_id=1', [piece])).toBe('a_faire');
 expect(await value<string>('SELECT statut result FROM fabrication_piece_metiers WHERE piece_id=$1 AND metier_id=3', [piece])).toBe('termine');
 });
 it('pièces prêtes avant les pièces en attente indépendamment de leur ordre', async () => {
 await admin();
 const ids = await value<string[]>('SELECT fabrication_liste_ajouter($1,$2::jsonb) result', [AFFAIRE, JSON.stringify([{nom:'Pièce prête fictive',quantite:1,metiers:[3]}])]);
 const ready=ids[0];if(!ready)throw new Error('Pièce absente');
 await db.query('UPDATE fabrication_pieces SET ordre=100 WHERE id=$1', [ready]);
 await service();
 const result=await value<{lignes:{id:string;prete:boolean}[]}>('SELECT fabrication_ecran_pieces($1,3,$2) result', [session1,AFFAIRE]);
 expect(result.lignes.map(p=>p.id)).toEqual([ready,piece]);
 expect(result.lignes.map(p=>p.prete)).toEqual([true,false]);
 });
 it('À faire exclut la pièce terminée et Tout conserve son auteur', async () => {
 await db.query('SELECT fabrication_ecran_terminer($1,3,$2)', [session1,piece]);
 expect(await value<{total:number;lignes:unknown[]}>('SELECT fabrication_ecran_pieces($1,3,$2) result', [session1,AFFAIRE])).toEqual({total:0,lignes:[]});
 const all=await value<{lignes:{id:string;statut:string;par:string}[]}>('SELECT fabrication_ecran_pieces($1,3,$2,true) result', [session1,AFFAIRE]);
 expect(all.lignes[0]).toMatchObject({id:piece,statut:'termine',par:'Peinture 2 fictive'});
 });
 it('métier retiré du poste interdit immédiatement lecture et validation', async () => {
 await admin();await db.query('SELECT fabrication_ecran_poste_enregistrer($1,\'Poste modifié fictif\',ARRAY[1])', [poste]);await service();
 expect(await refuses('SELECT fabrication_ecran_piece($1,3,$2)', [session1,piece])).toBe(true);
 expect(await refuses('SELECT fabrication_ecran_terminer($1,3,$2)', [session1,piece])).toBe(true);
 });
 it('révocation refuse aussi les documents rattachés et les événements', async () => {
 await admin();await db.query('SELECT fabrication_ecran_poste_revoquer($1,true)', [poste]);await service();
 expect(await refuses('SELECT fabrication_ecran_documents($1,3,$2)', [session1,piece])).toBe(true);
 expect(await refuses('SELECT fabrication_ecran_direct($1,3,now()-interval \'1 day\')', [session1])).toBe(true);
 });
 it('métier précédent terminé rend Peinture prête', async () => {
 await admin(); await db.query('SELECT fabrication_terminer($1,1)', [piece]); await service();
 const result = await value<{lignes: {prete: boolean; precedent: {statut: string}}[]}>('SELECT fabrication_ecran_pieces($1,3,$2) result', [session1, AFFAIRE]);
 expect(result.lignes[0]?.prete).toBe(true); expect(result.lignes[0]?.precedent.statut).toBe('termine');
 });
 it('deux sessions conservent le premier auteur et un seul événement', async () => {
 await pair(session2);
 const a = await value<{deja_termine: boolean; validation_id: string}>('SELECT fabrication_ecran_terminer($1,3,$2) result', [session1, piece]);
 const b = await value<{deja_termine: boolean; par: string}>('SELECT fabrication_ecran_terminer($1,3,$2) result', [session2, piece]);
 expect(a.deja_termine).toBe(false); expect(b.deja_termine).toBe(true); expect(b.par).toBe('Peinture 2 fictive');
 expect(await value<number>(`SELECT count(*)::int result FROM fabrication_journal WHERE piece_id=$1 AND evenement='termine'`, [piece])).toBe(1);
 });
 it('autre session du même poste ne peut annuler', async () => {
 await pair(session2);
 const a = await value<{validation_id: string}>('SELECT fabrication_ecran_terminer($1,3,$2) result', [session1, piece]);
 expect(await refuses('SELECT fabrication_ecran_annuler($1,3,$2,$3)', [session2, piece, a.validation_id])).toBe(true);
 });
 it('annulation auteur dans les 6 s conserve deux événements', async () => {
 const a = await value<{validation_id: string}>('SELECT fabrication_ecran_terminer($1,3,$2) result', [session1, piece]);
 await db.query('SELECT fabrication_ecran_annuler($1,3,$2,$3)', [session1, piece, a.validation_id]);
 expect(await value<string>('SELECT statut result FROM fabrication_piece_metiers WHERE piece_id=$1 AND metier_id=3', [piece])).toBe('a_faire');
 expect(await value<number>(`SELECT count(*)::int result FROM fabrication_journal WHERE piece_id=$1 AND evenement IN ('termine','annule')`, [piece])).toBe(2);
 });
 it('annulation à 7 secondes refusée', async () => {
 const a = await value<{validation_id: string}>('SELECT fabrication_ecran_terminer($1,3,$2) result', [session1, piece]);
 await db.query(`UPDATE fabrication_piece_metiers SET termine_le=clock_timestamp()-interval '7 seconds' WHERE piece_id=$1 AND metier_id=3`, [piece]);
 expect(await refuses('SELECT fabrication_ecran_annuler($1,3,$2,$3)', [session1, piece, a.validation_id])).toBe(true);
 });
 it.each(['plan_manquant_illisible','cote_a_verifier','matiere_manquante','piece_a_refaire'])('motif %s autorisé', async (motif) => {
 const id = '00000000-0000-0000-0000-000000000087';
 expect(await value('SELECT fabrication_ecran_signaler($1,3,$2,$3,NULL,$4) result', [session1, piece, motif, id])).toBe(id);
 });
 it('signalement idempotent et cinquième motif refusé', async () => {
 const op = '00000000-0000-0000-0000-000000000088';
 for (let i=0;i<2;i++) expect(await value('SELECT fabrication_ecran_signaler($1,3,$2,\'cote_a_verifier\',\'120 ou 125 ?\',$3) result', [session1, piece, op])).toBe(op);
 expect(await value<number>('SELECT count(*)::int result FROM fabrication_signalements')).toBe(1);
 expect(await refuses('SELECT fabrication_ecran_signaler($1,3,$2,\'autre\',NULL,gen_random_uuid())', [session1, piece])).toBe(true);
 });
 it('photo rattachée une seule fois au document de la pièce', async () => {
 const id = '00000000-0000-0000-0000-000000000089';
 for (let i=0;i<2;i++) expect(await value('SELECT fabrication_ecran_photo($1,3,$2,$3,\'jpg\',\'image/jpeg\',100) result', [session1, piece, id])).toBe(id);
 expect(await value<number>('SELECT count(*)::int result FROM affaire_documents WHERE id=$1', [id])).toBe(1);
 expect(await value<number>(`SELECT count(*)::int result FROM fabrication_journal WHERE reference_document=$1 AND evenement='photo'`, [id])).toBe(1);
 });
 it('limite photo 10 Mo appliquée en base', async () => expect(await refuses('SELECT fabrication_ecran_photo($1,3,$2,gen_random_uuid(),\'jpg\',\'image/jpeg\',10485761)', [session1, piece])).toBe(true));
 it('Realtime émet des doorbells privés sans données métier', async () => {
 await db.query('SELECT fabrication_ecran_terminer($1,3,$2)', [session1, piece]);
 expect(await value<boolean>(`SELECT count(*)>0 AND bool_and(private AND payload='{}'::jsonb) result FROM realtime.test_events WHERE topic='fabrication:metier:3'`)).toBe(true);
 });
 it('échec Realtime ne bloque pas la validation', async () => {
 await db.exec(`CREATE OR REPLACE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'Panne simulée'; END$$;`);
 await db.query('SELECT fabrication_ecran_terminer($1,3,$2)', [session1, piece]);
 expect(await value<string>('SELECT statut result FROM fabrication_piece_metiers WHERE piece_id=$1 AND metier_id=3', [piece])).toBe('termine');
 });
 it('journal immuable reste intact', async () => expect(await refuses('DELETE FROM fabrication_journal WHERE affaire_id=$1', [AFFAIRE])).toBe(true));
});
