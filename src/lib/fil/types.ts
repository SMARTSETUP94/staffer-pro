export type AccesFil = { voir: boolean; poster: boolean; gerer: boolean; admin: boolean };
export type Publication = { id: string; date: string; texte: string; prenom: string; mien: boolean; modifiable: boolean; retirable: boolean; affaire: { id: string; numero: string; nom: string } | null; photos: { id: string }[]; clous: number; mon_clou: boolean };
export type ChoixChantier = { id: string; numero: string; nom: string; interdit: boolean; prevu: boolean };
export type BrouillonFil = { cle: string; affaire: string | null; chantier?: { numero: string; nom: string }; texte: string; photos: Blob[] };
