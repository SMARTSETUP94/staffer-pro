import { describe, expect, it } from 'vitest';
import { cleAffichage, lireAffichage } from '../ecran-affichage';

const AFFAIRE = '00000000-0000-0000-0000-000000000010';
describe('Choix d’affichage propres à chaque tablette', () => {
 it('relit chantier, onglet, filtre, métier, « Tout l’atelier » et pause', () => {
  const choix = { affaire: AFFAIRE, vue: 'planning', tout: true, metier: 3, planningTout: true, pause: true, page: 2 };
  expect(lireAffichage(JSON.stringify(choix), [1, 3])).toEqual(choix);
 });
 it('un métier que le poste n’a plus est ignoré, le reste est gardé', () => {
  expect(lireAffichage(JSON.stringify({ metier: 5, tout: true }), [1, 3])).toEqual({ tout: true });
 });
 it('valeur absente, illisible ou inattendue : aucun choix, sans erreur', () => {
  expect(lireAffichage(null, [3])).toEqual({});
  expect(lireAffichage('{pas du json', [3])).toEqual({});
  expect(lireAffichage(JSON.stringify({ vue: 'admin' }), [3])).toEqual({});
  expect(lireAffichage(JSON.stringify({ affaire: 'pas-un-identifiant' }), [3])).toEqual({});
 });
 it('champ inconnu écarté', () => expect(lireAffichage(JSON.stringify({ tout: false, jeton: 'x' }), [3])).toEqual({ tout: false }));
 it('mémoire séparée par poste', () => expect(cleAffichage('a')).not.toBe(cleAffichage('b')));
});
