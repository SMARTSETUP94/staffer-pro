/**
 * La fiche des teintes d'un chantier, en A4 : une par teinte, avec sa pastille, sa référence, son produit, sa brillance,
 * sa recette et ses faces. Sert aux retouches sur le chantier. La version « client » (pour demander son accord sur un
 * échantillon) ne montre ni recette, ni produit, ni faces. Jamais un prix : la fiche n'en connaît aucun.
 */
import { referenceLisible, type TeinteDuChantier } from "./regles";

export const PHRASE = "À comparer avec un échantillon, l’écran ne suffit pas.";
export type Bloc = { titre: string; couleur: string | null; lignes: { texte: string; gras?: boolean; retrait?: boolean }[] };

const majuscule = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const motFaces = (n: number) => (n > 1 ? "2 faces" : "1 face");

export function blocsFiche(teintes: readonly TeinteDuChantier[], { client = false } = {}): Bloc[] {
  return teintes.map((t) => {
    const fiche = t.carnet[0] ?? null;
    const lignes: Bloc["lignes"] = [
      { texte: `Référence : ${referenceLisible({ nuancier: t.nuancier ?? fiche?.nuancier ?? null, code: t.code ?? fiche?.code ?? null })}`, gras: true },
      { texte: `Finition : ${t.finition}` },
    ];
    const brillance = fiche?.brillance || t.aspect || "";
    if (brillance) lignes.push({ texte: `Brillance : ${brillance}` });
    if (client) return { titre: majuscule(t.demande) || majuscule(t.finition), couleur: t.ecran, lignes };
    lignes.push({ texte: `Produit : ${fiche?.produit || "non noté"}` });
    if (fiche?.support || fiche?.application) lignes.push({ texte: [fiche.support && `Support : ${fiche.support}`, fiche.application && `Application : ${fiche.application}`].filter(Boolean).join(" · ") });
    if (fiche?.couches) lignes.push({ texte: `Couches : ${fiche.couches}` });
    lignes.push({ texte: "Recette :", gras: true });
    if (fiche?.recette.length) for (const r of fiche.recette) lignes.push({ texte: `${r.nom}${r.quantite || r.unite ? ` — ${[r.quantite, r.unite].filter(Boolean).join(" ")}` : ""}`, retrait: true });
    else lignes.push({ texte: fiche ? "Pas encore notée dans le carnet." : "Teinte pas encore dans le carnet.", retrait: true });
    lignes.push({ texte: "Faces à peindre :", gras: true });
    for (const o of t.objets) {
      const faces = o.faces.map((f) => `${f.r} ${f.n} (${motFaces(f.faces)}${f.q > 1 ? `, ×${f.q}` : ""})`).join(", ");
      lignes.push({ texte: `${[o.code, o.nom].filter(Boolean).join(" ")} : ${faces || "aucune face notée"}`, retrait: true });
    }
    return { titre: majuscule(t.demande) || fiche?.nom || majuscule(t.finition), couleur: t.ecran, lignes };
  });
}

/** Les caractères que la police du PDF sait écrire (WinAnsi) ; les autres sont remplacés. */
const ECRITS = /[^\x20-\x7e\xa0-\xffŒœŠšŸŽžƒˆ˜–—‘’‚“”„†‡•…‰‹›€™]/g;
export const pourPdf = (t: string) => t.replace(/→/g, "->").replace(/[\u202f\u2009]/g, " ").replace(/[\n\r\t]+/g, " ").replace(ECRITS, "?");

const A4: [number, number] = [595.28, 841.89];
const MARGE = 48;

