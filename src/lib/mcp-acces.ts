/**
 * Accès au connecteur Claude personne par personne (table mcp_acces_personnes).
 * Il s'ajoute au droit donné par le rôle et ne concerne que les deux capacités ci-dessous.
 * Module pur, partagé par le connecteur, les écrans et la page Utilisateurs.
 */
export const CAP_CLAUDE_LIRE = "api.mcp";
export const CAP_CLAUDE_ECRIRE = "api.mcp.write";

export type AccesPersonne = { lecture: boolean; ecriture: boolean };

export function capsAccesPersonne(data: unknown): string[] {
  const acces = data as Partial<AccesPersonne> | null;
  if (acces?.lecture !== true) return [];
  return acces.ecriture === true ? [CAP_CLAUDE_LIRE, CAP_CLAUDE_ECRIRE] : [CAP_CLAUDE_LIRE];
}

type ClientRpc = { rpc(nom: string): PromiseLike<{ data: unknown; error: unknown }> };

/** Droits personnels du compte connecté. Base pas prête ou en erreur : aucun, le calcul par rôle reste seul. */
export async function lireCapsAccesPersonne(client: unknown): Promise<string[]> {
  try {
    const { data, error } = await (client as ClientRpc).rpc("mcp_mon_acces_personne");
    return error ? [] : capsAccesPersonne(data);
  } catch {
    return [];
  }
}

export type DroitAffiche = {
  coche: boolean;
  /** Rôles de la personne qui donnent déjà ce droit. */
  parRoles: string[];
  verrouille: boolean;
};

export type EtatClaude = {
  lire: DroitAffiche;
  ecrire: DroitAffiche;
  /** Raison pour laquelle aucun accès personnel ne peut être donné. */
  refus: string | null;
  /** Accès ouvert sur un compte sans fiche salarié active. */
  comptePartage: boolean;
  /** Accès personnel enregistré qu'un interrupteur ne permet plus de retirer (rôle ou compte refusé). */
  persoARetirer: boolean;
};

/** Ce que montrent les deux interrupteurs d'une personne. */
export function etatAccesClaude(p: {
  roles: readonly string[];
  statut: string;
  perso: AccesPersonne;
  rolesLecture: readonly string[];
  rolesEcriture: readonly string[];
  ficheActive: boolean;
}): EtatClaude {
  const refus = p.roles.includes("ecran_atelier") ? "Compte d'écran d'atelier : pas de connecteur."
    : p.statut !== "actif" || p.roles.length === 0 ? "Compte non actif : aucun accès personnel possible."
    : null;
  const droit = (donneurs: readonly string[], perso: boolean): DroitAffiche => {
    const parRoles = p.roles.filter((r) => donneurs.includes(r));
    return { coche: parRoles.length > 0 || (refus === null && perso), parRoles, verrouille: parRoles.length > 0 || refus !== null };
  };
  const lire = droit(p.rolesLecture, p.perso.lecture);
  const ecrire = droit(p.rolesEcriture, p.perso.ecriture);
  return {
    lire, ecrire, refus,
    comptePartage: !p.ficheActive && (lire.coche || ecrire.coche),
    persoARetirer: p.perso.lecture && (lire.verrouille || (p.perso.ecriture && ecrire.verrouille)),
  };
}

/** Accès personnel à enregistrer quand un interrupteur change : pas d'écriture sans lecture. */
export function prochainAccesPersonne(actuel: AccesPersonne, droit: "lire" | "ecrire", actif: boolean): AccesPersonne {
  if (droit === "lire") return actif ? { lecture: true, ecriture: actuel.ecriture } : { lecture: false, ecriture: false };
  return actif ? { lecture: true, ecriture: true } : { lecture: actuel.lecture, ecriture: false };
}
