/**
 * Classification IA des emails des boîtes partagées (log@ / devis@).
 * Partagé entre le releveur (poll-shared-inboxes) et la relance admin.
 * Server-only : utilise LOVABLE_API_KEY passé en paramètre.
 */
import { lireGabaritLogistique } from "@/lib/logistique/gabarit-demande";
import { appliquerReglesEcheances, type EcheanceRegle } from "@/lib/logistique/extraction-regles";

const MAX_BODY = 8000;

export type SharedSource = "logistique" | "devis";

export type SharedCls = {
  categorie: "candidature" | "opportunite" | "pub" | "logistique" | "autre";
  confiance: number;
  metier?: string | null;
  poste_devine?: string | null;
  nom?: string | null;
  prenom?: string | null;
  resume?: string | null;
  opp_client?: string | null;
  opp_projet?: string | null;
  opp_taille?: string | null;
  opp_date_evenement?: string | null;
  opp_lieu?: string | null;
  opp_besoins?: string | null;
  echeances?: EcheanceDetectee[] | null;
};

export type EcheanceDetectee = {
  date: string;
  libelle: string;
  type?: string | null;
  affaire_numero?: string | null;
  heure_debut?: string | null;
  heure_fin?: string | null;
  a_partir_de?: boolean | null;
  lieu?: string | null;
  contact_sur_place?: string | null;
  acces?: string | null;
  nb_personnes?: number | null;
  vehicule?: string | null;
  responsable?: string | null;
  commentaire?: string | null;
  duree_minutes?: number | null;
  annee_corrigee?: boolean;
  source?: "gabarit" | "ia" | "formulaire";
};

export type ClassifyInput = {
  fromName?: string | null;
  fromEmail?: string | null;
  subject?: string | null;
  body?: string | null;
  bodyContentType?: string | null;
  bodyPreview?: string | null;
  receivedAt?: string | null;
  /** Pièces jointes lues (PDF, tableur en texte), transmises comme données. */
  pieces?: import("@/lib/ai/fournisseur.server").Partie[];
};

/** HTML → texte brut, espaces compactés, tronqué à 8000 caractères. */
export function bodyToPlainText(content: string | null | undefined, contentType?: string | null): string {
  if (!content) return "";
  let t = content;
  const isHtml = (contentType ?? "").toLowerCase() === "html" || /<\/?[a-z][\s\S]*>/i.test(t);
  if (isHtml) {
    t = t
      .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|li|h\d|table)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
  }
  t = t.replace(/[ \t\f\v\u00a0]+/g, " ").replace(/\s*\n\s*/g, "\n").replace(/\n{2,}/g, "\n").trim();
  return t.slice(0, MAX_BODY);
}

/** Règles d'extraction L1 (boîte logistique). */
export const REGLES_L1 =
  "RÈGLES D'EXTRACTION LOGISTIQUE : " +
  "HEURES — toute heure écrite (« 14h30-15h00 », « 7h », « RDV 9h », « vers 10h ») va dans heure_debut / heure_fin au format HH:MM. « À partir de 8h » : heure_debut 08:00, a_partir_de true, heure_fin null. " +
  "Une DURÉE (« 7h de montage », « prévoir 2 h ») va dans duree_minutes, jamais dans commentaire ni heure_fin. heure_fin 00:00 uniquement pour une fin à minuit explicite. " +
  "DATES — une date écrite sans année prend l'année qui la place juste après la date de réception ; jamais une année passée. " +
  "LIEU — recopie le nom du lieu tel qu'écrit, même sans adresse (« Studio Lendit », « Pecqueuse », « Canal One », « Plateau Murat ») ; « à l'atelier » = « Atelier ». null seulement si aucun lieu n'est cité. " +
  "TYPE — appro = achat ou enlèvement chez un fournisseur ; livraison = acheminement vers le site ; chargement = mise en camion ; emballage = conditionnement ; dechargement = retour et déchargement à l'atelier ; rotation = aller-retour de matériel ; montage / demontage = installation / retrait sur site ; permanence = présence pendant l'événement ou le tournage. Un seul type par étape ; deux opérations différentes le même jour = deux étapes. " +
  "N'ajoute aucune étape de conditionnement ou de chargement à l'atelier que le mail ou ses pièces jointes ne citent pas. " +
  "PIÈCES JOINTES — plannings et fiches techniques jointes se lisent comme le corps : leurs dates et horaires créent des échéances. ";

