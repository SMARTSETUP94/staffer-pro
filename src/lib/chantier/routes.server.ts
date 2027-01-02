/** Les quatre adresses serveur de « Mon chantier », testables sans le routeur. */
import {
  admin,
  appelant,
  clientCompte,
  effacer,
  effacerOrphelins,
  empreinte,
  formulaire,
  introuvable,
  json,
  ranger,
  servir,
  srv,
  SEAU,
  UUID,
} from "./serveur.server";
import { JPEG_MAX, nettoyerJpeg } from "./jpeg";

const PAS_UN_JPEG = "Cette photo n'est pas un JPEG lisible (5 Mo au plus).";
/** Le formulaire entier : la photo et quelques champs. */
const FORMULAIRE_MAX = JPEG_MAX + 16 * 1024;

/** GET ?document=… ou ?envoi=… : un plan visible, ou (au bureau) une photo reçue. */
export async function lireFichier(request: Request): Promise<Response> {
  const q = new URL(request.url).searchParams;
  const document = q.get("document");
  const envoi = q.get("envoi");
  const qui = await appelant(request);
  if (
    !qui ||
    (!document && !envoi) ||
    (document && !UUID.test(document)) ||
    (envoi && !UUID.test(envoi))
  )
    return introuvable();
  const { valeur } = await srv<{ chemin: string; mime: string; nom: string }>(
    "chantier_srv_fichier",
    {
      _jeton: qui.jeton,
      _compte: qui.compte,
      _document: document,
      _envoi: envoi,
    },
  );
  return valeur ? servir(valeur.chemin, valeur.mime, valeur.nom) : introuvable();
}

type ReponseEnvoi = {
  ok?: boolean;
  refus?: string;
  rejoue?: boolean;
  controle?: boolean;
  affaire_id?: string;
  id?: string;
};

/** POST formulaire « envoi » (JSON) et « photo » facultative : une fois par clé. */
export async function recevoirEnvoi(request: Request): Promise<Response> {
  const qui = await appelant(request);
  if (!qui) return introuvable();
  const f = await formulaire(request, FORMULAIRE_MAX);
  const texte = f?.get("envoi");
  if (!f || typeof texte !== "string" || texte.length > 4000) return introuvable();
  let envoi: Record<string, unknown>;
  try {
    envoi = JSON.parse(texte) as Record<string, unknown>;
  } catch {
    return introuvable();
  }
  const photo = f.get("photo");
  let octets: Uint8Array<ArrayBuffer> | null = null;
  delete envoi["empreinte"];
  if (photo instanceof Blob) {
    octets =
      photo.size <= JPEG_MAX ? nettoyerJpeg(new Uint8Array(await photo.arrayBuffer())) : null;
    if (!octets) {
      // Avant de dire pourquoi : le hors ligne doit être ouvert pour cette personne.
      const ouvert = await srv<ReponseEnvoi>("chantier_srv_envoi", {
        _jeton: qui.jeton,
        _compte: qui.compte,
        _envoi: { ...envoi, empreinte: "0".repeat(64) },
        _fichier: null,
        _taille: null,
        _controle: true,
      });
      return ouvert.valeur ? json({ refus: PAS_UN_JPEG }) : introuvable();
    }
    envoi["empreinte"] = await empreinte(octets);
  }
  const appel = (fichier: string | null, controle: boolean) =>
    srv<ReponseEnvoi>("chantier_srv_envoi", {
      _jeton: qui.jeton,
      _compte: qui.compte,
      _envoi: envoi,
      _fichier: fichier,
      _taille: fichier ? octets!.length : null,
      _controle: controle,
    });
  const avant = await appel(null, true);
  if (!avant.valeur) return avant.refus ? json({ refus: avant.refus }) : introuvable();
  if (avant.valeur.refus || avant.valeur.rejoue) return json(avant.valeur);
  let chemin: string | null = null;
  let neuf = false;
  if (octets) {
    chemin = `chantier-envois/${avant.valeur.affaire_id}/${String(envoi["cle"]).toLowerCase()}-${String(envoi["empreinte"]).slice(0, 16)}.jpg`;
    neuf = (await ranger(chemin, octets)) === "neuf";
  }
  const r = await appel(chemin, false);
  if (!r.valeur || r.valeur.refus) {
    // La ligne n'est pas écrite : le fichier ne reste pas.
    if (neuf && chemin) await effacer([chemin]);
    if (!r.valeur) return r.refus ? json({ refus: r.refus }) : introuvable();
  }
  await effacerOrphelins();
  return json(r.valeur);
}

