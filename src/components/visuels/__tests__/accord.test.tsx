// @vitest-environment happy-dom
// Lot 2.31 : la réponse du client (lien du lot 2.30) s'affiche sur la ligne et ne change rien ; sans interrupteur, rien.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f, createServerFn: () => ({}) }));
vi.mock("@/lib/liens/liens.functions", () => ({ droitsLiens: async () => ({ genres: ["accord"] }), listeLiens: async () => "null", verifierFichiersLien: async () => JSON.stringify({ changes: [] }) }));
vi.mock("@/lib/visuels/visuels.functions", () => ({ noterDemandeBat: async () => null, lireVisuels: async () => null, visuelsPrets: async () => true }));
vi.mock("@/hooks/use-feature-flag", () => ({ useFeatureFlag: () => false }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "u" } }) }));

import { AccordVisuel } from "../AccordVisuel";
import type { Visuel } from "@/lib/visuels/regles";
import type { Demande } from "@/lib/liens/regles";

afterEach(cleanup);
const DOC = "00000000-0000-0000-0000-0000000000d1";
const visuel = { id: "v", nom: "Fond", version: 2, fichier: { id: DOC, nom: "f.pdf", mime: "application/pdf", taille: 1 } } as unknown as Visuel;
const demande = (decision: string, source: string) => ({
  id: "d", cree_le: "2027-01-10T09:00:00Z", fichiers: [{ sens: "montre", source_document_id: source }],
  reponses: [{ id: "r", cree_le: "2027-01-12T09:00:00Z", contenu: { decision, nom: "Marie Essai", mot: "plus rouge" } }],
}) as unknown as Demande;
const montrer = (props: Partial<Parameters<typeof AccordVisuel>[0]>) => render(
  <QueryClientProvider client={new QueryClient()}>
    <AccordVisuel affaireId="a" visuel={visuel} demande={undefined} permis modifiable onCree={() => {}} {...props} />
  </QueryClientProvider>,
);

describe("bon à tirer", () => {
  it("affiche « Accord de … le 12/01 »", () => {
    montrer({ demande: demande("valide", DOC) });
    expect(screen.getByText("Accord de Marie Essai le 12/01")).toBeTruthy();
    expect(screen.queryByText("Le fichier a changé depuis cet accord")).toBeNull();
    expect(screen.queryByRole("button", { name: /Demander le bon à tirer/ })).toBeNull();
  });
  it("signale un fichier changé depuis l'accord, et permet de redemander", () => {
    montrer({ demande: demande("valide", "00000000-0000-0000-0000-0000000000d2") });
    expect(screen.getByText("Le fichier a changé depuis cet accord")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Demander le bon à tirer/ })).toBeTruthy();
  });
  it("sans interrupteur, SQL ou droit : rien du tout", () => {
    const { container } = montrer({ permis: false, demande: demande("valide", DOC) });
    expect(container.textContent).toBe("");
  });
});
