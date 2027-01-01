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

/** « Corriger » depuis la liste : la page ouvre la journée concernée. */
const jours = new Set<(jour: string) => void>();
export const demanderJour = (jour: string) => jours.forEach((f) => f(jour));
export const abonnerJour = (f: (jour: string) => void) => {
  jours.add(f);
  return () => void jours.delete(f);
};