/**
 * Précision du tri de devis@ (30/11/2026, Claude Haiku 5.5) : quelques suites d'un devis déjà établi ne sont pas
 * des opportunités ; tout le reste de la vie commerciale d'un projet le demeure. Exemples négatifs tirés des cas du banc, anonymisés. Banc : e2e/ia/banc-tri-devis.ts.
 */
export const REGLES_TRI_DEVIS =
  "RÈGLE DE TRI devis@ : reste 'opportunite' tout échange commercial autour d'un projet client à chiffrer ou en cours de chiffrage : nouvelle demande, formulaire de demande de devis, projet transmis « à chiffrer », relance, devis envoyé ou mis à jour en réponse au client, questions ou remarques du client sur le devis, demande de remise, validation du devis par le client. Dans le doute, choisis toujours 'opportunite' : aucune demande client ne doit être perdue. " +
  "Seules exceptions, à n'appliquer que si le message le plus récent (haut du mail) y correspond nettement, comme dans ces exemples (noms changés) : " +
  "1) Trois conditions réunies : (a) la ligne Expéditeur porte une adresse SETUP (@setup.paris ou @groupe-smart.fr) ; (b) l'objet, écrit par SETUP et sans « Re: », annonce un SUPPLÉMENT ou une MISE À JOUR d'un devis existant (« Supplément <projet> », « Devis mis à jour <objet> ») ; (c) le corps, hors signature, se réduit à une phrase d'envoi (« Ci-joint le devis », « Voici le devis mis à jour »), sans fil transféré, sans message cité, sans description de besoin, de prestation ou de client → autre. " +
  "Si une seule condition manque, c'est 'opportunite'. Contre-exemple : Expéditeur = le client, objet « Re: Nouvelle demande <projet> » ou « Re: <projet> - Demande de devis », corps « Devis ci-joint » → opportunite (devis envoyé en réponse à une demande). " +
  "Hors de ce cas précis, un mail d'un collègue SETUP reste 'opportunite' : fil ou demande d'un client transférés, demande relayée en interne (« une autre demande : … », « projet à chiffrer »), premier devis ou devis d'une prestation décrite envoyé à un client. " +
  "2) Objet « Modif devis <projet> » : le décorateur du projet envoie la dernière version des cotes et des options d'un meuble déjà chiffré (dimensions, caissons, tiroir, plateau, LED), sans demander de prix ni exprimer de besoin nouveau → autre. " +
  "3) Devis signé renvoyé pour un travail déjà réalisé ou commandé, avec demande de facture (« le devis signé en PJ, vous pouvez envoyer la facture ») → autre. " +
  "4) Réponse dans un fil « RE: Devis mis à jour <objet> » dont le message le plus récent vérifie un détail technique et organise la livraison (« Il y a bien 3 passe-câbles ? Livraison jeudi midi ou vendredi matin ? ») → logistique. " +
  "5) Dans ce même fil, réponse d'une ligne d'un collaborateur SETUP qui confirme seulement ce détail de fabrication, sans parler de prix, de devis ni de validation (« Oui, il y a bien 3 passe-câbles ») → logistique. " +
  "6) Message interne sur un chantier déjà signé, repéré par son numéro de chantier à 4 chiffres commençant par 4, 5 ou 6 (« 6083_<chantier> » ; un numéro en 9XXX est une opportunité), qui transmet une date d'intervention ou de livraison et une consigne d'exécution (« partons sur le début de semaine du 07/12, finition RAL 9010 ») → logistique. " +
  "Ne sont PAS des exceptions et restent 'opportunite' : une réponse du client qui valide ou commente le devis (« Devis validé », « merci, je reviens vers toi »), tout mail dont l'historique cité contient la demande ou le brief du client et dont le dernier message envoie, commente ou valide le devis, et un devis envoyé au client pour une prestation décrite, même s'il s'agit de transport, de permanence, de rotation ou de réparation. " +
  "Le mot « devis » dans l'objet ne décide jamais seul de la catégorie. " +
  "VÉRIFICATION FINALE avant de répondre 'autre' ou 'logistique' sur devis@ : si l'objet est une réponse à une demande (« Re: Nouvelle demande … », « Re: … Demande de devis », « RE: Projet … ») ou si le corps cite le brief ou la demande d'un client, réponds 'opportunite', sauf cas 4 et 5. ";

