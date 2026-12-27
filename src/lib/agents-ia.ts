/** Règles pures des « collègues IA », partagées entre l'écran Paramètres et le connecteur. */

export const NIVEAUX_IA = [
  { niveau: 0, court: "Ne fait pas", phrase: "Ne fait pas cette tâche : aucun travail n'est accepté." },
  { niveau: 1, court: "Prépare", phrase: "Prépare un travail ; une personne le relit puis fait le geste elle-même." },
  { niveau: 2, court: "Fait après accord", phrase: "Pourra faire la tâche, mais seulement après l'accord d'une personne." },
  { niveau: 3, court: "Fait seul", phrase: "Pourra faire la tâche seul, sans attendre d'accord." },
] as const;
/** Seules tâches pour lesquelles « fait seul » est permis (liste fermée, imposée aussi par la base). */
export const TACHES_SEULES = [
  { code: "trier_demandes", libelle: "Trier les demandes" },
  { code: "relever_confirmations", libelle: "Relever les confirmations" },
  { code: "rappeler_echeances", libelle: "Rappeler les échéances" },
  { code: "mettre_a_jour_suivi", libelle: "Mettre à jour le suivi" },
] as const;
export const libelleTache = (t: string) => TACHES_SEULES.find((x) => x.code === t)?.libelle ?? t;
export const peutFaireSeul = (tache: string) => TACHES_SEULES.some((x) => x.code === tache.trim());
export const libelleNiveau = (n: number) => NIVEAUX_IA.find((x) => x.niveau === n)?.court ?? "Niveau inconnu";

export const STATUTS_AGENT = { projet: "En projet", en_service: "En service", suspendu: "Suspendu" } as const;
export type StatutAgent = keyof typeof STATUTS_AGENT;
export const STATUTS_TRAVAIL = ["a_valider", "accepte", "corrige", "refuse", "expire"] as const;
export type StatutTravail = (typeof STATUTS_TRAVAIL)[number];
export const LIBELLE_TRAVAIL: Record<StatutTravail, string> = { a_valider: "À valider", accepte: "Accepté", corrige: "Corrigé", refuse: "Refusé", expire: "Expiré" };
/** Un travail resté à valider après sa date limite est expiré, même si la ligne n'a pas été réécrite. */
export const etatTravail = (statut: string, expireLe: string, maintenant = Date.now()): StatutTravail =>
  statut === "a_valider" && Date.parse(expireLe) <= maintenant ? "expire" : (statut as StatutTravail);
export const CODE_AGENT = /^[a-z_]{2,40}$/;
