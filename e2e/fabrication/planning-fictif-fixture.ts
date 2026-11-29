// Jeu entièrement fictif pour la recette du planning écran. Jamais chargé par src ni par la production.
import type { PlanningPresence, ScreenPlanning } from '../../src/lib/fabrication/ecran-planning';

export type CasPlanning = 'lundi' | 'samedi' | 'quarante-cinq';
const PRENOMS = ['Alice','Amadou','Anaïs','Antoine','Arthur','Baptiste','Bruno','Camille','Chloé','Clara','David','Dylan','Élodie','Émile','Emma','Enzo','Éric','Fatou','Gabriel','Hugo','Inès','Jade','Jules','Kevin','Laura','Léa','Louis','Lucas','Manon','Marie','Maxime','Mehdi','Nadia','Nicolas','Paul','Romain','Sarah','Sofia','Thomas','Yanis','Zoé','Victor','Salomé','Rayan','Olivia'];
const AFFAIRES = [['6064','Salle Marseille The Ring'],['6067','Galerie des couleurs'],['6072','Pavillon central'],['6058','Scène modulable'],['6081','Mobilier exposition'],['6090','Décor événement'],['6093','Vitrine itinérante']] as const;
// Répartition par métier (ids atelier : 1 Menuiserie, 2 Métallerie, 3 Peinture, 4 Numérique, 5 Tapisserie)
const metierDe = (index: number, total: number) => { const part = index / total; return part < 0.3 ? 1 : part < 0.5 ? 3 : part < 0.7 ? 2 : part < 0.87 ? 4 : 5; };

export function planningFictif(cas: CasPlanning): ScreenPlanning & { today: string } {
  const total = cas === 'quarante-cinq' ? 45 : 30;
  const jours = cas === 'samedi' ? ['2026-11-27', '2026-11-28', '2026-11-30'] : ['2026-11-30', '2026-12-01', '2026-12-02'];
  const lignes: PlanningPresence[] = [];
  PRENOMS.slice(0, total).forEach((prenom, index) => {
    const metier_id = metierDe(index, total);
    const initiale = String.fromCharCode(65 + (index * 7) % 26);
    jours.forEach((date, j) => {
      const samedi = date === '2026-11-28';
      if (samedi && index % 4 !== 0) return;            // samedi travaillé par une partie de l'équipe seulement
      if (!samedi && (index + j) % 11 === 10) return;   // quelques cases sans affectation
      const a = (Math.floor(index / 4) + j) % AFFAIRES.length;
      const codes = [a];
      if (index % 6 === 1) codes.push((a + 2) % AFFAIRES.length);                                   // 2 affaires le même jour
      if (index % 13 === 5) codes.push((a + 2) % AFFAIRES.length, (a + 4) % AFFAIRES.length);       // 3 affaires : « +2 »
      for (const c of new Set(codes)) {
        const affaire = AFFAIRES[c]; if (!affaire) continue;
        lignes.push({ date, prenom, initiale, metier_id, chantier_code: affaire[0], chantier_nom: affaire[1], couleur: 0, chef: false });
      }
    });
  });
  // Un chef du jour par chantier et par jour (règle 0167) : la première personne rencontrée.
  const vus = new Set<string>();
  for (const x of lignes) { const k = `${x.date}:${x.chantier_code}`; if (!vus.has(k)) { vus.add(k); x.chef = true; } }
  // Couleur comme le lecteur : rang du numéro parmi les affaires présentes dans la fenêtre.
  const rangs = [...new Set(lignes.map(x => x.chantier_code))].sort();
  for (const x of lignes) x.couleur = rangs.indexOf(x.chantier_code) % 12;
  return { jours, total: lignes.length, lignes, today: jours[0] ?? '' };
}
