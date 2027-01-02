/* eslint-disable @typescript-eslint/no-explicit-any -- Les types générés ignorent ces tables tant que la proposition n'est pas appliquée. */
/**
 * Les gestes du bureau. La base vérifie les droits sur l'affaire (fonctions `liens_srv_*`) ; le bon de commande, le
 * document et la fiche client passent par les chemins existants, avec les droits de la personne (`db` est son propre
 * client) ; la date promise par la seule fonction étroite de la proposition. Rien ne s'applique tout seul.
 */
import { empreinte, srv } from "@/lib/chantier/serveur.server";
import {
  ecrireFichier,
  effacerFichiers,
  empreinteJeton,
  lireObjet,
  nouveauJeton,
  reconnaitre,
} from "./serveur.server";
import { effacerOrphelinsLiens } from "./routes.server";
import {
  CHAMPS_CLIENT,
  memeValeur,
  valeurProposee,
  type ChampClient,
  type Demande,
  type FicheClient,
} from "./regles";
import type { Genre, Langue } from "./textes";

/** Le client de base de la personne connectée (ses droits), en forme libre : les types générés ignorent ces tables. */
export type Contexte = { compte: string; db: any };
const DOCUMENTS = "affaires-photos";

type Refus = { refus: string };
const refus = (r: string): Refus => ({ refus: r });

/** Une fonction du serveur : le refus de la base est rendu tel quel, l'absence du SQL vaut « indisponible ». */
async function base<T>(nom: string, args: Record<string, unknown>): Promise<T | Refus | null> {
  const r = await srv<T>(nom, args);
  return r.refus ? refus(r.refus) : r.valeur;
}
export const estRefus = (x: unknown): x is Refus =>
  typeof x === "object" && x !== null && "refus" in x;

export const droits = (c: Contexte, affaireId: string) =>
  base<{ genres: Genre[] }>("liens_srv_droits", { _compte: c.compte, _affaire: affaireId });

export const formulaireDemande = (c: Contexte, affaireId: string) =>
  base<Formulaire>("liens_srv_formulaire", { _compte: c.compte, _affaire: affaireId });

export type Formulaire = {
  genres: Genre[];
  affaire: { numero: string; nom: string; lieu: string | null };
  devis: { id: string; numero: string; version: number; le: string | null }[];
  documents: { id: string; nom: string; categorie: string | null; mime: string; taille: number }[];
  commandes: {
    id: string;
    numero: string | null;
    objet: string | null;
    fournisseur: string;
    le: string;
    promis_le: string | null;
  }[];
  emetteur: { societe: string; adresse: string; siret: string | null; tva: string | null } | null;
};

export type ClientAffaire =
  | { etat: "ok"; fiche: FicheClient }
  | { etat: "aucune" | "inaccessible" };

async function ficheClient(db: any, affaireId: string): Promise<ClientAffaire> {
  const a = await db.from("affaires").select("client_id").eq("id", affaireId).maybeSingle();
  if (a.error) return { etat: "inaccessible" };
  if (!a.data?.client_id) return { etat: "aucune" };
  const f = await db
    .from("clients")
    .select("id,nom,raison_sociale,adresse,code_postal,ville,siren,tva_intracom,emails_facturation")
    .eq("id", a.data.client_id)
    .maybeSingle();
  return f.error || !f.data ? { etat: "inaccessible" } : { etat: "ok", fiche: f.data };
}

export async function liste(c: Contexte, affaireId: string) {
  const r = await base<{ genres: Genre[]; demandes: Demande[] }>("liens_srv_liste", {
    _compte: c.compte,
    _affaire: affaireId,
  });
  if (!r || estRefus(r)) return null;
  await effacerOrphelinsLiens();
  const commande = r.demandes.some((d) => d.genre === "commande" && d.reponses.length);
  return { ...r, client: commande ? await ficheClient(c.db, affaireId) : null };
}

export type Saisie = {
  affaireId: string;
  genre: Genre;
  donnees: Record<string, unknown>;
};
type Preparation = {
  copie: Record<string, unknown>;
  documents: { id: string; chemin: string; mime: string; nom: string; taille: number }[];
};
const preparer = (c: Contexte, s: Saisie) =>
  base<Preparation>("liens_srv_preparer", {
    _compte: c.compte,
    _affaire: s.affaireId,
    _genre: s.genre,
    _donnees: s.donnees,
  });
const indisponible = refus("Les liens ne sont pas disponibles.");

/** La page telle que l'autre la verra : la copie construite par la base, avant tout lien. */
export async function apercu(c: Contexte, s: Saisie) {
  const p = await preparer(c, s);
  if (!p) return indisponible;
  return estRefus(p) ? p : { copie: p.copie };
}

