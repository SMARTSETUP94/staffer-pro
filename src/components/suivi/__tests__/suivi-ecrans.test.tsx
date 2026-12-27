/**
 * @vitest-environment happy-dom
 *
 * Écrans du suivi commercial : rien tant que la base n'est pas prête, raison de perte jamais choisie d'avance,
 * entrée « À facturer » jamais proposée à un compte d'atelier.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { visibleSidebarSections } from "@/lib/sidebar-navigation";

const base = { pret: false, appels: [] as string[] };
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (f: string) => { base.appels.push(f); return Promise.resolve(base.pret ? { data: { rows: [] }, error: null } : { data: null, error: { code: "PGRST202", message: "" } }); },
    from: (t: string) => { base.appels.push(t); throw new Error("lecture inattendue"); },
  },
}));
vi.mock("@/hooks/use-capability", () => ({ useCapability: () => true }));

import { RappelsCard } from "../RappelsCard";
import { StockageCard, FinsDeStockage } from "../Stockage";
import { SuiviOpportunite } from "../SuiviOpportunite";
import { RaisonPerteDialog } from "../RaisonPerteDialog";

const avec = (n: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{n}</QueryClientProvider>);
afterEach(() => { cleanup(); base.pret = false; base.appels = []; });

describe("écrans du suivi commercial", () => {
  it("base pas prête : aucune carte, aucune erreur, aucune autre lecture", async () => {
    const vue = avec(<><RappelsCard clientId="c" /><StockageCard affaireId="a" /><FinsDeStockage /><SuiviOpportunite affaireId="a" phase="opportunite" statut="perdu" canEdit /></>);
    await waitFor(() => expect(base.appels).toContain("mcp_charge_affaires_2_prete"));
    await new Promise((r) => setTimeout(r, 20));
    expect(vue.container).toBeEmptyDOMElement();
    expect([...new Set(base.appels)]).toEqual(["mcp_charge_affaires_2_prete"]);
  });
  it("base prête : la carte Rappels apparaît", async () => {
    base.pret = true;
    avec(<RappelsCard clientId="c" />);
    expect(await screen.findByText("Aucun rappel.")).toBeInTheDocument();
  });
  it("la raison de perte n'est jamais choisie à la place de la personne", () => {
    avec(<RaisonPerteDialog titre="x" onValider={() => {}} onFermer={() => {}} />);
    expect(screen.getByRole("button", { name: "Passer en Perdu" })).toBeDisabled();
  });
  it("« À facturer » : avec le droit de voir les devis, jamais pour un compte d'atelier seul", () => {
    const urls = (roles: string[], caps = ["devis.view"]) => visibleSidebarSections(new Set(caps), true, roles).flatMap((s) => s.items.map((i) => i.url));
    expect(urls(["commercial"])).toContain("/facturation");
    expect(urls(["atelier_chef"])).not.toContain("/facturation");
    expect(urls(["commercial"], [])).not.toContain("/facturation");
  });
});
