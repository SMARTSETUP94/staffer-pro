/**
 * @vitest-environment happy-dom
 *
 * La palette ne propose « Mon planning » qu'aux comptes qui peuvent ouvrir la page.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

const banc = vi.hoisted(() => ({ role: "employe", droits: [] as string[] }));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => () => {} }));
vi.mock("@/integrations/supabase/client", () => {
  const vide = () => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "order", "limit", "or", "eq"]) q[m] = () => q;
    q["then"] = (ok: (r: { data: never[] }) => void) => ok({ data: [] });
    return q;
  };
  return { supabase: { from: vide } };
});
vi.mock("@/lib/preview-context", () => ({
  usePreview: () => ({ effectiveRole: banc.role, isEmployePreview: false }),
}));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ roles: [banc.role] }) }));
vi.mock("@/hooks/use-module-heures", () => ({ useModuleHeures: () => ({ ouvert: true }) }));
vi.mock("@/hooks/use-capability", () => ({
  useCapabilitiesSet: () => ({ data: new Set(banc.droits) }),
}));

import { CommandPalette } from "../CommandPalette";

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = () => {};
});
afterEach(cleanup);

const ouvrir = (role: string, droits: string[]) => {
  banc.role = role;
  banc.droits = droits;
  render(<CommandPalette />);
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
};

describe("Palette : « Mon planning »", () => {
  it.each(["heures.personnelles.saisir", "mes_heures.view"])("proposé avec %s", async (droit) => {
    for (const role of ["employe", "chef_chantier"]) {
      ouvrir(role, [droit]);
      expect(await screen.findByRole("option", { name: "Mon planning" })).toBeInTheDocument();
      cleanup();
    }
  });
  it.each(["employe", "logistique", "comptable"])(
    "absent sans ces droits (%s), comme la page est refusée",
    async (role) => {
      ouvrir(role, ["section.affaires", "logistique.planning.view"]);
      // La palette est bien ouverte.
      expect((await screen.findAllByRole("option")).length).toBeGreaterThan(0);
      expect(screen.queryByRole("option", { name: "Mon planning" })).not.toBeInTheDocument();
    },
  );
});
