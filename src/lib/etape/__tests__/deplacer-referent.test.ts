import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { beforeAll, afterAll, expect, it } from 'vitest';
import { monterEtape, semer, MONTAGE, C6101, E, plusJours } from './banc-etape';
const sql = readFileSync('docs/propositions/deplacer-etape-referent-a-approuver.sql','utf8');
const retour = sql.split('\n').filter(l => l.startsWith('--RETOUR ')).map(l => l.slice(9)).join('\n');
const chef = readFileSync('drizzle/migrations/0167_chef_du_jour_par_pole.sql','utf8');
let db: PGlite, jour: string;
beforeAll(async () => {
  db = new PGlite({ extensions: { unaccent, pg_trgm } });
  await monterEtape(db); jour = await semer(db);
  await db.exec(retour);
  await db.exec(`DROP TRIGGER IF EXISTS planning_terrain_deplacement ON affaire_etapes_logistiques; CREATE TRIGGER planning_terrain_deplacement AFTER UPDATE OF date_debut,date_fin ON affaire_etapes_logistiques FOR EACH ROW EXECUTE FUNCTION planning_terrain_deplacer_affectations();`);
  await db.exec(chef.slice(chef.indexOf('CREATE OR REPLACE FUNCTION public.enforce_unique_chef_jour()'), chef.indexOf('-- ═══ 2.')).replace('DROP TRIGGER trg_unique_chef_jour', 'DROP TRIGGER IF EXISTS trg_unique_chef_jour'));
  await db.exec(`CREATE UNIQUE INDEX banc_chef ON assignations(affaire_id,date,demi_journee,(coalesce(pole_planning,''))) WHERE est_chef_jour=true; DELETE FROM assignations WHERE etape_logistique_id='${MONTAGE}'; UPDATE affaire_etapes_logistiques SET date_debut='${jour}',date_fin='${plusJours(jour,2)}' WHERE id='${MONTAGE}';`);
});
afterAll(async () => db.close());
it('le fichier est exactement celui approuvé pour relecture, retour à la ligne inclus', () => {
  expect(createHash('sha256').update(sql).digest('hex')).toBe('0fb8d02e188c14d58f8a619aaaffb8c951af4f683b38fdab2d57037405c57f5c');
});
it.each([1,2,-1])('trois jours, un référent par jour : personnes, heures et référents suivent le décalage de %i', async delta => {
  await db.exec('BEGIN');
  try {
    for (let i=0; i<3; i++) await db.query(`INSERT INTO assignations(employe_id,affaire_id,metier_id,date,demi_journee,heures,heure_debut,heure_fin,terrain,etape_logistique_id,role_terrain,est_chef_jour) VALUES ($1,$2,1,$3,'JOURNEE',7,'09:30','17:30',true,$4,'equipier',true),($5,$2,1,$3,'JOURNEE',6,'10:30','17:30',true,$4,'equipier',false)`, [E.mila,C6101,plusJours(jour,i),MONTAGE,E.yann]);
    const avant = (await db.query<any>(`SELECT id,employe_id,date::text jour,heures,heure_debut::text,heure_fin::text,est_chef_jour FROM assignations WHERE etape_logistique_id=$1 ORDER BY id`,[MONTAGE])).rows;
    await db.exec(sql);
    await db.query(`UPDATE affaire_etapes_logistiques SET date_debut=$1,date_fin=$2 WHERE id=$3`,[plusJours(jour,delta),plusJours(jour,2+delta),MONTAGE]);
    const apres = (await db.query<any>(`SELECT id,employe_id,date::text jour,heures,heure_debut::text,heure_fin::text,est_chef_jour FROM assignations WHERE etape_logistique_id=$1 ORDER BY id`,[MONTAGE])).rows;
    expect(apres).toEqual(avant.map(a => ({...a,jour:plusJours(a.jour,delta)})));
    await db.exec(retour);
    expect((await db.query<{m:string}>(`SELECT md5(pg_get_functiondef('planning_terrain_deplacer_affectations'::regproc)) m`)).rows[0]?.m).toBe('01d52fab7791fffef4ad55c9c55022f9');
  } finally { await db.exec('ROLLBACK'); }
});
