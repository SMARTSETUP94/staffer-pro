// @vitest-environment happy-dom
// Une étape de peinture touchée part sur SA pièce, même si un autre objet est ouvert avant son envoi (lot 2.29).
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useFinition } from "../useFichesMetier";

type Envoi = { piece: string; fiche: string; cle: string; coche: boolean; prenom?: string };
const banc = vi.hoisted(() => ({ envois: [] as unknown[], retenir: null as null | Promise<void> }));

vi.mock("@tanstack/react-start", () => ({ useServerFn: <T,>(f: T) => f }));
vi.mock("@/lib/fabrication/ecran.functions", () => ({
  readScreenAtelier: async ({ data }: { data: { piece: string } }) => ({
    finition: { id: `fiche-${data.piece}`, coches: [], references: [], etapes: [], chantier: [] },
  }),
  readScreenAtelierContenu: async () => ({ finition: {} }),
  mutateScreen: async ({ data }: { data: Envoi }) => {
    banc.envois.push(data);
    await banc.retenir;
    return { coches: { remplacee: false, coches: [] } };
  },
}));
vi.mock("@/lib/fabrication/apercu.functions", () => ({
  readApercuAtelier: vi.fn(),
  readApercuAtelierContenu: vi.fn(),
}));

afterEach(() => {
  cleanup();
  banc.envois = [];
  banc.retenir = null;
});

describe("étapes de peinture — la file des envois", () => {
  for (const [titre, ensuite] of [
    ["un autre objet est ouvert", "B"],
    ["on revient à la liste des pièces", null],
  ] as const)
    it(`reste sur sa pièce et sa fiche quand ${titre} avant l'envoi`, async () => {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const { result, rerender } = renderHook(
        ({ piece }: { piece: string | null }) =>
          useFinition({
            poste: "poste",
            metier: 3,
            piece,
            apercu: false,
            actif: true,
            relecture: false,
            onRemplacee: () => {},
            onErreur: () => {},
          }),
        {
          initialProps: { piece: "A" as string | null },
          wrapper: ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={client}>{children}</QueryClientProvider>
          ),
        },
      );
      await waitFor(() => expect(result.current?.contenu).toBeTruthy());

      // Le premier envoi traîne : le second attend son tour.
      let liberer = () => {};
      banc.retenir = new Promise<void>((r) => (liberer = r));
      act(() => {
        result.current!.coches.toucher("e:poncer", "Olivier");
        result.current!.coches.toucher("e:laquer", "Olivier");
      });
      await waitFor(() => expect(banc.envois).toHaveLength(1));
      rerender({ piece: ensuite });
      if (ensuite) await waitFor(() => expect(result.current?.etat.id).toBe(`fiche-${ensuite}`));
      await act(async () => liberer());

      await waitFor(() => expect(banc.envois).toHaveLength(2));
      expect(
        (banc.envois as Envoi[]).map((e) => [e.piece, e.fiche, e.cle, e.coche, e.prenom]),
      ).toEqual([
        ["A", "fiche-A", "e:poncer", true, "Olivier"],
        ["A", "fiche-A", "e:laquer", true, "Olivier"],
      ]);
    });
});
