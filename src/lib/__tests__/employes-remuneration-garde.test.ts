// Les taux et le forfait ne se lisent jamais dans la table employes : seulement par employes_remuneration_lire (admin et RH).
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function fichiers(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "__tests__" || n === "integrations" ? [] : fichiers(p);
    return /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

describe("lecture des fiches du personnel", () => {
  it("aucune requête sur employes ne demande *, taux ou forfait", () => {
    const fautes: string[] = [];
    for (const f of [...fichiers("src"), ...fichiers("supabase/functions")]) {
      const s = readFileSync(f, "utf8");
      for (const m of s.matchAll(/\.from\(\s*["']employes["']\s*\)\s*\.select\(\s*(["'`])([\s\S]*?)\1/g)) {
        const cols = m[2] ?? "";
        if (/(^|[\s,])\*/.test(cols.split("(")[0] ?? "") || /taux_horaire_brut|taux_horaire_charge|(^|[\s,])forfait/.test(cols)) fautes.push(f);
      }
      if (/employes\s*(![\w]+)?\s*\(\s*\*/.test(s) || /employes[^()\n]{0,40}\([^)]*taux_horaire/.test(s)) fautes.push(f);
    }
    expect(fautes).toEqual([]);
  });
});
