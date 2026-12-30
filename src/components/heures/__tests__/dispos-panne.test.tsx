/**
 * @vitest-environment happy-dom
 *
 * La page /dispos n'oublie le téléphone que si la base dit « Session inconnue » (P0002) : une panne ne fait rien perdre.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType } from "react";

const CLE = "setup_dispos_jeton";
const JETON = "a".repeat(64);
const semaine = {
  debut: "2027-01-18",
  fin: "2027-01-24",
  heure_limite: "2027-01-14T18:00:00+01:00",
  close: false,
};
const moi = {
  prenom: "Nina",
  permis: [],
  caces: [],
  caces_autre: null,
  semaine,
  jours: [],
  precedente: [],
  note: null,
  envoye_le: null,
};
const base = {
  erreur: null as null | { message: string; code?: string },
  lectures: [] as string[],
};

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({
    options,
    useSearch: () => ({}),
    useNavigate: () => () => {},
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (nom: string, args?: { _jeton?: string }) => {
      if (nom === "heures_module_version") return Promise.resolve({ data: 2, error: null });
      if (nom === "heures_public_moi")
        return Promise.resolve({ data: { acces: "ferme" }, error: null });
      if (nom !== "dispos_public_moi") return Promise.resolve({ data: semaine, error: null });
      base.lectures.push(args?._jeton ?? "");
      return Promise.resolve(
        base.erreur ? { data: null, error: base.erreur } : { data: moi, error: null },
      );
    },
  },
}));
vi.mock("@/lib/dispos-souvenir.functions", () => ({
  retenirTelephone: () => Promise.resolve({ retenu: true }),
}));

import { Route } from "@/routes/dispos";

const Page = (Route as unknown as { options: { component: ComponentType } }).options.component;
const ouvrir = () => {
  window.localStorage.setItem(CLE, JETON);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Page />
    </QueryClientProvider>,
  );
};

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  base.erreur = null;
  base.lectures = [];
});

describe("/dispos : panne ou téléphone inconnu", () => {
  it("une erreur sans code P0002 garde le jeton, et « Réessayer » relit", async () => {
    base.erreur = { message: "TypeError: Failed to fetch" };
    ouvrir();
    const bouton = await screen.findByRole("button", { name: "Réessayer" });
    expect(screen.queryByLabelText(/Prénom/)).not.toBeInTheDocument();
    expect(window.localStorage.getItem(CLE)).toBe(JETON);

    base.erreur = null;
    fireEvent.click(bouton);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Réessayer" })).not.toBeInTheDocument(),
    );
    await screen.findAllByText(/Nina/);
    expect(base.lectures).toEqual([JETON, JETON]);
  });

  it("« Session inconnue » (P0002) efface le jeton et ramène au formulaire", async () => {
    base.erreur = { message: "Session inconnue", code: "P0002" };
    ouvrir();
    expect(await screen.findByLabelText(/Prénom/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Réessayer" })).not.toBeInTheDocument();
    expect(window.localStorage.getItem(CLE)).toBeNull();
  });
});
