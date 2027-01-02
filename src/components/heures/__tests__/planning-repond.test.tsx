/**
 * @vitest-environment happy-dom
 *
 * « Mon planning répond » : rien de plus sans la base ; « J'ai vu », « Je viens » et le congé. Données inventées.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { AdaptateurHeures, ApiRepond } from "../adaptateurs-heures";
import { MonPlanning } from "../MonPlanning";
import type { Mission, MonPlanning as Planning } from "@/lib/mon-planning";
import type { PageRepond } from "@/lib/planning-repond";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const montage: Mission = { id: "e1", type: "montage", affaire: { id: "c1", numero: "6101", nom: "Plateau" }, debut: "08:00", avec: [] };
const planning = (repond: boolean): Planning => ({
  prenom: "Mila",
  intermittent: true,
  aujourdhui: "2027-01-05",
  du: "2027-01-04",
  au: "2027-01-17",
  lu_le: "2027-01-05T06:10:00Z",
  jours: Array.from({ length: 14 }, (_, i) => {
    const jour = `2027-01-${String(4 + i).padStart(2, "0")}`;
    return { jour, missions: jour === "2027-01-07" || jour === "2027-01-08" ? [montage] : [] };
  }),
  etudes: [],
  ...(repond ? { repond: true } : {}),
});
const page = (plus: Partial<PageRepond> = {}): PageRepond => ({
  acces: "ouvert",
  mode: "reponse",
  changements: [],
  etapes: { e1: {} },
  conge: false,
  aujourdhui: "2027-01-05",
  demandes: [],
  ...plus,
});
const bouge = { genre: "nouveau" as const, avant: null, apres: { jour: "2027-01-07", cle: "e1", affaire_id: "c1", type: "montage", debut: "08:00" }, numero: "6101", nom: "Plateau" };

function monter(p: PageRepond, { repond = true }: { repond?: boolean } = {}) {
  const api = {
    lire: vi.fn(async () => p),
    vu: vi.fn(async () => ({ ...p, changements: [] })),
    repondre: vi.fn(async () => ({ ...p, etapes: { e1: { etat: "oui" as const } } })),
    demander: vi.fn(async () => ({ erreur: "Tu as déjà une demande sur ces jours-là." })),
    retirer: vi.fn(async () => p),
  } satisfies ApiRepond;
  const adaptateur = { cle: "essai", planning: async () => planning(repond), repond: api } as unknown as AdaptateurHeures;
  render(<MonPlanning adaptateur={adaptateur} />);
  return api;
}

describe("« Mon planning répond »", () => {
  it("SQL absent : aucun appel de plus, aucun bouton", async () => {
    const api = monter(page({ changements: [bouge], conge: true }), { repond: false });
    await screen.findByRole("region", { name: "Jeudi 7 janvier" });
    expect(api.lire).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "J'ai vu" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Je viens" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Demander un congé" })).not.toBeInTheDocument();
  });

  it("« Ton planning a bougé » en tête, jusqu'à « J'ai vu »", async () => {
    const api = monter(page({ changements: [bouge] }));
    const encadre = await screen.findByRole("region", { name: "Ton planning a bougé" });
    expect(encadre).toHaveTextContent(/Nouveau : montage 6101, jeudi 7, 8\sh/);
    fireEvent.click(within(encadre).getByRole("button", { name: "J'ai vu" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Ton planning a bougé" })).not.toBeInTheDocument());
    expect(api.vu).toHaveBeenCalledWith([bouge]);
  });

  it("intermittent : « Je viens » une seule fois par étape ; « Je ne peux pas » rappelle de ne rien écrire sur sa santé", async () => {
    const api = monter(page());
    const oui = await screen.findByRole("button", { name: "Je viens" });
    // Deux jours, une seule question.
    expect(screen.getAllByRole("button", { name: "Je viens" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Je ne peux pas" }));
    expect(screen.getByText("N'écris rien sur ta santé.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    fireEvent.click(screen.getByRole("button", { name: "Je viens" }));
    await waitFor(() => expect(api.repondre).toHaveBeenCalledWith("e1", "oui", ""));
    expect(oui).toBeDefined();
    expect(await screen.findByText("Tu as dit : je viens.")).toBeInTheDocument();
  });

  it("salarié : « Signaler un souci » seulement ; le congé dit quoi faire pour un arrêt et où voir le solde", async () => {
    const api = monter(page({ mode: "souci", conge: true }));
    await screen.findByRole("button", { name: "Signaler un souci" });
    expect(screen.queryByRole("button", { name: "Je viens" })).not.toBeInTheDocument();
    expect(screen.getByText("Ton solde n'est pas dans Staffing : demande-le à la RH.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Demander un congé" }));
    expect(screen.getByText("Pour un arrêt maladie, préviens ton chef et la RH.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Du"), { target: { value: "2027-03-01" } });
    expect(screen.getByLabelText("Demi-journée")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Envoyer la demande" }));
    expect(await screen.findByText("Tu as déjà une demande sur ces jours-là.")).toBeInTheDocument();
    expect(api.demander).toHaveBeenCalledWith(expect.objectContaining({ du: "2027-03-01", au: "2027-03-01", type: "conges", demi: null }));
  });
});
