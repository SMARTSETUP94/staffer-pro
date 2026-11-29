// Taux chargé calculé à partir du barème des charges patronales (valeurs à valider par l'expert-comptable).
// Calcul majorant : aucune réduction générale n'est déduite. Règle pure, partagée par la fiche et la page du barème.
export type VersionCharges = { smic_horaire: number | null; plafond_horaire_ss: number | null };
export type LigneCharges = { code: string; libelle: string; taux: number | null; taux_reduit: number | null; seuil_smic: number | null; plafonnee: boolean };
export type TauxCalcule = { coefficient: number; tauxCharge: number; manquants: string[] };

export const ECART_SIGNALE = 0.03;

export function calculerTauxCharge(brut: number, version: VersionCharges, lignes: LigneCharges[]): TauxCalcule {
  let somme = 0;
  const manquants = new Set<string>();
  for (const l of lignes) {
    if (l.taux == null) { manquants.add(l.libelle); continue; }
    let t = l.taux;
    if (l.taux_reduit != null && l.seuil_smic != null) {
      // Sans SMIC saisi, le taux plein est retenu (majorant).
      if (version.smic_horaire == null) manquants.add("SMIC horaire");
      else if (brut <= l.seuil_smic * version.smic_horaire) t = l.taux_reduit;
    }
    if (l.plafonnee) {
      // Sans plafond saisi, la cotisation est appliquée à tout le salaire (majorant).
      if (version.plafond_horaire_ss == null) manquants.add("Plafond horaire de la sécurité sociale");
      else if (brut > version.plafond_horaire_ss) t = (t * version.plafond_horaire_ss) / brut;
    }
    somme += t;
  }
  const coefficient = Math.round((1 + somme / 100) * 10000) / 10000;
  return { coefficient, tauxCharge: Math.round(brut * coefficient * 100) / 100, manquants: [...manquants] };
}

/** Écart relatif du taux calculé par rapport au taux constaté ; null si l'un des deux manque. */
export function ecartTaux(constate: number | null, calcule: number | null): number | null {
  if (constate == null || calcule == null || constate <= 0) return null;
  return (calcule - constate) / constate;
}
export const ecartASignaler = (e: number | null) => e != null && Math.abs(e) > ECART_SIGNALE;
