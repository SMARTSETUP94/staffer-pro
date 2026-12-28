import { estARelire, libelleStatut } from "@/lib/devis/statuts";
import { lireNumeroDevis } from "@/lib/devis/numero";
import { ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { compactResult, motifJournal, safeAuditArguments, type McpAppContext } from "./policy";
import { MAX_RESPONSE_BYTES } from "./config";
import { fonctionAbsente } from "./charge-affaires";
import { argumentsHash } from "./write-policy";
import { confirmationSchema } from "./write-schemas";
import { dateSchema } from "./schemas";
import { extrait, noteApres } from "@/lib/devis/note";
import { prixLignes } from "@/lib/devis/calcul";
import { epaisseursTriees, ligneDimensions } from "@/lib/devis/materiaux-dimensions";
import { causeJournal, controlerFichier, controlerOctets, detecterType, PHOTO_MAX_OCTETS, PHOTO_MIMES, sansSourceFichier, sha256, trop, type Mime } from "./fichiers";
export { controlerFichier, detecterType, PHOTO_MAX_OCTETS, PHOTO_MIMES };

/** Écritures devis autorisées pour Claude. Toute autre action devis reste dans l'application. */
/** Numérotation XXXX-YY-RN : rang du devis dans l'affaire et anciens numéros. Lecture tolérante tant que la base ne fournit pas la fonction. */
async function infosNumeros(db: { rpc: unknown }, ids: string[]): Promise<Map<string, { rang: number | null; anciens_numeros: string[] }>> {
  const out = new Map<string, { rang: number | null; anciens_numeros: string[] }>();
  if (!ids.length) return out;
  const r = await (db.rpc as any)("devis_numeros_infos", { _devis_ids: ids.slice(0, 1000) });
  if (r.error) return out;
  for (const i of (r.data ?? []) as any[]) out.set(i.devis_id, { rang: i.rang ?? null, anciens_numeros: i.anciens_numeros ?? [] });
  return out;
}
const champsNumero = (numero: string | null | undefined, i: { rang: number | null; anciens_numeros: string[] } | undefined) => {
  const lu = lireNumeroDevis(numero);
  return { rang: i?.rang ?? lu?.rang ?? null, ...(i?.anciens_numeros.length ? { ancien_numero: i.anciens_numeros[i.anciens_numeros.length - 1], anciens_numeros: i.anciens_numeros } : {}) };
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Identifiant du devis créé, où que la base le place dans sa réponse. */
function idDevisCree(out: Record<string, any> | null | undefined): string | null {
  for (const c of [out?.devis_id, out?.resultat?.devis_id, out?.result?.devis_id, out?.nouveau_devis_id, out?.resultat?.nouveau_devis_id]) if (typeof c === "string" && UUID_RE.test(c)) return c;
  return null;
}
export const DEVIS_WRITE_TOOLS = ["devis_creer_brouillon", "devis_remplir", "devis_modifier_entete", "devis_ajouter_photo", "devis_ajouter_photos", "devis_nouvelle_version", "devis_soumettre", "devis_enregistrer_transfert"] as const;
/** Nom vérifié par la base : l'envoi groupé passe par la même écriture que l'image seule (liste autorisée inchangée). */
export const DB_TOOL: Partial<Record<DevisWriteName, string>> = { devis_ajouter_photos: "devis_ajouter_photo" };
export type DevisWriteName = typeof DEVIS_WRITE_TOOLS[number];
export const DEVIS_READ_TOOLS = ["devis_lister", "devis_lire", "devis_referentiel", "materiaux_rechercher", "devis_charge_be", "devis_exporter_pdf", "devis_exporter_progbat", "devis_proposer_photos", "devis_note_version", "devis_controles", "devis_objets_rechercher"] as const;
export type DevisReadName = typeof DEVIS_READ_TOOLS[number];
export const DEVIS_READ_CAPS: Record<DevisReadName, string> = {
  devis_lister: "devis.view", devis_lire: "devis.view", devis_referentiel: "devis.rediger", materiaux_rechercher: "devis.rediger", devis_charge_be: "devis.view", devis_exporter_pdf: "devis.view", devis_exporter_progbat: "devis.view", devis_proposer_photos: "devis.rediger", devis_note_version: "devis.view", devis_controles: "devis.view", devis_objets_rechercher: "devis.rediger",
};
export const LOT_MAX = 300;

const uuid = z.string().uuid();
const PAR_UNITE = "true : la valeur saisie vaut pour une unité et est multipliée par la quantité de l'objet parent ; false (défaut) : valeur pour la ligne entière, quelle que soit la quantité de l'objet.";
const sourcesFichier = {
  fichier_base64: z.string().min(8).optional().describe("Petit fichier : contenu JPG, PNG ou PDF en base64 (préfixe data: et retours à la ligne acceptés). Envoyé une seule fois : à la confirmation, renvoyer fichier_ref."),
  url: z.string().url().max(2000).optional().describe("Lien https récupéré par le serveur : partage OneDrive / SharePoint, staffing.setup.paris ou stockage de l'application."),
  onedrive_chemin: z.string().min(1).max(400).optional().describe("Chemin relatif sous Staffing/ dans le OneDrive de smart@setup.paris, ex. 9539/02_entree.jpg."),
  onedrive_item_id: z.string().min(5).max(200).optional().describe("Identifiant OneDrive d'un fichier rangé sous Staffing/ (drive de smart@setup.paris)."),
  fichier_ref: z.string().regex(/^[0-9a-f]{64}$/).optional().describe("Empreinte renvoyée par l'aperçu : remplace le fichier à la confirmation (valable 10 minutes)."),
  mime: z.enum(["image/jpeg", "image/png", "application/pdf"]).optional().describe("Facultatif : détecté d'après le contenu."),
};
const num = z.number().finite();
const mode = z.enum(["autonomie", "conversation"]).describe("autonomie = tâche planifiée ou initiative de Claude : refusé si un humain a repris le brouillon. conversation = l'utilisateur demande explicitement dans la conversation de compléter ce devis.");
const EPAISSEUR_ATTENDUE = "Épaisseur attendue en mm. Obligatoire quand le produit existe en plusieurs épaisseurs (epaisseurs_disponibles_mm de materiaux_rechercher) ; elle doit être celle de l'article choisi, sinon l'aperçu est refusé.";
const EPAISSEUR_SUPPOSEE = "true quand l'épaisseur est une hypothèse (ni le client ni l'utilisateur ne l'ont donnée) : la ligne porte « épaisseur à vérifier » dans l'éditeur et une phrase est ajoutée à la note.";
const heure = z.object({
  id: uuid.optional().describe("Ligne d'heures existante de cette ligne à mettre à jour (sinon : même poste + niveau déjà présent = mise à jour, pas de doublon)."),
  poste: z.string().min(1).max(40).optional().describe("Code poste : suivi_projet, plans_bem, construction, metallerie, peinture, cnc, laser, impression_uv, impressions_souples, tapisserie, montage, logistique."),
  niveau: z.string().max(40).optional().describe("standard ; pour montage : chef ou monteur."),
  heures: num.min(0).max(100000).describe("Heures pour UNE unité de l'objet si par_unite = true ; sinon heures totales de la ligne."), taux_vente: num.min(0).optional().describe("Omettre pour le taux de la grille."),
  montant_force: num.optional().describe("Montant exact de la ligne (taux affiché dérivé)."), par_unite: z.boolean().optional().describe(PAR_UNITE),
}).strict().refine(h => h.id || h.poste, "poste obligatoire (ou id d'une ligne d'heures existante)");
const materiau = z.object({
  materiau_id: uuid.optional().describe("Id catalogue (materiaux_rechercher). Sinon designation + prix_achat."),
  designation: z.string().max(255).optional(), fournisseur: z.string().max(255).optional(), ref: z.string().max(120).optional(), unite: z.string().max(40).optional(),
  quantite: num.min(0), prix_achat: num.min(0).optional(), coefficient: num.min(0).max(20).optional(),
  epaisseur_mm: num.positive().max(10000).optional().describe(EPAISSEUR_ATTENDUE),
  epaisseur_supposee: z.boolean().optional().describe(EPAISSEUR_SUPPOSEE),
}).strict().refine(m => m.materiau_id || m.designation, "materiau_id ou designation obligatoire")
  .refine(m => m.materiau_id || (m.epaisseur_mm === undefined && m.epaisseur_supposee === undefined), "epaisseur_mm et epaisseur_supposee ne s'emploient qu'avec materiau_id (pour une ligne hors catalogue, écrire l'épaisseur dans la désignation)");
const libre = z.object({
  categorie: z.enum(["achat", "sous_traitance", "location", "forfait"]).optional(), forfait_cle: z.string().max(60).optional(),
  designation: z.string().max(255).optional(), unite: z.string().max(40).optional(), quantite: num.optional(),
  prix_achat: num.optional(), prix_forfait: num.optional().describe("Prix de vente direct (négatif pour une régularisation)."),
  coefficient: num.min(0).max(20).optional(), par_unite: z.boolean().optional().describe(PAR_UNITE), heures_info: num.optional(), poste_info: z.string().max(40).optional(),
}).strict();
const element = z.object({
  ref: z.string().min(1).max(40).optional().describe("Référence locale pour rattacher des enfants via parent_ref."),
  parent_ref: z.string().min(1).max(40).optional(), parent_id: uuid.optional(),
  ligne_id: uuid.optional().describe("Ligne existante (ex. objet du modèle) à compléter, sans la recréer."),
  type: z.enum(["zone", "objet", "commentaire", "chapitre_suivi", "chapitre_pose", "chapitre_depose", "option"]).optional(),
  libelle: z.string().max(500).optional(), quantite: num.min(0).optional(), descriptif_client: z.string().max(5000).optional(),
  longueur_mm: num.optional(), largeur_mm: num.optional(), hauteur_mm: num.optional(), finition: z.string().max(255).optional(),
  texte: z.string().max(5000).optional(), interne: z.boolean().optional(), incluse: z.boolean().optional().describe("Option : incluse dans le total (défaut non)."),
  heures: z.array(heure).max(LOT_MAX).optional(), materiaux: z.array(materiau).max(LOT_MAX).optional(), libres: z.array(libre).max(LOT_MAX).optional(),
}).strict().refine(e => e.type || e.ligne_id, "type ou ligne_id obligatoire");
export const tailleLot = (lignes: z.infer<typeof element>[], ops = 0) => ops + lignes.reduce((n, e) => n + 1 + (e.heures?.length ?? 0) + (e.materiaux?.length ?? 0) + (e.libres?.length ?? 0), 0);

const champsLigne = z.object({
  libelle: z.string().max(500).optional(), quantite: num.min(0).optional(), descriptif_client: z.string().max(5000).nullable().optional(),
  longueur_mm: num.nullable().optional(), largeur_mm: num.nullable().optional(), hauteur_mm: num.nullable().optional(), finition: z.string().max(255).nullable().optional(),
  texte: z.string().max(5000).nullable().optional(), interne: z.boolean().optional(), incluse: z.boolean().optional().describe("Option incluse dans le total."),
}).strict();
const champsHeure = z.object({ heures: num.min(0).max(100000).optional(), niveau: z.string().max(40).optional(), taux_vente: num.min(0).optional(), montant_force: num.nullable().optional(), par_unite: z.boolean().optional() }).strict();
const champsMateriau = z.object({ quantite: num.min(0).optional(), coefficient: num.min(0).max(20).optional(), materiau_id: uuid.optional().describe("Autre référence catalogue : l'ancienne ligne part à la corbeille."),
  epaisseur_mm: num.positive().max(10000).optional().describe(EPAISSEUR_ATTENDUE + " Seulement avec materiau_id."), epaisseur_supposee: z.boolean().optional().describe(EPAISSEUR_SUPPOSEE),
}).strict().refine(c => c.materiau_id || (c.epaisseur_mm === undefined && c.epaisseur_supposee === undefined), "epaisseur_mm et epaisseur_supposee ne s'emploient qu'avec un changement de materiau_id");
const champsLibre = z.object({ quantite: num.optional(), prix_forfait: num.nullable().optional(), prix_achat: num.nullable().optional(), designation: z.string().max(255).optional(), coefficient: num.min(0).max(20).optional(), unite: z.string().max(40).optional(), heures_info: num.nullable().optional() }).strict();
const nonVide = (c: object) => Object.keys(c).length > 0;
const modification = z.discriminatedUnion("cible", [
  z.object({ cible: z.literal("ligne"), id: uuid, champs: champsLigne.refine(nonVide, "Modification vide") }).strict(),
  z.object({ cible: z.literal("heure"), id: uuid, champs: champsHeure.refine(nonVide, "Modification vide") }).strict(),
  z.object({ cible: z.literal("materiau"), id: uuid, champs: champsMateriau.refine(nonVide, "Modification vide") }).strict(),
  z.object({ cible: z.literal("libre"), id: uuid, champs: champsLibre.refine(nonVide, "Modification vide") }).strict(),
]);
const suppression = z.object({ cible: z.enum(["ligne", "heure", "materiau", "libre"]), id: uuid }).strict();

export const devisSchemas = {
  devis_lister: { affaire_id: uuid.optional(), recherche: z.string().max(120).optional(), statuts: z.array(z.enum(["brouillon", "valide", "transfere", "signe", "refuse", "remplace"])).max(6).optional().describe("Valeurs enregistrées : brouillon, valide (affiché « Finalisé »), transfere (affiché « Envoyé »), signe, refuse, remplace. « À valider » n'existe plus."), limit: z.number().int().min(1).max(100).default(25), offset: z.number().int().min(0).default(0) },
  devis_lire: { devis_id: uuid,
    vue: z.enum(["resume", "complet"]).default("resume").describe("resume (défaut) : en-tête, totaux et arbre des lignes avec id, type, libellé, quantité, total et nombre d'heures / matériaux / lignes libres. complet : tout le détail (volumineux)."),
    ligne_ids: z.array(uuid).max(20).optional().describe("Détail complet (heures, matériaux, lignes libres, photos) de ces lignes seulement, en plus du résumé.") },
  devis_note_version: { devis_id: uuid, version_id: uuid.describe("Identifiant d'une version lue dans note_historique de devis_lire.") },
  devis_proposer_photos: { devis_id: uuid.describe("Devis dont les zones et objets reçoivent des propositions d'images de la boîte de l'affaire.") },
  devis_controles: { devis_id: uuid },
  devis_objets_rechercher: {
    q: z.string().trim().min(2).max(200).describe("Mots décrivant l'objet cherché (ex. « comptoir d'accueil courbe »). Chaque mot compte séparément."),
    longueur_mm: num.positive().optional().describe("Cotes souhaitées en mm (longueur, largeur, hauteur) : elles classent les objets de taille proche en premier, sans écarter les autres."),
    largeur_mm: num.positive().optional(), hauteur_mm: num.positive().optional(),
    limit: z.number().int().min(1).max(40).default(20),
  },
  devis_referentiel: {},
  materiaux_rechercher: { q: z.string().min(1).max(200), familles: z.array(z.string().max(80)).max(20).optional(), fournisseurs: z.array(uuid).max(20).optional(), epaisseur: num.min(0).optional(), recent_seulement: z.boolean().default(false), limit: z.number().int().min(1).max(50).default(20) },
  devis_charge_be: { affaire_ids: z.array(uuid).min(1).max(50) },
  devis_exporter_pdf: { devis_id: uuid, niveau: z.enum(["detaille", "synthetique"]).default("detaille").describe("detaille : prix par objet ; synthetique : total par zone et chapitre."),
    regenerer: z.boolean().default(false).describe("true : générer un nouveau PDF même si un export de la version en cours existe.") },
  devis_exporter_progbat: { devis_id: uuid.describe("Devis finalisé (ou déjà envoyé) par un humain dans Staffing, sans numéro ProGBat."),
    mode: z.enum(["autonomie", "conversation"]).describe("conversation obligatoire : transfert ProGBat uniquement en session avec l'utilisateur ; autonomie refusée.") },
  devis_creer_brouillon: { affaire_id: uuid, modele_id: z.union([uuid, z.literal("vierge")]).optional().describe("Omettre = modèle par défaut ; « vierge » = sans modèle."), cle_externe: z.string().min(1).max(255).optional(), note: z.string().max(8000).optional().describe("Hypothèses à confirmer, affichées en tête de l'éditeur."),
    type: z.enum(["principal", "avenant", "option", "lot"]).default("principal").describe("principal (défaut) : le devis de l'affaire, refusé si elle en a déjà un. avenant : complément à un devis signé. option : variante concurrente, une seule sera signée. lot : partie distincte. Un devis séparé reçoit un nouveau numéro et ses propres révisions."),
    devis_reference_id: uuid.optional().describe("Devis principal ou lot de la même affaire auquel le devis séparé se rattache. Obligatoire pour avenant et option, facultatif pour lot."),
    intitule: z.string().min(3).max(80).optional().describe("Intitulé court, obligatoire pour avenant, option et lot (ex. « Estrade supplémentaire »)."),
    reference_dans_groupe: z.boolean().optional().describe("Option seulement : true si le devis de référence fait lui-même partie du choix (il sortira si l'option est signée)."),
    mode, ...confirmationSchema },
  devis_remplir: { devis_id: uuid,
    lignes: z.array(element).max(LOT_MAX).refine(l => tailleLot(l) <= LOT_MAX, `${LOT_MAX} lignes maximum par appel (heures, matériaux et lignes libres comprises) : découper en plusieurs appels`).optional().describe("Ajouts ; avec ligne_id, complète la ligne existante (libellé, quantité, dimensions, descriptif appliqués)."),
    modifications: z.array(modification).max(LOT_MAX).optional().describe("Modifier des éléments existants du brouillon (id lus avec devis_lire)."),
    suppressions: z.array(suppression).max(LOT_MAX).optional().describe("Suppression logique (corbeille restaurable par un humain). Le devis entier ne se supprime pas."),
    cle_externe: z.string().min(1).max(255).optional(), mode, ...confirmationSchema },
  devis_modifier_entete: { devis_id: uuid, champs: z.object({
    client_id: uuid.nullable().optional(), contact_id: uuid.nullable().optional(), client_final_id: uuid.nullable().optional(), libelle: z.string().max(500).optional(),
    date_devis: dateSchema.optional(), date_validite: dateSchema.nullable().optional(), validite_jours: z.number().int().min(1).max(365).optional(),
    date_visite_technique: dateSchema.nullable().optional(), date_montage: dateSchema.nullable().optional(), date_evenement_debut: dateSchema.nullable().optional(), date_evenement_fin: dateSchema.nullable().optional(), date_demontage: dateSchema.nullable().optional(),
    remise: z.object({ mode: z.enum(["aucune", "montant", "pct", "net_cible"]), valeur: num.min(0).optional() }).strict().optional(),
    note: z.object({ mode: z.enum(["remplacer", "ajouter"]).describe("ajouter : en fin de note, après une ligne « — Mise à jour du JJ/MM/AAAA (Claude) — »."), texte: z.string().min(1).max(8000) }).strict().optional().describe("Note / hypothèses en tête de l'éditeur (8 000 caractères au maximum au total)."),
    note_mcp_coches: z.array(z.string().min(1).max(2000)).max(200).optional().describe("Points de la note marqués comme traités (texte exact du point)."),
    tva_pct: z.union([z.literal(20), z.literal(10), z.literal(5.5), z.literal(0)]).optional().describe("Taux de TVA de ce devis seulement ; 0 = non applicable (motif_tva obligatoire)."),
    motif_tva: z.enum(["hors_ue", "autoliquidation_ue", "autre"]).optional().describe("Avec tva_pct 0 : hors_ue (art. 259-1° du CGI), autoliquidation_ue (art. 283-2 du CGI) ou autre (motif_tva_texte obligatoire)."),
    motif_tva_texte: z.string().trim().min(1).max(500).optional().describe("Mention imprimée sur le PDF quand motif_tva = autre."),
  }).strict().refine(p => Object.keys(p).length > 0, "Modification vide"), mode, ...confirmationSchema },
  devis_ajouter_photo: { devis_id: uuid, ligne_id: uuid.describe("Objet du devis."),
    document_id: uuid.optional().describe("Image JPG/PNG de la boîte de documents de l'affaire du devis (voir documents_affaire) : copiée dans le devis."), ...sourcesFichier,
    legende: z.string().max(300).optional(), source: z.string().max(200).optional().describe("Origine : pièce jointe du mail de…, plan, référence…"), visible_client: z.boolean().default(false), mode, ...confirmationSchema },
  devis_ajouter_photos: { devis_id: uuid, photos: z.array(z.object({ ligne_id: uuid.describe("Objet du devis."), document_id: uuid.optional(), ...sourcesFichier,
      legende: z.string().max(300).optional(), source: z.string().max(200).optional(), visible_client: z.boolean().default(false) }).strict()).min(1).max(20).describe("1 à 20 images, une source chacune ; tout ou rien."),
    mode, ...confirmationSchema },
  devis_nouvelle_version: { devis_id: uuid.describe("Devis envoyé / validé à reprendre ; l'original n'est jamais modifié."), note: z.string().max(8000).optional(), mode, ...confirmationSchema },
  devis_enregistrer_transfert: { devis_id: uuid,
    numero_progbat: z.string().trim().toUpperCase().regex(/^(S\d{6}|D-\d{6}-\d{4})$/, "Numéro ProGBat : S + 6 chiffres (brouillon) ou D-AAAAMM-NNNN (finalisé)").describe("S003800 juste après l'import (brouillon ProGBat) ; D-AAAAMM-NNNN une fois le devis finalisé par un humain."),
    total_progbat: num.min(0).describe("Total net HT relu dans ProGBat, en euros."),
    motif: z.string().trim().min(1).max(1000).optional().describe("Obligatoire si le total ProGBat diffère du net HT Staffing au centime."),
    mode: z.enum(["autonomie", "conversation"]).describe("conversation obligatoire, avec l'accord explicite de l'utilisateur ; autonomie refusée."), ...confirmationSchema },
  devis_soumettre: { devis_id: uuid, note: z.string().max(8000).describe("Note d'hypothèses : ce qui reste à confirmer par le chargé d'affaires avant qu'il finalise."), mode, ...confirmationSchema },
} as const;

export function devisReadEnabled(context: McpAppContext, name: DevisReadName) {
  // Mêmes droits que la bibliothèque d'objets : rédaction ou paramètres des devis.
  if (name === "devis_objets_rechercher" && context.caps.has("devis.parametres")) return true;
  return context.caps.has(DEVIS_READ_CAPS[name]);
}
export function devisWriteEnabled(context: McpAppContext) {
  return context.canWrite === true && context.caps.has("api.mcp.write") && context.caps.has("devis.rediger") && context.writeScopes?.has("devis.rediger") === true;
}

async function flagDevis(context: McpAppContext) {
  const { data, error } = await context.db.rpc("is_feature_flag_enabled", { _flag_key: "devis_staffing_v1" });
  if (error || data !== true) throw new ToolError("Module devis non activé pour ce compte");
}
const COUTS_MATERIAUX = ["prix_achat_net", "prix_m2", "prix_ml"] as const;
export function sansCouts<T extends Record<string, unknown>>(row: T, couts: boolean): T {
  if (couts) return row;
  const copy: Record<string, unknown> = { ...row };
  for (const k of COUTS_MATERIAUX) delete copy[k];
  return copy as T;
}
const arrondi1 = (v: unknown) => v == null ? null : Math.round(Number(v) * 10) / 10;
const TOTAUX = ["total_ht", "options_ht", "remise", "net_ht", "tva_pct", "tva", "ttc", "heures_metier", "marge", "marge_pct", "cout_total", "decomposition", "couts_manquants"] as const;
export function resumeTotaux(calcul: unknown) {
  if (!calcul || typeof calcul !== "object") return null;
  const c = calcul as Record<string, unknown>;
  return { ...Object.fromEntries(TOTAUX.filter(k => k in c).map(k => [k, c[k] as never])), ...margeFiable(c) };
}
const CHAMPS_ENTETE = ["id", "numero", "version", "statut_redaction", "libelle", "date_devis", "date_validite", "validite_jours", "client_id", "contact_id", "client_final_id", "remise_mode", "remise_valeur", "motif_tva", "motif_tva_texte", "note_mcp", "note_mcp_coches", "cree_par_mcp", "modifie_par_humain_le", "updated_at", "numero_progbat"];
/** Vue résumée de devis_lire : en-tête, totaux, arbre des lignes ; détail complet seulement pour ligne_ids (coûts déjà masqués par le lecteur). */
export function resumeDevis(lu: Record<string, any>, ligneIds?: string[]) {
  const d = (lu.devis ?? {}) as Record<string, unknown>;
  const propres = (lu.calcul?.lignes ?? {}) as Record<string, number>;
  // total_ht d'une option = son prix (montant propre + objets) ; les autres lignes gardent leur montant propre.
  const prixOpt = prixLignes(((lu.lignes ?? []) as any[]).map(l => ({ id: l.id, parent_id: l.parent_id ?? null, type: l.type, option_incluse: l.option_incluse })), id => Number(propres[id] ?? 0));
  const totaux = Object.fromEntries(((lu.lignes ?? []) as any[]).map(l => [l.id, l.type === "option" ? prixOpt[l.id] : propres[l.id]]).filter(([, v]) => v != null)) as Record<string, number>;
  const compte = (rows: any[] | undefined) => (rows ?? []).reduce((m: Record<string, number>, r) => (m[r.ligne_id] = (m[r.ligne_id] ?? 0) + 1, m), {});
  const nh = compte(lu.heures), nm = compte(lu.materiaux), nl = compte(lu.libres), np = compte(lu.photos);
  const lignes = ((lu.lignes ?? []) as any[]).map(l => ({ id: l.id, parent_id: l.parent_id ?? null, type: l.type, libelle: l.libelle ?? (l.texte ? String(l.texte).slice(0, 80) : null), quantite: l.quantite ?? null,
    total_ht: totaux[l.id] ?? null, ...(l.type === "option" ? { incluse: l.option_incluse === true } : {}), ...(l.interne ? { interne: true } : {}),
    nb_heures: nh[l.id] ?? 0, nb_materiaux: nm[l.id] ?? 0, nb_libres: nl[l.id] ?? 0, nb_photos: np[l.id] ?? 0 }));
  const ids = new Set(ligneIds ?? []);
  const pour = (rows: any[] | undefined) => (rows ?? []).filter(r => ids.has(r.ligne_id));
  return {
    entete: Object.fromEntries(CHAMPS_ENTETE.filter(k => k in d).map(k => [k, d[k] as never])),
    affaire: lu.affaire ?? null, client: lu.client ? { id: lu.client.id, nom: lu.client.nom } : null, contact: lu.contact ? { id: lu.contact.id, nom: lu.contact.nom, prenom: lu.contact.prenom, email: lu.contact.email } : null,
    totaux: lu.calcul ? resumeTotaux(lu.calcul) : null, droits: lu.droits ?? null, nb_corbeille: (lu.corbeille_elements ?? []).length + (lu.corbeille ?? []).length,
    lignes,
    ...(ids.size ? { detail: { lignes: ((lu.lignes ?? []) as any[]).filter(l => ids.has(l.id)), heures: pour(lu.heures), materiaux: pour(lu.materiaux), libres: pour(lu.libres), photos: pour(lu.photos) } } : {}),
  };
}
/** Marge fiable seulement si aucun coût de revient ne manque (aucun coût n'est inventé). */
export function margeFiable(c: Record<string, unknown>) {
  if (!Array.isArray(c.couts_manquants)) return {};
  const m = c.couts_manquants as { libelle?: string; heures?: number | null }[];
  return m.length === 0 ? { marge_fiable: true } : {
    marge_fiable: false,
    alerte_marge: "marge incomplète : coûts manquants sur " + m.map(x => x.heures != null ? `${String(x.libelle ?? "?").toLowerCase()} (${x.heures} h)` : String(x.libelle ?? "?").toLowerCase()).join(", "),
  };
}

export const OBJETS_PAS_PRETS = "La recherche dans les objets chiffrés attend une mise à jour de la base (proposée, pas encore approuvée).";
const CONSIGNE_OBJETS = "Heures pour un exemplaire, par code de poste ; matières telles qu'écrites sur la ligne (quantités pour un exemplaire). Une option ne porte que ses propres heures et matières : ses objets apparaissent à part. Aucun montant.";
/** La réponse reste sous la limite du connecteur : les résultats les moins bien classés sont retirés en premier, et signalés. */
export function ajusterTaille(rows: unknown[], max = MAX_RESPONSE_BYTES - 2000) {
  const poids = (r: unknown) => new TextEncoder().encode(JSON.stringify(r)).byteLength + 1;
  let total = 0, n = 0;
  while (n < rows.length && total + poids(rows[n]) <= max) total += poids(rows[n++]);
  return { rows: rows.slice(0, n), consigne: CONSIGNE_OBJETS,
    ...(n < rows.length ? { tronque: true, retires: rows.length - n, conseil: "Réponse trop longue : préciser la recherche ou réduire limit." } : {}) };
}

export async function readDevis(context: McpAppContext, name: DevisReadName, args: Record<string, any>) {
  const start = Date.now(); let count = 0, status = "ok", result, motif: string | undefined;
  try {
    if (!devisReadEnabled(context, name)) { status = "refuse"; throw new ToolError("Droit métier insuffisant"); }
    await flagDevis(context);
    const couts = context.caps.has("devis.couts");
    let data: Record<string, unknown>;
    if (name === "devis_lister") {
      let rows: any[];
      if (args.affaire_id) {
        const r = await context.db.rpc("devis_lister", { _affaire_id: args.affaire_id });
        if (r.error) throw new ToolError("Liste des devis indisponible");
        rows = (r.data ?? []) as any[];
        const nets = await Promise.all(rows.map(d => context.db.rpc("devis_calculer", { _devis_id: d.id })));
        rows = rows.map((d, i) => ({ ...d, net_ht: (nets[i].data as any)?.net_ht ?? null }));
      } else {
        const r = await context.db.rpc("devis_lister_global", { _recherche: args.recherche ?? null, _statuts: args.statuts ?? null, _charge_affaires_id: null, _limit: args.limit ?? 25, _offset: args.offset ?? 0 });
        if (r.error) throw new ToolError("Liste des devis indisponible");
        rows = (r.data ?? []) as any[];
      }
      const ids = rows.map(d => d.id);
      const extra = ids.length ? await context.db.from("devis").select("id,affaire_id,date_envoi,cree_par_mcp,modifie_par_humain_le,numero_progbat,pennylane_numero").in("id", ids) : { data: [], error: null };
      if (extra.error) throw new ToolError("Liste des devis indisponible");
      // Mention « À relire » : colonne livrée avec la migration des statuts ; lecture tolérante tant qu'elle est absente.
      const relire = ids.length ? await (context.db.from("devis") as any).select("id,a_relire_le").in("id", ids).not("a_relire_le", "is", null) : { data: [], error: null };
      const aRelire = new Set<string>(relire.error ? [] : (relire.data ?? []).map((e: any) => e.id as string));
      const byId = new Map((extra.data ?? []).map((e: any) => [e.id, { ...e, a_relire: estARelire({ cree_par_mcp: e.cree_par_mcp, statut_redaction: rows.find(d => d.id === e.id)?.statut_redaction, a_relire_le: aRelire.has(e.id) ? "oui" : null }) }]));
      const affaireIds = [...new Set((extra.data ?? []).flatMap(e => e.affaire_id ? [e.affaire_id] : []))];
      const retenus = affaireIds.length ? await context.db.rpc("devis_retenu_pipeline", { _affaire_ids: affaireIds }) : { data: [], error: null };
      if (retenus.error) throw new ToolError("Version retenue indisponible");
      const retainedIds = new Set((retenus.data ?? []).map((d: { devis_id: string }) => d.devis_id));
      const active = affaireIds.length ? await context.db.from("affaires").select("id").in("id", affaireIds).eq("phase", "opportunite").is("archived_at", null).in("statut_opportunite", ["a_faire", "envoye", "a_l_etude", "presque_gagne"]) : { data: [], error: null };
      if (active.error) throw new ToolError("Pipeline indisponible");
      const activeIds = new Set((active.data ?? []).map(a => a.id));
      // Devis séparés : type, intitulé et référence ; lecture tolérante tant que la base ne fournit pas la fonction.
      const fam = ids.length ? await (context.db.rpc as any)("devis_familles_infos", { _devis_ids: ids }) : { data: [], error: null };
      const famById = new Map<string, any>(fam.error ? [] : ((fam.data ?? []) as any[]).map((f) => [f.devis_id, f]));
      const separe = (id: string) => { const f = famById.get(id); return f ? { type: f.type, intitule: f.intitule, reference_numero: f.reference_numero, revision: f.revision, non_retenue: f.non_retenue } : {}; };
      const nums = await infosNumeros(context.db, ids);
      data = { rows: rows.map(d => ({ ...d, ...(byId.get(d.id) ?? {}), ...separe(d.id), ...champsNumero(d.numero, nums.get(d.id)), statut_libelle: famById.get(d.id)?.non_retenue ? "Non retenue" : libelleStatut(d.statut_redaction), retenu_pipeline: retainedIds.has(d.id) && activeIds.has(byId.get(d.id)?.affaire_id) })) };
    } else if (name === "devis_lire") {
      const r = await context.db.rpc("devis_lire", { _devis_id: args.devis_id });
      if (r.error || !r.data) throw new ToolError("Devis introuvable ou accès refusé");
      const meta = await context.db.from("devis").select("cree_par_mcp,modifie_par_humain_le,note_mcp,cle_externe").eq("id", args.devis_id).maybeSingle();
      const lu = r.data as Record<string, any>;
      if (lu.calcul && typeof lu.calcul === "object") lu.calcul = { ...lu.calcul, ...margeFiable(lu.calcul) };
      const hist = await context.db.from("devis_textes_historique").select("id,source,auteur_id,cree_le,apres").eq("devis_id", args.devis_id).eq("cible", "note").order("cree_le", { ascending: false }).limit(5);
      const note_historique = (hist.data ?? []).map((h: any) => ({ version_id: h.id as string, source: h.source === "mcp" ? "Claude (MCP)" : h.source as string, auteur_id: h.auteur_id as string | null, date: h.cree_le as string, extrait: extrait(h.apres) }));
      const corps = args.vue === "complet" ? { devis: lu as never } : { ...(resumeDevis(lu as Record<string, any>, args.ligne_ids) as unknown as Record<string, never>), vue: "resume", consigne_vue: "Résumé : détail d'objets avec ligne_ids (20 maximum), devis entier avec vue = complet." };
      const ca = await context.db.rpc("devis_charge_affaires_actuel", { _devis_id: args.devis_id });
      const caRow = (ca.data as { prenom: string | null; nom: string | null }[] | null)?.[0];
      const charge_affaires = caRow ? [caRow.prenom, caRow.nom].filter(Boolean).join(" ") || null : null;
      const famLu = await (context.db.rpc as any)("devis_familles_infos", { _devis_ids: [args.devis_id] });
      const f0 = famLu.error ? null : ((famLu.data ?? []) as any[])[0] ?? null;
      const famille = f0 ? { type: f0.type, intitule: f0.intitule, reference_numero: f0.reference_numero, revision: f0.revision, non_retenue: f0.non_retenue } : null;
      const numLu = (lu.devis?.numero ?? lu.numero ?? null) as string | null;
      const numerotation = { numero: numLu, ...champsNumero(numLu, (await infosNumeros(context.db, [args.devis_id])).get(args.devis_id)), revision: f0?.revision ?? lireNumeroDevis(numLu)?.revision ?? null };
      data = { rows: [1], ...corps, famille: famille as never, numerotation: numerotation as never, charge_affaires: charge_affaires as never, redaction_claude: (meta.data ?? null) as never, note_historique, note_historique_consigne: "Extraits seulement : texte complet d'une version avec devis_note_version." };
    } else if (name === "devis_controles") {
      const [ctl, lu, peut] = await Promise.all([
        context.db.rpc("devis_controles_lire", { _devis_id: args.devis_id }),
        context.db.rpc("devis_lire", { _devis_id: args.devis_id }),
        context.db.rpc("devis_peut_valider", { _devis_id: args.devis_id }),
      ]);
      if (ctl.error || !ctl.data || lu.error || !lu.data || peut.error) throw new ToolError("Devis introuvable ou accès refusé");
      const c = ctl.data as { points: Record<string, unknown>[]; bloquants: number; avertissements: number; empreinte: string };
      const points = c.points.map(p => ({ code: p.code, niveau: p.niveau, cible: p.cible, ligne_id: p.ligne_id ?? null, message: p.message }));
      data = { rows: points, devis_id: args.devis_id, points, bloquants: c.bloquants, avertissements: c.avertissements, empreinte: c.empreinte,
        statut_redaction: (lu.data as any).devis?.statut_redaction ?? null, peut_finaliser: peut.data === true };
    } else if (name === "devis_objets_rechercher") {
      const r = await (context.db.rpc as any)("devis_objets_rechercher", { _q: args.q, _longueur: args.longueur_mm ?? null, _largeur: args.largeur_mm ?? null, _hauteur: args.hauteur_mm ?? null, _limit: args.limit ?? 20 });
      if (r.error || !r.data) throw new ToolError(r.error && fonctionAbsente(r.error) ? OBJETS_PAS_PRETS : "Recherche dans les objets chiffrés indisponible");
      data = ajusterTaille((r.data as { rows: unknown[] }).rows ?? []);
    } else if (name === "devis_note_version") {
      const r = await context.db.from("devis_textes_historique").select("id,cible,source,cree_le,avant,apres").eq("id", args.version_id).eq("devis_id", args.devis_id).eq("cible", "note").maybeSingle();
      if (r.error || !r.data) throw new ToolError("Version introuvable ou accès refusé");
      const h = r.data as any;
      data = { rows: [1], version_id: h.id, source: h.source === "mcp" ? "Claude (MCP)" : h.source, date: h.cree_le, texte: h.apres, texte_precedent: h.avant };
    } else if (name === "devis_referentiel") {
      const [taux, params, modeles, defaut] = await Promise.all([
        context.db.rpc("devis_taux_lister"),
        context.db.from("v_devis_parametres_courants").select("*"),
        context.db.rpc("devis_modeles_lister", { _actifs_seulement: true }),
        context.db.rpc("devis_modele_defaut_id"),
      ]);
      if (taux.error || params.error || modeles.error || defaut.error) throw new ToolError("Référentiel devis indisponible");
      const parametres = ((params.data ?? []) as any[]).filter(p => couts || !String(p.cle ?? "").startsWith("cout_"));
      const tauxRows = ((taux.data ?? []) as any[]).filter(t => t.actif).map(t => couts ? t : { ...t, cout_revient: undefined });
      data = { rows: tauxRows, taux: tauxRows, parametres, modeles: modeles.data ?? [], modele_defaut_id: defaut.data ?? null };
    } else if (name === "materiaux_rechercher") {
      const r = await context.db.rpc("materiaux_rechercher", { _q: args.q, _familles: args.familles ?? null, _fournisseurs: args.fournisseurs ?? null, _epaisseur: args.epaisseur ?? null, _recent_seulement: args.recent_seulement ?? false, _tri: "pertinence", _limit: args.limit ?? 20 });
      if (r.error) throw new ToolError("Recherche matériaux indisponible");
      const trouves = ((r.data ?? []) as any[]).map(m => sansCouts(m, couts));
      data = { rows: avecEpaisseurs(trouves, await lireEpaisseurs(context.db, trouves.map(m => String(m.id)))) };
    } else if (name === "devis_exporter_progbat") {
      if (args.mode !== "conversation") { status = "refuse"; throw new ToolError("Export ProGBat refusé en autonomie : uniquement en conversation avec l'utilisateur"); }
      data = { rows: [1], ...(await exporterProgbatMcp(context, args.devis_id)) };
    } else if (name === "devis_proposer_photos") {
      const { proposerPhotos } = await import("@/lib/devis/images-ia.server");
      let r;
      try { r = await proposerPhotos(context.db, context.userId, args.devis_id, "mcp"); }
      catch (e) { throw new ToolError(e instanceof Error ? e.message : "Proposition indisponible"); }
      data = { rows: r.propositions, proposition_id: r.id, propositions: r.propositions.map(p => ({ ligne_id: p.ligne_id, zone_ou_objet: p.ligne_libelle, document_id: p.document_id, document: p.document_nom, confiance: p.confiance, justification: p.justification, visible_client: p.visible_client, legende: p.legende })),
        pdf_sans_rendu_de_page: r.sans_rendu, cout_eur: r.cout_eur, appels_ia: r.appels,
        consigne: "Lecture seule : rien n'est ajouté. Pour ajouter une image, devis_ajouter_photo avec document_id (aperçu puis confirmation)." };
    } else if (name === "devis_exporter_pdf") {
      data = { rows: [1], ...(await exporterPdfMcp(context, args.devis_id, args.niveau ?? "detaille", args.regenerer === true)) };
    } else {
      const r = await context.db.rpc("devis_charge_be", { _affaire_ids: args.affaire_ids });
      if (r.error) throw new ToolError("Charge BE indisponible");
      data = { rows: ((r.data ?? []) as any[]).map(c => ({ ...c, jours_be: arrondi1(c.jours_be), heures_be: arrondi1(c.heures_be) })) };
    }
    count = (data.rows as unknown[]).length;
    if (name === "devis_lire" || name === "devis_controles" || name === "devis_proposer_photos" || name === "devis_exporter_pdf" || name === "devis_exporter_progbat") { const { rows: _r, ...rest } = data; result = compactResult(rest); }
    else result = compactResult(data);
  } catch (error) {
    if (status !== "refuse") { status = "erreur"; motif = motifJournal(error); }
    result = { ...compactResult({ error: error instanceof ToolError ? error.message : "Lecture indisponible" }), isError: true };
  }
  const audit = await context.db.from("mcp_audit_log").insert({ user_id: context.userId, client_id: context.clientId, tool: name, arguments: { ...safeAuditArguments(args), ...(motif ? { motif } : {}) }, nb_lignes: count, duree_ms: Date.now() - start, statut: status });
  if (audit.error) throw new ToolError("Journal indisponible : lecture interrompue");
  return result;
}

/** Hôtes d'où le serveur accepte de récupérer une image (redirections comprises). */
const HOTES_PHOTO = [/\.sharepoint\.com$/, /(^|\.)onedrive\.live\.com$/, /^1drv\.ms$/, /^staffing\.setup\.paris$/, /^znwffztmdgsshuvvzsvq\.supabase\.co$/];
export function hoteAutorise(u: URL) {
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
  const h = u.hostname.toLowerCase();
  // aucune adresse IP littérale (v4 ou v6) : seules les noms de la liste passent, ce qui exclut les réseaux privés
  if (/^[\d.]+$/.test(h) || h.includes(":") || h.startsWith("[")) return false;
  return HOTES_PHOTO.some(r => r.test(h));
}
/** Récupère un fichier par URL https côté serveur : hôtes autorisés à chaque redirection, 10 Mo maximum, type réel contrôlé. */
export async function telechargerFichier(url: string, mime?: Mime, max = PHOTO_MAX_OCTETS, fetcher: typeof fetch = fetch) {
  let u: URL;
  try { u = new URL(url); } catch { throw new ToolError("URL invalide"); }
  if (/\.sharepoint\.com$/i.test(u.hostname) && !u.searchParams.has("download")) u.searchParams.set("download", "1");
  for (let saut = 0; saut <= 5; saut++) {
    if (!hoteAutorise(u)) throw new ToolError(`Hôte non autorisé : ${u.hostname} (OneDrive, SharePoint, staffing.setup.paris ou stockage de l'application, en https)`);
    const r = await fetcher(u.toString(), { redirect: "manual", headers: { accept: "image/jpeg,image/png,application/pdf,*/*;q=0.1" } });
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get("location");
      if (!loc) throw new ToolError("Redirection invalide");
      u = new URL(loc, u); continue;
    }
    if (!r.ok || !r.body) throw new ToolError(`Téléchargement refusé (HTTP ${r.status}) : vérifier que le lien est partagé en lecture`);
    if (Number(r.headers.get("content-length") ?? 0) > max) throw trop(max);
    const reader = r.body.getReader(); const parts: Uint8Array[] = []; let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > max) { await reader.cancel(); throw trop(max); }
      parts.push(value);
    }
    const bytes = new Uint8Array(new ArrayBuffer(n)); let o = 0;
    for (const p of parts) { bytes.set(p, o); o += p.length; }
    return { ...controlerOctets(bytes, mime, max), hote: u.hostname };
  }
  throw new ToolError("Trop de redirections");
}
export type FichierObtenu = { bytes: Uint8Array<ArrayBuffer>; mime: Mime; sha: string; source: string | null; nom: string | null; origine: "document" | "temp" | "direct" };
export type CtxFichier = { db: any; affaireId: string; userId?: string; temp?: { lire: (userId: string, ref: string) => Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: Mime; source: string | null; nom: string | null }> }; onedrive?: (src: { chemin?: string; itemId?: string }, mime?: Mime) => Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: Mime; source: string; nom: string }> };
/** Une seule source par fichier ; renvoie le contenu contrôlé (signature, taille, fin de fichier) et une source lisible. */
export async function obtenirFichier(a: Record<string, any>, ctx: CtxFichier | undefined, opts: { document?: boolean } = {}): Promise<FichierObtenu> {
  const cles = ["fichier_base64", "url", "onedrive_chemin", "onedrive_item_id", "fichier_ref", ...(opts.document !== false ? ["document_id"] : [])].filter(k => a[k]);
  if (cles.length !== 1) throw new ToolError(`Fournir une seule source : soit url, soit onedrive_chemin / onedrive_item_id (dossier Staffing), ${opts.document !== false ? "soit document_id (boîte de l'affaire), " : ""}soit fichier_base64 (petits fichiers), ou fichier_ref à la confirmation${cles.length ? ` (reçu : ${cles.join(", ")})` : ""}`);
  let r: { bytes: Uint8Array<ArrayBuffer>; mime: Mime; source: string | null; nom: string | null }, origine: FichierObtenu["origine"] = "direct";
  if (a.document_id) {
    const doc = await lireDocumentAffaire(ctx, String(a.document_id));
    r = { bytes: doc.bytes, mime: doc.mime, source: `document de l'affaire ${doc.nom}`.slice(0, 200), nom: doc.nom }; origine = "document";
  } else if (a.fichier_ref) {
    if (!ctx?.temp || !ctx.userId) throw new ToolError("fichier_ref indisponible ici");
    r = await ctx.temp.lire(ctx.userId, String(a.fichier_ref)); origine = "temp";
    if (a.mime && a.mime !== r.mime) throw new ToolError(`Le contenu ne correspond pas au type annoncé : ${a.mime} annoncé, ${r.mime} détecté`);
  } else if (a.onedrive_chemin || a.onedrive_item_id) {
    const od = ctx?.onedrive ?? (await import("./onedrive")).telechargerOneDrive;
    const t = await od({ chemin: a.onedrive_chemin, itemId: a.onedrive_item_id }, a.mime); r = { bytes: t.bytes, mime: t.mime, source: t.source, nom: t.nom || null };
  } else if (a.url) {
    const t = await telechargerFichier(String(a.url), a.mime); r = { bytes: t.bytes, mime: t.mime, source: `lien ${t.hote}`, nom: null };
  } else {
    const bytes = controlerFichier(String(a.fichier_base64), a.mime); r = { bytes, mime: detecterType(bytes) as Mime, source: null, nom: null };
  }
  return { ...r, sha: await sha256(r.bytes), origine };
}
function photoPayload(devisId: string, a: Record<string, any>, f: FichierObtenu) {
  const path = `${devisId}/mcp/${f.sha}.${PHOTO_MIMES[f.mime]}`;
  return { path, payload: { ligne_id: a.ligne_id, storage_path: path, mime: f.mime, size_bytes: f.bytes.length, legende: a.legende ?? null, source: a.source ?? f.source, visible_client: a.visible_client ?? false, ...(a.document_id ? { source_document_id: a.document_id } : {}) } };
}
export type FichierDepot = { path: string; bytes: Uint8Array<ArrayBuffer>; mime: string; sha: string; origine: FichierObtenu["origine"]; nom: string | null; source: string | null };
/** Construit les arguments métier transmis à la base (jamais le fichier lui-même) et l'empreinte normalisée des arguments. */
export async function devisPayload(name: DevisWriteName, args: Record<string, any>, ctx?: CtxFichier): Promise<{ payload: Record<string, unknown>; fichier?: FichierDepot; fichiers?: FichierDepot[]; hashArgs: Record<string, unknown> }> {
  const { confirmation_id: _c, ...a } = args;
  if (name === "devis_ajouter_photo") {
    const f = await obtenirFichier(a, ctx);
    const { path, payload } = photoPayload(String(a.devis_id), a, f);
    return { payload: { mode: a.mode, devis_id: a.devis_id, ...payload }, fichier: { path, bytes: f.bytes, mime: f.mime, sha: f.sha, origine: f.origine, nom: f.nom, source: f.source }, hashArgs: sansSourceFichier(args, a.document_id ? null : f.sha) };
  }
  if (name === "devis_ajouter_photos") {
    const photos = (a.photos ?? []) as Record<string, any>[];
    if (photos.length < 1 || photos.length > 20) throw new ToolError("De 1 à 20 images par appel");
    const fichiers: FichierDepot[] = [], items: Record<string, unknown>[] = [], hashPhotos: Record<string, unknown>[] = [];
    for (const [i, p] of photos.entries()) {
      let f: FichierObtenu;
      try { f = await obtenirFichier(p, ctx); } catch (e) { throw new ToolError(`Image ${i + 1} (ligne ${p.ligne_id}) : ${e instanceof Error ? e.message : "refusée"}`); }
      const { path, payload } = photoPayload(String(a.devis_id), p, f);
      items.push(payload); fichiers.push({ path, bytes: f.bytes, mime: f.mime, sha: f.sha, origine: f.origine, nom: f.nom, source: f.source });
      hashPhotos.push(sansSourceFichier(p, p.document_id ? null : f.sha));
    }
    return { payload: { mode: a.mode, devis_id: a.devis_id, photos: items }, fichiers, hashArgs: { ...args, photos: hashPhotos } };
  }
  if (name === "devis_remplir") {
    const n = tailleLot(a.lignes ?? [], (a.modifications?.length ?? 0) + (a.suppressions?.length ?? 0));
    if (n === 0) throw new ToolError("Lot vide : fournir lignes, modifications ou suppressions");
    if (n > LOT_MAX) throw new ToolError(`${LOT_MAX} lignes maximum par appel (ajouts, modifications et suppressions comprises) : découper en plusieurs appels`);
  }
  return { payload: a, hashArgs: args };
}

