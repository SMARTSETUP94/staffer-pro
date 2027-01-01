// @vitest-environment happy-dom
// La page du serveur sans aucune donnée, la session expirée sans réseau, et le script de démarrage.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { routeTree } from "@/routeTree.gen";

const auth = vi.hoisted(() => ({ ecoute: null as null | ((e: string, s: unknown) => void), lectures: 0 }));
vi.mock("@/integrations/supabase/client", () => {
  const requete = () => {
    const q: any = {
      select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q,
      maybeSingle: () => Promise.resolve({ data: null, error: { message: "TypeError: Failed to fetch" }, status: 0 }),
      then: (f: (v: unknown) => unknown) => {
        auth.lectures++;
        return Promise.resolve({ data: null, error: { message: "TypeError: Failed to fetch" }, status: 0 }).then(f);
      },
    };
    return q;
  };
  return {
    supabase: {
      from: requete,
      rpc: () => Promise.resolve({ data: null, error: { message: "TypeError: Failed to fetch" }, status: 0 }),
      auth: {
        getSession: async () => ({ data: { session: null } }),
        onAuthStateChange: (f: (e: string, s: unknown) => void) => {
          auth.ecoute = f;
          return { data: { subscription: { unsubscribe: () => undefined } } };
        },
      },
    },
  };
});

const reseau = (ok: boolean) => Object.defineProperty(navigator, "onLine", { value: ok, configurable: true });
/** Ce qu'un appareil peut garder d'une personne : rien ne doit paraître dans la page du serveur. */
function appareilRempli() {
  localStorage.setItem("setup_dispos_jeton", "d".repeat(64));
  document.cookie = `setup_dispos_jeton=${"d".repeat(64)}`;
  localStorage.setItem("sb-abc-auth-token", JSON.stringify({ user: { id: "u-nina", email: "nina.secrete@exemple.fr" } }));
  localStorage.setItem(
    "staffing-hl",
    JSON.stringify({ actif: true, comptes: { "u-nina": { ouvert: true, nom: "Ninasecrete", roles: [{ role: "employe", status: null }] } }, tel: { jeton: "d".repeat(16), fiche: "f", prenom: "Ninasecrete", ouvert: true } }),
  );
}

beforeEach(() => {
  localStorage.clear();
  reseau(true);
  auth.ecoute = null;
});
afterEach(() => {
  cleanup();
  reseau(true);
  history.replaceState(null, "", "/");
});

const redirection = (router: unknown) => {
  const x = (router as { _serverResult?: { type: string; redirect?: { headers: Headers } } })._serverResult;
  return x?.type === "redirect" ? x.redirect! : null;
};
/** Comme le serveur : on suit la redirection (« /mes-heures » devient « ?scope=mine »), puis on rend. */
async function serveur(url: string) {
  for (let i = 0; i < 3; i++) {
    const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }), isServer: true });
    await router.load();
    const r = redirection(router);
    if (!r) return router;
    url = r.headers.get("location")!;
  }
  throw new Error(`Redirection sans fin : ${url}`);
}

describe("La page rendue par le serveur", () => {
  it.each(["/dispos?vue=heures", "/dispos?vue=planning", "/mon-planning", "/mes-heures", "/heures-equipe"])(
    "%s ne contient aucune donnée de la personne",
    { timeout: 30_000 },
    async (url) => {
      appareilRempli();
      const router = await serveur(url);
      const html = renderToString(<RouterProvider router={router} />);
      expect(html.length).toBeGreaterThan(200);
      expect(html).toContain("animate-spin");
      expect(html).not.toMatch(/Ninasecrete|nina\.secrete|u-nina|dddddddd|saisies à envoyer|Hors ligne/);
    },
  );
  it("/heures ne rend rien : elle renvoie vers /dispos", async () => {
    const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/heures"] }), isServer: true });
    await router.load();
    expect(redirection(router)?.headers.get("location")).toBe("/dispos?vue=heures");
  });
});

function Qui() {
  const { user, loading, rolesLoaded, roles } = useAuth();
  return <p>{loading || !rolesLoaded ? "lecture" : `${user?.id ?? "personne"} ${roles.join(",")}`}</p>;
}
const ouvrirEn = (chemin: string) => history.replaceState(null, "", chemin);

