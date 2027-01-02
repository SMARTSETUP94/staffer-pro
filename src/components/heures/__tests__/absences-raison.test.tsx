/**
 * @vitest-environment happy-dom
 *
 * « Absences » : un chef lit « Absent », sans motif, et ne l'écrit pas ; la RH lit la raison et la précise.
 * La base ne rend `absences_reserve` qu'à qui a le droit : le chef reçoit ici `null`, comme d'elle.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import type { ComponentType } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

const banc = vi.hoisted(() => ({
  roles: [] as string[],
  propre: false,
  reserve: null as { type: string; motif: string | null } | null,
  envois: [] as Record<string, unknown>[],
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({
    ...options,
    useSearch: () => ({}),
    useNavigate: () => () => {},
  }),
}));
vi.mock("@/lib/capability-guard", () => ({ requireCapability: () => {} }));
// Les demandes de congé (lot 2.33) ont leurs propres essais.
vi.mock("@/components/absences/DemandesConge", () => ({ DemandesConge: () => null }));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: { id: "moi" }, roles: banc.roles }),
}));
vi.mock("@/integrations/supabase/client", () => {
  const lire = (data: unknown[]) => {
    const q = {
      select: () => q,
      eq: () => q,
      gte: () => q,
      lte: () => q,
      order: () => Promise.resolve({ data, error: null }),
      insert: (p: Record<string, unknown>) => {
        banc.envois.push(p);
        return Promise.resolve({ error: null });
      },
      update: (p: Record<string, unknown>) => {
        banc.envois.push(p);
        return { eq: () => Promise.resolve({ error: null }) };
      },
    };
    return q;
  };
  return {
    supabase: {
      from: (table: string) =>
        lire(
          table === "absences"
            ? [
                {
                  id: "a1",
                  employe_id: "e1",
                  date_debut: "2030-01-07",
                  date_fin: "2030-01-08",
                  type: "autre",
                  demi_journee: null,
                  motif: null,
                  valide: true,
                  employes: { prenom: "Nina", nom: "Essai" },
                  absences_reserve: banc.reserve,
                },
              ]
            : table === "employes"
              ? [
                  { id: "e1", prenom: "Nina", nom: "Essai", type_contrat: "CDI", profile_id: banc.propre ? "moi" : null },
                  { id: "e2", prenom: "Autre", nom: "Personne", type_contrat: "CDI", profile_id: null },
                ]
              : [],
        ),
      rpc: () => Promise.resolve({ data: null, error: null }),
    },
  };
});

import { Route } from "@/routes/_app.absences";

const Page = (Route as unknown as { component: ComponentType }).component;

afterEach(() => {
  cleanup();
  banc.envois.length = 0;
  banc.propre = false;
});

async function ouvrir(roles: string[], reserve: typeof banc.reserve) {
  banc.roles = roles;
  banc.reserve = reserve;
  render(<Page />);
  const ligne = (await screen.findByText("Nina Essai")).closest("tr")!;
  const modifier = () => fireEvent.click(within(ligne).getAllByRole("button")[0]!);
  return { ligne, modifier };
}
const enregistrer = async () => {
  fireEvent.click(screen.getByRole("button", { name: /Enregistrer|Modifier/ }));
  await waitFor(() => expect(banc.envois).toHaveLength(1));
  return banc.envois[0];
};

async function nouvelle(roles = ["chef_chantier"]) {
  await ouvrir(roles, null);
  fireEvent.click(screen.getByRole("button", { name: "Nouvelle absence" }));
  const dialog = within(await screen.findByRole("dialog"));
  const choisir = async (champ: "type" | "employe", nom: RegExp) => {
    const select = dialog.getAllByRole("combobox")[champ === "type" ? 1 : 0]!;
    fireEvent.keyDown(select, { key: " " });
    fireEvent.click(await screen.findByRole("option", { name: nom }));
  };
  return { dialog, choisir, valide: dialog.getByRole("checkbox", { name: "Validée" }) };
}

describe("« Nouvelle absence » : le constat d'un chef", () => {
  it("commence non validée, puis Absent se coche et s'enregistre validé", async () => {
    const { choisir, valide } = await nouvelle();
    expect(valide).not.toBeChecked();
    await choisir("type", /Absent/);
    expect(valide).toBeChecked();
    expect(await enregistrer()).toMatchObject({ type: "autre", valide: true });
  });
  it("revenir à Congés restaure la case non cochée", async () => {
    const { choisir, valide } = await nouvelle();
    await choisir("type", /Absent/);
    expect(valide).toBeChecked();
    await choisir("type", /Congés/);
    expect(valide).not.toBeChecked();
  });
  it("un arrêt pour soi devient Absent validé quand le chef change de personne", async () => {
    banc.propre = true;
    const { choisir, valide, dialog } = await nouvelle();
    await choisir("type", /Arrêt maladie/);
    expect(valide).not.toBeChecked();
    await choisir("employe", /Autre Personne/);
    expect(dialog.getAllByRole("combobox")[1]).toHaveTextContent("Absent");
    expect(valide).toBeChecked();
    expect(await enregistrer()).toMatchObject({ employe_id: "e2", type: "autre", valide: true });
  });
  it("une case décochée reste décochée tant que le chef garde le constat", async () => {
    const { choisir, valide } = await nouvelle();
    await choisir("type", /Absent/);
    fireEvent.click(valide);
    await choisir("employe", /Autre Personne/);
    expect(valide).not.toBeChecked();
    expect(await enregistrer()).toMatchObject({ type: "autre", valide: false });
  });
  it("revenir à sa propre fiche restaure la case non cochée", async () => {
    banc.propre = true;
    const { choisir, valide } = await nouvelle();
    await choisir("type", /Arrêt maladie/);
    await choisir("employe", /Autre Personne/);
    expect(valide).toBeChecked();
    await choisir("employe", /Nina Essai/);
    expect(valide).not.toBeChecked();
  });
  it.each(["rh", "admin"])("ne change pas la validation pour le rôle %s", async (role) => {
    const { choisir, valide } = await nouvelle([role]);
    await choisir("type", /Autre absence/);
    expect(valide).not.toBeChecked();
  });
});

describe("« Absences » : la raison", () => {
  it("un chef lit « Absent », sans colonne ni champ Motif, et change les dates sans toucher à la raison", async () => {
    const { ligne, modifier } = await ouvrir(["chef_chantier"], null);
    expect(within(ligne).getByText("Absent")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Motif" })).not.toBeInTheDocument();
    expect(screen.queryByText(/maladie|à préciser/i)).not.toBeInTheDocument();
    modifier();
    expect(await screen.findByText("La raison se précise avec la RH.")).toBeInTheDocument();
    expect(screen.queryByText("Motif (optionnel)")).not.toBeInTheDocument();
    const type = screen.getAllByRole("combobox").find((c) => c.textContent?.includes("Absent"))!;
    expect(type).toBeDisabled();
    expect(within(screen.getByRole("dialog")).getAllByRole("combobox")[0]).toBeDisabled();
    // motif null : la base garde ce que cet écran ne lit pas.
    expect(await enregistrer()).toMatchObject({ type: "autre", motif: null });
  });
  it("un chef garde Employé libre sur sa propre absence, même après avoir choisi quelqu’un d’autre", async () => {
    banc.propre = true;
    const { modifier } = await ouvrir(["chef_chantier"], { type: "arret_maladie", motif: "Grippe" });
    modifier();
    const employe = within(await screen.findByRole("dialog")).getAllByRole("combobox")[0]!;
    expect(employe).toBeEnabled();
    fireEvent.keyDown(employe, { key: " " });
    fireEvent.click(await screen.findByRole("option", { name: "Autre Personne" }));
    expect(employe).toHaveTextContent("Autre Personne");
    expect(employe).toBeEnabled();
    fireEvent.keyDown(employe, { key: " " });
    fireEvent.click(await screen.findByRole("option", { name: "Nina Essai" }));
    expect(employe).toHaveTextContent("Nina Essai");
    expect(employe).toBeEnabled();
  });
  it("la RH lit l'arrêt maladie et son motif, et peut retirer le motif", async () => {
    const { ligne, modifier } = await ouvrir(["rh"], { type: "arret_maladie", motif: "Grippe" });
    expect(within(ligne).getByText("Arrêt maladie")).toBeInTheDocument();
    expect(within(ligne).getByText("Grippe")).toBeInTheDocument();
    modifier();
    const motif = await screen.findByDisplayValue("Grippe");
    fireEvent.change(motif, { target: { value: "" } });
    expect(await enregistrer()).toMatchObject({ type: "arret_maladie", motif: "" });
  });
  it("« Absent » sans raison : la RH lit « à préciser »", async () => {
    const { ligne } = await ouvrir(["rh"], null);
    expect(within(ligne).getByText("à préciser")).toBeInTheDocument();
  });
});
