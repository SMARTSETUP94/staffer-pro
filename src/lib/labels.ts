/**
 * Source unique de vérité pour l'affichage des libellés de rôles.
 *
 * Lot 7.1 — Vocabulaire centralisé.
 *
 * IMPORTANT — L'enum DB `app_role` est utilisé partout (RLS, helpers SECURITY
 * DEFINER, migrations). Toute évolution du vocabulaire UI doit se faire
 * UNIQUEMENT dans ce fichier — on ne traduit qu'à l'affichage.
 *
 * L5-A (28 mai 2026) : rôle `chef_metier_scoped` retiré du code applicatif
 * (0 user assigné). La valeur reste dans l'enum DB (cleanup en dette).
 */

// ---------------------------------------------------------------------------
// Rôles applicatifs (enum DB app_role)
// ---------------------------------------------------------------------------

export type AppRole =
  | "admin"
  | "chef_chantier"
  | "rh"
  | "employe"
  // v0.49 Batch 9.7 — rôles Sprint A désormais typés côté front (cf. mem://debts/types-app-role-incomplet)
  | "commercial"
  | "comptable"
  | "bureau_etude"
  | "atelier_chef"
  | "atelier_metier"
  | "logistique"
  | "poseur"
  // Lot L2 — Chef pose
  | "chef_pose"
  | "ecran_atelier";

const USER_ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  chef_chantier: "Chef d'équipe",
  rh: "RH",
  employe: "Employé",
  commercial: "Commercial",
  comptable: "Comptable",
  bureau_etude: "Bureau d'étude",
  atelier_chef: "Chef d'atelier",
  atelier_metier: "Atelier (métier)",
  logistique: "Logistique",
  poseur: "Poseur",
  chef_pose: "Chef pose",
  ecran_atelier: "Écran atelier",
};


/** Libellé d'affichage pour un rôle applicatif. Fallback = la clé brute. */
export function roleLabel(role: string | null | undefined): string {
  if (!role) return "—";
  return USER_ROLE_LABELS[role as AppRole] ?? role;
}

/** Liste ordonnée des rôles pour les <Select> admin. */
export const USER_ROLE_OPTIONS: { value: AppRole; label: string; hint?: string }[] = [
  { value: "admin", label: USER_ROLE_LABELS.admin },
  { value: "commercial", label: USER_ROLE_LABELS.commercial },
  { value: "comptable", label: USER_ROLE_LABELS.comptable },
  { value: "bureau_etude", label: USER_ROLE_LABELS.bureau_etude },
  { value: "chef_chantier", label: USER_ROLE_LABELS.chef_chantier, hint: "global" },
  { value: "atelier_chef", label: USER_ROLE_LABELS.atelier_chef, hint: "métier" },
  { value: "atelier_metier", label: USER_ROLE_LABELS.atelier_metier },
  { value: "chef_pose", label: "Chef pose" },
  { value: "ecran_atelier", label: "Écran atelier" },
  { value: "poseur", label: USER_ROLE_LABELS.poseur },
  { value: "logistique", label: USER_ROLE_LABELS.logistique },
  { value: "rh", label: USER_ROLE_LABELS.rh },
  { value: "employe", label: USER_ROLE_LABELS.employe },
];

// ---------------------------------------------------------------------------
// Rôles de preview (admin "Voir comme") — superset de AppRole côté UI
// ---------------------------------------------------------------------------

export type PreviewRoleKey =
  | "admin"
  | "chef_chantier"
  | "chef_mobile"
  | "employe_desktop"
  | "employe_mobile";

const PREVIEW_ROLE_LABELS: Record<PreviewRoleKey, string> = {
  admin: "Admin",
  chef_chantier: "Chef d'équipe",
  chef_mobile: "Chef mobile",
  employe_desktop: "Employé desktop",
  employe_mobile: "Employé mobile",
};

export function previewRoleLabel(role: string | null | undefined): string {
  if (!role) return "—";
  return PREVIEW_ROLE_LABELS[role as PreviewRoleKey] ?? role;
}

