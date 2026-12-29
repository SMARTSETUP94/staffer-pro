/** La comptabilité, côté calcul : les types, les mots, les montants, les relances à écrire, les tableaux à exporter. Aucun appel. Toutes les règles et tous les droits sont en base (fonctions compta_*). */
export type Ref = { id: string; numero: string; nom: string };
export type Personne = { id: string; nom: string };
export type Moi = { id: string; prenom: string; gere: boolean; direction: boolean; frais: boolean; montants: boolean };
export type Nature = "acompte" | "situation" | "solde" | "total" | "periode" | "libre" | "avoir";
export type Geste = { geste: string } & Record<string, unknown>;
export type Retour = { phrases: string[]; alertes: string[]; ids: string[]; essai?: boolean };

export type Proposition = {
  cle: string; affaire: Ref; client: { id: string | null; nom: string | null }; devis: { id: string; numero: string; libelle: string; net: number; deja: number } | null; nature: Nature; pourcentage: number | null; ht: number | null; motif: string; depuis: string; ancien: boolean;
  demande_id: string | null; stockage_id: string | null; periode: string | null; demande: { par: string | null; note: string | null } | null; charge_affaires: string | null; bdc: string | null;
};
export type AFacturer = { moi: Moi; aujourdhui: string; acompte_pct: number; rows: Proposition[]; anciens: number; ecartes: { cle: string; affaire: Ref | null; motif: string; le: string; par: string | null }[]; sans_devis: (Ref & { client: string | null; signe_le: string | null })[] };
export type EtatFacture = "a_valider" | "validee" | "emise" | "partielle" | "retard" | "payee" | "avoir" | "annulee";
export type Facture = {
  id: string; affaire: Ref; client: { id: string | null; nom: string | null }; devis: { id: string; numero: string } | null; nature: Nature; pourcentage: number | null; objet: string; ht: number; tva: number; ttc: number; le: string; echeance: string; statut: "a_valider" | "validee" | "emise" | "annulee"; etat: EtatFacture; numero: string | null; bdc: string | null;
  paye: number; reste: number; retard: number; relance: { niveau: number; le: string; moyen: string; promis_le: string | null; note: string | null } | null; rappel?: number | null; origine: "module" | "reprise"; envoyee_le: string | null; note: string | null;
  pennylane: { etat: "en_cours" | "brouillon" | "ecart" | "echec"; lien: string | null; le: string | null; detail: string | null } | null; prepare: { par: string | null; le: string }; validee: { par: string | null; le: string } | null; bloque: number; attention: number;
};
export type Ligne = { nature: "fabrication" | "prestation" | "acompte"; libelle: string; detail?: string | null; ht: number; deduit?: string | null };
export type Destinataire = { id?: string; nom?: string | null; type?: string | null; adresse?: string | null; code_postal?: string | null; ville?: string | null; pays?: string | null; siren?: string | null; tva?: string | null; emails?: string[] | null; destinataire?: string | null; plateforme?: string | null; conditions?: string | null; pennylane_id?: string | null };
export type Verif = { cle: string; etat: "ok" | "attention" | "bloque"; texte: string };
export type FactureLue = Facture & {
  moi: Moi; aujourdhui: string; lignes: Ligne[]; tva_pct: number; motif_tva: string | null; conditions: string | null; attention_de?: string | null; mentions: string | null; destinataire: Destinataire; verifs: Verif[]; charge_affaires: Personne | null; client_change: boolean;
  societe: { nom: string; marque: string; adresse: string; code_postal: string; ville: string; siret: string; tva: string | null; telephone: string | null } | null; suivi_devis: { numero: string; libelle: string; net: number; factures: { id: string | null; numero: string | null; le: string; nature: Nature; pourcentage: number | null; ht: number }[] } | null;
  reglements: { id: string; montant: number; le: string; mode: string | null; reference: string | null; source: string; par: string | null }[]; relances: { niveau: number; le: string; moyen: string; note: string | null; promis_le: string | null; par: string | null }[]; avoirs: { id: string; numero: string | null; ttc: number; statut: string }[];
  bons: { id: string; numero: string; mentions: string | null; le: string }[]; journal: { le: string; par: string | null; phrase: string | null }[];
};
export type Genre = "devis" | "commande" | "livraison" | "facture" | "avoir";
export type Piece = {
  id: string; genre: Genre; statut: "recu" | "retenu" | "ecarte" | "en_cours" | "livree" | "close" | "a_controler" | "accord" | "bon" | "lot" | "payee" | "litige" | "annulee"; fournisseur: { id: string; nom: string; sous_traitant: boolean; mode: string | null }; numero: string | null; le: string; echeance: string | null; jours: number | null; ht: number | null; tva: number | null; ttc: number | null; objet: string | null; categorie: string | null; hors_chantier: boolean;
  note: string | null; litige: string | null; fichier: boolean; fichier_nom: string | null; mime: string | null; promis_le: string | null; recu_le: string | null; chantiers: (Ref & { ht: number })[]; parent: { id: string; genre: Genre; numero: string | null; le: string; ht: number | null } | null; ecart: { attendu: number; deja: number; ht: number; ok: boolean } | null;
  accord: { id: string; a: string[]; a_moi: boolean; le: string; jours: number; mot: string | null; demande_par: string | null; reponse: "oui" | "non" | null; motif: string | null; par: string | null; repondu_le: string | null } | null; bon: { le: string; par: string | null; motif: string | null } | null; lot: { id: string; prevu_le: string; statut: string } | null; paye_le: string | null; paye_mode: string | null; paye_ref: string | null; papiers: string[];
  depose: { par: string | null; le: string; moi: boolean }; part?: number;
};
export type PieceLue = Piece & { moi: Moi; aujourdhui: string; candidats: { id: string; genre: Genre; numero: string | null; le: string; ht: number | null; objet: string | null; chantiers: string[]; meme: boolean }[]; enfants: { id: string; genre: Genre; numero: string | null; le: string; ht: number | null; statut: string }[]; jumelles: { id: string; numero: string | null; le: string; ttc: number }[]; demander_a: (Personne & { role?: string })[]; journal: FactureLue["journal"] };
export type Lot = { id: string; prevu_le: string; statut: "prepare" | "valide" | "paye"; note: string | null; prepare_par: string | null; valide_par: string | null; paye_le: string | null; pieces: number; frais: number; ttc: number; personnes: { nom: string; ttc: number; notes: number }[] };
export type Achats = { moi: Moi; aujourdhui: string; total: number; ttc: number; nombres: Record<"controler" | "accords" | "litiges" | "payer" | "commandes", number>; rows: Piece[]; lots: Lot[] };
export type Note = {
  id: string; qui: Personne; le: string; fournisseur: string; categorie: string; ttc: number; tva: number; ht: number; taux: number; affaire: Ref | null; chantier_libre: string | null; commentaire: string | null; justificatif: boolean; statut: "en_attente" | "validee" | "rejetee" | "remboursee"; motif_rejet: string | null; etat: "ok" | "question" | null; question: string | null; reponse: string | null; controle_par: string | null;
  lot: { id: string; prevu_le: string; statut: string } | null; rembourse_le: string | null; alertes: string[];
};
export type Manque = { id: string; texte: string; fournisseur: string | null; montant: number | null; achat_le: string | null; affaire: Ref | null; a: Personne; a_moi: boolean; statut: string; reponse: string | null; le: string; jours: number; par: string | null };
export type Chiffres = Partial<{ vendu: number | null; facture: number; prepare: number; encaisse: number; du: number; retard: number; acompte: string | null; commande: number; achats: number; a_payer: number; frais: number; heures: number; heures_devis: number | null; reste: number | null }>;
export type LigneChantier = Ref & { client: string | null; statut: string; montage: string | null; chef_projet: string | null; charge_affaires: string | null; chiffres: Chiffres };
export type Dossier = {
  moi: Moi & { couts: boolean; deposer: boolean }; aujourdhui: string; affaire: Ref & { client: string | null; statut: string; phase: string; montage: string | null; chef_projet: string | null; charge_affaires: string | null; dessinateur: string | null }; chiffres: Chiffres; devis: { id: string; numero: string; libelle: string; genre: string; signe_le: string; net: number; deja: number; emis: number }[]; bons: { id: string; numero: string; le: string; mentions: string | null; document_id: string | null }[];
  factures: Facture[]; a_facturer: (Pick<Proposition, "cle" | "nature" | "pourcentage" | "ht" | "motif" | "demande_id" | "stockage_id" | "periode"> & { devis_id?: string | null })[]; pieces: Piece[]; frais: Note[]; heures: { metier: string; heures: number }[]; manques: Manque[]; documents: { id: string; nom: string; mime: string; le: string; categorie: string | null }[];
};
export type Tache = { cle: string; nombre: number; montant: number | null; presse: boolean; exemples: { id: string; titre: string; detail: string | null; montant: number | null }[] };
export type Accueil = {
  moi: Moi; aujourdhui: string; a_moi: { accords: Piece[]; manques: Manque[]; questions: Note[] }; taches: Tache[]; chiffres: { encaisser: number; factures: number; retard: number; en_retard: number; payer: number; a_payer: number; payer_retard: number } | null; semaines: { du: string; entrees: number; sorties: number }[]; mes_factures: Facture[];
};
export type Fournisseur = { id: string; nom: string; siren: string | null; tva: string | null; email: string | null; telephone: string | null; delai_jours: number | null; fin_de_mois: boolean; mode: string | null; compte: string | null; compte_charge: string | null; categorie: string | null; sous_traitant: boolean; note: string | null; actif: boolean; papiers: string[]; factures: number; an_ht: number; du: number };
export type Papier = { id: string; genre: string; titre: string; fournisseur: { id: string; nom: string } | null; emis_le: string | null; fin_le: string | null; jours: number | null; fichier: boolean; fichier_nom: string | null; note: string | null };
export type Listes = { soi?: { siren: string | null; nom: string | null } | null; chantiers: (Ref & { client: string | null; ouvert: boolean })[]; fournisseurs: { id: string; nom: string; cle: string; siren: string | null; tva: string | null; delai_jours: number | null; fin_de_mois: boolean; categorie: string | null }[]; personnes: Personne[] };
export type LigneDevis = { id: string; numero: string; libelle: string; etat: "signes" | "envoyes" | "cours" | "perdus"; affaire: Ref; client: string | null; charge_affaires: string | null; le: string; version: number; net: number | null; tva_pct: number; detail: boolean; pdf: boolean; deja: number | null; emis: number | null };
export type DevisLu = {
  id: string; numero: string; libelle: string | null; version: number; statut: string; affaire: Ref; le: string | null; signe_le: string | null; envoye_le: string | null; validite: string | null; charge_affaires: string | null; client: Destinataire | null; contact: string | null; lieu: string | null;
  lignes: { id: string; parent: string | null; type: string; libelle: string | null; quantite: number; texte: string | null; dimensions: string | null; finition: string | null; option_incluse: boolean; montant: number | null; total: number | null }[]; total_ht: number | null; remise: number; net_ht: number | null; tva_pct: number; tva: number | null; ttc: number | null; options_ht: number | null;
  pdf: { version: number; le: string; filigrane: boolean } | null; factures: { id: string | null; numero: string | null; le: string; nature: Nature; pourcentage: number | null; ht: number }[]; bons: { numero: string; le: string }[];
};
export type Reglages = { moi: Moi; options: { depuis: string; acompte_pct: number; mode_acompte: "part" | "deduit"; ecart_max: number; lot_jours: number; relances: number[]; comptes: { acompte?: string; fabrication?: string | null; prestation?: string | null }; mentions: string }; comptables: number; clients: { actifs: number; pennylane: number; sans_siren: number; sans_adresse: number; sans_mail: number }; journal: { le: string; par: string | null; phrase: string | null; affaire: Ref | null }[] };

