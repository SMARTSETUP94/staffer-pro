/**
 * Une photo du carnet : un vrai JPEG de 5 Mo au plus, débarrassé de la position et des données du téléphone, rangé dans
 * le stockage privé sous carnet-teintes/. La base n'accepte que ce chemin ; si elle refuse, le fichier ne reste pas.
 */
import { JPEG_MAX, nettoyerJpeg } from "../chantier/jpeg";

export const PAS_UN_JPEG = "Cette photo n’est pas un JPEG lisible (5 Mo au plus).";
export type Stockage = { ranger: (chemin: string, octets: Uint8Array<ArrayBuffer>) => Promise<"neuf" | "deja">; effacer: (chemins: string[]) => Promise<void> };
export type Cible = { photo: string; teinte: string | null; echantillon: string | null };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function lireCible(f: FormData): Cible | null {
  const v = (k: string) => { const x = f.get(k); return typeof x === "string" && UUID.test(x) ? x.toLowerCase() : null; };
  const photo = v("photo_id"), teinte = v("teinte"), echantillon = v("echantillon");
  return photo && Boolean(teinte) !== Boolean(echantillon) ? { photo, teinte, echantillon } : null;
}

export async function deposerPhoto(fichier: unknown, cible: Cible, stockage: Stockage, inscrire: (chemin: string, taille: number) => Promise<unknown>) {
  if (!(fichier instanceof Blob) || fichier.size > JPEG_MAX) return { refus: PAS_UN_JPEG };
  const octets = nettoyerJpeg(new Uint8Array(await fichier.arrayBuffer()));
  if (!octets) return { refus: PAS_UN_JPEG };
  const chemin = `carnet-teintes/${cible.teinte ?? cible.echantillon}/${cible.photo}.jpg`;
  const pose = await stockage.ranger(chemin, octets);
  try {
    await inscrire(chemin, octets.length);
  } catch (e) {
    // La ligne n'est pas écrite : le fichier neuf ne reste pas.
    if (pose === "neuf") await stockage.effacer([chemin]);
    throw e;
  }
  return { ok: true as const };
}

export async function stockageCarnet(): Promise<Stockage> {
  const { ranger, effacer } = await import("../chantier/serveur.server");
  return { ranger, effacer };
}
export const ENTETES_PHOTO = {
  "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "sandbox; default-src 'none'", "Referrer-Policy": "no-referrer",
} as const;
