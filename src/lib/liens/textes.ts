/**
 * Les textes du lot 2.30, en français et en anglais (au choix, lien par lien).
 * A_VALIDER : deux textes attendent le conseil de Gabin, `PREUVE_A_VALIDER` et `DONNEES_A_VALIDER`.
 */
export type Langue = "fr" | "en";
export type Genre = "commande" | "accord" | "livraison";

// A_VALIDER — ce que vaut l'accord donné (page « Votre accord »).
export const PREUVE_A_VALIDER: Record<Langue, string> = {
  fr: "Votre réponse, votre nom et la date sont gardés comme preuve de votre accord.",
  en: "Your answer, your name and the date are kept as proof of your approval.",
};

// A_VALIDER — l'usage des données : qui les reçoit, pourquoi, combien de temps, comment les faire effacer.
export const DONNEES_A_VALIDER: Record<Langue, string> = {
  fr: "Votre réponse est lue par les personnes de Set Up qui suivent votre projet et sa comptabilité, pour traiter cette demande. Elle est gardée avec le dossier du projet, puis cinq ans après sa fin. Pour la faire effacer, écrivez à la personne de Set Up qui vous a envoyé ce lien.",
  en: "Your answer is read by the Set Up staff who follow your project and its accounting, to handle this request. It is kept with the project file, then for five years after the project ends. To have it erased, write to the person at Set Up who sent you this link.",
};

export const OBJETS_ACCORD = ["esquisse", "teinte", "bat", "atelier", "depart"] as const;
export type ObjetAccord = (typeof OBJETS_ACCORD)[number];
export const NOM_OBJET: Record<Langue, Record<ObjetAccord, string>> = {
  fr: {
    esquisse: "Esquisse",
    teinte: "Teinte",
    bat: "Bon à tirer",
    atelier: "Visite à l’atelier",
    depart: "Départ de l’atelier",
  },
  en: {
    esquisse: "Sketch",
    teinte: "Colour",
    bat: "Proof for print",
    atelier: "Workshop visit",
    depart: "Departure from the workshop",
  },
};

const FR = {
  titre: { commande: "Votre commande", accord: "Votre accord", livraison: "Votre livraison" },
  intro: {
    commande: "Set Up vous demande les informations de votre commande.",
    accord: "Set Up vous demande votre accord.",
    livraison: "Set Up vous demande de confirmer une livraison.",
  },
  ouvert: "Ce lien est ouvert jusqu’au",
  projet: "Projet",
  devis: "Devis",
  du: "du",
  bon: "Votre bon de commande (PDF ou photo, 15 Mo par fichier, 5 au plus)",
  sansBon: "Nous n’avons pas de bon de commande",
  numero: "Votre numéro de commande",
  mentions: "À rappeler sur la facture",
  aFacturer: "La société à facturer",
  societe: "Nom de la société",
  adresse: "Adresse",
  codePostal: "Code postal",
  ville: "Ville",
  siren: "SIREN",
  tva: "Numéro de TVA",
  emails: "Adresses mail de facturation (séparées par une virgule)",
  vous: "Vous",
  nom: "Votre nom",
  fonction: "Votre fonction",
  documents: "Les documents",
  voir: "Ouvrir",
  reponse: "Votre réponse",
  valide: "Je valide",
  changement: "Je demande un changement",
  mot: "Votre mot (obligatoire pour un changement)",
  reference: "Notre référence",
  chantier: "Numéro de chantier à rappeler",
  commande: "La commande",
  designation: "Désignation",
  quantite: "Quantité",
  unite: "Unité",
  voulue: "Date voulue",
  livrer: "Adresse de livraison",
  facturer: "À facturer à",
  confirme: "Je confirme pour le…",
  propose: "Je propose le…",
  retard: "J’aurai du retard",
  date: "Date",
  formatDate: "jj/mm/aaaa",
  raison: "Raison du retard",
  nomFacultatif: "Votre nom (facultatif)",
  derniere: {
    confirme: "Vous avez confirmé le",
    propose: "Vous avez proposé le",
    retard: "Vous avez annoncé un retard. Nouvelle date :",
  },
  envoyer: "Envoyer ma réponse",
  merci: "Merci, votre réponse est bien arrivée.",
  merciLivraison: "Tant que ce lien est ouvert, vous pouvez revenir signaler un retard.",
  revenir: "Revenir à la page",
  sansJs:
    "Cette page a besoin de JavaScript pour envoyer votre réponse. Activez-le, ou répondez par mail à votre contact chez Set Up.",
  messages: {
    envoi: "Envoi en cours…",
    reseau: "Pas de réseau. Rien n’est perdu : touchez « Envoyer ma réponse » à nouveau.",
    panne: "L’envoi n’a pas abouti. Réessayez dans un instant.",
    trop: "Trop de tentatives. Réessayez dans quelques minutes.",
    invalide: "Ce lien n’est plus valable.",
    obligatoire: "Il manque une réponse",
    long: "Texte trop long",
    email: "Adresse mail à vérifier",
    nombre: "Cinq fichiers au plus.",
    taille: "Fichier trop lourd : 15 Mo au plus.",
    type: "Fichiers acceptés : PDF, JPEG ou PNG.",
    fichier: "Un fichier est à joindre à nouveau.",
    bon: "Joignez votre bon de commande, ou cochez « Nous n’avons pas de bon de commande ».",
    sans_bon: "Retirez le fichier, ou décochez « Nous n’avons pas de bon de commande ».",
    date: "Date à vérifier.",
    prix: "N’écrivez pas de montant ici.",
    iban: "N’écrivez pas d’IBAN ici.",
    carte: "N’écrivez pas de numéro de carte ici.",
    balise: "Retirez les signes « < » du texte.",
    lien: "Retirez l’adresse internet du texte.",
    forme: "La page doit être rechargée.",
  },
  message: {
    commande: "Pouvez-vous nous transmettre les informations de votre commande avec ce lien ?",
    accord: "Pouvez-vous nous donner votre accord avec ce lien ?",
    livraison: "Pouvez-vous confirmer la livraison avec ce lien ?",
    bonjour: "Bonjour,",
    sansCompte: "Aucun compte n’est nécessaire. Le lien reste ouvert jusqu’au",
    merci: "Merci,",
  },
};

