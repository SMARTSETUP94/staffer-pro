/**
 * « Heures de l'équipe » : types des réponses de la base et calculs d'affichage purs.
 * Aucune règle de droit ici : la base décide (fonctions heures_*). Aucun taux ni montant.
 */
import { ajouterJours, parseJour } from "@/lib/dispos";

export type Statut = "soumis" | "valide" | "rejete";
export type AffaireRef = { id: string; numero: string; nom: string };
export type Lieu = "atelier" | "terrain" | "bureau";

export const CODES = [
  { code: "atelier", nom: "Atelier ou dépôt", sous: "Sans chantier précis", horaires: true },
  { code: "ecole", nom: "École ou formation", sous: "Apprentissage, stage", horaires: true },
  { code: "bureau", nom: "Réunion ou bureau", sous: "Administratif, repérage", horaires: true },
  {
    code: "conge",
    nom: "Congé, RTT ou récupération",
    sous: "Journée non travaillée",
    horaires: false,
  },
  { code: "maladie", nom: "Arrêt maladie", sous: "Envoyez l'arrêt à la RH", horaires: false },
  { code: "non_travaille", nom: "Je n'ai pas travaillé", sous: "Rien ce jour-là", horaires: false },
] as const;
export const nomCode = (code: string | null | undefined) =>
  // « absent » : ce que lit un chef quand la raison ne le regarde pas, et la RH tant que personne ne l'a dite.
  code === "absent"
    ? "Absent"
    : code === "autre"
      ? "Autre absence"
      : (CODES.find((c) => c.code === code)?.nom ?? code ?? "");
export const codeAvecHoraires = (code: string | null | undefined) =>
  code !== "absent" && code !== "autre" && (CODES.find((c) => c.code === code)?.horaires ?? true);

export type PrevuHeures = {
  debut?: string | null;
  fin?: string | null;
  pause?: number | null;
  heures?: number | null;
  nuit?: number | null;
  sur?: boolean | null;
};

export type LignePerso = {
  id: string;
  genre: "affaire" | "code";
  affaire: AffaireRef | null;
  code: string | null;
  lieu: Lieu | null;
  etape: string | null;
  debut: string | null;
  fin: string | null;
  pause: number;
  heures: number;
  nuit: number;
  statut: Statut;
  motif: string | null;
  chef: string | null;
};
export type PrevuPerso = PrevuHeures & {
  affaire: AffaireRef | null;
  code: string | null;
  lieu: Lieu | null;
  etape: string | null;
  chef: string | null;
};
export type SuiviJour = {
  geste: "corriger" | "saisir" | "retirer";
  ou: string | null;
  effet: string | null;
  motif: string | null;
  par: string | null;
};
/** « Corrigé par Jade LEROUX : 6102, 8 h au lieu de 9 h 30. » La raison s'affiche à côté. */
export const phraseSuivi = (s: SuiviJour) => {
  const geste = { corriger: "Corrigé", saisir: "Saisi", retirer: "Retiré" }[s.geste];
  const effet = (s.effet ?? "")
    .replace(/,? ?(saisi et validé|validé|retiré)$/, "")
    .replace(/(\d+(?:,\d+)?) h/g, (_, n: string) => duree(Number(n.replace(",", "."))));
  return `${geste} par ${s.par ?? "votre chef"} : ${[s.ou, effet === "0 h" ? "" : effet].filter(Boolean).join(", ")}.`;
};
export type JourPerso = {
  jour: string;
  ferme: boolean;
  repas_non_fourni: boolean;
  mot: string | null;
  envoye_le: string | null;
  /** Ce qu'un chef ou la RH a changé depuis l'envoi. */
  suivi?: SuiviJour[];
  lignes: LignePerso[];
  prevu: PrevuPerso[];
  /** Un jour travaillé pour cette personne, sans rien au planning : du lundi au vendredi pour un permanent. */
  attendu?: boolean;
};
/** Ce que la base sait de la personne : son lieu habituel, ses jours oubliés, et si elle donne des dispos. */
export type ContextePerso = { lieu: Lieu | null; manques: string[]; intermittent?: boolean };
export type SemainePerso = { lundi: string; aujourdhui: string; total: number; jours: JourPerso[] };

export type Droit = "valider" | "voir";
export type PersonneEquipe = {
  employe_id: string;
  personne: string;
  prenom: string;
  metier: string | null;
  metier_id: number | null;
  regime: string;
  apprenti: boolean;
};
export type LigneJourEquipe = PersonneEquipe & {
  id: string | null;
  genre: "affaire" | "code";
  affaire: AffaireRef | null;
  code: string | null;
  lieu: Lieu | null;
  etape: string | null;
  debut: string | null;
  fin: string | null;
  pause: number | null;
  heures: number | null;
  nuit: number | null;
  statut: Statut | null;
  motif: string | null;
  source: string | null;
  prevu: PrevuHeures | null;
  chef: string | null;
  chef_titre: string | null;
  droit: Droit;
  ailleurs: boolean;
  repas_non_fourni: boolean;
  mot: string | null;
  dispo: Dispo | null;
};
export type JourEquipe = {
  jour: string;
  aujourdhui: string;
  total: boolean;
  arrete: boolean;
  lignes: LigneJourEquipe[];
  /** Roads, intérimaires, sous-traitants du jour. Absent tant que la base ne les connaît pas. */
  renforts?: RenfortsJour;
};