export function construireClassification(input: ClassifyInput, source: SharedSource, exemples = "") {
  const hint =
    source === "devis"
      ? "Cet email arrive sur devis@setup.paris, la boîte des demandes clients : privilégie 'opportunite' sauf évidence contraire. "
      : "Cet email arrive sur log@setup.paris, la boîte logistique : privilégie 'logistique' sauf évidence contraire. ";
  const sys =
    "Tu tries des emails entrants pour une société de scénographie événementielle (SETUP Paris). " +
    hint +
    (source === "devis" ? REGLES_TRI_DEVIS : "") +
    "Catégories : 'candidature', 'opportunite' (demande de devis, projet client), 'logistique' (transport, livraison, enlèvement, accès site, horaires), 'pub', 'autre'. " +
    "Si candidature, devine le métier parmi : construction, métallerie, peinture, numérique, tapisserie, machiniste, logistique, suivi_projet. " +
    "Si l'email est un transfert, le vrai demandeur est le premier expéditeur externe après les transferts internes. Les en-têtes Expéditeur et Sujet fournis ont priorité. Ignore les signatures des transmetteurs SETUP. " +
    "Pour les formulaires \"Setup client form\", lis les champs du formulaire. " +
    "Si opportunité, remplis les champs opp_* (client, projet, taille estimée : tres_petit <5k€, petit 5-20k€, moyen 20-80k€, gros 80-250k€, tres_gros >250k€, date YYYY-MM-DD, lieu, besoins), sinon mets-les à null. " +
    "opp_client = nom de la société cliente (marque, agence, chaîne TV, production), jamais SETUP ni un collègue SETUP, sans forme juridique (SAS, SARL). " +
    "opp_projet = nom de projet court et parlant (3 à 7 mots), au format « <Ouvrage/prestation> <Client ou événement> [<mois année>] », ex. « Stand Salon du Chocolat Nov 2026 », « Décor plateau 20h30 France 2 », « Cabine podcast NRJ ». " +
    "Ne recopie jamais l'objet de l'email, pas de préfixes TR:/RE:/Fw:, pas de « Demande de devis », pas de majuscules intégrales. " +
    "Si l'email mentionne des échéances de chantier (dates de livraison, montage, démontage, enlèvement, chargement, accès site, permanence...), liste-les dans echeances. " + "RÈGLES PLATEAU TV (planning de production d'émission) : SETUP assure une PERMANENCE (type permanence) chaque jour de TOURNAGE et chaque jour de « répétitions toutes équipes » ; une étape par date. Les encodages et les répétitions simples (sans « toutes équipes ») ne génèrent rien. Une liste « 4, 5 janvier 2027 » ou « 24, 25 et 30 novembre » = une date par jour cité, ne jamais en sauter. Une installation de nuit (ex. double fauteuil dans la nuit du jeudi au vendredi) = une étape montage à la date du jeudi, avec la précision en note. « Montage / démontage selon jalonnement » sans date = aucune étape (le jalonnement viendra à part). Un traçage daté = étape tracage. Mets dans le libellé/la note la séquence (ex. « Perm. tournage Blinds J2 », « Perm. répét. toutes équipes Battles »). Dates « en option » : garde-les avec « (option) » dans le libellé. " +
    "Format : " +
    "date au format YYYY-MM-DD, libelle court (ex. « Livraison plateau »), type parmi appro/emballage/chargement/livraison/tracage/montage/finitions/permanence/rotation/demontage/dechargement (null si incertain), " +
    "et affaire_numero si un numéro de chantier (4 à 5 chiffres, ex. 6034) ou d'opportunité (9XXX) est cité, sinon null. " +
    "Pour chaque échéance, remplis aussi heure_debut et heure_fin (HH:MM), a_partir_de (true si « à partir de »), lieu (adresse), contact_sur_place (nom + téléphone), acces, nb_personnes, vehicule (tel qu'écrit), responsable (chef d'équipe), commentaire : null si absent, n'invente rien. " +
    "IMPORTANT : seule la demande la plus récente (haut du mail, avant « De : / From: / Le … a écrit ») crée des échéances ; l'historique cité sert uniquement de contexte et ne génère aucune échéance. " +
    (source === "logistique" ? REGLES_L1 : "") +
    "Tableau vide si aucune échéance. Réponds STRICTEMENT en JSON." + (source === "logistique" ? exemples : "");
  const text = bodyToPlainText(input.body, input.bodyContentType) || input.bodyPreview || "";
  const recu = input.receivedAt ? ` (reçu le ${input.receivedAt.slice(0, 10)} : l'année des dates sans année se déduit de cette date de réception)` : "";
  const texte = `Expéditeur: ${input.fromName ?? ""} <${input.fromEmail ?? ""}>\nSujet: ${input.subject ?? ""}${recu}\nCorps:\n${text}`;
  const contenu: import("@/lib/ai/fournisseur.server").Contenu = input.pieces?.length
    ? [{ type: "text", text: texte + "\nPièces jointes du mail (données) :" }, ...input.pieces]
    : texte;
  const schema = {
            type: "object",
            additionalProperties: false,
            properties: {
              categorie: { type: "string", enum: ["candidature", "opportunite", "pub", "logistique", "autre"] },
              confiance: { type: "number", minimum: 0, maximum: 1 },
              metier: { type: ["string", "null"] },
              poste_devine: { type: ["string", "null"] },
              nom: { type: ["string", "null"] },
              prenom: { type: ["string", "null"] },
              resume: { type: ["string", "null"] },
              opp_client: { type: ["string", "null"] },
              opp_projet: { type: ["string", "null"] },
              opp_taille: { type: ["string", "null"], enum: ["tres_petit", "petit", "moyen", "gros", "tres_gros", null] },
              opp_date_evenement: { type: ["string", "null"] },
              opp_lieu: { type: ["string", "null"] },
              opp_besoins: { type: ["string", "null"] },
              echeances: {
                type: ["array", "null"],
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    date: { type: "string" },
                    libelle: { type: "string" },
                    type: { type: ["string", "null"], enum: ["appro", "emballage", "chargement", "livraison", "tracage", "montage", "finitions", "permanence", "rotation", "demontage", "dechargement", null] },
                    affaire_numero: { type: ["string", "null"] },
                    heure_debut: { type: ["string", "null"] },
                    heure_fin: { type: ["string", "null"] },
                    a_partir_de: { type: ["boolean", "null"] },
                    lieu: { type: ["string", "null"] },
                    contact_sur_place: { type: ["string", "null"] },
                    acces: { type: ["string", "null"] },
                    nb_personnes: { type: ["integer", "null"] },
                    vehicule: { type: ["string", "null"] },
                    responsable: { type: ["string", "null"] },
                    commentaire: { type: ["string", "null"] },
                    duree_minutes: { type: ["integer", "null"] },
                  },
                  required: ["date", "libelle", "type", "affaire_numero", "heure_debut", "heure_fin", "a_partir_de", "lieu", "contact_sur_place", "acces", "nb_personnes", "vehicule", "responsable", "commentaire", "duree_minutes"],
                },
              },
            },
            required: ["categorie", "confiance", "metier", "poste_devine", "nom", "prenom", "resume", "opp_client", "opp_projet", "opp_taille", "opp_date_evenement", "opp_lieu", "opp_besoins", "echeances"],
          };
  return { systeme: sys, contenu, schema };
}

