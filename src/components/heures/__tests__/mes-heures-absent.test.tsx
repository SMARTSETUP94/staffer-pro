/**
 * @vitest-environment happy-dom
 *
 * Un jour « Absent », noté par un chef ou la RH : la personne le lit, n'a rien à envoyer, et peut dire pourquoi.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { AdaptateurHeures } from "../adaptateurs-heures";
import { MesHeures } from "../MesHeures";

afterEach(cleanup);

const JOUR = "2027-01-12";
const absent = { affaire: null, code: "absent", lieu: null, etape: null, chef: null };
const jour = {
  jour: JOUR,
  ferme: false,
  repas_non_fourni: false,
  mot: null,
  envoye_le: null,
  lignes: [],
  prevu: [absent],
};
const semaine = { lundi: "2027-01-11", aujourdhui: JOUR, total: 0, jours: [jour] };

describe("« Mes heures » un jour « Absent »", () => {
  it("dit « Déjà noté », n'envoie rien, et propose de dire pourquoi", async () => {
    const envoyer = vi.fn();
    const adaptateur = {
      cle: "essai",
      charger: () => Promise.resolve({ prenom: "Nina", semaine }),
      envoyer,
      chantiers: () => Promise.resolve([]),
      contexte: () => Promise.resolve(null),
    } as unknown as AdaptateurHeures;
    render(<MesHeures adaptateur={adaptateur} />);
    expect(await screen.findByText("Déjà noté, rien à envoyer.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rien à envoyer" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Dire pourquoi" }));
    fireEvent.click(await screen.findByRole("button", { name: /Arrêt maladie/ }));
    // La raison remplace « Absent » : une seule ligne, prête à partir.
    expect(screen.queryByText("Déjà noté, rien à envoyer.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "C'est ça, envoyer" })).toBeEnabled();
    expect(envoyer).not.toHaveBeenCalled();
  });
});
