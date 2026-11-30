import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIsolatedDatabase, ACTEUR, AFFAIRE } from '../../../../e2e/fabrication/isolated-db';
import { createApercuGateway, type ApercuChainesArgs } from '../apercu-gateway';
import { hashScreenToken } from '../ecran-core.server';
import { chaineMetiers } from '../ecran-objets-etat';

// Base jetable en mémoire, données fictives : docs/propositions/ecran-reglages-chaine-a-approuver.sql est exécutée telle quelle.
type Banc = Awaited<ReturnType<typeof createIsolatedDatabase>>;
let banc: Banc; let session: string;
const AUTRE = '00000000-0000-0000-0000-0000000000a1';
const apercuPour = (utilisateur: string | null) => createApercuGateway(async () => { throw new Error('hors essai'); }, async (args: ApercuChainesArgs) => {
 const entries = Object.entries(args);
 return banc.db.transaction(async tx => {
  await tx.query(`SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`, [utilisateur ?? '', JSON.stringify({ role: utilisateur ? 'authenticated' : 'anon' })]);
  const { rows } = await tx.query<{ result: unknown }>(`SELECT public.fabrication_ecran_apercu_chaines(${entries.map(([k], i) => `${k} => $${i + 1}`).join(',')}) result`, entries.map(([, v]) => v));
  return JSON.parse(JSON.stringify(rows[0]?.result)) as unknown;
 });
});
const compte = async () => Number((await banc.db.query<{ n: number }>(`SELECT ((SELECT count(*) FROM fabrication_journal)+(SELECT count(*) FROM fabrication_ecran_sessions)+(SELECT count(*) FROM fabrication_signalements))::int n`)).rows[0]?.n);

beforeAll(async () => {
 banc = await createIsolatedDatabase(process.cwd());
 const poste = banc.postes[0]; if (!poste) throw new Error('Poste absent');
 session = 'e'.repeat(64); await banc.gateway.pair(await hashScreenToken(poste.ticket), session);
}, 60000);
afterAll(async () => { await banc.close(); });

describe('Chaîne des métiers des cartes — SQL proposé exact, données fictives', () => {
 it('mêmes pièces que le lecteur des pièces, métiers dans l’ordre de fabrication, rien d’autre que métier et état', async () => {
  const chaines = await banc.gateway.chaines(session, 3, AFFAIRE);
  const pieces = await banc.gateway.pieces(session, 3, AFFAIRE, true);
  expect(chaines.total).toBe(pieces.total); expect(chaines.total).toBeGreaterThan(0);
  expect(chaines.lignes.map(l => l.id).sort()).toEqual(pieces.lignes.map(l => l.id).sort());
  for (const ligne of chaines.lignes) {
   const { rows } = await banc.db.query<{ metier_id: number; statut: string }>('SELECT metier_id,statut FROM fabrication_piece_metiers WHERE piece_id=$1 AND actif ORDER BY ordre,metier_id', [ligne.id]);
   expect(ligne.metiers).toEqual(rows.map(r => ({ metier_id: r.metier_id, statut: r.statut })));
   expect(chaineMetiers(ligne.metiers, 3).some(p => p.poste)).toBe(true);
  }
  expect(JSON.stringify(chaines)).not.toMatch(/prix|heure|taux|montant|nom|libelle/i);
 });
 it('l’aperçu du bureau rend exactement la même chaîne et n’écrit rien', async () => {
  const avant = await compte();
  expect(await apercuPour(ACTEUR).chaines(3, AFFAIRE)).toEqual(await banc.gateway.chaines(session, 3, AFFAIRE));
  expect(await compte()).toBe(avant);
 });
 it('métier hors poste, session inconnue, pagination hors bornes, visiteur et compte sans rôle refusés', async () => {
  await expect(banc.gateway.chaines(session, 1, AFFAIRE)).rejects.toThrow();
  await expect(banc.gateway.chaines('f'.repeat(64), 3, AFFAIRE)).rejects.toThrow();
  await expect(banc.rpc('fabrication_ecran_chaines', { _empreinte: session, _metier: 3, _affaire: AFFAIRE, _debut: 0, _limite: 500 })).rejects.toThrow();
  await expect(apercuPour(AUTRE).chaines(3, AFFAIRE)).rejects.toThrow();
  await expect(apercuPour(null).chaines(3, AFFAIRE)).rejects.toThrow();
  const { rows } = await banc.db.query<{ nom: string; anon: boolean; auth: boolean; v: string }>(`SELECT proname nom,has_function_privilege('anon',oid,'EXECUTE') anon,has_function_privilege('authenticated',oid,'EXECUTE') auth,provolatile::text v FROM pg_proc WHERE proname IN ('fabrication_ecran_chaines','fabrication_ecran_apercu_chaines') ORDER BY proname`);
  expect(rows).toEqual([{ nom: 'fabrication_ecran_apercu_chaines', anon: false, auth: true, v: 's' }, { nom: 'fabrication_ecran_chaines', anon: false, auth: false, v: 'v' }]);
 });
});
