import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIsolatedDatabase, ACTEUR, AFFAIRE } from '../../../../e2e/fabrication/isolated-db';
import { createApercuGateway, type ApercuArgs } from '../apercu-gateway';
import { hashScreenToken } from '../ecran-core.server';

// Base jetable en mémoire, données fictives : la proposition docs/propositions/ecran-apercu-a-approuver.sql est exécutée telle quelle.
type Banc = Awaited<ReturnType<typeof createIsolatedDatabase>>;
let banc: Banc; let session: string;
const AUTRE = '00000000-0000-0000-0000-0000000000a1';
const apercuPour = (utilisateur: string | null) => createApercuGateway(async (args: ApercuArgs) => {
 const entries = Object.entries(args);
 return banc.db.transaction(async tx => {
  await tx.query(`SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`, [utilisateur ?? '', JSON.stringify({ role: utilisateur ? 'authenticated' : 'anon' })]);
  const { rows } = await tx.query<{ result: unknown }>(`SELECT public.fabrication_ecran_apercu(${entries.map(([k], i) => `${k} => $${i + 1}`).join(',')}) result`, entries.map(([, v]) => v));
  return JSON.parse(JSON.stringify(rows[0]?.result)) as unknown;
 });
});
const compte = async () => Number((await banc.db.query<{ n: number }>(`SELECT ((SELECT count(*) FROM fabrication_journal)+(SELECT count(*) FROM fabrication_ecran_sessions)+(SELECT count(*) FROM fabrication_ecran_appairages)+(SELECT count(*) FROM fabrication_signalements))::int n`)).rows[0]?.n);
const role = async (r: string | null) => { await banc.db.query('DELETE FROM user_roles WHERE user_id=$1', [AUTRE]); if (r) await banc.db.query(`INSERT INTO user_roles VALUES($1,$2::app_role)`, [AUTRE, r]); };

beforeAll(async () => {
 banc = await createIsolatedDatabase(process.cwd());
 const poste = banc.postes[0]; if (!poste) throw new Error('Poste absent');
 session = 'd'.repeat(64); await banc.gateway.pair(await hashScreenToken(poste.ticket), session);
 await banc.db.query(`UPDATE assignations SET est_chef_jour=true WHERE id=(SELECT id FROM assignations WHERE pole_planning='atelier' AND date>=(clock_timestamp() AT TIME ZONE 'Europe/Paris')::date ORDER BY date,id LIMIT 1)`);
}, 60000);
afterAll(async () => { await banc.close(); });

describe('Aperçu des écrans — même lecture qu’un poste, sans écriture', () => {
 it('chantiers, pièces, fiche, documents et planning sont identiques à ceux du poste Peinture', async () => {
  const apercu = apercuPour(ACTEUR); const avant = await compte();
  const chantiers = await apercu.chantiers(3);
  expect(chantiers.lignes.length).toBeGreaterThan(0);
  expect(chantiers).toEqual(await banc.gateway.chantiers(session, 3));
  for (const tout of [false, true]) expect(await apercu.pieces(3, AFFAIRE, tout)).toEqual(await banc.gateway.pieces(session, 3, AFFAIRE, tout));
  expect(await apercu.piece(3, banc.planPiece)).toEqual(await banc.gateway.piece(session, 3, banc.planPiece));
  const documents = await apercu.documents(3, banc.planPiece);
  expect(documents.total).toBe(1);
  expect(documents).toEqual(await banc.gateway.documents(session, 3, banc.planPiece));
  const planning = await apercu.planning(3);
  expect(planning.lignes.some(l => l.chef)).toBe(true);
  expect(planning).toEqual(await banc.gateway.planning(session, 3));
  expect(await compte()).toBe(avant);
 });
 it('un autre métier que celui du poste se lit aussi (Menuiserie), avec ses propres chantiers', async () => {
  const menuiserie = await apercuPour(ACTEUR).chantiers(1);
  expect(menuiserie.lignes.map(c => c.numero)).toContain('REC-6001');
 });
 it('aucun champ de prix ou d’heure ne sort', async () => {
  const apercu = apercuPour(ACTEUR);
  const texte = JSON.stringify([await apercu.chantiers(3), await apercu.pieces(3, AFFAIRE, true), await apercu.piece(3, banc.planPiece), await apercu.planning(3)]);
  expect(texte).not.toMatch(/prix|montant|taux|heures|cout|marge|employe_id|affaire_id/i);
 });
 it.each(['admin', 'chef_chantier', 'atelier_chef', 'bureau_etude'])('%s lit l’aperçu', async r => {
  await role(r); expect((await apercuPour(AUTRE).chantiers(3)).total).toBeGreaterThan(0);
 });
 it.each(['commercial', 'employe', 'atelier_metier', 'ecran_atelier', null])('%s est refusé', async r => {
  await role(r); await expect(apercuPour(AUTRE).chantiers(3)).rejects.toThrow(/Aperçu réservé/);
  await expect(apercuPour(AUTRE).planning(3)).rejects.toThrow(/Aperçu réservé/);
 });
 it('un visiteur non connecté est refusé et la fonction n’est pas ouverte à anon', async () => {
  await expect(apercuPour(null).chantiers(3)).rejects.toThrow(/Aperçu réservé/);
  const { rows } = await banc.db.query<{ anon: boolean; auth: boolean; volatilite: string }>(`SELECT has_function_privilege('anon',oid,'EXECUTE') anon,has_function_privilege('authenticated',oid,'EXECUTE') auth,provolatile volatilite FROM pg_proc WHERE proname='fabrication_ecran_apercu'`);
  expect(rows).toEqual([{ anon: false, auth: true, volatilite: 's' }]);
 });
 it('métier inconnu, lecture inconnue et pièce non affichée sont refusés', async () => {
  const brut = (args: Record<string, unknown>) => banc.rpc('fabrication_ecran_apercu', args, true);
  await expect(brut({ _lecture: 'chantiers', _metier: 7 })).rejects.toThrow(/Métier non autorisé/);
  await expect(brut({ _lecture: 'journal', _metier: 3 })).rejects.toThrow(/Lecture inconnue/);
  await expect(brut({ _lecture: 'piece', _metier: 3, _piece: '00000000-0000-0000-0000-00000000dead' })).rejects.toThrow(/Pièce absente/);
  // Pièce d'un métier que la pièce ne concerne pas : même refus que sur un poste.
  const sansPeinture = (await banc.db.query<{ id: string }>(`SELECT p.id FROM fabrication_pieces p WHERE NOT p.est_groupe AND NOT EXISTS(SELECT 1 FROM fabrication_piece_metiers m WHERE m.piece_id=p.id AND m.metier_id=2 AND m.actif) LIMIT 1`)).rows[0]?.id;
  await expect(brut({ _lecture: 'piece', _metier: 2, _piece: sansPeinture })).rejects.toThrow(/Pièce absente/);
 });
});
