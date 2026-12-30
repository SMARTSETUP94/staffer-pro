/**
 * La fenêtre « Mon équipe » de l'accueil : rien hors de ses propres journées (audit B3),
 * et jamais le numéro d'un homonyme.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => {
  const chaine = {
    middleware: () => chaine,
    inputValidator: () => chaine,
    handler: (f: unknown) => f,
  };
  return { createServerFn: () => chaine };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

import { getMonEquipeChantier } from "../aujourdhui-employe.functions";

const planning = {
  acces: "ouvert",
  prenom: "Nina",
  atelier: "12 rue de l'Atelier" as string | null,
  jours: [
    {
      jour: "2027-01-06",
      missions: [
        {
          id: "e1",
          type: "montage",
          affaire: { id: "c1", numero: "7101", nom: "Vitrine" },
          lieu: "Hall 2",
          avec: [{ nom: "Théo B" }, { nom: "Aya L" }, { nom: "Sami Dispos" }],
        },
      ],
    },
    {
      jour: "2027-01-11",
      missions: [
        {
          id: "c1:Bois",
          atelier: true,
          metier: "Bois",
          affaire: { id: "c1", numero: "7101", nom: "Vitrine" },
          avec: [{ nom: "Théo B" }],
        },
      ],
    },
    {
      jour: "2027-01-12",
      missions: [
        {
          id: "c1:Bois",
          atelier: true,
          metier: "Bois",
          affaire: { id: "c1", numero: "7101", nom: "Vitrine" },
          avec: [],
        },
        {
          id: "e2",
          type: "montage",
          affaire: { id: "c1", numero: "7101", nom: "Vitrine" },
          lieu: "Hall 2",
          avec: [],
        },
      ],
    },
  ],
};
const fiche = (id: string, prenom: string, nom: string, mobile: string, autre = {}) => ({
  employe_id: id,
  etape_logistique_id: "e1",
  metier_id: null,
  pole_planning: null,
  statut_confirmation: "confirmee",
  historique_terrain: false,
  employes: { profile_id: null, prenom, nom, telephone: null, mobile },
  metiers: null,
  ...autre,
});
let lignes = [
  fiche("t", "Théo", "B", "0600000001"),
  fiche("a1", "Aya", "L", "0600000002"),
  fiche("a2", "Aya", "L", "0600000003"),
];
const lues: string[] = [];
const supabase = {
  rpc: (nom: string) => Promise.resolve({ data: nom === "planning_moi" ? planning : null, error: null }),
  from: (table: string) => {
    lues.push(table);
    const data =
      table === "assignations"
        ? lignes
        : { numero: "7101", nom: "Vitrine", client: null, lieu: "Siège" };
    const q = {
      select: () => q,
      eq: () => q,
      maybeSingle: () => Promise.resolve({ data, error: null }),
      then: (ok: (r: unknown) => void) => ok({ data, error: null }),
    };
    return q;
  },
};
type Reponse = Awaited<ReturnType<typeof getMonEquipeChantier>>;
const lire = (affaireId: string, date: string) =>
  (getMonEquipeChantier as unknown as (a: unknown) => Promise<Reponse>)({
    data: { affaireId, date },
    context: { supabase },
  });

beforeEach(() => {
  lues.length = 0;
});
const aucunNumeroPourSami = async (autre: object) => {
  const avant = lignes;
  lignes = [...avant, fiche("s", "Sami", "Dispos", "0600000009", autre)];
  const r = await lire("c1", "2027-01-06");
  lignes = avant;
  return r.membres.find((m) => m.nom === "Sami Dispos")?.telephone;
};

describe("getMonEquipeChantier", () => {
  it("ne lit ni nom ni numéro pour un chantier ou un jour où le compte n'est pas prévu", async () => {
    for (const [affaire, jour] of [
      ["c2", "2027-01-06"],
      ["c1", "2027-01-07"],
    ] as const) {
      expect(await lire(affaire, jour)).toEqual({ affaire: null, membres: [] });
    }
    expect(lues).toEqual([]);
  });

  it("suit le planning : lieu de l'étape, personne venue des dispos, aucun numéro pour deux noms identiques", async () => {
    const r = await lire("c1", "2027-01-06");
    expect(r.affaire?.lieu).toBe("Hall 2");
    expect(r.membres.map((m) => [m.nom, m.telephone])).toEqual([
      ["Nina", null],
      ["Théo B", "0600000001"],
      ["Aya L", null],
      ["Sami Dispos", null],
    ]);
  });

  it("un homonyme venu des dispos ne reçoit jamais le numéro du salarié", async () => {
    // Le salarié du même nom est ailleurs, a refusé, ou n'est plus qu'un historique.
    for (const autre of [
      { etape_logistique_id: "e2" },
      { statut_confirmation: "refusee" },
      { historique_terrain: true },
      { pole_planning: "atelier" },
    ]) {
      expect(await aucunNumeroPourSami(autre)).toBeNull();
    }
    // Sur ce travail-là, c'est bien lui que le planning nomme.
    expect(await aucunNumeroPourSami({})).toBe("0600000009");
  });
});

describe("getMonEquipeChantier : l'adresse du jour", () => {
  it("un jour d'atelier donne l'adresse de l'atelier, pas celle du chantier", async () => {
    expect((await lire("c1", "2027-01-11")).affaire?.lieu).toBe("12 rue de l'Atelier");
  });

  it("un jour mêlant atelier et chantier donne les deux adresses", async () => {
    expect((await lire("c1", "2027-01-12")).affaire?.lieu).toBe("12 rue de l'Atelier · Hall 2");
  });

  it("sans adresse d'atelier en base, le jour d'atelier dit « À l'atelier »", async () => {
    const avant = planning.atelier;
    planning.atelier = null;
    const r = await lire("c1", "2027-01-11");
    planning.atelier = avant;
    expect(r.affaire?.lieu).toBe("À l'atelier");
  });
});
