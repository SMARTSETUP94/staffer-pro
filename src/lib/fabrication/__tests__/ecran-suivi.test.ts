import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createScreenGateway, ScreenAccessError } from '../ecran-core.server';
import { createApercuGateway } from '../apercu-gateway';
import { creerCompteur, lireSuiviMetiers, momentDe, nettoyerPrenom, notePrefixee, PAUSE_COMPTE_MS, prenomsDuJour, quantiteComptee } from '../ecran-suivi';
import { etatCarte, etatPiece, auteurEtHeure } from '../ecran-objets-etat';
import { jourDeParis, lirePrenom } from '../ecran-affichage';
import { borneZoom, finesse, pagesGardees, pagesVisibles, COTE_MAX, PIXELS_PAR_PAGE } from '../ecran-plan';

const midi = new Date('2027-01-04T11:00:00Z'); // 12:00 à Paris
const base = { statut: 'a_faire' as const, prete: true, attend_metier_ids: [], par: null, termine_le: null, quantite: 4 };
const suivi = { commence_le: '2027-01-04T09:42:00Z', commence_par: 'Inès', faits: 2 };

describe('Sans le SQL du suivi', () => {
  const absente = () => { throw new ScreenAccessError('absente', 'PGRST202'); };
  it('le suivi est annoncé indisponible, sans erreur, et « Terminer » reste la validation d’aujourd’hui', async () => {
    const appels: string[] = [];
    const gateway = createScreenGateway({ rpc: async name => { appels.push(name); if (name === 'fabrication_ecran_terminer') return { deja_termine: true, par: 'Menuiserie 1', quand: null }; return absente(); } });
    expect(await lireSuiviMetiers(m => gateway.suivi('h', m, 'a'), [1, 2, 3])).toEqual({ disponible: false, lignes: [] });
    expect((await gateway.donePar('h', 3, 'p', 'Inès')).par).toBe('Menuiserie 1');
    await gateway.donePar('h', 3, 'p', '');
    expect(appels).toEqual(['fabrication_ecran_suivi', 'fabrication_ecran_terminer_par', 'fabrication_ecran_terminer', 'fabrication_ecran_terminer']);
  });
  it('une autre panne n’est pas prise pour une absence', async () => {
    const gateway = createScreenGateway({ rpc: async () => { throw new ScreenAccessError('refus', '42501'); } });
    await expect(gateway.suivi('h', 3, 'a')).rejects.toThrow();
    await expect(gateway.donePar('h', 3, 'p', 'Inès')).rejects.toThrow();
  });
  it('aperçu du bureau : même silence', async () => {
    const apercu = createApercuGateway(async () => null, undefined, async () => null);
    expect(await apercu.suivi(3, 'a')).toBeNull();
  });
});

describe('Prénom', () => {
  it('lettres, espace, tiret, apostrophe ; jamais de chiffre ni de balise ; 40 au plus', () => {
    expect(nettoyerPrenom('  Inès 2 ')).toBe('Inès');
    expect(nettoyerPrenom('<b>"Jean-Pierre"</b>')).toBe('bJean-Pierreb');
    expect(nettoyerPrenom('42')).toBe('');
    expect(Array.from(nettoyerPrenom('é'.repeat(60)))).toHaveLength(40);
  });
  it('oublié à minuit, heure de Paris', () => {
    const avant = jourDeParis(new Date('2027-01-04T22:59:00Z')); const apres = jourDeParis(new Date('2027-01-04T23:00:00Z'));
    expect([avant, apres]).toEqual(['2027-01-04', '2027-01-05']);
    const memorise = JSON.stringify({ prenom: 'Inès', jour: avant });
    expect(lirePrenom(memorise, avant)?.prenom).toBe('Inès');
    expect(lirePrenom(memorise, apres)).toBeNull();
    expect(lirePrenom('{illisible', avant)).toBeNull();
  });
  it('proposés : le planning du jour pour le métier ; deux « Inès » se distinguent par l’initiale', () => {
    const lignes = [
      { date: '2027-01-04', prenom: 'Inès', initiale: 'B', metier_id: 1 }, { date: '2027-01-04', prenom: 'Inès', initiale: 'M', metier_id: 1 },
      { date: '2027-01-04', prenom: 'Noé', initiale: 'A', metier_id: 1 }, { date: '2027-01-04', prenom: 'Noé', initiale: 'A', metier_id: 1 },
      { date: '2027-01-04', prenom: 'Paul', initiale: 'Z', metier_id: 2 }, { date: '2027-01-05', prenom: 'Demain', initiale: 'D', metier_id: 1 },
    ];
    expect(prenomsDuJour(lignes, 1, '2027-01-04')).toEqual(['Inès B', 'Inès M', 'Noé']);
    expect(prenomsDuJour(lignes, null, '2027-01-04')).toEqual(['Inès B', 'Inès M', 'Noé', 'Paul']);
  });
  it('un signalement commence par « Inès : » ; sans prénom, la note est inchangée', () => {
    expect(notePrefixee('Inès', 'Cote illisible')).toBe('Inès : Cote illisible');
    expect(notePrefixee('Inès', '')).toBe('Inès :');
    expect(notePrefixee(undefined, '  brut ')).toBe('  brut ');
    expect(notePrefixee('Inès', 'x'.repeat(3000))).toHaveLength(3000);
  });
});

