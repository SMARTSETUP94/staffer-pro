// Les adresses serveur : tout refus a la même réponse, un fichier ne sort qu'à travers le serveur.
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({
  rpc: vi.fn(),
  claims: vi.fn(),
  televerses: [] as string[],
  effaces: [] as string[],
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { getClaims: (t: string) => s.claims(t) } }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async (n: string, a: Record<string, unknown>) => s.rpc(n, a),
    storage: {
      from: () => ({
        upload: async (c: string) => (s.televerses.push(c), { error: null }),
        remove: async (c: string[]) => (s.effaces.push(...c), { error: null }),
        createSignedUrl: async () => ({
          data: { signedUrl: "https://stockage.invente/lien-signe" },
          error: null,
        }),
      }),
    },
  },
}));

import { lireFichier, recevoirEnvoi, rangerPhoto } from "../routes.server";

const DOC = "11111111-1111-4111-8111-111111111111";
const JETON = "a".repeat(64);
const lire = (url: string, entetes: Record<string, string> = {}) =>
  lireFichier(
    new Request(`https://x.test/api/public/chantier/fichier${url}`, { headers: entetes }),
  );
const corps = async (r: Response) => [r.status, await r.text()];

const jpeg = () => {
  const b = (m: number, c: number[]) => [0xff, m, 0, c.length + 2, ...c];
  return new Uint8Array([
    0xff,
    0xd8,
    ...b(0xe1, [69, 120, 105, 102, 0, 0, 71, 80, 83]),
    ...b(0xc0, [8, 0, 8, 0, 8, 1, 1, 17, 0]),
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
    1,
    2,
    0xff,
    0xd9,
  ]);
};
function envoi(
  photo: Uint8Array<ArrayBuffer> | null,
  entetes: Record<string, string> = { "x-chantier-jeton": JETON },
) {
  const f = new FormData();
  f.set(
    "envoi",
    JSON.stringify({ cle: DOC, affaire_id: DOC, genre: "photo", empreinte: "mensonge" }),
  );
  if (photo) f.set("photo", new Blob([photo]), "p.jpg");
  const req = new Request("https://x.test/api/public/chantier/envoi", {
    method: "POST",
    headers: entetes,
    body: f,
  });
  return req.arrayBuffer().then(
    (b) =>
      new Request(req.url, {
        method: "POST",
        headers: {
          ...entetes,
          "content-type": req.headers.get("content-type")!,
          "content-length": String(b.byteLength),
        },
        body: b,
      }),
  );
}

beforeEach(() => {
  process.env["SUPABASE_URL"] = "http://base.invente";
  process.env["SUPABASE_PUBLISHABLE_KEY"] = "anon";
  s.rpc.mockReset();
  s.claims.mockReset();
  s.televerses.length = 0;
  s.effaces.length = 0;
  vi.stubGlobal("fetch", async () => new Response("contenu", { status: 200 }));
});

describe("l'adresse d'un fichier", () => {
  it("sans jeton, jeton mal formé, jeton d'un autre, éteint, SQL absent, identifiant inventé : la même réponse", async () => {
    s.rpc.mockResolvedValue({ data: null, error: null });
    const refus = [
      await corps(await lire(`?document=${DOC}`)),
      await corps(await lire(`?document=${DOC}`, { "x-chantier-jeton": "abc" })),
      await corps(await lire(`?document=${DOC}`, { "x-chantier-jeton": JETON })),
      await corps(await lire("?document=invente", { "x-chantier-jeton": JETON })),
      await corps(await lire("", { "x-chantier-jeton": JETON })),
    ];
    s.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "absente" } });
    refus.push(await corps(await lire(`?document=${DOC}`, { "x-chantier-jeton": JETON })));
    expect(refus).toEqual(refus.map(() => [404, "Introuvable"]));
  });

  it("le jeton jamais dans l'adresse ; le lien signé reste au serveur ; un jeton du connecteur n'ouvre rien", async () => {
    s.rpc.mockResolvedValue({
      data: { chemin: "a/b.pdf", mime: "application/pdf", nom: "Coupe.pdf" },
      error: null,
    });
    const r = await lire(`?document=${DOC}`, { "x-chantier-jeton": JETON });
    expect(r.status).toBe(200);
    expect(r.headers.get("location")).toBeNull();
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(await r.text()).toBe("contenu");
    expect(s.rpc).toHaveBeenCalledWith("chantier_srv_fichier", {
      _jeton: JETON,
      _compte: null,
      _document: DOC,
      _envoi: null,
    });
    expect((await lire(`?document=${DOC}&jeton=${JETON}`)).status).toBe(404);
    s.claims.mockResolvedValue({
      data: { claims: { sub: "u1", role: "authenticated", client_id: "claude" } },
      error: null,
    });
    expect((await lire(`?document=${DOC}`, { authorization: "Bearer a.b.c" })).status).toBe(404);
    s.claims.mockResolvedValue({
      data: { claims: { sub: "u1", role: "authenticated" } },
      error: null,
    });
    expect((await lire(`?document=${DOC}`, { authorization: "Bearer a.b.c" })).status).toBe(200);
    expect(s.rpc).toHaveBeenLastCalledWith(
      "chantier_srv_fichier",
      expect.objectContaining({ _jeton: null, _compte: "u1" }),
    );
  });
});