// ---------------------------------------------------------------------------
// Rôles MÉTIER sur une affaire (chef_projet, chef_chantier sur l'affaire,
// charge_affaires, etc.) — domaine différent de app_role.
//
// Ici "chef_chantier" garde son sens littéral de "chef de chantier sur le
// site", ce n'est pas le rôle applicatif. On le laisse explicite.
// ---------------------------------------------------------------------------

const AFFAIRE_ROLE_LABELS: Record<string, string> = {
  chef_projet: "Chef projet",
  chef_chantier: "Chef chantier",
  charge_affaires: "Chargé affaires",
  responsable_montage: "Resp. montage",
  responsable_demontage: "Resp. démontage",
  respo_fab: "Resp. fab",
};

export function affaireRoleLabel(role: string | null | undefined): string {
  if (!role) return "—";
  return AFFAIRE_ROLE_LABELS[role] ?? role;
}

// ---------------------------------------------------------------------------
// Lot 1 « mode projet » — 7 rôles de l'équipe projet (enum DB projet_role)
// ---------------------------------------------------------------------------

export type ProjetRole =
  | "charge_affaires" | "concepteur" | "responsable_projet"
  | "chef_constructeur" | "chef_finition" | "chef_montage" | "chef_demontage";

export const PROJET_ROLE_LABELS: Record<ProjetRole, string> = {
  charge_affaires: "Chargé d'affaires",
  concepteur: "Concepteur / dessinateur",
  responsable_projet: "Responsable projet",
  chef_constructeur: "Chef constructeur",
  chef_finition: "Chef finition",
  chef_montage: "Chef montage",
  chef_demontage: "Chef démontage",
};

/** Libellé court utilisé sur les barres du planning de pilotage. */
export const PROJET_ROLE_ACTIVITE: Record<ProjetRole, string> = {
  charge_affaires: "Commercial",
  concepteur: "Dessin",
  responsable_projet: "Gestion de projet",
  chef_constructeur: "Construction",
  chef_finition: "Finition",
  chef_montage: "Montage",
  chef_demontage: "Démontage",
};

export function projetRoleLabel(role: string | null | undefined): string {
  if (!role) return "—";
  return PROJET_ROLE_LABELS[role as ProjetRole] ?? role;
}

export type ReferentNiveau = "principal" | "secondaire";
export const REFERENT_NIVEAU_LABELS: Record<ReferentNiveau, string> = {
  principal: "Principal",
  secondaire: "Secondaire",
};

export const PRESQUE_GAGNE_LABEL = "Presque gagné";
export const PRESQUE_GAGNE_DEFINITION =
  "Accord de principe du client, budget validé oralement, en attente du bon de commande ou de la signature.";

// Colonne « À faire » du Kanban opportunités — repères visuels non bloquants.
export const A_FAIRE_BADGE_NOUVELLE = "Nouvelle";
export function aFaireRetardLabel(jours: number): string {
  return `En retard · ${jours} j`;
}
export function aFaireColonneRetardCount(n: number): string {
  return `dont ${n} en retard`;
}
export function aFaireDepuisTitle(date: Date): string {
  return `Dans « À faire » depuis le ${date.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" })}`;
}

// Planning logistique — regroupement des étapes d'un même chantier sur un jour.
export const LOGISTIQUE_REGROUPER_LABEL = "Regrouper par chantier";
export function logistiqueNbEtapesLabel(n: number): string {
  return `${n} étape${n > 1 ? "s" : ""}`;
}
export const LOGISTIQUE_GROUPE_CONFLIT = "Conflit de véhicule dans ce chantier";
export const LOGISTIQUE_GROUPE_PROPOSE = "Contient une étape proposée";
export const LOGISTIQUE_GROUPE_ANNULE = "Contient une étape annulée";
export const LOGISTIQUE_GROUPE_DEPLIER = "Afficher les étapes";
export const LOGISTIQUE_GROUPE_REPLIER = "Masquer les étapes";
export const ETAPE_LOGISTIQUE_STATUT_LABELS: Record<string, string> = {
  propose: "Proposé",
  valide: "Validé",
  fait: "Fait",
  annule: "Annulé",
};
