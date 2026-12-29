/** Qui ouvre la comptabilité : la comptable et la direction la tiennent ; un chantier y voit ses achats et ce qu'on lui demande. L'atelier n'y est jamais. La base refait le même contrôle. */
const OUVERTE = ["admin", "comptable", "commercial", "chef_chantier", "bureau_etude"], FERMEE = ["ecran_atelier", "atelier_metier"];
export const voitCompta = (roles: readonly string[]) => roles.some((r) => OUVERTE.includes(r)) && !roles.some((r) => FERMEE.includes(r));