function apercu(sim: Record<string, any>) {
  const av = sim.compte_avant ?? {}, ap = sim.compte_apres ?? {};
  const ajouts = Object.fromEntries(Object.keys(ap).map(k => [k, Number(ap[k] ?? 0) - Number(av[k] ?? 0)]));
  return { totaux_avant: resumeTotaux(sim.avant), totaux_apres: resumeTotaux(sim.apres), variation_nombre: ajouts, ecarts_taux: sim.ecarts_taux ?? [], resultat: sim.resultat ?? null };
}

export type InfoEpaisseur = { id: string; produit?: string | null; format_texte?: string | null; unite?: string | null; epaisseur_mm?: number | null; longueur_mm?: number | null; largeur_mm?: number | null; epaisseurs?: number[] | null };
/** Dimensions et autres épaisseurs d'articles du catalogue (aucun prix). Avant la migration « dimensions », la fonction n'existe pas : liste vide. */
export async function lireEpaisseurs(db: McpAppContext["db"], ids: string[]): Promise<InfoEpaisseur[]> {
  const uniques = [...new Set(ids)].slice(0, 300);
  if (!uniques.length) return [];
  const r = await (db.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: InfoEpaisseur[] | null; error: unknown }>)("materiaux_epaisseurs_disponibles", { _ids: uniques });
  return r.error ? [] : (r.data ?? []);
}
/** Résultats de recherche : chaque article indique les épaisseurs dans lesquelles le même produit existe, et si l'épaisseur doit être précisée. */
export function avecEpaisseurs<T extends { id?: unknown }>(rows: T[], infos: InfoEpaisseur[]) {
  const par = new Map(infos.map(i => [i.id, epaisseursTriees(i.epaisseurs)]));
  return rows.map(m => {
    const eps = par.get(String(m.id));
    return eps ? { ...m, epaisseurs_disponibles_mm: eps, epaisseur_a_preciser: eps.length >= 2 } : m;
  });
}
/** Aperçu de devis_remplir : chaque matériau du catalogue ajouté ou remplacé, avec l'épaisseur retenue. */
export function apercuEpaisseurs(args: Record<string, any>, infos: InfoEpaisseur[]) {
  const par = new Map(infos.map(i => [i.id, i]));
  const un = (action: "ajout" | "remplacement", m: Record<string, any>) => {
    const i = par.get(String(m.materiau_id));
    if (!i) return null;
    const eps = epaisseursTriees(i.epaisseurs);
    return { action, materiau_id: i.id, article: [i.produit, i.format_texte].filter(Boolean).join(" — "), dimensions: ligneDimensions(i),
      epaisseur_retenue_mm: i.epaisseur_mm ?? null, epaisseur_demandee_mm: m.epaisseur_mm ?? null, epaisseur_supposee: m.epaisseur_supposee === true,
      ...(eps.length >= 2 ? { epaisseurs_disponibles_mm: eps } : {}) };
  };
  return [
    ...((args.lignes ?? []) as any[]).flatMap(e => ((e.materiaux ?? []) as any[]).filter(m => m.materiau_id).map(m => un("ajout", m))),
    ...((args.modifications ?? []) as any[]).filter(m => m.cible === "materiau" && m.champs?.materiau_id).map(m => un("remplacement", m.champs)),
  ].filter(x => x !== null);
}
export const idsMateriaux = (args: Record<string, any>): string[] => [
  ...((args.lignes ?? []) as any[]).flatMap(e => ((e.materiaux ?? []) as any[]).map(m => m.materiau_id)),
  ...((args.modifications ?? []) as any[]).filter(m => m.cible === "materiau").map(m => m.champs?.materiau_id),
].filter((x): x is string => typeof x === "string");

