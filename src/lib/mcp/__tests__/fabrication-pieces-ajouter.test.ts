import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { TOOL_CAPS } from "../config";
import { argumentsHash } from "../write-policy";
import { apercuPiecesAjoutMcp, cleNomPiece, fabricationPiecesAjouterSchema, lignePieceAjoutSchema, runFabricationPiecesAjouter } from "../fabrication";
import { ajoutSchema } from "@/lib/fabrication/contracts";
import outil from "../tools/fabrication_pieces_ajouter";
import server from "../index";

// Données fictives uniquement ; aucune base réelle.
const A = "11111111-1111-4111-8111-111111111111", P1 = "22222222-2222-4222-8222-222222222222", P2 = "33333333-3333-4333-8333-333333333333";
const C = "66666666-6666-4666-8666-666666666666", EMPREINTE = "0f343b0931126a20f133d67c2b018a3b";
const lu = (r: any) => JSON.parse(r.content[0].text);
const active = (id: string, nom: string, extra: Record<string, unknown> = {}) => ({ id, code: null, nom, quantite: 1, est_groupe: false, ...extra });
const L = (nom: string, extra: Record<string, unknown> = {}) => lignePieceAjoutSchema.parse({ nom, metiers: [1], ...extra });

describe("fabrication_pieces_ajouter : schéma", () => {
  const s = z.object(fabricationPiecesAjouterSchema);
  const ok = (lignes: unknown) => s.safeParse({ affaire_id: A, lignes }).success;
  it("dérivé de la ligne du bureau : mêmes bornes, champs en moins", () => {
    expect(Object.keys(lignePieceAjoutSchema.shape).sort()).toEqual(["code", "dimensions", "emplacement", "finition", "metiers", "nom", "note_atelier", "quantite"]);
    for (const k of ["nom", "emplacement", "dimensions", "finition", "note_atelier"] as const) expect(lignePieceAjoutSchema.shape[k]).toBe(ajoutSchema.shape[k]);
    expect(L("  Totem fictif  ")).toEqual({ nom: "Totem fictif", quantite: 1, metiers: [1] });
    expect(ok([{ nom: "Totem fictif", code: "T1", quantite: 2.5, emplacement: "Travée 3", dimensions: "1000 × 500", finition: "Laque", note_atelier: "Note", metiers: [1, 2, 3, 4, 5, 9] }])).toBe(true);
    expect(ok([{ nom: "x".repeat(250), metiers: [9] }])).toBe(true);
  });
  it("de 1 à 30 lignes ; nom et au moins un métier distinct obligatoires", () => {
    const lot = (n: number) => Array.from({ length: n }, (_, i) => ({ nom: `Pièce ${i}`, metiers: [1] }));
    expect(ok(lot(30))).toBe(true);
    for (const lignes of [[], lot(31), undefined, [{ metiers: [1] }], [{ nom: "", metiers: [1] }], [{ nom: "x".repeat(251), metiers: [1] }],
      [{ nom: "Sans métier" }], [{ nom: "Vide", metiers: [] }], [{ nom: "Double", metiers: [1, 1] }], [{ nom: "Inconnu", metiers: [6] }], [{ nom: "Sept", metiers: [1, 2, 3, 4, 5, 9, 1] }]])
      expect(ok(lignes)).toBe(false);
  });
  it("jamais acceptés : heures, lien 3D, groupe, repère, lien avec un devis ; bornes des champs", () => {
    for (const interdit of [{ heures: [{ metier_id: 1, heures_unite: 2 }] }, { lien_3d: "https://exemple.test/x" }, { groupe_id: P1 }, { est_groupe: true }, { reperes: [{ code: "A" }] },
      { devis_ligne_id: P1 }, { prix: 10 }, { quantite: 0 }, { quantite: -2 }, { quantite: "2" }, { code: "" }, { code: "x".repeat(81) }, { code: null },
      { finition: "x".repeat(501) }, { emplacement: "x".repeat(501) }, { dimensions: "x".repeat(501) }, { note_atelier: "x".repeat(3001) }])
      expect(ok([{ nom: "Pièce fictive", metiers: [1], ...interdit }])).toBe(false);
  });
});

