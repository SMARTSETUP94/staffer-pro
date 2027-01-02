/** Le PDF d'un sinistre, « à relire avant envoi » : fait dans le navigateur, Staffing ne l'envoie pas. */
import { BLESSE, DEMANDE_ASSUREUR, DELAI, type Sinistre } from "./types";

/** Les polices de base du PDF : pas d'apostrophe courbe, d'espace fine ni de « œ ». */
const lisible = (t: string) => t.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/[\u202f\u00a0]/g, " ").replace(/€/g, "EUR").replace(/œ/g, "oe").replace(/Œ/g, "OE").replace(/[–—]/g, "-").replace(/[^\u0000-\u00ff]/g, "?");
const jour = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export async function pdfSinistre(s: Sinistre, photos: { nom: string; data: string; type: "JPEG" | "PNG" }[]): Promise<ArrayBuffer> {
  const { jsPDF } = await import("jspdf");
  const d = new jsPDF({ unit: "mm", format: "a4" }), L = 180;
  let y = 18;
  const page = (h: number) => { if (y + h > 282) { d.addPage(); y = 18; } };
  const ecrire = (texte: string, { taille = 10.5, gras = false, apres = 1.5 } = {}) => {
    d.setFont("helvetica", gras ? "bold" : "normal"); d.setFontSize(taille);
    for (const l of d.splitTextToSize(lisible(texte), L) as string[]) { page(taille * 0.45); d.text(l, 15, y); y += taille * 0.45; }
    y += apres;
  };
  const partie = (titre: string, texte: string) => { y += 2; ecrire(titre, { gras: true, taille: 11.5, apres: 0.5 }); ecrire(texte); };
  ecrire("À RELIRE AVANT ENVOI", { gras: true, taille: 16, apres: 1 });
  ecrire("Déclaration de sinistre", { gras: true, taille: 14, apres: 3 });
  ecrire(DELAI, { gras: true, apres: 3 });
  partie("Quand", `Le ${jour(s.survenu_le)}`);
  partie("Où", `${s.lieu_genre === "stockage" ? "Au stockage" : "Sur un chantier"} : ${s.lieu}${s.affaire ? `\nChantier ${s.affaire.nom}` : ""}`);
  partie("Ce qui est abîmé", s.degats);
  partie("Les circonstances", s.circonstances);
  partie("Les tiers", s.tiers ?? "Aucun tiers noté.");
  partie("Les photos", photos.length ? `${photos.length} photo(s) à la suite.` : "Aucune photo jointe.");
  partie("Ce que l'assureur demande d'habitude", DEMANDE_ASSUREUR.map((x) => `- ${x}`).join("\n"));
  ecrire(BLESSE, { taille: 9.5 });
  for (const [i, p] of photos.entries()) {
    const dim = d.getImageProperties(p.data), large = Math.min(L, (dim.width / dim.height) * 110), haut = (large * dim.height) / dim.width;
    page(haut + 12);
    ecrire(`Photo ${i + 1} : ${p.nom}`, { taille: 9.5 });
    d.addImage(p.data, p.type, 15, y, large, haut); y += haut + 5;
  }
  return d.output("arraybuffer");
}
