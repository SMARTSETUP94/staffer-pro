import { afterEach, describe, expect, it, vi } from "vitest";
import { classerPiecesJointes } from "../server-fns/classement-pj.server";
vi.mock("@/lib/server-fns/shared-inbox-attachments.functions", () => ({ resolveMessage: async () => "https://graph.test/message", getToken: async () => "fictif" }));
afterEach(() => vi.unstubAllGlobals());
function db() {
  const insert = vi.fn(async () => ({ error: null }));
  const upload = vi.fn(async () => ({ error: null }));
  const from = (table: string) => {
    const q: any = { select: () => q, eq: () => q, is: () => q, insert,
      maybeSingle: async () => ({ error: null, data: table === "emails_entrants" ? { opportunite_id: "a", subject: "Client" } : table === "affaires" ? { numero: "6067" } : null }) };
    return q;
  };
  return { from, rpc: async () => ({ error: null }), storage: { from: () => ({ upload }) }, insert, upload };
}
describe("classement des pièces jointes lot 2.24", () => {
  it("image001.gif de signature est écartée comme logo et non refusée, sans lire son contenu", async () => {
    const fetch = vi.fn(async () => Response.json({ value: [{ id: "gif", name: "image001.gif", contentType: "image/gif", size: 4000, isInline: false }] }));
    vi.stubGlobal("fetch", fetch);
    const base = db();
    const r = await classerPiecesJointes(base, "mail", "auteur");
    expect(r.bilan.pieces).toEqual([expect.objectContaining({ resultat: "ecartee_logo", nom: "image001.gif" })]);
    expect(r.bilan.etat).toBe("classe");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(base.upload).not.toHaveBeenCalled();
  });
  it("une photo octet-stream mal nommée est enregistrée avec le vrai type et le même auteur", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.endsWith("/$value") ? new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])) : Response.json({ value: [{ id: "photo", name: "photo.png", contentType: "application/octet-stream", size: 4, isInline: false }] })));
    const base = db();
    const r = await classerPiecesJointes(base, "mail", "auteur");
    expect(r.bilan.pieces[0]?.resultat).toBe("classee");
    expect(base.insert).toHaveBeenCalledWith(expect.objectContaining({ mime_type: "image/jpeg", uploaded_by: "auteur", source_email_id: "mail", source_attachment_id: "photo" }));
    expect(base.upload).toHaveBeenCalledWith(expect.stringMatching(/^a\/.+\.png$/), expect.any(Uint8Array), { contentType: "image/jpeg", upsert: false });
  });
});
