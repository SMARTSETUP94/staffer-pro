/**
 * Les seuils des visuels, tous ici.
 *
 * VALEURS DE DÉPART : Gabin les réglera avec le chef d'atelier de l'impression. Changer un chiffre suffit,
 * le contrôle des fichiers et le calcul des lés les lisent ici.
 */
export const REGLAGES_VISUELS = {
  /** Fond perdu attendu autour du format fini, à la taille finale. */
  fondPerduMm: 5,
  /** Sous cette finesse à la taille finale, une image est « À vérifier ». */
  finesseMiniPpp: 72,
  /** Échelles de fichier acceptées : 1 = taille réelle, 10 = au dixième. */
  echelles: [1, 2, 4, 5, 10] as const,
  /** Au-delà, le navigateur ne lit pas le fichier : « À contrôler à la main ». */
  poidsMaxControle: 60 * 1024 * 1024,
  /** Écart toléré sur les proportions (1 %) et sur une cote (0,5 %, au moins 1 mm). */
  tolerance: { proportions: 0.01, cote: 0.005, coteMm: 1 },
  /** Lés : recouvrement proposé, et largeur sous laquelle le dernier lé est signalé. */
  recouvrementMm: 10,
  leEtroitMm: 200,
} as const;