export type GenreRenfort = "road" | "interim" | "independant" | "autre";
/** Des personnes d'une autre société. « heures » et « nuit » valent pour une personne, « total » pour toutes. */
export type Renfort = {
  id: string;
  affaire: AffaireRef;
  societe: { id: string; nom: string };
  genre: GenreRenfort;
  metier_id: number | null;
  metier: string | null;
  lieu: "atelier" | "terrain";
  nombre: number;
  debut: string;
  fin: string;
  pause: number;
  heures: number;
  nuit: number;
  total: number;
  noms: string | null;
  mot: string | null;
  par: string | null;
  maj: string;
  /** D'autres personnes que celles de la même société déjà notées à ces heures. */
  en_plus?: boolean;
};
export type RenfortsJour = {
  /** Ce compte peut en déclarer sur au moins un chantier ; la base décide ensuite chantier par chantier. */
  ecrit: boolean;
  lignes: Renfort[];
  /** L'annuaire : les dernières appelées d'abord, avec ce qu'elles avaient envoyé. */
  societes: { id: string; nom: string; genre: GenreRenfort | null }[];
  metiers: { id: number; libelle: string; code: string }[];
  /** Le métier d'atelier dont ce compte est le chef par défaut, s'il y en a un. */
  mon_metier: number | null;
};

export type LigneSemaineEquipe =
  | {
      jour: string;
      droit: Droit;
      id: string | null;
      genre: "affaire" | "code";
      affaire: AffaireRef | null;
      code: string | null;
      lieu: Lieu | null;
      etape: string | null;
      debut: string | null;
      fin: string | null;
      pause: number | null;
      heures: number | null;
      nuit: number | null;
      statut: Statut | null;
      motif: string | null;
      prevu: PrevuHeures | null;
      chef: string | null;
    }
  | {
      jour: string;
      droit: "autre";
      heures: number | null;
      statut: Statut | null;
      chef: string | null;
    };
export type PersonneSemaine = PersonneEquipe & {
  total: number;
  manques: string[];
  plus_46: boolean;
  plus_12: boolean;
  lignes: LigneSemaineEquipe[];
  journees: Record<string, { repas_non_fourni: boolean; mot: string | null }>;
};
export type SemaineEquipe = {
  lundi: string;
  aujourdhui: string;
  total: boolean;
  personnes: PersonneSemaine[];
};

export type Dispo = "pas_dispo" | "tout" | "journee" | "soiree";
export type Besoin = {
  etape_id: string;
  etape_maj: string;
  jour: string;
  type: string;
  affaire: AffaireRef;
  debut: string | null;
  fin: string | null;
  soir: boolean;
  nb_personnes: number | null;
  nb_prevues: number;
  manque: number | null;
  mien: boolean;
  /** Quelqu'un planifié depuis les dispos, sans fiche : son nom, pas d'identifiant. */
  prevus: { employe_id: string | null; personne: string }[];
  demandes: { id: string; employe_id: string; personne: string; par: string | null }[];
};
export type PersonneProchaine = PersonneEquipe & {
  a_repondu: boolean;
  inscrit: boolean;
  jours: { jour: string; dispo: Dispo | null; absence: string | null; prevu: string[] }[];
};
export type Prochaine = {
  lundi: string;
  aujourdhui: string;
  peut_affecter: boolean;
  besoins: Besoin[];
  personnes: PersonneProchaine[];
};
export type PersonneDuJour = PersonneEquipe & { dispo: Dispo | null; pris: boolean };

export type Geste =
  | { type: "valider"; id: string }
  | {
      type: "corriger";
      id: string;
      debut: string | null;
      fin: string | null;
      pause: number;
      lieu?: Lieu;
      motif?: string;
    }
  | { type: "demander"; id: string; motif: string }
  /** Une ligne notée par erreur : elle sort des totaux, avec la raison ; rien n'est supprimé. */
  | { type: "retirer"; id: string; motif: string }
  | {
      type: "saisir";
      employe_id: string;
      jour: string;
      affaire_id?: string;
      code?: string;
      debut?: string;
      fin?: string;
      pause?: number;
      lieu?: Lieu;
      etape?: string;
      repas_non_fourni?: boolean;
    }
  | { type: "repas"; employe_id: string; jour: string; valeur: boolean }
  | { type: "demander_personne"; etape_id: string; jour: string; employe_id: string }
  /** Une société et un nombre de personnes, jamais quelqu'un de l'équipe. Avec « id » : changer une ligne. */
  | {
      type: "renfort";
      id?: string;
      maj?: string;
      jour?: string;
      affaire_id?: string;
      societe?: string;
      societe_id?: string;
      genre?: GenreRenfort;
      lieu?: "atelier" | "terrain";
      metier_id?: number;
      nombre?: number;
      debut?: string;
      fin?: string;
      pause?: number;
      noms?: string;
      mot?: string;
      en_plus?: boolean;
    }
  | { type: "renfort_retirer"; id: string; maj?: string; motif: string };

export type Envoi = {
  affaire_id?: string;
  code?: string;
  debut?: string;
  fin?: string;
  pause?: number;
  lieu?: Lieu;
  etape?: string;
};

