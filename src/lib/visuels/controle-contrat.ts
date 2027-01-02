/** La forme d'un contrôle gardé avec la ligne, et de ce que la lecture d'un fichier rapporte. */
import { z } from "zod";

export const NIVEAUX = ["ok", "a_verifier", "illisible", "manuel"] as const;
export type Niveau = (typeof NIVEAUX)[number];
export const NOM_NIVEAU: Record<Niveau, string> = { ok: "C’est bon", a_verifier: "À vérifier", illisible: "Illisible", manuel: "À contrôler à la main" };

export const controleSchema = z.object({
  niveau: z.enum(NIVEAUX), phrases: z.array(z.string().max(300)).max(20), empreinte: z.string(),
  /** Le format de la ligne au moment du contrôle : s'il change, le contrôle est à refaire. */
  format: z.string().max(40).default(""), le: z.string().optional(),
}).strict();
export type Controle = z.infer<typeof controleSchema>;

export type Image = { px: number; py: number; largeurMm: number; hauteurMm: number; couleur: "rvb" | "cmjn" | "autre" };
export type Page = {
  /** Format de coupe s'il est déclaré (TrimBox), sinon la page. */
  largeurMm: number; hauteurMm: number; coupeDeclaree: boolean;
  /** Fond perdu déclaré autour de la coupe, plus petit côté ; null si rien n'est déclaré. */
  fondPerduMm: number | null; images: Image[];
};
export type Analyse =
  | { genre: "pdf"; pages: Page[]; policesAbsentes: string[] }
  | { genre: "image"; type: "jpeg" | "png"; px: number; py: number; couleur: "rvb" | "cmjn" | "autre" }
  | { genre: "illisible"; raison: string }
  | { genre: "manuel"; raison: string };
