// Les règles de « Mon chantier » sur le téléphone, et le JPEG accepté par le serveur.
import { describe, expect, it } from "vitest";
import {
  aPreparer,
  choisirFichiers,
  comparerDocuments,
  pageFermee,
  perime,
  PLACE_MAX,
  phrasePret,
  phraseVersion,
} from "../regles";
import { JPEG_MAX, nettoyerJpeg } from "../jpeg";
import type { DocumentChantier } from "../types";
import type { MonPlanning } from "@/lib/mon-planning";

const Mo = 1024 * 1024;
const doc = (id: string, taille = Mo, version = "v1", nom = `${id}.pdf`): DocumentChantier => ({
  id,
  nom,
  mime: "application/pdf",
  categorie: "plan",
  taille,
  version,
  le: "2027-01-15T10:00:00+01:00",
});

describe("ce qu'on prépare", () => {
  it("aujourd'hui et les trois jours qui suivent, le plus proche d'abord, sans doublon", () => {
    const m = (id: string) => ({ id: `e-${id}`, affaire: { id, numero: "1", nom: id }, avec: [] });
    const p = {
      jours: [
        { jour: "2027-01-06", missions: [m("loin")] },
        { jour: "2027-01-04", missions: [m("b"), m("a")] },
        { jour: "2027-01-02", missions: [m("a")] },
        { jour: "2027-01-01", missions: [m("passe")] },
      ],
    } as unknown as MonPlanning;
    expect(aPreparer(p, "2027-01-02")).toEqual(["a", "b"]);
    expect(aPreparer(p, "2027-01-03")).toEqual(["b", "a", "loin"]);
  });

  it("60 Mo au plus : le chantier le plus proche d'abord, le trop gros et ce qui ne tient pas sont nommés", () => {
    const plan = choisirFichiers(
      [
        { affaire: "proche", documents: [doc("a", 40 * Mo), doc("enorme", 61 * Mo)] },
        { affaire: "loin", documents: [doc("b", 30 * Mo), doc("c", 5 * Mo)] },
      ],
      [{ affaire: "loin", doc: "b", version: "v1" }],
    );
    expect(PLACE_MAX).toBe(60 * Mo);
    expect(plan.telecharger.map((t) => t.doc.id)).toEqual(["a", "c"]);
    expect([...plan.garder]).toEqual(["proche|a|v1", "loin|c|v1"]);
    expect(plan.manquants).toEqual({
      proche: [{ id: "enorme", nom: "enorme.pdf", raison: "gros" }],
      loin: [{ id: "b", nom: "b.pdf", raison: "place" }],
    });
  });

  it("une nouvelle version est reprise ; les changements disent lesquels", () => {
    const plan = choisirFichiers(
      [{ affaire: "a", documents: [doc("p", Mo, "v2")] }],
      [{ affaire: "a", doc: "p", version: "v1" }],
    );
    expect(plan.telecharger).toHaveLength(1);
    expect(plan.garder.has("a|p|v1")).toBe(false);
    expect(
      comparerDocuments(
        [doc("p"), doc("q", Mo, "v1", "Coupe.pdf"), doc("r")],
        [doc("p", Mo, "v2"), doc("s", Mo, "v1", "Coupe.pdf"), doc("t")],
      ),
    ).toEqual([
      { genre: "change", nom: "p.pdf" },
      { genre: "change", nom: "Coupe.pdf" },
      { genre: "nouveau", nom: "t.pdf" },
      { genre: "retire", nom: "r.pdf" },
    ]);
  });

  it("le lendemain du dernier jour la copie est périmée ; les phrases", () => {
    const limite = "2027-01-16T00:00:00+01:00";
    expect(perime(limite, Date.parse("2027-01-15T23:59:00+01:00"))).toBe(false);
    expect(perime(limite, Date.parse("2027-01-16T00:00:00+01:00"))).toBe(true);
    expect(perime(null)).toBe(false);
    // La page restée ouverte : un téléphone sans compte se ferme à l'échéance ; un compte, sans réseau seulement.
    const apres = Date.parse(limite) + 1;
    expect(pageFermee({ pour: "telephone", jusqu_au: limite }, false, apres)).toBe(true);
    expect(pageFermee({ pour: "telephone", jusqu_au: limite }, true, apres - 2)).toBe(false);
    expect(pageFermee({ pour: "compte", jusqu_au: limite }, true, apres)).toBe(true);
    expect(pageFermee({ pour: "compte", jusqu_au: limite }, false, apres)).toBe(false);
    expect(phrasePret(0)).toBe("Prêt hors ligne");
    expect(phrasePret(2)).toBe("2 plans manquent");
    expect(phraseVersion(doc("p"))).toBe("Version du 15/01, à vérifier au retour du réseau");
  });
});

/** Un petit JPEG fabriqué : APP0, APP1 (EXIF avec une position GPS), commentaire, image 8×8, données. */
function jpeg(taille = 0) {
  const bloc = (m: number, contenu: number[]) => [
    0xff,
    m,
    ((contenu.length + 2) >> 8) & 0xff,
    (contenu.length + 2) & 0xff,
    ...contenu,
  ];
  const texte = (s: string) => [...s].map((c) => c.charCodeAt(0));
  const octets = [
    0xff,
    0xd8,
    ...bloc(0xe0, [...texte("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...bloc(0xe1, [...texte("Exif"), 0, 0, ...texte("GPSLatitude 48.85")]),
    ...bloc(0xfe, texte("secret")),
    ...bloc(0xdb, new Array(65).fill(1)),
    ...bloc(0xc0, [8, 0, 8, 0, 8, 1, 1, 0x11, 0]),
    0xff,
    0xda,
    0,
    8,
    1,
    1,
    0,
    0,
    63,
    0,
    ...new Array(taille || 4).fill(0x12),
    0xff,
    0xd9,
  ];
  return Uint8Array.from(octets);
}

describe("le JPEG reçu", () => {
  it("un vrai JPEG passe, sans EXIF ni position GPS ni commentaire", () => {
    const sortie = nettoyerJpeg(jpeg())!;
    const texte = new TextDecoder("latin1").decode(sortie);
    expect(texte).toContain("JFIF");
    expect(texte).not.toContain("GPS");
    expect(texte).not.toContain("Exif");
    expect(texte).not.toContain("secret");
    expect([sortie[0], sortie[1], sortie.at(-2), sortie.at(-1)]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
  });
  it("refusés : un PNG déguisé, un JPEG sans image, un JPEG tronqué, plus de 5 Mo", () => {
    expect(
      nettoyerJpeg(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, ...new Array(40).fill(0)])),
    ).toBeNull();
    expect(
      nettoyerJpeg(Uint8Array.from([0xff, 0xd8, ...new Array(30).fill(0), 0xff, 0xd9])),
    ).toBeNull();
    expect(nettoyerJpeg(jpeg().slice(0, -2))).toBeNull();
    expect(nettoyerJpeg(jpeg(JPEG_MAX))).toBeNull();
  });
});
