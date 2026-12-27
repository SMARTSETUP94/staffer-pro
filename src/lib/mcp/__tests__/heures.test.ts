import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import serveur from "../index";
import { TOOL_CAPS } from "../config";
import { heuresEnregistrerSchema, heuresWriteEnabled, mesHeuresSchema, periodeHeures } from "../heures";
import { buildHeuresSaisiePayload } from "@/lib/heures-upsert";

const s = serveur as unknown as { version: string; instructions: string; tools: { name: string; annotations: { readOnlyHint: boolean; destructiveHint: boolean }; enabled?: (c: unknown) => boolean }[] };
const ID = "11111111-1111-4111-8111-111111111111";
const valide = { mode: "conversation", statut: "soumis", lignes: [{ affaire_id: ID, date: "2027-01-11", heures: 7.5 }] };
const schema = z.object(heuresEnregistrerSchema).strict();

describe("Serveur MCP 2.16.0 : heures", () => {
  it("deux outils nouveaux et la consigne", () => {
    expect(s.version).toBe("2.16.0");
    for (const n of ["mes_heures", "heures_enregistrer"]) expect(s.tools.filter((t) => t.name === n)).toHaveLength(1);
    expect(s.tools.find((t) => t.name === "mes_heures")!.annotations.readOnlyHint).toBe(true);
    expect(s.tools.find((t) => t.name === "heures_enregistrer")!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(s.instructions).toContain("Aucune suppression physique ni écriture RH. Heures : heures_enregistrer seulement, sur demande explicite de la personne dans la conversation, après aperçu et accord, jamais en autonomie");
    expect(s.instructions).not.toContain("écriture heures/RH");
    expect(TOOL_CAPS.mes_heures).toBe("heures.personnelles.saisir");
  });
  it("heures_enregistrer n'est proposé que si la base est prête et qu'un droit de saisie existe", () => {
    const outil = s.tools.find((t) => t.name === "heures_enregistrer")!;
    const c = (heuresPretes: boolean, caps: string[]) => ({ appContext: { heuresPretes, caps: new Set(caps) } });
    expect(outil.enabled!(c(true, ["heures.personnelles.saisir"]))).toBe(true);
    expect(outil.enabled!(c(true, ["heures.equipe.saisir"]))).toBe(true);
    expect(outil.enabled!(c(false, ["heures.personnelles.saisir"]))).toBe(false);
    expect(heuresWriteEnabled({ caps: new Set(["api.mcp"]), heuresPretes: true } as any)).toBe(false);
  });
});

describe("Arguments stricts", () => {
  it("bornes, quart d'heure, étapes, champs inconnus et doublons", () => {
    expect(schema.parse(valide).remplacer).toBe(false);
    const ligne = valide.lignes[0]!;
    for (const lignes of [[], [{ ...ligne, heures: 0 }], [{ ...ligne, heures: 7.1 }], [{ ...ligne, heures: 25 }], [{ ...ligne, pause_minutes: 601 }], [{ ...ligne, heure_debut: "8:00" }],
      [{ ...ligne, etape: "Sieste" }], [{ ...ligne, commentaire: "x".repeat(301) }], [{ ...ligne, taux: 1 }], [ligne, ligne], Array.from({ length: 61 }, (_, i) => ({ ...ligne, employe_id: `11111111-1111-4111-8111-${String(i).padStart(12, "0")}` }))])
      expect(schema.safeParse({ ...valide, lignes }).success, JSON.stringify(lignes).slice(0, 120)).toBe(false);
    expect(schema.safeParse({ ...valide, statut: "rejete" }).success).toBe(false);
    expect(schema.safeParse({ ...valide, devis_id: ID }).success).toBe(false);
    expect(z.object(mesHeuresSchema).strict().safeParse({ employe_id: ID }).success).toBe(false);
  });
});

describe("Période de mes_heures", () => {
  it("semaine en cours du lundi au dimanche par défaut, 62 jours au plus", () => {
    for (const jour of ["2027-01-11", "2027-01-14", "2027-01-17"]) expect(periodeHeures({}, jour)).toEqual({ du: "2027-01-11", au: "2027-01-17" });
    expect(periodeHeures({ du: "2027-03-01" }, "2027-01-11")).toEqual({ du: "2027-03-01", au: "2027-03-07" });
    expect(periodeHeures({ au: "2027-03-07" }, "2027-01-11")).toEqual({ du: "2027-03-01", au: "2027-03-07" });
    expect(periodeHeures({ du: "2027-01-01", au: "2027-03-03" })).toEqual({ du: "2027-01-01", au: "2027-03-03" });
    expect(() => periodeHeures({ du: "2027-01-01", au: "2027-03-04" })).toThrow(/62 jours/);
    expect(() => periodeHeures({ du: "2027-01-02", au: "2027-01-01" })).toThrow(/62 jours/);
  });
});

describe("Même normalisation que l'écran (src/lib/heures-upsert.ts)", () => {
  it("la base écrit exactement les colonnes du helper, à l'ajout comme au remplacement", () => {
    const helper = Object.keys(buildHeuresSaisiePayload({ employe_id: "e", date: "2027-01-11", affaire_id: "a", heures_reelles: 7, statut: "valide", metier_id: 1 })).sort();
    const sql = readFileSync("docs/propositions/mcp-heures-a-additif.sql", "utf8");
    const ajout = sql.match(/INSERT INTO public\.heures_saisies \(([^)]*)\)/)![1]!.split(",").map((c) => c.trim()).sort();
    expect(ajout).toEqual(helper);
    const remplacement = sql.match(/UPDATE public\.heures_saisies SET([\s\S]*?)WHERE/)![1]!;
    const ecrites = [...remplacement.matchAll(/(?:^|,)\s*([a-z_]+) =/g)].map((m) => m[1]!);
    // Personne, jour et affaire sont la clé de la ligne remplacée : ils ne changent pas.
    expect([...ecrites, "employe_id", "date", "affaire_id"].sort()).toEqual(helper);
  });
});
