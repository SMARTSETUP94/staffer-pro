// Lecture en flux d'un classeur Excel (.xlsx / .xlsm) : seules les feuilles demandées sont décompressées,
// morceau par morceau, et la lecture s'arrête après une série de lignes vides. Le fichier n'est jamais écrit.
import { Unzip, UnzipInflate } from "fflate";

export type LigneLue = { n: number; v: unknown[] };
export type FeuilleLue = { lignes: LigneLue[]; arretVides: boolean };
type Options = { lignesVidesMax: number; lignesMax: number };

const MORCEAU = 64 * 1024;
const TEXTE_MAX = 30_000_000;

const xml = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#x[0-9a-fA-F]+|#\d+);/g, (_m, e: string) =>
  e === "lt" ? "<" : e === "gt" ? ">" : e === "quot" ? '"' : e === "apos" ? "'" : e === "amp" ? "&"
    : String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)));
const textes = (s: string) => [...s.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => xml(m[1] ?? "")).join("");
const attribut = (balise: string, nom: string) => new RegExp(`(?:^|\\s)${nom}="([^"]*)"`).exec(balise)?.[1] ?? null;
function colonne(ref: string): number {
  let n = 0;
  for (const c of ref) { const k = c.charCodeAt(0); if (k < 65 || k > 90) break; n = n * 26 + (k - 64); }
  return n - 1;
}

/** Parcourt l'archive par petits morceaux ; `surTexte` renvoie false pour abandonner une entrée. */
function parcourir(zip: Uint8Array, veut: (nom: string) => boolean, surTexte: (nom: string, morceau: string, fin: boolean) => boolean, termine: () => boolean) {
  const u = new Unzip();
  u.register(UnzipInflate);
  // Arrêt par drapeau : une exception levée dans ondata est rattrapée par le décompresseur et reviendrait comme une erreur de lecture.
  let stop = false;
  u.onfile = (f) => {
    if (!veut(f.name)) return;
    const dec = new TextDecoder();
    let actif = true;
    f.ondata = (err, morceau, fin) => {
      if (stop) return;
      if (err) throw new Error("Classeur illisible");
      if (!actif) return;
      if (!surTexte(f.name, dec.decode(morceau, { stream: !fin }), fin)) actif = false;
      if (termine()) stop = true;
    };
    f.start();
  };
  try {
    for (let i = 0; i < zip.length && !stop; i += MORCEAU) u.push(zip.subarray(i, i + MORCEAU), i + MORCEAU >= zip.length);
  } catch (e) {
    if (!stop) throw e instanceof Error && ["Classeur illisible", "TROP_DE_LIGNES", "Classeur trop volumineux"].includes(e.message) ? e : new Error("Classeur illisible");
  }
}

