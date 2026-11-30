import { describe, expect, it } from 'vitest';
import { ECRANS_APERCU, apercuAutorise, cadreApercuRecherche, ecranApercu } from '../apercu';
import { ticketAppairage } from '../ecran-contracts';

describe('Aperçu des écrans — choix et droits', () => {
 it('propose les six métiers puis « Qui est où – Atelier »', () => expect(ECRANS_APERCU.map(e => e.nom)).toEqual(['Numérique', 'Métallerie', 'Menuiserie', 'Peinture', 'Impression UV', 'Tapisserie', 'Qui est où – Atelier']));
 it('admins, chefs et bureau d’études seulement', () => {
  for (const r of ['admin', 'chef_chantier', 'atelier_chef', 'bureau_etude']) expect(apercuAutorise([r])).toBe(true);
  for (const r of ['commercial', 'employe', 'rh', 'atelier_metier', 'ecran_atelier', 'logistique']) expect(apercuAutorise([r])).toBe(false);
 });
 it('un choix inconnu retombe sur Menuiserie ; l’entrée atelier ouvre la vue d’entrée', () => {
  expect(ecranApercu('inconnu').nom).toBe('Menuiserie');
  expect(cadreApercuRecherche(ecranApercu('impression-uv'))).toEqual({ metier: 9 });
  expect(cadreApercuRecherche(ecranApercu('atelier'))).toEqual({ metier: 1, vue: 'atelier' });
 });
});
describe('Champ « Code ou lien d’appairage »', () => {
 const code = 'ab12'.repeat(16);
 it('accepte le code seul ou le lien complet', () => {
  expect(ticketAppairage(`  ${code.toUpperCase()} `)).toBe(code);
  expect(ticketAppairage(`https://exemple.test/atelier-ecran#appairage=${code}`)).toBe(code);
 });
 it('refuse toute autre saisie, mot de passe prérempli compris', () => {
  for (const saisie of ['', 'MotDePasse-Fictif!2026', code.slice(1), `${code}0`, `#appairage=${code}ff`, 'zz'.repeat(32)]) expect(ticketAppairage(saisie)).toBeNull();
 });
});
