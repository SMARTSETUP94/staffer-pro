import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  cleModule, cleModuleSuivante, cotes, dejaPosees, estEnModules, ficheMontageSchema, francais, lignesReunir, lireContenuFiche, modulesMontes, nombreDeVis, phraseEtape, piecesDeLEtape, texteALire, type FicheMontage,
} from '../fiche-montage';
import { creerCoches } from '../fiche-coches';

const lire = (nom: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(`./fiches/${nom}.json`, import.meta.url)), 'utf8'));
// Deux objets inventés : un comptoir sans fixation choisie, une cloison vissée.
const comptoir = ficheMontageSchema.parse(lire('comptoir-essai')); const cloison = ficheMontageSchema.parse(lire('cloison-essai'));
const change = (f: (x: any) => void) => { const x = structuredClone(comptoir) as any; f(x); return ficheMontageSchema.safeParse(x).success; };
const enModules = (q: number[]): FicheMontage => ({ ...cloison, modules: q.map((n, i) => ({ ...cloison.modules[0]!, nom: `Module ${i + 1}`, q: n })) });

describe('fiche de montage : le schéma', () => {
  it('accepte les deux exemples, sans rien leur ôter', () => { expect(comptoir).toEqual(lire('comptoir-essai')); expect(cloison).toEqual(lire('cloison-essai')); });
  it.each<[string, (x: any) => void]>([
    ['un champ en trop', x => { x.prix = 12; }], ['un champ en trop dans une étape', x => { x.modules[0].S[0].duree = 5; }], ['un lien', x => { x.objet.consigne = 'voir https://exemple.fr'; }],
    ['une adresse en www', x => { x.objet.nom = 'www.exemple.fr'; }], ['une balise', x => { x.reunir.outils.push('<b>maillet</b>'); }], ['un prix en euros', x => { x.reunir.quinc[0].q = '12 €'; }], ['un prix en toutes lettres', x => { x.reunir.quinc[0].x = '12 euros'; }],
    ['un nombre infini', x => { x.objet.kg = Infinity; }], ['un nombre en texte', x => { x.objet.q = '1'; }], ['une autre version', x => { x.version = 2; }], ['un autre genre', x => { x.genre = 'debit'; }],
    ['une étape qui parle d’une pièce absente', x => { x.modules[0].S[0].I[0] = 999; }], ['une jonction avec une pièce absente', x => { x.modules[0].S.at(-1).j.push({ a: 0, b: 999, k: 'x', l: 10, s: [[0, 0, 0, 1, 1, 1]] }); }],
    ['une arrivée de moins que de pièces', x => { x.modules[0].S[0].d.pop(); }], ['une matière absente', x => { x.reunir.pieces[0].k = 'inconnue'; }], ['un volume incomplet', x => { const p = x.modules[0].pcs.find((v: any) => v.h); p.h.pop(); }],
    ['un volume et une plaque à la fois', x => { const p = x.modules[0].pcs.find((v: any) => v.h); p.p = { o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1], e: 10, x: [[0, 0], [1, 0], [1, 1]], t: [] }; }],
    ['aucun module', x => { x.modules = []; }], ['une couleur qui n’en est pas une', x => { Object.values<any>(x.matieres)[0].c = 'red;background:url(x)'; }],
  ])('refuse %s', (_, f) => { expect(change(f)).toBe(false); });
  it('une fiche illisible vaut « pas de fiche »', () => { const dire = console.error; console.error = () => undefined; try { expect(lireContenuFiche({ genre: 'montage' })).toBeNull(); expect(lireContenuFiche(null)).toBeNull(); expect(lireContenuFiche(lire('cloison-essai'))).toEqual(cloison); } finally { console.error = dire; } });
});

describe('fiche de montage : ce qu’on lit', () => {
  it('une ligne par pièce, quincaillerie et outil, chacune sa clé', () => {
    const l = lignesReunir(comptoir); expect(l).toHaveLength(comptoir.reunir.pieces.length + comptoir.reunir.quinc.length + comptoir.reunir.outils.length);
    expect(new Set(l.map(x => x.cle)).size).toBe(l.length); expect(l.every(x => x.cle.length <= 60 && /^[pqo]:/.test(x.cle))).toBe(true);
  });
  it('chaque pièce arrive une fois et une seule', () => { for (const f of [comptoir, cloison]) for (const m of f.modules) { const vues = m.S.flatMap(s => s.I); expect([...vues].sort((a, b) => a - b)).toEqual(m.pcs.map((_, i) => i)); } });
  it('à chaque étape, ce qui est déjà posé vient des étapes d’avant', () => { const m = cloison.modules[0]!; expect(dejaPosees(m, 0)).toEqual([]); expect(dejaPosees(m, 2).sort((a, b) => a - b)).toEqual([...(m.S[0]?.I ?? []), ...(m.S[1]?.I ?? [])].sort((a, b) => a - b)); });
  it('les pièces d’une étape se regroupent par repère', () => { const m = cloison.modules[0]!; const e = m.S[1]!; const p = piecesDeLEtape(cloison, m, e); expect(p.reduce((n, x) => n + x.ici, 0)).toBe(e.I.length); });
  it('les vis : deux sur une petite jonction, sinon une par écartement, plus une', () => { expect(nombreDeVis(60, 200)).toBe(2); expect(nombreDeVis(119, 200)).toBe(2); expect(nombreDeVis(120, 200)).toBe(2); expect(nombreDeVis(600, 200)).toBe(4); expect(nombreDeVis(610, 200)).toBe(5); });
  it('les cotes gardent leur demi-millimètre', () => { expect(cotes({ L: 1887.5, l: 600 })).toBe('1\u202f887,5 × 600 mm'); expect(cotes({ L: 2400, l: 0 })).toBe('2\u202f400 mm de long'); });
  it('le début d’un signalement dit l’étape', () => { expect(phraseEtape(cloison.modules[0]!, 0)).toBe(francais(`Étape 1 sur ${cloison.modules[0]!.S.length}, « ${cloison.modules[0]!.S[0]!.t.replace(/\.$/, '')} ».`)); });
  it('la voix dit la phrase, les pièces et ce qui tient', () => { const t = texteALire(cloison, cloison.modules[0]!, 1); expect(t.startsWith(cloison.modules[0]!.S[1]!.t)).toBe(true); expect(t).toMatch(/Tu prends : 9 /); });
  it('un « : » ne commence jamais une ligne', () => { expect(francais('à plat : « oui » ?')).toBe('à plat\u00a0: «\u00a0oui\u00a0»\u00a0?'); });
});

