import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createIsolatedDatabase, ACTEUR, AFFAIRE } from '../../../../e2e/fabrication/isolated-db';
import { createApercuGateway } from '../apercu-gateway';
import { createScreenGateway, hashScreenToken } from '../ecran-core.server';
import { nettoyerPrenom } from '../ecran-suivi';

// Base jetable en mémoire, données inventées : docs/propositions/ecran-suivi-a-approuver.sql est exécutée telle quelle.
const SQL = readFileSync('docs/propositions/ecran-suivi-a-approuver.sql', 'utf8');
type Banc = Awaited<ReturnType<typeof createIsolatedDatabase>>;
let banc: Banc; let s1: string; let s2: string;
let quatre: string; let demi: string; let attente: string; let seule: string;
let fonctionsAvant: unknown; let lignesAvant: number;

const lignes = async <T>(sql: string, args: unknown[] = []) => (await banc.db.query<T>(sql, args)).rows;
const anciennes = () => lignes(`SELECT proname,md5(prosrc) m,proacl::text a FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'fabrication%' AND proname NOT LIKE '%suivi%' AND proname NOT IN ('fabrication_ecran_commencer','fabrication_ecran_pas_commence','fabrication_ecran_compter','fabrication_ecran_terminer_par','fabrication_ecran_prenom_interne') ORDER BY proname,md5(prosrc)`);
const nombre = async (sql: string, args: unknown[] = []) => Number((await lignes<{ n: number }>(sql, args))[0]?.n);
const journal = () => nombre('SELECT count(*)::int n FROM fabrication_journal');
const sonneries = () => nombre(`SELECT count(*)::int n FROM realtime.test_events WHERE event='changement' AND topic LIKE 'fabrication:metier:%' AND payload='{}'::jsonb AND private`);
const suivi = (piece: string, metier = 3) => lignes<{ commence_par: string; faits: number }>('SELECT commence_par,faits FROM fabrication_ecran_suivi WHERE piece_id=$1 AND metier_id=$2', [piece, metier]);
const etat = async (piece: string, metier = 3) => (await lignes<{ statut: string; termine_par_libelle: string | null; termine_par: string | null }>('SELECT statut,termine_par_libelle,termine_par FROM fabrication_piece_metiers WHERE piece_id=$1 AND metier_id=$2', [piece, metier]))[0];
const admin = (nom: string, args: Record<string, unknown>) => banc.rpc(nom, args, true);
const compter = (session: string, piece: string, ecart: number, prenom = '', operation: string = crypto.randomUUID()) => banc.gateway.compter(session, 3, piece, ecart, operation, prenom);
async function ajouter(nom: string, quantite: number, metiers: number[]) {
  const ids = await admin('fabrication_liste_ajouter', { _affaire: AFFAIRE, _lignes: JSON.stringify([{ nom, quantite, metiers }]) }) as string[];
  const id = ids[0]; if (!id) throw new Error('Pièce absente'); return id;
}
const apercuPour = (utilisateur: string | null, claims: Record<string, string> = {}) => createApercuGateway(async () => { throw new Error('hors essai'); }, undefined, async args => banc.db.transaction(async tx => {
  await tx.query(`SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`, [utilisateur ?? '', JSON.stringify({ role: utilisateur ? 'authenticated' : 'anon', ...claims })]);
  const { rows } = await tx.query<{ result: unknown }>('SELECT public.fabrication_ecran_apercu_suivi(_metier => $1,_affaire => $2) result', [args._metier, args._affaire]);
  return JSON.parse(JSON.stringify(rows[0]?.result)) as unknown;
}));

beforeAll(async () => {
  banc = await createIsolatedDatabase(process.cwd());
  fonctionsAvant = await anciennes();
  lignesAvant = await journal();
  await banc.db.exec(SQL);
  const [a, b] = banc.postes; if (!a || !b) throw new Error('Postes absents');
  s1 = await hashScreenToken('1'); s2 = await hashScreenToken('2');
  await banc.gateway.pair(await hashScreenToken(a.ticket), s1);
  await banc.gateway.pair(await hashScreenToken(b.ticket), s2);
  quatre = await ajouter('Caissons fictifs', 4, [3]);
  demi = await ajouter('Rouleau fictif', 2.5, [3]);
  attente = await ajouter('Fronton fictif', 1, [1, 3]);
  seule = await ajouter('Socle fictif', 1, [3]);
}, 60000);
afterAll(async () => { await banc.close(); });

