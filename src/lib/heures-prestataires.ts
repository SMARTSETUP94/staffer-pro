/** Renforts et indépendants du mois, face à leurs factures. Des heures et des journées, jamais un montant. */
import { duree, GENRES_RENFORT, pluriel, type GenreRenfort } from "@/lib/heures-equipe";

export type FactureNotee = {
  id: string;
  facture: string;
  quantite: number;
  unite: "heures" | "jours";
  note: string | null;
  par: string | null;
  le: string;
};
export type Prestataire = {
  /** Une société de renforts, ou quelqu'un qui a sa fiche (auto-entrepreneur, intérimaire d'agence). */
  sorte: "societe" | "personne";
  id: string;
  nom: string;
  genres: GenreRenfort[] | null;
  jours: number;
  /** Quatre personnes pendant deux jours : huit journées. */
  personnes_jours: number;
  heures: number;
  a_valider: number;
  chantiers: { numero: string; nom: string; heures: number }[];
  factures: FactureNotee[];
  /** Dans l'annuaire des fournisseurs : ses papiers y sont suivis. */
  suivi: boolean;
  papiers: string[] | null;
};
export type LigneRenfort = {
  societe: string;
  genre: GenreRenfort;
  jour: string;
  affaire: string;
  chantier: string;
  lieu: "atelier" | "terrain";
  metier: string | null;
  nombre: number;
  debut: string;
  fin: string;
  pause: number;
  heures: number;
  nuit: number;
  total: number;
  noms: string | null;
  par: string | null;
};
export type PrestatairesMois = {
  mois: string;
  arrete: boolean;
  lignes: Prestataire[];
  detail: LigneRenfort[];
};

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const nomGenre = (g: GenreRenfort) => GENRES_RENFORT.find((x) => x.genre === g)?.nom ?? g;
/** « Roads, Intérimaires » pour une société ; « Auto-entrepreneur » pour quelqu'un. */
export const quiEstCe = (l: Prestataire) =>
  l.sorte === "personne"
    ? l.genres?.[0] === "interim"
      ? "Intérimaire d'agence"
      : "Auto-entrepreneur"
    : (l.genres ?? []).map(nomGenre).join(", ") || "Société";

/** « 88 h · 11 journées sur 3 jours » ; pour une personne seule, « 21 h · 3 jours ». */
export const volume = (l: Prestataire) => {
  const h = duree(r2(Number(l.heures) + Number(l.a_valider)));
  const jours = pluriel(l.jours, "jour");
  return l.sorte === "personne"
    ? `${h} · ${jours}`
    : `${h} · ${pluriel(Number(l.personnes_jours), "journée")} sur ${jours}`;
};

/** La facture compte-t-elle ce que les chefs ont noté ? Dans son unité à elle : heures ou jours. */
export function ecartFactures(l: Prestataire): { ton: "gris" | "vert" | "orange"; texte: string } {
  if (!l.factures.length) return { ton: "gris", texte: "Aucune facture notée" };
  const unites = new Set(l.factures.map((f) => f.unite));
  if (unites.size > 1)
    return { ton: "orange", texte: "Des heures et des jours : à comparer à la main" };
  const heures = unites.has("heures");
  const facture = l.factures.reduce((t, f) => t + Number(f.quantite), 0);
  const note = heures ? Number(l.heures) + Number(l.a_valider) : Number(l.personnes_jours);
  const ecart = r2(facture - note);
  if (!ecart) return { ton: "vert", texte: "Facturé comme noté" };
  const n = Math.abs(ecart);
  const combien = heures ? duree(n) : `${String(n).replace(".", ",")} jour${n >= 2 ? "s" : ""}`;
  return ecart > 0
    ? { ton: "orange", texte: `Facturé ${combien} de plus que noté` }
    : { ton: "orange", texte: `Facturé ${combien} de moins que noté` };
}

const LIEU = { atelier: "Atelier", terrain: "Sur place" } as const;
/** Une ligne par société, par jour et par chantier. Le total se compare à la facture. */
export const lignesCsvRenforts = (
  lignes: readonly LigneRenfort[],
): (string | number | null)[][] => [
  [
    "Société",
    "Type",
    "Date",
    "Chantier",
    "Nom du chantier",
    "Lieu",
    "Métier",
    "Personnes",
    "Début",
    "Fin",
    "Pause",
    "Heures par personne",
    "Dont nuit",
    "Total des heures",
    "Noms",
    "Noté par",
  ],
  ...lignes.map((l) => [
    l.societe,
    nomGenre(l.genre),
    `${l.jour.slice(8, 10)}/${l.jour.slice(5, 7)}/${l.jour.slice(0, 4)}`,
    l.affaire,
    l.chantier,
    LIEU[l.lieu],
    l.metier,
    Number(l.nombre),
    l.debut,
    l.fin,
    Number(l.pause) / 60,
    Number(l.heures),
    Number(l.nuit),
    Number(l.total),
    l.noms,
    l.par,
  ]),
];
