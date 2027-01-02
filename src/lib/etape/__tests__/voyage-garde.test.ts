// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { coffreMemoire, definirCoffre, effacerLectures, lireLecture } from '@/lib/hors-ligne/coffre';
import { lireVoyage } from '../voyage-garde';
const sonde = vi.hoisted(() => vi.fn());
vi.mock('../client', () => ({ sondeEtape: sonde }));
const reseau = (valeur: boolean) => Object.defineProperty(navigator, 'onLine', { value: valeur, configurable: true });
const page = { etapes: { e1: { voyage: [{ genre: 'hotel', reserve: true, lieu: 'Hôtel fictif', adresse: '1 rue fictive', numero: 'ABC', document: { id: 'doc', nom: 'Billet' } }] } } };
beforeEach(() => { definirCoffre(coffreMemoire()); sonde.mockReset(); reseau(true); });
describe('voyage avec la copie du planning', () => {
  it.each(['t:fiche', 'c:compte'])('hôtel, adresse et réservation sans réseau puis effacement : %s', async qui => {
    sonde.mockResolvedValue(page);
    expect(await lireVoyage(null, qui)).toEqual(page);
    reseau(false);
    expect(await lireVoyage(null, qui)).toEqual(page);
    expect(sonde).toHaveBeenCalledTimes(1);
    await effacerLectures({ qui });
    expect(await lireVoyage(null, qui)).toBeNull();
  });
  it('pas de conservation si hors ligne fermé, ni lecture d’un autre compte', async () => {
    sonde.mockResolvedValue(page); await lireVoyage(null);
    expect(await lireLecture('c:a','voyage')).toBeNull();
    await lireVoyage(null,'c:a'); reseau(false);
    expect(await lireVoyage(null,'c:b')).toBeNull();
  });
});
