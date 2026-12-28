import { describe, expect, it } from "vitest";
import { z } from "zod";
import serveur from "../index";
import { TOOL_CAPS } from "../config";
import {
  heuresEquipeEnregistrerSchema,
  heuresMoiEnvoyerSchema,
  heuresWriteEnabled,
  mesHeuresSchema,
  periodeHeures,
} from "../heures";

const s = serveur as unknown as {
  version: string;
  instructions: string;
  tools: {
    name: string;
    annotations: { readOnlyHint: boolean; destructiveHint: boolean };
    enabled?: (c: unknown) => boolean;
  }[];
};
const ID = "11111111-1111-4111-8111-111111111111";
const equipe = z.object(heuresEquipeEnregistrerSchema).strict();
const moi = z.object(heuresMoiEnvoyerSchema).strict();

describe("Serveur MCP 2.18.0 : heures", () => {
  it("lecture et deux écritures, l'ancien outil retiré, la consigne", () => {
    expect(s.version).toBe("2.18.0");
    for (const n of [
      "mes_heures",
      "heures_affaire",
      "heures_equipe",
      "heures_equipe_enregistrer",
      "heures_moi_envoyer",
    ])
      expect(s.tools.filter((t) => t.name === n)).toHaveLength(1);
    expect(s.tools.filter((t) => t.name === "heures_enregistrer")).toHaveLength(0);
    expect(s.tools.find((t) => t.name === "heures_equipe")!.annotations.readOnlyHint).toBe(true);
    expect(s.instructions).toContain(
      "Heures : heures_equipe_enregistrer et heures_moi_envoyer, seulement sur demande explicite de la personne dans la conversation, après aperçu et accord, jamais en autonomie.",
    );
    expect(TOOL_CAPS.heures_equipe).toBe("api.mcp");
  });
  it("les écritures ne sont proposées que si la base est prête et avec le droit d'écriture", () => {
    for (const nom of ["heures_equipe_enregistrer", "heures_moi_envoyer"]) {
      const outil = s.tools.find((t) => t.name === nom)!;
      const c = (heuresPretes: boolean, caps: string[]) => ({
        appContext: { heuresPretes, caps: new Set(caps) },
      });
      expect(outil.enabled!(c(true, ["api.mcp.write"]))).toBe(true);
      expect(outil.enabled!(c(false, ["api.mcp.write"]))).toBe(false);
    }
    expect(heuresWriteEnabled({ caps: new Set(["api.mcp"]), heuresPretes: true } as any)).toBe(
      false,
    );
  });
});

describe("Arguments stricts", () => {
  const valider = { type: "valider", id: ID };
  it("gestes : types connus, champs en trop refusés, 120 au plus", () => {
    const ok = [
      valider,
      { type: "corriger", id: ID, debut: "08:00", fin: "17:15", pause: 60 },
      { type: "demander", id: ID, motif: "Fin à 17 h" },
      {
        type: "saisir",
        employe_id: ID,
        jour: "2027-01-11",
        affaire_id: ID,
        debut: "08:00",
        fin: "17:00",
        pause: 60,
        lieu: "terrain",
        etape: "Montage",
      },
      { type: "saisir", employe_id: ID, jour: "2027-01-11", code: "conge" },
      { type: "repas", employe_id: ID, jour: "2027-01-11", valeur: true },
      { type: "demander_personne", etape_id: ID, jour: "2027-01-11", employe_id: ID },
    ];
    expect(equipe.safeParse({ mode: "conversation", actions: ok }).success).toBe(true);
    for (const a of [
      { type: "supprimer", id: ID },
      { ...valider, taux: 1 },
      { type: "corriger", id: ID, debut: "8:00", fin: "17:00", pause: 0 },
      { type: "corriger", id: ID, debut: "08:10", fin: "17:00", pause: 0 },
      { type: "demander", id: ID, motif: " " },
      { type: "saisir", employe_id: ID, jour: "2027-01-11" },
      { type: "saisir", employe_id: ID, jour: "2027-01-11", affaire_id: ID, code: "conge" },
    ])
      expect(
        equipe.safeParse({ mode: "conversation", actions: [a] }).success,
        JSON.stringify(a),
      ).toBe(false);
    for (const actions of [[], Array(121).fill(valider)])
      expect(equipe.safeParse({ mode: "conversation", actions }).success).toBe(false);
  });
  it("ma journée : une à six lignes, mot de 300 caractères au plus", () => {
    const l = { affaire_id: ID, debut: "08:00", fin: "17:00", pause: 60 };
    expect(moi.safeParse({ mode: "conversation", jour: "2027-01-11", lignes: [l] }).success).toBe(
      true,
    );
    for (const x of [
      { lignes: [] },
      { lignes: Array(7).fill(l) },
      { lignes: [l], mot: "x".repeat(301) },
      { lignes: [{ ...l, employe_id: ID }] },
    ])
      expect(moi.safeParse({ mode: "conversation", jour: "2027-01-11", ...x }).success).toBe(false);
    expect(z.object(mesHeuresSchema).strict().safeParse({ employe_id: ID }).success).toBe(false);
  });
});

describe("Période de mes_heures", () => {
  it("semaine en cours du lundi au dimanche par défaut, 62 jours au plus", () => {
    for (const jour of ["2027-01-11", "2027-01-14", "2027-01-17"])
      expect(periodeHeures({}, jour)).toEqual({ du: "2027-01-11", au: "2027-01-17" });
    expect(periodeHeures({ du: "2027-03-01" }, "2027-01-11")).toEqual({
      du: "2027-03-01",
      au: "2027-03-07",
    });
    expect(periodeHeures({ au: "2027-03-07" }, "2027-01-11")).toEqual({
      du: "2027-03-01",
      au: "2027-03-07",
    });
    expect(periodeHeures({ du: "2027-01-01", au: "2027-03-03" })).toEqual({
      du: "2027-01-01",
      au: "2027-03-03",
    });
    expect(() => periodeHeures({ du: "2027-01-01", au: "2027-03-04" })).toThrow(/62 jours/);
    expect(() => periodeHeures({ du: "2027-01-02", au: "2027-01-01" })).toThrow(/62 jours/);
  });
});
