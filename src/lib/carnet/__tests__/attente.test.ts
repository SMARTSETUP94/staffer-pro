// Lot 2.32 : la photo d'une tablette — un faux JPEG, trop lourde, et le réseau coupé pendant l'envoi.
import { describe, expect, it } from "vitest";
import { viderAttente, type Envoi, type Poste, type Reserve } from "../attente";
import { deposerPhoto, lireCible, PAS_UN_JPEG, type Stockage } from "../photo.server";

const ID = "00000000-0000-4000-8000-000000000001", TEINTE = "00000000-0000-4000-8000-000000000002";
/** Un JPEG minimal avec un bloc EXIF (position), que le serveur doit retirer. */
function jpeg() {
  const exif = [0xff, 0xe1, 0, 10, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x47, 0x50];
  const sof = [0xff, 0xc0, 0, 11, 8, 0, 2, 0, 2, 1, 1, 0x11, 0];
  return new Uint8Array([0xff, 0xd8, ...exif, ...sof, 0xff, 0xda, 0, 2, 0x12, 0x34, 0xff, 0xd9]);
}
function stockage() {
  const fichiers = new Map<string, Uint8Array>();
  const s: Stockage = { ranger: async (c, o) => { if (fichiers.has(c)) return "deja"; fichiers.set(c, o); return "neuf"; }, effacer: async (cs) => { for (const c of cs) fichiers.delete(c); } };
  return { s, fichiers };
}
const cible = { photo: ID, teinte: TEINTE, echantillon: null };

describe("la photo côté serveur", () => {
  it("refuse une page renommée en JPEG et un fichier de plus de 5 Mo, sans rien ranger", async () => {
    const { s, fichiers } = stockage();
    const html = new Blob(["<html><script>alert(1)</script></html>"], { type: "image/jpeg" });
    const lourd = new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: "image/jpeg" });
    for (const f of [html, lourd, null, "texte"]) expect(await deposerPhoto(f, cible, s, async () => {})).toEqual({ refus: PAS_UN_JPEG });
    expect(fichiers.size).toBe(0);
  });
  it("retire la position, range sous carnet-teintes, et n'y laisse rien si la base refuse", async () => {
    const { s, fichiers } = stockage();
    const chemins: string[] = [];
    expect(await deposerPhoto(new Blob([jpeg()]), cible, s, async (c) => { chemins.push(c); })).toEqual({ ok: true });
    expect(chemins).toEqual([`carnet-teintes/${TEINTE}/${ID}.jpg`]);
    expect(Array.from(fichiers.values().next().value!)).not.toContain(0xe1);
    const autre = stockage();
    await expect(deposerPhoto(new Blob([jpeg()]), cible, autre.s, async () => { throw new Error("Quatre photos au plus"); })).rejects.toThrow(/Quatre/);
    expect(autre.fichiers.size).toBe(0);
  });
  it("une cible douteuse n'est pas lue", () => {
    const f = new FormData();
    f.set("photo_id", ID); f.set("teinte", TEINTE);
    expect(lireCible(f)).toEqual(cible);
    f.set("echantillon", TEINTE);
    expect(lireCible(f)).toBeNull();
    f.delete("echantillon"); f.set("teinte", "../autre");
    expect(lireCible(f)).toBeNull();
  });
});

function reserve(): Reserve & { contenu: Map<string, Envoi> } {
  const contenu = new Map<string, Envoi>();
  return { contenu, lister: async () => [...contenu.values()], garder: async (e) => { contenu.set(e.id, e); }, oter: async (id) => { contenu.delete(id); } };
}
const envoi = (): Envoi => ({ id: ID, cree: 1, prenom: "Théo", teinte: null, echantillon: null, photo: new Blob([jpeg()]),
  fiche: { piece: null, operation: "00000000-0000-4000-8000-000000000003", fiche: { nom: "Bleu" }, cle: null, teinte: null, version: null } });

describe("réseau coupé pendant l'envoi", () => {
  it("garde la fiche et la photo, puis les envoie une fois chacune quand le réseau revient", async () => {
    const r = reserve(); await r.garder(envoi());
    let coupe = true;
    const appels: string[] = [];
    const poste: Poste = {
      enregistrer: async (a) => { appels.push(`fiche ${a.operation.slice(-1)} ${a.prenom}`); return { ligne: { id: TEINTE } }; },
      photo: async (f) => { if (coupe) throw new TypeError("Failed to fetch"); appels.push(`photo ${f.get("teinte") === TEINTE}`); return { ok: true }; },
    };
    expect(await viderAttente(r, poste)).toEqual({ partis: 0, restants: 1, refus: [] });
    // La fiche est partie : seule la photo reste à envoyer.
    expect(r.contenu.get(ID)).toMatchObject({ teinte: TEINTE });
    expect(r.contenu.get(ID)!.fiche).toBeUndefined();
    coupe = false;
    expect(await viderAttente(r, poste)).toEqual({ partis: 1, restants: 0, refus: [] });
    expect(appels).toEqual(["fiche 3 Théo", "photo true"]);
  });
  it("un refus de la base retire l'envoi et le dit", async () => {
    const r = reserve(); await r.garder(envoi());
    const poste: Poste = { enregistrer: async () => ({ refus: "Ni prix, ni lien, ni balise dans une fiche" }), photo: async () => ({ ok: true }) };
    expect(await viderAttente(r, poste)).toEqual({ partis: 0, restants: 0, refus: ["Ni prix, ni lien, ni balise dans une fiche"] });
  });
});
