/**
 * Règles pures du suivi commercial (budget annoncé, raisons de perte, rappels, facturation, stockage, doublons de clients),
 * partagées entre les écrans et le connecteur Claude.
 */
export const PERTE_RAISONS = [
  { value: "prix", label: "Prix" }, { value: "delai", label: "Délai" }, { value: "sans_nouvelles", label: "Sans nouvelles" },
  { value: "projet_annule", label: "Projet annulé" }, { value: "concurrent", label: "Concurrent" }, { value: "client_non_retenu", label: "Client non retenu" },
  { value: "hors_metier", label: "Hors métier" }, { value: "interne", label: "Raison interne" }, { value: "doublon", label: "Doublon" }, { value: "autre", label: "Autre" },
] as const;
export type PerteRaison = (typeof PERTE_RAISONS)[number]["value"];
export const PERTE_VALEURS = PERTE_RAISONS.map((r) => r.value) as [PerteRaison, ...PerteRaison[]];
export const libelleRaison = (v: string | null | undefined) => PERTE_RAISONS.find((r) => r.value === v)?.label ?? null;

export const RAPPEL_TYPES = [
  { value: "prospect", label: "Prospect" }, { value: "ancien_client", label: "Ancien client" }, { value: "agence", label: "Agence" },
  { value: "avis", label: "Demande d’avis" }, { value: "evenement", label: "Évènement" }, { value: "stockage", label: "Stockage" },
  { value: "litige", label: "Désaccord" }, { value: "autre", label: "Autre" },
] as const;
export const TYPES_RAPPEL = RAPPEL_TYPES.map((t) => t.value) as [string, ...string[]];
export const RAPPEL_RESULTATS = [
  { value: "joint", label: "Joint" }, { value: "pas_de_reponse", label: "Pas de réponse" }, { value: "interesse", label: "Intéressé" },
  { value: "pas_interesse", label: "Pas intéressé" }, { value: "a_rappeler", label: "À rappeler" }, { value: "fait", label: "Fait" }, { value: "clos", label: "Clos" },
] as const;
export const RESULTATS_RAPPEL = RAPPEL_RESULTATS.map((t) => t.value) as [string, ...string[]];
export const libelleType = (v: string) => RAPPEL_TYPES.find((t) => t.value === v)?.label ?? v;
export const libelleResultat = (v: string | null) => RAPPEL_RESULTATS.find((t) => t.value === v)?.label ?? v;

export const NATURES_FACTURATION = [
  { value: "acompte", label: "Acompte" }, { value: "situation", label: "Situation" }, { value: "solde", label: "Solde" },
  { value: "total", label: "Totalité" }, { value: "periode", label: "Période" },
] as const;
export const NATURES = NATURES_FACTURATION.map((n) => n.value) as [string, ...string[]];
export const libelleNature = (v: string) => NATURES_FACTURATION.find((n) => n.value === v)?.label ?? v;
export const PERIODICITES = [
  { value: "mensuelle", label: "Mensuelle" }, { value: "trimestrielle", label: "Trimestrielle" },
  { value: "semestrielle", label: "Semestrielle" }, { value: "annuelle", label: "Annuelle" },
] as const;
export const PERIODICITES_VALEURS = PERIODICITES.map((p) => p.value) as [string, ...string[]];

/** Jours entre aujourd'hui et une date (AAAA-MM-JJ) ; négatif si passée. */
export const joursRestants = (fin: string, aujourdhui: string) => Math.round((Date.parse(fin) - Date.parse(aujourdhui)) / 86400000);

type DemandeActive = { nature: string; pourcentage: number | null };
/** Refus prévisible d'une nouvelle demande de facturation (mêmes gardes que la base). */
export function refusDemande(actives: readonly DemandeActive[], nature: string, pourcentage: number | null | undefined): string | null {
  if ((nature === "total" || nature === "solde") && actives.some((d) => d.nature === "total" || d.nature === "solde"))
    return "Une demande « total » ou « solde » existe déjà pour ce devis";
  const somme = actives.reduce((s, d) => s + Number(d.pourcentage ?? 0), 0) + Number(pourcentage ?? 0);
  return somme > 100 ? "La somme des pourcentages demandés dépasse 100 % pour ce devis" : null;
}
/** Montant HT correspondant à la demande ; null si la part n'est pas précisée. */
export function montantDemande(netHt: number | null | undefined, nature: string, pourcentage: number | null | undefined, actives: readonly DemandeActive[]) {
  if (netHt == null) return null;
  const deja = actives.reduce((s, d) => s + Number(d.pourcentage ?? 0), 0);
  const part = pourcentage ?? (nature === "total" ? 100 : nature === "solde" ? Math.max(100 - deja, 0) : null);
  return part == null ? null : Math.round(netHt * part) / 100;
}

