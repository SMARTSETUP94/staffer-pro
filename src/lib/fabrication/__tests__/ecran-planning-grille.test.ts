import { describe,it,expect } from 'vitest';
import { planningQuarante } from '../../../../e2e/fabrication/planning-40-fixture';
import { blocsJour,compteJour,paginerGrille,pageSuivante,personnesGrille,PLANNING_PAGE_MS,PLANNING_ROW_PX } from '../ecran-planning-grille';
const fixture=planningQuarante();
describe('Grille atelier — 40 personnes fictives',()=>{
 it('métier seul par défaut : 8 peintres sur les 40',()=>{const personnes=personnesGrille(fixture.lignes,3,false);expect(personnes).toHaveLength(8);expect(personnes.every(p=>p.metier===3)).toBe(true);});
 it('Tout l’atelier conserve les 40 personnes, métier du poste en premier',()=>{const personnes=personnesGrille(fixture.lignes,3,true);expect(personnes).toHaveLength(40);expect(personnes[0]?.metier).toBe(3);});
 it('compte les personnes uniques et non les demi-journées : 37 présents / 3 absents',()=>expect(compteJour(fixture.lignes,'2026-11-30')).toEqual({presents:37,absents:3}));
 it('compteurs métier portent sur tout le métier, pas seulement la page',()=>expect(compteJour(personnesGrille(fixture.lignes,3,false).flatMap(p=>p.lignes),'2026-11-30')).toEqual({presents:8,absents:0}));
 it('même chantier AM/PM fusionné en une journée',()=>{const p=personnesGrille(fixture.lignes,3,false)[1];if(!p)throw new Error('Personne absente');expect(blocsJour(p,'2026-11-30').fusion).toBe(true);});
 it('chantiers différents conservés en deux blocs',()=>{const p=personnesGrille(fixture.lignes,3,false)[0];if(!p)throw new Error('Personne absente');const b=blocsJour(p,'2026-11-30');expect(b.fusion).toBe(false);expect(b.codes).toEqual([['6064'],['6067']]);});
 it('absence sans chantier ni motif dans les cases',()=>{const p=personnesGrille(fixture.lignes,3,true).find(p=>p.prenom==='Yanis');if(!p)throw new Error('Personne absente');expect(blocsJour(p,'2026-11-30')).toEqual({codes:[[],[]],absents:[true,true],fusion:false});});
 it('1080p : 40 personnes réparties sans perte en deux pages de lignes 32 px',()=>{const pages=paginerGrille(personnesGrille(fixture.lignes,3,true),736,true);expect(pages).toHaveLength(2);expect(pages.every(p=>p.length*PLANNING_ROW_PX<=736)).toBe(true);expect(pages.flat().filter(p=>p.kind==='personne')).toHaveLength(40);});
 it('768p : aucune page ne dépasse son espace, métier répété à chaque page',()=>{const pages=paginerGrille(personnesGrille(fixture.lignes,3,true),400,true);expect(pages).toHaveLength(4);expect(pages.every(p=>p.length*32<=400&&p[0]?.kind==='metier')).toBe(true);});
 it('rotation toutes les 15 secondes, suspendue dès le toucher',()=>{expect(PLANNING_PAGE_MS).toBe(15000);expect(pageSuivante(0,2,false)).toBe(1);expect(pageSuivante(1,2,false)).toBe(0);expect(pageSuivante(0,2,true)).toBe(0);});
});