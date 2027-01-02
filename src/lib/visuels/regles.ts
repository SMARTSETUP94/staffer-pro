/** Les visuels d'un chantier : ce que la base rend, les états, les phrases. Pur : écran, tablette, connecteur, essais. */
import { z } from "zod";
import { controleSchema } from "./controle-contrat";

export const ETATS = ["attendu", "recu", "bon", "imprime", "pose"] as const;
export type Etat = (typeof ETATS)[number];
export const NOM_ETAT: Record<Etat, string> = { attendu: "Attendu", recu: "Reçu", bon: "Bon à imprimer", imprime: "Imprimé", pose: "Posé" };
export const IMPRIMEURS = ["atelier", "smart_sery", "autre"] as const;
export type Imprimeur = (typeof IMPRIMEURS)[number];
export const NOM_IMPRIMEUR: Record<Imprimeur, string> = { atelier: "L’atelier", smart_sery: "Smart Sery", autre: "Autre imprimeur" };

export const etatAffiche = (v: { etat: Etat; imprimes: number; exemplaires: number }) =>
  v.etat === "imprime" ? `Imprimé ${v.imprimes} sur ${v.exemplaires}` : NOM_ETAT[v.etat];
export const nomImprimeur = (v: { imprimeur: Imprimeur; imprimeur_nom: string }) =>
  v.imprimeur === "autre" && v.imprimeur_nom ? v.imprimeur_nom : NOM_IMPRIMEUR[v.imprimeur];

export const sensSchema = z.enum(["vertical", "horizontal"]);
export const lesSchema = z.object({ bobine: z.number().min(100).max(10000), recouvrement: z.number().min(0).max(500), sens: sensSchema }).strict()
  .refine((l) => l.recouvrement < l.bobine, "Le recouvrement doit être plus petit que la bobine");
export type ReglageLes = z.infer<typeof lesSchema>;

const jalonSchema = z.object({ par: z.string(), le: z.string() });
export const visuelSchema = z.object({
  id: z.string().uuid(), affaire_id: z.string().uuid(), piece_id: z.string().uuid().nullable(), piece_code: z.string().nullable(), piece_nom: z.string().nullable(),
  nom: z.string(), largeur_mm: z.number().nullable(), hauteur_mm: z.number().nullable(), exemplaires: z.number(), matiere: z.string(), finition: z.string(),
  attendu_le: z.string().nullable(), imprimeur: z.enum(IMPRIMEURS), imprimeur_nom: z.string(), promis_le: z.string().nullable(), mot: z.string(), a_verifier: z.boolean(),
  etat: z.enum(ETATS), imprimes: z.number(), jalons: z.object({ attendu: jalonSchema, recu: jalonSchema, bon: jalonSchema, imprime: jalonSchema, pose: jalonSchema }).partial(),
  alerte: z.string().nullable(), fichier: z.object({ id: z.string().uuid(), nom: z.string(), mime: z.string(), taille: z.number() }).nullable(),
  controle: controleSchema.nullable(), vignette: z.string().nullable(), les: lesSchema.nullable().catch(null), lien_demande: z.string().uuid().nullable(),
  version: z.number(), maj_le: z.string(), maj_par: z.string(),
});
export type Visuel = z.infer<typeof visuelSchema>;
export const listeSchema = z.object({
  modifier: z.boolean(),
  affaire: z.object({ id: z.string().uuid(), numero: z.string().nullable(), nom: z.string().nullable(), date_montage: z.string().nullable() }),
  lignes: z.array(visuelSchema),
});
export type ListeVisuels = z.infer<typeof listeSchema>;
const detailSchema = z.object({ nom: z.string().optional(), mot: z.string().nullish(), avant: z.object({ nom: z.string().optional() }).optional() });
export const historiqueSchema = z.array(z.object({ id: z.number(), visuel_id: z.string().uuid(), geste: z.string(), par: z.string(), le: z.string(), detail: detailSchema }));
export type EvenementVisuel = z.infer<typeof historiqueSchema>[number];
const NOM_GESTE: Record<string, string> = {
  ajout: "ajouté", modification: "modifié", fichier: "fichier reçu", fichier_change: "fichier changé", fichier_retire: "fichier retiré",
  bon: "bon à imprimer", imprime: "imprimé", pose: "posé", retour: "revenu d’un pas", retrait: "retiré", les: "lés réglés", bon_a_tirer_demande: "bon à tirer demandé",
};
export const phraseEvenement = (e: EvenementVisuel) =>
  `${e.detail.nom ?? "Visuel"} : ${NOM_GESTE[e.geste] ?? e.geste}${e.detail.mot ? ` (« ${e.detail.mot} »)` : ""}`;

