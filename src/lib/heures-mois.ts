/** Le mois de la RH : calculs d'affichage et export. Des heures seulement, jamais un montant. */
import {
  calculerIntermittent,
  estFerieDouble,
  lundiDe,
  plusJours,
  ANNUALISE,
  type ResultatInter,
} from "@/lib/regles-heures";
import type { Lieu, Manquants, PersonneEquipe, Statut } from "@/lib/heures-equipe";
import { nomCode, nomJour, pluriel } from "@/lib/heures-equipe";

export const REGIMES = [
  { value: "annualise", label: "Annualisé" },
  { value: "intermittent", label: "Intermittent" },
  { value: "horaire", label: "À l'heure" },
  { value: "partiel", label: "Temps partiel" },
  { value: "forfait", label: "Au forfait" },
  { value: "independant", label: "Indépendant" },
  { value: "agence", label: "Agence" },
] as const;
export const nomRegime = (r: string) =>
  REGIMES.find((x) => x.value === r)?.label ?? (r === "permanent" ? "Permanent" : r);
const PERMANENTS = new Set(["annualise", "permanent", "horaire", "partiel"]);

export type LigneMois = {
  jour: string;
  affaire: string | null;
  code: string | null;
  heures: number;
  nuit: number;
  statut: Statut;
  /** Congé ou arrêt posé dans « Absences » : il compte sans que personne l'envoie. */
  posee?: boolean;
  /** Part de la journée posée : 0,5 pour une demi-journée. */
  part?: number;
};
export type PersonneMois = PersonneEquipe & {
  matricule: string | null;
  contrat: string | null;
  regime_connu: boolean;
  lignes: LigneMois[];
  repas: string[];
  manques: string[];
};
export type MoisHeures = {
  mois: string;
  du: string;
  au: string;
  aujourdhui: string;
  arrete: { le: string; par: string | null } | null;
  personnes: PersonneMois[];
};
export type AnneeHeures = {
  an: number;
  personnes: (PersonneEquipe & {
    matricule: string | null;
    entree: string | null;
    sortie: string | null;
    semaines: Record<string, number>;
    absences: { jour: string; code: string; part?: number }[];
    a_valider: number;
  })[];
};