describe("Session expirée sans réseau", () => {
  it("sur une page hors ligne, le compte lu en dernier reste ; une session refusée renvoie à la connexion", async () => {
    appareilRempli();
    ouvrirEn("/mes-heures");
    reseau(false);
    render(<AuthProvider><Qui /></AuthProvider>);
    act(() => auth.ecoute!("INITIAL_SESSION", null));
    expect(await screen.findByText("u-nina employe")).toBeTruthy();
    reseau(true);
    act(() => auth.ecoute!("SIGNED_OUT", null));
    await waitFor(() => expect(screen.getByText("personne")).toBeTruthy());
  });
  it("sur une autre page, ou interrupteur fermé : la connexion, comme aujourd'hui", async () => {
    appareilRempli();
    ouvrirEn("/affaires");
    reseau(false);
    render(<AuthProvider><Qui /></AuthProvider>);
    act(() => auth.ecoute!("INITIAL_SESSION", null));
    expect(await screen.findByText("personne")).toBeTruthy();
    cleanup();
    localStorage.setItem("staffing-hl", JSON.stringify({ actif: false, comptes: { "u-nina": { ouvert: false } } }));
    ouvrirEn("/mes-heures");
    render(<AuthProvider><Qui /></AuthProvider>);
    act(() => auth.ecoute!("INITIAL_SESSION", null));
    expect(await screen.findByText("personne")).toBeTruthy();
  });
});

const SCRIPT = /const BOOTSTRAP_GUARD_SCRIPT = String\.raw`([\s\S]*?)`;/.exec(readFileSync("src/routes/__root.tsx", "utf8"))![1]!;

describe("Démarrage", () => {
  const lancer = (actif: boolean, enLigne: boolean, saisie: boolean, inscrits: string[] = []) => {
    document.body.innerHTML = "";
    localStorage.setItem("staffing-hl", JSON.stringify({ actif, comptes: {} }));
    const ecoutes: Record<string, (e: unknown) => void> = {};
    const desinscrits: string[] = [];
    const reload = vi.fn();
    const sessionStorage = { getItem: () => null, setItem: () => undefined };
    const fenetre: Record<string, unknown> = {
      location: { origin: "https://staffing.setup.paris", reload },
      addEventListener: (t: string, f: (e: unknown) => void) => (ecoutes[t] = f),
    };
    const navigateur = {
      onLine: enLigne,
      serviceWorker: {
        controller: null,
        getRegistrations: async () =>
          inscrits.map((u) => ({ active: { scriptURL: u }, unregister: async () => desinscrits.push(u) })),
      },
    };
    new Function("window", "navigator", "document", "sessionStorage", "localStorage", "setTimeout", "URL", SCRIPT)(
      fenetre, navigateur, document, sessionStorage, localStorage, () => 0, URL,
    );
    fenetre["__staffingSaisie"] = saisie;
    const preventDefault = vi.fn();
    ecoutes["vite:preloadError"]!({ payload: "x", preventDefault });
    return { reload, desinscrits };
  };
  it("interrupteur fermé : recharge comme aujourd'hui, même pendant une saisie", () => {
    expect(lancer(false, false, true).reload).toHaveBeenCalled();
    expect(document.getElementById("staffing-maj")).toBeNull();
  });
  it("ouvert : jamais sans réseau ni pendant une saisie, « Mettre à jour » attend le doigt", () => {
    for (const [enLigne, saisie] of [[false, false], [true, true]] as const) {
      const r = lancer(true, enLigne, saisie);
      expect(r.reload).not.toHaveBeenCalled();
      const b = document.getElementById("staffing-maj")!;
      expect(b.textContent).toBe("Mettre à jour");
      b.click();
      expect(r.reload).toHaveBeenCalledTimes(1);
    }
    expect(lancer(true, true, false).reload).toHaveBeenCalled();
  });
  it("désinscrit tous les service workers, sauf celui du hors ligne", async () => {
    const r = lancer(false, true, false, [
      "https://staffing.setup.paris/hors-ligne.js",
      "https://staffing.setup.paris/sw.js",
      "https://autre.example/hors-ligne.js",
    ]);
    await new Promise((ok) => setTimeout(ok, 0));
    expect(r.desinscrits).toEqual(["https://staffing.setup.paris/sw.js", "https://autre.example/hors-ligne.js"]);
  });
});
