import type { PlanningPresence } from './ecran-planning';

export const PLANNING_PAGE_MS = 15_000;
export const PLANNING_PAUSE_MS = 60_000;
export const PLANNING_ROW_ATELIER_PX = 44;
export const PLANNING_ROW_METIER_MAX_PX = 74;
export const PLANNING_ROW_METIER_MIN_PX = 44;
export const PLANNING_PALETTE = 12;
/** Badge « ★ chef » : désactivé tant qu'aucune saisie atelier fiable n'existe (voir compte rendu). */
export const PLANNING_BADGE_CHEF_ACTIF: boolean = false;

export type AffaireJour = { code: string; nom: string; couleur: number };
export type PersonneGrille = {
  key: string; prenom: string; initiale: string; metier: number; chef: boolean;
  jours: Record<string, AffaireJour[]>;
};
export type LigneGrille =
  | { kind: 'metier'; metier: number; suite: boolean }
  | { kind: 'personne'; personne: PersonneGrille };

/** Couleur stable d'une affaire : indice serveur dérivé de l'id si fourni, sinon repli sur le code. */
export function couleurAffaire(code: string, couleur?: number) {
  if (couleur !== undefined && Number.isInteger(couleur) && couleur >= 0 && couleur < PLANNING_PALETTE) return couleur;
  let hash = 0;
  for (const c of code) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return hash % PLANNING_PALETTE;
}

/** Nom court : coupe au mot, 18 caractères au plus (aucun champ « nom court » n'existe en base). */
export function nomCourt(nom: string, max = 18) {
  const propre = nom.trim().replace(/\s+/g, ' ');
  if (propre.length <= max) return propre;
  const coupe = propre.slice(0, max + 1);
  const espace = coupe.lastIndexOf(' ');
  return `${(espace > 6 ? coupe.slice(0, espace) : propre.slice(0, max)).trimEnd()}…`;
}

export function personnesGrille(lignes: readonly PlanningPresence[], metier: number, tout: boolean, jours: readonly string[]) {
  const map = new Map<string, PersonneGrille>();
  const premier = jours[0] ?? '';
  for (const p of lignes) {
    if (p.absent || !p.chantier_code || !jours.includes(p.date) || (!tout && p.metier_id !== metier)) continue;
    const key = `${p.metier_id}:${p.prenom}\u0000${p.initiale}`;
    const person = map.get(key) ?? { key, prenom: p.prenom, initiale: p.initiale, metier: p.metier_id, chef: false, jours: {} };
    const jour = person.jours[p.date] ?? [];
    if (!jour.some(a => a.code === p.chantier_code)) {
      jour.push({ code: p.chantier_code, nom: p.chantier_nom, couleur: couleurAffaire(p.chantier_code, p.couleur) });
      jour.sort((a, b) => a.code.localeCompare(b.code));
    }
    person.jours[p.date] = jour;
    if (p.chef === true && p.date === premier) person.chef = true;
    map.set(key, person);
  }
  const affaireDuJour = (p: PersonneGrille) => p.jours[premier]?.[0]?.code ?? '\uffff';
  return [...map.values()].sort((a, b) =>
    (a.metier === metier ? 0 : 1) - (b.metier === metier ? 0 : 1) || a.metier - b.metier
    || affaireDuJour(a).localeCompare(affaireDuJour(b))
    || Number(b.chef) - Number(a.chef)
    || a.prenom.localeCompare(b.prenom, 'fr') || a.initiale.localeCompare(b.initiale, 'fr'));
}

/** Présents = personnes distinctes ayant au moins une affectation atelier ce jour-là. */
export function presentsJour(personnes: readonly PersonneGrille[], date: string) {
  return new Set(personnes.filter(p => (p.jours[date]?.length ?? 0) > 0).map(p => `${p.prenom}\u0000${p.initiale}`)).size;
}

/** Une case par jour : 0 vide, 1 bloc, 2 blocs côte à côte, au-delà premier numéro + « +n ». */
export function caseJour(personne: PersonneGrille, date: string) {
  const affaires = personne.jours[date] ?? [];
  if (affaires.length > 2) return { blocs: affaires.slice(0, 1), supplement: affaires.length - 1 };
  return { blocs: affaires, supplement: 0 };
}

/** Légende des seules affaires visibles : code, nom court, effectif du premier jour, tri par effectif décroissant. */
export function legendeGrille(visibles: readonly PersonneGrille[], toutes: readonly PersonneGrille[], jours: readonly string[]) {
  const premier = jours[0] ?? '';
  const affaires = new Map<string, AffaireJour>();
  for (const p of visibles) for (const date of jours) for (const bloc of caseJour(p, date).blocs) affaires.set(bloc.code, bloc);
  return [...affaires.values()].map(a => ({
    ...a, nom: nomCourt(a.nom, 22),
    effectif: new Set(toutes.filter(p => p.jours[premier]?.some(x => x.code === a.code)).map(p => `${p.prenom}\u0000${p.initiale}`)).size,
  })).sort((a, b) => b.effectif - a.effectif || a.code.localeCompare(b.code));
}

/** Pages de colonnes ; un métier coupé reprend avec un en-tête « (suite) », jamais d'en-tête orphelin en bas de colonne. */
export function paginerColonnes(personnes: readonly PersonneGrille[], capacite: number, colonnes: number, entetes: boolean): LigneGrille[][][] {
  const cap = Math.max(entetes ? 2 : 1, Math.floor(capacite));
  const cols: LigneGrille[][] = [];
  let col: LigneGrille[] = [];
  let dernier: number | undefined;
  for (const personne of personnes) {
    const nouveau = entetes && dernier !== personne.metier;
    if (col.length + (nouveau ? 2 : 1) > cap) { cols.push(col); col = []; }
    if (entetes && (nouveau || col.length === 0)) col.push({ kind: 'metier', metier: personne.metier, suite: !nouveau });
    col.push({ kind: 'personne', personne });
    dernier = personne.metier;
  }
  if (col.length) cols.push(col);
  const n = Math.max(1, colonnes);
  const pages: LigneGrille[][][] = [];
  for (let i = 0; i < cols.length; i += n) pages.push(cols.slice(i, i + n));
  return pages.length ? pages : [[]];
}

/** Écran métier : la ligne grandit jusqu'à 74 px ; sous 44 px on pagine plutôt que de réduire. */
export function hauteurLigneMetier(hauteur: number, personnes: number) {
  if (personnes <= 0) return PLANNING_ROW_METIER_MAX_PX;
  return Math.max(PLANNING_ROW_METIER_MIN_PX, Math.min(PLANNING_ROW_METIER_MAX_PX, Math.floor(hauteur / personnes)));
}
export const policeLigne = (hauteur: number) => Math.round(hauteur * 0.45);

export function pageSuivante(page: number, total: number, pause: boolean) { return pause ? page : (page + 1) % Math.max(1, total); }
