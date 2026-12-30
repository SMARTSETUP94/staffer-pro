/**
 * @vitest-environment happy-dom
 *
 * Les deux portes de « Mon planning » : l'onglet de /dispos (et ce que le lien annonce), et le compte sans fiche.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType } from "react";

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
const planning = {
  acces: "ouvert",
  prenom: "Nina",
  intermittent: false,
  aujourdhui: "2027-01-12",
  du: "2027-01-11",
  au: "2027-01-24",
  lu_le: "2027-01-12T06:10:00Z",
  jours: [],
  etudes: [],
};
const banc = vi.hoisted(() => ({ vue: undefined as string | undefined }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({
    options,
    useSearch: () => (banc.vue ? { vue: banc.vue } : {}),
    useNavigate: () => () => {},
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (nom: string, args?: { _jour?: string }) => {
      const rendre = (data: unknown) => Promise.resolve({ data, error: null });
      if (nom === "heures_module_version") return rendre(2);
      if (nom === "dispos_public_semaine") return rendre(semaine);
      if (nom === "dispos_public_moi") return rendre(moi);
      // La porte répond ; la semaine de saisie, elle, reste en lecture : seul l'onglet compte ici.
      if (nom === "heures_public_moi")
        return args?._jour ? rendre({ acces: "ouvert" }) : new Promise(() => {});
      if (nom === "planning_public_moi") return rendre(planning);
      if (nom === "planning_moi") return rendre({ acces: "sans_fiche" });
      return new Promise(() => {});
    },
  },
}));
vi.mock("@/lib/dispos-souvenir.functions", () => ({
  retenirTelephone: () => Promise.resolve({ retenu: true }),
}));

import { Route } from "@/routes/dispos";
import { MonPlanning } from "../MonPlanning";
import { adaptateurCompte } from "../adaptateurs-heures";

type Meta = { title?: string; name?: string; property?: string; content?: string };
const options = (
  Route as unknown as {
    options: {
      component: ComponentType;
      head: (c: { match: { search: { vue?: string } } }) => { meta: Meta[] };
      validateSearch: (s: Record<string, unknown>) => { vue?: string };
    };
  }
).options;
const ouvrir = (vue?: string) => {
  banc.vue = vue;
  window.localStorage.setItem("setup_dispos_jeton", "a".repeat(64));
  const Page = options.component;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Page />
    </QueryClientProvider>,
  );
};
const onglet = (name: string) => screen.findByRole("button", { name, pressed: true });

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("/dispos et « Mon planning »", () => {
  it("?vue=planning ouvre l'onglet et l'annonce dans le lien partagé", async () => {
    expect(options.validateSearch({ vue: "planning" })).toEqual({ vue: "planning" });
    const meta = options.head({ match: { search: { vue: "planning" } } }).meta;
    const lu = (cle: string) => meta.find((m) => m.name === cle || m.property === cle)?.content;
    expect(meta[0]?.title).toBe("Mon planning — SET UP");
    expect(lu("og:title")).toBe("Mon planning — SET UP");
    expect(lu("og:description")).toBe("Où aller, à quelle heure et avec qui.");
    expect(lu("description")).toBe(
      "Où aller, à quelle heure et avec qui, cette semaine et la suivante.",
    );
    expect(lu("robots")).toBe("noindex");

    ouvrir("planning");
    expect(await onglet("Mon planning")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Mon planning" })).toBeInTheDocument();
  });

  it("sans précision, « Mes heures » reste l'onglet ouvert", async () => {
    ouvrir();
    expect(await onglet("Mes heures")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mon planning" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.queryByRole("heading", { name: "Mon planning" })).not.toBeInTheDocument();
  });
});

describe("Un compte sans fiche", () => {
  it("lit quoi faire, et peut réessayer", async () => {
    render(<MonPlanning adaptateur={adaptateurCompte("compte-sans-fiche")} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Aucune fiche salarié n'est reliée à votre compte : voyez avec la RH.",
    );
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });
});
