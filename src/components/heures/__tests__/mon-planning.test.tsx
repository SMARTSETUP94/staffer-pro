/**
 * @vitest-environment happy-dom
 *
 * « Mon planning » : la journée, l'équipe, ce qui a changé, et une panne de réseau qui ne fait rien perdre.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { AdaptateurHeures } from "../adaptateurs-heures";
import { MonPlanning } from "../MonPlanning";
import type { Mission, MonPlanning as Planning } from "@/lib/mon-planning";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const montage: Mission = {
  id: "etape-1",
  type: "montage",
  affaire: { id: "c1", numero: "7101", nom: "Vitrine" },
  debut: "07:30",
  fin: "17:00",
  lieu: "1 rue du Test, Paris",
  acces: "Quai B",
  consigne: "Sur place : Paul, 06 11 00 09 01.",
  chef: true,
  avec: [{ nom: "Théo Bricourt", referent: true }, { nom: "Aya Lemoine" }],
};
const planning = (par: Record<string, Mission[]>): Planning => ({
  prenom: "Nina",
  intermittent: true,
  aujourdhui: "2027-01-05",
  du: "2027-01-04",
  au: "2027-01-17",
  lu_le: "2027-01-05T06:10:00Z",
  atelier: "8 avenue de l'Atelier",
  jours: Array.from({ length: 14 }, (_, i) => {
    const jour = `2027-01-${String(4 + i).padStart(2, "0")}`;
    return { jour, missions: par[jour] ?? [] };
  }),
  etudes: [],
});
const monter = (lire: () => Promise<Planning>) => {
  const adaptateur = { cle: "essai", planning: lire } as unknown as AdaptateurHeures;
  return render(<MonPlanning adaptateur={adaptateur} />);
};

describe("« Mon planning »", () => {
  it("dit où, quand et avec qui ; appelle et mène sur place", async () => {
    monter(() => Promise.resolve(planning({ "2027-01-05": [montage], "2027-01-06": [montage] })));
    const auj = within(await screen.findByRole("region", { name: "Mardi 5 janvier" }));
    expect(auj.getByText("Montage")).toBeInTheDocument();
    expect(auj.getByText(/7\sh\s30 à 17\sh/)).toBeInTheDocument();
    expect(auj.getByText("Théo Bricourt (référent du jour), Aya Lemoine")).toBeInTheDocument();
    expect(auj.getByText("Vous êtes chef d'équipe.")).toBeInTheDocument();
    expect(auj.getByRole("link", { name: "06 11 00 09 01" })).toHaveAttribute(
      "href",
      "tel:0611000901",
    );
    expect(auj.getByRole("link", { name: "Y aller : 1 rue du Test, Paris" })).toHaveAttribute(
      "href",
      expect.stringContaining("google.com/maps"),
    );
    // La même étape, le lendemain : ses consignes sont écrites une seule fois.
    const demain = within(screen.getByRole("region", { name: "Mercredi 6 janvier" }));
    expect(demain.queryByText(/Quai B/)).not.toBeInTheDocument();
    fireEvent.click(demain.getByRole("button", { name: "Mêmes consignes que mardi 5" }));
    expect(demain.getByText(/Quai B/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Ce qui a changé" })).not.toBeInTheDocument();
  });

  it("au retour, dit ce qui a changé jusqu'à « C'est noté »", async () => {
    monter(() => Promise.resolve(planning({ "2027-01-05": [montage] })));
    await screen.findByRole("region", { name: "Mardi 5 janvier" });
    cleanup();
    monter(() => Promise.resolve(planning({ "2027-01-05": [{ ...montage, debut: "06:00" }] })));
    const bandeau = await screen.findByRole("region", { name: "Ce qui a changé" });
    expect(bandeau).toHaveTextContent(/Changé, mardi 5\. Montage, 7101 Vitrine : 6\sh à 17\sh/);
    fireEvent.click(within(bandeau).getByRole("button", { name: "C'est noté" }));
    expect(screen.queryByRole("region", { name: "Ce qui a changé" })).not.toBeInTheDocument();
  });

  it("sans réseau, garde le planning déjà lu ; à la première lecture, propose de réessayer", async () => {
    let panne = true;
    monter(() =>
      panne ? Promise.reject(new Error("Pas de réseau.")) : Promise.resolve(planning({})),
    );
    const bouton = await screen.findByRole("button", { name: "Réessayer" });
    panne = false;
    fireEvent.click(bouton);
    await screen.findByText(/Rien d'autre n'est prévu cette semaine/);
    panne = true;
    fireEvent.click(screen.getByRole("button", { name: /À jour à/ }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/Pas de réseau\. Planning lu à/),
    );
    expect(screen.getByText(/Rien d'autre n'est prévu cette semaine/)).toBeInTheDocument();
  });
});