// ---------------------------------------------------------------- Durées et horaires

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** 8 → « 8 h » ; 7.5 → « 7 h 30 » ; 0.5 → « 30 min ». */
export function duree(heures: number | null | undefined): string {
  const min = Math.round((Number(heures) || 0) * 60);
  const h = Math.floor(Math.abs(min) / 60),
    m = Math.abs(min) % 60;
  const signe = min < 0 ? "−" : "";
  if (!h && m) return `${signe}${m} min`;
  // 2 778 h 15 : une espace fine entre les milliers.
  const milliers = String(h).replace(/\B(?=(\d{3})+$)/g, "\u202f");
  return `${signe}${milliers} h${m ? ` ${String(m).padStart(2, "0")}` : ""}`;
}
export const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const deMinutes = (n: number) => {
  const x = ((n % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};
export const decaler = (hhmm: string, quarts: number) => deMinutes(minutes(hhmm) + 15 * quarts);
/** Les choix proposés : 0 h à 23 h 45, et 0 min à 5 h de pause. */
export const QUARTS = Array.from({ length: 96 }, (_, i) => deMinutes(i * 15));
export const PAUSES = Array.from({ length: 21 }, (_, i) => i * 15);
/** « d'Omar », « de Jade », « de Yanis ». */
export const dePrenom = (prenom: string) =>
  `${/^(?:[aeiouàâäéèêëîïôöùûüœæ]|y(?![aeiouàâéèêëîï])|h(?![aoà]))/i.test(prenom) ? "d'" : "de "}${prenom}`;
/** « 08:00 » → « 8 h » ; « 08:15 » → « 8 h 15 ». */
export function heureTexte(hhmm: string | null | undefined): string {
  if (!hhmm) return "";
  const h = Number(hhmm.slice(0, 2)),
    m = hhmm.slice(3, 5);
  return `${h} h${m !== "00" ? ` ${m}` : ""}`;
}
export const pauseTexte = (pause: number | null | undefined) =>
  pause ? duree(pause / 60) : "0 min";
/** « 8 h à 17 h, pause 1 h ». */
export function horaires(
  debut: string | null | undefined,
  fin: string | null | undefined,
  pause: number | null | undefined,
): string {
  if (!debut || !fin) return "";
  return `${heureTexte(debut)} à ${heureTexte(fin)}, ${pause ? `pause ${duree(pause / 60)}` : "sans pause"}`;
}
/** Même calcul que heures_int_calcul : fin avant ou égale au début = le lendemain ; nuit de minuit à 6 h. */
export function calculHeures(
  debut: string | null | undefined,
  fin: string | null | undefined,
  pause: number | null | undefined,
): { total: number; nuit: number } {
  if (!debut || !fin) return { total: 0, nuit: 0 };
  const d = minutes(debut);
  let f = minutes(fin);
  if (f <= d) f += 1440;
  const total = r2((f - d - (pause ?? 0)) / 60);
  const nuit = r2(
    (Math.max(0, Math.min(f, 360) - d) + Math.max(0, Math.min(f, 1800) - Math.max(d, 1440))) / 60,
  );
  return { total, nuit: Math.max(0, Math.min(nuit, total)) };
}
export function ecartPrevu(heures: number, prevu: PrevuHeures | null | undefined): string | null {
  if (!prevu || prevu.heures === null || prevu.heures === undefined) return null;
  const d = r2(heures - Number(prevu.heures));
  if (Math.abs(d) < 0.01) return "comme prévu";
  return `${duree(Math.abs(d))} de ${d > 0 ? "plus" : "moins"} que prévu`;
}

// ---------------------------------------------------------------- Dates (heure de Paris fournie par la base)

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const MOIS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];
const indexJour = (iso: string) => (parseJour(iso).getUTCDay() + 6) % 7;
export const nomJour = (iso: string) => JOURS[indexJour(iso)]!;
export const nomMois = (iso: string) => MOIS[parseJour(iso).getUTCMonth()]!;
const numero = (iso: string) => {
  const n = parseJour(iso).getUTCDate();
  return n === 1 ? "1er" : String(n);
};
const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** « Mardi 5 janvier ». */
export const jourLong = (iso: string) =>
  `${majuscule(nomJour(iso))} ${numero(iso)} ${nomMois(iso)}`;
/** « mardi 5 ». */
export const jourCourt = (iso: string) => `${nomJour(iso)} ${numero(iso)}`;
export const dateCourte = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** « Du 4 au 10 janvier ». */
export function duAu(lundi: string): string {
  const dim = ajouterJours(lundi, 6);
  return nomMois(lundi) === nomMois(dim)
    ? `Du ${numero(lundi)} au ${numero(dim)} ${nomMois(dim)}`
    : `Du ${numero(lundi)} ${nomMois(lundi)} au ${numero(dim)} ${nomMois(dim)}`;
}
export const aujourdhuiParisIso = () =>
  new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date());

// ---------------------------------------------------------------- Ma journée

export type LigneBrouillon = {
  cle: string;
  id?: string;
  affaire: AffaireRef | null;
  code: string | null;
  lieu: Lieu | null;
  etape: string | null;
  chef: string | null;
  debut: string | null;
  fin: string | null;
  pause: number;
  statut?: Statut;
  motif?: string | null;
  sur?: boolean;
  /** Ligne ajoutée à la main : on demande « À l'atelier » ou « Sur place ». */
  ajoutee?: boolean;
};
export type Brouillon = { lignes: LigneBrouillon[]; repas: boolean; mot: string };

