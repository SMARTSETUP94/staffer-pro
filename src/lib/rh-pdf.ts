/** Le PDF d'un contrat, à partir de son texte figé. Même texte, même PDF : l'empreinte imprimée est celle du texte signé. */
import { jsPDF } from "jspdf";

export type PdfContrat = {
  numero: string; texte: string; empreinte: string | null; nom: string; brouillon: boolean;
  signature_salarie: string | null; signe_salarie_le: string | null; signature_employeur: string | null; signe_employeur_le: string | null; mention_employeur: string | null;
};
type Bloc = { genre: "titre" | "rubrique" | "texte" | "puce" | "page"; t: string };
/** « # » titre, « ## » rubrique, « - » puce, « === » nouvelle page, le reste en paragraphes. */
export const blocs = (texte: string): Bloc[] =>
  texte.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => l === "===" ? { genre: "page", t: "" } : l.startsWith("## ") ? { genre: "rubrique", t: l.slice(3) } : l.startsWith("# ") ? { genre: "titre", t: l.slice(2) } : l.startsWith("- ") ? { genre: "puce", t: l.slice(2) } : { genre: "texte", t: l });
const quand = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(new Date(iso)).replace(/[\u202f\u00a0]/g, " ");
// Les polices de base du PDF ne connaissent pas ces signes.
const net = (s: string) => s.replace(/[\u202f\u00a0\u2009]/g, " ").replace(/[\u2010\u2011]/g, "-").replace(/\u2026/g, "...").replace(/[\u200b\ufeff]/g, "").replace(/ ([;:!?»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");

export function pdfContrat(c: PdfContrat): jsPDF {
  const d = new jsPDF({ unit: "mm", format: "a4", compress: true }), G = 17, L = 210 - 2 * G, BAS = 281;
  let y = 17;
  d.setProperties({ title: `Contrat ${c.numero}`, author: "Set Up", creator: "Staffing Set Up" });
  const saut = (h: number) => { if (y + h > BAS) { d.addPage(); y = 17; } };
  const ecrit = (t: string, x: number, l: number, taille: number, pas: number, gras = false, centre = false) => {
    d.setFont("helvetica", gras ? "bold" : "normal"); d.setFontSize(taille);
    for (const li of d.splitTextToSize(net(t), l) as string[]) { saut(pas); d.text(li, centre ? 105 : x, y, centre ? { align: "center" } : undefined); y += pas; }
  };
  const signatures = () => {
    saut(35); y += 2; const y0 = y, col = (x: number, titre: string, sous: string, img: string | null, le: string | null, mention: string) => {
      d.setFont("helvetica", "bold"); d.setFontSize(9); d.text(net(titre), x, y0); d.setFont("helvetica", "normal"); d.text(net(sous), x, y0 + 4.2);
      if (img) { try { d.addImage(img, "PNG", x, y0 + 6, 45, 18); } catch { /* image illisible : la mention reste */ } }
      d.setFontSize(7.5); d.setTextColor(90); if (le) d.text(net(`${mention} le ${quand(le)}`), x, y0 + 28); d.setTextColor(0);
    };
    col(G, "Le (la) salarié(e), lu et approuvé", c.nom, c.signature_salarie, c.signe_salarie_le, "Signé électroniquement");
    col(112, "Pour SMART RESTRUCTURING / SET UP", c.mention_employeur ?? "", c.signature_employeur, c.signe_employeur_le, "Signé");
    y = y0 + 32;
  };
  const B = blocs(c.texte), coupe = B.findIndex((b) => b.genre === "page");
  B.forEach((b, i) => {
    if (b.genre === "page") { signatures(); d.addPage(); y = 17; return; }
    if (b.genre === "titre") { ecrit(b.t, G, L - 10, 12, 5.4, true, true); y += 3; return; }
    if (b.genre === "rubrique") { saut(12); y += 1.6; ecrit(b.t, G, L, 9.6, 4.4, true); y += 0.6; return; }
    if (b.genre === "puce") { saut(4); d.setFont("helvetica", "normal"); d.setFontSize(8.8); d.text("-", G + 1, y); ecrit(b.t, G + 4, L - 4, 8.8, 3.85); y += 0.7; return; }
    if (B[i - 1]?.genre === "puce") y += 1.2;
    ecrit(b.t, G, L, 8.8, 3.85); y += i === B.length - 1 ? 0 : 1.5;
  });
  if (coupe < 0) signatures();
  else { saut(34); y += 4; d.setFont("helvetica", "bold"); d.setFontSize(9); d.text("Lu et approuvé", G, y); d.setFont("helvetica", "normal"); d.text(net(c.nom), G, y + 4.2); if (c.signature_salarie) { try { d.addImage(c.signature_salarie, "PNG", G, y + 6, 44, 17.6); } catch { /* idem */ } } }
  const n = d.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    d.setPage(p); d.setFont("helvetica", "normal"); d.setFontSize(6.8); d.setTextColor(110);
    d.text(net(`Contrat ${c.numero}${c.empreinte ? ` · empreinte du texte (SHA-256) ${c.empreinte}` : ""}`), G, 290); d.text(`${p} / ${n}`, 210 - G, 290, { align: "right" });
    if (c.brouillon) { d.setFont("helvetica", "bold"); d.setFontSize(9); d.setTextColor(190, 60, 20); d.text("BROUILLON, NE PAS SIGNER", 210 - G, 10, { align: "right" }); }
    d.setTextColor(0);
  }
  return d;
}
export const nomFichierContrat = (nom: string, du: string, numero: string) => `CDD_${nom.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-")}_${du}_${numero}.pdf`;