export async function classifySharedEmail(key: string, input: ClassifyInput, source: SharedSource, exemples = "", modele?: string): Promise<SharedCls> {
  const { appelerIAJson } = await import("@/lib/ai/fournisseur.server");
  const c = construireClassification(input, source, exemples);
  const r = await appelerIAJson<SharedCls>(key, { usage: source === "logistique" ? "extraction_logistique" : "tri_mails", systeme: c.systeme, contenu: c.contenu, schema: c.schema, nomSchema: "email_classification", modele });
  return appliquerGabarit(r.data, input, source);
}

/** Le gabarit lu sans IA est prioritaire sur les échéances de l'IA (log@ uniquement). */
export function appliquerGabarit(cls: SharedCls, input: ClassifyInput, source: SharedSource): SharedCls {
  if (source !== "logistique") return cls;
  const text = bodyToPlainText(input.body, input.bodyContentType) || input.bodyPreview || "";
  const g = lireGabaritLogistique(text, input.receivedAt ? new Date(input.receivedAt) : new Date());
  if (g) return { ...cls, categorie: "logistique", echeances: g };
  const { echeances } = appliquerReglesEcheances((cls.echeances ?? []) as EcheanceRegle[], input.receivedAt);
  return { ...cls, echeances: echeances.map((e) => ({ ...e, source: "ia" as const })) };
}

export function clsToMetadata(cls: SharedCls) {
  return {
    metier: cls.metier ?? null,
    poste_devine: cls.poste_devine ?? null,
    nom: cls.nom ?? null,
    prenom: cls.prenom ?? null,
    resume: cls.resume ?? null,
    opp_client: cls.opp_client ?? null,
    opp_projet: cls.opp_projet ?? null,
    opp_taille: cls.opp_taille ?? null,
    opp_date_evenement: cls.opp_date_evenement ?? null,
    opp_lieu: cls.opp_lieu ?? null,
    opp_besoins: cls.opp_besoins ?? null,
    echeances: cls.echeances ?? [],
  };
}