// ——— Les montants et les dates, écrits comme on les lit ———
const NB = "\u00a0", FIN = "\u202f";
export const euros = (n: number | null | undefined, centimes = true) => (n === null || n === undefined || Number.isNaN(Number(n)) ? "—" : new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: centimes ? 2 : 0, maximumFractionDigits: centimes ? 2 : 0 }).format(Number(n) === 0 ? 0 : Number(n)));
/** À l'euro près, pour un tableau qui se compare. */
export const eurosRonds = (n: number | null | undefined) => euros(n === null || n === undefined ? n : Math.round(Number(n)), false);
/** Sans centimes quand ils sont à zéro : plus calme dans une liste. */
export const eurosCourt = (n: number | null | undefined) => euros(n, !!n && Math.round(Number(n) * 100) % 100 !== 0);
export const pct = (n: number | null | undefined) => (n === null || n === undefined ? "" : `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(Number(n))}${NB}%`);
/** « 1 200,50 », « 1.200,50 », « 1,200.50 » ou « 1200.5 » : toujours le même nombre. null si ce n'en est pas un. */
export function lireMontant(t: string | number | null | undefined): number | null {
  if (typeof t === "number") return Number.isFinite(t) ? Math.round(t * 100) / 100 : null;
  let s = (t ?? "").replace(/[€\s\u00a0\u202f']/g, "").replace(/EUR/gi, "");
  if (!s) return null;
  const v = s.lastIndexOf(","), p = s.lastIndexOf(".");
  if (v >= 0 && p >= 0) s = v > p ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (v >= 0) s = /^-?\d{1,3}(,\d{3})+$/.test(s) && !/,\d{3}$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return /^-?\d+(\.\d+)?$/.test(s) ? Math.round(Number(s) * 100) / 100 : null;
}
export const saisie = (n: number | null | undefined) => (n === null || n === undefined ? "" : (Number.isInteger(Number(n)) ? String(Number(n)) : Number(n).toFixed(2)).replace(".", ","));
export const jourFr = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
export const jourCourt = (iso: string | null | undefined, ref?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}${ref && ref.slice(0, 4) !== iso.slice(0, 4) ? `/${iso.slice(2, 4)}` : ""}` : "—");
export const plus = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const ecartJours = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
export const n = (k: number, mot: string, pluriel = `${mot}s`) => `${new Intl.NumberFormat("fr-FR").format(k)} ${k > 1 ? pluriel : mot}`;
/** Le nom d'un chantier sans répéter son numéro. */
export const titre = (a: Ref | null | undefined) => (!a ? "Sans chantier" : a.nom.startsWith(a.numero) ? a.nom : `${a.numero} ${a.nom}`);
export const insec = (t: string) => t.replace(/ ([:;!?%»€])/g, `${NB}$1`).replace(/« /g, `«${NB}`).replace(/(\d) (?=\d{3}(\D|$))/g, `$1${FIN}`);
export const point = (t: string) => (/[.!?…]$/.test(t) ? t : `${t}.`);

// ——— Les mots ———
export const NOM_NATURE: Record<Nature, string> = { acompte: "Acompte", situation: "Situation", solde: "Solde", total: "Totalité", periode: "Stockage", libre: "Facture libre", avoir: "Avoir" };
export const nature = (x: { nature: Nature; pourcentage: number | null }) => `${NOM_NATURE[x.nature]}${x.pourcentage && x.pourcentage < 100 ? ` ${pct(x.pourcentage)}` : ""}`;
export const NOM_GENRE: Record<Genre, string> = { devis: "Devis", commande: "Commande", livraison: "Bon de livraison", facture: "Facture", avoir: "Avoir" };
export const NOM_STATUT_PIECE: Record<Piece["statut"], string> = { recu: "Reçu", retenu: "Retenu", ecarte: "Écarté", en_cours: "En attente de livraison", livree: "Livré", close: "Terminé", a_controler: "À contrôler", accord: "Accord attendu", bon: "Bon à payer", lot: "Dans un paiement", payee: "Payée", litige: "Bloquée", annulee: "Retirée" };
export const TON_PIECE: Record<Piece["statut"], "ok" | "attente" | "alerte" | "neutre" | "orange"> = { recu: "attente", retenu: "ok", ecarte: "neutre", en_cours: "attente", livree: "ok", close: "neutre", a_controler: "orange", accord: "attente", bon: "ok", lot: "attente", payee: "ok", litige: "alerte", annulee: "neutre" };
export const NOM_ETAT: Record<EtatFacture, string> = { a_valider: "À valider", validee: "Validée", emise: "Émise", partielle: "Payée en partie", retard: "En retard", payee: "Payée", avoir: "Avoir émis", annulee: "Retirée" };
export const TON_ETAT: Record<EtatFacture, "ok" | "attente" | "alerte" | "neutre" | "orange"> = { a_valider: "orange", validee: "attente", emise: "attente", partielle: "attente", retard: "alerte", payee: "ok", avoir: "neutre", annulee: "neutre" };
export const CATEGORIES = [["matiere", "Bois, panneaux, métal"], ["quincaillerie", "Quincaillerie"], ["peinture", "Peinture"], ["tissu", "Tissu, moquette"], ["impression", "Impression, adhésif"], ["sous_traitance", "Sous-traitance"], ["transport", "Transport"], ["location", "Location"], ["repas_hotel", "Repas, hôtel"], ["frais_generaux", "Frais généraux"], ["autre", "Autre"]] as const;
export const nomCategorie = (c: string | null | undefined) => CATEGORIES.find(([k]) => k === c)?.[1] ?? null;
export const CATEGORIES_FRAIS: Record<string, string> = { repas: "Repas", carburant: "Carburant", peage_parking: "Péage, parking", transport: "Transport", hebergement: "Hébergement", materiel: "Matériel", fournitures: "Fournitures", autre: "Autre" };
export const MODES = [["virement", "Virement"], ["prelevement", "Prélèvement"], ["carte", "Carte"], ["cheque", "Chèque"], ["especes", "Espèces"]] as const;
export const nomMode = (m: string | null | undefined) => MODES.find(([k]) => k === m)?.[1] ?? (m === "compensation" ? "Compensation" : null);
export const CONDITIONS = ["Payable dès réception", "Paiement sous 30 jours", "Paiement 30 jours fin de mois", "Paiement sous 45 jours", "Paiement 45 jours fin de mois", "Paiement sous 60 jours"] as const;
export const GENRES_PAPIER = [["kbis", "Kbis"], ["urssaf", "Attestation URSSAF (vigilance)"], ["fiscale", "Attestation fiscale"], ["assurance", "Assurance"], ["conges_spectacles", "Congés spectacles"], ["licence", "Licence, label"], ["contrat", "Contrat"], ["autre", "Autre"]] as const;
export const NOM_RELANCE = ["Rappel aimable", "Première relance", "Deuxième relance", "Dernière relance", "Mise en demeure"] as const;

/** Les tâches de l'accueil : leur titre, l'écran qui les règle. L'ordre est celui de la base. */
export const TACHES: Record<string, { titre: readonly [string, string]; vue: string; sous?: string; action: string; direction?: boolean }> = {
  facturer: { titre: ["à facturer", "à facturer"], vue: "factures", sous: "preparer", action: "Préparer" }, valider: { titre: ["facture à valider", "factures à valider"], vue: "factures", sous: "valider", action: "Valider" }, emettre: { titre: ["facture à émettre", "factures à émettre"], vue: "factures", sous: "emettre", action: "Émettre" }, relancer: { titre: ["client à relancer", "clients à relancer"], vue: "factures", sous: "suivre", action: "Relancer" },
  controler: { titre: ["facture reçue à contrôler", "factures reçues à contrôler"], vue: "achats", sous: "controler", action: "Contrôler" }, accords: { titre: ["accord attendu d'un chantier", "accords attendus des chantiers"], vue: "achats", sous: "accords", action: "Voir" }, litiges: { titre: ["facture bloquée", "factures bloquées"], vue: "achats", sous: "litiges", action: "Voir" }, payer: { titre: ["facture prête à payer", "factures prêtes à payer"], vue: "achats", sous: "payer", action: "Préparer les paiements" },
  lots_valider: { titre: ["liste de paiements à valider", "listes de paiements à valider"], vue: "achats", sous: "payer", action: "Valider", direction: true }, lots_payer: { titre: ["liste de paiements à faire à la banque", "listes de paiements à faire à la banque"], vue: "achats", sous: "payer", action: "Voir" }, frais: { titre: ["note de frais à contrôler", "notes de frais à contrôler"], vue: "frais", sous: "controler", action: "Contrôler" }, frais_valider: { titre: ["note de frais à valider", "notes de frais à valider"], vue: "frais", sous: "valider", action: "Valider", direction: true },
  frais_rembourser: { titre: ["note de frais à rembourser", "notes de frais à rembourser"], vue: "frais", sous: "rembourser", action: "Voir" }, manques: { titre: ["papier demandé depuis plus de cinq jours", "papiers demandés depuis plus de cinq jours"], vue: "achats", sous: "manques", action: "Voir" }, papiers: { titre: ["papier bientôt périmé", "papiers bientôt périmés"], vue: "reglages", sous: "papiers", action: "Voir" },
};
/** Où en est la facturation d'un devis : ce qui est émis, et ce qui n'est encore que préparé. */
export const partFacturee = (d: { net: number | null; deja: number | null; emis?: number | null }) => { const net = d.net ?? 0, e = d.emis ?? d.deja ?? 0, x = (d.deja ?? 0) - e, p = (v: number) => `${Math.round((100 * v) / net)}${NB}%`; return net <= 0 || d.deja === null ? "" : e > 0.01 ? `${p(e)} facturés${x > 0.01 ? `, ${p(x)} en préparation` : ""}` : x > 0.01 ? `${p(x)} en préparation` : "rien de facturé"; };
/** Une facture réelle ne part jamais sans relecture : ce résumé dit en un mot où on en est. */
export const resumeVerifs = (v: Verif[]) => { const b = v.filter((x) => x.etat === "bloque").length, a = v.filter((x) => x.etat === "attention").length; return b ? { ton: "alerte" as const, texte: n(b, "point bloque", "points bloquent") } : a ? { ton: "orange" as const, texte: n(a, "point à regarder", "points à regarder") } : { ton: "ok" as const, texte: "Tout est bon" }; };

// ——— La relance à écrire : le ton monte d'un cran à chaque fois. Le texte se copie ou s'ouvre dans la messagerie ; rien ne part d'ici. ———
export function mailRelance(f: Pick<FactureLue, "numero" | "le" | "echeance" | "reste" | "nature" | "affaire" | "client" | "retard" | "destinataire">, niveau: number, signature: string): { objet: string; corps: string } {
  const quoi = f.nature === "acompte" ? "facture d'acompte" : f.nature === "solde" ? "facture de solde" : "facture", ligne = `${quoi} n° ${f.numero} du ${jourFr(f.le)}, d'un montant restant de ${euros(f.reste)} TTC`, qui = f.destinataire.destinataire ? `Bonjour ${f.destinataire.destinataire},` : "Bonjour,";
  const objets = [`Votre ${quoi} n° ${f.numero}`, `Première relance : ${quoi} n° ${f.numero}`, `Deuxième relance : ${quoi} n° ${f.numero}`, `Dernière relance avant mise en demeure : ${quoi} n° ${f.numero}`, `Mise en demeure : ${quoi} n° ${f.numero}`];
  const corps = [
    `Sauf erreur de notre part, la ${ligne}, n'est pas encore réglée. Elle ${f.retard > 0 ? "était" : "est"} attendue pour le ${jourFr(f.echeance)}.\n\nPouvez-vous nous indiquer la date du virement ? Si le règlement est déjà parti, ne tenez pas compte de ce message.`,
    `Nous n'avons pas reçu le règlement de la ${ligne}. L'échéance était fixée au ${jourFr(f.echeance)}.\n\nPouvez-vous nous confirmer la date de paiement ? S'il manque un document ou un numéro de commande sur la facture, dites-le-nous : nous corrigeons aussitôt.`,
    `Malgré notre premier message, la ${ligne}, reste impayée ${f.retard} jours après son échéance du ${jourFr(f.echeance)}.\n\nNous vous demandons de procéder au règlement sous huit jours et de nous confirmer la date du virement.`,
    `La ${ligne}, est impayée depuis ${f.retard} jours. Nos deux relances sont restées sans réponse.\n\nSans règlement sous huit jours, nous devrons vous adresser une mise en demeure. Les pénalités de retard et l'indemnité forfaitaire de 40 € pour frais de recouvrement, prévues sur la facture, seront alors appliquées.`,
    `Nous vous mettons en demeure de régler sous huit jours la ${ligne}, échue depuis le ${jourFr(f.echeance)}.\n\nÀ défaut, nous engagerons une procédure de recouvrement.`,
  ];
  const i = Math.max(0, Math.min(4, niveau));
  return { objet: `${objets[i]}, chantier ${titre(f.affaire)}`, corps: `${qui}\n\n${corps[i]}\n\nNous restons à votre disposition.\n\nBien cordialement,\n${signature}` };
}
export function mailFacture(f: Pick<FactureLue, "numero" | "le" | "echeance" | "ttc" | "nature" | "pourcentage" | "affaire" | "destinataire" | "bdc">, signature: string): { objet: string; corps: string } {
  const quoi = f.nature === "acompte" ? `facture d'acompte${f.pourcentage ? ` de ${pct(f.pourcentage)}` : ""}` : f.nature === "solde" ? "facture de solde" : f.nature === "avoir" ? "avoir" : "facture";
  return { objet: `SET UP, ${quoi} n° ${f.numero}, chantier ${titre(f.affaire)}`, corps: `${f.destinataire.destinataire ? `Bonjour ${f.destinataire.destinataire},` : "Bonjour,"}\n\nVous trouverez ci-joint votre ${quoi} n° ${f.numero} du ${jourFr(f.le)}, d'un montant de ${euros(Math.abs(f.ttc))} TTC${f.bdc ? `, selon votre commande ${f.bdc}` : ""}.\n${f.nature === "avoir" ? "" : `\nElle est ${f.echeance === f.le ? "payable dès réception" : `à régler pour le ${jourFr(f.echeance)}`}.\n`}\nS'il manque une mention pour la traiter, dites-le-nous.\n\nBien cordialement,\n${signature}` };
}
export const lienMail = (a: string[] | null | undefined, m: { objet: string; corps: string }) => `mailto:${(a ?? []).map(encodeURIComponent).join(",")}?subject=${encodeURIComponent(m.objet)}&body=${encodeURIComponent(m.corps.replace(/\n/g, "\r\n"))}`;

// ——— Les tableaux pour l'outil comptable ou le cabinet ———
export function tableauAchats(p: Piece[]): (string | number)[][] {
  const t: (string | number)[][] = [["Date", "Fournisseur", "Pièce", "Numéro", "Objet", "Nature", "Chantier", "HT du chantier", "HT", "TVA", "TTC", "Échéance", "État", "Payée le", "Mode"]];
  for (const x of p) { const s = x.genre === "avoir" ? -1 : 1, L = x.chantiers.length ? x.chantiers : [null]; for (const c of L) t.push([jourFr(x.le), x.fournisseur.nom, NOM_GENRE[x.genre], x.numero ?? "", x.objet ?? "", nomCategorie(x.categorie) ?? "", c ? c.numero : x.hors_chantier ? "Frais généraux" : "", c ? s * c.ht : s * (x.ht ?? 0), s * (x.ht ?? 0), s * (x.tva ?? 0), s * (x.ttc ?? 0), x.echeance ? jourFr(x.echeance) : "", NOM_STATUT_PIECE[x.statut], x.paye_le ? jourFr(x.paye_le) : "", nomMode(x.paye_mode) ?? ""]); }
  return t;
}
export function tableauVentes(f: Facture[]): (string | number)[][] {
  return [["Date", "Numéro", "Client", "Chantier", "Objet", "HT", "TVA", "TTC", "Échéance", "État", "Payé", "Reste"], ...f.map((x) => [jourFr(x.le), x.numero ?? "", x.client.nom ?? "", x.affaire.numero, x.objet, x.ht, x.tva, x.ttc, jourFr(x.echeance), NOM_ETAT[x.etat], x.paye, x.reste])];
}
export function tableauFrais(f: Note[]): (string | number)[][] {
  return [["Personne", "Date", "Commerce", "Nature", "Chantier", "HT", "TVA", "TTC", "État"], ...f.map((x) => [x.qui.nom, jourFr(x.le), x.fournisseur, CATEGORIES_FRAIS[x.categorie] ?? x.categorie, x.affaire?.numero ?? x.chantier_libre ?? "", x.ht, x.tva, x.ttc, x.statut === "remboursee" || x.rembourse_le ? "Remboursée" : x.statut === "validee" ? "Validée" : x.statut === "rejetee" ? "Refusée" : x.etat === "ok" ? "Contrôlée" : "En attente"])];
}
export function tableauBilan(d: Dossier): (string | number)[][] {
  const c = d.chiffres, t: (string | number)[][] = [[`Bilan du chantier ${titre(d.affaire)}`], ["Client", d.affaire.client ?? ""], [], ["Vendu HT", c.vendu ?? ""], ["Facturé HT", c.facture ?? ""], ["Encaissé TTC", c.encaisse ?? ""], ["Achats facturés HT", c.achats ?? ""], ["Commandes pas encore facturées HT", c.commande ?? ""], ["Notes de frais", c.frais ?? ""], ["Reste avant main-d'œuvre", c.reste ?? ""], ["Heures faites", c.heures ?? ""], ["Heures du devis", c.heures_devis ?? ""], []];
  t.push(["Achats"], ...tableauAchats(d.pieces.map((p) => ({ ...p, chantiers: [{ ...d.affaire, ht: p.part ?? p.ht ?? 0 }] })))); if (d.frais.length) t.push([], ["Notes de frais"], ...tableauFrais(d.frais)); if (d.factures.length) t.push([], ["Factures au client"], ...tableauVentes(d.factures)); if (d.heures.length) t.push([], ["Heures"], ["Métier", "Heures"], ...d.heures.map((h) => [h.metier, h.heures]));
  return t;
}
