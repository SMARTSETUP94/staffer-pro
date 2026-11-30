import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIsolatedDatabase, ACTEUR, AFFAIRE } from '../../../../e2e/fabrication/isolated-db';
import { createApercuGateway } from '../apercu-gateway';
import { hashScreenToken } from '../ecran-core.server';
import type { ScreenPiece } from '../ecran-contracts';
import { ONGLET_TOUS, METIERS_ATELIER, cartesTous, chantiersTous, fusionnerPieces, lirePiecesTous, metierEnCours, metiersOuverts, ongletEffectif, pieceTerminee, validationsAFaire } from '../ecran-tous';

const piece = (id: string, ordre: number, statut: 'a_faire' | 'termine', par: string | null = null, termine_le: string | null = null): ScreenPiece =>
 ({ id, code: null, nom: `Pièce ${id}`, quantite: 1, emplacement: null, dimensions: null, finition: null, ordre, statut, termine_le, par, prete: true, precedent: null, attend_metier_ids: [] });

describe('Onglets de métiers — règles pures', () => {
 it('avant l’ouverture en base, la tablette n’a que les métiers de son poste et pas d’onglet « Tous »', () => {
  expect(metiersOuverts([3], false)).toEqual([3]);
  expect(ongletEffectif(ONGLET_TOUS, [3], 3)).toBe(3);
  expect(ongletEffectif(1, [3], 3)).toBe(3);
 });
 it('après l’ouverture, les six métiers dans l’ordre de l’atelier, quel que soit le poste', () => {
  expect(metiersOuverts([3], true)).toEqual([4, 2, 1, 3, 9, 5]);
  expect(metiersOuverts([], true)).toEqual([...METIERS_ATELIER]);
 });
 it('le choix mémorisé de la tablette l’emporte, puis le métier par défaut du poste, puis le premier métier', () => {
  const six = metiersOuverts([1], true);
  expect(ongletEffectif(3, six, 1)).toBe(3);
  expect(ongletEffectif(ONGLET_TOUS, six, 1)).toBe(ONGLET_TOUS);
  expect(ongletEffectif(undefined, six, 1)).toBe(1);
  expect(ongletEffectif(undefined, six, null)).toBe(4);
  expect(ongletEffectif(7, six, 9)).toBe(9);
 });
});

describe('Onglet « Tous » — assemblage des lectures par métier', () => {
 const A = 'a', B = 'b';
 const parMetier = [
  { metier: 3, pieces: [piece(A, 1, 'a_faire'), piece(B, 2, 'termine', 'Peinture 1', '2026-11-30T10:00:00Z')] },
  { metier: 1, pieces: [piece(A, 1, 'termine', 'Menuiserie', '2026-11-30T09:00:00Z'), piece(B, 2, 'termine', 'Menuiserie', '2026-11-30T08:00:00Z')] },
 ];
 const chaines = [{ id: A, metiers: [{ metier_id: 1 as const, statut: 'termine' as const }, { metier_id: 3 as const, statut: 'a_faire' as const }] }];
 it('une pièce par identifiant, avec l’état de chaque métier dans l’ordre de sa chaîne (sinon l’ordre de l’atelier)', () => {
  const tous = fusionnerPieces(parMetier, chaines);
  expect(tous.map(p => p.id)).toEqual([A, B]);
  expect(tous[0]?.metiers).toEqual([{ metier_id: 1, statut: 'termine', par: 'Menuiserie', termine_le: '2026-11-30T09:00:00Z' }, { metier_id: 3, statut: 'a_faire', par: null, termine_le: null }]);
  expect(tous[1]?.metiers.map(m => m.metier_id)).toEqual([1, 3]);
 });
 it('terminée seulement quand tous ses métiers le sont ; la carte cite le dernier poste', () => {
  const [a, b] = fusionnerPieces(parMetier, chaines);
  if (!a || !b) throw new Error('Pièces absentes');
  expect(pieceTerminee(a)).toBe(false); expect(pieceTerminee(b)).toBe(true);
  expect(metierEnCours(a)).toBe(3); expect(metierEnCours(b)).toBe(3);
  const cartes = cartesTous([a, b]);
  expect(cartes[0]).toMatchObject({ statut: 'a_faire', par: null, prete: true, attend_metier_ids: [] });
  expect(cartes[1]).toMatchObject({ statut: 'termine', par: 'Peinture 1', termine_le: '2026-11-30T10:00:00Z' });
 });
 it('chantiers réunis une seule fois, en validations de métier', () => {
  const c = { id: 'c', numero: '6001', nom: 'Fictif', date_montage: '2026-12-03', total: 4, terminees: 1 };
  const d = { id: 'd', numero: '6000', nom: 'Fictif 2', date_montage: null, total: 2, terminees: 2 };
  const tous = chantiersTous([[c, d], [{ ...c, total: 3, terminees: 3 }]]);
  expect(tous).toEqual([{ ...c, total: 7, terminees: 4 }, d]);
  expect(validationsAFaire(tous[0] ?? c)).toBe('3 validations à faire');
  expect(validationsAFaire({ total: 2, terminees: 1 })).toBe('1 validation à faire');
 });
});