describe("fabrication_pieces_ajouter : aperçu pur", () => {
  it("lignes telles qu'elles seront créées, métiers nommés, compte avant et après (groupes non comptés)", () => {
    const v = apercuPiecesAjoutMcp([L("Zèbre fictif", { code: "Z9", quantite: 3, finition: "Laque", metiers: [3, 1] }), L("Arche fictive")],
      [active(P1, "Totem fictif"), active(P2, "Groupe fictif", { est_groupe: true })]);
    expect(v).toMatchObject({ pieces_avant: 1, pieces_apres: 3 });
    expect(v.lignes[0]).toEqual({ nom: "Zèbre fictif", code: "Z9", quantite: 3, dimensions: null, finition: "Laque", emplacement: null, note_atelier: null,
      metiers: [{ metier_id: 3, nom: "Peinture" }, { metier_id: 1, nom: "Menuiserie" }], homonymes: [] });
    expect(v.lignes[1]).toMatchObject({ nom: "Arche fictive", code: null, quantite: 1, homonymes: [] });
  });
  it("homonymes signalés sans bloquer : casse, accents et espaces ignorés", () => {
    expect(cleNomPiece("  Élément   DE  façade ")).toBe(cleNomPiece("element de facade"));
    const v = apercuPiecesAjoutMcp([L("element de FACADE"), L("Autre pièce")], [active(P1, "Élément  de façade", { code: "E1", quantite: "2" }), active(P2, "Elément de Façade")]);
    expect(v.lignes[0]?.homonymes).toEqual([{ piece_id: P1, code: "E1", nom: "Élément  de façade", quantite: 2 }, { piece_id: P2, code: null, nom: "Elément de Façade", quantite: 1 }]);
    expect(v.lignes[1]?.homonymes).toEqual([]);
  });
  it("refusés dès l'aperçu : code déjà utilisé, code en double dans la liste, métier en double", () => {
    expect(() => apercuPiecesAjoutMcp([L("Pièce", { code: "t1" })], [active(P1, "Totem fictif", { code: "T1" })])).toThrow(/Code déjà utilisé par une pièce du chantier : T1/);
    expect(() => apercuPiecesAjoutMcp([L("Une", { code: "A1" }), L("Deux"), L("Trois", { code: " a1 " })], [])).toThrow(/Code en double dans la liste : A1/);
    expect(() => apercuPiecesAjoutMcp([{ ...L("Pièce"), metiers: [1, 1] }], [])).toThrow(/Métier en double/);
    expect(() => apercuPiecesAjoutMcp([], [])).toThrow(/De 1 à 30/);
    expect(apercuPiecesAjoutMcp([L("Pièce", { code: "A1" })], [active(P1, "Totem fictif", { code: "B1" })]).lignes).toHaveLength(1);
  });
  it("serveur : outil déclaré, décrit, jamais en autonomie, sans droit de lecture associé", () => {
    expect(JSON.stringify(server)).toContain("fabrication_pieces_ajouter");
    expect(String((server as any).instructions)).toMatch(/fabrication_pieces_ajouter[^.]*accord explicite[^.]*jamais en autonomie/);
    const d = String((outil as any).description);
    for (const mot of [/hors devis/i, /le devis ne change pas/, /aucune heure/, /rien n'est supprimé/, /Jamais en autonomie/, /accord explicite/]) expect(d).toMatch(mot);
    expect((outil as any).annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect("fabrication_pieces_ajouter" in TOOL_CAPS).toBe(false);
  });
});

function banc(o: { affaire?: any; actives?: any[]; empreinte?: any; droit?: any; execute?: any; conf?: any; assert?: any } = {}) {
  const appels: { nom: string; args: any }[] = []; const audits: any[] = []; const tables: string[] = [];
  const table = (t: string) => { tables.push(t); const q: any = {}; for (const k of ["select", "is", "eq", "order"]) q[k] = () => q;
    q.range = async (debut: number) => ({ data: debut === 0 ? o.actives ?? [active(P1, "Totem fictif", { code: "T1" })] : [], error: null });
    q.maybeSingle = async () => t === "affaires" ? { data: o.affaire === null ? null : { id: A, numero: "6094", nom: "Cyclo fictif", updated_at: "2026-12-25T10:00:00Z", phase: "signe", archived_at: null, ...(o.affaire ?? {}) }, error: null }
      : { data: o.conf ?? null, error: null };
    q.insert = async (row: any) => { audits.push(row); return { error: null }; };
    return q; };
  const db = { from: vi.fn(table), rpc: vi.fn(async (nom: string, args: any) => { appels.push({ nom, args });
    if (nom === "mcp_assert_write") return o.assert ?? { data: "section.affaires", error: null };
    if (nom === "mcp_fabrication_apercu_assert") return o.droit ?? { data: null, error: null };
    if (nom === "mcp_fabrication_liste_empreinte") return o.empreinte ?? { data: EMPREINTE, error: null };
    if (nom === "mcp_write_preview") return { data: { confirmation_id: C, expires_at: "2026-12-25T10:10:00Z" }, error: null };
    if (nom === "mcp_execute_write_locked") return { data: o.execute ?? { nombre: 2, pieces: [{ piece_id: P1, code: "Z9", nom: "Zèbre fictif", quantite: 3 }, { piece_id: P2, code: null, nom: "Arche fictive", quantite: 1 }], affaire_id: A, statut: "executed" }, error: null };
    return { data: null, error: null }; }) };
  const context: any = { db, userId: "u", clientId: "c", canWrite: true, caps: new Set(["api.mcp.write", "section.affaires"]), writeScopes: new Set(["section.affaires"]) };
  return { context, appels, audits, tables };
}
describe("fabrication_pieces_ajouter : aperçu puis confirmation", () => {
  const args = { affaire_id: A, lignes: [{ nom: "Zèbre fictif", code: "Z9", quantite: 3, finition: "Laque secrète", metiers: [3, 1] }, { nom: "Arche fictive", metiers: [2] }] };
  it("aperçu sans écriture, puis confirmation avec le même hash, la même charge et l'empreinte relevée", async () => {
    const b = banc();
    const apercu = lu(await runFabricationPiecesAjouter(b.context, args));
    expect(apercu).toMatchObject({ statut: "preview", affaire: { id: A, numero: "6094", nom: "Cyclo fictif" }, pieces_avant: 1, pieces_apres: 3, confirmation_id: C, expires_at: "2026-12-25T10:10:00Z" });
    expect(apercu.lignes).toEqual([
      { nom: "Zèbre fictif", code: "Z9", quantite: 3, dimensions: null, finition: "Laque secrète", emplacement: null, note_atelier: null, metiers: [{ metier_id: 1, nom: "Menuiserie" }, { metier_id: 3, nom: "Peinture" }], homonymes: [] },
      { nom: "Arche fictive", code: null, quantite: 1, dimensions: null, finition: null, emplacement: null, note_atelier: null, metiers: [{ metier_id: 2, nom: "Métallerie" }], homonymes: [] }]);
    expect(apercu.consigne).toMatch(/accord explicite/); expect("empreinte" in apercu).toBe(false);
    expect(b.appels.some(a => a.nom === "mcp_execute_write_locked")).toBe(false);
    const p = b.appels.find(a => a.nom === "mcp_write_preview")!.args;
    expect(p).toMatchObject({ _tool: "fabrication_pieces_ajouter", _affaire_id: A, _etape_id: null, _snapshot: "2026-12-25T10:00:00Z", _diff: { pieces_ajoutees: true } });
    expect(p._payload).toEqual({ empreinte: EMPREINTE, lignes: [{ nom: "Zèbre fictif", code: "Z9", quantite: 3, finition: "Laque secrète", metiers: [1, 3] }, { nom: "Arche fictive", quantite: 1, metiers: [2] }] });
    const fin = await runFabricationPiecesAjouter(b.context, { ...args, confirmation_id: C });
    expect(lu(fin)).toEqual({ statut: "executed", nombre: 2, affaire_id: A, pieces: [{ piece_id: P1, code: "Z9", nom: "Zèbre fictif", quantite: 3 }, { piece_id: P2, code: null, nom: "Arche fictive", quantite: 1 }] });
    expect("isError" in fin).toBe(false);
    const e = b.appels.find(a => a.nom === "mcp_execute_write_locked")!.args;
    expect(e._arguments_hash).toBe(p._arguments_hash); expect(e._payload).toEqual(p._payload); expect(e._confirmation_id).toBe(C); expect(e._tool).toBe("fabrication_pieces_ajouter");
    expect(b.appels.filter(a => a.nom === "mcp_assert_write").every(a => a.args._tool === "fabrication_pieces_ajouter")).toBe(true);
    expect(b.appels.filter(a => a.nom === "mcp_fabrication_liste_empreinte").every(a => a.args._affaire_id === A)).toBe(true);
    expect(JSON.stringify(b.appels.map(a => a.args._diff))).not.toContain("Laque");
    expect(b.audits).toHaveLength(0);
  });
  it("ordre des métiers et quantité par défaut sans effet sur le hash ; ordre des lignes conservé", async () => {
    const a = banc(), b = banc(), c = banc();
    await runFabricationPiecesAjouter(a.context, args);
    await runFabricationPiecesAjouter(b.context, { affaire_id: A, lignes: [{ ...args.lignes[0], metiers: [1, 3] }, { ...args.lignes[1], quantite: 1 }] });
    await runFabricationPiecesAjouter(c.context, { affaire_id: A, lignes: [args.lignes[1], args.lignes[0]] });
    const h = (x: ReturnType<typeof banc>) => x.appels.find(v => v.nom === "mcp_write_preview")!.args;
    expect(h(a)._arguments_hash).toBe(h(b)._arguments_hash); expect(h(a)._arguments_hash).not.toBe(h(c)._arguments_hash);
    expect(h(c)._payload.lignes.map((l: any) => l.nom)).toEqual(["Arche fictive", "Zèbre fictif"]);
  });
  it("homonyme : signalé dans l'aperçu, jamais bloquant", async () => {
    const b = banc({ actives: [active(P1, "ZEBRE  fictif", { code: "Z1", quantite: 4 })] });
    const apercu = lu(await runFabricationPiecesAjouter(b.context, args));
    expect(apercu.statut).toBe("preview");
    expect(apercu.lignes[0].homonymes).toEqual([{ piece_id: P1, code: "Z1", nom: "ZEBRE  fictif", quantite: 4 }]);
  });
  it("liste changée depuis l'aperçu : confirmation refusée avec la demande d'un nouvel aperçu", async () => {
    const hash = await argumentsHash({ ...args, lignes: args.lignes.map(l => ({ ...l, quantite: l.quantite ?? 1, metiers: [...l.metiers].sort((x, y) => x - y) })) });
    const conf = { arguments_hash: hash, executed_at: null, result: null };
    const b = banc({ conf, empreinte: { data: "autre-empreinte", error: null }, execute: { error: "Confirmation invalide ou arguments modifiés", statut: "refused" } });
    const r = await runFabricationPiecesAjouter(b.context, { ...args, confirmation_id: C });
    expect("isError" in r && r.isError).toBe(true);
    expect(lu(r).error).toBe("La liste des pièces a changé depuis l'aperçu : demander un nouvel aperçu et le montrer à l'utilisateur avant de confirmer.");
    expect(b.appels.find(a => a.nom === "mcp_execute_write_locked")!.args._payload.empreinte).toBe("autre-empreinte");
    const c = banc({ conf, execute: { error: "La liste des pièces a changé depuis l'aperçu : demander un nouvel aperçu", statut: "refused" } });
    expect(lu(await runFabricationPiecesAjouter(c.context, { ...args, confirmation_id: C })).error).toMatch(/le montrer à l'utilisateur avant de confirmer/);
    // arguments réellement différents, ou autre refus de la base : le message de la base est conservé
    const d = banc({ conf: { ...conf, arguments_hash: "autre" }, execute: { error: "Confirmation invalide ou arguments modifiés", statut: "refused" } });
    expect(lu(await runFabricationPiecesAjouter(d.context, { ...args, confirmation_id: C })).error).toBe("Confirmation invalide ou arguments modifiés");
    const e = banc({ conf, execute: { error: "Confirmation expirée", statut: "refused" } });
    expect(lu(await runFabricationPiecesAjouter(e.context, { ...args, confirmation_id: C })).error).toBe("Confirmation expirée");
  });
  it("confirmation rejouée : même réponse, aucune nouvelle écriture, même si la liste contient désormais les pièces créées", async () => {
    const hash = await argumentsHash({ ...args, lignes: args.lignes.map(l => ({ ...l, quantite: l.quantite ?? 1, metiers: [...l.metiers].sort((x, y) => x - y) })) });
    const result = { nombre: 2, pieces: [{ piece_id: P1, code: "Z9", nom: "Zèbre fictif", quantite: 3 }], affaire_id: A };
    const b = banc({ conf: { arguments_hash: hash, executed_at: "2026-12-25T10:02:00Z", result }, actives: [active(P1, "Zèbre fictif", { code: "Z9" })] });
    const r = await runFabricationPiecesAjouter(b.context, { ...args, confirmation_id: C });
    expect(lu(r)).toMatchObject({ ...result, statut: "executed", idempotent: true }); expect("isError" in r).toBe(false);
    expect(b.appels.some(a => ["mcp_execute_write_locked", "mcp_write_preview", "mcp_fabrication_liste_empreinte"].includes(a.nom))).toBe(false);
    expect(b.tables).not.toContain("fabrication_pieces");
  });
  it("refus journalisés avec leur étape, sans contenu des lignes", async () => {
    const cas: [Parameters<typeof banc>[0], Record<string, any>, RegExp, string][] = [
      [{ affaire: { phase: "opportunite" } }, args, /Chantier signé requis/, "lecture de l'affaire"],
      [{ affaire: { archived_at: "2026-12-01T00:00:00Z" } }, args, /archivé/, "lecture de l'affaire"],
      [{ affaire: null }, args, /introuvable ou accès refusé/, "lecture de l'affaire"],
      [{ droit: { data: null, error: { code: "42501", message: "x" } } }, args, /modification refusée pour ce chantier/, "droit fabrication"],
      [{ assert: { data: null, error: { message: "Outil ou droit métier refusé" } } }, args, /droits ou connexion modifiés/, "droits"],
      [{ empreinte: { data: null, error: { message: "x" } } }, args, /liste de fabrication indisponible/, "lecture de la liste"],
      [{}, { affaire_id: A, lignes: [{ nom: "Pièce", code: "t1", metiers: [1] }] }, /Code déjà utilisé/, "contrôle de l'ajout"],
      [{}, { affaire_id: A, lignes: [{ nom: "Une", code: "A", metiers: [1] }, { nom: "Deux", code: "a", metiers: [1] }] }, /Code en double dans la liste/, "contrôle de l'ajout"],
      [{}, { affaire_id: A, lignes: [{ nom: "Pièce", metiers: [1, 1] }] }, /Métier en double/, "contrôle des lignes"],
      [{}, { affaire_id: A, lignes: [{ nom: "Pièce", metiers: [1], heures: [{ metier_id: 1, heures_unite: 3 }] }] }, /Lignes refusées/, "contrôle des lignes"],
      [{}, { affaire_id: A, lignes: [{ nom: "Pièce" }] }, /Lignes refusées \(0\.metiers\)/, "contrôle des lignes"],
      [{}, { affaire_id: A, lignes: [] }, /De 1 à 30 pièces/, "contrôle des lignes"],
    ];
    for (const [o, a, message, etape] of cas) {
      const b = banc(o);
      const r = await runFabricationPiecesAjouter(b.context, a);
      expect("isError" in r && r.isError, String(message)).toBe(true);
      expect(lu(r)).toMatchObject({ statut: "refused" }); expect(lu(r).error).toMatch(message);
      expect(b.audits).toHaveLength(1);
      expect(b.audits[0]).toMatchObject({ user_id: "u", client_id: "c", tool: "fabrication_pieces_ajouter", statut: "refused", arguments: { etape } });
      expect(b.appels.some(x => x.nom === "mcp_write_preview" || x.nom === "mcp_execute_write_locked")).toBe(false);
      expect(JSON.stringify(b.audits)).not.toContain("Laque");
    }
    const e = banc(); e.context.writeScopes = new Set();
    expect(lu(await runFabricationPiecesAjouter(e.context, args)).error).toMatch(/périmètre global/);
    expect(e.appels).toHaveLength(0);
  });
});