const DEBUT_DEFAUT = "08:00",
  FIN_DEFAUT = "17:00",
  PAUSE_DEFAUT = 60;

export function ligneNeuve(
  cle: string,
  choix: { affaire?: AffaireRef; code?: string },
  /** Fin de la dernière ligne du jour : la nouvelle commence là, sans pause. */
  apres?: string | null,
  /** Lieu habituel du métier : un machiniste est sur place, un peintre à l'atelier. Sans lui, la base décide. */
  lieu?: Lieu | null,
): LigneBrouillon {
  const code = choix.code ?? null;
  const avec = code ? codeAvecHoraires(code) : true;
  const suite = avec && apres ? apres : null;
  return {
    cle,
    affaire: choix.affaire ?? null,
    code,
    lieu: code ? null : (lieu ?? null),
    etape: null,
    chef: null,
    debut: avec ? (suite ?? DEBUT_DEFAUT) : null,
    fin: avec ? (suite ? (suite < FIN_DEFAUT ? FIN_DEFAUT : decaler(suite, 4)) : FIN_DEFAUT) : null,
    pause: avec && !suite ? PAUSE_DEFAUT : 0,
    ajoutee: true,
  };
}
/** La journée telle qu'elle s'ouvre : ce qui est enregistré, sinon le prévu déjà rempli. */
export function brouillonDuJour(j: JourPerso): Brouillon {
  const lignes: LigneBrouillon[] = j.lignes.map((l) => ({
    cle: l.id,
    id: l.id,
    affaire: l.affaire,
    code: l.code,
    lieu: l.lieu,
    etape: l.etape,
    chef: l.chef,
    debut: l.debut,
    fin: l.fin,
    pause: l.pause ?? 0,
    statut: l.statut,
    motif: l.motif,
  }));
  if (!j.envoye_le) {
    for (const [i, p] of j.prevu.entries()) {
      const code = p.affaire ? null : p.code;
      if (!p.affaire && !code) continue;
      const avec = code ? codeAvecHoraires(code) : true;
      lignes.push({
        cle: `prevu-${i}`,
        affaire: p.affaire,
        code,
        lieu: p.affaire ? p.lieu : null,
        etape: p.etape,
        chef: p.chef,
        debut: avec ? (p.debut ?? DEBUT_DEFAUT) : null,
        fin: avec ? (p.fin ?? FIN_DEFAUT) : null,
        pause: avec ? (p.pause ?? PAUSE_DEFAUT) : 0,
        sur: p.sur ?? (p.affaire ? false : undefined),
      });
    }
  }
  return { lignes, repas: j.repas_non_fourni, mot: j.mot ?? "" };
}
export function totauxBrouillon(b: Brouillon) {
  return b.lignes.reduce(
    (t, l) => {
      const c = calculHeures(l.debut, l.fin, l.pause);
      return { total: r2(t.total + c.total), nuit: r2(t.nuit + c.nuit) };
    },
    { total: 0, nuit: 0 },
  );
}
export const repasPossible = (b: Brouillon) => {
  const t = totauxBrouillon(b);
  return t.total - t.nuit >= 7;
};
/** Les lignes envoyées à la base : les validées ne partent que si une autre ligne porte le même chantier (la base les garde telles quelles). « Absent » est déjà noté : il ne part pas. */
export function lignesAEnvoyer(b: Brouillon): Envoi[] {
  const cle = (l: LigneBrouillon) => l.affaire?.id ?? l.code;
  const modifiables = new Set(b.lignes.filter((l) => l.statut !== "valide").map(cle));
  return b.lignes
    .filter((l) => l.code !== "absent" && (l.statut !== "valide" || modifiables.has(cle(l))))
    .map((l) => {
      const e: Envoi = l.affaire ? { affaire_id: l.affaire.id } : { code: l.code! };
      if (l.debut && l.fin) {
        e.debut = l.debut;
        e.fin = l.fin;
        e.pause = l.pause;
      }
      if (l.affaire && l.lieu) e.lieu = l.lieu;
      if (l.affaire && l.etape) e.etape = l.etape;
      return e;
    });
}
export type EtatJour = "valide" | "change" | "revoir" | "envoye" | "manque" | "auj" | "";
/** Un chef a corrigé ou retiré des heures depuis l'envoi : le jour le dit, sans attendre qu'on l'ouvre. */
const touche = (j: JourPerso) => (j.suivi ?? []).some((s) => s.geste !== "saisir");
export function etatJourPerso(j: JourPerso, aujourdhui: string): EtatJour {
  if (j.lignes.some((l) => l.statut === "rejete")) return "revoir";
  if (j.lignes.length && j.lignes.every((l) => l.statut === "valide"))
    return touche(j) ? "change" : "valide";
  if (j.lignes.length) return "envoye";
  if (touche(j) && !j.ferme) return "revoir";
  if (j.jour === aujourdhui) return "auj";
  if (j.jour < aujourdhui && !j.ferme && (j.attendu || j.prevu.some((p) => p.affaire)))
    return "manque";
  return "";
}
export const LIBELLE_ETAT: Record<EtatJour, string> = {
  valide: "validé",
  change: "changé",
  envoye: "envoyé",
  manque: "manque",
  revoir: "à revoir",
  auj: "auj.",
  "": "",
};
export const joursManquants = (s: SemainePerso) =>
  s.jours.filter((j) => etatJourPerso(j, s.aujourdhui) === "manque");