export const DOMAINES_NON_PROPRES = new Set(["gmail.com", "googlemail.com", "hotmail.com", "hotmail.fr", "outlook.com", "outlook.fr", "live.com", "live.fr",
  "msn.com", "yahoo.com", "yahoo.fr", "orange.fr", "wanadoo.fr", "free.fr", "sfr.fr", "neuf.fr", "bbox.fr", "numericable.fr", "laposte.net", "icloud.com",
  "me.com", "mac.com", "aol.com", "protonmail.com", "proton.me", "gmx.fr", "gmx.com", "wetransfer.com", "wix-forms.com", "wixforms.com", "crm.wix.com",
  "mailchimp.com", "sendinblue.com", "brevo.com"]);
const FORMES = /\b(sas|sasu|sarl|eurl|sa|sci|snc|scop|scic|selarl|ei|eirl|association|asso|ste|societe|ets|etablissements|groupe|company|ltd|gmbh|inc)\b/g;
/** Nom comparable : sans accents, ponctuation, espaces ni forme juridique. */
export function nomComparable(nom: string | null | undefined) {
  const base = (nom ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
    .replace(/\b([a-z])\.(?=[a-z]\b)/g, "$1").replace(/(\b[a-z]{2,5})\./g, "$1");
  return base.replace(/[^a-z0-9]+/g, " ").replace(FORMES, " ").replace(/\s+/g, "");
}
export function domainesPro(emails: readonly (string | null | undefined)[], domaines: readonly string[] = []) {
  const bruts = [...emails.map((e) => e?.split("@")[1]), ...domaines];
  return [...new Set(bruts.map((d) => d?.trim().toLowerCase().replace(/^@/, "")).filter((d): d is string => !!d && !DOMAINES_NON_PROPRES.has(d)))];
}

export type ClientSuivi = {
  id: string; nom: string; siren: string | null; emails: (string | null)[]; domaines_email: string[];
};
export type Doublon = { id: string; nom: string; raison: "meme_siren" | "meme_nom" | "nom_inclus" | "meme_domaine" };
/** Fiches actives qui pourraient être la même société (une raison par paire, la plus forte ; 5 au plus par fiche). */
export function doublonsClients(clients: readonly ClientSuivi[]) {
  const out = new Map<string, Doublon[]>();
  const fiches = clients.map((c) => ({ c, nom: nomComparable(c.nom), doms: domainesPro(c.emails, c.domaines_email) }));
  const RANG = ["meme_siren", "meme_nom", "meme_domaine", "nom_inclus"] as const;
  for (const a of fiches) {
    const trouves: Doublon[] = [];
    for (const b of fiches) {
      if (a.c.id === b.c.id) continue;
      let raison: Doublon["raison"] | null = null;
      if (a.c.siren && a.c.siren === b.c.siren) raison = "meme_siren";
      else if (a.nom && a.nom === b.nom) raison = "meme_nom";
      else if (a.doms.some((d) => b.doms.includes(d))) raison = "meme_domaine";
      else if (Math.min(a.nom.length, b.nom.length) >= 5 && (a.nom.includes(b.nom) || b.nom.includes(a.nom))) raison = "nom_inclus";
      if (raison) trouves.push({ id: b.c.id, nom: b.c.nom, raison });
    }
    if (trouves.length)
      out.set(a.c.id, trouves.sort((x, y) => RANG.indexOf(x.raison) - RANG.indexOf(y.raison) || x.nom.localeCompare(y.nom, "fr")).slice(0, 5));
  }
  return out;
}

export type LigneSuivi = {
  siret_present: boolean; adresse_presente: boolean; mail_facturation_present: boolean; contact: unknown;
  nb_opportunites: number; nb_en_cours: number; rappel_du: boolean;
  dernier_echange_le: string | null; derniere_commande_le: string | null; derniere_affaire: { date: string | null } | null;
};
export function manquesClient(c: LigneSuivi) {
  return [!c.siret_present && "siret", !c.adresse_presente && "adresse", !c.mail_facturation_present && "mail_facturation", !c.contact && "contact"]
    .filter((x): x is string => !!x);
}
/**
 * À recontacter : un rappel est échu, ou le client a déjà une affaire, aucune opportunité en cours et rien depuis six mois
 * (dernier échange, sinon dernière commande, sinon date de la dernière affaire).
 */
export function aRecontacter(c: LigneSuivi, aujourdhui: string) {
  if (c.rappel_du) return true;
  if (!c.nb_opportunites || c.nb_en_cours) return false;
  const dernier = [c.dernier_echange_le, c.derniere_commande_le, c.derniere_affaire?.date].filter((d): d is string => !!d).sort().at(-1);
  const limite = new Date(`${aujourdhui}T12:00:00Z`);
  limite.setUTCMonth(limite.getUTCMonth() - 6);
  return !dernier || dernier < limite.toISOString().slice(0, 10);
}

/** CSV « Excel français » (séparateur ;, BOM, formules neutralisées). */
export function csv(entetes: readonly string[], lignes: readonly (readonly (string | number | null | undefined)[])[]) {
  const cellule = (v: string | number | null | undefined) => {
    if (v == null) return "";
    if (typeof v === "number") return String(v).replace(".", ",");
    const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "\uFEFF" + [entetes, ...lignes].map((l) => l.map(cellule).join(";")).join("\r\n");
}