const CHAMPS_AVANT: Record<string, string[]> = {
  ligne: ["type", "libelle", "quantite", "descriptif_client", "longueur_mm", "largeur_mm", "hauteur_mm", "finition", "texte", "interne", "option_incluse"],
  heure: ["ligne_id", "poste_libelle", "niveau", "heures", "taux_vente", "montant_force", "par_unite"],
  materiau: ["ligne_id", "designation", "epaisseur_mm", "longueur_mm", "largeur_mm", "unite", "quantite", "coefficient", "prix_vente"],
  libre: ["ligne_id", "designation", "quantite", "prix_forfait", "prix_achat", "prix_vente"],
};
const COLLECTION: Record<string, string> = { ligne: "lignes", heure: "heures", materiau: "materiaux", libre: "libres" };
/** Avant / après des éléments visés (valeurs lues avec les droits de l'appelant : coûts masqués sans devis.couts). */
export function elementsVises(lu: Record<string, any> | null, args: Record<string, any>) {
  const trouve = (cible: string, id: string) => {
    const row = ((lu?.[COLLECTION[cible]] ?? []) as any[]).find(r => r.id === id);
    return row ? Object.fromEntries(CHAMPS_AVANT[cible].filter(k => k in row).map(k => [k, row[k]])) : null;
  };
  return [
    ...((args.modifications ?? []) as any[]).map(m => ({ action: "modifier", cible: m.cible, id: m.id, avant: trouve(m.cible, m.id), apres: m.champs })),
    ...((args.suppressions ?? []) as any[]).map(s => ({ action: "supprimer", cible: s.cible, id: s.id, avant: trouve(s.cible, s.id), apres: null })),
    ...((args.lignes ?? []) as any[]).filter(e => e.ligne_id).map(e => {
      const { ligne_id, heures, materiaux, libres, ref: _r, parent_ref: _p, parent_id: _q, type: _t, ...champs } = e;
      return { action: "completer", cible: "ligne", id: ligne_id, avant: trouve("ligne", ligne_id), apres: champs, ajouts: { heures: heures?.length ?? 0, materiaux: materiaux?.length ?? 0, libres: libres?.length ?? 0 } };
    }),
  ];
}

