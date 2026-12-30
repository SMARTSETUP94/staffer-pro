/**
 * @vitest-environment happy-dom
 *
 * Une demi-journée de maladie compte 3 h 30 dans l'année, une journée 7 h.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const personne = (employe_id: string, nom: string, part: number) => ({
  employe_id,
  personne: nom,
  matricule: null,
  entree: null,
  sortie: null,
  semaines: {},
  absences: [{ jour: "2027-01-11", code: "maladie", part }],
  a_valider: 0,
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (nom: string) =>
      Promise.resolve({
        data:
          nom === "heures_annee_lire"
            ? {
                an: 2027,
                personnes: [personne("e1", "Nina Essai", 0.5), personne("e2", "Yann Essai", 1)],
              }
            : nom === "heures_manquants"
              ? { personnes: [] }
              : nom === "heures_prestataires_lire"
                ? { mois: "2027-01-01", arrete: false, lignes: [], detail: [] }
              : {
                  mois: "2027-01-01",
                  du: "2027-01-01",
                  au: "2027-01-31",
                  arrete: null,
                  personnes: [],
                },
        error: null,
      }),
  },
}));

import { Mois } from "../Mois";

afterEach(cleanup);

describe("L'année : maladie", () => {
  it("retire 3 h 30 du seuil pour une demi-journée et 7 h pour une journée", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Mois date="2027-01-04" onDate={() => {}} />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Voir l'année" }));
    // Seuil annuel de 1 607 h, moins la maladie.
    const nina = (await screen.findByText("Nina Essai")).closest("li");
    expect(nina).toHaveTextContent(/sur 1\s?603 h 30/);
    expect(screen.getByText("Yann Essai").closest("li")).toHaveTextContent(/sur 1\s?600 h/);
  });
});
