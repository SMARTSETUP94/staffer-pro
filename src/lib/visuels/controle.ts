/**
 * Le contrôle d'un fichier reçu, comparé à sa ligne. Pur et testé. Il dit ce qu'il voit ; il n'interdit rien
 * et ne change jamais l'état de la ligne.
 */
import { REGLAGES_VISUELS as R } from "./reglages";
import type { Analyse, Controle, Image, Niveau, Page } from "./controle-contrat";

export type LigneControle = { largeur_mm: number | null; hauteur_mm: number | null };
export const formatControle = (l: LigneControle) => (l.largeur_mm && l.hauteur_mm ? `${l.largeur_mm}x${l.hauteur_mm}` : "");

const nombre = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: n < 10 ? 1 : 0 }).format(n);
const taille = (l: number, h: number) => `${nombre(l)} × ${nombre(h)} mm`;
const proche = (a: number, b: number) => Math.abs(a - b) <= Math.max(R.tolerance.coteMm, b * R.tolerance.cote);
const nomEchelle = (e: number) => `1/${e}`;

type Comparaison = { echelle: number; tourne: boolean; phrase: string; ok: boolean; rang: number };
/** Comment une page (ou un fichier à proportions) se compare au format demandé. */
function comparer(page: Page, L: number, H: number): Comparaison {
  const essais: [number, number, boolean][] = [[page.largeurMm, page.hauteurMm, false], [page.hauteurMm, page.largeurMm, true]];
  for (const [l, h, tourne] of essais) {
    for (const e of R.echelles) {
      if (proche(l, L / e) && proche(h, H / e)) {
        const phrase = e === 1 ? "Le format est celui demandé" : `${taille(page.largeurMm, page.hauteurMm)} : c’est l’échelle ${nomEchelle(e)} du format demandé`;
        return { echelle: e, tourne, phrase, ok: !tourne, rang: tourne ? 1 : 0 };
      }
    }
    // La page contient le fond perdu sans déclarer la coupe.
    if (!page.coupeDeclaree) {
      for (const e of R.echelles) {
        const b = (2 * R.fondPerduMm) / e;
        if (proche(l, L / e + b) && proche(h, H / e + b))
          return { echelle: e, tourne, ok: false, rang: 2, phrase: `La page a le fond perdu en plus (${taille(page.largeurMm, page.hauteurMm)}), sans repère de coupe` };
      }
    }
  }
  const ratio = (a: number, b: number) => Math.abs(a / b - 1) <= R.tolerance.proportions;
  const tourne = !ratio(page.largeurMm / page.hauteurMm, L / H) && ratio(page.hauteurMm / page.largeurMm, L / H);
  const echelle = L / (tourne ? page.hauteurMm : page.largeurMm);
  if (ratio(page.largeurMm / page.hauteurMm, L / H) || tourne)
    return { echelle, tourne, ok: false, rang: 3, phrase: `${taille(page.largeurMm, page.hauteurMm)} : bonnes proportions, mais échelle inhabituelle (1/${nombre(echelle)})` };
  return {
    echelle: Math.max(L / page.largeurMm, H / page.hauteurMm), tourne: false, ok: false, rang: 4,
    phrase: `Les proportions ne sont pas celles demandées (${taille(page.largeurMm, page.hauteurMm)} pour ${taille(L, H)})`,
  };
}

const finesse = (i: Image, echelle: number) => Math.min(i.px / ((i.largeurMm * echelle) / 25.4), i.py / ((i.hauteurMm * echelle) / 25.4));

