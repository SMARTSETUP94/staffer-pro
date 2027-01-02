import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cleEtape, ecrireReference, etatFinitionSchema, ficheFinitionSchema, lireContenuFinition, litres, motFaces, nomTeinte, ongletsFinition, referenceDe } from '../fiche-finition';

const brut = (): any => JSON.parse(readFileSync(fileURLToPath(new URL('./fiches/finition-essai.json', import.meta.url)), 'utf8'));
const fiche = ficheFinitionSchema.parse(brut());
const change = (f: (x: any) => void) => { const x = brut(); f(x); return ficheFinitionSchema.safeParse(x).success; };
const etape = { cle: 'poncer', t: 'Poncer', x: '' };

describe('finition : le schéma', () => {
  it('accepte l’exemple, sans rien lui ôter', () => { expect(fiche).toEqual(brut()); });
  it.each<[string, (x: any) => void]>([
    ['un champ en trop', x => { x.litres = 3; }], ['une pièce qui parle d’une teinte absente', x => { x.pieces[0].t = 5; }], ['trois faces', x => { x.pieces[0].faces = 3; }], ['une couleur qui n’en est pas une', x => { x.teintes[0].ecran = 'noir'; }],
    ['un nuancier inconnu', x => { x.teintes[0].reference = { nuancier: 'HKS', code: '12' }; }], ['un lien', x => { x.teintes[0].demande = 'www.exemple.fr'; }], ['un prix', x => { x.teintes[0].demande = '12 € le litre'; }], ['un autre genre', x => { x.genre = 'debit'; }],
  ])('refuse %s', (_, f) => { expect(change(f)).toBe(false); });
  it('illisible vaut « pas de fiche »', () => { const dire = console.error; console.error = () => undefined; try { expect(lireContenuFinition({})).toBeNull(); expect(lireContenuFinition(undefined)).toBeNull(); } finally { console.error = dire; } });
  it('l’état refuse une heure sur une étape cochée', () => { const e = { id: 'a1000000-0000-4000-8000-000000000001', cree_le: '2027-01-04T08:00:00Z', coches: [{ cle: 'e:poncer', par: 'Olivier' }], references: [], etapes: [etape], chantier: [] }; expect(etatFinitionSchema.safeParse(e).success).toBe(true); expect(etatFinitionSchema.safeParse({ ...e, coches: [{ cle: 'e:poncer', par: 'Olivier', le: '08:00' }] }).success).toBe(false); });
});

describe('finition : ce qu’on lit', () => {
  const t = fiche.teintes[0]!;
  it('aucune référence n’est devinée', () => { expect(t.reference).toBeNull(); expect(referenceDe(t, [])).toBeNull(); expect(nomTeinte({ demande: '' })).toBe('Teinte sans nom'); expect(nomTeinte({ demande: 'noir mat' })).toBe('Noir mat'); });
  it('le choix du chef passe devant la référence du décor', () => { const decor = { ...t, reference: { nuancier: 'RAL' as const, code: '9010' } }; expect(referenceDe(decor, [])).toEqual({ texte: 'RAL 9010', par: null }); expect(referenceDe(decor, [{ cle: t.cle, nuancier: 'RAL', code: '9005', par: 'Lila' }])).toEqual({ texte: 'RAL 9005', par: 'Lila' }); expect(referenceDe(decor, [{ cle: '0'.repeat(16), nuancier: 'RAL', code: '9005', par: 'Lila' }])).toEqual({ texte: 'RAL 9010', par: null }); });
  it('écrit une référence une seule fois', () => { expect(ecrireReference({ nuancier: 'RAL', code: 'RAL 9005' })).toBe('RAL 9005'); expect(ecrireReference({ nuancier: 'NCS', code: 'S 0502-Y' })).toBe('NCS S 0502-Y'); expect(ecrireReference({ nuancier: 'libre', code: 'Comme l’échantillon' })).toBe('Comme l’échantillon'); });
  it('des litres seulement si les couches et le rendement sont donnés, au demi-litre supérieur', () => { expect(litres(15.9, null, 10)).toBeNull(); expect(litres(15.9, 2, null)).toBeNull(); expect(litres(0, 2, 10)).toBeNull(); expect(litres(15.9, 2, 10)).toBe(3.5); expect(litres(15, 2, 10)).toBe(3); expect(litres(0.4, 1, 12)).toBe(0.5); });
  it('« Étapes » ne vient que si le chef en a réglé', () => { expect(ongletsFinition({ etapes: [] })).toEqual(['teintes', 'ou']); expect(ongletsFinition({ etapes: [etape] })).toEqual(['teintes', 'ou', 'etapes']); expect(cleEtape(etape)).toBe('e:poncer'); });
  it('nomme les faces', () => { expect([0, 1, 2].map(motFaces)).toEqual(['Rien', '1 face', '2 faces']); });
});