describe('fiche de montage : les modules montés', () => {
  it('ne se comptent que pour un objet fait de modules', () => { expect(estEnModules(comptoir)).toBe(false); expect(estEnModules(enModules([2]))).toBe(true); });
  it('un de plus prend la première place libre, un de moins rend la dernière', () => {
    const f = enModules([3, 1]); const c = new Set([cleModule(0, 1), cleModule(0, 3)]); expect(modulesMontes(f, 0, c)).toBe(2); expect(modulesMontes(f, 1, c)).toBe(0);
    expect(cleModuleSuivante(f, 0, c, 1)).toBe('m:0:2'); expect(cleModuleSuivante(f, 0, c, -1)).toBe('m:0:3'); c.add('m:0:2'); expect(cleModuleSuivante(f, 0, c, 1)).toBeNull(); expect(cleModuleSuivante(f, 1, c, -1)).toBeNull(); expect(cleModuleSuivante(f, 7, c, 1)).toBeNull();
  });
});

describe('les lignes cochées', () => {
  const banc = () => {
    const envois: Array<{ cle: string; coche: boolean; rendre: (v: { remplacee: boolean; coches: { cle: string; par: string }[] } | null) => void }> = []; let dessins = 0;
    const c = creerCoches([{ cle: 'p:A', par: 'Inès' }], (cle, coche) => new Promise(rendre => { envois.push({ cle, coche, rendre }); }), () => { dessins += 1; });
    return { c, envois, souffle: async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); }, dessins: () => dessins };
  };
  it('une coche se voit avant la réponse, et part seule', async () => { const b = banc(); b.c.toucher('p:B', 'Paul'); expect(b.c.lire().get('p:B')).toBe('Paul'); await b.souffle(); expect(b.envois.map(e => [e.cle, e.coche])).toEqual([['p:B', true]]); });
  it('un refus la remet comme avant', async () => { const b = banc(); b.c.toucher('p:A', null); expect(b.c.lire().has('p:A')).toBe(false); await b.souffle(); b.envois[0]!.rendre(null); await b.souffle(); expect(b.c.lire().get('p:A')).toBe('Inès'); });
  it('deux appuis sur la même ligne avant l’envoi reviennent au point de départ', async () => { const b = banc(); b.c.toucher('p:B', 'Paul'); b.c.toucher('p:B', 'Paul'); await b.souffle(); expect(b.c.lire().has('p:B')).toBe(false); expect(b.envois.at(-1)).toMatchObject({ cle: 'p:B', coche: false }); });
  it('une relecture ne mange pas un appui en cours, et garde ce que les autres ont coché', async () => { const b = banc(); b.c.toucher('p:B', 'Paul'); await b.souffle(); b.c.relire([{ cle: 'p:A', par: 'Inès' }, { cle: 'p:C', par: 'Zoé' }]); expect([...b.c.lire().keys()].sort()).toEqual(['p:A', 'p:B', 'p:C']); b.envois[0]!.rendre({ remplacee: false, coches: [{ cle: 'p:A', par: 'Inès' }, { cle: 'p:B', par: 'Paul' }, { cle: 'p:C', par: 'Zoé' }] }); await b.souffle(); expect(b.c.lire().size).toBe(3); });
  it('les envois partent un par un, dans l’ordre', async () => { const b = banc(); b.c.toucher('p:B', null); b.c.toucher('p:C', null); await b.souffle(); expect(b.envois).toHaveLength(1); b.envois[0]!.rendre({ remplacee: false, coches: [] }); await b.souffle(); expect(b.envois.map(e => e.cle)).toEqual(['p:B', 'p:C']); });
  it('la première personne garde la ligne', () => { const b = banc(); b.c.toucher('p:A', 'Paul'); b.c.toucher('p:A', 'Paul'); expect(b.c.lire().get('p:A')).toBe('Inès'); });
});
