/** « Demandes et accords » au bureau : types et règles pures, sans accès à la base. */
import type { CopieAccord, CopieCommande, CopieLivraison } from "./page";
import type { Genre, Langue } from "./textes";

export type Reponse = { id: string; cree_le: string; contenu: Record<string, unknown> };
export type Fichier = {
  id: string;
  sens: "montre" | "recu";
  nom: string;
  mime: string;
  taille: number;
  source_document_id: string | null;
  reponse_id: string | null;
};
export type Demande = {
  id: string;
  affaire_id: string;
  genre: Genre;
  langue: Langue;
  titre: string;
  copie: CopieCommande | CopieAccord | CopieLivraison;
  devis_id: string | null;
  piece_id: string | null;
  date_voulue: string | null;
  cree_le: string;
  cree_par: string | null;
  expire_le: string;
  expire: boolean;
  ouvert_le: string | null;
  repondu_le: string | null;
  ferme_le: string | null;
  enregistre_le: string | null;
  enregistre: Record<string, unknown> | null;
  reponses: Reponse[];
  fichiers: Fichier[];
};

export type Etat = "attente" | "repondu" | "a_enregistrer" | "enregistre" | "expire" | "ferme";
export const NOM_ETAT: Record<Etat, string> = {
  attente: "En attente",
  repondu: "Répondu",
  a_enregistrer: "À enregistrer",
  enregistre: "Enregistré",
  expire: "Expiré",
  ferme: "Fermé",
};
export const NOM_GENRE: Record<Genre, string> = {
  commande: "Commande client",
  accord: "Accord client",
  livraison: "Livraison fournisseur",
};

export const derniere = (d: Demande) => d.reponses[d.reponses.length - 1] ?? null;

/** Une réponse reçue prime sur l'expiration et la fermeture : elle reste à traiter. */
export function etatDemande(d: Demande): Etat {
  const r = derniere(d);
  if (!r) return d.ferme_le ? "ferme" : d.expire ? "expire" : "attente";
  if (d.genre === "commande") return d.enregistre_le ? "enregistre" : "a_enregistrer";
  if (d.genre === "accord") {
    if (d.enregistre_le) return "enregistre";
    return r.contenu["decision"] === "changement" ? "a_enregistrer" : "repondu";
  }
  // Livraison : chaque nouvelle réponse redemande un geste.
  if (d.enregistre?.["reponse_id"] === r.id) return "enregistre";
  if (d.piece_id) return "a_enregistrer";
  return r.contenu["type"] === "confirme" && r.contenu["date"] === d.date_voulue
    ? "repondu"
    : "a_enregistrer";
}

/** Le lien accepte-t-il encore une réponse ? */
export const lienOuvert = (d: Demande) =>
  !d.ferme_le && !d.expire && (d.genre === "livraison" || !d.repondu_le);

/** « 3 jours après la date voulue ». */
export function ecartDates(promise: string, voulue: string): string {
  const n = Math.round((Date.parse(promise) - Date.parse(voulue)) / 86_400_000);
  if (n === 0) return "à la date voulue";
  return `${Math.abs(n)} jour${Math.abs(n) > 1 ? "s" : ""} ${n > 0 ? "après" : "avant"} la date voulue`;
}

export type FicheClient = {
  id: string;
  nom: string | null;
  raison_sociale: string | null;
  adresse: string | null;
  code_postal: string | null;
  ville: string | null;
  siren: string | null;
  tva_intracom: string | null;
  emails_facturation: string[] | null;
};
export const CHAMPS_CLIENT = [
  { cle: "raison_sociale", libelle: "Société à facturer", reponse: "societe" },
  { cle: "adresse", libelle: "Adresse", reponse: "adresse" },
  { cle: "code_postal", libelle: "Code postal", reponse: "code_postal" },
  { cle: "ville", libelle: "Ville", reponse: "ville" },
  { cle: "siren", libelle: "SIREN", reponse: "siren" },
  { cle: "tva_intracom", libelle: "Numéro de TVA", reponse: "tva" },
  { cle: "emails_facturation", libelle: "Adresses mail de facturation", reponse: "emails" },
] as const;
export type ChampClient = (typeof CHAMPS_CLIENT)[number]["cle"];

/** Ce que la fiche recevrait si on cochait la ligne. Vide : le client n'a rien dit. */
export function valeurProposee(
  champ: ChampClient,
  contenu: Record<string, unknown>,
): string | string[] {
  const c = CHAMPS_CLIENT.find((x) => x.cle === champ)!;
  const v = contenu[c.reponse];
  if (champ === "emails_facturation")
    return Array.isArray(v) ? v.map((x) => String(x).trim().toLowerCase()) : [];
  const t = String(v ?? "").trim();
  if (champ === "siren") return t.replace(/\s/g, "");
  if (champ === "tva_intracom") return t.replace(/\s/g, "").toUpperCase();
  return t;
}

const plat = (v: unknown) =>
  Array.isArray(v)
    ? v
        .map((x) => String(x).trim().toLowerCase())
        .sort()
        .join(",")
    : String(v ?? "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
export const memeValeur = (a: unknown, b: unknown) => plat(a) === plat(b);

export type Difference = {
  champ: ChampClient;
  libelle: string;
  avant: string | string[] | null;
  apres: string | string[];
};
/** Une ligne par différence ; rien de coché. */
export function differences(fiche: FicheClient, contenu: Record<string, unknown>): Difference[] {
  return CHAMPS_CLIENT.flatMap(({ cle, libelle }) => {
    const apres = valeurProposee(cle, contenu);
    const avant = fiche[cle];
    const sans = (v: unknown) =>
      cle === "siren" || cle === "tva_intracom" ? String(v ?? "").replace(/\s/g, "") : v;
    // La société déjà connue sous son nom courant n'est pas une différence.
    if (
      !apres.length ||
      memeValeur(sans(avant), sans(apres)) ||
      (cle === "raison_sociale" && !avant && memeValeur(fiche.nom, apres))
    )
      return [];
    return [{ champ: cle, libelle, avant, apres }];
  });
}
