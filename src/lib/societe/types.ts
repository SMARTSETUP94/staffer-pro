/** « Le dossier de la société » : ce que la base rend, et les mots de l'écran. Les droits et les règles sont en base. */
export const GENRES = [["kbis", "Kbis"], ["vigilance", "Attestation de vigilance"], ["fiscale", "Attestation fiscale"], ["rc", "Assurance responsabilité civile"], ["decennale", "Assurance décennale"],
  ["vehicules", "Assurance des véhicules"], ["risques", "Document unique des risques"], ["etrangers", "Liste des salariés étrangers"], ["autre", "Autre"]] as const;
export type Genre = (typeof GENRES)[number][0];
export const nomGenre = (g: string) => GENRES.find(([k]) => k === g)?.[1] ?? "Papier";
export const GARANTIES = [["caution_donnee", "Caution donnée"], ["caution_recue", "Caution reçue"], ["retenue", "Retenue"], ["penalite", "Pénalité"]] as const;
export const nomGarantie = (g: string) => GARANTIES.find(([k]) => k === g)?.[1] ?? "Garantie";
export const JAMAIS = "Jamais de RIB, d'IBAN, de mot de passe ni de pièce d'identité dans ce dossier.";
export const DELAI = "Le délai est dans ton contrat, il est souvent de quelques jours. Appelle l'assureur aujourd'hui.";
export const BLESSE = "Pour un blessé, préviens la RH : rien sur sa santé ici.";
export const DEMANDE_ASSUREUR = [
  "Le numéro du contrat et le nom de l'assuré",
  "La date, l'heure et le lieu exacts",
  "Les circonstances, en quelques lignes",
  "La liste de ce qui est abîmé, avec une estimation ou un devis de réparation",
  "Les factures d'achat ou de location de ce qui est abîmé",
  "Les coordonnées des tiers et de leurs assureurs, et le constat amiable s'il y a un véhicule",
  "Les photos et le nom des témoins",
  "Le dépôt de plainte en cas de vol ou de vandalisme",
  "Ne rien jeter ni réparer avant l'accord de l'assureur, sauf pour la sécurité",
] as const;

export type Etat = "sans_date" | "perime" | "bientot" | "bon";
export const motEtat = (e: Etat) => (e === "perime" ? "Périmé" : e === "bientot" ? "À renouveler dans un mois" : e === "bon" ? "À jour" : "Sans date");
export const tonEtat = (e: Etat) => (e === "perime" ? ("alerte" as const) : e === "bientot" ? ("orange" as const) : e === "bon" ? ("ok" as const) : ("neutre" as const));
export type Personne = { id: string; nom: string | null };
export type Moi = { papiers: boolean; depose: boolean; garanties: "tout" | "chef" | null };
export type Version = { id: string; numero: number; fichier: string; mime: string; taille: number; valable_jusquau: string | null; etat: Etat; jours: number | null; depose_le: string; depose_par: string | null };
export type Papier = { id: string; genre: Genre; societe: string; intitule: string | null; mot: string | null; responsable: Personne | null; versions: Version[] };
export type Vehicule = { id: string; nom: string; immatriculation: string | null; jusquau: string | null; etat: Etat };
export type Envoi = { id: string; destinataire: string; chantier: string | null; mot: string | null; le: string; par: string | null; message: string; pieces: { version_id: string; nom: string; perime: boolean; numero: number }[] };
export type Ref = { id: string; nom: string };
export type Dossier = { aujourdhui: string; depose: boolean; papiers: Papier[]; vehicules: Vehicule[]; personnes: Personne[]; societes: string[]; chantiers: Ref[]; envois: Envoi[] };
export type EnvoiPret = { id: string; rejoue: boolean; message: string; fichiers: { version_id: string; nom: string }[] };
export type Garantie = {
  id: string; genre: (typeof GARANTIES)[number][0]; affaire: Ref & { statut: string }; tiers: { genre: "client" | "fournisseur"; id: string; nom: string | null };
  le: string; a_rendre_le: string | null; rendue_le: string | null; jours: number | null; motif: string | null; montant?: number; fichier?: string | null;
};
export type Garanties = { aujourdhui: string; tout: boolean; rows: Garantie[]; chantiers: (Ref & { client_id: string | null })[]; clients: Ref[]; fournisseurs: Ref[] };
export type Photo = { id: string; nom: string; envoi_id: string | null };
export type Sinistre = { id: string; lieu_genre: "chantier" | "stockage"; affaire: Ref | null; survenu_le: string; lieu: string; cree_le: string; par: string | null; degats: string; circonstances: string; tiers: string | null; photos: Photo[] };
export type Sinistres = { aujourdhui: string; tout: boolean; rows: Sinistre[]; chantiers: Ref[] };
export type PhotoChantier = { id: string; auteur: string; pris_le: string; texte: string | null };
