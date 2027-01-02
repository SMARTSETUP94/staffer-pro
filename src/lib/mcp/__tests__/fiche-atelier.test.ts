import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  controlerFiche,
  ficheWriteEnabled,
  fichesParPiece,
  resumeFiche,
  runFabricationFiche,
} from "../fiche-atelier";
import { argumentsHash } from "../write-policy";
import type { McpAppContext } from "../policy";
import outil from "../tools/fabrication_fiche_rattacher";
import serveur from "../index";

const A = "11111111-1111-4111-8111-111111111111",
  P = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333",
  F = "44444444-4444-4444-8444-444444444444";
const fiche = JSON.parse(
  readFileSync("src/lib/fabrication/__tests__/fiches/cloison-essai.json", "utf8"),
) as Record<string, unknown>;
const args = { affaire_id: A, piece_id: P, contenu: fiche };
type Resultat = { content: { text: string }[] };
const lu = (r: Resultat) => JSON.parse(r.content[0]!.text) as Record<string, unknown>;
type Options = {
  actuelle?: Record<string, unknown>[];
  execute?: Record<string, unknown>;
  confirmation?: Record<string, unknown>;
  absente?: boolean;
  groupe?: boolean;
  refuse?: boolean;
  genres?: string[];
  decoupes?: Record<string, number> | "refusee";
  pieces?: { id: string; est_groupe: boolean }[];
};
function banc(o: Options = {}) {
  const appels: { nom: string; args: Record<string, unknown> }[] = [];
  const audits: unknown[] = [];
  const from = (table: string) => {
    const q = {
      select: () => q,
      eq: () => q,
      is: () => q,
      in: async () => ({ error: null, data: o.pieces ?? [] }),
      maybeSingle: async () => ({
        error: null,
        data:
          table === "affaires"
            ? { id: A, numero: "6094", nom: "Chantier fictif", updated_at: "2027-01-01T10:00:00Z" }
            : table === "fabrication_pieces"
              ? { id: P, code: "B", nom: "Cloison fictive", est_groupe: o.groupe ?? false }
              : (o.confirmation ?? null),
      }),
      insert: async (v: unknown) => {
        audits.push(v);
        return { error: null };
      },
    };
    return q;
  };
  const rpc = vi.fn(async (nom: string, a: Record<string, unknown>) => {
    appels.push({ nom, args: a });
    if (nom === "mcp_assert_write")
      return { data: "section.affaires", error: o.refuse ? { code: "42501" } : null };
    if (nom === "fabrication_fiches_lire")
      return { data: o.actuelle ?? [], error: o.absente ? { code: "PGRST202" } : null };
    if (nom === "mcp_fiches_atelier_genres")
      return o.genres
        ? { data: o.genres, error: null }
        : { data: null, error: { code: "PGRST202" } };
    if (nom === "fabrication_panneaux_decoupes")
      return o.decoupes === "refusee"
        ? { data: null, error: { code: "42501" } }
        : { data: o.decoupes ?? {}, error: null };
    if (nom === "mcp_write_preview") return { data: { confirmation_id: C }, error: null };
    if (nom === "mcp_execute_write_locked")
      return { data: o.execute ?? { statut: "executed", fiche_id: F }, error: null };
    return { data: null, error: null };
  });
  const context: McpAppContext = {
    db: { from, rpc } as unknown as McpAppContext["db"],
    userId: A,
    clientId: "claude",
    fichesPretes: true,
    canWrite: true,
    caps: new Set(["api.mcp.write", "section.affaires"]),
    writeScopes: new Set(["section.affaires"]),
  };
  return { context, appels, audits };
}
describe("Fiche atelier — contrôle et visibilité", () => {
  it("reprend la fiche sans la modifier et résume sans recopier le contenu", () => {
    expect(controlerFiche(fiche)).toEqual(fiche);
    expect(resumeFiche(controlerFiche(fiche))).toMatchObject({
      objet: "Cloison d’essai",
      pieces_differentes: 7,
      pieces_en_tout: 30,
      modules: null,
      etapes: 8,
      fixation: "Vis 4 × 50",
    });
  });
  it.each([
    {},
    { ...fiche, prix: 12 },
    { ...fiche, version: 2 },
    { ...fiche, objet: { nom: "https://exemple.fr" } },
  ])("refuse une fiche mal formée", (f) => {
    expect(() => controlerFiche(f)).toThrow(/Fiche refusée/);
  });
  it("refuse une fiche trop lourde avant le schéma", () => {
    expect(() => controlerFiche({ texte: "a".repeat(300_001) })).toThrow(/Fiche trop lourde/);
  });
  it("reste caché sans sonde, avec sonde négative, ou sans droit global", () => {
    const c = banc().context;
    expect(ficheWriteEnabled(c)).toBe(true);
    for (const fichesPretes of [undefined, false])
      expect(ficheWriteEnabled({ ...c, fichesPretes })).toBe(false);
    expect(ficheWriteEnabled({ ...c, canWrite: false })).toBe(false);
    expect(ficheWriteEnabled({ ...c, writeScopes: new Set() })).toBe(false);
    expect(ficheWriteEnabled({ ...c, caps: new Set() })).toBe(false);
    expect(JSON.stringify(serveur)).toContain("fabrication_fiche_rattacher");
    expect(outil.description).toMatch(/Jamais en autonomie/);
  });
  it("sans SQL, aucune fiche n'est ajoutée à la lecture", async () => {
    const b = banc({ absente: true });
    expect(await fichesParPiece(b.context, A)).toBeNull();
  });
  it("la lecture ne rend que la date et le compte de coches", async () => {
    const b = banc({
      actuelle: [{ fiche_id: F, piece_id: P, genre: "montage", cree_le: "2027-01-01", coches: 2 }],
    });
    expect(await fichesParPiece(b.context, A)).toEqual(
      new Map([[P, { deposee_le: "2027-01-01", lignes_cochees: 2 }]]),
    );
  });
});
describe("Fiche atelier — aperçu et confirmation", () => {
  it("aperçu sans écriture puis confirmation, même charge et même empreinte", async () => {
    const b = banc();
    expect(lu(await runFabricationFiche(b.context, args))).toMatchObject({
      statut: "preview",
      confirmation_id: C,
      fiche_actuelle: null,
    });
    expect(b.appels.some((a) => a.nom === "mcp_execute_write_locked")).toBe(false);
    const p = b.appels.find((a) => a.nom === "mcp_write_preview")!.args;
    expect(p._payload).toEqual({ piece_id: P, genre: "montage", contenu: fiche, fiche_vue: null });
    expect(p._diff).toEqual({ fiche: true });
    expect(lu(await runFabricationFiche(b.context, { ...args, confirmation_id: C }))).toMatchObject(
      { statut: "executed", fiche_id: F },
    );
    const e = b.appels.find((a) => a.nom === "mcp_execute_write_locked")!.args;
    expect(e._payload).toEqual(p._payload);
    expect(e._arguments_hash).toBe(p._arguments_hash);
  });
  it("arguments changés : une autre empreinte, et le refus de la base est conservé", async () => {
    const b = banc({ execute: { error: "Confirmation invalide" } });
    await runFabricationFiche(b.context, args);
    const hash = b.appels.find((a) => a.nom === "mcp_write_preview")!.args._arguments_hash;
    const modifiee = structuredClone(fiche);
    modifiee.achoisir = 1;
    const r = await runFabricationFiche(b.context, {
      ...args,
      contenu: modifiee,
      confirmation_id: C,
    });
    expect(
      b.appels.find((a) => a.nom === "mcp_execute_write_locked")!.args._arguments_hash,
    ).not.toBe(hash);
    expect(r).toHaveProperty("isError", true);
    expect(lu(r).error).toBe("Confirmation invalide");
  });
  it("fiche changée depuis l'aperçu : réclame un nouvel aperçu", async () => {
    const b = banc({
      actuelle: [{ fiche_id: F, piece_id: P, genre: "montage", cree_le: "2027-01-01", coches: 3 }],
      execute: { error: "La fiche a changé depuis l'aperçu" },
    });
    const r = await runFabricationFiche(b.context, { ...args, confirmation_id: C });
    expect(r).toHaveProperty("isError", true);
    expect(lu(r).error).toMatch(/demander un nouvel aperçu/);
  });
  it("confirmation exécutée : réponse gardée, aucune nouvelle écriture", async () => {
    const hash = await argumentsHash({
      affaire_id: A,
      piece_id: P,
      genre: "montage",
      contenu: controlerFiche(fiche),
    });
    const b = banc({
      confirmation: { arguments_hash: hash, executed_at: "2027-01-01", result: { fiche_id: F } },
    });
    expect(lu(await runFabricationFiche(b.context, { ...args, confirmation_id: C }))).toMatchObject(
      { statut: "executed", idempotent: true, fiche_id: F },
    );
    expect(b.appels.some((a) => /preview|execute_write/.test(a.nom))).toBe(false);
  });
  it("retirer une fiche expose les coches perdues, sans en recopier les prénoms", async () => {
    const b = banc({
      actuelle: [{ fiche_id: F, piece_id: P, genre: "montage", cree_le: "2027-01-01", coches: 2 }],
    });
    const r = lu(await runFabricationFiche(b.context, { ...args, contenu: null }));
    expect(r.fiche_actuelle).toMatchObject({ lignes_cochees: 2 });
    expect(r.retrait).toMatch(/ne montrera plus/);
    expect(b.appels.find((a) => a.nom === "mcp_write_preview")!.args._payload).toMatchObject({
      contenu: null,
      fiche_vue: F,
    });
  });
  it("pas de retrait sans fiche et pas de dépôt sur un groupe", async () => {
    expect(lu(await runFabricationFiche(banc().context, { ...args, contenu: null })).error).toMatch(
      /Aucune fiche/,
    );
    expect(lu(await runFabricationFiche(banc({ groupe: true }).context, args)).error).toMatch(
      /pas à un groupe/,
    );
  });
  it("droits refusés : aucun aperçu et un journal sans contenu de fiche", async () => {
    const b = banc({ refuse: true });
    const r = await runFabricationFiche(b.context, args);
    expect(r).toHaveProperty("isError", true);
    expect(b.appels.some((a) => /preview|execute_write/.test(a.nom))).toBe(false);
    expect(b.audits).toHaveLength(1);
    expect(JSON.stringify(b.audits)).not.toContain("Cloison d’essai");
  });
});

