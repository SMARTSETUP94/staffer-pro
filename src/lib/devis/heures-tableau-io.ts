/**
 * Classeur Excel du « Tableau complet » des heures. xlsx-js-style est importé à la demande
 * (jamais dans le chunk initial d'une route) ; le contenu vient du module pur heures-tableau.ts.
 */
import type { FeuilleHeures } from "./heures-tableau";

export async function classeurHeures(feuilles: FeuilleHeures[]): Promise<Blob> {
  const XLSX = await import("xlsx-js-style");
  const wb = XLSX.utils.book_new();
  for (const f of feuilles) {
    const ws = XLSX.utils.aoa_to_sheet(f.lignes);
    ws["!cols"] = f.largeurs.map((wch) => ({ wch }));
    for (const r of f.gras) {
      for (let c = 0; c < (f.lignes[0]?.length ?? 0); c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (cell) cell.s = { font: { bold: true } };
      }
    }
    XLSX.utils.book_append_sheet(wb, ws, f.nom);
  }
  const octets = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Blob([octets], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