// Base jetable en mémoire, données fictives : docs/propositions/ecran-tous-metiers-a-approuver.sql est exécutée telle quelle.
type Banc = Awaited<ReturnType<typeof createIsolatedDatabase>>;
let banc: Banc; let a: string; let b: string;
const tous = (session: string) => lirePiecesTous({ pieces: (m, affaire, debut) => banc.gateway.pieces(session, m, affaire, true, debut), chaines: (m, affaire, debut) => banc.gateway.chaines(session, m, affaire, debut) }, AFFAIRE);
const journal = async () => (await banc.db.query<{ metier_id: number; acteur_libelle: string; evenement: string; code_piece: string | null }>(`SELECT metier_id,acteur_libelle,evenement,code_piece FROM fabrication_journal WHERE evenement IN ('termine','annule') AND acteur_libelle LIKE 'Peinture %' ORDER BY survenu_le,id`)).rows;

beforeAll(async () => {
 banc = await createIsolatedDatabase(process.cwd());
 const [p1, p2] = banc.postes; if (!p1 || !p2) throw new Error('Postes absents');
 a = 'a'.repeat(64); b = 'b'.repeat(64);
 await banc.gateway.pair(await hashScreenToken(p1.ticket), a); await banc.gateway.pair(await hashScreenToken(p2.ticket), b);
}, 60000);
afterAll(async () => { await banc.close(); });