export const TVA_PAS_PRETE = "Le réglage de la TVA par Claude attend une mise à jour de la base (proposée, pas encore approuvée) : la régler dans l'éditeur du devis.";
/** TVA avant / après : mêmes règles de reprise que la base (un taux non nul efface le motif). */
export function apercuTva(avant: Record<string, any> | null, champs: Record<string, any>) {
  const taux = champs.tva_pct ?? (avant?.tva_pct == null ? null : Number(avant.tva_pct));
  const motif = taux === 0 ? champs.motif_tva ?? avant?.motif_tva ?? null : null;
  return {
    avant: { tva_pct: avant?.tva_pct == null ? null : Number(avant.tva_pct), motif_tva: avant?.motif_tva ?? null, motif_tva_texte: avant?.motif_tva_texte ?? null },
    apres: { tva_pct: taux, motif_tva: motif, motif_tva_texte: motif === "autre" ? champs.motif_tva_texte ?? avant?.motif_tva_texte ?? null : null },
  };
}

/** Erreur d'une étape RPC : message de la base conservé (jamais de contenu de fichier). */
const echec = (etape: string, e: { message?: string } | null | undefined) => new ToolError(`${etape} : ${String(e?.message ?? "erreur inconnue").slice(0, 200)}`);
export async function runDevisWrite(context: McpAppContext, name: DevisWriteName, args: Record<string, any>) {
  const dbTool = DB_TOOL[name] ?? name;
  let etape = "droits"; const mesure: Record<string, number | undefined> = { longueur_base64: typeof args.fichier_base64 === "string" ? args.fichier_base64.length : undefined };
  const temp = await import("./fichier-temp.server").catch(() => null);
  try {
    if (!devisWriteEnabled(context)) throw new ToolError("Écriture devis refusée : droit de rédaction requis");
    if (name === "devis_enregistrer_transfert" && args.mode !== "conversation") throw new ToolError("Transfert ProGBat refusé en autonomie : uniquement en conversation, avec l'accord explicite de l'utilisateur");
    const fresh = await context.db.rpc("mcp_assert_write", { _tool: dbTool });
    if (fresh.error) throw new ToolError(fresh.error.message?.includes("devis non activé") ? "Module devis non activé pour ce compte" : "Écriture MCP refusée : droits ou connexion modifiés");
    etape = "lecture du devis";
    let affaireId: string;
    if (name === "devis_creer_brouillon") affaireId = String(args.affaire_id);
    else {
      const etat = await context.db.rpc("devis_mcp_etat", { _devis_id: args.devis_id });
      if (etat.error || !etat.data) throw new ToolError("Devis introuvable ou accès refusé");
      affaireId = String((etat.data as any).affaire_id);
    }
    etape = "contrôle du fichier";
    if (temp) void temp.purgerTemp(context.userId);
    const { payload, fichier, fichiers, hashArgs } = await devisPayload(name, args, { db: context.db, affaireId, userId: context.userId, temp: temp ? { lire: temp.lireTemp } : undefined });
    const depots = fichiers ?? (fichier ? [fichier] : []);
    mesure.taille_octets = depots.reduce((n, f) => n + f.bytes.length, 0) || undefined;
    const hash = await argumentsHash(hashArgs);
    // « À relire » : aucun contrôle bloquant ici ; la liste « Avant de valider » est seulement montrée, elle sera rejouée à la finalisation humaine.
    let pointsAvantFinalisation: string[] | null = null;
    if (name === "devis_soumettre") {
      const ctl = await context.db.rpc("devis_controles_lire", { _devis_id: args.devis_id });
      const c = ctl.data as { points?: { niveau: string; message: string }[] } | null;
      if (!ctl.error && c?.points) pointsAvantFinalisation = c.points.map((p) => `${p.niveau === "bloquant" ? "BLOQUANT" : "avertissement"} : ${p.message}`);
    }
    etape = "simulation";
    const sim = await context.db.rpc("devis_mcp_simuler", { _tool: dbTool, _payload: payload as never, _affaire_id: affaireId });
    if (sim.error) throw echec("Aperçu indisponible", sim.error);
    const s = sim.data as Record<string, any>;
    if (s?.error) throw new ToolError(/Champ interdit : (tva_pct|motif_tva)/.test(String(s.error)) ? TVA_PAS_PRETE : String(s.error));
    let vue: Record<string, unknown> = apercu(s);
    if (pointsAvantFinalisation) vue = { ...vue, effet: "Le statut reste « Brouillon » ; la mention « À relire » est posée et la note enregistrée.", points_a_signaler_avant_finalisation: pointsAvantFinalisation };
    if (name === "devis_creer_brouillon" && vue.resultat && typeof vue.resultat === "object") {
      const { devis_id: _id, ...reste } = vue.resultat as Record<string, unknown>;
      vue = { ...vue, resultat: { ...reste, devis_id: "attribué à la confirmation", numero: args.type && args.type !== "principal" ? "attribué à la confirmation : numéro de l'affaire, rang suivant du devis dans l'affaire, R1 (aucun numéro pris dans la suite des opportunités)" : "attribué à la confirmation" } };
    }
    if (name === "devis_modifier_entete" && ["tva_pct", "motif_tva", "motif_tva_texte"].some((k) => args.champs?.[k] !== undefined)) {
      const cur = await (context.db.from("devis") as any).select("tva_pct,motif_tva,motif_tva_texte").eq("id", args.devis_id).maybeSingle();
      vue = { ...vue, tva: apercuTva(cur.data ?? null, args.champs) };
    }
    if (name === "devis_modifier_entete" && (args.champs?.note || args.champs?.note_mcp_coches)) {
      const cur = await context.db.from("devis").select("note_mcp,note_mcp_coches").eq("id", args.devis_id).maybeSingle();
      const avant = (cur.data?.note_mcp ?? null) as string | null;
      let apres: string | null = avant;
      if (args.champs.note) { try { apres = noteApres(avant, args.champs.note.mode, args.champs.note.texte, new Date()); } catch (e) { throw new ToolError(e instanceof Error ? e.message : "Note invalide"); } }
      vue = { ...vue, note: { avant, apres, mode: args.champs.note?.mode ?? null }, ...(args.champs.note_mcp_coches ? { note_mcp_coches: { avant: cur.data?.note_mcp_coches ?? [], apres: args.champs.note_mcp_coches } } : {}) };
    }
    if (name === "devis_remplir" && (args.modifications?.length || args.suppressions?.length || (args.lignes ?? []).some((e: any) => e.ligne_id))) {
      const lu = await context.db.rpc("devis_lire", { _devis_id: args.devis_id });
      vue = { ...vue, elements_vises: elementsVises((lu.data ?? null) as Record<string, any> | null, args) };
    }
    if (name === "devis_remplir") {
      const eps = apercuEpaisseurs(args, await lireEpaisseurs(context.db, idsMateriaux(args)));
      if (eps.length) vue = { ...vue, materiaux_epaisseurs: eps };
    }
    if (typeof args.confirmation_id === "string") {
      etape = "dépôt du fichier";
      for (const f of depots) {
        const up = await context.db.storage.from("devis-photos").upload(f.path, f.bytes, { contentType: f.mime, upsert: false });
        if (up.error && !/exist|duplicate/i.test(up.error.message)) throw echec("Dépôt du fichier refusé", up.error);
      }
      etape = "confirmation";
      const { data, error } = await context.db.rpc("mcp_execute_write_locked", { _confirmation_id: args.confirmation_id, _tool: dbTool, _arguments_hash: hash, _payload: payload as never, _diff: vue as never });
      if (error) throw echec("Confirmation indisponible", error);
      const out = data as Record<string, any>;
      if (depots.length && out?.error) {
        const { retirerCopieOrpheline } = await import("@/lib/devis/images-ia.server");
        for (const f of depots) await retirerCopieOrpheline(f.path).catch(() => false);
      }
      if (!out?.error && temp) for (const f of depots) if (f.origine === "temp") await temp.retirerTemp(context.userId, f.sha, f.mime as Mime);
      // Création ou nouvelle version : le numéro attribué (XXXX-YY-RN), son rang et sa révision sont renvoyés avec l'identifiant.
      let numerotation: Record<string, unknown> | undefined;
      const cree = (name === "devis_creer_brouillon" || name === "devis_nouvelle_version") && !out?.error ? idDevisCree(out) : null;
      if (cree) {
        const lu = await context.db.from("devis").select("numero").eq("id", cree).maybeSingle();
        const n = (lu.data?.numero ?? null) as string | null;
        if (n) numerotation = { numero: n, ...champsNumero(n, (await infosNumeros(context.db, [cree])).get(cree)), revision: lireNumeroDevis(n)?.revision ?? null };
      }
      return { ...compactResult({ ...out, ...(numerotation ? { numerotation } : {}), totaux: resumeTotaux(out?.calcul), calcul: undefined }), ...(out?.error ? { isError: true } : {}) };
    }
    etape = "zone temporaire";
    const refs: { ligne_id?: string; fichier_ref: string }[] = [];
    if (temp) for (const [i, f] of depots.entries()) if (f.origine === "direct") {
      await temp.deposerTemp(context.userId, f.bytes, f.mime as Mime, { source: f.source, nom: f.nom });
      refs.push({ ligne_id: name === "devis_ajouter_photos" ? args.photos?.[i]?.ligne_id : args.ligne_id, fichier_ref: f.sha });
    }
    etape = "aperçu";
    const { data, error } = await context.db.rpc("mcp_write_preview", { _tool: dbTool, _arguments_hash: hash, _payload: payload as never, _affaire_id: affaireId, _etape_id: null as never, _snapshot: s.snapshot, _diff: {} });
    if (error) throw echec("Aperçu refusé par les droits ou journal indisponible", error);
    return compactResult({ statut: "preview", mode: args.mode, ...vue, ...(data as object),
      ...(refs.length ? { fichiers_ref: refs, consigne_fichier: "À la confirmation, remplacer fichier_base64 / url / onedrive_* par fichier_ref (même fichier, sans le renvoyer) ; les autres arguments restent identiques." } : {}),
      consigne: "Montrer cet aperçu à l'utilisateur, puis renvoyer les mêmes arguments avec confirmation_id sous 10 minutes." });
  } catch (error) {
    const cause = causeJournal(etape, error, mesure);
    if (!(error instanceof ToolError)) console.error(`[mcp ${name}] ${cause.etape} : ${cause.erreur_type} ${cause.erreur_message}`);
    const audit = await context.db.from("mcp_audit_log").insert({ user_id: context.userId, client_id: context.clientId, tool: name, statut: "refused", arguments: cause });
    if (audit.error) throw new ToolError("Journal indisponible : écriture interrompue");
    return { ...compactResult({ error: error instanceof ToolError ? error.message : `Erreur interne pendant l'étape « ${etape} » (${cause.erreur_type})`, statut: "refused" }), isError: true };
  }
}

