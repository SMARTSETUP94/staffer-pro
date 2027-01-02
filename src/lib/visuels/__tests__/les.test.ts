// Lot 2.31 : les lés. Largeurs exactes, raccords depuis la gauche.
import { describe, expect, it } from "vitest";
import { calculerLes, deborde } from "../les";

const r = { bobine: 1370, recouvrement: 10, sens: "vertical" as const };

describe("lés", () => {
  it("découpe en largeurs exactes, avec la position de chaque raccord", () => {
    const d = calculerLes(4000, 2500, r);
    expect(d.les.map((l) => l.largeur)).toEqual([1370, 1370, 1280]);
    expect(d.raccords).toEqual([1360, 2720]);
    expect(d.longueur).toBe(2500);
    expect(d.dernierEtroit).toBe(false);
    // Les lés moins les recouvrements font bien la largeur.
    expect(d.les.reduce((s, l) => s + l.largeur, 0) - 10 * d.raccords.length).toBe(4000);
  });
  it("signale un dernier lé trop étroit", () => {
    const d = calculerLes(2750, 1000, r);
    expect(d.les.map((l) => l.largeur)).toEqual([1370, 1370, 30]);
    expect(d.dernierEtroit).toBe(true);
  });
  it("un visuel qui tient dans la bobine reste d'un seul tenant", () => {
    const d = calculerLes(1370, 3000, r);
    expect(d.les).toEqual([{ numero: 1, debut: 0, largeur: 1370 }]);
    expect(d.raccords).toEqual([]);
    expect(deborde(1370, 3000, r)).toBe(false);
    expect(deborde(1371, 3000, r)).toBe(true);
  });
  it("tombe juste quand la largeur est un compte rond de lés", () => {
    expect(calculerLes(2730, 1000, r).les.map((l) => l.largeur)).toEqual([1370, 1370]);
  });
  it("en lés horizontaux, découpe la hauteur", () => {
    const d = calculerLes(5000, 2000, { ...r, sens: "horizontal" });
    expect(d.les.map((l) => l.largeur)).toEqual([1370, 640]);
    expect(d.longueur).toBe(5000);
  });
});
