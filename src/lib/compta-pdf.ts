/** Lire et dessiner un PDF dans le navigateur (pdf.js). Le fichier ne quitte pas l'appareil pour être lu. */
import { enLignes, type Mot } from "./compta-lecture";

type Pdfjs = typeof import("pdfjs-dist");
let pret: Promise<Pdfjs> | null = null;
const charger = () => (pret ??= (async () => { const p = await import("pdfjs-dist"); p.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default; return p; })());
const ouvrir = async (b: Blob) => (await charger()).getDocument({ data: new Uint8Array(await b.arrayBuffer()) }).promise;
/** Les lignes du PDF, dans l'ordre de la page. « scanne » : il n'y a pas de texte, c'est une image. Six pages au plus : au-delà, ce sont des conditions de vente. */
export async function lignesPdf(b: Blob): Promise<{ lignes: string[]; pages: number; scanne: boolean }> {
  const d = await ouvrir(b), mots: Mot[] = [];
  for (let p = 1; p <= Math.min(6, d.numPages); p++) { const page = await d.getPage(p), t = await page.getTextContent(); for (const i of t.items) { if (!("str" in i) || !i.str.trim()) continue; const [, , c, dd, x, y] = i.transform as number[]; mots.push({ t: i.str, x: x!, y: y!, l: i.width, h: Math.hypot(c!, dd!) || i.height || 9, p }); } page.cleanup(); }
  const lignes = enLignes(mots); return { lignes, pages: d.numPages, scanne: lignes.join("").replace(/\s/g, "").length < 40 };
}
export async function dessinerPdf(b: Blob, dans: HTMLElement, vivant: () => boolean) {
  const d = await ouvrir(b), large = Math.max(280, Math.min(1000, dans.clientWidth - 16)), net = Math.min(2, window.devicePixelRatio || 1);
  for (let p = 1; p <= Math.min(12, d.numPages); p++) {
    if (!vivant()) return; const page = await d.getPage(p), un = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: (large / un.width) * net }), c = document.createElement("canvas"); c.width = Math.round(v.width); c.height = Math.round(v.height); c.style.width = "100%"; c.className = "block rounded-md bg-white shadow-sm"; c.setAttribute("role", "img"); c.setAttribute("aria-label", `Page ${p} sur ${d.numPages}`);
    await page.render({ canvas: c, viewport: v }).promise; if (!vivant()) return; dans.appendChild(c); page.cleanup();
  }
}
/** Une photo de téléphone pèse trop lourd : on la ramène à une taille lisible avant de la déposer. */
export async function preparerFichier(f: File): Promise<File> {
  if (!f.type.startsWith("image/")) return f; const i = await createImageBitmap(f).catch(() => null); if (!i) return f; const e = Math.min(1, 2000 / Math.max(i.width, i.height)); if (e === 1 && f.size < 1_500_000 && /jpe?g|png/.test(f.type)) return f;
  const c = document.createElement("canvas"); c.width = Math.round(i.width * e); c.height = Math.round(i.height * e); c.getContext("2d")!.drawImage(i, 0, 0, c.width, c.height); const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85)); return b ? new File([b], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f;
}
export const enBase64 = async (b: Blob) => { const a = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
