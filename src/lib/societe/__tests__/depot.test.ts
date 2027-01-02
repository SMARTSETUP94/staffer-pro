// Le dépôt côté serveur : le contenu d'un fichier est vérifié, pas son nom, et rien ne reste si la base refuse.
import { describe, expect, it } from "vitest";
import { deposer, type Acces, type Depot } from "../depot.server";

const base64 = (t: string) => Buffer.from(t, "latin1").toString("base64");
const PDF = "%PDF-1.4\n%%EOF\n";

function banc(refuser?: string) {
  const ranges: string[] = [], effaces: string[] = [], appels: boolean[] = [];
  const acces: Acces = {
    noter: async (a) => {
      appels.push(a._controle);
      if (!a._controle && refuser) throw new Error(refuser);
      return { ok: true, id: "x" };
    },
    ranger: async (chemin) => (ranges.push(chemin), "neuf"),
    effacer: async (chemin) => void effaces.push(chemin),
  };
  return { acces, ranges, effaces, appels };
}
const depot = (contenu: string, quoi: Depot["quoi"] = "papier", nom = "kbis.pdf"): Depot => ({ quoi, x: { cle: "c1" }, fichier: { nom, base64: base64(contenu) } });

describe("déposer un fichier", () => {
  it("une page web renommée en PDF est refusée et n'est pas rangée", async () => {
    const b = banc();
    await expect(deposer(b.acces, "moi", depot("<!doctype html><script>alert(1)</script>"))).rejects.toThrow(/n'en est pas un/);
    expect(b.ranges).toEqual([]);
    expect(b.appels).toEqual([true]);
  });
  it("la base est interrogée avant de ranger, puis note le fichier sous son empreinte", async () => {
    const b = banc();
    await deposer(b.acces, "moi", depot(PDF));
    expect(b.appels).toEqual([true, false]);
    expect(b.ranges[0]).toMatch(/^societe\/papiers\/c1-[0-9a-f]{16}\.pdf$/);
    expect(b.effaces).toEqual([]);
  });
  it("refusé au dernier moment : le fichier ne reste pas", async () => {
    const b = banc("Un papier a été retiré");
    await expect(deposer(b.acces, "moi", depot(PDF))).rejects.toThrow(/retiré/);
    expect(b.effaces).toEqual(b.ranges);
  });
  it("une photo de sinistre n'est jamais un PDF, et 10 Mo au plus", async () => {
    await expect(deposer(banc().acces, "moi", depot(PDF, "photo"))).rejects.toThrow(/photo JPG ou PNG/);
    await expect(deposer(banc().acces, "moi", depot("%PDF-" + "a".repeat(10 * 1024 * 1024)))).rejects.toThrow(/10 Mo/);
  });
});