/** Le mois, avec les jours que le planning ne connaît pas et les personnes qui n'ont rien envoyé du tout. */
export function moisComplet(m: MoisHeures, x: Manquants | undefined): MoisHeures {
  if (!x) return m;
  const par = new Map(x.personnes.map((p) => [p.employe_id, p]));
  const vus = new Set(m.personnes.map((p) => p.employe_id));
  return {
    ...m,
    personnes: [
      ...m.personnes.map((p) => {
        const q = par.get(p.employe_id);
        return q ? { ...p, manques: [...new Set([...p.manques, ...q.jours])].sort() } : p;
      }),
      ...x.personnes
        .filter((p) => !vus.has(p.employe_id))
        .map((p) => ({
          employe_id: p.employe_id,
          personne: p.personne,
          prenom: p.prenom,
          metier: p.metier,
          metier_id: p.metier_id,
          regime: p.regime,
          apprenti: p.apprenti,
          matricule: p.matricule ?? null,
          contrat: null,
          // Un régime jamais rangé se lit « permanent » : ce n'est pas un choix de la liste.
          regime_connu: p.regime !== "permanent",
          lignes: [],
          repas: [],
          manques: p.jours,
        })),
    ].sort((a, b) => a.personne.localeCompare(b.personne, "fr")),
  };
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Jours validés d'un même code : congés, maladie. Une demi-journée quand la personne a aussi travaillé ce jour-là, ou si une seule moitié est posée. */
const joursDe = (p: PersonneMois, code: string, du: string, au: string) => {
  const valides = p.lignes.filter((l) => l.statut === "valide" && l.jour >= du && l.jour <= au);
  const travailles = new Set(valides.filter((l) => Number(l.heures) > 0).map((l) => l.jour));
  const jours = new Map<string, number>();
  for (const l of valides.filter((x) => x.code === code))
    jours.set(
      l.jour,
      l.posee
        ? Math.min(1, (jours.get(l.jour) ?? 0) + Number(l.part ?? 1))
        : travailles.has(l.jour)
          ? 0.5
          : 1,
    );
  return [...jours.values()].reduce((a, n) => a + n, 0);
};
/** Une absence et plus de 5 h le même jour : l'une des deux est sans doute une erreur, et la paie compterait une demi-journée d'absence. */
export const absencesAVerifier = (p: PersonneMois, du: string, au: string): string[] =>
  [
    ...new Set(
      p.lignes
        .filter(
          (l) =>
            ["conge", "maladie", "absent", "autre"].includes(l.code ?? "") &&
            l.jour >= du &&
            l.jour <= au,
        )
        .map((l) => l.jour),
    ),
  ]
    .filter(
      (j) =>
        p.lignes
          .filter((l) => l.jour === j && l.statut !== "rejete")
          .reduce((t, l) => t + Number(l.heures), 0) > 5,
    )
    .sort();
/** « Absent » sans raison : la RH la précise dans « Absences » avant la paie. Un intermittent n'a pas d'absence à poser, donc rien à préciser. */
export const absencesAPreciser = (p: PersonneMois, du: string, au: string): string[] =>
  p.regime === "intermittent"
    ? []
    : [
        ...new Set(
          p.lignes
            .filter((l) => l.code === "absent" && l.jour >= du && l.jour <= au)
            .map((l) => l.jour),
        ),
      ].sort();
/** « 2 jours de congé · 1 jour de maladie · 14 h d'école » : ce que la paie a besoin de savoir. */
export const phraseAbsences = (b: ReturnType<typeof bilanMois>, heures: (h: number) => string) =>
  [
    b.conges ? `${pluriel(b.conges, "jour")} de congé`.replace(".", ",") : "",
    b.maladie ? `${pluriel(b.maladie, "jour")} de maladie`.replace(".", ",") : "",
    b.autres ? `${pluriel(b.autres, "jour")} d'absence`.replace(".", ",") : "",
    b.ecole ? `dont ${heures(b.ecole)} d'école` : "",
  ]
    .filter(Boolean)
    .join(" · ");

export function bilanMois(p: PersonneMois, du: string, au: string) {
  const validees = p.lignes
    .filter((l) => l.statut === "valide")
    .map((l) => ({ jour: l.jour, heures: Number(l.heures), nuit: Number(l.nuit) }));
  const duMois = validees.filter((l) => l.jour >= du && l.jour <= au);
  const attente = p.lignes.filter((l) => l.statut !== "valide" && l.jour >= du && l.jour <= au);
  const inter: ResultatInter | null =
    p.regime === "intermittent"
      ? calculerIntermittent(validees, { du, au, semaineEntiere: true })
      : null;
  const semaines = new Map<string, number>();
  for (const l of validees)
    semaines.set(lundiDe(l.jour), (semaines.get(lundiDe(l.jour)) ?? 0) + l.heures);
  const semaines46 = PERMANENTS.has(p.regime)
    ? [...semaines]
        .filter(([lundi, h]) => h > ANNUALISE.plafond && plusJours(lundi, 6) >= du && lundi <= au)
        .map(([lundi, heures]) => ({ lundi, heures: r2(heures) }))
        .sort((a, b) => a.lundi.localeCompare(b.lundi))
    : [];
  return {
    jours: new Set(duMois.filter((l) => l.heures > 0).map((l) => l.jour)).size,
    total: r2(duMois.reduce((a, l) => a + l.heures, 0)),
    nuit: r2(duMois.reduce((a, l) => a + l.nuit, 0)),
    reste: r2(attente.reduce((a, l) => a + Number(l.heures), 0)),
    lignesAValider: attente.length,
    conges: joursDe(p, "conge", du, au),
    maladie: joursDe(p, "maladie", du, au),
    autres: r2(joursDe(p, "autre", du, au) + joursDe(p, "absent", du, au)),
    aPreciser: absencesAPreciser(p, du, au),
    ecole: r2(
      p.lignes
        .filter((l) => l.code === "ecole" && l.statut === "valide" && l.jour >= du && l.jour <= au)
        .reduce((a, l) => a + Number(l.heures), 0),
    ),
    inter,
    semaines46,
  };
}

/** Une ligne par contrat (intermittents) ou par personne. Absences, repas, jours manquants et restes sont sur la première ligne. */
export function lignesCsvMois(m: MoisHeures): (string | number | null)[][] {
  const entete = [
    "Matricule",
    "Nom",
    "Régime",
    "Contrat du",
    "Contrat au",
    "Jours",
    "Total",
    "Normales",
    "25 %",
    "50 %",
    "Disponibilité",
    "Nuit",
    "Férié payé double",
    "Jours de congé",
    "Jours de maladie",
    "Autres absences",
    "Dont école",
    "Repas demandés",
    "Jours manquants",
    "Reste à valider",
  ];
  const lignes: (string | number | null)[][] = [entete];
  for (const p of m.personnes) {
    const b = bilanMois(p, m.du, m.au);
    const nom = p.personne;
    const regime = p.regime_connu ? nomRegime(p.regime) : `${nomRegime(p.regime)} (à ranger)`;
    const fin = [b.conges, b.maladie, b.autres, b.ecole, p.repas.length, p.manques.length, b.reste];
    const double = (du: string, au: string) =>
      r2(
        p.lignes
          .filter(
            (l) => l.statut === "valide" && l.jour >= du && l.jour <= au && estFerieDouble(l.jour),
          )
          .reduce((a, l) => a + Number(l.heures), 0),
      );
    if (b.inter?.contrats.length) {
      b.inter.contrats.forEach((c, i) =>
        lignes.push([
          p.matricule,
          nom,
          regime,
          c.du,
          c.au,
          c.jours,
          c.total,
          c.normales,
          c.hs25,
          c.hs50,
          c.dispo,
          c.nuit,
          double(c.du, c.au),
          ...(i ? fin.map(() => null) : fin),
        ]),
      );
    } else {
      lignes.push([
        p.matricule,
        nom,
        regime,
        null,
        null,
        b.jours,
        b.total,
        null,
        null,
        null,
        null,
        b.nuit,
        double(m.du, m.au),
        ...fin,
      ]);
    }
  }
  return lignes;
}

export type LigneDetail = {
  employe_id: string;
  matricule: string | null;
  nom: string;
  prenom: string;
  metier: string | null;
  regime: string;
  jour: string;
  affaire: string | null;
  chantier: string | null;
  code: string | null;
  lieu: Lieu | null;
  etape: string | null;
  debut: string | null;
  fin: string | null;
  pause: number;
  heures: number;
  nuit: number;
  statut: Statut;
  valide_par: string | null;
  posee: boolean;
  part: number;
  repas: boolean;
};
/** Numéro de semaine européen : la semaine 1 contient le premier jeudi de l'année, comme dans ProGBat. */
export function semaineIso(jour: string): number {
  const jeudi = plusJours(lundiDe(jour), 3);
  const premier = lundiDe(`${jeudi.slice(0, 4)}-01-04`);
  return (
    1 +
    Math.round(
      (Date.parse(`${lundiDe(jour)}T12:00:00Z`) - Date.parse(`${premier}T12:00:00Z`)) / 6048e5,
    )
  );
}
const LIEU_EXPORT = { atelier: "Atelier", terrain: "Sur place", bureau: "Bureau" } as const;
const STATUT_EXPORT = { valide: "validé", soumis: "à valider", rejete: "à revoir" } as const;
/** Le détail du mois : une ligne par personne, par jour et par chantier, comme l'export de ProGBat. Les totaux sont ceux de l'export de paie. */
export function lignesCsvDetail(lignes: readonly LigneDetail[]): (string | number | null)[][] {
  const repas = new Set<string>();
  return [
    [
      "Matricule",
      "Nom",
      "Prénom",
      "Métier",
      "Régime",
      "Semaine",
      "Date",
      "Jour",
      "Chantier",
      "Nom du chantier",
      "Hors chantier",
      "Lieu",
      "Étape",
      "Début",
      "Fin",
      "Pause",
      "Heures",
      "Dont nuit",
      "Repas demandé",
      "État",
      "Validé par",
    ],
    ...lignes.map((l) => {
      // Un repas par journée, sur la première ligne : la colonne s'additionne.
      const cle = `${l.employe_id}|${l.jour}`;
      const un = l.repas && !repas.has(cle);
      if (un) repas.add(cle);
      return [
        l.matricule,
        l.nom,
        l.prenom,
        l.metier,
        nomRegime(l.regime),
        semaineIso(l.jour),
        `${l.jour.slice(8, 10)}/${l.jour.slice(5, 7)}/${l.jour.slice(0, 4)}`,
        nomJour(l.jour),
        l.affaire,
        l.chantier,
        l.code
          ? `${nomCode(l.code)}${l.code === "absent" ? ", raison à préciser" : ""}${l.posee && Number(l.part) < 1 ? ", demi-journée" : ""}`
          : null,
        l.lieu ? LIEU_EXPORT[l.lieu] : null,
        l.etape,
        l.debut,
        l.fin,
        l.debut ? Number(l.pause) / 60 : null,
        Number(l.heures),
        Number(l.nuit),
        un ? 1 : null,
        l.posee ? "posé" : STATUT_EXPORT[l.statut],
        l.valide_par,
      ];
    }),
  ];
}
