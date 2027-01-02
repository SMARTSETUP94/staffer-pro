/** Dans le navigateur : déposer un fichier dans les documents du chantier, le contrôler, en tirer une vignette. */
import { supabase } from "@/integrations/supabase/client";
import { analyser, empreinte, typeReel } from "./analyse";
import { controler, formatControle, type LigneControle } from "./controle";
import type { Controle } from "./controle-contrat";
import { REGLAGES_VISUELS } from "./reglages";

const TYPES: Record<string, string> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", tif: "image/tiff", tiff: "image/tiff",
  eps: "application/postscript", ai: "application/postscript", zip: "application/zip",
};
export const ACCEPTES = Object.keys(TYPES).map((e) => `.${e}`).join(",");

/** Le fichier devient un document de l'affaire, catégorie « visuel ». Envoyé directement au stockage (gros fichiers). */
export async function deposerVisuel(affaireId: string, fichier: File): Promise<string> {
  const ext = /\.([a-z0-9]+)$/i.exec(fichier.name)?.[1]?.toLowerCase() ?? "";
  const mime = TYPES[ext];
  if (!mime) throw new Error("Format non accepté : PDF, JPEG, PNG, TIFF, EPS, AI ou ZIP.");
  if (!fichier.size) throw new Error("Ce fichier est vide.");
  const { data: session } = await supabase.auth.getUser();
  if (!session.user) throw new Error("Reconnectez-vous avant de déposer.");
  const id = crypto.randomUUID(), chemin = `${affaireId}/${id}.${ext}`;
  const envoi = await supabase.storage.from("affaires-photos").upload(chemin, fichier, { contentType: mime, upsert: false });
  if (envoi.error) throw new Error(/size|exceeded|too large/i.test(envoi.error.message) ? "Fichier trop lourd pour le stockage." : "Envoi du fichier impossible.");
  const ligne = await supabase.from("affaire_documents").insert({
    id, affaire_id: affaireId, storage_path: chemin, filename: fichier.name.slice(0, 200), mime_type: mime, taille_bytes: fichier.size,
    uploaded_by: session.user.id, categorie: "visuel", categorie_source: "humain",
  });
  if (ligne.error) { await supabase.storage.from("affaires-photos").remove([chemin]); throw new Error("Le document n’a pas pu être ajouté au chantier."); }
  return id;
}

const LIMITE_VIGNETTE = 60000;
function enDataUrl(canvas: HTMLCanvasElement) {
  for (const q of [0.7, 0.5, 0.35]) { const u = canvas.toDataURL("image/jpeg", q); if (u.startsWith("data:image/jpeg;base64,") && u.length <= LIMITE_VIGNETTE) return u; }
  return null;
}
function toile(l: number, h: number) {
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(l)); c.height = Math.max(1, Math.round(h));
  const g = c.getContext("2d")!; g.fillStyle = "white"; g.fillRect(0, 0, c.width, c.height);
  return { c, g };
}
async function vignette(octets: Uint8Array): Promise<string | null> {
  try {
    const type = typeReel(octets);
    if (type === "jpeg" || type === "png") {
      const image = await createImageBitmap(new Blob([octets as Uint8Array<ArrayBuffer>], { type: TYPES[type] }));
      const k = Math.min(1, 320 / Math.max(image.width, image.height));
      const { c, g } = toile(image.width * k, image.height * k);
      g.drawImage(image, 0, 0, c.width, c.height); image.close();
      return enDataUrl(c);
    }
    if (type === "pdf") {
      const [pdfjs, travail] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")]);
      pdfjs.GlobalWorkerOptions.workerSrc = travail.default;
      const tache = pdfjs.getDocument({ data: octets.slice() });
      try {
        const page = await (await tache.promise).getPage(1);
        const base = page.getViewport({ scale: 1 });
        const vue = page.getViewport({ scale: 320 / Math.max(base.width, base.height) });
        const { c, g } = toile(vue.width, vue.height);
        await page.render({ canvas: c, canvasContext: g, viewport: vue }).promise;
        return enDataUrl(c);
      } finally { void tache.destroy(); }
    }
  } catch (e) { console.warn("Vignette non faite", e); }
  return null;
}

/** Contrôle un fichier relié : il ne quitte pas le navigateur. */
export async function controlerFichier(url: string, nom: string, taille: number, ligne: LigneControle, nbVisuels: number): Promise<{ controle: Controle; vignette: string | null }> {
  if (taille > REGLAGES_VISUELS.poidsMaxControle)
    return { controle: { niveau: "manuel", phrases: ["Fichier de plus de 60 Mo"], empreinte: "", format: formatControle(ligne) }, vignette: null };
  const reponse = await fetch(url);
  if (!reponse.ok) throw new Error("Fichier indisponible pour le contrôle.");
  const octets = new Uint8Array(await reponse.arrayBuffer());
  const [analyse, sha] = await Promise.all([analyser(octets), empreinte(octets)]);
  return { controle: controler(analyse, ligne, nbVisuels, sha, nom), vignette: await vignette(octets) };
}
