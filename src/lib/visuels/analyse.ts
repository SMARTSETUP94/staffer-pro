/**
 * Lire un fichier reçu, sans l'envoyer nulle part : type d'après son contenu, formats, images, polices.
 * Tourne dans le navigateur (et dans les essais). La bibliothèque PDF n'est chargée qu'au besoin.
 */
import type { PDFDict as Dictionnaire } from "pdf-lib";
import { REGLAGES_VISUELS } from "./reglages";
import type { Analyse, Image, Page } from "./controle-contrat";

const MM = 25.4 / 72;
const ascii = (b: Uint8Array, debut: number, n: number) => String.fromCharCode(...b.subarray(debut, debut + n));

export function typeReel(b: Uint8Array): "pdf" | "jpeg" | "png" | null {
  if (ascii(b, 0, 1024).includes("%PDF-")) return "pdf";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x89 && ascii(b, 1, 3) === "PNG") return "png";
  return null;
}

const ABIME = "Fichier abîmé ou incomplet";

function lirePng(b: Uint8Array): Analyse {
  const vue = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 45 || ascii(b, 12, 4) !== "IHDR" || !ascii(b, Math.max(0, b.length - 64), 64).includes("IEND")) return { genre: "illisible", raison: ABIME };
  const px = vue.getUint32(16), py = vue.getUint32(20), type = b[25]!;
  if (!px || !py) return { genre: "illisible", raison: ABIME };
  return { genre: "image", type: "png", px, py, couleur: type === 2 || type === 6 || type === 3 ? "rvb" : "autre" };
}

/** Orientation EXIF 5 à 8 : la photo s'affiche tournée d'un quart de tour. */
function tournee(b: Uint8Array, debut: number, fin: number) {
  if (ascii(b, debut, 6) !== "Exif\0\0") return false;
  const t = debut + 6, petit = ascii(b, t, 2) === "II";
  const vue = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (t + 10 > fin) return false;
  const ifd = t + vue.getUint32(t + 4, petit);
  if (ifd + 2 > fin) return false;
  const n = vue.getUint16(ifd, petit);
  for (let i = 0; i < n && ifd + 14 + i * 12 <= fin; i++) {
    const e = ifd + 2 + i * 12;
    if (vue.getUint16(e, petit) === 0x0112) return vue.getUint16(e + 8, petit) >= 5;
  }
  return false;
}

function lireJpeg(b: Uint8Array): Analyse {
  let i = 2, quart = false, taille: { px: number; py: number; n: number } | null = null;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return { genre: "illisible", raison: ABIME };
    const m = b[i + 1]!;
    if (m === 0xff) { i++; continue; }
    if (m === 0xda) break;
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd9)) { i += 2; continue; }
    const long = (b[i + 2]! << 8) | b[i + 3]!;
    if (long < 2 || i + 2 + long > b.length) return { genre: "illisible", raison: ABIME };
    if (m === 0xe1) quart = quart || tournee(b, i + 4, i + 2 + long);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc)
      taille = { py: (b[i + 5]! << 8) | b[i + 6]!, px: (b[i + 7]! << 8) | b[i + 8]!, n: b[i + 9]! };
    i += 2 + long;
  }
  // La fin d'image doit exister (des octets de remplissage peuvent suivre).
  let fin = false;
  for (let j = b.length - 2; j >= Math.max(i, b.length - 4096); j--) if (b[j] === 0xff && b[j + 1] === 0xd9) { fin = true; break; }
  if (!taille || !taille.px || !taille.py || !fin) return { genre: "illisible", raison: ABIME };
  const [px, py] = quart ? [taille.py, taille.px] : [taille.px, taille.py];
  return { genre: "image", type: "jpeg", px, py, couleur: taille.n === 4 ? "cmjn" : taille.n === 3 ? "rvb" : "autre" };
}

type Matrice = [number, number, number, number, number, number];
const produit = (a: Matrice, b: Matrice): Matrice => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
];

