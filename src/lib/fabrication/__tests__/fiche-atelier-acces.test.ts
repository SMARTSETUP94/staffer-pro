import { beforeEach, describe, expect, it, vi } from "vitest";
const { rpc, cookie } = vi.hoisted(() => ({ rpc: vi.fn(), cookie: vi.fn(() => "a".repeat(64)) }));
vi.mock("@tanstack/react-start/server", () => ({
  getCookie: cookie,
  setCookie: vi.fn(),
  getRequest: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));
import { screenPosteContext } from "../ecran-runtime.server";
import { createApercuGateway } from "../apercu-gateway";
import { createScreenGateway, ScreenAccessError } from "../ecran-core.server";
const poste = {
  poste_id: "11111111-1111-4111-8111-111111111111",
  libelle: "Poste fictif",
  metier_ids: [3],
};
beforeEach(() => {
  vi.clearAllMocks();
});
describe("Fiches — entrée, aperçu et fonctions absentes", () => {
  it("Qui est où : le contrôle serveur refuse avant toute lecture ou coche de fiche", async () => {
    rpc.mockResolvedValue({ data: { ...poste, vue: "atelier" }, error: null });
    await expect(screenPosteContext()).rejects.toThrow("planning uniquement");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("fabrication_ecran_session", expect.any(Object));
  });
  it("un poste ordinaire conserve le même contrôle serveur", async () => {
    rpc.mockResolvedValue({ data: { ...poste, vue: "poste" }, error: null });
    expect(await screenPosteContext()).toMatchObject({ vue: "poste", identity: poste });
  });
  it("PGRST202 à l'état de fiche : null ; aperçu sans lecteur : null", async () => {
    const transport = vi.fn(async () => {
      throw new ScreenAccessError("absente", "PGRST202");
    });
    expect(await createScreenGateway({ rpc: transport }).fiche("a", 3, poste.poste_id)).toBeNull();
    const apercu = createApercuGateway(async () => {
      throw new Error("lecture non attendue");
    });
    expect(await apercu.fiche(3, poste.poste_id)).toBeNull();
    expect(await apercu.ficheContenu(3, poste.poste_id, poste.poste_id)).toBeNull();
  });
});
