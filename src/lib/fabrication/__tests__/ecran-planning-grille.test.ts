import { describe, it, expect } from 'vitest';
import { planningFictif } from '../../../../e2e/fabrication/planning-fictif-fixture';
import { screenPlanningSchema, type PlanningPresence } from '../ecran-planning';
import {
  caseJour, hauteurLigneMetier, legendeGrille, nomCourt, pageSuivante, paginerColonnes, personnesGrille, policeLigne, presentsJour,
  PLANNING_BADGE_CHEF_ACTIF, PLANNING_PAGE_MS, PLANNING_PAUSE_MS, PLANNING_ROW_ATELIER_PX,
} from '../ecran-planning-grille';

const J = ['2026-11-30', '2026-12-01', '2026-12-02'];
const l = (prenom: string, code: string, extra: Partial<PlanningPresence> = {}): PlanningPresence =>
  ({ date: J[0]!, prenom, initiale: 'A', metier_id: 1, chantier_code: code, chantier_nom: `Chantier ${code}`, couleur: Number(code) % 12, chef: false, ...extra });

describe('Planning écran — spécification finale', () => {
  it('une case par jour : une même affaire répétée donne un seul bloc', () => {
    const [p] = personnesGrille([l('Alice', '6064'), l('Alice', '6064')], 1, false, J);
    expect(caseJour(p!, J[0]!)).toEqual({ blocs: [expect.objectContaining({ code: '6064' })], supplement: 0 });
  });
  it('deux affaires le même jour : case coupée en deux', () => {
    const [p] = personnesGrille([l('Alice', '6067'), l('Alice', '6064')], 1, false, J);
    const c = caseJour(p!, J[0]!);
    expect(c.blocs.map(b => b.code)).toEqual(['6064', '6067']); expect(c.supplement).toBe(0);
  });
  it('au-delà de deux affaires : premier numéro suivi de +n', () => {
    const [p] = personnesGrille([l('Alice', '6064'), l('Alice', '6067'), l('Alice', '6072'), l('Alice', '6081')], 1, false, J);
    const c = caseJour(p!, J[0]!);
    expect(c.blocs.map(b => b.code)).toEqual(['6064']); expect(c.supplement).toBe(3);
  });
  it('pas d’affectation : case vide', () => {
    const [p] = personnesGrille([l('Alice', '6064')], 1, false, J);
    expect(caseJour(p!, J[1]!).blocs).toEqual([]);
  });
  it('présents : personnes distinctes, pas demi-journées ni affaires', () => {
    const personnes = personnesGrille([l('Alice', '6064'), l('Alice', '6067'), l('Bruno', '6064'), l('Chloé', '6064', { date: J[1]! })], 1, false, J);
    expect(presentsJour(personnes, J[0]!)).toBe(2); expect(presentsJour(personnes, J[1]!)).toBe(1);
  });
  it('écran métier : uniquement le métier du poste ; tout l’atelier : métier du poste en premier', () => {
    const lignes = [l('Alice', '6064', { metier_id: 3 }), l('Bruno', '6064', { metier_id: 1 }), l('Chloé', '6064', { metier_id: 2 })];
    expect(personnesGrille(lignes, 3, false, J).map(p => p.prenom)).toEqual(['Alice']);
    expect(personnesGrille(lignes, 3, true, J).map(p => p.metier)).toEqual([3, 1, 2]);
  });
  it('tri dans un métier : affaire du jour, puis chef, puis nom ; sans affectation aujourd’hui en dernier', () => {
    const lignes = [l('Zoé', '6064'), l('Alice', '6067'), l('Bruno', '6064'), l('Yanis', '6064', { chef: true }), l('Aaron', '6058', { date: J[1]! })];
    expect(personnesGrille(lignes, 1, false, J).map(p => p.prenom)).toEqual(['Yanis', 'Bruno', 'Zoé', 'Alice', 'Aaron']);
  });
  it('couleur : celle du lecteur, identique pour une affaire sur tous les jours et tous les métiers', () => {
    const a = personnesGrille([l('Alice', '6064', { couleur: 4 }), l('Bruno', '6064', { date: J[2]!, metier_id: 3, couleur: 4 })], 1, true, J);
    expect(a[0]!.jours[J[0]!]![0]!.couleur).toBe(4); expect(a[1]!.jours[J[2]!]![0]!.couleur).toBe(4);
  });
  it('pagination en colonnes : métier coupé marqué (suite), jamais d’en-tête orphelin', () => {
    const lignes = [...Array.from({ length: 5 }, (_, i) => l(`M${i}`, '6064')), ...Array.from({ length: 3 }, (_, i) => l(`P${i}`, '6064', { metier_id: 3 }))];
    const pages = paginerColonnes(personnesGrille(lignes, 1, true, J), 4, 2, true);
    const forme = pages.map(page => page.map(col => col.map(x => x.kind === 'metier' ? `#${x.metier}${x.suite ? 's' : ''}` : x.personne.prenom)));
    expect(forme).toEqual([[['#1', 'M0', 'M1', 'M2'], ['#1s', 'M3', 'M4']], [['#3', 'P0', 'P1', 'P2']]]);
    for (const page of pages) for (const col of page) expect(col[col.length - 1]!.kind).toBe('personne');
  });
  it('lignes de 44 px, rotation 15 s, pause 60 s au toucher', () => {
    expect(PLANNING_ROW_ATELIER_PX).toBe(44); expect(PLANNING_PAGE_MS).toBe(15_000); expect(PLANNING_PAUSE_MS).toBe(60_000);
    expect(pageSuivante(0, 2, false)).toBe(1); expect(pageSuivante(1, 2, false)).toBe(0); expect(pageSuivante(1, 2, true)).toBe(1);
  });
  it('écran métier : ligne adaptée jusqu’à 74 px, police à 45 %', () => {
    expect(hauteurLigneMetier(800, 5)).toBe(74); expect(hauteurLigneMetier(800, 14)).toBe(57); expect(hauteurLigneMetier(800, 40)).toBe(44);
    expect(policeLigne(74)).toBe(33); expect(policeLigne(44)).toBe(20);
  });
  it('légende : affaires visibles seulement, effectif du jour sur tout le périmètre, tri décroissant', () => {
    const toutes = personnesGrille([l('Alice', '6064'), l('Bruno', '6064'), l('Chloé', '6067'), l('David', '6090')], 1, false, J);
    const visibles = toutes.filter(p => p.prenom !== 'David' && p.prenom !== 'Bruno');
    expect(legendeGrille(visibles, toutes, J).map(a => [a.code, a.effectif])).toEqual([['6064', 2], ['6067', 1]]);
  });
  it('légende : nom complet par défaut, nom court de repli seulement', () => {
    const p = personnesGrille([{ ...l('Alice', '6064'), chantier_nom: 'Salle Marseille The Ring Extension' }], 1, false, J);
    const [a] = legendeGrille(p, p, J);
    expect(a?.nom).toBe('Salle Marseille The Ring Extension'); expect(a?.court).toBe('Salle Marseille The…');
  });
  it('en-tête de métier aussi sur l’écran métier, une seule colonne si tout tient', () => {
    const pages = paginerColonnes(personnesGrille([l('Alice', '6064'), l('Bruno', '6064')], 1, false, J), 17, 2, true);
    expect(pages).toHaveLength(1); expect(pages[0]).toHaveLength(1);
    expect(pages[0]?.[0]?.map(x => x.kind)).toEqual(['metier', 'personne', 'personne']);
  });
  it('nom court coupé au mot', () => {
    expect(nomCourt('The Ring')).toBe('The Ring'); expect(nomCourt('Salle Marseille The Ring')).toBe('Salle Marseille…');
  });
  it('badge chef actif (saisie fiable dans le Planning atelier depuis 0167)', () => expect(PLANNING_BADGE_CHEF_ACTIF).toBe(true));
  it('le contrat reste strict : ni demi-journée, ni absence, ni donnée sensible', () => {
    const row = l('Alice', '6064'); const dto = { jours: J, total: 1, lignes: [row] };
    expect(screenPlanningSchema.safeParse(dto).success).toBe(true);
    for (const f of ['nom', 'motif', 'telephone', 'taux', 'heures', 'salaire', 'contrat', 'prix', 'affaire_id', 'demi_journee', 'absent'])
      expect(screenPlanningSchema.safeParse({ ...dto, lignes: [{ ...row, [f]: 'X' }] }).success).toBe(false);
    expect(screenPlanningSchema.safeParse({ ...dto, lignes: [{ ...row, couleur: 12 }] }).success).toBe(false);
  });
  it.each([['lundi', 30], ['samedi', 30], ['quarante-cinq', 45]] as const)('jeu fictif %s : %i personnes, contrat valide', (cas, n) => {
    const { today, ...dto } = planningFictif(cas);
    expect(screenPlanningSchema.safeParse(dto).success).toBe(true); expect(today).toBe(dto.jours[0]);
    expect(personnesGrille(dto.lignes, 1, true, dto.jours)).toHaveLength(n);
  });
});
