/**
 * Le serveur n'accepte qu'un vrai JPEG de 5 Mo au plus, et en retire ce qui n'est pas l'image : EXIF (dont la position
 * GPS), XMP, IPTC et commentaires. Restent l'image, son profil de couleurs et ses tables.
 */
export const JPEG_MAX = 5 * 1024 * 1024;

/** Les blocs qu'on ne garde pas : APP1 à APP13 sauf APP2 (couleurs), APP15, commentaire. */
const retire = (m: number) => (m >= 0xe1 && m <= 0xed && m !== 0xe2) || m === 0xef || m === 0xfe;
const estDebutImage = (m: number) =>
  m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;

export function nettoyerJpeg(
  octets: Uint8Array,
  max = JPEG_MAX,
): Uint8Array<ArrayBuffer> | null {
  const n = octets.length;
  if (
    n < 20 ||
    n > max ||
    octets[0] !== 0xff ||
    octets[1] !== 0xd8 ||
    octets[n - 2] !== 0xff ||
    octets[n - 1] !== 0xd9
  )
    return null;
  const morceaux: Uint8Array[] = [octets.subarray(0, 2)];
  let i = 2;
  let taille = false;
  while (i + 4 <= n) {
    if (octets[i] !== 0xff) return null;
    const m = octets[i + 1]!;
    if (m === 0xff) {
      i += 1; // bourrage
      continue;
    }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) return null; // rien de tel avant l'image
    const long = (octets[i + 2]! << 8) | octets[i + 3]!;
    if (long < 2 || i + 2 + long > n) return null;
    if (estDebutImage(m)) {
      if (long < 8) return null;
      const h = (octets[i + 5]! << 8) | octets[i + 6]!;
      const l = (octets[i + 7]! << 8) | octets[i + 8]!;
      if (!h || !l) return null;
      taille = true;
    }
    if (m === 0xda) {
      // Début des données de l'image : tout le reste est gardé tel quel.
      if (!taille) return null;
      morceaux.push(octets.subarray(i));
      const sortie = new Uint8Array(morceaux.reduce((t, x) => t + x.length, 0));
      let a = 0;
      for (const x of morceaux) {
        sortie.set(x, a);
        a += x.length;
      }
      return sortie;
    }
    if (!retire(m)) morceaux.push(octets.subarray(i, i + 2 + long));
    i += 2 + long;
  }
  return null;
}