/** Les champs qu'une personne écrit. Mêmes bornes que la base. */
const texte = (max: number) => z.string().trim().max(max);
const cote = z.number().int().min(1).max(100000).nullable();
const jour = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();
export const champsVisuel = {
  piece_id: z.string().uuid().nullable().optional(), nom: texte(200).min(1).optional(), largeur_mm: cote.optional(), hauteur_mm: cote.optional(),
  exemplaires: z.number().int().min(1).max(999).optional(), matiere: texte(200).optional(), finition: texte(200).optional(), attendu_le: jour.optional(),
  imprimeur: z.enum(IMPRIMEURS).optional(), imprimeur_nom: texte(120).optional(), promis_le: jour.optional(), mot: texte(1000).optional(), a_verifier: z.boolean().optional(),
};
export const ligneSchema = z.object({ id: z.string().uuid().optional(), version: z.number().int().min(1).optional(), ...champsVisuel }).strict()
  .refine((l) => (l.id ? l.version !== undefined : Boolean(l.nom)), "Nouvelle ligne : nom obligatoire. Modification : id et version.");
export type LigneVisuel = z.infer<typeof ligneSchema>;

const NF = new Intl.NumberFormat("fr-FR");
export const mm = (n: number) => NF.format(Math.round(n));
export const format = (v: { largeur_mm: number | null; hauteur_mm: number | null }) =>
  v.largeur_mm && v.hauteur_mm ? `${mm(v.largeur_mm)} × ${mm(v.hauteur_mm)} mm` : "Format à préciser";
export const matiereFinition = (v: { matiere: string; finition: string }) => [v.matiere, v.finition].filter(Boolean).join(", ");

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « 5 janvier » à partir d'une date ou d'un instant. */
export function jourCourt(iso: string) {
  const s = iso.length > 10 ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso)) : iso;
  const [, m, j] = s.split("-").map(Number);
  return `${j === 1 ? "1er" : j} ${MOIS[(m ?? 1) - 1]}`;
}
export const aujourdhuiParis = (d = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
export const joursEntre = (de: string, a: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

const pluriel = (n: number, un: string, plusieurs: string) => (n > 1 ? plusieurs : un);
export function quandMontage(date: string | null, auj: string) {
  if (!date) return "date de montage inconnue";
  const j = joursEntre(auj, date);
  if (j > 1) return `montage dans ${j} jours`;
  if (j === 1) return "montage demain";
  if (j === 0) return "montage aujourd’hui";
  return `montage passé depuis le ${jourCourt(date)}`;
}
export const manquants = <T extends { etat: Etat }>(l: readonly T[]) => l.filter((v) => v.etat === "attendu");
/** « 3 fichiers manquent, montage dans 6 jours » */
export function phraseManques(lignes: readonly { etat: Etat }[], date: string | null, auj: string) {
  const n = manquants(lignes).length;
  const debut = !lignes.length ? "Aucun visuel dans la liste" : n ? `${n} ${pluriel(n, "fichier manque", "fichiers manquent")}` : "Tous les fichiers sont là";
  return `${debut}, ${quandMontage(date, auj)}`;
}
/** Le texte à copier pour relancer. Staffing n'envoie rien. */
export function texteRelance(affaire: { nom: string | null; date_montage: string | null }, lignes: readonly Visuel[]) {
  const liste = manquants(lignes).map((v) => {
    const detail = [format(v), `${v.exemplaires} ${pluriel(v.exemplaires, "exemplaire", "exemplaires")}`, matiereFinition(v)].filter(Boolean).join(", ");
    return `- ${v.nom} : ${detail}${v.attendu_le ? `, attendu le ${jourCourt(v.attendu_le)}` : ""}`;
  });
  if (!liste.length) return "";
  const montage = affaire.date_montage ? ` (montage le ${jourCourt(affaire.date_montage)})` : "";
  return [`Bonjour,`, ``, `Il nous manque ${liste.length === 1 ? "ce visuel" : "ces visuels"} pour ${affaire.nom ?? "votre projet"}${montage} :`, ...liste, ``, `Merci de nous les envoyer dès que possible.`].join("\n");
}
/** Ce qui empêche d'imprimer, dit sur la tablette. Vide : on peut. */
export function ceQuiManque(v: { etat: Etat; fichier: unknown }) {
  if (!v.fichier) return "Fichier manquant";
  if (v.etat === "recu") return "Pas encore « Bon à imprimer »";
  if (v.etat === "attendu") return "Fichier manquant";
  return "";
}
