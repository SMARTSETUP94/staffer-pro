/** Écrans atelier : plans PDF dessinés page par page. Règles pures (zoom, pages gardées en mémoire, finesse du dessin). */
export const ZOOM_PLAN_MIN = 1;
export const ZOOM_PLAN_MAX = 8;
export const ZOOM_PLAN_PAS = 1.5;
export const PAGES_EN_MEMOIRE = 3;
export const ESPACE_PAGES = 12;
/** Taille d'une page dessinée : un A0 reste sous les limites d'image des tablettes Android. */
export const PIXELS_PAR_PAGE = 5_000_000;
export const COTE_MAX = 4096;

export const borneZoom = (zoom: number) => Math.min(ZOOM_PLAN_MAX, Math.max(ZOOM_PLAN_MIN, zoom));

/** Pages à l'écran, la plus visible d'abord (numéros à partir de 1). `hauteurs` en pixels affichés. */
export function pagesVisibles(hauteurs: readonly number[], haut: number, vue: number): number[] {
  const visibles: { page: number; part: number }[] = [];
  let y = 0;
  hauteurs.forEach((h, i) => {
    const part = Math.min(y + h, haut + vue) - Math.max(y, haut);
    if (part > 0) visibles.push({ page: i + 1, part });
    y += h + ESPACE_PAGES;
  });
  return visibles.sort((a, b) => b.part - a.part || a.page - b.page).map(v => v.page);
}

/** Trois pages au plus en mémoire : celles à l'écran d'abord, puis les dernières vues. */
export function pagesGardees(visibles: readonly number[], avant: readonly number[]): number[] {
  return [...new Set([...visibles, ...avant])].slice(0, PAGES_EN_MEMOIRE);
}

/** Pixels dessinés par pixel affiché : la finesse de l'écran, réduite pour les très grandes pages. */
export function finesse(largeur: number, hauteur: number, ecran: number, pixels = PIXELS_PAR_PAGE): number {
  if (largeur <= 0 || hauteur <= 0) return 1;
  return Math.min(ecran, Math.sqrt(pixels / (largeur * hauteur)), COTE_MAX / Math.max(largeur, hauteur));
}
