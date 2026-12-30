/** « Heures » d'un chantier : ce que les équipes ont noté, face au devis. Des heures seulement, jamais un montant. */
import { duree, type GenreRenfort } from "@/lib/heures-equipe";

export type MetierChantier = {
  metier_id: number | null;
  metier: string;
  couleur: string | null;
  /** Heures du devis ; vide quand il ne prévoit pas ce métier. */
  prevues: number | null;
  validees: number;
  a_valider: number;
  /** Part des roads, intérimaires et sous-traitants, déjà comptée dans « validees ». */
  renfort?: number;
  personnes: number;
  derniere: string | null;
};
export type RenfortChantier = {
  societe: string;
  genres: GenreRenfort[];
  jours: number;
  /** Quatre personnes pendant deux jours : huit journées. */
  personnes_jours: number;
  heures: number;
  derniere: string;
};
export type PersonneChantier = {
  employe_id: string;
  personne: string;
  metier: string | null;
  validees: number;
  a_valider: number;
  jours: number;
  derniere: string;
};
export type SuiviChantier = {
  /** D'où viennent les heures prévues : devis signé dans Staffing, ancien devis importé, ou rien. */
  source: "devis" | "import" | null;
  prevues: number | null;
  validees: number;
  a_valider: number;
  personnes: number;
  derniere: string | null;
  metiers: MetierChantier[];
  /** Les heures des renforts, et le détail par société. */
  renfort?: number;
  renforts?: RenfortChantier[];
  /** Ce compte peut lire les noms (RH, direction, chef de projet, ou chargé d'affaires s'il n'y a pas de chef de projet). */
  noms: boolean;
  detail: PersonneChantier[] | null;
};

const MOIS =
  "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split(" ");
/** « 15 janvier » : un chantier peut durer des mois. L'année se dit quand ce n'est pas celle du jour. */
export function jusquAu(iso: string, auj = new Date()) {
  const [a, m, j] = iso.slice(0, 10).split("-").map(Number);
  return `jusqu'au ${j === 1 ? "1er" : j} ${MOIS[m - 1]}${a === auj.getFullYear() ? "" : ` ${a}`}`;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
/** Validées et à valider ensemble : une heure faite est faite, même avant que son chef la lise. */
export const faites = (x: { validees: number; a_valider: number }) =>
  r2(Number(x.validees) + Number(x.a_valider));
/** « 20 h » qui restent, ou « 12 h » de trop. Rien quand le devis ne dit rien. */
export function reste(x: { prevues: number | null; validees: number; a_valider: number }) {
  if (x.prevues === null) return null;
  const n = r2(Number(x.prevues) - faites(x));
  return { depasse: n < 0, heures: duree(Math.abs(n)) };
}