/** @param nbVisuels combien de lignes de la liste utilisent ce même fichier. */
export function controler(a: Analyse, ligne: LigneControle, nbVisuels: number, empreinte: string, nomFichier = ""): Controle {
  const format = formatControle(ligne);
  const fin = (niveau: Niveau, phrases: string[]): Controle => ({ niveau, phrases: phrases.slice(0, 20).map((p) => p.slice(0, 300)), empreinte, format });
  if (a.genre === "illisible") return fin("illisible", [a.raison]);
  if (a.genre === "manuel") return fin("manuel", [a.raison]);
  const phrases: string[] = [];
  let averti = false;
  const avertir = (p: string) => { averti = true; phrases.push(p); };
  const extension = /\.([a-z0-9]+)$/i.exec(nomFichier)?.[1]?.toLowerCase();
  const reel = a.genre === "pdf" ? "pdf" : a.type;
  if (extension && extension !== reel && !(reel === "jpeg" && extension === "jpg"))
    avertir(`Le nom dit .${extension}, le fichier est un ${reel.toUpperCase()}`);
  const L = ligne.largeur_mm, H = ligne.hauteur_mm;
  if (!L || !H) avertir("Format de la ligne non renseigné : la taille n’est pas comparée");

  if (a.genre === "image") {
    if (L && H) {
      const droit = Math.abs(a.px / a.py / (L / H) - 1), tourne = Math.abs(a.py / a.px / (L / H) - 1);
      if (droit <= R.tolerance.proportions) phrases.push("Les proportions sont celles demandées");
      else if (tourne <= R.tolerance.proportions) avertir("L’image est tournée d’un quart de tour");
      else avertir("Les proportions ne sont pas celles demandées");
      const [px, py] = droit <= tourne ? [a.px, a.py] : [a.py, a.px];
      const ppp = Math.min(px / (L / 25.4), py / (H / 25.4));
      const dit = `${nombre(ppp)} points par pouce à la taille finale`;
      if (ppp < R.finesseMiniPpp) avertir(`Image peu fine : ${dit}`); else phrases.push(`Finesse : ${dit}`);
    } else phrases.push(`Image de ${nombre(a.px)} × ${nombre(a.py)} points`);
    if (a.couleur === "rvb") phrases.push("Image en RVB");
    if (a.couleur === "cmjn") phrases.push("Image en CMJN");
    return fin(averti ? "a_verifier" : "ok", phrases);
  }

  if (!a.pages.length) return fin("illisible", ["Ce PDF n’a aucune page"]);
  if (nbVisuels > 0 && a.pages.length !== nbVisuels)
    avertir(`${a.pages.length} page${a.pages.length > 1 ? "s" : ""} pour ${nbVisuels} visuel${nbVisuels > 1 ? "s" : ""} qui utilisent ce fichier`);
  // La page qui ressemble le plus à la ligne.
  let page = a.pages[0]!, vue: Comparaison | null = null;
  if (L && H) {
    for (const p of a.pages) { const c = comparer(p, L, H); if (!vue || c.rang < vue.rang) { vue = c; page = p; } }
    if (vue!.tourne) avertir("La page est tournée d’un quart de tour");
    if (vue!.ok || (vue!.tourne && vue!.rang === 1)) phrases.push(vue!.phrase); else avertir(vue!.phrase);
  } else phrases.push(`Page de ${taille(page.largeurMm, page.hauteurMm)}`);
  const echelle = vue?.echelle ?? 1;
  if (page.fondPerduMm === null) avertir("Aucun fond perdu déclaré dans la page");
  else {
    const final = page.fondPerduMm * echelle;
    if (final + 0.3 < R.fondPerduMm) avertir(`Fond perdu de ${nombre(final)} mm à la taille finale (${R.fondPerduMm} mm attendus)`);
    else phrases.push(`Fond perdu : ${nombre(final)} mm à la taille finale`);
  }
  // Les très petites images (moins de 20 mm à la taille finale) ne comptent pas.
  const images = page.images.filter((i) => Math.max(i.largeurMm, i.hauteurMm) * echelle >= 20 && i.px > 1 && i.py > 1);
  if (images.length) {
    const ppp = Math.min(...images.map((i) => finesse(i, echelle)));
    const dit = `${nombre(ppp)} points par pouce à la taille finale`;
    if (ppp < R.finesseMiniPpp) avertir(`Une image peu fine : ${dit}`); else phrases.push(`Images : au moins ${dit}`);
  }
  if (a.policesAbsentes.length) avertir(`Polices non incorporées : ${a.policesAbsentes.slice(0, 5).join(", ")}`);
  // Couleurs : dit seulement pour les images, dont on est sûr.
  const couleurs = a.pages.flatMap((p) => p.images.map((i) => i.couleur));
  if (couleurs.includes("rvb")) phrases.push("Contient des images en RVB");
  else if (couleurs.length && couleurs.every((c) => c === "cmjn")) phrases.push("Images en CMJN");
  return fin(averti ? "a_verifier" : "ok", phrases);
}