/** Dernier PDF client de la version en cours (ou nouvel export) + lien de téléchargement temporaire. Aucun envoi d'email. */
async function exporterPdfMcp(context: McpAppContext, devisId: string, niveau: "detaille" | "synthetique", regenerer: boolean) {
  const lu = await context.db.from("devis").select("numero,version,statut_redaction,updated_at").eq("id", devisId).maybeSingle();
  if (lu.error || !lu.data) throw new ToolError("Devis introuvable ou accès refusé");
  const h = await context.db.rpc("devis_exports_lister", { _devis_id: devisId });
  if (h.error) throw new ToolError("Historique des exports indisponible");
  let dernier = ((h.data ?? []) as any[]).find(e => e.niveau === niveau && e.version === lu.data!.version && e.statut_redaction === lu.data!.statut_redaction
    && new Date(e.cree_le) >= new Date(lu.data!.updated_at));
  let genere = false;
  if (!dernier || regenerer) {
    const { exporterDevisPdf } = await import("@/lib/devis/pdf-export");
    try {
      const r = await exporterDevisPdf(context.db as never, devisId, niveau);
      dernier = { storage_path: r.path, version: r.export.version, filigrane: r.export.filigrane, cree_le: new Date().toISOString() };
      genere = true;
    } catch (e) { throw new ToolError(e instanceof Error ? e.message : "Export PDF impossible"); }
  }
  const url = await context.db.storage.from("devis-exports").createSignedUrl(dernier.storage_path, 3600);
  if (url.error || !url.data) throw new ToolError("Lien de téléchargement indisponible");
  return { numero: lu.data.numero, version: dernier.version, niveau, filigrane_projet: dernier.filigrane === true, genere, cree_le: String(dernier.cree_le),
    nom_fichier: `Devis ${/-R\d+$/.test(lu.data.numero) ? lu.data.numero : `${lu.data.numero}-R${dernier.version}`}.pdf`, url_telechargement: url.data.signedUrl, expire_dans_secondes: 3600,
    rappel: "Lien temporaire. L'envoi au client reste fait par un humain (brouillon Outlook possible)." };
}