/** Rend tous les opérateurs ; le contrôle ne lit que q, Q, cm, Do, Tf et ceux qui écrivent du texte. */
export function* operations(texte: string): Generator<{ op: string; args: string[] }> {
  const n = texte.length;
  let i = 0, args: string[] = [];
  const blanc = (c: string) => " \n\r\t\f\0".includes(c);
  const separe = (c: string) => blanc(c) || "()<>[]{}/%".includes(c);
  while (i < n) {
    const c = texte[i]!;
    if (blanc(c)) { i++; continue; }
    if (c === "%") { while (i < n && texte[i] !== "\n" && texte[i] !== "\r") i++; continue; }
    if (c === "(") { let p = 1; i++; while (i < n && p) { const d = texte[i]!; if (d === "\\") i++; else if (d === "(") p++; else if (d === ")") p--; i++; } continue; }
    if (c === "<") { if (texte[i + 1] === "<") { i += 2; continue; } while (i < n && texte[i] !== ">") i++; i++; continue; }
    if (c === ">") { i += texte[i + 1] === ">" ? 2 : 1; continue; }
    if ("[]{}".includes(c)) { i++; continue; }
    let j = i + 1;
    while (j < n && !separe(texte[j]!)) j++;
    const mot = texte.slice(i, j); i = j;
    if (c === "/" || /^[+\-.\d]/.test(mot)) { args.push(mot); if (args.length > 12) args.shift(); continue; }
    if (mot === "ID") {
      // Image intégrée au flux : ses octets sont sautés jusqu'à « EI ».
      const fin = /[\s\0]EI(?=[\s\0]|$)/g; fin.lastIndex = i; const t = fin.exec(texte); i = t ? t.index + 3 : n; args = []; continue;
    }
    yield { op: mot, args }; args = [];
  }
}

