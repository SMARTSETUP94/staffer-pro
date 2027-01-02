export const CLAUDE_REDIRECT_URIS = [
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
] as const;
export const MAX_RESPONSE_BYTES = 200_000;
export const PAGE_DEFAULT = 25;
export const PAGE_MAX = 100;
export const TOOL_CAPS = {
  rechercher_affaires: "section.affaires", fiche_affaire: "section.affaires",
  pipeline_opportunites: "section.pipeline_opportunites", qui_est_ou: "planning.view",
  charge_atelier: "section.fabrication", heures_affaire: "heures.audit",
  echeances: "section.affaires", documents_affaire: "section.affaires", demandes_clients: "demandes_clients.view", mon_profil: "api.mcp",
  relances_a_faire: "commercial.relances",
  fabrication_pieces: "section.affaires",
  personnes_disponibles: "planning.view",
  mes_heures: "heures.personnelles.saisir",
  heures_equipe: "api.mcp",
  atelier: "section.affaires",
  compta: "section.affaires",
  visuels_lire: "section.affaires",
  teintes_lire: "section.affaires",
  mon_planning: "heures.personnelles.saisir",
  societe_documents_lire: "societe.dossier",
} as const;
export type ToolName = keyof typeof TOOL_CAPS;