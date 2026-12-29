import { describe, expect, it } from "vitest";
import { voitCompta } from "../compta-acces";

describe("voitCompta", () => {
  it("la comptable, la direction et les responsables de chantier l'ouvrent ; l'atelier jamais", () => {
    for (const role of ["admin", "comptable", "commercial", "chef_chantier", "bureau_etude"])
      expect(voitCompta([role]), role).toBe(true);
    for (const role of ["employe", "poseur", "logistique", "rh", "atelier_chef"])
      expect(voitCompta([role]), role).toBe(false);
    expect(voitCompta(["chef_chantier", "ecran_atelier"])).toBe(false);
    expect(voitCompta(["commercial", "atelier_metier"])).toBe(false);
    expect(voitCompta([])).toBe(false);
  });
});