/** Excel ProGBat + fiche de contrôle d'un devis validé non transféré ; liens temporaires 1 h. Aucun envoi ni finalisation. */
async function exporterProgbatMcp(context: McpAppContext, devisId: string) {
  const lu = await context.db.from("devis").select("numero,version,statut_redaction,numero_progbat").eq("id", devisId).maybeSingle();
  if (lu.error || !lu.data) throw new ToolError("Devis introuvable ou accès refusé");
  if (!["valide", "transfere"].includes(lu.data.statut_redaction ?? "") || lu.data.numero_progbat) {
    throw new ToolError(lu.data.numero_progbat ? `Devis déjà transféré dans ProGBat (${lu.data.numero_progbat})` : "Seul un devis finalisé par un humain dans Staffing peut être exporté vers ProGBat");
  }
  const { exporterDevisProgbat } = await import("@/lib/devis/progbat-io");
  let r: Awaited<ReturnType<typeof exporterDevisProgbat>>;
  try { r = await exporterDevisProgbat(context.db as never, devisId); }
  catch (e) { throw new ToolError(e instanceof Error ? e.message : "Export ProGBat impossible"); }
  const url = await context.db.storage.from("devis-exports").createSignedUrl(r.path, 3600);
  if (url.error || !url.data) throw new ToolError("Lien de téléchargement indisponible");
  const photos = await Promise.all(r.fiche.photos.map(async (p) => {
    const u = await context.db.storage.from("devis-photos").createSignedUrl(p.storage_path, 3600);
    return { objet: p.objet, legende: p.legende, url: u.data?.signedUrl ?? null };
  }));
  const { photos: _p, devis_id: _d, ...fiche } = r.fiche;
  return { numero: lu.data.numero, version: lu.data.version, nom_fichier: r.nom, url_telechargement: url.data.signedUrl, expire_dans_secondes: 3600,
    fiche_controle: { ...fiche, photos }, rappel: "Importer dans un devis ProGBat neuf et vide, cocher « La première ligne contient les titres », faire les réglages, relire le total, laisser le devis ProGBat en brouillon, puis proposer devis_enregistrer_transfert." };
}

