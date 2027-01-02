/** La sécurité, côté mots et calculs : ni navigateur ni base. */
import { ajouterJours } from "@/lib/dispos";

export type Personne = { nom: string; numero: string };
export type LigneJour = {
  jour: string;
  atelier?: boolean;
  affaire_id: string;
  numero: string;
  nom: string;
  adresse?: string;
  acces?: string;
  code?: string;
  /** Un travail qui finit après minuit : il compte encore le lendemain matin. */
  nuit?: boolean;
};
export type Urgence = {
  pret: boolean;
  /** Le téléphone n'est plus accepté : il efface ce qu'il gardait. */
  refuse?: boolean;
  etapes?: string[];
  personnes?: Personne[];
  atelier?: string | null;
  jours?: LigneJour[];
};
export type Lieu = {
  cle: string;
  lieu: "chantier" | "atelier" | "inconnu";
  affaire_id: string | null;
  titre: string;
  adresse: string | null;
  acces: string | null;
  code: string | null;
};
/** Le chantier affiché sur « Mon chantier » : proposé même s'il n'est pas au planning du jour. */
export type ChantierAffiche = Omit<LigneJour, "jour" | "atelier" | "nuit">;

const parisJour = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
const parisHeure = (d: Date) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(d));

const atelier = (adresse: string | null | undefined): Lieu => ({
  cle: "atelier", lieu: "atelier", affaire_id: null, titre: "Atelier", adresse: adresse || null, acces: null, code: null,
});
export const LIEU_INCONNU: Lieu = { cle: "ailleurs", lieu: "inconnu", affaire_id: null, titre: "Ailleurs", adresse: null, acces: null, code: null };

/**
 * Où l'on peut être à cet instant : les chantiers du jour (et ceux de la nuit passée, avant midi), l'atelier si une
 * journée y est prévue. Sans rien au planning : l'atelier ou « Ailleurs », à choisir.
 */
export function lieuxDuMoment(u: Urgence, maintenant: Date, affiche?: ChantierAffiche | null): { lieux: Lieu[]; choisi: string; auPlanning: boolean } {
  const auj = parisJour(maintenant), hier = ajouterJours(auj, -1), matin = parisHeure(maintenant) < 12;
  const duJour = (u.jours ?? []).filter((j) => j.jour === auj || (matin && j.nuit && j.jour === hier));
  const lieux: Lieu[] = [];
  const ajouter = (j: ChantierAffiche) => {
    const cle = `c:${j.affaire_id}:${j.adresse ?? ""}`;
    if (!lieux.some((l) => l.cle === cle))
      lieux.push({ cle, lieu: "chantier", affaire_id: j.affaire_id, titre: `${j.numero} ${j.nom}`, adresse: j.adresse || null, acces: j.acces || null, code: j.code || null });
  };
  for (const j of duJour) if (!j.atelier) ajouter(j);
  // « Mon chantier » ouvert : ce chantier-là passe en premier.
  if (affiche) {
    const deja = lieux.findIndex((l) => l.affaire_id === affiche.affaire_id);
    if (deja < 0) ajouter(affiche);
    const i = lieux.findIndex((l) => l.affaire_id === affiche.affaire_id);
    lieux.unshift(...lieux.splice(i, 1));
  }
  const auPlanning = duJour.length > 0;
  if (duJour.some((j) => j.atelier) || !auPlanning) lieux.push(atelier(u.atelier));
  if (!auPlanning && !affiche) lieux.push(LIEU_INCONNU);
  return { lieux, auPlanning, choisi: !auPlanning && !affiche ? LIEU_INCONNU.cle : lieux[0]!.cle };
}

/** « 14 h 10 », à l'heure de Paris. */
export const heureParis = (le: string | number | Date) => {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(le)).split(":");
  return `${Number(h)} h ${m}`;
};
export const lienAppel = (numero: string) => `tel:${numero.replace(/[^\d+]/g, "")}`;

// ─── Les contrôles ───────────────────────────────────────────────────────────

export const FAMILLES = {
  extincteur: "Extincteur",
  masque_filtre: "Masque et filtre",
  gaz_soudure: "Gaz et soudure",
  lame_fraise: "Lame et fraise",
  levage_nacelle: "Levage et nacelle",
  echelle_harnais: "Échelle et harnais",
  dechets: "Déchets dangereux",
  autre: "Autre",
} as const;
export type Famille = keyof typeof FAMILLES;
export type Controle = {
  id: string; nom: string; endroit?: string; famille: Famille; metier_id?: number; periodicite?: number; mot?: string;
  fait_id?: string; fait_le?: string; par_qui?: string; document?: boolean; echeance?: string;
};
export type EtatControle = "retard" | "bientot" | "jamais" | "a_jour" | "sans_rythme";
/** « En retard » : l'échéance est passée. « À faire dans deux semaines » : elle tombe d'ici quatorze jours, aujourd'hui compris. */
export function etatControle(c: Pick<Controle, "echeance" | "fait_le">, aujourdhui: string): EtatControle {
  if (!c.fait_le) return "jamais";
  if (!c.echeance) return "sans_rythme";
  if (c.echeance < aujourdhui) return "retard";
  return c.echeance <= ajouterJours(aujourdhui, 14) ? "bientot" : "a_jour";
}

// ─── Les documents d'un chantier ─────────────────────────────────────────────

export const GENRES_DOCUMENT = {
  plan_prevention: "Plan de prévention",
  permis_feu: "Permis de feu",
  note_calcul: "Note de calcul",
  pv_feu: "Procès-verbaux de feu",
} as const;
export type GenreDocument = keyof typeof GENRES_DOCUMENT;
const MOTIFS: Record<GenreDocument, RegExp> = {
  plan_prevention: /plans? de prevention|\bpdp\b/,
  permis_feu: /permis (de )?feu/,
  note_calcul: /notes? (de )?calculs?/,
  pv_feu: /\b(pv|proces verbal|proces verbaux)\b( \w+){0,3} (au )?feu\b/,
};
const simple = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ");
/** Un document se reconnaît à son nom : il n'y a pas de catégorie pour ceux-là. */
export function genreDocument(...noms: (string | null | undefined)[]): GenreDocument | null {
  const t = noms.map((n) => simple(n ?? "")).join(" | ");
  return (Object.keys(MOTIFS) as GenreDocument[]).find((g) => MOTIFS[g].test(t)) ?? null;
}

// ─── Le permis de feu ────────────────────────────────────────────────────────

export type PointPermis = { texte: string; etat?: "oui" | "non" | "sans_objet" };
export type Permis = {
  id: string; jour: string; debut?: string; fin?: string; etape_id?: string; lieu?: string; travail?: string; qui_fait?: string; autorise_par?: string;
  points: PointPermis[]; signe_le?: string; ronde_heure?: string; ronde_par?: string; pdf?: boolean; pdf_ronde?: boolean; peut?: boolean; version: string;
};
export type PermisLus = {
  aujourdhui: string;
  affaire: { id: string; numero: string; nom: string; lieu: string | null };
  points: string[];
  peut: boolean;
  etapes: { id: string; type: string; jour: string }[];
  lignes: Permis[];
};
export type PermisComplet = Permis & { signature_fait?: string; signature_autorise?: string; affaire: { id: string; numero: string; nom: string } };
export const etatPermis = (p: Pick<Permis, "signe_le" | "ronde_heure">) => (!p.signe_le ? "À signer" : p.ronde_heure ? "Signé, ronde faite" : "Signé, ronde à noter");
