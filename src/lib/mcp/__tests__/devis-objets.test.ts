import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ajusterTaille, devisReadEnabled, devisSchemas, OBJETS_PAS_PRETS, readDevis } from "../devis";
import { MAX_RESPONSE_BYTES } from "../config";
import server from "../index";

// Données fictives uniquement ; aucune base réelle. Les règles de recherche sont essayées en SQL (charge-affaires-sql.test.ts).
const lu = (r: any) => JSON.parse(r.content[0].text);
function banc(reponse: { data?: unknown; error?: unknown }, caps = ["devis.rediger"]) {
  const appels: { nom: string; args: any }[] = []; const audits: any[] = [];
  const ctx: any = { userId: "u", clientId: "c", caps: new Set(caps), db: {
    rpc: vi.fn(async (nom: string, args: any) => { appels.push({ nom, args }); return nom === "is_feature_flag_enabled" ? { data: true, error: null } : { data: null, error: null, ...reponse }; }),
    from: vi.fn(() => ({ insert: async (row: any) => { audits.push(row); return { error: null }; } })),
  } };
  return { ctx, appels, audits };
}

describe("devis_objets_rechercher (connecteur)", () => {
  it("entrées bornées ; limite 20 par défaut", () => {
    const s = z.object(devisSchemas.devis_objets_rechercher).strict();
    expect(s.parse({ q: "comptoir" }).limit).toBe(20);
    expect(s.safeParse({ q: "comptoir", longueur_mm: 2000, largeur_mm: 600, hauteur_mm: 1100, limit: 40 }).success).toBe(true);
    for (const a of [{ q: "a" }, { q: "x".repeat(201) }, { q: "ok", limit: 41 }, { q: "ok", limit: 0 }, { q: "ok", longueur_mm: 0 }, { q: "ok", prix: 1 }]) expect(s.safeParse(a).success).toBe(false);
  });
  it("listé avec devis.rediger ou devis.parametres seulement", () => {
    for (const [cap, attendu] of [["devis.rediger", true], ["devis.parametres", true], ["devis.view", false]] as const)
      expect(devisReadEnabled(banc({}, [cap]).ctx, "devis_objets_rechercher")).toBe(attendu);
  });
  it("lecture journalisée sans le texte cherché ; arguments transmis tels quels", async () => {
    const b = banc({ data: { rows: [{ ligne_id: "l", score: 80 }] } });
    const r = lu(await readDevis(b.ctx, "devis_objets_rechercher", { q: "comptoir secret", longueur_mm: 2000, limit: 5 }));
    expect(r.rows).toEqual([{ ligne_id: "l", score: 80 }]);
    expect(r.consigne).toMatch(/Aucun montant/);
    expect(b.appels.find(a => a.nom === "devis_objets_rechercher")!.args).toEqual({ _q: "comptoir secret", _longueur: 2000, _largeur: null, _hauteur: null, _limit: 5 });
    expect(b.audits[0]).toMatchObject({ tool: "devis_objets_rechercher", statut: "ok", nb_lignes: 1 });
    expect(JSON.stringify(b.audits[0])).not.toContain("secret");
  });
  it("fonction pas encore en base : réponse claire, journalisée en erreur", async () => {
    const b = banc({ error: { code: "PGRST202", message: "Could not find the function public.devis_objets_rechercher" } });
    const r: any = await readDevis(b.ctx, "devis_objets_rechercher", { q: "comptoir" });
    expect(r.isError).toBe(true);
    expect(lu(r)).toEqual({ error: OBJETS_PAS_PRETS });
    expect(b.audits[0]).toMatchObject({ statut: "erreur" });
  });
  it("réponse toujours sous 200 Ko : les moins bien classés sont retirés et signalés", async () => {
    const lourd = Array.from({ length: 40 }, (_, i) => ({ ligne_id: String(i), descriptif: "é".repeat(1200), materiaux: Array(12).fill({ designation: "è".repeat(200) }) }));
    const r = ajusterTaille(lourd);
    expect(r.rows.length).toBeGreaterThan(0);
    expect(r.rows.length).toBeLessThan(40);
    expect(r).toMatchObject({ tronque: true, retires: 40 - r.rows.length });
    expect((r.rows[0] as any).ligne_id).toBe("0");
    const b = banc({ data: { rows: lourd } });
    const out: any = await readDevis(b.ctx, "devis_objets_rechercher", { q: "comptoir", limit: 40 });
    expect(out.isError).toBeUndefined();
    expect(new TextEncoder().encode(out.content[0].text).byteLength).toBeLessThanOrEqual(MAX_RESPONSE_BYTES);
    expect(ajusterTaille([{ a: 1 }])).not.toHaveProperty("tronque");
  });
  it("serveur : outil en lecture seule, cité dans les consignes", () => {
    const s = server as any;
    const outil = s.tools.find((t: any) => t.name === "devis_objets_rechercher");
    expect(outil.annotations.readOnlyHint).toBe(true);
    expect(outil.description).toMatch(/Aucun prix, taux, coût ni montant/);
    expect(s.instructions).toContain("devis_objets_rechercher");
    expect(s.version).toBe("2.13.0");
  });
});
