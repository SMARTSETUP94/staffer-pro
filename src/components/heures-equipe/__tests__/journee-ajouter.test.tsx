/**
 * @vitest-environment happy-dom
 *
 * « Ajouter une personne » : une personne déjà là reste proposée pour un autre chantier, jamais pour le même ;
 * une absence seulement posée n'empêche pas de noter des heures.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const A = { id: "a1", numero: "6101", nom: "Plateau fictif" };
const B = { id: "a2", numero: "7014", nom: "Décor fictif" };
const qui = (employe_id: string, personne: string) => ({
  employe_id,
  personne,
  prenom: personne.split(" ")[0],
  metier: "Peinture",
});
const ligne = (employe_id: string, personne: string, x: object) => ({
  ...qui(employe_id, personne),
  id: null,
  genre: "affaire",
  affaire: null,
  code: null,
  lieu: null,
  etape: null,
  debut: null,
  fin: null,
  pause: null,
  heures: null,
  nuit: null,
  statut: null,
  motif: null,
  source: null,
  prevu: null,
  chef: null,
  chef_titre: null,
  droit: "valider",
  ailleurs: false,
  repas_non_fourni: false,
  mot: null,
  dispo: null,
  ...x,
});
const envoyee = { debut: "08:00", fin: "12:00", pause: 0, heures: 4, nuit: 0, statut: "soumis" };
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (nom: string) =>
      Promise.resolve({
        data:
          nom === "heures_manquants"
            ? { personnes: [] }
            : nom === "heures_chantiers"
              ? [A, B]
              : nom === "heures_equipe_personnes"
                ? [
                    { ...qui("e1", "Nina Essai"), dispo: "journee", pris: false },
                    { ...qui("e2", "Yann Essai"), dispo: "journee", pris: false },
                  ]
                : {
                    jour: "2027-01-04",
                    aujourdhui: "2027-01-05",
                    total: false,
                    arrete: false,
                    lignes: [
                      ligne("e1", "Nina Essai", { id: "l1", affaire: A, ...envoyee }),
                      ligne("e2", "Yann Essai", { genre: "code", code: "absent" }),
                    ],
                  },
        error: null,
      }),
  },
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

import { Journee } from "../Journee";

afterEach(cleanup);

describe("Ajouter une personne", () => {
  it("cachée pour son chantier, proposée pour un autre ; une absence posée se dit", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Journee date="2027-01-04" onDate={() => {}} />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Ajouter une personne/ }));
    const chantier = screen.getByRole("combobox", { name: "Sur quel chantier" });
    await screen.findByRole("option", { name: /7014/ });
    const chercher = screen.getByRole("textbox", { name: "Chercher une personne" });
    fireEvent.change(chercher, { target: { value: "essai" } });
    // Son chantier : Nina n'y est pas reproposée ; Yann, absent posé, l'est.
    expect(await screen.findByRole("button", { name: "+ Yann" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ Nina" })).not.toBeInTheDocument();
    expect(screen.getByText(/absence posée ce jour-là/)).toBeInTheDocument();
    fireEvent.change(chantier, { target: { value: "a2" } });
    expect(await screen.findByRole("button", { name: "+ Nina" })).toBeInTheDocument();
    expect(screen.getByText(/déjà là : 6101/)).toBeInTheDocument();
    // Sans recherche, seule une personne pas encore là est suggérée.
    fireEvent.change(chercher, { target: { value: "" } });
    expect(screen.queryByRole("button", { name: "+ Nina" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Yann" })).toBeInTheDocument();
  });
});
