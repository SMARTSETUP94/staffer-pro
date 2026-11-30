import { describe, expect, it } from 'vitest';
import { AVERTISSEMENT_LIEN, cheminLienEcran, jetonLien, resumeNavigateur, sessionSchema } from '../ecran-contracts';
import { createScreenGateway, hashScreenToken, newScreenToken, ScreenAccessError, FONCTION_ABSENTE } from '../ecran-core.server';

describe('Lien permanent des écrans', () => {
 it('jeton aléatoire de 32 octets, seul format accepté ; toute autre valeur est écartée avant la base', () => {
  const jeton = newScreenToken();
  expect(jeton).toMatch(/^[0-9a-f]{64}$/);
  expect(jetonLien(jeton)).toBe(jeton);
  expect(newScreenToken()).not.toBe(jeton);
  for (const refuse of ['', 'abc', 'motdepasse-fictif', jeton.slice(1), `${jeton}0`, jeton.toUpperCase(), `${jeton.slice(0, 63)}g`]) expect(jetonLien(refuse)).toBeNull();
 });
 it('adresse du lien : /atelier-ecran/l/<jeton>', () => expect(cheminLienEcran('a'.repeat(64))).toBe(`/atelier-ecran/l/${'a'.repeat(64)}`));
 it('seule l’empreinte du jeton part vers la base', async () => {
  const jeton = newScreenToken(); const recu: Record<string, unknown>[] = [];
  const gateway = createScreenGateway({ rpc: async (_name, args) => { recu.push(args); return { nouvelle: true }; } });
  await gateway.openLink(await hashScreenToken(jeton), null, await hashScreenToken(newScreenToken()), 'Chrome · Android');
  expect(JSON.stringify(recu)).not.toContain(jeton);
  expect(recu[0]?.['_lien']).toBe(await hashScreenToken(jeton));
 });
 it('navigateur résumé : famille et appareil, jamais l’en-tête complet', () => {
  expect(resumeNavigateur('Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36')).toBe('Chrome · Tablette Android');
  expect(resumeNavigateur('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')).toBe('Safari · iPad');
  expect(resumeNavigateur('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0')).toBe('Edge · Windows');
  expect(resumeNavigateur('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:120.0) Gecko/20100101 Firefox/120.0')).toBe('Firefox · Mac');
  expect(resumeNavigateur('Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/85.0 Safari/537.36')).toBe('Chrome · Téléviseur');
  expect(resumeNavigateur(null)).toBe('Navigateur inconnu');
  expect(resumeNavigateur('x'.repeat(5000)).length).toBeLessThanOrEqual(60);
 });
 it('session : la vue « atelier » désigne l’écran d’entrée ; toute autre valeur est refusée', () => {
  const base = { poste_id: '00000000-0000-0000-0000-000000000001', libelle: 'Fictif', metier_ids: [3] };
  expect(sessionSchema.parse({ ...base, vue: 'atelier' }).vue).toBe('atelier');
  expect(() => sessionSchema.parse({ ...base, vue: 'admin' })).toThrow();
  expect(() => sessionSchema.parse({ ...base, vue: 'poste', taux: 1 })).toThrow();
 });
 it('avant la migration, la session retombe sur l’identité existante (vue poste) ; une révocation n’est jamais masquée', async () => {
  const identite = { poste_id: '00000000-0000-0000-0000-000000000001', libelle: 'Fictif', metier_ids: [3] };
  const absente = createScreenGateway({ rpc: async name => { if (name === 'fabrication_ecran_session') throw new ScreenAccessError('absente', FONCTION_ABSENTE); return identite; } });
  expect(await absente.session('a'.repeat(64))).toEqual({ ...identite, vue: 'poste' });
  const revoquee = createScreenGateway({ rpc: async () => { throw new ScreenAccessError('refus', '42501'); } });
  await expect(revoquee.session('a'.repeat(64))).rejects.toMatchObject({ code: '42501' });
 });
 it('avertissement affiché sous le lien : texte demandé', () => expect(AVERTISSEMENT_LIEN).toBe('Toute personne qui a ce lien voit l’écran et peut valider des pièces. Ne le partagez qu’avec l’atelier. Régénérez-le en cas de doute.'));
});