export const marquerAttendus = (s: SemainePerso, manques: readonly string[]): SemainePerso => {
  const m = new Set(manques);
  return { ...s, jours: s.jours.map((j) => ({ ...j, attendu: m.has(j.jour) })) };
};

/** La dernière journée envoyée depuis cet appareil : « Comme hier » la reprend quand rien n'est prévu. */
export type DerniereJournee = { jour: string; lignes: LigneBrouillon[] };
export function aRetenir(jour: string, b: Brouillon): DerniereJournee | null {
  const lignes = b.lignes.filter((l) => l.debut && l.fin);
  return lignes.length
    ? {
        jour,
        lignes: lignes.map((l) => ({
          cle: "",
          affaire: l.affaire,
          code: l.code,
          lieu: l.lieu,
          etape: l.etape,
          chef: null,
          debut: l.debut,
          fin: l.fin,
          pause: l.pause,
          ajoutee: true,
        })),
      }
    : null;
}
export const phraseDerniere = (d: DerniereJournee) =>
  `${jourCourt(d.jour)} : ${d.lignes
    .map(
      (l) =>
        `${l.affaire ? `${l.affaire.numero} ${l.affaire.nom}` : nomCode(l.code)}, ${heureTexte(l.debut)} à ${heureTexte(l.fin)}`,
    )
    .join(" ; ")}`;

// ---------------------------------------------------------------- Qui n'a rien envoyé

export type Manquant = PersonneEquipe & {
  jours: string[];
  chef: string | null;
  compte: boolean;
  telephone: string | null;
  acces: "ouvert" | "en_attente" | "compte" | "jamais";
  /** La personne connectée elle-même : comptée dans son mois, jamais à relancer ni à saisir par elle. */
  moi?: boolean;
  matricule?: string | null;
};
export type Manquants = {
  du: string;
  au: string;
  jusqu_au: string;
  total: boolean;
  personnes: Manquant[];
};
const unis = (a: readonly string[], b: readonly string[]) => [...new Set([...a, ...b])].sort();
/** La semaine du chef, avec ceux qui n'ont rien envoyé et que le planning ne connaît pas. */
export function avecManquants(
  personnes: readonly PersonneSemaine[],
  m: Manquants | undefined,
): PersonneSemaine[] {
  if (!m) return [...personnes];
  const par = new Map(m.personnes.map((p) => [p.employe_id, p]));
  const vus = new Set(personnes.map((p) => p.employe_id));
  return [
    ...personnes.map((p) => {
      const x = par.get(p.employe_id);
      return x ? { ...p, manques: unis(p.manques, x.jours) } : p;
    }),
    ...m.personnes
      .filter((x) => !vus.has(x.employe_id))
      .map(
        ({
          jours,
          chef: _c,
          compte: _k,
          telephone: _t,
          acces: _a,
          matricule: _m,
          moi: _i,
          ...p
        }) => ({
          ...p,
          total: 0,
          manques: jours,
          plus_46: false,
          plus_12: false,
          lignes: [],
          journees: {},
        }),
      ),
  ].sort((a, b) => a.personne.localeCompare(b.personne, "fr"));
}
/** Un SMS prêt sur le téléphone du chef : c'est lui qui l'envoie. */
export const lienSms = (telephone: string, texte: string) =>
  `sms:${telephone}?&body=${encodeURIComponent(texte)}`;

// ---------------------------------------------------------------- Chef : la journée

export type Saisie = {
  on: boolean;
  debut: string | null;
  fin: string | null;
  pause: number;
  repas: boolean;
  motif?: string;
};
/** Ligne de la feuille du jour : une ligne lue, ou ajoutée à la main par le chef. */
export type LigneFeuille = LigneJourEquipe & { cle: string; ajoutee?: boolean };

export const cleLigne = (
  l: Pick<LigneJourEquipe, "employe_id" | "id" | "affaire" | "code" | "lieu">,
) => l.id ?? `${l.employe_id}|${l.affaire?.id ?? l.code}|${l.lieu ?? ""}`;
/** Ce que la base dit d'une journée : la feuille ne repart de zéro que si cela change. */
export const empreinteJour = (j: { jour: string; lignes: readonly LigneJourEquipe[] }) =>
  `${j.jour}\n${j.lignes
    .map((l) =>
      [cleLigne(l), l.statut, l.debut, l.fin, l.pause, l.repas_non_fourni, l.droit].join("|"),
    )
    .sort()
    .join("\n")}`;
export function saisieInitiale(l: LigneFeuille): Saisie {
  const sans = l.code ? !codeAvecHoraires(l.code) : false;
  return {
    on: l.ajoutee ? true : !!l.id && l.statut !== "rejete",
    debut: sans ? null : (l.debut ?? l.prevu?.debut ?? DEBUT_DEFAUT),
    fin: sans ? null : (l.fin ?? l.prevu?.fin ?? FIN_DEFAUT),
    pause: sans ? 0 : (l.pause ?? l.prevu?.pause ?? PAUSE_DEFAUT),
    repas: l.repas_non_fourni,
  };
}
export const horairesModifies = (l: LigneJourEquipe, s: Saisie) =>
  !!l.id && (s.debut !== l.debut || s.fin !== l.fin || s.pause !== (l.pause ?? 0));
