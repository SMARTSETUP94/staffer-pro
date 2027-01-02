/**
 * « La permanence » (lot 2.37) : les formes rendues par la base et les règles de l'écran, sans navigateur ni base.
 * Qui peut écrire, quel jour, ce qui se garde : la base décide ; ici, on le dit, avec ou sans réseau.
 */
import { ajouterJours } from "@/lib/dispos";

export type PointRonde = { id: string; texte: string };
export type ReponsePoint = { id: string; texte: string; etat: "bon" | "probleme"; mot?: string; envoi?: string };
export type Ronde = { jour: string; finie: boolean; prenom: string; points: ReponsePoint[] };
export type JourPermanence = { jour: string; nuit?: boolean; fin?: string };
export type Relais = { id: string; cle: string; jour: string; prenom: string; texte: string; photo: boolean; mien: boolean; lu: boolean; vu: boolean };
export type Depannage = { id: string; cle: string; jour: string; quoi: string; pourquoi: Pourquoi };
export type PagePermanence = {
  jours: JourPermanence[];
  points: PointRonde[];
  rondes: Ronde[];
  depannages: Depannage[];
  relais: Relais[];
};

export const POURQUOI = [
  { id: "usure", nom: "Usure" },
  { id: "casse", nom: "Casse pendant le tournage" },
  { id: "demande", nom: "Demande en plus" },
  { id: "defaut", nom: "Défaut de chez nous" },
] as const;
export type Pourquoi = (typeof POURQUOI)[number]["id"];
export const nomPourquoi = (p: string) => POURQUOI.find((x) => x.id === p)?.nom ?? p;

export const REPONSES = [
  { id: "a_facturer", nom: "À facturer" },
  { id: "compris", nom: "Compris" },
  { id: "chez_nous", nom: "Chez nous" },
] as const;
export type ReponseDepannage = (typeof REPONSES)[number]["id"];
export const nomReponse = (r?: string) => REPONSES.find((x) => x.id === r)?.nom ?? "";

/** La phrase rappelée à celui qui écrit « Pour le suivant ». */
export const RAPPEL_RELAIS = "Ni raison d'absence, ni avis sur un collègue : seulement ce qui aide le suivant.";

const parisJour = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
const parisHeure = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

/**
 * Le jour de permanence à cet instant, comme la base (permanence_int_jour) : la nuit d'hier tant qu'elle dure, sinon
 * aujourd'hui, sinon la nuit d'hier jusqu'à midi. null : pas de permanence maintenant.
 */
export function jourPermanence(jours: JourPermanence[], maintenant: Date): string | null {
  const auj = parisJour(maintenant), hier = ajouterJours(auj, -1), heure = parisHeure(maintenant);
  const veille = jours.find((j) => j.jour === hier && j.nuit);
  if (veille?.fin && heure < veille.fin) return hier;
  if (jours.some((j) => j.jour === auj)) return auj;
  return veille && heure < "12:00" ? hier : null;
}

/** Les relais à montrer en tête : ceux des autres, pas encore lus par moi. */
export const relaisEnTete = (l: Relais[]) => l.filter((r) => !r.mien && !r.lu);
/** Les relais des sept derniers jours, lisibles par tous ceux du chantier. */
export const relaisRecents = (l: Relais[], aujourdhui: string) => l.filter((r) => r.jour >= ajouterJours(aujourdhui, -7));

/** Les réponses après un geste : le point remplacé ou ajouté ; ceux que la liste n'a plus restent, à la fin. */
export function repondrePoint(liste: PointRonde[], reponses: ReponsePoint[], r: ReponsePoint): ReponsePoint[] {
  const toutes = [...reponses.filter((x) => x.id !== r.id), r];
  const rang = (id: string) => {
    const i = liste.findIndex((p) => p.id === id);
    return i < 0 ? liste.length : i;
  };
  return toutes.sort((a, b) => rang(a.id) - rang(b.id));
}
/** Les points de la liste d'aujourd'hui qui n'ont pas encore de réponse. */
export const pointsSansReponse = (liste: PointRonde[], reponses: ReponsePoint[]) =>
  liste.filter((p) => !reponses.some((r) => r.id === p.id));

/** Le texte du signalement d'un point en problème (500 signes au plus, comme le lot 2.28). */
export const texteProbleme = (point: string, mot: string) => `Ronde, ${point} : ${mot}`.slice(0, 500);