describe('Suivi des tablettes — SQL proposé exact, données inventées', () => {
  it('l’application ne modifie aucune fonction existante et ne crée aucune ligne', async () => {
    expect(await anciennes()).toEqual(fonctionsAvant);
    expect(await nombre('SELECT count(*)::int n FROM fabrication_ecran_suivi')).toBe(0);
    expect(lignesAvant).toBeGreaterThan(0);
  });

  it('table fermée à tous ; fonctions réservées au serveur, sauf l’aperçu aux comptes connectés', async () => {
    expect(await nombre(`SELECT count(*)::int n FROM pg_class WHERE relname='fabrication_ecran_suivi' AND relrowsecurity`)).toBe(1);
    expect(await nombre(`SELECT count(*)::int n FROM (VALUES ('anon'),('authenticated'),('service_role')) r(role), (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE')) d(droit) WHERE has_table_privilege(r.role,'public.fabrication_ecran_suivi',d.droit)`)).toBe(0);
    const droits = await lignes<{ nom: string; anon: boolean; auth: boolean; service: boolean; cfg: string }>(`SELECT proname nom,has_function_privilege('anon',oid,'EXECUTE') anon,has_function_privilege('authenticated',oid,'EXECUTE') auth,has_function_privilege('service_role',oid,'EXECUTE') service,array_to_string(proconfig,',') cfg FROM pg_proc WHERE proname IN ('fabrication_ecran_suivi','fabrication_ecran_commencer','fabrication_ecran_pas_commence','fabrication_ecran_compter','fabrication_ecran_terminer_par','fabrication_ecran_apercu_suivi') ORDER BY proname`);
    expect(droits).toHaveLength(6);
    for (const d of droits) {
      expect(d.anon).toBe(false);
      expect(d.cfg).toBe('search_path=""');
      expect(d.auth).toBe(d.nom === 'fabrication_ecran_apercu_suivi');
      if (d.nom !== 'fabrication_ecran_apercu_suivi') expect(d.service).toBe(true);
    }
    // Même service_role, hors contrôle de session, ne passe pas.
    await expect(banc.gateway.commencer('f'.repeat(64), 3, quatre, 'Inès')).rejects.toThrow();
    await expect(banc.rpc('fabrication_ecran_commencer', { _empreinte: s1, _metier: 3, _piece: null, _prenom: 'Inès' })).rejects.toThrow();
  });

  it('deux tablettes : la première gagne, la seconde apprend qui et quand ; rien au journal, les écrans sont prévenus', async () => {
    const avant = await journal(); const signaux = await sonneries();
    const premier = await banc.gateway.commencer(s1, 3, quatre, 'Inès');
    expect(premier).toMatchObject({ deja_commence: false, deja_termine: false, par: 'Inès' });
    const second = await banc.gateway.commencer(s2, 3, quatre, 'Alberto');
    expect(second).toEqual({ deja_commence: true, deja_termine: false, par: 'Inès', quand: premier.quand });
    expect(await suivi(quatre)).toEqual([{ commence_par: 'Inès', faits: 0 }]);
    expect(await journal()).toBe(avant);
    expect(await sonneries()).toBeGreaterThan(signaux);
    expect(await banc.gateway.suivi(s2, 3, AFFAIRE)).toEqual([expect.objectContaining({ id: quatre, commence_par: 'Inès', faits: 0 })]);
  });

  it('compte : deux tablettes s’ajoutent, un envoi répété compte une fois, la pièce ne se termine pas seule à 4 sur 4', async () => {
    const envoi = crypto.randomUUID();
    expect(await compter(s1, quatre, 2, 'Inès', envoi)).toMatchObject({ par: 'Inès', faits: 2 });
    const signaux = await sonneries();
    expect((await compter(s1, quatre, 2, 'Inès', envoi)).faits).toBe(2);
    expect(await sonneries()).toBe(signaux);
    expect((await compter(s2, quatre, 1, 'Alberto')).faits).toBe(3);
    expect(await suivi(quatre)).toEqual([{ commence_par: 'Inès', faits: 3 }]);
    expect((await compter(s1, quatre, -1)).faits).toBe(2);
    expect((await compter(s2, quatre, 9)).faits).toBe(4);
    expect((await compter(s2, quatre, -9)).faits).toBe(0);
    expect((await compter(s2, quatre, 4)).faits).toBe(4);
    expect((await etat(quatre))?.statut).toBe('a_faire');
    for (const ecart of [201, -201]) await expect(compter(s1, quatre, ecart)).rejects.toThrow();
    await expect(banc.rpc('fabrication_ecran_compter', { _empreinte: s1, _metier: 3, _piece: quatre, _ecart: 1, _operation: null, _prenom: '' })).rejects.toThrow();
    expect(await suivi(quatre)).toEqual([{ commence_par: 'Inès', faits: 4 }]);
  });

  it('quantité 1 et 2,5 : pas de compte, mais « Je commence » reste possible ; zéro ne commence rien', async () => {
    await expect(compter(s1, seule, 1)).rejects.toThrow();
    await expect(compter(s1, demi, 1)).rejects.toThrow();
    expect((await banc.gateway.commencer(s1, 3, demi, '')).par).toBe('Peinture 2');
    await banc.gateway.pasCommence(s1, 3, demi);
    const vide = await ajouter('Lot fictif', 3, [3]);
    for (const ecart of [0, -1]) expect((await compter(s1, vide, ecart, 'Inès')).faits).toBe(0);
    expect(await suivi(vide)).toEqual([]);
    await compter(s1, vide, 1, 'Inès');
    expect(await suivi(vide)).toEqual([{ commence_par: 'Inès', faits: 1 }]);
    await banc.gateway.pasCommence(s2, 3, vide);
    expect(await suivi(vide)).toEqual([]);
  });

  it('pièce en attente : elle se commence quand même', async () => {
    expect((await banc.gateway.pieces(s1, 3, AFFAIRE, true)).lignes.find(p => p.id === attente)?.prete).toBe(false);
    expect((await banc.gateway.commencer(s1, 3, attente, 'Inès')).deja_commence).toBe(false);
  });

  it('terminer avec prénom : « Inès · poste », annulation inchangée, le suivi revient tel quel', async () => {
    const fait = await banc.gateway.donePar(s1, 3, quatre, 'Inès');
    expect(fait.par).toBe('Inès · Peinture 2');
    expect((await etat(quatre))?.termine_par_libelle).toBe('Inès · Peinture 2');
    const sessions = await lignes<{ id: string }>('SELECT id FROM fabrication_ecran_sessions WHERE empreinte=$1', [s1]);
    expect((await etat(quatre))?.termine_par).toBe(sessions[0]?.id);
    expect(await lignes('SELECT acteur_libelle FROM fabrication_journal WHERE reference_operation=$1', [fait.validation_id])).toEqual([{ acteur_libelle: 'Inès · Peinture 2' }]);
    // Terminée : plus de suivi à l'écran, mais la ligne attend l'annulation.
    expect((await banc.gateway.suivi(s1, 3, AFFAIRE))?.some(l => l.id === quatre)).toBe(false);
    expect((await banc.gateway.commencer(s2, 3, quatre, 'Alberto')).deja_termine).toBe(true);
    expect((await banc.gateway.donePar(s2, 3, quatre, 'Alberto'))).toMatchObject({ deja_termine: true, par: 'Inès · Peinture 2' });
    await expect(banc.gateway.undo(s2, 3, quatre, String(fait.validation_id))).rejects.toThrow();
    await banc.gateway.undo(s1, 3, quatre, String(fait.validation_id));
    expect((await etat(quatre))?.statut).toBe('a_faire');
    expect(await suivi(quatre)).toEqual([{ commence_par: 'Inès', faits: 4 }]);
  });

  it('sans prénom, ou terminée sans avoir été commencée : au nom du poste, comme aujourd’hui', async () => {
    const fait = await banc.gateway.donePar(s1, 3, seule, '12 34');
    expect(fait.par).toBe('Peinture 2');
    expect(await suivi(seule)).toEqual([]);
  });

  it('rouverte au bureau : le suivi de ce métier repart de zéro, pas celui des autres', async () => {
    await banc.gateway.commencer(s1, 1, attente, 'Noé');
    const fait = await banc.gateway.donePar(s1, 3, attente, 'Inès');
    await admin('fabrication_rouvrir', { _piece: attente, _metier: 3, _validation: fait.validation_id, _motif: 'Essai inventé' });
    expect(await suivi(attente, 3)).toEqual([]);
    expect(await suivi(attente, 1)).toHaveLength(1);
  });

  it('dupliquée : la copie n’a pas de suivi ; supprimée ou éclatée : remis à zéro', async () => {
    const copie = await admin('fabrication_dupliquer', { _piece: quatre, _nom: 'Copie fictive' }) as string;
    expect(await suivi(copie)).toEqual([]);
    expect(await suivi(quatre)).toHaveLength(1);
    await banc.gateway.commencer(s1, 3, copie, 'Inès');
    const op = await admin('fabrication_supprimer', { _piece: copie, _confirmer_validations: false }) as { suppression_id: string };
    expect(await suivi(copie)).toEqual([]);
    await admin('fabrication_suppression_annuler', { _piece: copie, _suppression: op.suppression_id });
    expect(await suivi(copie)).toEqual([]);
    const lot = await ajouter('Modules fictifs', 2, [3]);
    await banc.gateway.commencer(s1, 3, lot, 'Inès');
    await admin('fabrication_eclater', { _piece: lot, _version: 1, _reperes: JSON.stringify([{ code: 'Z1' }, { code: 'Z2' }]) });
    expect(await suivi(lot)).toEqual([]);
  });

  it('prénom avec balise, guillemets ou chiffres : du texte, nettoyé pareil par la base et par l’écran', async () => {
    const essais = ['<b>"Inès"</b>', '  Jean-Pierre   d’Arc  ', "O'Brien 2", '<script>alert(1)</script>', 'Łukasz', 'Ine\u0301s', 'A'.repeat(60), `${'A'.repeat(39)} B`, '1234', '--', '', 'Zoé\tNoël'];
    for (const essai of essais) {
      const base = (await lignes<{ v: string | null }>('SELECT public.fabrication_ecran_prenom_interne($1) v', [essai]))[0]?.v ?? '';
      expect(base, JSON.stringify(essai)).toBe(nettoyerPrenom(essai));
      expect(base).not.toMatch(/[<>"0-9]/);
      expect(base.length).toBeLessThanOrEqual(40);
    }
    const piece = await ajouter('Panneau fictif', 2, [3]);
    expect((await banc.gateway.commencer(s1, 3, piece, '<i>Léa</i> 7')).par).toBe('iLéai');
  });

  it('aperçu du bureau : le même suivi, sans rien écrire ; visiteur, compte sans rôle et connecteur refusés', async () => {
    const compte = () => nombre('SELECT (SELECT count(*) FROM fabrication_ecran_suivi)::int+(SELECT count(*) FROM fabrication_journal)::int n');
    const avant = await compte();
    expect(await apercuPour(ACTEUR).suivi(3, AFFAIRE)).toEqual(await banc.gateway.suivi(s1, 3, AFFAIRE));
    expect(await compte()).toBe(avant);
    await expect(apercuPour(null).suivi(3, AFFAIRE)).rejects.toThrow();
    await expect(apercuPour('00000000-0000-0000-0000-0000000000a1').suivi(3, AFFAIRE)).rejects.toThrow();
    await expect(apercuPour(ACTEUR, { client_id: 'connecteur' }).suivi(3, AFFAIRE)).rejects.toThrow();
  });

  it('poste révoqué : plus aucune lecture ni écriture', async () => {
    const poste = banc.postes[1]; if (!poste) throw new Error('Poste absent');
    await admin('fabrication_ecran_poste_revoquer', { _poste: poste.id, _desactiver: true });
    const gateway = createScreenGateway({ rpc: (n, a) => banc.rpc(n, a) });
    for (const essai of [() => gateway.suivi(s2, 3, AFFAIRE), () => gateway.commencer(s2, 3, seule, 'Inès'), () => gateway.compter(s2, 3, quatre, 1, crypto.randomUUID(), ''), () => gateway.pasCommence(s2, 3, quatre), () => gateway.donePar(s2, 3, quatre, 'Inès')]) await expect(essai()).rejects.toThrow();
    expect((await banc.gateway.suivi(s1, 3, AFFAIRE))?.length).toBeGreaterThan(0);
  });

  it('retour en arrière : tout ce que le fichier ajoute disparaît, les validations restent', async () => {
    const retour = SQL.split('\n').filter(l => l.startsWith('--RETOUR ')).map(l => l.slice('--RETOUR '.length)).join('\n');
    const valides = await nombre(`SELECT count(*)::int n FROM fabrication_piece_metiers WHERE statut='termine'`);
    await banc.db.exec(retour);
    expect(await anciennes()).toEqual(fonctionsAvant);
    expect(await nombre(`SELECT count(*)::int n FROM pg_proc WHERE proname LIKE 'fabrication_ecran%suivi%' OR proname IN ('fabrication_ecran_commencer','fabrication_ecran_pas_commence','fabrication_ecran_compter','fabrication_ecran_terminer_par','fabrication_ecran_prenom_interne')`)).toBe(0);
    expect(await nombre(`SELECT count(*)::int n FROM pg_class WHERE relname='fabrication_ecran_suivi'`)).toBe(0);
    expect(await nombre(`SELECT count(*)::int n FROM fabrication_piece_metiers WHERE statut='termine'`)).toBe(valides);
    await banc.gateway.done(s1, 3, demi);
  });
});
