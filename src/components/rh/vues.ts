export const VUES_RH = [
  { cle: "accueil", nom: "À faire" }, { cle: "contrats", nom: "Contrats" }, { cle: "sans", nom: "Sans contrat" }, { cle: "paie", nom: "Paie" }, { cle: "chantiers", nom: "Heures par chantier" }, { cle: "personnes", nom: "Personnes" }, { cle: "reglages", nom: "Réglages" },
] as const;
export type VueRh = (typeof VUES_RH)[number]["cle"];