export const personnesPrenom = (noms: string[]) =>
  noms.length <= 1
    ? (noms[0] ?? "")
    : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`;

const intervalle = (debut: string, fin: string): [number, number] => {
  const d = minutes(debut),
    f = minutes(fin);
  return [d, f <= d ? f + 1440 : f];
};
/** Deux créneaux d'un même envoi en même temps : la règle de la base (17 h et 17 h se touchent seulement). */
export function creneauxSeChevauchent(lignes: readonly Envoi[]): boolean {
  const plages = lignes.flatMap((l) => (l.debut && l.fin ? [intervalle(l.debut, l.fin)] : []));
  return plages.some(([a, b], i) => plages.slice(i + 1).some(([c, d]) => a < d && c < b));
}
/** Le créneau que la ligne occupera : ce que le chef va enregistrer, sinon ce qui est déjà en base. */
function creneau(l: LigneFeuille, s: Saisie) {
  const [debut, fin] =
    l.droit === "valider" && s.on ? [s.debut, s.fin] : l.id ? [l.debut, l.fin] : [null, null];
  return debut && fin ? { debut, fin, plage: intervalle(debut, fin) } : null;
}
/** Une personne notée deux fois à la même heure : la base refuserait la feuille, autant le dire sur la ligne. Clé de ligne → « 6101, 8 h à 17 h ». */
export function chevauchements(
  lignes: readonly LigneFeuille[],
  saisies: Record<string, Saisie>,
): Record<string, string> {
  const r: Record<string, string> = {};
  const vus = lignes.map((l) => ({ l, c: creneau(l, saisies[l.cle] ?? saisieInitiale(l)) }));
  for (const { l, c } of vus) {
    const s = saisies[l.cle] ?? saisieInitiale(l);
    // Seulement sur la ligne que le chef ajoute ou change : celles qui sont déjà en base ne bougent pas.
    if (!c || l.droit !== "valider" || !s.on || (l.id && !horairesModifies(l, s))) continue;
    const autre = vus.find(
      (x) =>
        x.l !== l &&
        x.l.employe_id === l.employe_id &&
        x.c &&
        x.c.plage[0] < c.plage[1] &&
        c.plage[0] < x.c.plage[1],
    );
    if (autre)
      r[l.cle] =
        `${autre.l.affaire?.numero ?? nomCode(autre.l.code)}, ${heureTexte(autre.c!.debut)} à ${heureTexte(autre.c!.fin)}`;
  }
  return r;
}
/** Un deuxième chantier le même jour : son horaire prévu s'il est libre, sinon la suite du premier, sans pause, comme sur le téléphone. */
export function horairesSuite(
  prevu: PrevuHeures | null | undefined,
  autres: readonly { debut: string | null; fin: string | null }[],
): { debut: string; fin: string; pause: number } | null {
  const pris = autres.flatMap((a) => (a.debut && a.fin ? [intervalle(a.debut, a.fin)] : []));
  if (!pris.length) return null;
  const debut = prevu?.debut ?? DEBUT_DEFAUT,
    fin = prevu?.fin ?? FIN_DEFAUT;
  const [d, f] = intervalle(debut, fin);
  if (!pris.some(([a, b]) => a < f && d < b)) return null;
  const suite = Math.max(...pris.map(([, b]) => b));
  const jusqua = f > suite ? f : suite + 60;
  return jusqua > 1440 ? null : { debut: deMinutes(suite), fin: deMinutes(jusqua), pause: 0 };
}
/** Heures de jour de la personne, toutes ses lignes ensemble : le repas se demande à partir de 7 h dans la journée. */
export function heuresDeJour(
  employe: string,
  lignes: readonly LigneFeuille[],
  saisies: Record<string, Saisie>,
): number {
  return r2(
    lignes
      .filter((l) => l.employe_id === employe)
      .reduce((t, l) => {
        const s = saisies[l.cle] ?? saisieInitiale(l);
        if (l.droit !== "valider") return t + Number(l.heures ?? 0) - Number(l.nuit ?? 0);
        const c = calculHeures(s.debut, s.fin, s.pause);
        return s.on || l.id ? t + c.total - c.nuit : t;
      }, 0),
  );
}

/** Les gestes à enregistrer depuis la feuille du jour. Une ligne reçue non cochée n'est pas touchée. */
export function gestesDuJour(
  jour: string,
  lignes: readonly LigneFeuille[],
  saisies: Record<string, Saisie>,
): Geste[] {
  const gestes: Geste[] = [],
    repas: Geste[] = [],
    vus = new Set<string>();
  for (const l of lignes) {
    const s = saisies[l.cle] ?? saisieInitiale(l);
    if (l.droit !== "valider" || !s.on) continue;
    if (!l.id) {
      gestes.push({
        type: "saisir",
        employe_id: l.employe_id,
        jour,
        ...(l.affaire ? { affaire_id: l.affaire.id } : { code: l.code! }),
        ...(s.debut && s.fin ? { debut: s.debut, fin: s.fin, pause: s.pause } : {}),
        ...(l.affaire && l.lieu ? { lieu: l.lieu } : {}),
        ...(l.affaire && l.etape ? { etape: l.etape } : {}),
        // Le repas est celui de la journée, peut-être déjà noté chez un autre chef : on n'envoie que ce qui change.
        ...(s.repas !== l.repas_non_fourni ? { repas_non_fourni: s.repas } : {}),
      });
      vus.add(l.employe_id);
      continue;
    }
    if (horairesModifies(l, s))
      gestes.push({
        type: "corriger",
        id: l.id,
        debut: s.debut,
        fin: s.fin,
        pause: s.pause,
        ...(s.motif?.trim() ? { motif: s.motif.trim() } : {}),
      });
    else if (l.statut === "soumis") gestes.push({ type: "valider", id: l.id });
    if (s.repas !== l.repas_non_fourni && !vus.has(l.employe_id)) {
      vus.add(l.employe_id);
      repas.push({ type: "repas", employe_id: l.employe_id, jour, valeur: s.repas });
    }
  }
  return [...gestes, ...repas];
}
/** « 4 personnes, 30 h. 3 personnes sans heures ». */
export function resumeJour(lignes: readonly LigneFeuille[], saisies: Record<string, Saisie>) {
  const la = new Set<string>(),
    tous = new Set<string>(),
    recu = new Set<string>();
  let total = 0;
  for (const l of lignes) {
    // Les lignes d'un autre chef ne sont pas dans « mes » totaux.
    if (l.droit !== "valider") continue;
    const s = saisies[l.cle] ?? saisieInitiale(l);
    // Un congé ou un arrêt déjà posé n'est pas une personne « sans heures ».
    if (!l.id && !s.on && l.code && !codeAvecHoraires(l.code)) continue;
    tous.add(l.employe_id);
    if (l.id) recu.add(l.employe_id);
    if (s.on) {
      la.add(l.employe_id);
      total += calculHeures(s.debut, s.fin, s.pause).total;
    }
  }
  const sans = [...tous].filter((id) => !la.has(id) && !recu.has(id)).length;
  return { personnes: la.size, total: r2(total), sans };
}
export const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** « Reçu du téléphone » : ce que la personne a fait, en clair. */
export function etatRecu(l: LigneJourEquipe): {
  texte: string;
  ton: "vert" | "orange" | "gris" | "bleu";
} {
  if (l.statut === "valide") return { texte: "Validé", ton: "vert" };
  if (l.statut === "rejete") return { texte: "Correction demandée", ton: "orange" };
  if (l.id) {
    const e = ecartPrevu(Number(l.heures), l.prevu);
    if (e && e !== "comme prévu") return { texte: e, ton: "orange" };
    return {
      texte: l.source === "chef" ? "Saisi par un chef" : e ? "Reçu, comme prévu" : "Reçu",
      ton: "bleu",
    };
  }
  if (l.ailleurs) return { texte: "A déclaré ailleurs", ton: "orange" };
  if (l.dispo === "pas_dispo") return { texte: "Avait dit : pas dispo", ton: "orange" };
  if (l.code) return { texte: nomCode(l.code), ton: "gris" };
  return { texte: "Rien reçu", ton: "gris" };
}

// ---------------------------------------------------------------- Chef : la semaine

export function alertesSemaine(p: PersonneSemaine): string[] {
  const a: string[] = [];
  if (p.manques.length) a.push(`il manque ${personnesPrenom([...p.manques].sort().map(nomJour))}`);
  if (p.plus_46) a.push("plus de 46 h");
  if (p.plus_12) {
    const parJour = new Map<string, number>();
    for (const l of p.lignes)
      if (l.statut === "soumis" || l.statut === "valide")
        parJour.set(l.jour, (parJour.get(l.jour) ?? 0) + Number(l.heures ?? 0));
    a.push(
      `plus de 12 h ${personnesPrenom([...parJour].filter(([, h]) => h > 12).map(([j]) => nomJour(j)))}`.trim(),
    );
  }
  // Une absence et presque toute une journée : l'une des deux est sans doute une erreur. Jamais validé d'un seul geste.
  const doubles = [
    ...new Set(
      p.lignes.flatMap((l) =>
        l.droit !== "autre" && ["conge", "maladie", "absent"].includes(l.code ?? "")
          ? [l.jour]
          : [],
      ),
    ),
  ].filter(
    (j) =>
      p.lignes
        .filter((l) => l.jour === j && (l.statut === "soumis" || l.statut === "valide"))
        .reduce((t, l) => t + Number(l.heures ?? 0), 0) > 5,
  );
  if (doubles.length)
    a.push(`absence et heures le même jour, ${personnesPrenom(doubles.sort().map(nomJour))}`);
  if (p.lignes.some((l) => l.statut === "rejete")) a.push("correction demandée");
  return a;
}
export const gestesValiderSemaine = (p: PersonneSemaine, jour?: string): Geste[] =>
  p.lignes.flatMap((l) =>
    l.droit === "valider" &&
    "id" in l &&
    l.id &&
    l.statut === "soumis" &&
    (!jour || l.jour === jour)
      ? [{ type: "valider" as const, id: l.id }]
      : [],
  );

export const messageRelanceHeures = (prenom: string, manques: string[], lien: string) =>
  `Bonjour ${prenom}, il manque vos heures ${manques.length > 1 ? "des" : "du"} ${personnesPrenom([...manques].sort().map(jourCourt))}. Vous pouvez les envoyer ici : ${lien} Merci !`;
export type SansNouvelles = {
  du: string;
  au: string;
  total: boolean;
  personnes: (PersonneEquipe & {
    chef: string | null;
    /** Dernières heures notées, ou dernière journée au planning, dans les trois semaines d'avant. */
    heures_le: string | null;
    prevu_le: string | null;
    compte: boolean;
    telephone: string | null;
  })[];
};
/** « dernières heures le 8 janvier », « au planning le 18 décembre », « inscrit, rien envoyé depuis ». */
export const derniereTrace = (p: SansNouvelles["personnes"][number]) => {
  const le = (iso: string) => `${numero(iso)} ${nomMois(iso)}`;
  if (p.heures_le && (!p.prevu_le || p.heures_le >= p.prevu_le))
    return `dernières heures le ${le(p.heures_le)}`;
  return p.prevu_le ? `au planning le ${le(p.prevu_le)}` : "vient de s'inscrire";
};
export const messageSansNouvelles = (prenom: string, quand: string, lien: string) =>
  `Bonjour ${prenom}, si vous avez travaillé chez SET UP ${quand}, il manque vos heures. Vous pouvez les envoyer ici : ${lien} Sinon, rien à faire. Merci !`;
export const messageRelanceDispos = (lundi: string, lien: string) =>
  `Bonjour, il me manque vos dispos de la semaine prochaine (${duAu(lundi).toLowerCase()}). C'est ici, 20 secondes : ${lien} Merci !`;

