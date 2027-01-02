/**
 * Une photo prise depuis la page : réduite à 2 048 points au plus, en JPEG. Redessinée, elle ne garde ni position GPS ni
 * aucune autre information du téléphone.
 */
export const COTE_MAX = 2048;
export const PHOTO_MAX = 5 * 1024 * 1024;
/** En dessous, on prévient avant d'ouvrir l'appareil photo. */
export const PLACE_MINIMALE = 25 * 1024 * 1024;
export const PLUS_DE_PLACE =
  "Ce téléphone n'a plus de place pour une photo. Libère de la place puis réessaie.";

export async function placePourUnePhoto(): Promise<boolean> {
  try {
    const e = await navigator.storage?.estimate?.();
    if (!e?.quota) return true;
    return e.quota - (e.usage ?? 0) >= PLACE_MINIMALE;
  } catch {
    return true;
  }
}

async function dessin(
  fichier: Blob,
): Promise<{ image: CanvasImageSource; l: number; h: number; fermer: () => void }> {
  try {
    const b = await createImageBitmap(fichier, { imageOrientation: "from-image" });
    return { image: b, l: b.width, h: b.height, fermer: () => b.close() };
  } catch {
    // Certains téléphones ne décodent que par une balise image (HEIC sur iPhone).
    const url = URL.createObjectURL(fichier);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch (e) {
      URL.revokeObjectURL(url);
      throw e;
    }
    return {
      image: img,
      l: img.naturalWidth,
      h: img.naturalHeight,
      fermer: () => URL.revokeObjectURL(url),
    };
  }
}

/** La taille une fois réduite, sans jamais agrandir. */
export function reduite(l: number, h: number, max = COTE_MAX) {
  const k = Math.min(1, max / Math.max(l, h, 1));
  return { l: Math.max(1, Math.round(l * k)), h: Math.max(1, Math.round(h * k)) };
}

/** Lève une erreur si le navigateur ne sait pas lire le fichier (un HEIC sur Android, par exemple). */
export async function enJpeg(fichier: Blob, max = COTE_MAX): Promise<Blob> {
  const d = await dessin(fichier);
  try {
    const t = reduite(d.l, d.h, max);
    const toile = document.createElement("canvas");
    toile.width = t.l;
    toile.height = t.h;
    const ctx = toile.getContext("2d");
    if (!ctx) throw new Error("Image illisible");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, t.l, t.h);
    ctx.drawImage(d.image, 0, 0, t.l, t.h);
    for (const qualite of [0.82, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>((ok) => toile.toBlob(ok, "image/jpeg", qualite));
      if (blob && blob.type === "image/jpeg" && blob.size <= PHOTO_MAX) {
        toile.width = 0;
        return blob;
      }
    }
    throw new Error("Image trop lourde");
  } finally {
    d.fermer();
  }
}
