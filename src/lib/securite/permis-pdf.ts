/** Le PDF d'un permis de feu signé, daté. Fait dans le navigateur à partir de ce que la base garde. */
import type { PermisComplet } from "./regles";

/** Les polices de base du PDF : pas d'apostrophe courbe, d'espace fine ni de « œ ». */
const lisible = (t: string) => t.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/[\u202f\u00a0]/g, " ").replace(/€/g, "EUR").replace(/œ/g, "oe").replace(/Œ/g, "OE").replace(/[–—]/g, "-").replace(/[^\u0000-\u00ff]/g, "?");
const jour = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const ETATS = { oui: "Oui", non: "Non", sans_objet: "Sans objet" } as const;
const instant = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));

export async function pdfPermis(p: PermisComplet): Promise<ArrayBuffer> {
  const { jsPDF } = await import("jspdf");
  const d = new jsPDF({ unit: "mm", format: "a4", compress: true }), L = 180;
  let y = 18;
  const page = (h: number) => { if (y + h > 282) { d.addPage(); y = 18; } };
  const ecrire = (texte: string, { taille = 10.5, gras = false, apres = 1.5 } = {}) => {
    d.setFont("helvetica", gras ? "bold" : "normal"); d.setFontSize(taille);
    for (const l of d.splitTextToSize(lisible(texte), L) as string[]) { page(taille * 0.45); d.text(l, 15, y); y += taille * 0.45; }
    y += apres;
  };
  const partie = (titre: string, texte: string) => { y += 2; ecrire(titre, { gras: true, taille: 11.5, apres: 0.5 }); ecrire(texte); };
  ecrire("Permis de feu", { gras: true, taille: 18, apres: 2 });
  ecrire(`Chantier ${p.affaire.numero} ${p.affaire.nom}`, { gras: true, taille: 12 });
  partie("Quand", `Le ${jour(p.jour)}, de ${p.debut ?? "?"} à ${p.fin ?? "?"}`);
  partie("Lieu exact", p.lieu ?? "");
  partie("Travail prévu", p.travail ?? "");
  partie("Qui fait", p.qui_fait ?? "");
  partie("Qui autorise côté lieu", p.autorise_par ?? "");
  partie("Points à vérifier", p.points.map((x) => `- ${x.texte} : ${x.etat ? ETATS[x.etat] : "?"}`).join("\n"));
  partie("Ronde après le travail", p.ronde_heure ? `Faite à ${p.ronde_heure} par ${p.ronde_par ?? "?"}` : "À noter après le travail.");
  y += 3;
  page(48);
  ecrire("Signatures", { gras: true, taille: 11.5 });
  const haut = y;
  for (const [i, [titre, nom, image]] of ([["Qui fait", p.qui_fait, p.signature_fait], ["Qui autorise", p.autorise_par, p.signature_autorise]] as const).entries()) {
    const x = 15 + i * 92;
    d.setFont("helvetica", "normal"); d.setFontSize(10);
    d.text(lisible(`${titre} : ${nom ?? ""}`).slice(0, 50), x, haut);
    if (image) d.addImage(image, "PNG", x, haut + 2, 80, 32);
    d.rect(x, haut + 2, 80, 32);
  }
  y = haut + 40;
  if (p.signe_le) ecrire(`Signé le ${instant(p.signe_le)}.`, { taille: 9.5 });
  return d.output("arraybuffer");
}
