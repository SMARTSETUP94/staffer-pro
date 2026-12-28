/** Le mois de la RH : calculs d'affichage et export. Des heures seulement, jamais un montant. */
import {
  calculerIntermittent,
  estFerieDouble,
  lundiDe,
  plusJours,
  ANNUALISE,
  type ResultatInter,
} from "@/lib/regles-heures";
import type { PersonneEquipe, Statut } from "@/lib/heures-equipe";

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
    absences: { jour: string; code: string }[];
    a_valider: number;
  })[];
};

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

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
    inter,
    semaines46,
  };
}

/** Une ligne par contrat (intermittents) ou par personne. Les repas, jours manquants et restes sont sur la première ligne. */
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
    "Repas demandés",
    "Jours manquants",
    "Reste à valider",
  ];
  const lignes: (string | number | null)[][] = [entete];
  for (const p of m.personnes) {
    const b = bilanMois(p, m.du, m.au);
    const nom = p.personne;
    const regime = p.regime_connu ? nomRegime(p.regime) : `${nomRegime(p.regime)} (à ranger)`;
    const fin = [p.repas.length, p.manques.length, b.reste];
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
          ...(i ? [null, null, null] : fin),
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
