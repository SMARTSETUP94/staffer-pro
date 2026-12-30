import { describe, expect, it } from "vitest";
import { faites, jusquAu, reste } from "../heures-chantier";

describe("Heures d'un chantier", () => {
  it("faites : validées et à valider ensemble", () => {
    expect(faites({ validees: 12.25, a_valider: 3.5 })).toBe(15.75);
    expect(faites({ validees: 0.1, a_valider: 0.2 })).toBe(0.3);
  });
  it("ce qui reste, ou ce qui dépasse", () => {
    expect(reste({ prevues: 40, validees: 20, a_valider: 7.5 })).toEqual({
      depasse: false,
      heures: "12 h 30",
    });
    expect(reste({ prevues: 40, validees: 40, a_valider: 0 })).toEqual({
      depasse: false,
      heures: "0 h",
    });
    expect(reste({ prevues: 40, validees: 40, a_valider: 2 })).toEqual({
      depasse: true,
      heures: "2 h",
    });
  });
  it("le dernier jour se dit avec son mois, et son année si besoin", () => {
    const auj = new Date("2027-03-10T10:00:00+01:00");
    expect(jusquAu("2027-01-15", auj)).toBe("jusqu'au 15 janvier");
    expect(jusquAu("2027-02-01", auj)).toBe("jusqu'au 1er février");
    expect(jusquAu("2026-12-31", auj)).toBe("jusqu'au 31 décembre 2026");
  });
  it("rien au devis : rien à comparer", () => {
    expect(reste({ prevues: null, validees: 40, a_valider: 2 })).toBeNull();
  });
});