describe("Plan de débit et finition (lot 2.29)", () => {
  const lire = (nom: string) =>
    JSON.parse(readFileSync(`src/lib/fabrication/__tests__/fiches/${nom}.json`, "utf8")) as {
      objets: Record<string, { piece: string | null }>;
    };
  const finition = lire("finition-essai") as unknown as Record<string, unknown>;
  const plan = lire("debit-essai");
  plan.objets["A"]!.piece = P;
  const debit = { affaire_id: A, piece_id: null, genre: "debit", contenu: plan };
  const GENRES = ["montage", "debit", "finition"];
  const ici = [{ id: P, est_groupe: false }];
  const ecrit = (b: ReturnType<typeof banc>) =>
    b.appels.some((a) => /preview|execute_write/.test(a.nom));

  it("debit exige piece_id null ; montage et finition l'exigent", async () => {
    for (const [demande, message] of [
      [{ ...debit, piece_id: P }, /piece_id doit être null/],
      [{ ...args, piece_id: null }, /piece_id est requis/],
      [{ ...args, piece_id: null, genre: "finition", contenu: finition }, /piece_id est requis/],
    ] as const) {
      const b = banc({ genres: GENRES, pieces: ici });
      expect(lu(await runFabricationFiche(b.context, demande)).error).toMatch(message);
      expect(ecrit(b)).toBe(false);
    }
  });
  it("les deux nouveaux genres sont refusés tant que la base ne les annonce pas", async () => {
    for (const demande of [debit, { ...args, genre: "finition", contenu: finition }]) {
      const b = banc({ pieces: ici });
      expect(lu(await runFabricationFiche(b.context, demande)).error).toMatch(/pas encore prête/);
      expect(ecrit(b)).toBe(false);
    }
    // Le montage reste ouvert sans cette annonce.
    expect(lu(await runFabricationFiche(banc().context, args)).statut).toBe("preview");
  });
  it("un plan relié à une pièce d'ailleurs ou à un groupe est refusé en nommant l'objet", async () => {
    for (const pieces of [[], [{ id: P, est_groupe: true }]]) {
      const b = banc({ genres: GENRES, pieces });
      expect(lu(await runFabricationFiche(b.context, debit)).error).toMatch(/« Comptoir d’essai »/);
      expect(ecrit(b)).toBe(false);
    }
  });
  it("plan : aperçu sans pièce, résumé des panneaux, fiche actuelle du même genre", async () => {
    const b = banc({
      genres: GENRES,
      pieces: ici,
      actuelle: [{ fiche_id: F, piece_id: null, genre: "debit", cree_le: "2027-01-02", coches: 0 }],
    });
    const r = lu(await runFabricationFiche(b.context, debit));
    expect(r).toMatchObject({
      statut: "preview",
      piece: null,
      genre: "debit",
      fiche: { panneaux: 5, panneaux_differents: 3, objets_relies: 1 },
    });
    expect(b.appels.find((a) => a.nom === "mcp_write_preview")!.args._payload).toEqual({
      piece_id: null,
      genre: "debit",
      contenu: plan,
      fiche_vue: F,
    });
  });
  it("l'aperçu d'un nouveau plan compte les panneaux découpés qu'il ne reprend pas", async () => {
    const actuelle = [
      { fiche_id: F, piece_id: null, genre: "debit", cree_le: "2027-01-02", coches: 0 },
    ];
    const repris = (plan as unknown as { lots: { pan: { cle: string }[] }[] }).lots[0]!.pan[0]!.cle;
    const decoupes = { [repris]: 1, aaaaaaaaaaaaaaaa: 3, bbbbbbbbbbbbbbbb: 1 };
    const b = banc({ genres: GENRES, pieces: ici, actuelle, decoupes });
    // Deux panneaux différents ne sont plus dans le plan proposé, quel que soit leur nombre d'exemplaires.
    expect(lu(await runFabricationFiche(b.context, debit)).fiche_actuelle).toMatchObject({
      panneaux_decoupes_perdus: 2,
    });
    const rien = banc({ genres: GENRES, pieces: ici, actuelle });
    expect(lu(await runFabricationFiche(rien.context, debit)).fiche_actuelle).toMatchObject({
      panneaux_decoupes_perdus: 0,
    });
  });
  it("sans lecture des panneaux découpés, aucun aperçu ; hors plan de débit, aucune lecture", async () => {
    const actuelle = [
      { fiche_id: F, piece_id: null, genre: "debit", cree_le: "2027-01-02", coches: 0 },
    ];
    const b = banc({ genres: GENRES, pieces: ici, actuelle, decoupes: "refusee" });
    expect(lu(await runFabricationFiche(b.context, debit)).error).toMatch(/déjà découpés/);
    expect(ecrit(b)).toBe(false);
    const lus = (x: ReturnType<typeof banc>) =>
      x.appels.some((a) => a.nom === "fabrication_panneaux_decoupes");
    const retrait = banc({ genres: GENRES, pieces: ici, actuelle, decoupes: "refusee" });
    expect(lu(await runFabricationFiche(retrait.context, { ...debit, contenu: null })).statut).toBe(
      "preview",
    );
    const montage = banc({
      actuelle: [{ fiche_id: F, piece_id: P, genre: "montage", cree_le: "2027-01-02", coches: 2 }],
    });
    const r = lu(await runFabricationFiche(montage.context, args));
    expect(r.fiche_actuelle).not.toHaveProperty("panneaux_decoupes_perdus");
    expect([lus(retrait), lus(montage)]).toEqual([false, false]);
  });
  it("finition : le résumé ne devine aucune référence ; une fiche de montage n'est pas remplacée", async () => {
    const b = banc({
      genres: GENRES,
      actuelle: [{ fiche_id: F, piece_id: P, genre: "montage", cree_le: "2027-01-02", coches: 2 }],
    });
    const r = lu(
      await runFabricationFiche(b.context, { ...args, genre: "finition", contenu: finition }),
    );
    expect(r).toMatchObject({
      genre: "finition",
      fiche_actuelle: null,
      fiche: { teintes: [{ m2: 7.2, reference: null }] },
    });
  });
  it("le poids se compte en octets", () => {
    expect(() => controlerFiche({ texte: "é".repeat(150_001) })).toThrow(/Fiche trop lourde/);
  });
});
