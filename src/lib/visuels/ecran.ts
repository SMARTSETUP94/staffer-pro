/** Les visuels tels que la tablette les reçoit : prénom, jamais l'heure, aucun chemin de fichier. */
import { z } from "zod";
import { ETATS, IMPRIMEURS, lesSchema } from "./regles";

export const METIER_IMPRESSION = 9;
export const VISUEL_CHANGE = "Ce visuel vient de changer. Voici le vrai compte.";
export const visuelEcranSchema = z.object({
  id: z.string().uuid(), affaire_id: z.string().uuid(), numero: z.string().nullable(), chantier: z.string().nullable(), date_montage: z.string().nullable(),
  piece_code: z.string().nullable(), piece_nom: z.string().nullable(), nom: z.string(), largeur_mm: z.number().nullable(), hauteur_mm: z.number().nullable(),
  exemplaires: z.number(), matiere: z.string(), finition: z.string(), mot: z.string(), imprimeur: z.enum(IMPRIMEURS), imprimeur_nom: z.string(),
  a_verifier: z.boolean(), etat: z.enum(ETATS), imprimes: z.number(), par: z.string().nullable(),
  fichier: z.object({ id: z.string().uuid(), nom: z.string(), mime: z.string(), vignette: z.boolean() }).strict().nullable(),
  les: lesSchema.nullable().catch(null),
}).strict();
export type VisuelEcran = z.infer<typeof visuelEcranSchema>;
export const gesteVisuelSchema = z.object({ ecrit: z.boolean(), etat: z.enum(ETATS), imprimes: z.number(), exemplaires: z.number(), par: z.string().nullable() }).strict();
export type GesteVisuel = z.infer<typeof gesteVisuelSchema>;
export const fichierEcranSchema = z.object({ storage_path: z.string(), mime_type: z.string(), filename: z.string(), vignette: z.string().nullable() }).strict();

/** Un exemplaire de plus est possible seulement sur un visuel bon à imprimer, avec son fichier. */
export const peutImprimer = (v: VisuelEcran) => Boolean(v.fichier) && (v.etat === "bon" || v.etat === "imprime") && v.imprimes < v.exemplaires;
export const peutAnnuler = (v: VisuelEcran) => v.etat === "imprime" && v.imprimes > 0;
