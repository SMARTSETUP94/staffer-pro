/**
 * Les textes de sécurité. Aucun n'est écrit ici ni ailleurs dans l'application : la RH les écrit dans
 * « Réglages › Sécurité », la base les garde. Chaque emplacement part vide (A_VALIDER).
 * Tant que les trois premiers sont vides, le bouton « En cas d'accident » n'apparaît pas.
 */
export const A_VALIDER = "A_VALIDER" as const;

/** Les seules valeurs remplies d'avance : les numéros d'urgence publics. */
export const NUMEROS_URGENCE = ["15", "18", "112"] as const;

export const EMPLACEMENTS = {
  etapes: { titre: "Ensuite : les étapes", aide: "Une étape par ligne, dans l'ordre.", texte: A_VALIDER },
  personnes: { titre: "Les personnes à prévenir", aide: "Un nom et un numéro par personne.", texte: A_VALIDER },
  rappel: {
    titre: "Le rappel affiché à la RH",
    aide: "Il reste à côté d'un accident signalé. Le délai de déclaration en fait partie.",
    texte: A_VALIDER,
  },
  points_permis: {
    titre: "Permis de feu : les points à vérifier",
    aide: "Un point par ligne. Sans cette liste, un permis ne se signe pas.",
    texte: A_VALIDER,
  },
} as const;