// ---------------------------------------------------------------- Chef : la semaine prochaine

/** Libre : une dispo qui convient à l'horaire, rien de prévu, pas d'absence, pas déjà sur ou demandé pour cette étape. */
export function personnesLibres(
  b: Besoin,
  personnes: readonly PersonneProchaine[],
): PersonneProchaine[] {
  const pris = new Set([...b.prevus, ...b.demandes].map((x) => x.employe_id));
  const convient = b.soir ? ["soiree", "tout"] : ["journee", "tout"];
  return personnes.filter((p) => {
    if (pris.has(p.employe_id)) return false;
    const j = p.jours.find((x) => x.jour === b.jour);
    return !!j && !j.absence && j.prevu.length === 0 && !!j.dispo && convient.includes(j.dispo);
  });
}

// ---------------------------------------------------------------- Renforts

export const GENRES_RENFORT: { genre: GenreRenfort; nom: string; un: string }[] = [
  { genre: "road", nom: "Roads", un: "road" },
  { genre: "interim", nom: "Intérimaires", un: "intérimaire" },
  { genre: "independant", nom: "Auto-entrepreneurs", un: "auto-entrepreneur" },
  { genre: "autre", nom: "Autre sous-traitant", un: "personne" },
];
/** « 4 roads », « 1 intérimaire ». */
export const nbRenforts = (genre: GenreRenfort, n: number) =>
  pluriel(n, GENRES_RENFORT.find((g) => g.genre === genre)?.un ?? "personne");
