/**
 * « L'étape complète » (lot 2.36) : les formes rendues par la base et les mots de l'écran, sans navigateur ni base.
 * Les règles (qui peut, ce qui manque, la liste) sont dans les fonctions etape_* : ici, on ne fait que les dire.
 */
export type Document = { id: string; nom: string };
export type Voyage = { id?: string; genre: "hotel" | "train" | "repas"; reserve: boolean; par?: string; lieu?: string; adresse?: string; numero?: string; document?: Document; document_id?: string | null };
export type ARendre = { id: string; quoi: string; a_qui?: string; avant: string; rendu_le?: string };
export type Stationnement = { etat?: "rien" | "demande" | "accorde" | "refuse"; demande_le?: string; du?: string; au?: string; numero?: string; document?: Document; contraintes?: string };
export type Complet = {
  chauffeur?: { employe_id?: string; nom?: string; transporteur?: string; portable?: string };
  sur_place?: { contact_id?: string; nom?: string; role?: string; portable?: string; ouvre_a?: string };
  stationnement?: Stationnement;
  a_rendre?: ARendre[];
  voyage?: Voyage[];
};
export type Depart = {
  complet?: Complet;
  manque?: string[];
  /** Le type d'étape a un réglage : sans manque, l'étape est « Prête à partir ». */
  regle?: boolean;
  liste?: { total: number; charges: number; decharges: number; manques: number };
};
export type Ligne = {
  id: string;
  genre: "piece" | "materiel";
  repere?: string;
  nom: string;
  quantite: number;
  charge?: string;
  decharge?: string;
  manque?: string;
  manque_par?: string;
  etat?: "supprimee" | "quantite";
  quantite_maintenant?: number;
};
export type Liste = { etape_id: string; generation: number; lignes: Ligne[]; nouvelles: number };
export type Quoi = "charge" | "decharge" | "manque";

export const CRITERES = [
  { id: "chauffeur", nom: "Le chauffeur" },
  { id: "camion", nom: "Le camion" },
  { id: "contact", nom: "Le contact sur place" },
  { id: "stationnement", nom: "Le stationnement" },
  { id: "voyage", nom: "Hôtel, train ou repas" },
  { id: "liste", nom: "La liste à emporter" },
  { id: "chargement", nom: "Le chargement coché" },
] as const;
export const GENRES_VOYAGE = { hotel: "Hôtel", train: "Train", repas: "Repas" } as const;
export const STATIONNEMENT = { rien: "Rien à prévoir", demande: "Demandé", accorde: "Accordé", refuse: "Refusé" } as const;

/** « Il manque : le contact sur place, le camion », « Prêt à partir », ou rien si rien n'est réglé. */
export const phraseManque = (d: Pick<Depart, "manque" | "regle"> | undefined) =>
  d?.manque?.length ? `Il manque : ${d.manque.join(", ")}` : d?.regle ? "Prêt à partir" : "";

/** Ce que la ligne dit d'elle-même : la pièce a changé depuis la création de la liste. */
export const phraseEtat = (l: Ligne) =>
  l.etat === "supprimee"
    ? "Pièce supprimée du chantier depuis la création de la liste"
    : l.etat === "quantite"
      ? `Quantité changée : ${l.quantite_maintenant} maintenant (mettre la liste à jour)`
      : "";
export const nomLigne = (l: Pick<Ligne, "repere" | "nom">) => (l.repere ? `${l.repere} · ${l.nom}` : l.nom);
export const phraseAvancement = (l: Liste) => {
  const n = l.lignes.length;
  const charges = l.lignes.filter((x) => x.charge).length;
  const decharges = l.lignes.filter((x) => x.decharge).length;
  return `${charges} sur ${n} chargée${charges > 1 ? "s" : ""}, ${decharges} sur ${n} déchargée${decharges > 1 ? "s" : ""}`;
};
/** La case cochée tout de suite sur l'écran, avant la réponse de la base. */
export function appliquer(l: Liste, ligne: string, quoi: Quoi, valeur: boolean, prenom: string, mot?: string): Liste {
  return {
    ...l,
    lignes: l.lignes.map((x) => {
      if (x.id !== ligne) return x;
      const y = { ...x };
      if (quoi === "manque") {
        if (valeur) Object.assign(y, { manque: mot, manque_par: prenom });
        else {
          delete y.manque;
          delete y.manque_par;
        }
      } else if (valeur) y[quoi] = y[quoi] ?? prenom;
      else delete y[quoi];
      return y;
    }),
  };
}
/** Une date ISO en « lun. 12/01 ». */
export const jourBref = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" }).format(new Date(`${iso}T12:00:00`));