describe('Tous les métiers sur chaque tablette — SQL proposé exact, données fictives', () => {
 it('un poste Peinture lit les chantiers et les pièces de Menuiserie et de Métallerie', async () => {
  expect((await banc.gateway.session(a)).metier_ids).toEqual([3]);
  expect((await banc.gateway.chantiers(a, 1)).total).toBeGreaterThan(0);
  expect((await banc.gateway.pieces(a, 2, AFFAIRE, true)).total).toBe(1);
  expect((await banc.gateway.reglages(a)).tous_metiers).toBe(true);
 });
 it('« Tous » : chaque pièce du chantier une fois, avec l’état de chacun de ses métiers ; aucun prix ni heure', async () => {
  const pieces = await tous(a);
  const { rows } = await banc.db.query<{ id: string }>(`SELECT id FROM fabrication_pieces WHERE affaire_id=$1 AND NOT est_groupe AND supprime_le IS NULL`, [AFFAIRE]);
  expect(pieces.map(p => p.id).sort()).toEqual(rows.map(r => r.id).sort());
  for (const p of pieces) {
   const metiers = (await banc.db.query<{ metier_id: number; statut: string }>('SELECT metier_id,statut FROM fabrication_piece_metiers WHERE piece_id=$1 AND actif ORDER BY ordre,metier_id', [p.id])).rows;
   expect(p.metiers.map(m => ({ metier_id: m.metier_id, statut: m.statut }))).toEqual(metiers);
  }
  expect(JSON.stringify(pieces)).not.toMatch(/prix|heure|taux|montant|cout/i);
 });
 it('l’aperçu du bureau assemble exactement les mêmes pièces', async () => {
  const lire = (args: object) => banc.rpc('fabrication_ecran_apercu', Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined)), true);
  const apercu = createApercuGateway(lire, args => banc.rpc('fabrication_ecran_apercu_chaines', args, true));
  expect(await lirePiecesTous({ pieces: (m, affaire, debut) => apercu.pieces(m, affaire, true, debut), chaines: (m, affaire, debut) => apercu.chaines(m, affaire, debut) }, AFFAIRE)).toEqual(await tous(a));
  expect(ACTEUR).toBeTruthy();
 });
 it('deux tablettes, deux métiers : chaque validation est au journal avec son poste ET son métier', async () => {
  const pieces = await tous(a);
  const bois = pieces.find(p => p.metiers.some(m => m.metier_id === 1 && m.statut === 'a_faire')); const peinture = pieces.find(p => p.id !== bois?.id && p.metiers.some(m => m.metier_id === 3 && m.statut === 'a_faire'));
  if (!bois || !peinture) throw new Error('Pièces fictives absentes');
  const avant = (await journal()).length;
  expect((await banc.gateway.done(a, 1, bois.id)).deja_termine).toBe(false);
  expect((await banc.gateway.done(b, 3, peinture.id)).deja_termine).toBe(false);
  const lignes = (await journal()).slice(avant);
  expect(lignes).toEqual([
   { metier_id: 1, acteur_libelle: 'Peinture 2', evenement: 'termine', code_piece: bois.code },
   { metier_id: 3, acteur_libelle: 'Peinture 1', evenement: 'termine', code_piece: peinture.code },
  ]);
  // L'autre tablette voit les deux validations, sans rien avoir fait.
  const vues = await tous(b);
  expect(vues.find(p => p.id === bois.id)?.metiers.find(m => m.metier_id === 1)).toMatchObject({ statut: 'termine', par: 'Peinture 2' });
  expect(vues.find(p => p.id === peinture.id)?.metiers.find(m => m.metier_id === 3)).toMatchObject({ statut: 'termine', par: 'Peinture 1' });
  // Une seconde validation du même métier ne double pas le journal.
  expect((await banc.gateway.done(b, 1, bois.id)).deja_termine).toBe(true);
  expect((await journal()).length).toBe(avant + 2);
 });
 it('toujours refusés : métier hors atelier ou absent, pièce qui ne porte pas ce métier, session inconnue', async () => {
  const pieces = await tous(a);
  const sansMetal = pieces.find(p => !p.metiers.some(m => m.metier_id === 2)); if (!sansMetal) throw new Error('Pièce absente');
  await expect(banc.gateway.chantiers(a, 7)).rejects.toThrow();
  await expect(banc.rpc('fabrication_ecran_chantiers', { _empreinte: a, _metier: null, _debut: 0, _limite: 100 })).rejects.toThrow();
  await expect(banc.gateway.done(a, 2, sansMetal.id)).rejects.toThrow();
  await expect(banc.gateway.piece(a, 2, sansMetal.id)).rejects.toThrow();
  await expect(banc.gateway.chantiers('f'.repeat(64), 1)).rejects.toThrow();
 });
 it('le contrôle commun garde sa signature et reste inaccessible aux visiteurs et aux comptes connectés', async () => {
  const { rows } = await banc.db.query<{ args: string; anon: boolean; auth: boolean; definer: boolean }>(`SELECT pg_get_function_identity_arguments(oid) args,has_function_privilege('anon',oid,'EXECUTE') anon,has_function_privilege('authenticated',oid,'EXECUTE') auth,prosecdef definer FROM pg_proc WHERE proname='fabrication_ecran_assert_interne'`);
  expect(rows).toEqual([{ args: '_empreinte text, _metier integer, _piece uuid', anon: false, auth: false, definer: true }]);
 });
 it('poste désactivé : plus aucun métier lisible ni validable (placé en dernier, il coupe la session)', async () => {
  const p1 = banc.postes[0]; if (!p1) throw new Error('Poste absent');
  await banc.rpc('fabrication_ecran_poste_revoquer', { _poste: p1.id, _desactiver: true }, true);
  await expect(banc.gateway.chantiers(a, 1)).rejects.toThrow();
  await expect(banc.gateway.chantiers(a, 3)).rejects.toThrow();
  expect((await banc.gateway.chantiers(b, 1)).total).toBeGreaterThan(0);
 });
});