describe('Badges', () => {
  it('« EN COURS · Inès · 10:42 » sur la fiche, « EN COURS · 2 sur 4 » sur la carte', () => {
    expect(etatPiece(base, midi, suivi)).toEqual({ etat: 'en_cours', libelle: 'EN COURS', detail: 'Inès · 10:42' });
    expect(etatCarte(base, midi, suivi).detail).toBe('2 sur 4');
  });
  it('quantité 1 ou 2,5 : pas de compte, la carte garde qui et quand', () => {
    for (const quantite of [1, 2.5, 201]) expect(etatCarte({ ...base, quantite }, midi, suivi).detail).toBe('Inès · 10:42');
    expect([1, 2, 4, 2.5, 200, 201].map(quantiteComptee)).toEqual([null, 2, 4, null, 200, null]);
  });
  it('commencée malgré l’attente : EN COURS ; terminée l’emporte', () => {
    expect(etatPiece({ ...base, prete: false, attend_metier_ids: [2] }, midi, suivi).etat).toBe('en_cours');
    expect(etatPiece({ ...base, statut: 'termine' }, midi, suivi).etat).toBe('termine');
  });
  it('dans « Tous », le métier commencé est nommé ; un compte trop grand est borné', () => {
    expect(etatCarte(base, midi, { ...suivi, faits: 9, metier_id: 1 }).detail).toBe('Bois · 4 sur 4');
  });
  it('terminé : « par Inès · Poste menuiserie, 14:32 » ; un poste seul s’écrit comme avant', () => {
    expect(auteurEtHeure('Inès · Poste menuiserie', '14:32')).toBe('par Inès · Poste menuiserie, 14:32');
    expect(auteurEtHeure('Menuiserie 1', '14:32')).toBe('par Menuiserie 1 · 14:32');
    expect(momentDe('2027-01-04T09:42:00Z', midi)).toBe('à 10:42');
    expect(momentDe('2027-01-03T09:42:00Z', midi)).toBe('le 03/01 à 10:42');
  });
});