/** La même clé que l'annuaire des fournisseurs : « SARL Roads du Nord » et « roads du nord » sont une seule société. */
export const cleSociete = (nom: string) =>
  nom
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(sarl|sasu|sas|eurl|sa|snc|scop|societe|ets|etablissements)\b/g, " ")
    .replace(/[^a-z0-9]+/g, "");
/**
 * La même société, sur le même chantier, à des heures qui se croisent : sans doute les mêmes personnes.
 * La base refuse la ligne tant qu'on n'a pas dit que ce sont d'autres gens (« en_plus »).
 */
export const renfortsCroises = <L extends Pick<Renfort, "affaire" | "debut" | "fin" | "en_plus">>(
  x: { id?: string; affaire_id: string; societe: string; debut: string; fin: string },
  lignes: readonly (L & { id?: string; societe: { nom: string } })[],
) => {
  const [a, b] = intervalle(x.debut, x.fin);
  return lignes.filter((l) => {
    if (l.affaire.id !== x.affaire_id || cleSociete(l.societe.nom) !== cleSociete(x.societe))
      return false;
    // Une ligne qu'on change ne se compare ni à elle-même, ni à celles notées en plus d'elle.
    if (x.id && (l.id === x.id || l.en_plus)) return false;
    const [c, d] = intervalle(l.debut, l.fin);
    return a < d && c < b;
  });
};
/** Ceux de la veille qui ne sont pas encore notés aujourd'hui. */
export const renfortsAReprendre = (hier: readonly Renfort[], auj: readonly Renfort[]) =>
  hier.filter(
    (h) =>
      !renfortsCroises(
        { affaire_id: h.affaire.id, societe: h.societe.nom, debut: h.debut, fin: h.fin },
        auj,
      ).length,
  );
/** La même ligne, un autre jour. */
export const renfortLeJour = (h: Renfort, jour: string): Geste => ({
  type: "renfort",
  jour,
  affaire_id: h.affaire.id,
  societe_id: h.societe.id,
  genre: h.genre,
  lieu: h.lieu,
  ...(h.metier_id ? { metier_id: h.metier_id } : {}),
  nombre: h.nombre,
  debut: h.debut,
  fin: h.fin,
  pause: h.pause,
  ...(h.noms ? { noms: h.noms } : {}),
  ...(h.en_plus ? { en_plus: true } : {}),
});

// ---------------------------------------------------------------- CSV

/** Point-virgule, BOM, virgule décimale ; les formules de tableur sont neutralisées. */
export function csv(lignes: (string | number | null | undefined)[][]): string {
  const cellule = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return "";
    if (typeof v === "number") return String(r2(v)).replace(".", ",");
    const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "\uFEFF" + lignes.map((l) => l.map(cellule).join(";")).join("\r\n");
}
