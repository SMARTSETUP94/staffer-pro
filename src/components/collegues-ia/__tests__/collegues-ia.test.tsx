/**
 * @vitest-environment happy-dom
 *
 * Écran « Collègues IA » : message clair tant que les tables manquent ; une fois là, fiches, niveaux et travaux avec qui a décidé.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const base = { tables: {} as Record<string, { data: unknown; error: unknown }>, lues: [] as string[] };
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(() => Promise.resolve({ data: null, error: null })),
    from: (t: string) => {
      base.lues.push(t);
      const reponse = base.tables[t] ?? { data: [], error: null };
      const q: any = new Proxy({}, { get: (_o, m: string) => m === "then" ? (ok: (r: unknown) => unknown) => Promise.resolve(reponse).then(ok) : () => q });
      return q;
    },
  },
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));

import { ColleguesIA } from "../ColleguesIA";

const afficher = () => render(<QueryClientProvider client={new QueryClient()}><ColleguesIA /></QueryClientProvider>);
afterEach(() => { cleanup(); base.tables = {}; base.lues = []; });

describe("écran Collègues IA", () => {
  it("tables absentes : « Cette page attend une mise à jour de la base », aucun bouton, aucune autre lecture", async () => {
    base.tables["agents_ia"] = { data: null, error: { code: "PGRST205", message: "Could not find the table" } };
    afficher();
    expect(await screen.findByText("Cette page attend une mise à jour de la base.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Nouveau collègue|Tout suspendre/ })).toBeNull();
    expect(base.lues).toEqual(["agents_ia"]);
  });
  it("éteint : « Tout suspendre » inactif ; travaux avec la personne qui a décidé", async () => {
    base.tables["agents_ia"] = { data: [{ id: "a", code: "assistante", nom: "Collègue fictif", metier: "Suivi", description: "", statut: "projet", responsable_id: null, adresse_mail: null }], error: null };
    base.tables["agents_ia_travaux"] = { data: [{ id: "w", agent_id: "a", affaire_id: null, tache: "trier_demandes", titre: "Tri fictif", statut: "refuse", prepare_le: "2026-01-02T10:00:00Z",
      expire_le: "2026-01-16T10:00:00Z", decide_par: "u", decide_le: "2026-01-03T10:00:00Z", motif: "Hors sujet" }], error: null };
    base.tables["profiles"] = { data: [{ id: "u", full_name: "Personne Fictive" }], error: null };
    base.tables["feature_flags"] = { data: { enabled_globally: false }, error: null };
    base.tables["agents_ia_journal"] = { data: [{ id: "j", agent_id: "a", evenement: "statut", avant: { statut: "en_service" }, apres: { statut: "suspendu" }, fait_par: "u", fait_le: "2026-01-04T10:00:00Z" }], error: null };
    afficher();
    expect(await screen.findByText("Tri fictif")).toBeInTheDocument();
    expect(screen.getByText(/Décidé par Personne Fictive le .* — Hors sujet/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tout suspendre" })).toBeDisabled();
    expect(screen.getByText(/sont éteints : aucun dépôt ni décision/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Collègue fictif/ }));
    expect(screen.getByText("Obligatoire pour la mise en service.")).toBeInTheDocument();
    expect(screen.getByText("Aucune tâche : ce collègue ne peut rien déposer.")).toBeInTheDocument();
    expect(await screen.findByText("Statut : En service → Suspendu")).toBeInTheDocument();
    expect(screen.getByText(/Personne Fictive, le 4 janv\. 2026/)).toBeInTheDocument();
  });
});
