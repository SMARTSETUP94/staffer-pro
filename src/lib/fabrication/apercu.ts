import { ATELIER_METIERS } from './contracts';

// Aperçu des écrans pour le bureau : mêmes lectures qu'un poste, sans session de poste et sans écriture.
export const ROLES_APERCU = ['admin','chef_chantier','atelier_chef','bureau_etude'] as const;
export const apercuAutorise = (roles: readonly string[]) => roles.some(role => (ROLES_APERCU as readonly string[]).includes(role));
export type MetierApercu = typeof ATELIER_METIERS[number]['id'];
const slug = (nom: string) => nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
export const ECRANS_APERCU = [
 ...ATELIER_METIERS.map(m => ({ id: slug(m.nom), nom: m.nom, metier: m.id as MetierApercu, atelier: false })),
 // « Qui est où » montre tout l'atelier : le métier ne sert qu'à l'ordre d'affichage, comme sur l'écran d'entrée.
 { id: 'atelier', nom: 'Qui est où – Atelier', metier: 1 as MetierApercu, atelier: true },
] as const;
export type EcranApercu = typeof ECRANS_APERCU[number];
export const ecranApercu = (id: unknown): EcranApercu => ECRANS_APERCU.find(e => e.id === id) ?? ECRANS_APERCU.find(e => e.metier === 1 && !e.atelier) ?? ECRANS_APERCU[0]!;
export const cadreApercuRecherche = (ecran: EcranApercu) => ecran.atelier ? { metier: ecran.metier, vue: 'atelier' } : { metier: ecran.metier };

