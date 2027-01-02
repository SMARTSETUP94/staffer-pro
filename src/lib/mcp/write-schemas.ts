import { MCP_TYPOLOGIES } from "./typologie";
import { z } from "zod";
import { dateSchema, pageSchema } from "./schemas";
import { ETAPE_TYPES } from "@/lib/logistique/etapes";

export const PROJET_ROLES_MCP = ["charge_affaires", "concepteur", "responsable_projet", "chef_constructeur", "chef_finition", "chef_montage", "chef_demontage"] as const;
const text = z.string().trim().min(1).max(255);
const note = z.string().trim().min(1).max(2000);
const uuid = z.string().uuid();
const nullableDate = dateSchema.nullable().optional();
const nullableText = z.string().max(5000).nullable().optional();
const typologie = z.enum(MCP_TYPOLOGIES);
export const confirmationSchema = { confirmation_id: uuid.optional().describe("Omettre pour obtenir l’aperçu ; renvoyer les mêmes arguments avec cet identifiant après accord humain, sous 10 minutes.") };
export const affaireReference = { affaire_id: uuid.optional(), code: z.string().regex(/^\d{4,5}$/).optional() };
export const chantierPatch = z.object({
  date_montage: nullableDate, date_demontage: nullableDate, lieu: nullableText,
  contact_site_nom: nullableText, contact_site_tel: z.string().max(80).nullable().optional(),
  chef_projet_id: uuid.nullable().optional(), charge_affaires_id: uuid.nullable().optional(), dessinateur_id: uuid.nullable().optional(),
  statut: z.enum(["prospect", "en_cours", "termine", "annule"]).optional(),
  montage_nb_techniciens: z.number().int().min(0).max(32767).nullable().optional(), montage_travail_nuit: z.boolean().optional(),
  montage_nb_semi: z.number().int().min(0).max(32767).nullable().optional(), montage_nb_20m3: z.number().int().min(0).max(32767).nullable().optional(),
  montage_nature_prestation: nullableText, montage_notes: nullableText, notes: nullableText,
}).strict().refine(p => Object.keys(p).length > 0, "Modification vide");
export const opportunitePatch = z.object({
  intitule: text.optional(), description: nullableText, lieu: nullableText, date_montage: nullableDate, date_demontage: nullableDate,
  date_evenement: nullableDate, date_evenement_fin: nullableDate, date_pat: nullableDate, date_visite_technique: nullableDate, typologie_future: typologie.nullable().optional(),
  ca_estime_ht: z.number().nonnegative().nullable().optional(), charge_affaires_id: uuid.nullable().optional(),
  statut: z.enum(["presque_gagne", "a_l_etude", "en_attente", "perdu"]).optional().describe("perdu = clôture en perdu, uniquement sur demande explicite de l'utilisateur dans la conversation, avec motif obligatoire et mode « conversation » ; refusé si un devis est signé ; les devis encore ouverts passent en Refusé. gagné n'est jamais modifiable ici. presque_gagne = accord de principe du client, budget validé oralement, en attente du bon de commande ou de la signature. a_l_etude = étude/repérage en cours, un concepteur-dessinateur doit être affecté (penser à date_visite_technique)."), motif: note.optional(),
  prochaine_action: note.optional(), echeance: nullableDate, jalon: z.enum(["qualification", "devis_envoye", "negociation"]).optional(),
}).strict().refine(p => Object.keys(p).length > 0, "Modification vide").refine(p => p.statut !== "en_attente" || Boolean(p.motif), "Motif obligatoire pour en attente")
  .refine(p => p.statut !== "perdu" || Boolean(p.motif), "Motif obligatoire pour clore en perdu")
  .refine(p => p.statut !== "perdu" || (p.motif ?? "").length <= 1900, "Motif de perte : 1900 caractères maximum")
  .refine(p => p.statut !== "perdu" || (p.prochaine_action === undefined && p.jalon === undefined && p.echeance == null), "Pas de prochaine action, d'échéance ni de jalon avec un passage en perdu");
