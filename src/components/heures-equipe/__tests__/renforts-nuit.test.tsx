/**
 * @vitest-environment happy-dom
 *
 * Une nuit commencée la veille peut croiser le matin : la base refuse, la carte propose
 * alors de déclarer qu'il s'agit d'autres personnes.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Geste, JourEquipe } from "@/lib/heures-equipe";

const A = { id: "a1", numero: "6101", nom: "Plateau fictif" };
const REFUS =
  "Roads de nuit est déjà noté sur le 13 janvier, de 22 h à 6 h. Changez l'horaire ou le chantier.";
const appels: Geste[][] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (nom: string, args?: Record<string, unknown>) => {
      if (nom === "heures_equipe_enregistrer") {
        appels.push(args?.["_actions"] as Geste[]);
        return Promise.resolve(
          appels.length === 1
            ? { data: null, error: { message: REFUS } }
            : {
                data: {
                  validees: 0,
                  corrigees: 0,
                  demandees: 0,
                  saisies: 0,
                  repas: 0,
                  equipe: 0,
                  renforts: 1,
                },
                error: null,
              },
        );
      }
      return Promise.resolve({ data: nom === "heures_chantiers" ? [A] : null, error: null });
    },
  },
}));

import { Renforts } from "../Renforts";

const data: JourEquipe = {
  jour: "2027-01-14",
  aujourdhui: "2027-01-14",
  total: false,
  arrete: false,
  lignes: [],
  renforts: {
    ecrit: true,
    lignes: [],
    societes: [{ id: "s1", nom: "Roads de nuit", genre: "road" }],
    metiers: [{ id: 7, libelle: "Machiniste", code: "machiniste" }],
    mon_metier: null,
  },
};

afterEach(() => {
  cleanup();
  appels.length = 0;
});

describe("Renforts : nuit commencée la veille", () => {
  it("reprend le refus de la base, puis envoie en_plus après confirmation", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Renforts
          data={data}
          modeles={[{ affaire: A, lieu: "terrain", debut: "05:00", fin: "08:00", pause: 0 }]}
        />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ajouter des renforts" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Quelle société" }), {
      target: { value: "Roads de nuit" },
    });
    expect(screen.queryByRole("checkbox", { name: "Ce sont d'autres personnes" })).toBeNull();

    // Le 13, 22 h → 6 h ; le 14, cette société est déclarée dès 5 h.
    fireEvent.click(screen.getByRole("button", { name: "Ajouter 2 roads" }));
    const statut = await screen.findByRole("status");
    expect(statut).toHaveTextContent(
      "Roads de nuit est déjà noté sur le 13 janvier, de 22 h à 6 h.",
    );
    const autres = within(statut).getByRole("checkbox", {
      name: "Ce sont d'autres personnes",
    });
    fireEvent.click(autres);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter 2 roads" }));

    await waitFor(() => expect(appels).toHaveLength(2));
    expect(appels[0]?.[0]).not.toHaveProperty("en_plus");
    expect(appels[1]?.[0]).toMatchObject({
      type: "renfort",
      jour: "2027-01-14",
      affaire_id: "a1",
      societe_id: "s1",
      debut: "05:00",
      fin: "08:00",
      en_plus: true,
    });
  });
});