function lecteurFeuille(partagees: string[], o: Options) {
  const feuille: FeuilleLue = { lignes: [], arretVides: false };
  let tampon = "", numero = 0, vides = 0, dernier = 0;
  const ligne = (balise: string, corps: string) => {
    numero = Number(attribut(balise, "r")) || numero + 1;
    const v: unknown[] = [];
    let suivante = 0;
    for (const m of corps.matchAll(/<c\b[^>]*\/>|<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      if (m[1] === undefined) { suivante++; continue; }
      const ref = attribut(m[1], "r");
      const col = ref ? colonne(ref) : suivante;
      suivante = col + 1;
      const type = attribut(m[1], "t"), contenu = m[2] ?? "";
      const brut = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(contenu)?.[1];
      let valeur: unknown = null;
      if (type === "inlineStr") valeur = textes(contenu);
      else if (brut === undefined || brut === "") valeur = null;
      else if (type === "s") valeur = partagees[Number(brut)] ?? null;
      else if (type === "str" || type === "e" || type === "d") valeur = xml(brut);
      else if (type === "b") valeur = brut === "1";
      else { const x = Number(brut); valeur = Number.isFinite(x) ? x : xml(brut); }
      if (valeur === "") valeur = null;
      if (valeur !== null && col >= 0 && col < 64) v[col] = valeur;
    }
    const remplie = v.some((x) => x != null);
    vides = remplie ? 0 : vides + Math.max(1, numero - dernier);
    if (remplie && numero - dernier - 1 >= o.lignesVidesMax && dernier > 0) { feuille.arretVides = true; return false; }
    dernier = numero;
    if (!remplie) { if (vides >= o.lignesVidesMax) { feuille.arretVides = true; return false; } return true; }
    if (feuille.lignes.length >= o.lignesMax + 1) throw new Error("TROP_DE_LIGNES");
    feuille.lignes.push({ n: numero, v });
    return true;
  };
  const pousser = (morceau: string): boolean => {
    tampon += morceau;
    for (;;) {
      let debut = tampon.indexOf("<row");
      while (debut !== -1 && !/[\s>/]/.test(tampon[debut + 4] ?? " ")) debut = tampon.indexOf("<row", debut + 4);
      if (debut === -1) { tampon = tampon.slice(-8); return true; }
      const fermeture = tampon.indexOf(">", debut);
      if (fermeture === -1) { tampon = tampon.slice(debut); return true; }
      const balise = tampon.slice(debut + 4, fermeture);
      let corps = "", apres = fermeture + 1;
      if (!balise.endsWith("/")) {
        const fin = tampon.indexOf("</row>", fermeture);
        if (fin === -1) { tampon = tampon.slice(debut); if (tampon.length > TEXTE_MAX) throw new Error("Classeur illisible"); return true; }
        corps = tampon.slice(fermeture + 1, fin); apres = fin + 6;
      }
      tampon = tampon.slice(apres);
      if (!ligne(balise, corps)) { tampon = ""; return false; }
    }
  };
  return { feuille, pousser };
}

/** Lit les feuilles nommées. Une feuille absente n'est pas renvoyée. */
export function lireFeuilles(donnees: ArrayBuffer | Uint8Array, noms: string[], o: Options): Record<string, FeuilleLue> {
  const zip = donnees instanceof Uint8Array ? donnees : new Uint8Array(donnees);
  // Passe 1 : sommaire du classeur et textes partagés.
  const meta: Record<string, string> = {};
  const utiles = ["xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/sharedStrings.xml"];
  parcourir(zip, (n) => utiles.includes(n), (n, t) => {
    meta[n] = (meta[n] ?? "") + t;
    if (meta[n]!.length > TEXTE_MAX) throw new Error("Classeur trop volumineux");
    return true;
  }, () => false);
  const classeur = meta["xl/workbook.xml"], liens = meta["xl/_rels/workbook.xml.rels"];
  if (!classeur || !liens) throw new Error("Ce fichier n'est pas un classeur Excel (.xlsx ou .xlsm)");
  const cibles = new Map<string, string>();
  for (const m of liens.matchAll(/<Relationship\b([^>]*)>/g)) {
    const id = attribut(m[1] ?? "", "Id"), cible = attribut(m[1] ?? "", "Target");
    if (id && cible) cibles.set(id, cible.startsWith("/") ? cible.slice(1) : `xl/${cible}`);
  }
  const chemins = new Map<string, string>();
  for (const m of classeur.matchAll(/<sheet\b([^>]*)>/g)) {
    const nom = xml(attribut(m[1] ?? "", "name") ?? ""), id = attribut(m[1] ?? "", "[\\w]+:id");
    const chemin = id ? cibles.get(id) : undefined;
    if (chemin && noms.includes(nom)) chemins.set(chemin, nom);
  }
  const partagees = [...(meta["xl/sharedStrings.xml"] ?? "").matchAll(/<si\b[^>]*\/>|<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textes(m[1] ?? ""));
  // Passe 2 : les feuilles utiles, ligne à ligne.
  const lecteurs = new Map<string, ReturnType<typeof lecteurFeuille>>();
  const finies = new Set<string>();
  parcourir(zip, (n) => chemins.has(n), (n, t, fin) => {
    let l = lecteurs.get(n);
    if (!l) { l = lecteurFeuille(partagees, o); lecteurs.set(n, l); }
    const continuer = l.pousser(t);
    if (!continuer || fin) finies.add(n);
    return continuer;
  }, () => chemins.size > 0 && finies.size === chemins.size);
  return Object.fromEntries([...chemins].map(([chemin, nom]) => [nom, lecteurs.get(chemin)?.feuille ?? { lignes: [], arretVides: false }]));
}
