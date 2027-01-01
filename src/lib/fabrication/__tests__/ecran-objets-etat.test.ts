import { describe, expect, it } from 'vitest';
import { chaineLue, chaineMetiers, compteursChantier, etatPiece, heureValidation, libelleTerminer } from '../ecran-objets-etat';
import { densiteCartes, geometrieCartes } from '../ecran-objets-grille';

const midi = new Date('2026-11-30T11:00:00Z'); // 12:00 à Paris
const base = { statut: 'a_faire' as const, prete: true, attend_metier_ids: [], par: null, termine_le: null };

describe('État d’une pièce sur l’écran atelier', () => {
  it('pièce prête : « À FAIRE », jamais « Prête »', () => {
    expect(etatPiece(base, midi)).toEqual({ etat: 'a_faire', libelle: 'À FAIRE', detail: '' });
  });
  it('métier précédent non terminé : « EN ATTENTE de Métallerie »', () => {
    expect(etatPiece({ ...base, prete: false, attend_metier_ids: [2] }, midi)).toEqual({ etat: 'attente', libelle: 'EN ATTENTE', detail: 'de Métallerie' });
    expect(etatPiece({ ...base, prete: false, attend_metier_ids: [4, 2] }, midi).detail).toBe('de Numérique, Métallerie');
  });
  it('terminée : « TERMINÉ » avec le poste et l’heure de Paris', () => {
    expect(etatPiece({ ...base, statut: 'termine', par: 'Menuiserie 1', termine_le: '2026-11-30T13:32:00Z' }, new Date('2026-11-30T15:00:00Z')))
      .toEqual({ etat: 'termine', libelle: 'TERMINÉ', detail: 'par Menuiserie 1 · 14:32' });
  });
  it('terminée un autre jour : la date précède l’heure ; sans auteur ni heure, le badge reste seul', () => {
    expect(heureValidation('2026-11-29T13:32:00Z', midi)).toBe('29/11 14:32');
    expect(etatPiece({ ...base, statut: 'termine' }, midi).detail).toBe('');
    expect(heureValidation('pas une date', midi)).toBe('');
  });
  it('terminée l’emporte sur l’attente', () => {
    expect(etatPiece({ ...base, statut: 'termine', prete: false, attend_metier_ids: [2] }, midi).etat).toBe('termine');
  });
});

describe('Chaîne des métiers', () => {
  const chaine = [{ metier_id: 4, statut: 'termine' as const }, { metier_id: 2, statut: 'termine' as const }, { metier_id: 1, statut: 'a_faire' as const }, { metier_id: 3, statut: 'a_faire' as const }];
  it('« Num ✓ · Métal ✓ · Bois ● · Peint ○ »', () => {
    expect(chaineMetiers(chaine, 1).map(p => `${p.court} ${p.symbole}`).join(' · ')).toBe('Num ✓ · Métal ✓ · Bois ● · Peint ○');
  });
  it('le métier du poste est marqué, quel que soit son état', () => {
    expect(chaineMetiers(chaine, 3).filter(p => p.poste).map(p => p.nom)).toEqual(['Peinture']);
    expect(chaineMetiers(chaine, 9).some(p => p.poste)).toBe(false);
  });
  it('un seul métier « à son tour » : le premier non terminé, même si un suivant est déjà fait', () => {
    const desordre = [{ metier_id: 4, statut: 'a_faire' as const }, { metier_id: 1, statut: 'termine' as const }, { metier_id: 3, statut: 'a_faire' as const }];
    expect(chaineMetiers(desordre, 1).map(p => p.symbole)).toEqual(['●', '✓', '○']);
    expect(chaineLue(chaineMetiers(desordre, 1))).toBe('Numérique à son tour, Menuiserie terminé, Peinture à venir');
  });
  it('chaîne vide : aucune pastille', () => { expect(chaineMetiers([], 1)).toEqual([]); });
});

describe('En-tête du chantier et bouton', () => {
  it('« 6 à faire · 0 terminées »', () => {
    expect(compteursChantier(6, 0).texte).toBe('6 à faire · 0 terminées');
    expect(compteursChantier(24, 1).texte).toBe('23 à faire · 1 terminée');
    expect(compteursChantier(2, 5).aFaire).toBe(0);
  });
  it('le bouton nomme le métier pour lequel on valide', () => {
    expect(libelleTerminer(1)).toBe('Terminer – Menuiserie');
    expect(libelleTerminer(9)).toBe('Terminer – Impression UV');
  });
});

describe('Place du bouton libellé dans les cartes', () => {
  it('carte moyenne : au moins 64 px de bouton plus le texte, à toutes les échelles', () => {
    for (const e of [0.72, 0.85, 1]) { const g = geometrieCartes('moyenne', 1400, e); expect(g.rangee).toBeGreaterThanOrEqual(148); expect(g.rangeeMax).toBeGreaterThanOrEqual(g.rangee); }
  });
  it('tuile repère : assez large pour le code et le bouton « Terminer »', () => {
    for (const [largeur, e] of [[1500, 1], [1040, 0.72]] as const) { const g = geometrieCartes('compacte', largeur, e); expect((largeur - (g.colonnesRepere - 1) * 8) / g.colonnesRepere).toBeGreaterThanOrEqual(150); }
  });
  it('les seuils de densité ne changent pas', () => {
    expect([6, 7, 12, 13].map(n => densiteCartes(n))).toEqual(['grande', 'moyenne', 'moyenne', 'compacte']);
  });
});
