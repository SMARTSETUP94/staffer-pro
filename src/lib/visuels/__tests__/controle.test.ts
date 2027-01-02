// Lot 2.31 : le contrôle des fichiers, sur des fichiers fabriqués ici. Aucun fichier de client.
import { describe, expect, it } from "vitest";
import { deflateSync } from "node:zlib";
import { PDFDocument, PDFName, PDFOperator, StandardFonts, type PDFPage } from "pdf-lib";
import { analyser } from "../analyse";
import { controler } from "../controle";

const pt = (mm: number) => (mm * 72) / 25.4;
const LIGNE = { largeur_mm: 2400, hauteur_mm: 1200 };

function crc(b: Buffer) {
  let c = ~0;
  for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
}
function png(px: number, py: number) {
  const bloc = (t: string, d: Buffer) => {
    const n = Buffer.alloc(4); n.writeUInt32BE(d.length);
    const s = Buffer.alloc(4); s.writeUInt32BE(crc(Buffer.concat([Buffer.from(t), d])));
    return Buffer.concat([n, Buffer.from(t), d, s]);
  };
  const h = Buffer.alloc(13); h.writeUInt32BE(px, 0); h.writeUInt32BE(py, 4); h[8] = 8; h[9] = 2;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc("IHDR", h), bloc("IDAT", deflateSync(Buffer.alloc((px * 3 + 1) * py))), bloc("IEND", Buffer.alloc(0))]));
}
/** En-têtes d'un JPEG : c'est tout ce que le contrôle lit. */
function jpeg(px: number, py: number, composantes = 3) {
  const sof = [0xff, 0xc0, 0, 8 + 3 * composantes, 8, py >> 8, py & 255, px >> 8, px & 255, composantes, ...Array.from({ length: composantes }, (_, i) => [i + 1, 0x11, 0]).flat()];
  return new Uint8Array([0xff, 0xd8, ...sof, 0xff, 0xda, 0, 2, 0x12, 0x34, 0xff, 0xd9]);
}
async function pdf(options: { pages?: number; l?: number; h?: number; fond?: number | null; texte?: boolean; image?: { px: number; py: number } } = {}) {
  const { pages = 1, l = 240, h = 120, fond = 0.5, texte = false, image } = options;
  const doc = await PDFDocument.create();
  const police = texte ? await doc.embedFont(StandardFonts.Helvetica) : null;
  const dessin = image ? await doc.embedPng(png(image.px, image.py)) : null;
  for (let i = 0; i < pages; i++) {
    const b = fond ?? 0;
    const page = doc.addPage([pt(l + 2 * b), pt(h + 2 * b)]);
    if (fond !== null) page.setTrimBox(pt(b), pt(b), pt(l), pt(h));
    if (dessin) page.drawImage(dessin, { x: 0, y: 0, width: pt(l + 2 * b), height: pt(h + 2 * b) });
    if (police) page.drawText("Essai", { x: 20, y: 20, size: 12, font: police });
  }
  return new Uint8Array(await doc.save());
}
const dire = async (octets: Uint8Array, nb = 1, nom = "essai.pdf", ligne = LIGNE) => controler(await analyser(octets), ligne, nb, "", nom);