/** POST « document », « sans_prix » et « photo » (le JPEG fait par le navigateur) : allumer un HEIC. */
export async function allumerHeic(request: Request): Promise<Response> {
  const qui = await appelant(request);
  if (!qui || !qui.compte) return introuvable();
  const f = await formulaire(request, FORMULAIRE_MAX);
  const document = f?.get("document");
  const photo = f?.get("photo");
  if (!f || typeof document !== "string" || !UUID.test(document) || !(photo instanceof Blob))
    return introuvable();
  const sansPrix = f.get("sans_prix") === "oui";
  const appel = (chemin: string | null, taille: number | null) =>
    srv<unknown>("chantier_srv_document_allumer", {
      _compte: qui.compte,
      _document: document,
      _sans_prix: sansPrix,
      _jpeg_chemin: chemin,
      _jpeg_taille: taille,
    });
  const avant = await appel(null, null);
  if (!avant.valeur) return avant.refus ? json({ refus: avant.refus }) : introuvable();
  const octets =
    photo.size <= JPEG_MAX ? nettoyerJpeg(new Uint8Array(await photo.arrayBuffer())) : null;
  if (!octets) return json({ refus: PAS_UN_JPEG });
  const chemin = `chantier-visibles/${document.toLowerCase()}/${crypto.randomUUID()}.jpg`;
  await ranger(chemin, octets);
  const r = await appel(chemin, octets.length);
  if (!r.valeur) {
    await effacer([chemin]);
    return r.refus ? json({ refus: r.refus }) : introuvable();
  }
  await effacerOrphelins();
  return json(r.valeur);
}

/** POST { envoi } : ranger une photo reçue dans les documents de l'affaire, avec les droits du compte. */
export async function rangerPhoto(request: Request): Promise<Response> {
  const qui = await appelant(request);
  if (!qui || !qui.compte) return introuvable();
  const corps = (await request.json().catch(() => null)) as { envoi?: unknown } | null;
  const envoi = typeof corps?.envoi === "string" && UUID.test(corps.envoi) ? corps.envoi : null;
  if (!envoi) return introuvable();
  const { valeur: v } = await srv<{
    affaire_id: string;
    fichier: string;
    taille: number;
    categorie: string | null;
    nom: string;
    description: string | null;
  }>("chantier_srv_ranger", { _compte: qui.compte, _envoi: envoi });
  if (!v) return introuvable();
  const id = crypto.randomUUID();
  const chemin = `${v.affaire_id}/${id}.jpg`;
  const a = await admin();
  const copie = await a.storage.from(SEAU).copy(v.fichier, chemin);
  if (copie.error) return json({ refus: "La photo n'a pas pu être copiée. Réessayez." });
  const moi = clientCompte(qui.session);
  // Le document s'ajoute avec les droits du compte, comme un envoi depuis l'onglet Documents.
  const ajout = await moi.from("affaire_documents").insert({
    id,
    affaire_id: v.affaire_id,
    storage_path: chemin,
    filename: v.nom,
    mime_type: "image/jpeg",
    taille_bytes: v.taille,
    uploaded_by: qui.compte,
    categorie: v.categorie,
    categorie_source: v.categorie ? "regle" : null,
    description: v.description,
  });
  if (ajout.error) {
    await effacer([chemin]);
    return json({ refus: "Vous n'avez pas le droit d'ajouter un document à cette affaire." });
  }
  const { data, error } = await moi.rpc(
    "chantier_envoi_ranger" as never,
    { _envoi: envoi, _document: id } as never,
  );
  if (error) {
    await moi.rpc("soft_delete_affaire_document", { _id: id });
    await effacer([chemin]);
    return json({ refus: error.message });
  }
  return json({ recus: data });
}