describe('Plan PDF', () => {
  it('trois pages au plus en mémoire, celles à l’écran d’abord', () => {
    const hauteurs = Array.from({ length: 30 }, () => 100);
    expect(pagesVisibles(hauteurs, 0, 400)).toEqual([1, 2, 3, 4]);
    expect(pagesGardees(pagesVisibles(hauteurs, 0, 400), [1])).toEqual([1, 2, 3]);
    expect(pagesGardees([15], [1, 2, 3])).toEqual([15, 1, 2]);
    let memoire = [1];
    for (let haut = 0; haut < 3300; haut += 70) { memoire = pagesGardees(pagesVisibles(hauteurs, haut, 250), memoire); expect(memoire.length).toBeLessThanOrEqual(3); }
    expect(memoire).toContain(30);
  });
  it('un A0 reste sous la taille d’image d’une tablette, même très agrandi', () => {
    const [l, h] = [6000, 4240]; const net = finesse(l, h, 2);
    expect(l * h * net * net).toBeLessThanOrEqual(PIXELS_PAR_PAGE + 1);
    expect(Math.max(l, h) * net).toBeLessThanOrEqual(COTE_MAX);
    expect(finesse(800, 560, 2)).toBe(2);
    expect([borneZoom(0.2), borneZoom(99)]).toEqual([1, 8]);
  });
});
describe('Compte au doigt', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  // Base d'essai : ajoute l'écart reçu, entre 0 et le total, et répond après `delai`.
  function banc(faits: number, total: number, delai = 0) {
    const base = { faits, envois: [] as number[], panne: false };
    const compteur = creerCompteur(faits, total, async ecart => {
      base.envois.push(ecart); const panne = base.panne;
      if (delai) await new Promise(r => setTimeout(r, delai));
      if (panne) return null;
      base.faits = Math.min(total, Math.max(0, base.faits + ecart)); return base.faits;
    }, () => {});
    return { base, compteur };
  }
  it('trois appuis rapides : trois tout de suite à l’écran, un seul envoi', async () => {
    const { base, compteur } = banc(2, 14);
    compteur.toucher(1); compteur.toucher(1); compteur.toucher(1);
    expect([compteur.lire(), base.envois]).toEqual([5, []]);
    await vi.advanceTimersByTimeAsync(PAUSE_COMPTE_MS);
    expect([compteur.lire(), base.faits, base.envois]).toEqual([5, 5, [3]]);
    // Appuis plus lents : on attend toujours que le doigt s'arrête.
    for (let i = 0; i < 3; i++) { compteur.toucher(1); await vi.advanceTimersByTimeAsync(PAUSE_COMPTE_MS - 100); }
    expect(base.envois).toEqual([3]);
    await vi.advanceTimersByTimeAsync(100); expect([base.faits, base.envois]).toEqual([8, [3, 3]]);
  });
  it('un de plus puis un de moins : rien ne part ; jamais sous zéro ni au-dessus de la quantité', async () => {
    const { base, compteur } = banc(0, 2);
    compteur.toucher(-1); expect(compteur.lire()).toBe(0);
    compteur.toucher(1); compteur.toucher(-1);
    await vi.advanceTimersByTimeAsync(2000); expect(base.envois).toEqual([]);
    for (let i = 0; i < 5; i++) compteur.toucher(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect([compteur.lire(), base.envois]).toEqual([2, [2]]);
  });
  it('deux tablettes qui comptent ensemble s’ajoutent', async () => {
    const { base, compteur } = banc(3, 14, 200);
    compteur.toucher(1); base.faits = 5; // l'autre tablette en a ajouté deux entre-temps
    await vi.advanceTimersByTimeAsync(PAUSE_COMPTE_MS + 200);
    expect([compteur.lire(), base.faits]).toEqual([6, 6]);
  });
  it('relecture pendant un envoi : les appuis ne sont pas comptés deux fois ; on continue de toucher', async () => {
    const { base, compteur } = banc(0, 14, 1000);
    compteur.toucher(1); compteur.toucher(1);
    await vi.advanceTimersByTimeAsync(PAUSE_COMPTE_MS);
    compteur.relire(2, 14); expect(compteur.lire()).toBe(2);
    compteur.toucher(1); expect(compteur.lire()).toBe(3);
    await vi.advanceTimersByTimeAsync(1000); expect([compteur.lire(), base.faits]).toEqual([3, 2]); // première réponse reçue, second envoi en route
    await vi.advanceTimersByTimeAsync(3000);
    expect([compteur.lire(), base.faits, base.envois]).toEqual([3, 3, [2, 1]]);
  });
  it('rien de confirmé : le nombre revient à la dernière relecture, et le compte repart', async () => {
    const { base, compteur } = banc(4, 14, 500);
    base.panne = true; compteur.toucher(1);
    await vi.advanceTimersByTimeAsync(PAUSE_COMPTE_MS); expect(compteur.lire()).toBe(5);
    base.faits = 7; compteur.relire(7, 14); // l'autre tablette a compté pendant la panne
    await vi.advanceTimersByTimeAsync(500); expect(compteur.lire()).toBe(7);
    base.panne = false; compteur.toucher(1);
    await vi.advanceTimersByTimeAsync(PAUSE_COMPTE_MS + 500); expect([compteur.lire(), base.faits]).toEqual([8, 8]);
  });
  it('« vider » envoie tout de suite ce qui reste et attend la réponse (avant « Terminer », en fermant la fiche)', async () => {
    const { base, compteur } = banc(1, 4, 300);
    compteur.toucher(1); compteur.toucher(1);
    let fini = false; void compteur.vider().then(() => { fini = true; });
    await vi.advanceTimersByTimeAsync(100); expect([base.envois, fini]).toEqual([[2], false]);
    await vi.advanceTimersByTimeAsync(300); expect([base.faits, fini]).toEqual([3, true]);
    await vi.advanceTimersByTimeAsync(2000); expect(base.envois).toEqual([2]);
  });
});
