import { ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { readTool, type McpAppContext } from "./policy";
import { confirmationSchema } from "./write-schemas";
import { dateSchema } from "./schemas";
import { fonctionAbsente, modeSchema, PAS_PRETE } from "./charge-affaires";
import { ecritureLot, type Preparation } from "./chef-projet";

/**
 * La comptabilité par Claude : lire ce qui attend, les factures, les achats, les notes de frais, un chantier, un devis ; préparer des gestes par aperçu puis confirmation.
 * Toutes les règles vivent en base (fonctions compta_*, les mêmes que l'écran « Comptabilité »). L'aperçu joue les gestes à blanc ; la confirmation les rejoue et refuse si le résultat a changé.
 * Jamais par ici : valider ou noter un paiement groupé, valider ou rembourser une note de frais, changer un réglage, noter une facture comme émise, déposer dans Pennylane. Aucune coordonnée bancaire, aucun salaire.
 */
const uuid = z.string().uuid(), montant = z.union([z.number().min(0).max(5_000_000), z.string().trim().max(20)]);
export const LECTURE_COMPTA_ATTENTE = "Mise à jour de Staffing en attente";
export const COMPTA_CHANGE = "Données changées : demander un nouvel aperçu et le montrer à l'utilisateur avant de confirmer.";
export const VUES_COMPTA = ["accueil", "a_facturer", "factures", "facture", "achats", "piece", "frais", "chantiers", "chantier", "devis", "devis_detail", "fournisseurs", "papiers", "listes", "compte"] as const;
export const GESTES_COMPTA = [
  "facture_preparer", "facture_reprise", "facture_modifier", "facture_valider", "facture_devalider", "facture_envoyee", "facture_annuler", "avoir_preparer", "reglement", "relance", "proposition_ecarter", "proposition_reprendre", "client_completer", "bon_client",
  "piece_deposer", "piece_modifier", "piece_rapprocher", "piece_annuler", "accord_demander", "accord_repondre", "bon_a_payer", "piece_litige", "litige_regler", "piece_payee", "paiement_annuler", "commande_livree", "commande_close", "devis_choisir", "commander",
  "fournisseur_enregistrer", "manque_demander", "manque_repondre", "manque_rappeler", "lot_creer", "lot_modifier", "lot_annuler", "frais_controler",
] as const;
export const comptaSchema = {
  vue: z.enum(VUES_COMPTA).describe("accueil : ce qui attend, chiffres, huit semaines ; a_facturer : acomptes et soldes à préparer ; factures ; facture (id) ; achats ; piece (id) ; frais ; chantiers : vendu, facturé, achats, reste avant heures ; chantier (id) ; devis ; devis_detail (id) ; fournisseurs ; papiers ; listes : chantiers, fournisseurs, personnes ; compte : ce qui presse."),
  sous: z.enum(["valider", "emettre", "suivre", "retard", "payees", "toutes", "controler", "accords", "litiges", "payer", "commandes", "questions", "rembourser", "finies", "signes", "envoyes", "cours", "perdus", "tous", "anciens"]).optional()
    .describe("factures : valider, emettre, suivre, retard, payees, toutes ; achats : controler, accords, litiges, payer, commandes, payees, toutes ; frais : controler, questions, valider, rembourser, finies ; devis : signes, envoyes, cours, perdus, tous ; a_facturer : anciens ; chantiers : tous."),
  recherche: z.string().trim().max(120).optional(), id: uuid.optional(), limit: z.number().int().min(1).max(100).optional(), offset: z.number().int().min(0).max(5000).optional(),
};
/** Un seul objet pour tous les gestes : la base dit en clair ce qui manque ou ce qui n'est pas permis. */
export const gesteComptaSchema = z.object({
  geste: z.enum(GESTES_COMPTA), id: uuid.nullish().describe("La facture, la pièce, la demande, la liste ou la note visée."), affaire_id: uuid.nullish(), devis_id: uuid.nullish(), client_id: uuid.nullish(), fournisseur_id: uuid.nullish(), parent_id: uuid.nullish().describe("La commande ou le devis du même fournisseur."), demande_id: uuid.nullish(), stockage_id: uuid.nullish(), document_id: uuid.nullish().describe("Un document déjà rangé dans le chantier."), manque_id: uuid.nullish(), cle: z.string().trim().max(120).nullish().describe("proposition_* : la clé rendue par a_facturer."),
  nature: z.enum(["acompte", "situation", "solde", "total", "periode", "libre"]).nullish(), genre: z.enum(["devis", "commande", "livraison", "facture", "avoir"]).nullish(), pourcentage: z.number().min(0.001).max(100).nullish(), ht: montant.nullish(), tva: montant.nullish(), ttc: montant.nullish(), montant: montant.nullish(), tva_pct: z.number().min(0).max(30).nullish(), motif_tva: z.string().trim().max(300).nullish(),
  le: dateSchema.nullish(), echeance: dateSchema.nullish(), prevu_le: dateSchema.nullish(), promis_le: dateSchema.nullish(), paye_le: dateSchema.nullish(), achat_le: dateSchema.nullish(), periode: dateSchema.nullish(), envoyee_le: dateSchema.nullish(),
  numero: z.string().trim().max(80).nullish(), fournisseur: z.string().trim().max(120).nullish(), objet: z.string().trim().max(300).nullish(), texte: z.string().trim().max(500).nullish(), note: z.string().trim().max(500).nullish(), reference: z.string().trim().max(120).nullish(), bdc: z.string().trim().max(80).nullish(), attention: z.string().trim().max(160).nullish(), mentions: z.string().trim().max(2000).nullish(), conditions: z.string().trim().max(60).nullish(), type: z.enum(["fabrication", "prestation"]).nullish(),
  categorie: z.enum(["matiere", "quincaillerie", "peinture", "tissu", "impression", "sous_traitance", "transport", "location", "repas_hotel", "frais_generaux", "autre"]).nullish(), mode: z.enum(["virement", "prelevement", "carte", "cheque", "especes"]).nullish(), moyen: z.enum(["mail", "telephone", "courrier"]).nullish(), niveau: z.number().int().min(0).max(4).nullish(), ok: z.boolean().optional(), etat: z.enum(["ok", "question"]).nullish(), statut: z.enum(["reponse", "recu", "sans_suite"]).nullish(), brouillon_supprime: z.boolean().optional(),
  lignes: z.array(z.object({ nature: z.enum(["fabrication", "prestation", "acompte"]), libelle: z.string().trim().min(1).max(300), detail: z.string().trim().max(2000).nullish(), ht: z.union([z.number(), z.string().trim().max(20)]) }).strict()).min(1).max(40).optional(),
  chantiers: z.array(z.object({ id: uuid, ht: montant.nullish() }).strict()).max(30).optional().describe("La part HT de chaque chantier ; un seul chantier : sans montant."), hors_chantier: z.boolean().optional().describe("Frais généraux."),
  a: z.union([uuid, z.array(uuid).min(1).max(6)]).nullish().describe("accord_demander : une liste de personnes ; manque_demander : une personne."), pieces: z.array(uuid).max(300).optional(), frais: z.array(uuid).max(300).optional(), retirer: z.array(uuid).max(300).optional(),
  nom: z.string().trim().max(200).nullish(), adresse: z.string().trim().max(300).nullish(), code_postal: z.string().trim().max(20).nullish(), ville: z.string().trim().max(120).nullish(), pays: z.string().trim().length(2).nullish(), siren: z.string().trim().max(20).nullish(), emails: z.array(z.string().trim().email()).max(10).optional(), email: z.string().trim().max(200).nullish(), telephone: z.string().trim().max(40).nullish(), destinataire: z.string().trim().max(160).nullish(), plateforme: z.string().trim().max(120).nullish(), delai_jours: z.number().int().min(0).max(120).nullish(), fin_de_mois: z.boolean().optional(), sous_traitant: z.boolean().optional(),
}).strict();
export const comptaEnregistrerSchema = { mode: modeSchema, actions: z.array(gesteComptaSchema).min(1).max(60), ...confirmationSchema } as const;

type Rpc = (n: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
export function readCompta(context: McpAppContext, args: Record<string, unknown>) {
  return readTool(context, "compta", args, async () => {
    if (["facture", "piece", "chantier", "devis_detail"].includes(String(args["vue"])) && !args["id"]) throw new ToolError(`id obligatoire pour la vue « ${String(args["vue"])} ».`);
    const rpc = context.db.rpc.bind(context.db) as unknown as Rpc, r = await rpc("mcp_compta_lire", { _vue: args["vue"], _sous: args["sous"] ?? null, _recherche: args["recherche"] ?? null, _id: args["id"] ?? null, _limit: args["limit"] ?? 40, _offset: args["offset"] ?? 0 });
    if (r.error) throw new ToolError(fonctionAbsente(r.error) ? LECTURE_COMPTA_ATTENTE : String(r.error.message ?? "Lecture de la comptabilité indisponible").slice(0, 250));
    const d = r.data as Record<string, unknown>; return { ...d, rows: Array.isArray(d["rows"]) ? d["rows"] : [] };
  });
}
/** Proposé seulement quand la base est prête (témoin lu à la connexion). Les droits fins sont contrôlés en base. */
export const comptaWriteEnabled = (c: McpAppContext) => c.comptaPret === true && c.caps.has("api.mcp.write");
const erreurBase = (e: { code?: string; message?: string }) => new ToolError(fonctionAbsente(e) ? PAS_PRETE : String(e.message ?? "Contrôle de la comptabilité indisponible").slice(0, 250));

async function preparer(db: McpAppContext["db"], args: Record<string, unknown>): Promise<Preparation> {
  const payload = (empreinte: string) => ({ mode: "conversation", actions: args["actions"], empreinte }), rpc = db.rpc.bind(db) as unknown as Rpc;
  if (typeof args["confirmation_id"] === "string") {
    // Confirmation : l'empreinte de l'aperçu est reprise telle quelle ; la base la recalcule et rejoue toutes les règles.
    const c = await db.from("mcp_write_confirmations").select("snapshot").eq("id", args["confirmation_id"]).maybeSingle();
    return { affaireId: null, snapshot: null, payload: payload(String(c.data?.snapshot ?? "")), vue: {} };
  }
  const r = await rpc("compta_enregistrer", { _actions: args["actions"], _essai: true }); if (r.error) throw erreurBase(r.error);
  const e = await rpc("compta_empreinte", { _actions: args["actions"] }); if (e.error) throw erreurBase(e.error);
  const d = r.data as { phrases: string[]; alertes: string[] };
  return { affaireId: null, snapshot: String(e.data), payload: payload(String(e.data)), vue: { gestes: d.phrases, alertes: d.alertes } };
}
export function runCompta(context: McpAppContext, args: Record<string, unknown>) {
  return ecritureLot(context, "compta_enregistrer", args, {
    permis: context.caps.has("api.mcp.write") && context.writeScopes?.has("api.mcp.write") === true, refus: "Écriture refusée : droit d'écriture du connecteur requis", temoin: "mcp_compta_pret", change: COMPTA_CHANGE, preparer: () => preparer(context.db, args),
  });
}