async function lirePdf(b: Uint8Array): Promise<Analyse> {
  const lib = await import("pdf-lib");
  const { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream } = lib;
  if (!ascii(b, Math.max(0, b.length - 2048), Math.min(2048, b.length)).includes("%%EOF")) return { genre: "illisible", raison: ABIME };
  let doc: import("pdf-lib").PDFDocument;
  try { doc = await PDFDocument.load(b, { updateMetadata: false }); }
  catch (e) {
    return { genre: "illisible", raison: /encrypt/i.test(String((e as Error)?.message)) ? "PDF protégé par mot de passe" : ABIME };
  }
  const nom = (x: string) => PDFName.of(x);
  const policesAbsentes = new Set<string>(), policesVues = new Set<object>();
  const dict = (d: Dictionnaire | undefined, cle: string) => d?.lookupMaybe(nom(cle), PDFDict);
  const texteNom = (x: unknown) => (x instanceof PDFName ? x.decodeText() : "");
  /** Appelé seulement quand un texte est écrit : une police déclarée et jamais utilisée ne compte pas. */
  function verifier(f: Dictionnaire) {
    if (policesVues.has(f)) return;
    policesVues.add(f);
    const sorte = texteNom(f.get(nom("Subtype")));
    if (sorte === "Type3") return;
    const porteuse = sorte === "Type0" ? f.lookupMaybe(nom("DescendantFonts"), PDFArray)?.lookupMaybe(0, PDFDict) : f;
    const desc = dict(porteuse, "FontDescriptor");
    if (!desc || !["FontFile", "FontFile2", "FontFile3"].some((k) => desc.get(nom(k))))
      policesAbsentes.add(texteNom(f.get(nom("BaseFont"))).replace(/^[A-Z]{6}\+/, "") || "police sans nom");
  }
  const ECRITURES = new Set(["Tj", "TJ", "'", '"']);
  function couleur(espace: unknown, profondeur = 0): Image["couleur"] {
    const v = espace instanceof PDFRef ? doc.context.lookup(espace) : espace;
    if (v instanceof PDFName) { const t = v.decodeText(); return t === "DeviceRGB" ? "rvb" : t === "DeviceCMYK" ? "cmjn" : "autre"; }
    if (v instanceof PDFArray && profondeur < 3) {
      const t = texteNom(v.lookup(0));
      if (t === "ICCBased") { const s = v.lookup(1); const c = s instanceof PDFStream ? s.dict.lookupMaybe(nom("N"), PDFNumber)?.asNumber() : 0; return c === 3 ? "rvb" : c === 4 ? "cmjn" : "autre"; }
      if (t === "Indexed") return couleur(v.get(1), profondeur + 1);
      if (t === "CalRGB") return "rvb";
    }
    return "autre";
  }
  const decoder = (s: unknown): string => {
    if (!(s instanceof PDFRawStream)) return "";
    const octets = decodePDFRawStream(s).decode();
    let t = "";
    for (let i = 0; i < octets.length; i += 0x8000) t += String.fromCharCode(...octets.subarray(i, i + 0x8000));
    return t;
  };
  let budget = 400_000;
  function parcourir(contenu: string, ressources: Dictionnaire | undefined, depart: Matrice, unite: number, images: Image[], niveau: number, heritee?: Dictionnaire) {
    const objets = dict(ressources, "XObject"), fontes = dict(ressources, "Font");
    // La matrice et la police choisie font partie de l'état graphique : « q » les garde, « Q » les rend.
    let m = depart, f = heritee; const pile: [Matrice, Dictionnaire | undefined][] = [];
    for (const { op, args } of operations(contenu)) {
      if (--budget < 0) return;
      if (op === "q") pile.push([m, f]);
      else if (op === "Q") [m, f] = pile.pop() ?? [m, f];
      else if (op === "Tf" && args.length >= 2) f = fontes?.lookupMaybe(nom(args[args.length - 2]!.slice(1)), PDFDict);
      else if (ECRITURES.has(op)) { if (f) verifier(f); }
      else if (op === "cm" && args.length >= 6) m = produit(args.slice(-6).map(Number) as Matrice, m);
      else if (op === "Do" && args.length && objets) {
        const s = objets.lookup(nom(args[args.length - 1]!.slice(1)));
        if (!(s instanceof PDFStream)) continue;
        const sorte = texteNom(s.dict.get(nom("Subtype")));
        if (sorte === "Image") {
          const px = s.dict.lookupMaybe(nom("Width"), PDFNumber)?.asNumber() ?? 0, py = s.dict.lookupMaybe(nom("Height"), PDFNumber)?.asNumber() ?? 0;
          const masque = s.dict.get(nom("ImageMask"))?.toString() === "true";
          const largeurMm = Math.hypot(m[0], m[1]) * unite * MM, hauteurMm = Math.hypot(m[2], m[3]) * unite * MM;
          if (!masque && largeurMm > 0 && hauteurMm > 0 && images.length < 2000) images.push({ px, py, largeurMm, hauteurMm, couleur: couleur(s.dict.get(nom("ColorSpace"))) });
        } else if (sorte === "Form" && niveau < 5) {
          const mat = s.dict.lookupMaybe(nom("Matrix"), PDFArray);
          const propre = mat ? (Array.from({ length: 6 }, (_, i) => mat.lookup(i, PDFNumber).asNumber()) as Matrice) : ([1, 0, 0, 1, 0, 0] as Matrice);
          parcourir(decoder(s), s.dict.lookupMaybe(nom("Resources"), PDFDict) ?? ressources, produit(propre, m), unite, images, niveau + 1, f);
        }
      }
    }
  }
  try {
    const pages: Page[] = doc.getPages().slice(0, 200).map((p) => {
      const unite = p.node.lookupMaybe(nom("UserUnit"), PDFNumber)?.asNumber() ?? 1;
      const media = p.getMediaBox();
      const declaree = (cle: string) => Boolean(p.node.lookupMaybe(nom(cle), PDFArray));
      const coupeDeclaree = declaree("TrimBox");
      const coupe = coupeDeclaree ? p.getTrimBox() : p.getCropBox();
      let fondPerduMm: number | null = null;
      if (coupeDeclaree) {
        const b2 = declaree("BleedBox") ? p.getBleedBox() : media;
        const cotes = [coupe.x - b2.x, coupe.y - b2.y, b2.x + b2.width - coupe.x - coupe.width, b2.y + b2.height - coupe.y - coupe.height];
        fondPerduMm = Math.max(0, Math.min(...cotes)) * unite * MM;
      }
      const quart = Math.abs(p.getRotation().angle % 180) === 90;
      const l = Math.abs(coupe.width) * unite * MM, h = Math.abs(coupe.height) * unite * MM;
      const images: Image[] = [];
      const contenus = p.node.lookup(nom("Contents"));
      const flux = contenus instanceof PDFArray ? Array.from({ length: contenus.size() }, (_, i) => decoder(contenus.lookup(i))).join("\n") : decoder(contenus);
      parcourir(flux, p.node.Resources(), [1, 0, 0, 1, 0, 0], unite, images, 0);
      return { largeurMm: quart ? h : l, hauteurMm: quart ? l : h, coupeDeclaree, fondPerduMm, images };
    });
    if (!pages.length) return { genre: "illisible", raison: "Ce PDF n’a aucune page" };
    return { genre: "pdf", pages, policesAbsentes: [...policesAbsentes].sort() };
  } catch { return { genre: "illisible", raison: ABIME }; }
}

export async function analyser(octets: Uint8Array): Promise<Analyse> {
  if (octets.byteLength > REGLAGES_VISUELS.poidsMaxControle) return { genre: "manuel", raison: "Fichier de plus de 60 Mo" };
  const type = typeReel(octets);
  if (type === "png") return lirePng(octets);
  if (type === "jpeg") return lireJpeg(octets);
  if (type === "pdf") return lirePdf(octets);
  return { genre: "manuel", raison: "Seuls les PDF, JPEG et PNG sont contrôlés" };
}

export async function empreinte(octets: Uint8Array) {
  const d = await crypto.subtle.digest("SHA-256", octets as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(d), (n) => n.toString(16).padStart(2, "0")).join("");
}