export async function pdfTeintes(titre: string, sousTitre: string, blocs: readonly Bloc[]): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle(pourPdf(titre));
  const normal = await doc.embedFont(StandardFonts.Helvetica), gras = await doc.embedFont(StandardFonts.HelveticaBold), italique = await doc.embedFont(StandardFonts.HelveticaOblique);
  const noir = rgb(0.1, 0.1, 0.1), gris = rgb(0.4, 0.4, 0.4);
  let page = doc.addPage(A4), y = A4[1] - MARGE;
  const couper = (texte: string, police: typeof normal, taille: number, largeur: number) => {
    const lignes: string[] = [];
    let courante = "";
    for (const mot of pourPdf(texte).split(" ")) {
      let m = mot;
      while (police.widthOfTextAtSize(m, taille) > largeur && m.length > 1) {
        let n = m.length - 1;
        while (n > 1 && police.widthOfTextAtSize(m.slice(0, n), taille) > largeur) n--;
        if (courante) { lignes.push(courante); courante = ""; }
        lignes.push(m.slice(0, n)); m = m.slice(n);
      }
      const essai = courante ? `${courante} ${m}` : m;
      if (police.widthOfTextAtSize(essai, taille) > largeur && courante) { lignes.push(courante); courante = m; }
      else courante = essai;
    }
    if (courante) lignes.push(courante);
    return lignes;
  };
  const pied = () => page.drawText(pourPdf(PHRASE), { x: MARGE, y: MARGE - 20, size: 10, font: italique, color: gris });
  const saut = (hauteur: number) => {
    if (y - hauteur >= MARGE) return;
    pied(); page = doc.addPage(A4); y = A4[1] - MARGE;
  };
  const ecrire = (texte: string, police: typeof normal, taille: number, x: number, couleur = noir) => {
    for (const l of couper(texte, police, taille, A4[0] - MARGE - x)) {
      saut(taille + 4); y -= taille + 4;
      page.drawText(l, { x, y, size: taille, font: police, color: couleur });
    }
  };
  ecrire(titre, gras, 18, MARGE);
  ecrire(sousTitre, normal, 11, MARGE, gris);
  y -= 10;
  if (!blocs.length) ecrire("Aucune teinte à peindre sur ce chantier.", normal, 12, MARGE);
  for (const b of blocs) {
    saut(110);
    y -= 14;
    page.drawLine({ start: { x: MARGE, y: y + 8 }, end: { x: A4[0] - MARGE, y: y + 8 }, thickness: 0.5, color: gris });
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(b.couleur ?? "");
    const haut = y;
    if (m) page.drawRectangle({ x: MARGE, y: haut - 60, width: 56, height: 56, color: rgb(parseInt(m[1]!, 16) / 255, parseInt(m[2]!, 16) / 255, parseInt(m[3]!, 16) / 255), borderColor: gris, borderWidth: 0.5 });
    const x = m ? MARGE + 70 : MARGE, depart = page;
    ecrire(b.titre, gras, 13, x);
    for (const l of b.lignes) ecrire(l.texte, l.gras ? gras : normal, 10.5, l.retrait ? x + 12 : x);
    if (page === depart) y = Math.min(y, haut - 66);
  }
  pied();
  return doc.save();
}

/** La fiche devient un document du chantier (catégorie « autre » : aucun prix), montrable avec le bouton du chantier. */
export async function rangerFiche(affaireId: string, nom: string, octets: Uint8Array): Promise<string> {
  const { supabase } = await import("@/integrations/supabase/client");
  const { data: session } = await supabase.auth.getUser();
  if (!session.user) throw new Error("Reconnectez-vous avant de ranger la fiche.");
  const id = crypto.randomUUID(), chemin = `${affaireId}/${id}.pdf`;
  const envoi = await supabase.storage.from("affaires-photos").upload(chemin, new Blob([octets as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), { contentType: "application/pdf", upsert: false });
  if (envoi.error) throw new Error("Vous n’avez pas le droit d’ajouter un document à ce chantier.");
  const ligne = await supabase.from("affaire_documents").insert({
    id, affaire_id: affaireId, storage_path: chemin, filename: nom.slice(0, 200), nom_lisible: nom.replace(/\.pdf$/i, "").slice(0, 120), mime_type: "application/pdf",
    taille_bytes: octets.byteLength, uploaded_by: session.user.id, categorie: "autre", categorie_source: "regle",
  });
  if (ligne.error) { await supabase.storage.from("affaires-photos").remove([chemin]); throw new Error("La fiche n’a pas pu être ajoutée aux documents du chantier."); }
  return id;
}
