/** Découper un visuel plus large que la bobine. Pur et testé : largeurs exactes, raccords depuis la gauche (ou le haut). */
import { REGLAGES_VISUELS } from "./reglages";
import type { ReglageLes } from "./regles";

export type Le = { numero: number; debut: number; largeur: number };
export type Decoupage = {
  sens: ReglageLes["sens"]; longueur: number; les: Le[];
  /** Où commence chaque lé suivant, depuis la gauche (lés verticaux) ou le haut (horizontaux). */
  raccords: number[]; recouvrement: number; dernierEtroit: boolean;
};

/** Lés verticaux : côte à côte sur la largeur. Horizontaux : empilés sur la hauteur. */
export function calculerLes(largeur: number, hauteur: number, r: ReglageLes): Decoupage {
  const total = r.sens === "vertical" ? largeur : hauteur;
  const longueur = r.sens === "vertical" ? hauteur : largeur;
  const pas = r.bobine - r.recouvrement;
  const n = total <= r.bobine ? 1 : Math.ceil((total - r.recouvrement) / pas - 1e-9);
  const les = Array.from({ length: n }, (_, i) => {
    const debut = i * pas;
    return { numero: i + 1, debut, largeur: Math.round((i === n - 1 ? total - debut : r.bobine) * 10) / 10 };
  });
  return {
    sens: r.sens, longueur, les, raccords: les.slice(1).map((l) => l.debut), recouvrement: n > 1 ? r.recouvrement : 0,
    dernierEtroit: n > 1 && les[n - 1]!.largeur < REGLAGES_VISUELS.leEtroitMm,
  };
}
export const deborde = (largeur: number | null, hauteur: number | null, r: ReglageLes | null) =>
  Boolean(r && largeur && hauteur && (r.sens === "vertical" ? largeur : hauteur) > r.bobine);