export async function creer(
  c: Contexte,
  s: Saisie & { langue: Langue; jours: number; vu: Record<string, unknown> },
): Promise<Refus | { jeton: string; id: string; expire_le: string }> {
  const p = await preparer(c, s);
  if (!p) return indisponible;
  if (estRefus(p)) return p;
  const dossier = crypto.randomUUID();
  const fichiers: Record<string, unknown>[] = [];
  const chemins: string[] = [];
  let cree = false;
  try {
    for (const d of p.documents) {
      const octets = await lireObjet(d.chemin, DOCUMENTS);
      if (!octets) return refus(`« ${d.nom} » est illisible : rouvrez-le dans les documents.`);
      const f = reconnaitre(octets);
      if (!f || f.mime !== d.mime)
        return refus(`« ${d.nom} » n'est pas un PDF, JPEG ou PNG lisible de 15 Mo au plus.`);
      const chemin = `montre/${dossier}/${crypto.randomUUID()}.${f.ext}`;
      await ecrireFichier(chemin, f);
      chemins.push(chemin);
      fichiers.push({
        document_id: d.id,
        chemin,
        mime: f.mime,
        taille: f.octets.length,
        empreinte: await empreinte(f.octets),
        source_empreinte: await empreinte(octets),
      });
    }
    // Le jeton ne part qu'ici, une fois : la base n'en garde que l'empreinte.
    const jeton = nouveauJeton();
    const r = await base<{ id: string; expire_le: string }>("liens_srv_creer", {
      _compte: c.compte,
      _affaire: s.affaireId,
      _genre: s.genre,
      _langue: s.langue,
      _jours: s.jours,
      _donnees: s.donnees,
      _vu: s.vu,
      _empreinte: await empreinteJeton(jeton),
      _fichiers: fichiers,
    });
    if (!r) return indisponible;
    if (estRefus(r)) return r;
    cree = true;
    return { jeton, ...r };
  } finally {
    if (!cree) await effacerFichiers(chemins);
  }
}

export const fermer = (c: Contexte, id: string) =>
  base<{ ok: true }>("liens_srv_fermer", { _compte: c.compte, _id: id });

type Une = Demande & {
  sources: { fichier_id: string; empreinte: string; chemin: string | null; supprime: boolean }[];
};
const une = (c: Contexte, id: string) => base<Une>("liens_srv_une", { _compte: c.compte, _id: id });

/** Les fichiers d'un accord dont le document d'origine n'est plus le même. */
export async function verifierFichiers(c: Contexte, id: string) {
  const d = await une(c, id);
  if (!d || estRefus(d)) return d ?? indisponible;
  const changes: string[] = [];
  for (const s of d.sources) {
    const octets = s.supprime || !s.chemin ? null : await lireObjet(s.chemin, DOCUMENTS);
    if (!octets || (await empreinte(octets)) !== s.empreinte) changes.push(s.fichier_id);
  }
  return { changes };
}

export type Enregistrement = {
  id: string;
  numero: string;
  mentions: string;
  /** Les fichiers reçus à ranger dans les documents de l'affaire. */
  ranger: string[];
  /** Les lignes cochées, avec la valeur de la fiche que la personne avait sous les yeux. */
  client: { champ: ChampClient; avant: string | string[] | null }[];
};
const jourParis = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));

