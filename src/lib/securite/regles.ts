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
  /** Premier début et dernière fin, « HH:MM » ; le type de l'étape. Absents d'une copie gardée avant. */
  debut?: string;
  fin?: string;
  etape?: string;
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
  /** Le type de l'étape, pour ne pas confondre deux adresses du même chantier. */
  etape?: string;
  adresse: string | null;
  acces: string | null;
  code: string | null;
};
/** Le chantier affiché sur « Mon chantier » : proposé même s'il n'est pas au planning du jour. */
export type ChantierAffiche = Omit<LigneJour, "jour" | "atelier" | "nuit" | "debut" | "fin" | "etape">;

const parisJour = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
const enMinutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const parisMinutes = (d: Date) => enMinutes(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d));

/**
 * Le rang d'une ligne à cet instant, le plus petit d'abord : en cours (la dernière commencée d'abord), sinon la dernière
 * commencée aujourd'hui, sinon la prochaine, sinon sans heure (dans l'ordre reçu). La nuit d'hier passe en dernier.
 */
function rang(j: LigneJour, auj: string, maintenant: number): [number, number] {
  const hier = j.jour !== auj;
  if (j.debut) {
    const debut = enMinutes(j.debut) - (hier ? 1440 : 0);
    const fin = j.fin ? enMinutes(j.fin) + (j.fin <= j.debut ? 1440 : 0) - (hier ? 1440 : 0) : null;
    if (fin !== null && debut <= maintenant && maintenant < fin) return [0, -debut];
    if (!hier) return debut <= maintenant ? [1, -debut] : [2, debut];
  }
  return [hier ? 4 : 3, 0];
}

const atelier = (adresse: string | null | undefined): Lieu => ({
  cle: "atelier", lieu: "atelier", affaire_id: null, titre: "Atelier", adresse: adresse || null, acces: null, code: null,
});
export const LIEU_INCONNU: Lieu = { cle: "ailleurs", lieu: "inconnu", affaire_id: null, titre: "Ailleurs", adresse: null, acces: null, code: null };

/**
 * Où l'on peut être à cet instant : les chantiers du jour (et ceux de la nuit passée, avant midi), l'atelier si une
 * journée y est prévue. Le lieu du moment passe en tête et il est choisi ; sur « Mon chantier », parmi les adresses du
 * chantier ouvert. Sans rien au planning : l'atelier ou « Ailleurs », à choisir.
 */
export function lieuxDuMoment(u: Urgence, maintenant: Date, affiche?: ChantierAffiche | null): { lieux: Lieu[]; choisi: string; auPlanning: boolean } {
  const auj = parisJour(maintenant), hier = ajouterJours(auj, -1), heure = parisMinutes(maintenant);
  const duJour = (u.jours ?? []).filter((j) => j.jour === auj || (heure < 720 && j.nuit && j.jour === hier));
  const cleDe = (j: ChantierAffiche & { atelier?: boolean }) => (j.atelier ? "atelier" : `c:${j.affaire_id}:${j.adresse ?? ""}`);
  // Les lignes, celle du moment d'abord (à rang égal, l'ordre reçu).
  const classees = duJour
    .map((j, i) => ({ j, i, r: rang(j, auj, heure) }))
    .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.i - b.i)
    .map((x) => x.j);
  const lieux: Lieu[] = [];
  const ajouter = (j: ChantierAffiche, etape?: string) => {
    if (!lieux.some((l) => l.cle === cleDe(j)))
      lieux.push({ cle: cleDe(j), lieu: "chantier", affaire_id: j.affaire_id, titre: `${j.numero} ${j.nom}`, adresse: j.adresse || null, acces: j.acces || null, code: j.code || null, ...(etape ? { etape } : {}) });
  };
  for (const j of duJour) {
    if (j.atelier) continue;
    // L'accès et le code : ceux de la ligne du moment. L'étape : la première commencée ce jour-là à cette adresse.
    const ici = classees.find((x) => !x.atelier && cleDe(x) === cleDe(j))!;
    ajouter(ici, duJour.find((x) => !x.atelier && x.jour === ici.jour && x.etape && cleDe(x) === cleDe(j))?.etape);
  }
  // « Mon chantier » ouvert : ce chantier-là reste en tête, même s'il n'est pas au planning du jour.
  if (affiche && !lieux.some((l) => l.affaire_id === affiche.affaire_id)) ajouter(affiche);
  const auPlanning = duJour.length > 0;
  if (duJour.some((j) => j.atelier) || !auPlanning) lieux.push(atelier(u.atelier));
  if (!auPlanning && !affiche) lieux.push(LIEU_INCONNU);
  const enTete = (cle: string | undefined) => {
    const i = lieux.findIndex((l) => l.cle === cle);
    if (i > 0) lieux.unshift(...lieux.splice(i, 1));
  };
  if (affiche) {
    const siens = lieux.filter((l) => l.affaire_id === affiche.affaire_id);
    lieux.splice(0, lieux.length, ...siens, ...lieux.filter((l) => l.affaire_id !== affiche.affaire_id));
    const ici = classees.find((j) => !j.atelier && j.affaire_id === affiche.affaire_id);
    if (ici) enTete(cleDe(ici));
  } else if (classees[0]) enTete(cleDe(classees[0]));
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
