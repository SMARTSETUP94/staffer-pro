/** Côté serveur : les droits viennent de la base ; les fichiers vont dans des stockages privés, sans lien ni chemin rendu. */
import { getRequest } from "@tanstack/react-start/server";
import { admin, appelant, srv } from "@/lib/chantier/serveur.server";
import { typeReel } from "@/lib/devis/documents-fournisseurs";
import type { Urgence } from "./regles";

const SEAU_CONTROLES = "documents-fournisseurs";
const SEAU_DOCUMENTS = "affaires-photos";
export const TAILLE_MAX_BORDEREAU = 10 * 1024 * 1024;

const octetsDe = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const empreinte = async (o: Uint8Array<ArrayBuffer>) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", o))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
/** « deja » : le même envoi est déjà arrivé (le nom porte l'empreinte du contenu). */
async function ranger(seau: string, chemin: string, octets: Uint8Array<ArrayBuffer>, mime: string): Promise<"neuf" | "deja"> {
  const a = await admin();
  const { error } = await a.storage.from(seau).upload(chemin, octets, { contentType: mime, upsert: false });
  if (!error) return "neuf";
  if (/exist|duplicate/i.test(error.message)) return "deja";
  throw new Error("Le dépôt a échoué. Réessayez.");
}
const effacer = async (seau: string, chemin: string) => { await (await admin()).storage.from(seau).remove([chemin]); };

async function ecran() {
  const { screenContext } = await import("@/lib/fabrication/ecran-runtime.server");
  return screenContext();
}
export async function urgenceEcran(): Promise<Urgence | null> {
  const { hash } = await ecran();
  return (await srv<Urgence>("securite_srv_ecran", { _empreinte: hash })).valeur;
}
export async function signalerEcran(cle: string, le: string) {
  const { screenWriteGuard } = await import("@/lib/fabrication/ecran-runtime.server");
  screenWriteGuard();
  const { hash } = await ecran();
  const r = await srv<{ ok?: boolean; refus?: string }>("securite_srv_ecran_signaler", { _empreinte: hash, _cle: cle, _le: le });
  return r.refus ? { refus: r.refus } : r.valeur;
}

type Compte = { rpc: (n: string, a?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }> };
export async function deposerBordereauServeur(
  compte: Compte,
  d: { controle: string; cle: string; fait_le: string; par_qui: string; fichier: { base64: string } | null },
): Promise<{ deja: boolean }> {
  const droit = await compte.rpc("securite_controle_droit");
  if (droit.error || droit.data !== true) throw new Error("Accès refusé");
  let chemin: string | null = null, mime: string | null = null, neuf = false;
  if (d.fichier) {
    const octets = octetsDe(d.fichier.base64);
    if (!octets.length || octets.length > TAILLE_MAX_BORDEREAU) throw new Error("Fichier trop lourd : 10 Mo au plus.");
    // Le contenu, pas le nom.
    const t = typeReel(octets);
    if (!t) throw new Error("Une photo JPG ou PNG, ou un PDF, s'il vous plaît.");
    chemin = `securite/controles/${d.controle}/${d.cle}-${await empreinte(octets)}.${t.ext}`;
    mime = t.mime;
    neuf = (await ranger(SEAU_CONTROLES, chemin, octets, t.mime)) === "neuf";
  }
  const r = await compte.rpc("securite_controle_faire", { _controle: d.controle, _cle: d.cle, _fait_le: d.fait_le, _par_qui: d.par_qui, _chemin: chemin, _mime: mime });
  const v = r.data as { deja?: boolean; garde?: boolean } | null;
  if (neuf && chemin && (r.error || v?.garde !== true)) await effacer(SEAU_CONTROLES, chemin).catch(() => undefined);
  if (r.error) throw new Error(r.error.message);
  return { deja: v?.deja === true };
}

export async function lireBordereauServeur(compte: string, fait: string) {
  const { valeur } = await srv<{ chemin: string; mime: string; nom: string }>("securite_srv_controle_fichier", { _compte: compte, _fait: fait });
  if (!valeur) throw new Error("Document introuvable.");
  const { data, error } = await (await admin()).storage.from(SEAU_CONTROLES).download(valeur.chemin);
  if (error || !data) throw new Error("Le document ne se lit pas. Réessayez.");
  const octets = new Uint8Array(await data.arrayBuffer());
  let binaire = "";
  for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return { base64: btoa(binaire), mime: valeur.mime, nom: valeur.nom };
}

export async function rangerPermis(d: { permis: string; ronde: boolean; base64: string; jeton: string | null }): Promise<{ id: string }> {
  let compte: string | null = null;
  if (!d.jeton) {
    const qui = await appelant(getRequest());
    if (!qui?.compte) throw new Error("Accès refusé");
    compte = qui.compte;
  }
  const args = { _jeton: d.jeton, _compte: compte, _id: d.permis };
  const droit = (await srv<{ affaire_id: string; ronde: boolean }>("securite_srv_permis_droit", args)).valeur;
  if (!droit || (d.ronde && !droit.ronde)) throw new Error("Accès refusé");
  const octets = octetsDe(d.base64);
  if (!octets.length || octets.length > 5 * 1024 * 1024 || typeReel(octets)?.ext !== "pdf") throw new Error("Le PDF est illisible.");
  const chemin = `${droit.affaire_id}/securite/permis-${d.permis}${d.ronde ? "-ronde" : ""}-${await empreinte(octets)}.pdf`;
  const neuf = (await ranger(SEAU_DOCUMENTS, chemin, octets, "application/pdf")) === "neuf";
  const r = (await srv<{ id: string; deja?: boolean }>("securite_srv_permis_ranger", { ...args, _ronde: d.ronde, _chemin: chemin, _taille: octets.length })).valeur;
  if (neuf && (!r || r.deja)) await effacer(SEAU_DOCUMENTS, chemin).catch(() => undefined);
  if (!r) throw new Error("Le PDF n'a pas pu être rangé. Réessayez.");
  return { id: r.id };
}