export async function enregistrerCommande(
  c: Contexte,
  e: Enregistrement,
): Promise<Refus | { ok: true; alerte: string | null }> {
  const d = await une(c, e.id);
  if (!d) return indisponible;
  if (estRefus(d)) return d;
  const reponse = d.reponses[d.reponses.length - 1];
  if (d.genre !== "commande" || !reponse) return refus("Aucune réponse à enregistrer.");
  if (d.enregistre_le) return refus("Cette réponse est déjà enregistrée.");

  // 1. La fiche client d'abord : si elle a changé entre-temps, rien n'est écrit.
  const patch: Record<string, unknown> = {};
  let clientId = "";
  if (e.client.length) {
    const f = await ficheClient(c.db, d.affaire_id);
    if (f.etat !== "ok") return refus("La fiche client n'est pas accessible.");
    clientId = f.fiche.id;
    for (const { champ, avant } of e.client) {
      if (!CHAMPS_CLIENT.some((x) => x.cle === champ)) return refus("Champ inconnu.");
      if (!memeValeur(f.fiche[champ], avant))
        return refus("La fiche client a changé entre-temps : relisez les différences.");
      // La valeur vient de la réponse, jamais du navigateur.
      const apres = valeurProposee(champ, reponse.contenu);
      if (apres.length) patch[champ] = apres;
    }
  }

  // 2. Le numéro est vérifié avant le premier dépôt, avec les droits de la personne.
  const numero = e.numero.trim();
  if (numero) {
    const existants = await c.db
      .from("affaire_bons_commande")
      .select("numero")
      .eq("affaire_id", d.affaire_id)
      .is("annule_le", null);
    if (existants.error) return refus("Le numéro du bon de commande n'a pas pu être vérifié.");
    const normalise = (x: string) => x.trim().toLowerCase();
    if (
      (existants.data ?? []).some(
        (b: { numero: string | null }) =>
          typeof b.numero === "string" && normalise(b.numero) === normalise(numero),
      )
    )
      return refus(`Le bon de commande ${numero} est déjà enregistré sur cette affaire`);
  }

  // 3. Les fichiers rangés dans les documents de l'affaire, seulement sur ce clic.
  const ranges: { id: string; chemin: string }[] = [];
  const defaire = async () => {
    let reste = false;
    for (const r of ranges) {
      // La lecture de la table exige deleted_at IS NULL : seul ce chemin existant peut retirer la ligne.
      const retrait = await c.db.rpc("soft_delete_affaire_document", { _id: r.id });
      if (retrait.error) {
        reste = true;
        continue;
      }
      await c.db.storage.from(DOCUMENTS).remove([r.chemin]);
    }
    return reste;
  };
  const refusApresDefaire = async (message: string) =>
    (await defaire())
      ? refus(`${message} Le fichier reçu est resté dans les documents de l'affaire : retirez-le à la main.`)
      : refus(message);
  for (const id of e.ranger) {
    const fichier = d.fichiers.find((f) => f.id === id && f.sens === "recu");
    if (!fichier) return refusApresDefaire("Fichier inconnu.");
    const info = await base<{ chemin: string; mime: string; nom: string }>(
      "liens_srv_bureau_fichier",
      { _compte: c.compte, _fichier: id },
    );
    const octets = info && !estRefus(info) ? await lireObjet(info.chemin) : null;
    if (!info || estRefus(info) || !octets) return refusApresDefaire("Fichier illisible.");
    const chemin = `${d.affaire_id}/bons/${crypto.randomUUID()}.${info.chemin.split(".").pop()}`;
    const depot = await c.db.storage
      .from(DOCUMENTS)
      .upload(chemin, octets, { contentType: info.mime, upsert: false });
    if (depot.error) return refusApresDefaire("Le fichier n'a pas pu être rangé.");
    const ligne = await c.db
      .from("affaire_documents")
      .insert({
        affaire_id: d.affaire_id,
        storage_path: chemin,
        filename: info.nom,
        mime_type: info.mime,
        taille_bytes: octets.length,
        uploaded_by: c.compte,
        description: "Bon de commande reçu par lien (fichier de l'extérieur)",
      })
      .select("id")
      .single();
    if (ligne.error || !ligne.data) {
      // Sans ligne, la personne n'a pas le droit de retirer l'objet : le client du serveur le fait.
      await effacerFichiers([chemin], DOCUMENTS);
      return refusApresDefaire("Le fichier n'a pas pu être rangé dans les documents.");
    }
    ranges.push({ id: ligne.data.id, chemin });
  }

  // 4. Le bon de commande, par la fonction existante (le filet si un autre enregistrement est passé entre-temps).
  let bon: string | null = null;
  if (numero) {
    const r = await c.db.rpc("bon_commande_enregistrer", {
      _affaire_id: d.affaire_id,
      _numero: numero,
      _date_reception: jourParis(reponse.cree_le),
      _devis_id: d.devis_id,
      _mentions_facture: e.mentions.trim() || null,
      _document_id: ranges[0]?.id ?? null,
      _note: "Reçu par lien",
    });
    if (r.error) return refusApresDefaire(r.error.message);
    bon = r.data?.bon_commande_id ?? null;
  }

  // 5. La fiche client, par le chemin existant (droits de la personne).
  let alerte: string | null = null;
  if (Object.keys(patch).length) {
    const r = await c.db.from("clients").update(patch).eq("id", clientId).select("id");
    if (r.error || !r.data?.length)
      alerte = `La fiche client n'a pas été modifiée${r.error ? ` : ${r.error.message}` : " (droits insuffisants)"}.`;
  }

  const note = await base("liens_srv_enregistrer", {
    _compte: c.compte,
    _id: d.id,
    _quoi: {
      bon_commande_id: bon,
      numero: numero || null,
      champs: alerte ? [] : Object.keys(patch),
      documents: ranges.map((r) => r.id),
    },
  });
  if (estRefus(note)) return note;
  return { ok: true, alerte };
}

/** « C'est traité » : un accord avec changement demandé, ou une livraison sans commande en comptabilité. */
export async function traiter(c: Contexte, id: string) {
  const d = await une(c, id);
  if (!d || estRefus(d)) return d ?? indisponible;
  const r = d.reponses[d.reponses.length - 1];
  if (!r || d.genre === "commande") return refus("Rien à noter.");
  return base<{ ok: true }>("liens_srv_enregistrer", {
    _compte: c.compte,
    _id: id,
    _quoi: { reponse_id: r.id, traite: true },
  });
}

/** La base n'écrit que la date promise, et seulement d'après la dernière réponse (droits de la demande). */
export const noterDatePromise = async (c: Contexte, id: string, reponseId: string) =>
  (await base<{ ok: true }>("liens_srv_noter_date", {
    _compte: c.compte,
    _id: id,
    _reponse: reponseId,
  })) ?? indisponible;
