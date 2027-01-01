/** « Hors ligne, planning lu à 8 h 12 » : la dernière lecture servie depuis la copie, le cas échéant. */
export type Lecture = { quoi: "planning" | "heures" | "journée"; le: string } | null;

let courante: Lecture = null;
const ecoutes = new Set<(l: Lecture) => void>();

export function signalerLecture(l: Lecture) {
  courante = l;
  ecoutes.forEach((f) => f(l));
}
export const lectureCourante = () => courante;
export const abonnerLecture = (f: (l: Lecture) => void) => {
  ecoutes.add(f);
  return () => void ecoutes.delete(f);
};

/** Une saisie est retirée sans être partie (« Abandonner », « Garder la sienne ») : l'écran revient à Staffing. */
const retraits = new Set<(genre: "moi" | "equipe", jour: string) => void>();
export function signalerRetrait(genre: "moi" | "equipe", jour: string, cle: string) {
  if (genre === "moi")
    try {
      // Le brouillon laissé à l'écran la ferait repartir, même après un changement d'onglet.
      // Celui de cette personne seulement : sur un appareil partagé, les autres gardent le leur.
      sessionStorage.removeItem(`heures-brouillon:${cle}:${jour}`);
    } catch {
      /* stockage indisponible : il n'y a pas de brouillon */
    }
  retraits.forEach((f) => f(genre, jour));
}
export const abonnerRetrait = (f: (genre: "moi" | "equipe", jour: string) => void) => {
  retraits.add(f);
  return () => void retraits.delete(f);
};

/** « Corriger » depuis la liste : la page ouvre la journée concernée. */
const jours = new Set<(jour: string) => void>();
export const demanderJour = (jour: string) => jours.forEach((f) => f(jour));
export const abonnerJour = (f: (jour: string) => void) => {
  jours.add(f);
  return () => void jours.delete(f);
};
