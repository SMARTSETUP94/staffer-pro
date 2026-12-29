/** Un tableau qui s'ouvre dans Excel, avec de vrais nombres. */
export async function exporter(nom: string, lignes: (string | number)[][]) {
  const X = await import("xlsx-js-style"), s = X.utils.aoa_to_sheet(lignes), large = Math.max(...lignes.map((l) => l.length));
  s["!cols"] = Array.from({ length: large }, (_, i) => ({ wch: Math.min(42, Math.max(10, ...lignes.map((l) => String(l[i] ?? "").length + 2))) }));
  for (const [i, l] of lignes.entries()) for (const [j, v] of l.entries()) { const c = s[X.utils.encode_cell({ r: i, c: j })]; if (!c) continue; if (typeof v === "number") c.z = "#,##0.00"; if (i === 0) c.s = { font: { bold: true } }; }
  const b = X.utils.book_new(); X.utils.book_append_sheet(b, s, "Tableau"); X.writeFile(b, `${nom.replace(/[^\p{L}\p{N} _.-]/gu, "").slice(0, 80)} ${new Date().toISOString().slice(0, 10)}.xlsx`);
}
