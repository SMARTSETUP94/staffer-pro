/**
 * @vitest-environment happy-dom
 *
 * Une saisie en cours ne se perd pas : la feuille ne repart de zéro que si la base a vraiment changé.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const base = { fin: "17:00", lectures: 0 };
const journee = () => ({
  jour: "2027-01-04",
  aujourdhui: "2027-01-05",
  total: false,
  arrete: false,
  lignes: [
    {
      employe_id: "e1",
      personne: "Nina Essai",
      prenom: "Nina",
      metier: "Peinture",
      id: "l1",
      genre: "affaire",
      affaire: { id: "a1", numero: "7014", nom: "Plateau fictif" },
      code: null,
      lieu: "terrain",
      etape: "Montage",
      debut: "08:00",
      fin: base.fin,
      pause: 60,
      heures: 8,
      nuit: 0,
      statut: "soumis",
      motif: null,
      source: "telephone",
      prevu: null,
      chef: null,
      chef_titre: null,
      droit: "valider",
      ailleurs: false,
      repas_non_fourni: false,
      mot: null,
      dispo: null,
    },
  ],
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    // La feuille lit aussi « qui n'a rien envoyé » : seules les lectures de la journée se comptent.
    rpc: (nom: string) => {
      if (nom === "heures_manquants")
        return Promise.resolve({ data: { personnes: [] }, error: null });
      base.lectures++;
      return Promise.resolve({ data: journee(), error: null });
    },
  },
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

import { Journee } from "../Journee";

afterEach(() => {
  cleanup();
  base.fin = "17:00";
  base.lectures = 0;
});

describe("La journée : saisies en cours", () => {
  it("une relecture identique les garde ; une ligne changée en base repart de la base", async () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <Journee date="2027-01-04" onDate={() => {}} />
      </QueryClientProvider>,
    );
    const fin = () => screen.getByRole("combobox", { name: "Fin de Nina Essai" });
    await screen.findByRole("combobox", { name: "Fin de Nina Essai" });
    fireEvent.change(fin(), { target: { value: "18:00" } });
    expect(fin()).toHaveValue("18:00");

    await new Promise((r) => setTimeout(r, 5));
    await act(() => qc.refetchQueries());
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(base.lectures).toBe(2);
    expect(fin()).toHaveValue("18:00");

    base.fin = "16:00";
    await act(() => qc.refetchQueries());
    await waitFor(() => expect(fin()).toHaveValue("16:00"));
  });
});
