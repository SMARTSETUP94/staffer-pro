export function isDocumentAffaireCode(numero: string): boolean {
  return /^[469]\d{3}$/.test(numero);
}

export function documentSearchMatches(values: Array<string | null | undefined>, query: string): boolean {
  const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return normalize(values.filter(Boolean).join(" ")).includes(normalize(query.trim()));
}

const MO = 1024 * 1024;
export const TAILLE_MAX_COURANTE = 15 * MO;
/** Un mail Exchange ne porte pas plus de 25 Mo utiles : au-delà, c'est un lien, pas une pièce jointe. */
export const TAILLE_MAX_DESSIN = 25 * MO;

const COURANTS = new Set([
  "image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf", "text/plain", "text/csv",
  "application/msword", "application/vnd.ms-excel", "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);
const COURANTS_PAR_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", pdf: "application/pdf", txt: "text/plain", csv: "text/csv",
  doc: "application/msword", xls: "application/vnd.ms-excel", ppt: "application/vnd.ms-powerpoint",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
/**
 * Dessins et archives envoyés par les clients : gardés tels quels, jamais ouverts par le serveur.
 * Aucun type « image/… » ici : l'application croirait pouvoir les afficher.
 */
const DESSINS_PAR_EXTENSION: Record<string, string> = {
  zip: "application/zip", skp: "application/vnd.sketchup.skp", "3dm": "model/vnd.3dm", dwg: "application/acad", dxf: "application/dxf",
  stp: "model/step", step: "model/step", igs: "model/iges", iges: "model/iges",
};
const DESSINS = new Set(Object.values(DESSINS_PAR_EXTENSION));
/** Noms de type non standard, mais fréquents dans les messageries. */
const ALIAS: Record<string, string> = { "image/jpg": "image/jpeg", "image/pjpeg": "image/jpeg", "image/x-png": "image/png", "image/heif": "image/heic", "application/x-pdf": "application/pdf" };
/** Types passe-partout : la messagerie n'a pas reconnu le fichier, seul son nom renseigne. */
const PASSE_PARTOUT = new Set(["", "application/octet-stream", "binary/octet-stream", "application/binary", "application/x-binary", "application/download", "application/x-download", "application/force-download", "application/unknown", "application/x-unknown"]);

export function extensionFichier(nom: string): string {
  return (/\.([a-z0-9]{1,8})$/i.exec(nom.trim())?.[1] ?? "").toLowerCase();
}
/** Dessin technique ou 3D (hors archive) : rangé d'office avec les plans. */
export function estDessinTechnique(nom: string): boolean {
  const e = extensionFichier(nom);
  return e !== "zip" && e in DESSINS_PAR_EXTENSION;
}

/** Type à retenir pour une pièce jointe, d'après le type annoncé et, s'il ne dit rien d'utile, l'extension. null : format non gardé. */
export function typeDocumentEmail(nom: string, annonce: string | null | undefined): string | null {
  const base = (annonce ?? "").split(";")[0].trim().toLowerCase();
  const type = ALIAS[base] ?? base;
  if (COURANTS.has(type)) return type;
  const ext = extensionFichier(nom);
  const dessin = DESSINS_PAR_EXTENSION[ext];
  if (dessin) return /^(text\/html|text\/javascript|application\/(javascript|x-javascript|x-msdownload|x-msdos-program|x-sh|xhtml\+xml))$/.test(base) ? null : dessin;
  return PASSE_PARTOUT.has(base) ? COURANTS_PAR_EXTENSION[ext] ?? null : null;
}

/**
 * Quand le type vient de l'extension, le contenu doit lui ressembler. Renvoie le type à enregistrer (une image mal nommée retrouve le sien),
 * ou null si le fichier est autre chose que ce que son nom annonce.
 */
export function typeConfirme(type: string, b: Uint8Array): string | null {
  const lu = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  const png = b[0] === 0x89 && lu(1, "PNG"), jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const debut = Array.from(b.subarray(0, 64), (c) => String.fromCharCode(c)).join("").replace(/^\ufeff|^\u00ef\u00bb\u00bf/, "").trimStart().toLowerCase();
  if (lu(0, "MZ") || lu(0, "\u007fELF") || debut.startsWith("#!") || debut.startsWith("<!doctype html") || debut.startsWith("<html") || debut.startsWith("<script")) return null;
  switch (type) {
    case "image/png": case "image/jpeg": return png ? "image/png" : jpeg ? "image/jpeg" : null;
    case "image/webp": return lu(0, "RIFF") && lu(8, "WEBP") ? type : null;
    case "image/heic": return lu(4, "ftyp") ? type : null;
    case "application/pdf": return debut.includes("%pdf-") ? type : null;
    case "application/zip": return lu(0, "PK") ? type : null;
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
    case "application/vnd.openxmlformats-officedocument.presentationml.presentation": return lu(0, "PK") ? type : null;
    case "application/vnd.sketchup.skp": return b[0] === 0xff && b[1] === 0xfe && b[2] === 0xff && lu(4, "S\u0000k\u0000e\u0000t\u0000c\u0000h\u0000") ? type : null;
    case "model/vnd.3dm": return lu(0, "3D Geometry File Format") ? type : null;
    case "application/acad": return /^ac(10|1\.|2\.)/.test(debut) ? type : null;
    default: return type;
  }
}

export function validateEmailDocument(type: string, bytes: number): void {
  const t = type.toLowerCase();
  if (!COURANTS.has(t) && !DESSINS.has(t)) throw new Error("Format non pris en charge (images, PDF, Word, Excel, PowerPoint, texte, zip, SketchUp, Rhino, AutoCAD, STEP ou IGES).");
  const max = DESSINS.has(t) ? TAILLE_MAX_DESSIN : TAILLE_MAX_COURANTE;
  if (bytes > max) throw new Error(`Pièce jointe trop volumineuse (> ${max / MO} Mo)`);
}
