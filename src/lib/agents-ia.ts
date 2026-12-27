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

export type LigneJournal = { id: string; agent_id: string | null; evenement: "cree" | "modifie" | "statut" | "niveau" | "tout_suspendre";
  avant: Record<string, unknown> | null; apres: Record<string, unknown> | null; fait_par: string; fait_le: string };
const CHAMPS_FICHE: Record<string, string> = { nom: "nom", metier: "métier", description: "description", responsable_id: "personne qui en répond", adresse_mail: "adresse mail" };

/** Une ligne du journal des réglages, en clair. « nom » donne le nom d'une personne. */
export function decrireJournal(l: LigneJournal, nom: (id: string) => string): string {
  const avant = l.avant ?? {}, apres = l.apres ?? {};
  const statut = (v: unknown) => STATUTS_AGENT[v as StatutAgent] ?? String(v);
  switch (l.evenement) {
    case "cree": return "Fiche créée";
    case "statut": return `Statut : ${statut(avant["statut"])} → ${statut(apres["statut"])}`;
    case "tout_suspendre": return "Tout suspendu : collègues IA éteints";
    case "niveau": {
      const tache = libelleTache(String(apres["tache"])), niveau = libelleNiveau(Number(apres["niveau"])), max = apres["plafond_jour"];
      if (!l.avant) return `Tâche ajoutée « ${tache} » : ${niveau}, ${max} par jour au plus`;
      const changements = [
        ...(avant["niveau"] !== apres["niveau"] ? [`${libelleNiveau(Number(avant["niveau"]))} → ${niveau}`] : []),
        ...(avant["plafond_jour"] !== max ? [`maximum par jour ${avant["plafond_jour"]} → ${max}`] : []),
      ];
      return `« ${tache} » : ${changements.join(", ")}`;
    }
    case "modifie": {
      const valeur = (k: string, v: unknown) => !v ? "vide" : k === "responsable_id" ? nom(String(v)) : `« ${String(v)} »`;
      const changements = Object.entries(CHAMPS_FICHE).filter(([k]) => (avant[k] ?? null) !== (apres[k] ?? null))
        .map(([k, libelle]) => k === "description" ? "description modifiée" : `${libelle} : ${valeur(k, avant[k])} → ${valeur(k, apres[k])}`);
      return `Fiche modifiée : ${changements.join(" ; ")}`;
    }
  }
}
