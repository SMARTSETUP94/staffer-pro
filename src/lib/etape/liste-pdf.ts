/** « À emporter » sur une page A4 : deux colonnes et des lignes resserrées quand la liste est longue. */
import { jsPDF } from "jspdf";
import { nomLigne, phraseEtat, type Liste } from "./regles";

export type EnTete = { titre: string; sousTitre: string };

export function pdfListe(liste: Liste, tete: EnTete): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const marge = 12,
    largeur = 210 - 2 * marge,
    haut = 34,
    bas = 285;
  doc.setFont("helvetica", "bold").setFontSize(15).text(tete.titre, marge, 17, { maxWidth: largeur });
  doc.setFont("helvetica", "normal").setFontSize(10).text(tete.sousTitre, marge, 24, { maxWidth: largeur });

  const n = liste.lignes.length;
  const colonnes = n > 34 ? (n > 90 ? 3 : 2) : 1;
  const parColonne = Math.max(1, Math.ceil(n / colonnes));
  // La hauteur d'une ligne tient toute la liste sur la page ; les lettres suivent.
  const pas = Math.min(7.4, (bas - haut - 6) / parColonne);
  const taille = Math.max(4.5, Math.min(10.5, pas * 2.1));
  const lc = largeur / colonnes;
  const cases = Math.min(3.6, pas * 0.7);

  for (let c = 0; c < colonnes; c++) {
    const x = marge + c * lc;
    doc.setFontSize(7).setFont("helvetica", "bold").text("Charg.", x, haut - 2);
    doc.text("Déch.", x + 9, haut - 2);
  }
  doc.setFont("helvetica", "normal").setFontSize(taille);
  liste.lignes.forEach((l, i) => {
    const x = marge + Math.floor(i / parColonne) * lc;
    const y = haut + 3 + (i % parColonne) * pas;
    for (const [dx, fait] of [
      [0.5, l.charge],
      [9.5, l.decharge],
    ] as const) {
      doc.rect(x + dx, y - cases + 0.6, cases, cases);
      if (fait) doc.text("x", x + dx + cases / 2, y, { align: "center" });
    }
    const etat = phraseEtat(l);
    const texte = `${l.quantite} × ${nomLigne(l)}${l.manque ? ` (manque : ${l.manque})` : ""}${etat ? ` (${etat})` : ""}`;
    const place = lc - 20;
    let dit = texte;
    while (dit.length > 4 && doc.getTextWidth(dit) > place) dit = `${dit.slice(0, -2).trimEnd()}…`;
    doc.text(dit, x + 18, y);
  });
  return doc;
}
export const nomFichierListe = (numero: string, date: string) => `a-emporter-${numero}-${date}.pdf`;