describe("recevoir une photo", () => {
  it("contrôle, range sous un nom tiré du contenu sans EXIF, puis écrit la ligne ; l'empreinte du téléphone est ignorée", async () => {
    s.rpc.mockImplementation((n: string, a: { _controle?: boolean }) =>
      n === "chantier_srv_orphelins"
        ? { data: ["chantier-envois/vieux.jpg"], error: null }
        : {
            data: a._controle
              ? { ok: true, controle: true, affaire_id: DOC }
              : { ok: true, id: "x" },
            error: null,
          },
    );
    const r = await recevoirEnvoi(await envoi(jpeg()));
    expect(await r.json()).toEqual({ ok: true, id: "x" });
    expect(s.televerses).toHaveLength(1);
    expect(s.televerses[0]).toMatch(
      new RegExp(`^chantier-envois/${DOC}/${DOC}-[0-9a-f]{16}\\.jpg$`),
    );
    const garde = s.rpc.mock.calls.find(([n, a]) => n === "chantier_srv_envoi" && !a._controle)![1];
    expect(garde._envoi.empreinte).toMatch(/^[0-9a-f]{64}$/);
    expect(garde._fichier).toBe(s.televerses[0]);
    expect(s.effaces).toEqual(["chantier-envois/vieux.jpg"]);
  });

  it("pas un JPEG : refusé sans rien ranger ; accès fermé : introuvable ; ligne refusée : le fichier ne reste pas", async () => {
    s.rpc.mockResolvedValue({ data: { ok: true, controle: true }, error: null });
    expect(
      await (
        await recevoirEnvoi(
          await envoi(new TextEncoder().encode("ceci n'est pas une image du tout")),
        )
      ).json(),
    ).toMatchObject({ refus: expect.stringMatching(/JPEG/) });
    expect(s.televerses).toEqual([]);
    s.rpc.mockResolvedValue({ data: null, error: null });
    expect((await recevoirEnvoi(await envoi(jpeg()))).status).toBe(404);
    expect((await recevoirEnvoi(await envoi(jpeg(), {}))).status).toBe(404);
    expect(s.televerses).toEqual([]);
    s.rpc.mockImplementation((_n: string, a: { _controle?: boolean }) => ({
      data: a._controle ? { ok: true, affaire_id: DOC } : { refus: "60 photos" },
      error: null,
    }));
    expect(await (await recevoirEnvoi(await envoi(jpeg()))).json()).toEqual({ refus: "60 photos" });
    expect(s.effaces).toEqual(s.televerses);
  });

  it("ranger : réservé aux comptes", async () => {
    const r = await rangerPhoto(
      new Request("https://x.test/api/public/chantier/ranger", {
        method: "POST",
        headers: { "x-chantier-jeton": JETON },
        body: JSON.stringify({ envoi: DOC }),
      }),
    );
    expect(r.status).toBe(404);
    expect(s.rpc).not.toHaveBeenCalled();
  });
});
