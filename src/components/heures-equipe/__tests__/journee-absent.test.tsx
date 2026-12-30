/**
 * @vitest-environment happy-dom
 *
 * Une absence seulement posée par la RH ne se coche pas (le chef n'a pas le motif à enregistrer) ;
 * un arrêt envoyé par la personne se valide toujours, et un absent n'est pas « sans heures ».
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const absent = (employe_id: string, personne: string, id: string | null) => ({
  employe_id,
  personne,
  prenom: personne.split(" ")[0],
  metier: "Peinture",
  id,
  genre: "code",
  affaire: null,
  code: "absent",
  lieu: null,
  etape: null,
  debut: null,
  fin: null,
  pause: id ? 0 : null,
  heures: id ? 0 : null,
  nuit: id ? 0 : null,
  statut: id ? "soumis" : null,
  motif: null,
  source: id ? "telephone" : null,
  prevu: null,
  chef: null,
  chef_titre: null,
  droit: "valider",
  ailleurs: false,
  repas_non_fourni: false,
  mot: null,
  dispo: null,
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (nom: string) =>
      Promise.resolve({
        data:
          nom === "heures_manquants"
            ? { personnes: [] }
            : {
                jour: "2027-01-04",
                aujourdhui: "2027-01-05",
                total: false,
                arrete: false,
                lignes: [absent("e1", "Nina Essai", null), absent("e2", "Yann Essai", "l2")],
              },
        error: null,
      }),
  },
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

import { Journee } from "../Journee";

afterEach(cleanup);

describe("La journée : « Absent »", () => {
  it("la case d'une ligne posée est fermée ; celle d'un arrêt envoyé reste ouverte", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Journee date="2027-01-04" onDate={() => {}} />
      </QueryClientProvider>,
    );
    const posee = await screen.findByRole("checkbox", { name: "Nina Essai était là" });
    expect(posee).toBeDisabled();
    expect(posee).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Yann Essai était là" })).toBeEnabled();
    expect(screen.queryByText(/sans heures/)).not.toBeInTheDocument();
  });
});
