/**
 * Les règles de « Mon chantier » sur le téléphone, sans navigateur ni base : quoi préparer, quels fichiers garder dans
 * 60 Mo, ce qui a changé, et quand effacer.
 */
import { ajouterJours } from "@/lib/dispos";
import type { MonPlanning } from "@/lib/mon-planning";
import type { DocumentChantier } from "./types";

export const PLACE_MAX = 60 * 1024 * 1024;

/** Aujourd'hui et les trois jours qui suivent : les chantiers, le plus proche d'abord. */
export function aPreparer(planning: MonPlanning, aujourdhui: string): string[] {
  const fin = ajouterJours(aujourdhui, 3);
  const vus: string[] = [];
  for (const j of [...planning.jours].sort((a, b) => a.jour.localeCompare(b.jour))) {
    if (j.jour < aujourdhui || j.jour > fin) continue;
    for (const m of j.missions) if (!vus.includes(m.affaire.id)) vus.push(m.affaire.id);
  }
  return vus;
}

export type Garde = { affaire: string; doc: string; version: string };
export type Manque = { id: string; nom: string; raison: "gros" | "place" | "reseau" };
export type Plan = {
  /** « affaire|doc|version » à conserver sur le téléphone. */
  garder: Set<string>;
  telecharger: { affaire: string; doc: DocumentChantier }[];
  manquants: Record<string, Manque[]>;
};
export const cleFichier = (affaire: string, doc: string, version: string) =>
  `${affaire}|${doc}|${version}`;

/**
 * Les chantiers arrivent dans l'ordre du plus proche au plus lointain. Un fichier plus gros que la place entière, ou qui
 * ne tient plus, est nommé ; les suivants, plus petits, gardent leur chance.
 */
export function choisirFichiers(
  chantiers: { affaire: string; documents: DocumentChantier[] }[],
  gardes: readonly Garde[],
  place = PLACE_MAX,
): Plan {
  const deja = new Set(gardes.map((g) => cleFichier(g.affaire, g.doc, g.version)));
  const plan: Plan = { garder: new Set(), telecharger: [], manquants: {} };
  let total = 0;
  for (const c of chantiers) {
    for (const d of c.documents) {
      const taille = Math.max(0, d.taille || 0);
      if (taille > place || total + taille > place) {
        (plan.manquants[c.affaire] ??= []).push({
          id: d.id,
          nom: d.nom,
          raison: taille > place ? "gros" : "place",
        });
        continue;
      }
      total += taille;
      const cle = cleFichier(c.affaire, d.id, d.version);
      plan.garder.add(cle);
      if (!deja.has(cle)) plan.telecharger.push({ affaire: c.affaire, doc: d });
    }
  }
  return plan;
}

export type Changement = { genre: "change" | "nouveau" | "retire"; nom: string };
/** D'une lecture à l'autre. Un plan retiré puis remplacé par un autre du même nom compte comme « changé ». */
export function comparerDocuments(
  avant: readonly DocumentChantier[],
  apres: readonly DocumentChantier[],
): Changement[] {
  const parId = new Map(avant.map((d) => [d.id, d]));
  const retires = avant.filter((d) => !apres.some((x) => x.id === d.id));
  const sortie: Changement[] = [];
  for (const d of apres) {
    const a = parId.get(d.id);
    if (a) {
      if (a.version !== d.version) sortie.push({ genre: "change", nom: d.nom });
      continue;
    }
    const i = retires.findIndex((x) => x.nom === d.nom);
    if (i >= 0) {
      retires.splice(i, 1);
      sortie.push({ genre: "change", nom: d.nom });
    } else sortie.push({ genre: "nouveau", nom: d.nom });
  }
  for (const d of retires) sortie.push({ genre: "retire", nom: d.nom });
  return sortie;
}
export const phraseChangement = (c: Changement) =>
  c.genre === "change"
    ? `${c.nom} : nouvelle version`
    : c.genre === "nouveau"
      ? `${c.nom} : ajouté`
      : `${c.nom} : retiré`;

/** « 15/01 », à l'heure de Paris. */
export const jourMois = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Europe/Paris",
  }).format(new Date(iso));
export const phraseVersion = (d: Pick<DocumentChantier, "le">) =>
  `Version du ${jourMois(d.le)}, à vérifier au retour du réseau`;

/** Le lendemain du dernier jour, la copie s'efface. */
export const perime = (jusquAu: string | null | undefined, maintenant = Date.now()) =>
  !!jusquAu && maintenant >= Date.parse(jusquAu);

/**
 * La page encore à l'écran après l'échéance se ferme : toujours sur un téléphone sans compte ; sur un compte, seulement
 * sans réseau (en ligne, ses droits sur l'affaire décident).
 */
export const pageFermee = (
  page: { pour: "compte" | "telephone"; jusqu_au: string | null },
  horsLigne: boolean,
  maintenant = Date.now(),
) => perime(page.jusqu_au, maintenant) && (page.pour === "telephone" || horsLigne);

/** « Prêt hors ligne », ou « 2 plans manquent ». */
export const phrasePret = (manquants: number) =>
  manquants === 0
    ? "Prêt hors ligne"
    : manquants === 1
      ? "1 plan manque"
      : `${manquants} plans manquent`;