const EN: typeof FR = {
  titre: { commande: "Your order", accord: "Your approval", livraison: "Your delivery" },
  intro: {
    commande: "Set Up is asking for the details of your order.",
    accord: "Set Up is asking for your approval.",
    livraison: "Set Up is asking you to confirm a delivery.",
  },
  ouvert: "This link is open until",
  projet: "Project",
  devis: "Quote",
  du: "dated",
  bon: "Your purchase order (PDF or photo, 15 MB per file, 5 at most)",
  sansBon: "We do not use purchase orders",
  numero: "Your order number",
  mentions: "To be quoted on the invoice",
  aFacturer: "Company to invoice",
  societe: "Company name",
  adresse: "Address",
  codePostal: "Postcode",
  ville: "City",
  siren: "Company registration number",
  tva: "VAT number",
  emails: "Invoicing email addresses (separated by a comma)",
  vous: "You",
  nom: "Your name",
  fonction: "Your job title",
  documents: "Documents",
  voir: "Open",
  reponse: "Your answer",
  valide: "I approve",
  changement: "I ask for a change",
  mot: "Your comment (required for a change)",
  reference: "Our reference",
  chantier: "Project number to quote",
  commande: "The order",
  designation: "Item",
  quantite: "Quantity",
  unite: "Unit",
  voulue: "Requested date",
  livrer: "Delivery address",
  facturer: "Invoice to",
  confirme: "I confirm for…",
  propose: "I suggest…",
  retard: "I will be late",
  date: "Date",
  formatDate: "dd/mm/yyyy",
  raison: "Reason for the delay",
  nomFacultatif: "Your name (optional)",
  derniere: {
    confirme: "You confirmed",
    propose: "You suggested",
    retard: "You reported a delay. New date:",
  },
  envoyer: "Send my answer",
  merci: "Thank you, we have received your answer.",
  merciLivraison: "While this link is open, you can come back to report a delay.",
  revenir: "Back to the page",
  sansJs:
    "This page needs JavaScript to send your answer. Please turn it on, or reply by email to your contact at Set Up.",
  messages: {
    envoi: "Sending…",
    reseau: "No network. Nothing is lost: press “Send my answer” again.",
    panne: "Your answer was not sent. Please try again in a moment.",
    trop: "Too many attempts. Please try again in a few minutes.",
    invalide: "This link is no longer valid.",
    obligatoire: "Something is missing",
    long: "Text too long",
    email: "Please check the email address",
    nombre: "Five files at most.",
    taille: "File too large: 15 MB at most.",
    type: "Accepted files: PDF, JPEG or PNG.",
    fichier: "Please attach a file again.",
    bon: "Attach your purchase order, or tick “We do not use purchase orders”.",
    sans_bon: "Remove the file, or untick “We do not use purchase orders”.",
    date: "Please check the date.",
    prix: "Please do not write amounts here.",
    iban: "Please do not write an IBAN here.",
    carte: "Please do not write a card number here.",
    balise: "Please remove the “<” signs from the text.",
    lien: "Please remove the web address from the text.",
    forme: "Please reload the page.",
  },
  message: {
    commande: "Could you send us the details of your order using this link?",
    accord: "Could you give us your approval using this link?",
    livraison: "Could you confirm the delivery using this link?",
    bonjour: "Hello,",
    sansCompte: "No account is needed. The link stays open until",
    merci: "Thank you,",
  },
};

export const TEXTES: Record<Langue, typeof FR> = { fr: FR, en: EN };

/** La même page pour un lien inconnu, expiré, fermé ou éteint : la langue n'est pas connue, les deux y sont. */
export const INVALIDE = {
  titre: "Ce lien n’est plus valable.",
  suite:
    "Si vous avez déjà répondu, votre réponse nous est bien parvenue. Sinon, demandez un nouveau lien à votre contact chez Set Up.",
  en: "This link is no longer valid. If you have already answered, we have received your answer. Otherwise, ask your contact at Set Up for a new link.",
};

export const dateLongue = (iso: string, langue: Langue) =>
  new Intl.DateTimeFormat(langue === "fr" ? "fr-FR" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Paris",
  })
    .format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso))
    .replace(/^1 /, langue === "fr" ? "1er " : "1 ");

/** « Copier le message » : prêt à coller dans sa boîte. Staffing n'envoie rien. */
export function messageACopier(genre: Genre, langue: Langue, url: string, expireLe: string) {
  const m = TEXTES[langue].message;
  return `${m.bonjour}\n\n${m[genre]}\n${url}\n\n${m.sansCompte} ${dateLongue(expireLe, langue)}.\n\n${m.merci}`;
}
