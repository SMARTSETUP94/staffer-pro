/** « Mon chantier » : ce que la base rend (chantier_lire, chantier_public_lire) et les mots de l'écran. */
import type { Liste } from "@/lib/etape/regles";
import type { PagePermanence } from "@/lib/permanence/regles";
export type Contact = { nom?: string | null; tel?: string | null };
export type EtapeChantier = {
  id: string;
  type: string;
  statut: "propose" | "valide" | "fait" | "annule";
  version: string;
  du: string;
  au?: string;
  debut?: string;
  fin?: string;
  horaires?: string;
  lieu?: string;
  acces?: string;
  consigne?: string;
  vehicule?: string;
  responsable?: string;
  contact?: Contact;
  mes_jours?: string[];
  peut_valider?: boolean;
  fait?: { le: string; par?: string };
};
export type DocumentChantier = {
  id: string;
  nom: string;
  mime: string;
  categorie: string | null;
  taille: number;
  /** Change dès que le fichier montré change. */
  version: string;
  le: string;
};
export type Motif = "manque" | "casse" | "cote" | "acces" | "danger" | "autre";
export type Moment = "avant" | "pendant" | "apres";
export type Envoye = {
  id: string;
  cle?: string;
  genre: "photo" | "probleme";
  moment?: Moment;
  motif?: Motif;
  texte?: string;
  etape_id?: string;
  photo?: boolean;
  pris_le: string;
  recu_le: string;
  traite_le?: string;
  reponse?: string;
  repondu_par?: string;
};
export type PageChantier = {
  acces: "ouvert";
  pour: "compte" | "telephone";
  lu_le: string;
  /** Après ce moment, la copie du téléphone s'efface (null : un compte sans planning sur ce chantier). */
  jusqu_au: string | null;
  aujourdhui: string;
  affaire: { id: string; numero: string; nom: string };
  adresse: string | null;
  acces_site: string | null;
  tenue: string | null;
  contact: Contact | null;
  etapes: EtapeChantier[];
  documents: DocumentChantier[];
  envoyes: Envoye[];
  /** « À emporter » (lot 2.36), gardé avec la page : absent tant que la base ne le sait pas. */
  listes?: Liste[];
  /** « La permanence » (lot 2.37) : absent tant que la base ne la connaît pas. */
  permanence?: PagePermanence;
};
export type Reponse = PageChantier | { acces: "non" };

export const MOTIFS: { id: Motif; nom: string }[] = [
  { id: "manque", nom: "Il manque quelque chose" },
  { id: "casse", nom: "C'est cassé" },
  { id: "cote", nom: "La cote ne va pas" },
  { id: "acces", nom: "L'accès est fermé" },
  { id: "danger", nom: "Un danger" },
  { id: "autre", nom: "Autre" },
];
export const nomMotif = (m?: Motif) => MOTIFS.find((x) => x.id === m)?.nom ?? "Problème";
export const MOMENTS: { id: Moment; nom: string }[] = [
  { id: "avant", nom: "Avant" },
  { id: "pendant", nom: "Pendant" },
  { id: "apres", nom: "Après" },
];
export const nomMoment = (m?: Moment) => MOMENTS.find((x) => x.id === m)?.nom ?? "";

/** « Téléphoner » sans les espaces. */
export const lienTel = (t: string) => `tel:${t.replace(/[^\d+]/g, "")}`;