describe("contrôle du fichier", () => {
  it("un PDF à l'échelle 1/10, avec son fond perdu, est bon et le dit", async () => {
    const c = await dire(await pdf());
    expect(c.phrases).toContain("240 × 120 mm : c’est l’échelle 1/10 du format demandé".replace("240 × 120", "240 × 120"));
    expect(c.phrases).toContain("Fond perdu : 5 mm à la taille finale");
    expect(c.niveau).toBe("ok");
  });
  it("sans fond perdu déclaré, ou trop court : à vérifier", async () => {
    const sans = await dire(await pdf({ fond: null }));
    expect(sans.niveau).toBe("a_verifier");
    expect(sans.phrases).toContain("Aucun fond perdu déclaré dans la page");
    expect((await dire(await pdf({ fond: 0.2 }))).phrases).toContain("Fond perdu de 2 mm à la taille finale (5 mm attendus)");
  });
  it("des proportions différentes sont dites", async () => {
    const c = await dire(await pdf({ l: 240, h: 160 }));
    expect(c.niveau).toBe("a_verifier");
    expect(c.phrases.join(" ")).toContain("Les proportions ne sont pas celles demandées");
  });
  it("une image trop petite dans le PDF donne sa finesse à la taille finale", async () => {
    const c = await dire(await pdf({ image: { px: 300, py: 150 } }));
    expect(c.niveau).toBe("a_verifier");
    expect(c.phrases.join(" ")).toMatch(/Une image peu fine : 3[,.]?\d* points par pouce/);
    expect(c.phrases).toContain("Contient des images en RVB");
  });
  it("une image seule trop petite : 72 points par pouce au moins", async () => {
    const petite = await dire(png(800, 400), 1, "visuel.png");
    expect(petite.niveau).toBe("a_verifier");
    expect(petite.phrases).toContain("Image peu fine : 8,5 points par pouce à la taille finale");
    expect((await dire(jpeg(7000, 3500), 1, "visuel.jpg")).niveau).toBe("ok");
    expect((await dire(jpeg(7000, 3500, 4), 1, "visuel.jpg")).phrases).toContain("Image en CMJN");
  });
  it("une police non incorporée est nommée", async () => {
    const c = await dire(await pdf({ texte: true }));
    expect(c.niveau).toBe("a_verifier");
    expect(c.phrases).toContain("Polices non incorporées : Helvetica");
  });
  /** Helvetica déclarée dans la page (comme le font beaucoup de logiciels), avec ou sans texte écrit. */
  async function declaree(ecrire: (page: PDFPage) => void = () => {}) {
    const doc = await PDFDocument.create();
    const page = doc.addPage([pt(250), pt(130)]);
    page.setTrimBox(pt(5), pt(5), pt(240), pt(120));
    const police = await doc.embedFont(StandardFonts.Helvetica);
    page.node.setFontDictionary(PDFName.of("F9"), police.ref);
    ecrire(page);
    return analyser(new Uint8Array(await doc.save()));
  }
  const op = (nom: string, ...args: string[]) => PDFOperator.of(nom as never, args);
  it("une police déclarée sans aucun texte n'est pas signalée", async () => {
    expect(await declaree()).toMatchObject({ genre: "pdf", policesAbsentes: [] });
    // Choisie par « Tf », mais rien n'est écrit avec ; puis oubliée par « Q » avant un autre texte.
    expect(await declaree((p) => p.pushOperators(op("q"), op("BT"), op("Tf", "/F9", "12"), op("ET"), op("Q"), op("BT"), op("Tj", "(a)"), op("ET")))).toMatchObject({ policesAbsentes: [] });
  });
  it("une police utilisée et absente est nommée, quel que soit l'opérateur qui écrit", async () => {
    const ecritures = [op("Tj", "(a)"), op("TJ", "[(a)", "-20", "(b)]"), op("'", "(a)"), op('"', "1", "0", "(a)")];
    for (const ecriture of ecritures) {
      const vu = await declaree((p) => p.pushOperators(op("BT"), op("Tf", "/F9", "12"), ecriture, op("ET")));
      expect(vu).toMatchObject({ policesAbsentes: ["Helvetica"] });
    }
  });
  it("une police utilisée dans un formulaire est nommée", async () => {
    const source = await PDFDocument.create();
    const police = await source.embedFont(StandardFonts.Courier);
    source.addPage([pt(100), pt(100)]).drawText("Dans le formulaire", { x: 10, y: 10, size: 12, font: police });
    const doc = await PDFDocument.create();
    const page = doc.addPage([pt(250), pt(130)]);
    const [formulaire] = await doc.embedPdf(await source.save());
    page.drawPage(formulaire!, { x: 0, y: 0 });
    expect(await analyser(new Uint8Array(await doc.save()))).toMatchObject({ genre: "pdf", policesAbsentes: ["Courier"] });
  });
  it("trois pages pour deux visuels", async () => {
    const c = await dire(await pdf({ pages: 3 }), 2);
    expect(c.phrases).toContain("3 pages pour 2 visuels qui utilisent ce fichier");
    expect(c.niveau).toBe("a_verifier");
  });
  it("un fichier abîmé est illisible", async () => {
    const entier = await pdf();
    expect((await dire(entier.slice(0, entier.length / 2))).niveau).toBe("illisible");
    expect((await dire(png(10, 10).slice(0, 30), 1, "a.png")).niveau).toBe("illisible");
    expect((await dire(jpeg(100, 100).slice(0, 10), 1, "a.jpg")).niveau).toBe("illisible");
  });
  it("un JPEG nommé .pdf est reconnu pour ce qu'il est", async () => {
    const c = await dire(jpeg(7000, 3500), 1, "visuel.pdf");
    expect(c.niveau).toBe("a_verifier");
    expect(c.phrases[0]).toBe("Le nom dit .pdf, le fichier est un JPEG");
  });
  it("au-delà de 60 Mo, ou un autre format : à contrôler à la main", async () => {
    expect((await dire(new Uint8Array(60 * 1024 * 1024 + 1))).niveau).toBe("manuel");
    expect((await dire(new Uint8Array([1, 2, 3]), 1, "a.tif")).niveau).toBe("manuel");
  });
  it("une ligne sans format ne compare pas la taille", async () => {
    const c = await dire(await pdf(), 1, "a.pdf", { largeur_mm: null, hauteur_mm: null } as never);
    expect(c.phrases).toContain("Format de la ligne non renseigné : la taille n’est pas comparée");
  });
});