/** Image de la boîte de documents : lue avec les droits de l'appelant, active, de l'affaire du devis, JPG/PNG réel, 10 Mo max. */
export async function lireDocumentAffaire(ctx: { db: any; affaireId: string } | undefined, documentId: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: Mime; nom: string }> {
  if (!ctx) throw new ToolError("Document de l'affaire indisponible");
  const { data: d } = await ctx.db.from("affaire_documents").select("id,affaire_id,storage_path,filename,mime_type,taille_bytes,deleted_at").eq("id", documentId).maybeSingle();
  if (!d || d.deleted_at || d.affaire_id !== ctx.affaireId) throw new ToolError("Document introuvable dans l'affaire de ce devis");
  if (Number(d.taille_bytes) > 10 * 1024 * 1024) throw new ToolError("Document trop volumineux (10 Mo maximum)");
  const { data: blob, error } = await ctx.db.storage.from("affaires-photos").download(d.storage_path);
  if (error || !blob) throw new ToolError("Lecture du document refusée");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const mime = detecterType(bytes);
  if (mime !== "image/jpeg" && mime !== "image/png") throw new ToolError("Seules les images JPG ou PNG de la boîte peuvent être ajoutées comme photo");
  return { bytes, mime: mime as Mime, nom: String(d.filename) };
}
