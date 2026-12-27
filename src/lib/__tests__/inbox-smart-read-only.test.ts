import { describe, expect, it, vi, afterEach } from "vitest";

vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));
import { createClient } from "@supabase/supabase-js";
import { Route } from "../../routes/api/public/hooks/poll-smart-inbox";

const handler = (Route as unknown as { server: { handlers: { POST: (arg: { request: Request }) => Promise<Response> } } }).server.handlers.POST;

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

// Gabin, 7 nov. 2026 : smart@ n'est plus relevée ; seule devis@ alimente Demandes clients.
describe("relevé SMART désactivé", () => {
  it("refuse (410) sans lire Outlook ni toucher à la base, même avec la bonne clé", async () => {
    for (const key of ["LOVABLE_API_KEY", "MICROSOFT_OUTLOOK_API_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_PUBLISHABLE_KEY"]) vi.stubEnv(key, "test-key");
    vi.stubEnv("SUPABASE_URL", "https://example.com");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await handler({ request: new Request("http://localhost/api/public/hooks/poll-smart-inbox", { method: "POST", headers: { apikey: "test-key" } }) });
    expect(response.status).toBe(410);
    expect(await response.json()).toMatchObject({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(createClient).not.toHaveBeenCalled();
  });
});
