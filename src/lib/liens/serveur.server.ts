/**
 * « Un lien, une question » côté serveur : les habitudes du lot 2.28. La base décide (fonctions `liens_srv_*`, ouvertes
 * au serveur seul) ; les fichiers vivent dans un stockage privé qu'aucun lien signé ne quitte.
 */
import { admin, empreinte } from "@/lib/chantier/serveur.server";
import { nettoyerJpeg } from "@/lib/chantier/jpeg";
import { SCRIPT, STYLE } from "./page";

export const SEAU_LIENS = "liens-externes";
export const FICHIER_MAX = 15 * 1024 * 1024;

/** Sur toutes les réponses : ni référencement, ni cache, ni adresse d'origine transmise. */
export const ENTETES = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
} as const;

export const repondreJson = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...ENTETES, "Content-Type": "application/json" },
  });

const hachage = async (texte: string) =>
  btoa(
    String.fromCharCode(
      ...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte))),
    ),
  );

/**
 * La page n'exécute que son script et son style : tout autre script (dont la mesure d'audience ajoutée par l'hébergeur)
 * et toute ressource d'un autre site sont refusés par le navigateur.
 */
export async function html(page: string, status: number) {
  // « unsafe-inline » ne compte que pour un très vieux téléphone qui ne connaît pas les empreintes ; les autres l'ignorent.
  const csp = `default-src 'none'; script-src 'sha256-${await hachage(SCRIPT)}' 'unsafe-inline'; style-src 'sha256-${await hachage(STYLE)}' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;
  return new Response(page, {
    status,
    headers: {
      ...ENTETES,
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": csp,
    },
  });
}

/** Inconnu, expiré, fermé ou éteint : la réponse prend le même temps. */
export const DUREE_MIN = 600;
export async function patienter(depuis: number, duree = DUREE_MIN) {
  const reste = duree - (Date.now() - depuis);
  if (reste > 0) await new Promise((r) => setTimeout(r, reste));
}

export const adresseAppelant = (request: Request) =>
  request.headers.get("cf-connecting-ip") ??
  request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ??
  "inconnue";

export const JETON = /^[0-9a-f]{64}$/;
export const nouveauJeton = () =>
  [...crypto.getRandomValues(new Uint8Array(32))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
export const empreinteJeton = (jeton: string) => empreinte(new TextEncoder().encode(jeton));

export type Reconnu = {
  mime: "application/pdf" | "image/jpeg" | "image/png";
  ext: "pdf" | "jpg" | "png";
  octets: Uint8Array<ArrayBuffer>;
};

/** PDF, JPEG ou PNG, reconnus à leur contenu et jamais à leur nom. Un JPEG perd ses métadonnées (dont la position). */
export function reconnaitre(octets: Uint8Array<ArrayBuffer>): Reconnu | null {
  if (!octets.length || octets.length > FICHIER_MAX) return null;
  const debut = (...x: number[]) => x.every((v, i) => octets[i] === v);
  if (debut(0x25, 0x50, 0x44, 0x46, 0x2d)) return { mime: "application/pdf", ext: "pdf", octets };
  if (debut(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
    return { mime: "image/png", ext: "png", octets };
  if (debut(0xff, 0xd8, 0xff)) {
    const propre = nettoyerJpeg(octets, FICHIER_MAX);
    return propre ? { mime: "image/jpeg", ext: "jpg", octets: propre } : null;
  }
  return null;
}

export async function ecrireFichier(chemin: string, f: Reconnu) {
  const a = await admin();
  const { error } = await a.storage
    .from(SEAU_LIENS)
    .upload(chemin, f.octets, { contentType: f.mime, upsert: false });
  if (error && !/exist|duplicate/i.test(error.message)) throw new Error(error.message);
}

export async function lireObjet(chemin: string, seau: string = SEAU_LIENS) {
  const a = await admin();
  const { data, error } = await a.storage.from(seau).download(chemin);
  return error || !data ? null : new Uint8Array(await data.arrayBuffer());
}

export async function effacerFichiers(chemins: string[], seau: string = SEAU_LIENS) {
  if (!chemins.length) return;
  const a = await admin();
  await a.storage.from(seau).remove(chemins);
}

export const disposition = (forme: "inline" | "attachment", nom: string) =>
  `${forme}; filename*=UTF-8''${encodeURIComponent(nom)}`;