const portable = z.string().trim().max(30);
/** « L'étape complète » (lot 2.36) : les mêmes champs que la fiche. Jamais un prix, un taux ni une heure vendue. */
export const etapeCompletSchema = z.object({
  chauffeur_employe_id: uuid.nullable().optional(), transporteur: z.string().max(120).nullable().optional(), chauffeur_nom: z.string().max(120).nullable().optional(), chauffeur_portable: portable.nullable().optional(),
  contact_id: uuid.nullable().optional(), contact_nouveau: z.object({ nom: z.string().trim().min(1).max(120), portable: portable.optional(), role: z.string().max(80).optional() }).strict().optional(),
  ouvre_a: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional().describe("« Nous ouvre à »."),
  stationnement: z.enum(["rien", "demande", "accorde", "refuse"]).nullable().optional(), demande_le: nullableDate, accorde_du: nullableDate, accorde_au: nullableDate,
  stationnement_numero: z.string().max(80).nullable().optional(), stationnement_document_id: uuid.nullable().optional(), contraintes: z.string().max(300).nullable().optional(),
  a_rendre_ajouter: z.array(z.object({ quoi: z.string().trim().min(2).max(160), a_qui: z.string().max(120).optional(), avant: dateSchema }).strict()).max(20).optional(),
  a_rendre_rendu: z.array(z.object({ id: uuid, rendu_le: dateSchema.nullable() }).strict()).max(20).optional(), a_rendre_retirer: z.array(uuid).max(20).optional(),
  voyage_ajouter: z.array(z.object({ genre: z.enum(["hotel", "train", "repas"]), reserve: z.boolean().optional(), par: z.string().max(80).optional(), lieu: z.string().max(160).optional(), adresse: z.string().max(240).optional(), numero: z.string().max(80).optional(), document_id: uuid.optional() }).strict()).max(10).optional(),
  voyage_modifier: z.array(z.object({ id: uuid, genre: z.enum(["hotel", "train", "repas"]), reserve: z.boolean(), par: z.string().max(80).optional(), lieu: z.string().max(160).optional(), adresse: z.string().max(240).optional(), numero: z.string().max(80).optional(), document_id: uuid.optional() }).strict()).max(10).optional(),
  voyage_retirer: z.array(uuid).max(20).optional(),
}).strict().refine(p => Object.keys(p).length > 0, "Modification vide").describe("Chauffeur, contact sur place, stationnement, choses à rendre et voyage de l'étape. voyage_modifier remplace toute la réservation.");
export const etapePatchShape = {
  type: z.enum(ETAPE_TYPES).optional(), sens: z.enum(["aller", "retour"]).nullable().optional(),
  date_debut: dateSchema.optional(), date_fin: nullableDate, heure_debut: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(), heure_fin: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  horaire_libre: nullableText, lieu_libre: nullableText, nb_personnes: z.number().int().min(0).max(32767).nullable().optional(),
  responsable: z.string().max(255).nullable().optional(), vehicule_id: uuid.nullable().optional(), immatriculation_libre: nullableText,
  acces: nullableText, note: nullableText, commentaire_equipe: nullableText,
  statut: z.enum(["propose", "valide", "fait"]).optional(),
  complet: etapeCompletSchema.optional(),
};
export const writeSchemas = {
  creer_opportunite: {
    client_id: uuid.optional(), client_nom: text.optional(), creer_client: z.boolean().default(false).describe("Autoriser explicitement la création du client inconnu dans l’aperçu avant confirmation."),
    intitule: text, description: z.string().max(5000).optional(), lieu: text.optional(), date_evenement: dateSchema.optional(), date_montage: dateSchema.optional(), date_demontage: dateSchema.optional(), typologie_future: typologie.optional(), ca_estime_ht: z.number().nonnegative().optional(), charge_affaires_id: uuid.optional(),
    contact: z.object({ nom: text, email: z.string().email().optional(), telephone: z.string().max(80).optional() }).strict().optional(),
    source: z.object({ boite: text, message_id: text, sujet: text.optional() }).strict().optional(),
    email_ids: z.array(uuid).min(1).max(20).optional().describe("Demandes devis en attente à rattacher à l’opportunité créée (mêmes règles que traiter_demande)."), cle_externe: z.string().min(1).max(255).optional(), ...confirmationSchema,
  },
  ajouter_action_opportunite: { ...affaireReference, type: z.enum(["email_envoye", "email_recu", "rdv_planifie", "rdv_realise", "relance_tel", "relance_email", "relance_autre", "note_interne", "devis_envoye", "echantillon_presente", "autre"]), note, echeance: dateSchema.optional(), ...confirmationSchema },
  mettre_a_jour_opportunite: { ...affaireReference, champs: opportunitePatch, mode: z.enum(["conversation", "autonomie"]).optional().describe("Obligatoire pour statut perdu : « conversation » = l'utilisateur vient de désigner explicitement cette opportunité dans la conversation. « autonomie » (tâche planifiée, consigne donnée à l'avance) est refusé pour perdu."), ...confirmationSchema },
  modifier_chantier: { affaire_id: uuid.optional(), numero: z.string().regex(/^\d{4,5}$/).optional(), champs: chantierPatch, ...confirmationSchema },
  ajouter_note_chantier: { affaire_id: uuid, texte: z.string().trim().min(1).max(5000), ...confirmationSchema },
  creer_etape_logistique: {
    affaire_id: uuid, type: z.enum(ETAPE_TYPES), debut: dateSchema, fin: dateSchema.optional(),
    horaires: z.object({ debut: z.string().regex(/^\d{2}:\d{2}$/).optional(), fin: z.string().regex(/^\d{2}:\d{2}$/).optional(), details: z.string().max(1000).optional() }).strict().optional(),
    vehicule_id: uuid.optional(), location_transporteur: text.optional(), responsable_id: uuid.optional(), responsable: text.optional(), commentaire: note.optional(), lieu: text.optional(), cle_externe: z.string().min(1).max(255).optional(), ...confirmationSchema,
  },
  modifier_etape_logistique: { etape_id: uuid, champs: z.object(etapePatchShape).strict().refine(p => Object.keys(p).length > 0, "Modification vide"), ...confirmationSchema },
  deplacer_etape_logistique: { etape_id: uuid, nouveau_debut: dateSchema, nouvelle_fin: dateSchema.optional(), ...confirmationSchema },
  annuler_etape_logistique: { etape_id: uuid, motif: note, ...confirmationSchema },
  traiter_demande: {
    email_ids: z.array(uuid).min(1).max(20).describe("Demandes de la boîte devis en attente (1 à 20)."),
    action: z.enum(["rattacher", "ecarter"]),
    opportunite_id: uuid.optional().describe("Obligatoire pour rattacher ; interdit pour écarter."),
    motif: z.string().trim().min(1).max(500).optional().describe("Obligatoire pour écarter (1 à 500 caractères) ; interdit pour rattacher."),
    inclure_fil: z.boolean().default(false).describe("Inclure les autres demandes devis en attente du même fil."),
    cle_externe: z.string().min(1).max(255).optional(), ...confirmationSchema,
  },
  affecter_role_projet: {
    affaire_id: uuid, role: z.enum(PROJET_ROLES_MCP), employe_id: uuid.nullable().describe("Employé (fiche employes). null retire le rôle."),
    date_debut: nullableDate, date_fin: nullableDate, cle_externe: z.string().min(1).max(255).optional(), ...confirmationSchema,
  },
} as const;
export const v2ReadSchemas = {
  rechercher_clients: { q: text, ...pageSchema },
  fiche_client: { client_id: uuid.optional(), affaire_id: uuid.optional(), ...pageSchema },
  planning_logistique: { du: dateSchema, au: dateSchema, type: z.enum(ETAPE_TYPES).optional(), affaire: uuid.optional(), vehicule: uuid.optional(), ...pageSchema },
  vehicules_disponibles: { du: dateSchema, au: dateSchema, ...pageSchema },
  lister_propositions_logistiques: { affaire_id: uuid.optional(), ...pageSchema },
  planning_pilotage: { du: dateSchema, au: dateSchema, role: z.enum(["concepteur", "responsable_projet"]).optional(), employe: uuid.optional(), ...pageSchema },
} as const;
export type WriteName = keyof typeof writeSchemas;
export type V2ReadName = keyof typeof v2ReadSchemas;