import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { TOOL_CAPS } from "../config";
import { readTool } from "../policy";
import { argumentsHash } from "../write-policy";
import { sha256 } from "../fichiers";
import { argumentsInternes, chantierMcp, documentsMcp, fabricationPiecesSchema, fabricationPlanSchema, fabricationWriteEnabled, lireFabricationMcp, nomFichierPlan, piecesMcp, runFabricationPlan, apercuPieceMcp, fabricationPieceSchema, runFabricationPiece } from "../fabrication";
import server from "../index";

// Données fictives uniquement.
const A = "11111111-1111-4111-8111-111111111111", P1 = "22222222-2222-4222-8222-222222222222", P2 = "33333333-3333-4333-8333-333333333333";
const G = "44444444-4444-4444-8444-444444444444", D = "55555555-5555-4555-8555-555555555555", C = "66666666-6666-4666-8666-666666666666";
const piece = (id: string, extra: Record<string, unknown> = {}) => ({ id, groupe_id: null, code: null, nom: "Pièce fictive", quantite: 1, est_groupe: false, emplacement: null, dimensions: null, finition: null, note_atelier: "note interne", lien_3d: null, version_liste: 1, ordre: 1, devis_ligne_id: null, ...extra });
const etat = (piece_id: string, metier_id: 1 | 2 | 3 | 4 | 5 | 9, ordre: number, statut: "a_faire" | "termine") => ({ piece_id, metier_id, ordre, statut, validation_id: null, termine_le: statut === "termine" ? "2026-12-01T09:00:00Z" : null, par: statut === "termine" ? "Poste fictif" : null });
const pdf = (n = 400) => { const b = new Uint8Array(n).fill(32); b.set(new TextEncoder().encode("%PDF-1.4\n")); b.set(new TextEncoder().encode("\n%%EOF\n"), n - 7); return b; };
const b64 = (b: Uint8Array) => btoa(Array.from(b, c => String.fromCharCode(c)).join(""));

describe("fabrication_pieces : mise en forme", () => {
  it("chantier : compteurs en pièces par métier, sans coût ni heure", () => {
    const c = chantierMcp({ id: A, numero: "6094", nom: "Cyclo fictif", date_montage: "2026-12-12", affiche: true, peut_afficher: true, type: "fabrication", pieces: 5, metiers: [{ metier_id: 1, total: 5, terminees: 2 }] });
    expect(c).toEqual({ affaire_id: A, numero: "6094", nom: "Cyclo fictif", date_montage: "2026-12-12", typologie: "fabrication", affiche: true, pieces_total: 5, metiers: [{ metier_id: 1, nom: "Menuiserie", total: 5, terminees: 2, a_faire: 3 }] });
  });
  const pieces = [piece(P1, { ordre: 2, devis_ligne_id: D }), piece(P2, { ordre: 1, groupe_id: G }), piece(G, { est_groupe: true, ordre: 0 })];
  const etats = [etat(P1, 4, 1, "termine"), etat(P1, 1, 2, "a_faire"), etat(P1, 3, 3, "a_faire"), etat(P2, 1, 1, "termine")];
  it("par défaut : seulement ce qui reste à faire, groupes exclus, chaîne dans l'ordre de fabrication", () => {
    const r = piecesMcp(pieces, etats, [{ piece_id: P1, numero_devis: "9999-R1", statut_devis: "signe" }], { tout: false });
    expect(r.map(p => p.id)).toEqual([P1]);
    expect(r[0]).toMatchObject({ source: { devis_ligne_id: D, devis_numero: "9999-R1", devis_statut: "signe" }, metier_reference: 1, prete: true, attend_metier_ids: [] });
    expect(r[0]!.metiers.map(m => [m.metier_id, m.nom, m.statut])).toEqual([[4, "Numérique", "termine"], [1, "Menuiserie", "a_faire"], [3, "Peinture", "a_faire"]]);
    expect(r[0]!.note_atelier).toBe("note interne");
    expect(JSON.stringify(r)).not.toMatch(/heures|prix|cout|storage_path|lien_3d|version_liste/);
  });
  it("tout=true : pièces terminées incluses, dans l'ordre de la liste", () => {
    const r = piecesMcp(pieces, etats, [], { tout: true });
    expect(r.map(p => p.id)).toEqual([P2, P1]);
    expect(r[0]).toMatchObject({ groupe_id: G, metier_reference: null, prete: false, attend_metier_ids: [] });
  });
  it("métier demandé : même règle « en attente » que la tablette", () => {
    const r = piecesMcp(pieces, etats, [], { metier: 3, tout: false });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: P1, metier_reference: 3, prete: false, attend_metier_ids: [1] });
    expect(piecesMcp(pieces, etats, [], { metier: 4, tout: false })).toHaveLength(0);
    expect(piecesMcp(pieces, etats, [], { metier: 4, tout: true }).map(p => p.id)).toEqual([P1]);
    expect(piecesMcp(pieces, etats, [], { metier: 5, tout: true })).toHaveLength(0);
  });
  it("documents : chantier, pièce ou groupe de la pièce ; jamais de chemin ni de lien", () => {
    const doc = (id: string, piece_id: string | null) => ({ id, piece_id, usage: "plan" as const, document_id: id, filename: `${id.slice(0, 4)}.pdf`, mime_type: "application/pdf", taille_bytes: 10, storage_path: "secret/chemin.pdf" });
    const r = documentsMcp([doc(D, null), doc(C, G), doc(A, P1)], [{ id: P2, groupe_id: G }]);
    expect(r.map(d => d.piece_id)).toEqual([null, G]);
    expect(Object.keys(r[0]!)).toEqual(["document_id", "filename", "mime_type", "usage", "piece_id"]);
  });
  it("schéma : métiers d'atelier seulement, limite 100, tout=false par défaut", () => {
    const s = z.object(fabricationPiecesSchema);
    expect(s.parse({})).toMatchObject({ tout: false, limit: 25, cursor: "0" });
    expect(s.safeParse({ metier: 9 }).success).toBe(true);
    expect(s.safeParse({ metier: 6 }).success).toBe(false);
    expect(s.safeParse({ limit: 101 }).success).toBe(false);
    expect(s.safeParse({ numero: "60940A" }).success).toBe(false);
  });
});

function lectureDb(over: Record<string, unknown> = {}) {
  const rpc = vi.fn(async (name: string, a: Record<string, any>) => {
    if (name in over) return over[name] as any;
    if (name === "fabrication_chantiers_lire") return { data: { total: 3, lignes: [
      { id: A, numero: "6001", nom: "À venir", date_montage: "2999-01-01", affiche: true, peut_afficher: false, type: "fabrication", pieces: 2, metiers: [{ metier_id: 1, total: 2, terminees: 2 }] },
      { id: P1, numero: "6002", nom: "Passé non terminé", date_montage: "2020-01-01", affiche: false, peut_afficher: false, type: "fabrication", pieces: 2, metiers: [{ metier_id: 3, total: 2, terminees: 1 }] },
      { id: P2, numero: "6003", nom: "Passé terminé", date_montage: "2020-01-01", affiche: true, peut_afficher: false, type: "fabrication", pieces: 1, metiers: [{ metier_id: 3, total: 1, terminees: 1 }] }] }, error: null };
    if (name === "fabrication_lire") return { data: { total: 2, pieces: [piece(P1, { devis_ligne_id: D }), piece(P2, { ordre: 2 })], metiers: [etat(P1, 1, 1, "a_faire"), etat(P2, 1, 1, "termine")],
      avancement: [{ metier_id: 1, pieces_total: 2, pieces_terminees: 1 }], droits: { modifier: false, heures: false } }, error: null };
    if (name === "fabrication_origines_lire") return { data: (a._pieces as string[]).map(piece_id => ({ piece_id, numero_devis: "9999-R1", statut_devis: "signe" })), error: null };
    if (name === "fabrication_documents_lire") return { data: { total: 1, lignes: [{ id: C, piece_id: P1, usage: "plan", document_id: D, filename: "plan.pdf", mime_type: "application/pdf", taille_bytes: 10, storage_path: "a/b.pdf" }] }, error: null };
    if (name === "fabrication_fiches_lire") return { data: null, error: { code: "PGRST202", message: "fonction absente" } };
    return { data: null, error: { message: "inconnu" } };
  });
  const q: any = {}; for (const k of ["select", "eq", "is", "limit"]) q[k] = () => q;
  q.maybeSingle = async () => ({ data: { id: A, numero: "6094", nom: "Cyclo fictif", date_montage: "2026-12-12" }, error: null });
  return { rpc, from: vi.fn(() => q) };
}
describe("fabrication_pieces : lecture sous les droits de l'appelant", () => {
  it("sans affaire : la liste « à venir » de l'écran atelier, paginée", async () => {
    const db = lectureDb();
    const r = await lireFabricationMcp({ db } as any, { limit: 1, cursor: "0" });
    expect(r).toMatchObject({ total: 2, next_cursor: "1" });
    expect((r.rows as any[])[0]).toMatchObject({ numero: "6001", affiche: true });
    const suite = await lireFabricationMcp({ db } as any, { limit: 1, cursor: "1" });
    expect((suite.rows as any[])[0].numero).toBe("6002"); expect(suite.next_cursor).toBeNull();
    expect(db.rpc).toHaveBeenCalledWith("fabrication_chantiers_lire", { _filtre: "tous", _debut: 0, _limite: 200 });
  });
  it("avec affaire : pièces à faire, avancement, source et documents, sans chemin de stockage", async () => {
    const db = lectureDb();
    const r = await lireFabricationMcp({ db } as any, { numero: "6094", tout: false, limit: 25, cursor: "0" });
    expect(r).toMatchObject({ affaire: { id: A, numero: "6094" }, total: 1, avancement: [{ metier_id: 1, total: 2, terminees: 1, a_faire: 1 }] });
    expect((r.rows as any[])[0]).toMatchObject({ id: P1, source: { devis_numero: "9999-R1" } });
    expect(r.documents).toEqual([{ document_id: D, filename: "plan.pdf", mime_type: "application/pdf", usage: "plan", piece_id: P1 }]);
    expect((r.rows as any[])[0].note_atelier).toBe("note interne");
    expect((r.rows as any[])[0]).not.toHaveProperty("fiche_montage");
    expect(JSON.stringify(r)).not.toMatch(/storage_path|a\/b\.pdf|signed|heures/);
  });
  it("avec SQL : chaque pièce reçoit seulement la date et le compte de coches", async () => {
    const db = lectureDb({ fabrication_fiches_lire: { data: [{ fiche_id: G, piece_id: P1, genre: "montage", cree_le: "2027-01-01", coches: 2 }], error: null } });
    const r = await lireFabricationMcp({ db } as any, { affaire_id: A, tout: true, limit: 25, cursor: "0" });
    expect((r.rows as any[]).find(p => p.id === P1).fiche_montage).toEqual({ deposee_le: "2027-01-01", lignes_cochees: 2 });
    expect((r.rows as any[]).find(p => p.id === P2).fiche_montage).toBeNull();
    expect(JSON.stringify(r)).not.toContain("contenu");
  });
  it("accès fabrication refusé par la base : message clair ; affaire_id et numero ensemble refusés", async () => {
    const db = lectureDb({ fabrication_lire: { data: null, error: { code: "42501", message: "x" } } });
    await expect(lireFabricationMcp({ db } as any, { affaire_id: A })).rejects.toThrow("accès refusé");
    await expect(lireFabricationMcp({ db } as any, { affaire_id: A, numero: "6094" })).rejects.toThrow("pas les deux");
  });
  it("droit section Affaires exigé et lecture journalisée", async () => {
    expect(TOOL_CAPS.fabrication_pieces).toBe("section.affaires");
    const insert = vi.fn().mockResolvedValue({ error: null }); const read = vi.fn(async () => ({ rows: [{ id: 1 }] }));
    const ctx: any = { userId: "u", clientId: "c", caps: new Set<string>(), db: { from: vi.fn(() => ({ insert })) } };
    const refus = await readTool(ctx, "fabrication_pieces", { limit: 25 }, read);
    expect("isError" in refus && refus.isError).toBe(true); expect(read).not.toHaveBeenCalled();
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ tool: "fabrication_pieces", statut: "refuse" }));
    ctx.caps.add("section.affaires"); await readTool(ctx, "fabrication_pieces", { limit: 25 }, read);
    expect(insert).toHaveBeenLastCalledWith(expect.objectContaining({ tool: "fabrication_pieces", statut: "ok", nb_lignes: 1 }));
  });
});

describe("fabrication_plan_rattacher : règles pures", () => {
  it("une seule source ; nom_fichier obligatoire avec base64", () => {
    expect(() => argumentsInternes({ affaire_id: A })).toThrow(/une seule source/);
    expect(() => argumentsInternes({ document_id: D, url: "https://x" })).toThrow(/document_id, url/);
    expect(() => argumentsInternes({ base64: "AAAA" })).toThrow(/nom_fichier/);
    expect(argumentsInternes({ base64: "AAAA", nom_fichier: "p.pdf", usage: "plan" })).toEqual({ fichier_base64: "AAAA", nom_fichier: "p.pdf", usage: "plan" });
  });
  it("nom du fichier : extension cohérente avec le contenu, contrôles du dépôt bureau", () => {
    const sha = "ab".repeat(32);
    expect(nomFichierPlan("plan fond.PDF", null, "application/pdf", 100, sha)).toBe("plan fond.PDF");
    expect(nomFichierPlan(undefined, "vue.jpeg", "image/jpeg", 100, sha)).toBe("vue.jpeg");
    expect(nomFichierPlan(undefined, null, "image/png", 100, sha)).toBe("plan-abababab.png");
    expect(nomFichierPlan("plan", null, "application/pdf", 100, sha)).toBe("plan.pdf");
    expect(() => nomFichierPlan("plan.png", null, "application/pdf", 100, sha)).toThrow(/\.pdf/);
    expect(() => nomFichierPlan("plan.pdf", null, "application/pdf", 11 * 1024 * 1024, sha)).toThrow(/10 Mo/);
    expect(nomFichierPlan(`${"x".repeat(200)}.pdf`, null, "application/pdf", 100, sha)).toMatch(/^x{116}\.pdf$/);
  });
  it("schéma : usage plan par défaut, pièce nulle pour le chantier entier", () => {
    const s = z.object(fabricationPlanSchema);
    expect(s.parse({ affaire_id: A, document_id: D })).toMatchObject({ piece_id: null, usage: "plan" });
    expect(s.safeParse({ affaire_id: A, usage: "devis", document_id: D }).success).toBe(false);
    expect(s.safeParse({ document_id: D }).success).toBe(false);
  });
  it("outil masqué sans droit d'écriture ou sans périmètre global Affaires", () => {
    const c = (o: Record<string, unknown>) => ({ canWrite: true, caps: new Set(["api.mcp.write", "section.affaires"]), writeScopes: new Set(["section.affaires"]), ...o }) as any;
    expect(fabricationWriteEnabled(c({}))).toBe(true);
    expect(fabricationWriteEnabled(c({ canWrite: false }))).toBe(false);
    expect(fabricationWriteEnabled(c({ writeScopes: new Set() }))).toBe(false);
    expect(fabricationWriteEnabled(c({ caps: new Set(["section.affaires"]) }))).toBe(false);
  });
  it("serveur : les deux outils sont déclarés et décrits dans les instructions", () => {
    const text = JSON.stringify(server);
    expect(text).toContain("fabrication_pieces"); expect(text).toContain("fabrication_plan_rattacher");
    expect(String((server as any).instructions ?? text)).toMatch(/fabrication_plan_rattacher[^.]*jamais en autonomie/);
  });
});

/** Base fictive : enregistre les appels ; la base réelle reste seule juge des droits. */
function ecritureDb(o: { piece?: boolean; droit?: any; lies?: any[]; existant?: any[]; execute?: any } = {}) {
  const appels: { nom: string; args: any }[] = []; const audits: any[] = []; const uploads: string[] = [];
  const table = (t: string) => { const q: any = { _t: t }; for (const k of ["select", "eq", "is"]) q[k] = () => q;
    q.limit = async () => ({ data: t === "affaire_documents" ? o.existant ?? [] : [], error: null });
    q.maybeSingle = async () => t === "affaires" ? { data: { id: A, numero: "6094", nom: "Cyclo fictif", updated_at: "2026-12-04T10:00:00Z" }, error: null }
      : t === "fabrication_pieces" ? { data: o.piece === false ? null : { id: P1, code: "02A", nom: "Totem fictif" }, error: null }
      : { data: { id: D, filename: "plan_boite.pdf", mime_type: "application/pdf", taille_bytes: 10 }, error: null };
    q.insert = async (row: any) => { audits.push(row); return { error: null }; };
    return q; };
  const db = { from: vi.fn(table), storage: { from: () => ({ upload: async (path: string) => { uploads.push(path); return { error: null }; } }) },
    rpc: vi.fn(async (nom: string, args: any) => { appels.push({ nom, args });
      if (nom === "mcp_fabrication_apercu_assert") return o.droit ?? { data: null, error: null };
      if (nom === "fabrication_documents_lire") return { data: { total: 0, lignes: o.lies ?? [] }, error: null };
      if (nom === "mcp_write_preview") return { data: { confirmation_id: C, expires_at: "2026-12-04T10:10:00Z" }, error: null };
      if (nom === "mcp_execute_write_locked") return { data: o.execute ?? { document_id: D, piece_id: P1, usage: "plan", filename: "plan_boite.pdf", rattache: true, statut: "executed" }, error: null };
      return { data: "section.affaires", error: null }; }) };
  const context: any = { db, userId: "u", clientId: "c", canWrite: true, caps: new Set(["api.mcp.write", "section.affaires"]), writeScopes: new Set(["section.affaires"]) };
  return { context, appels, audits, uploads };
}
const lu = (r: any) => JSON.parse(r.content[0].text);
describe("fabrication_plan_rattacher : aperçu puis confirmation", () => {
  it("document de la boîte : aperçu sans écriture, puis confirmation avec le même hash et la même charge", async () => {
    const b = ecritureDb(); const args = { affaire_id: A, piece_id: P1, usage: "plan", document_id: D };
    const apercu = lu(await runFabricationPlan(b.context, args, { temp: null }));
    expect(apercu).toMatchObject({ statut: "preview", confirmation_id: C, piece: { id: P1, code: "02A" }, fichier: { nom: "plan_boite.pdf" }, usage: "plan", doublon: null });
    expect(apercu.consigne).toMatch(/accord explicite/);
    expect(b.appels.some(a => a.nom === "mcp_execute_write_locked")).toBe(false); expect(b.uploads).toEqual([]);
    const p = b.appels.find(a => a.nom === "mcp_write_preview")!.args;
    expect(p).toMatchObject({ _tool: "fabrication_plan_rattacher", _affaire_id: A, _snapshot: "2026-12-04T10:00:00Z", _payload: { piece_id: P1, usage: "plan", document_id: D } });
    const fin = await runFabricationPlan(b.context, { ...args, confirmation_id: C }, { temp: null });
    expect(lu(fin)).toMatchObject({ document_id: D, piece_id: P1, usage: "plan", filename: "plan_boite.pdf" }); expect("isError" in fin).toBe(false);
    const e = b.appels.find(a => a.nom === "mcp_execute_write_locked")!.args;
    expect(e._arguments_hash).toBe(p._arguments_hash); expect(e._payload).toEqual(p._payload); expect(e._confirmation_id).toBe(C);
    expect(b.appels.filter(a => a.nom === "mcp_assert_write").every(a => a.args._tool === "fabrication_plan_rattacher")).toBe(true);
    expect(b.appels.filter(a => a.nom === "mcp_fabrication_apercu_assert")).toHaveLength(2);
  });
  it("doublon de même nom déjà rattaché à la pièce : signalé dans l'aperçu", async () => {
    const lies = [{ id: C, piece_id: P1, usage: "plan", document_id: G, filename: "PLAN_BOITE.pdf", mime_type: "application/pdf", taille_bytes: 5, storage_path: "x" }, { id: G, piece_id: null, usage: "plan", document_id: G, filename: "plan_boite.pdf", mime_type: "application/pdf", taille_bytes: 5, storage_path: "x" }];
    const v = lu(await runFabricationPlan(ecritureDb({ lies }).context, { affaire_id: A, piece_id: P1, usage: "plan", document_id: D }, { temp: null }));
    expect(v.doublon).toMatchObject({ document_id: G, filename: "PLAN_BOITE.pdf" }); expect(JSON.stringify(v)).not.toContain("storage_path");
    const chantier = lu(await runFabricationPlan(ecritureDb({ lies: [lies[0]!] }).context, { affaire_id: A, piece_id: null, usage: "plan", document_id: D }, { temp: null }));
    expect(chantier).toMatchObject({ piece: "chantier entier", doublon: null });
  });
  it("fichier base64 : envoyé une fois, fichier_ref à la confirmation donne le même hash et la même charge", async () => {
    const bytes = pdf(); const temp = {
      lireTemp: async () => ({ bytes, mime: "application/pdf" as const, source: null, nom: null }), deposerTemp: vi.fn(async (_u: string, octets: Uint8Array<ArrayBuffer>) => sha256(octets)), retirerTemp: vi.fn(async () => {}), purgerTemp: async () => {}, retirerDocumentOrphelin: vi.fn(async () => true) };
    const b = ecritureDb({ execute: { document_id: D, piece_id: P1, usage: "photo", filename: "vue.pdf", rattache: true, document_deja_present: false, statut: "executed" } });
    const base = { affaire_id: A, piece_id: P1, usage: "photo", nom_fichier: "vue.pdf" };
    const apercu = lu(await runFabricationPlan(b.context, { ...base, base64: b64(bytes) }, { temp }));
    expect(apercu.fichier_ref).toMatch(/^[0-9a-f]{64}$/); expect(temp.deposerTemp).toHaveBeenCalledTimes(1); expect(b.uploads).toEqual([]);
    const p = b.appels.find(a => a.nom === "mcp_write_preview")!.args;
    expect(p._payload).toMatchObject({ piece_id: P1, usage: "photo", storage_path: `${A}/mcp/${apercu.fichier_ref}.pdf`, mime: "application/pdf", size_bytes: bytes.length, empreinte_sha256: apercu.fichier_ref, nom: "vue.pdf" });
    expect(JSON.stringify(p)).not.toContain(b64(bytes).slice(0, 40));
    await runFabricationPlan(b.context, { ...base, fichier_ref: apercu.fichier_ref, confirmation_id: C }, { temp });
    const e = b.appels.find(a => a.nom === "mcp_execute_write_locked")!.args;
    expect(e._arguments_hash).toBe(p._arguments_hash); expect(e._payload).toEqual(p._payload);
    expect(e._arguments_hash).toBe(await argumentsHash({ ...base, fichier_sha256: apercu.fichier_ref }));
    expect(b.uploads).toEqual([`${A}/mcp/${apercu.fichier_ref}.pdf`]); expect(temp.retirerTemp).toHaveBeenCalledTimes(1); expect(temp.retirerDocumentOrphelin).not.toHaveBeenCalled();
  });
  it("rattachement échoué après dépôt : erreur explicite, fichier conservé (aucun retrait)", async () => {
    const bytes = pdf(); const temp = { lireTemp: async () => ({ bytes, mime: "application/pdf" as const, source: null, nom: null }), deposerTemp: async () => "ref", retirerTemp: vi.fn(async () => {}), purgerTemp: async () => {}, retirerDocumentOrphelin: vi.fn(async () => true) };
    const b = ecritureDb({ execute: { document_id: D, piece_id: P1, usage: "plan", filename: "p.pdf", rattache: false, document_deja_present: false, erreur_rattachement: "Fichier conservé dans les documents du chantier ; rattachement à refaire : panne", statut: "executed" } });
    const r = await runFabricationPlan(b.context, { affaire_id: A, piece_id: P1, usage: "plan", nom_fichier: "p.pdf", fichier_ref: "a".repeat(64), confirmation_id: C }, { temp });
    expect("isError" in r && r.isError).toBe(true); expect(lu(r)).toMatchObject({ document_id: D, error: expect.stringMatching(/conservé dans les documents du chantier/) });
    expect(temp.retirerDocumentOrphelin).not.toHaveBeenCalled();
  });
  it("refus : pièce d'un autre chantier, droit fabrication, fichier tronqué — tous journalisés avec leur cause, sans contenu", async () => {
    const a = ecritureDb({ piece: false });
    const r1 = await runFabricationPlan(a.context, { affaire_id: A, piece_id: P2, usage: "plan", document_id: D }, { temp: null });
    expect(lu(r1)).toMatchObject({ statut: "refused", error: "Pièce absente de ce chantier ou supprimée" });
    expect(a.audits[0]).toMatchObject({ tool: "fabrication_plan_rattacher", statut: "refused", arguments: { etape: "lecture de la pièce" } });
    const b = ecritureDb({ droit: { data: null, error: { code: "42501", message: "refus" } } });
    expect(lu(await runFabricationPlan(b.context, { affaire_id: A, piece_id: null, usage: "plan", document_id: D }, { temp: null })).error).toMatch(/modification refusée/);
    expect(b.appels.some(x => x.nom === "mcp_write_preview")).toBe(false);
    const c = ecritureDb(); const coupe = b64(pdf()).slice(0, 200);
    const r3 = await runFabricationPlan(c.context, { affaire_id: A, piece_id: null, usage: "plan", base64: coupe, nom_fichier: "p.pdf" }, { temp: null });
    expect(lu(r3).error).toMatch(/incomplet|tronqué|Base64/i); expect(JSON.stringify(c.audits)).not.toContain(coupe.slice(0, 80));
    const d = ecritureDb(); d.context.canWrite = false;
    expect(lu(await runFabricationPlan(d.context, { affaire_id: A, piece_id: null, usage: "plan", document_id: D }, { temp: null })).error).toMatch(/périmètre global/);
    expect(d.appels).toHaveLength(0);
  });
});

describe("fabrication_piece_modifier : règles pures", () => {
  const p = (extra: Record<string, unknown> = {}) => ({ id: P1, code: "02A", nom: "Totem fictif", quantite: 2, dimensions: "1000 × 500", finition: null, emplacement: "Travée 3", note_atelier: null, est_groupe: false, groupe_id: null, devis_ligne_id: null, version_liste: 4, ...extra });
  const m = (metier_id: number, statut: string, actif = true) => ({ metier_id, statut, actif, ordre: metier_id });
  it("schéma : cinq champs seulement, au moins un, métiers d'atelier sans doublon", () => {
    const s = z.object(fabricationPieceSchema);
    const base = { affaire_id: A, piece_id: P1 };
    expect(s.safeParse({ ...base, valeurs: { finition: "Laque noire" } }).success).toBe(true);
    expect(s.safeParse({ ...base, valeurs: { note_atelier: null }, metiers: [1, 3, 9] }).success).toBe(true);
    expect(s.safeParse({ ...base, valeurs: {} }).success).toBe(false);
    expect(s.safeParse({ ...base }).success).toBe(false);
    for (const interdit of [{ nom: "Autre" }, { code: "X" }, { lien_3d: "https://exemple.test/x" }, { quantite: 0 }, { quantite: "2" }, { finition: "x", prix: 1 }])
      expect(s.safeParse({ ...base, valeurs: interdit }).success).toBe(false);
    expect(s.safeParse({ ...base, valeurs: { finition: "x" }, metiers: [6] }).success).toBe(false);
    expect(s.safeParse({ ...base, valeurs: { finition: "x" }, metiers: [1, 1] }).success).toBe(false);
    expect(s.safeParse({ ...base, valeurs: { finition: "x" }, version_liste: 4 }).success).toBe(true); // clé inconnue retirée par z.object ; le serveur ferme le schéma
  });
  it("aperçu : avant → après pour chaque champ envoyé, et seulement ceux-là", () => {
    const v = apercuPieceMcp(p(), [], { finition: "Laque noire", emplacement: "Travée 3", quantite: 3 }, undefined);
    expect(v.modifications).toEqual([
      { champ: "quantite", avant: 2, apres: 3, inchange: false },
      { champ: "finition", avant: null, apres: "Laque noire", inchange: false },
      { champ: "emplacement", avant: "Travée 3", apres: "Travée 3", inchange: true }]);
    expect(v.metiers).toBeNull(); expect(v.groupe).toBeNull(); expect(v.aucunChangement).toBe(false);
    expect(apercuPieceMcp(p(), [], { emplacement: "Travée 3" }, undefined).aucunChangement).toBe(true);
  });
  it("métiers : ajoutés et retirés nommés ; retrait d'un métier terminé refusé comme au bureau", () => {
    const v = apercuPieceMcp(p(), [m(1, "a_faire"), m(3, "a_faire"), m(5, "a_faire", false)], { finition: "x" }, [1, 9]);
    expect(v.metiers).toMatchObject({ ajoutes: ["Impression UV"], retires: ["Peinture"], avant: [{ metier_id: 1 }, { metier_id: 3 }], apres: [{ metier_id: 1 }, { metier_id: 9 }] });
    expect(() => apercuPieceMcp(p(), [m(1, "termine"), m(3, "a_faire")], { finition: "x" }, [3])).toThrow(/déjà terminé.*Menuiserie/);
    expect(apercuPieceMcp(p(), [m(1, "termine"), m(3, "a_faire")], { finition: "x" }, [1]).metiers?.retires).toEqual(["Peinture"]);
    expect(apercuPieceMcp(p(), [m(1, "a_faire")], { finition: null }, [1]).aucunChangement).toBe(true);
  });
  it("groupe signalé ; quantité liée au devis ou aux repères et métiers d'un groupe refusés", () => {
    expect(apercuPieceMcp(p({ est_groupe: true }), [], { finition: "x" }, undefined).groupe).toMatch(/groupe/);
    for (const lie of [{ devis_ligne_id: D }, { est_groupe: true }, { groupe_id: G }])
      expect(() => apercuPieceMcp(p(lie), [], { quantite: 5 }, undefined)).toThrow(/Quantité liée/);
    expect(() => apercuPieceMcp(p({ est_groupe: true }), [], { finition: "x" }, [1])).toThrow(/repères, pas le groupe/);
  });
  it("serveur : outil déclaré, décrit en une phrase dans les instructions, jamais en autonomie", () => {
    const text = JSON.stringify(server);
    expect(text).toContain("fabrication_piece_modifier");
    expect(String((server as any).instructions ?? text)).toMatch(/fabrication_piece_modifier[^.]*jamais en autonomie/);
  });
});

function pieceDb(o: { piece?: any; etats?: any[]; droit?: any; execute?: any; conf?: any } = {}) {
  const appels: { nom: string; args: any }[] = []; const audits: any[] = [];
  const lue = { id: P1, code: "02A", nom: "Totem fictif", quantite: 2, dimensions: null, finition: null, emplacement: null, note_atelier: null, est_groupe: false, groupe_id: null, devis_ligne_id: null, version_liste: 4 };
  const table = (t: string) => { const q: any = {}; for (const k of ["select", "is"]) q[k] = () => q;
    q.eq = () => t === "fabrication_piece_metiers" ? Object.assign(Promise.resolve({ data: o.etats ?? [], error: null }), q) : q;
    q.maybeSingle = async () => t === "affaires" ? { data: { id: A, numero: "6094", nom: "Cyclo fictif", updated_at: "2026-12-04T10:00:00Z" }, error: null }
      : t === "mcp_write_confirmations" ? { data: o.conf ?? null, error: null }
      : { data: o.piece === null ? null : { ...lue, ...(o.piece ?? {}) }, error: null };
    q.insert = async (row: any) => { audits.push(row); return { error: null }; };
    return q; };
  const db = { from: vi.fn(table), rpc: vi.fn(async (nom: string, args: any) => { appels.push({ nom, args });
    if (nom === "mcp_fabrication_apercu_assert") return o.droit ?? { data: null, error: null };
    if (nom === "mcp_write_preview") return { data: { confirmation_id: C, expires_at: "2026-12-04T10:10:00Z" }, error: null };
    if (nom === "mcp_execute_write_locked") return { data: o.execute ?? { piece_id: P1, code: "02A", nom: "Totem fictif", version_liste: 5, champs_modifies: ["finition"], statut: "executed" }, error: null };
    return { data: "section.affaires", error: null }; }) };
  const context: any = { db, userId: "u", clientId: "c", canWrite: true, caps: new Set(["api.mcp.write", "section.affaires"]), writeScopes: new Set(["section.affaires"]) };
  return { context, appels, audits };
}
describe("fabrication_piece_modifier : aperçu puis confirmation", () => {
  const args = { affaire_id: A, piece_id: P1, valeurs: { finition: "Laque noire" } };
  it("aperçu sans écriture, puis confirmation avec le même hash, la même charge et la version relevée", async () => {
    const b = pieceDb();
    const apercu = lu(await runFabricationPiece(b.context, args));
    expect(apercu).toMatchObject({ statut: "preview", confirmation_id: C, piece: { id: P1, code: "02A", nom: "Totem fictif", est_groupe: false },
      modifications: [{ champ: "finition", avant: null, apres: "Laque noire" }], metiers: null });
    expect(apercu.consigne).toMatch(/accord explicite/);
    expect(b.appels.some(a => a.nom === "mcp_execute_write_locked")).toBe(false);
    const p = b.appels.find(a => a.nom === "mcp_write_preview")!.args;
    expect(p).toMatchObject({ _tool: "fabrication_piece_modifier", _affaire_id: A, _snapshot: "2026-12-04T10:00:00Z", _diff: { finition: true },
      _payload: { piece_id: P1, version_liste: 4, valeurs: { finition: "Laque noire" } } });
    expect("metiers" in p._payload).toBe(false);
    const fin = await runFabricationPiece(b.context, { ...args, confirmation_id: C });
    expect(lu(fin)).toMatchObject({ piece_id: P1, version_liste: 5, statut: "executed" }); expect("isError" in fin).toBe(false);
    const e = b.appels.find(a => a.nom === "mcp_execute_write_locked")!.args;
    expect(e._arguments_hash).toBe(p._arguments_hash); expect(e._payload).toEqual(p._payload); expect(e._confirmation_id).toBe(C);
    expect(b.appels.filter(a => a.nom === "mcp_assert_write").every(a => a.args._tool === "fabrication_piece_modifier")).toBe(true);
    expect(JSON.stringify(b.appels.map(a => a.args._diff))).not.toContain("Laque");
  });
  it("métiers fournis : transmis triés, ordre des métiers sans effet sur le hash", async () => {
    const etats = [{ metier_id: 1, statut: "a_faire", actif: true, ordre: 1 }];
    const a = pieceDb({ etats }), b = pieceDb({ etats });
    const v = lu(await runFabricationPiece(a.context, { ...args, metiers: [3, 1] }));
    expect(v.metiers).toMatchObject({ ajoutes: ["Peinture"], retires: [] });
    await runFabricationPiece(b.context, { ...args, metiers: [1, 3] });
    const pa = a.appels.find(x => x.nom === "mcp_write_preview")!.args, pb = b.appels.find(x => x.nom === "mcp_write_preview")!.args;
    expect(pa._payload.metiers).toEqual([1, 3]); expect(pa._arguments_hash).toBe(pb._arguments_hash); expect(pa._diff).toEqual({ finition: true, metiers: true });
  });
  it("pièce modifiée depuis l'aperçu : confirmation refusée avec la demande d'un nouvel aperçu", async () => {
    const hash = await argumentsHash(args);
    const b = pieceDb({ piece: { version_liste: 5 }, conf: { arguments_hash: hash, executed_at: null, result: null }, execute: { error: "Confirmation invalide ou arguments modifiés", statut: "refused" } });
    const r = await runFabricationPiece(b.context, { ...args, confirmation_id: C });
    expect("isError" in r && r.isError).toBe(true); expect(lu(r).error).toMatch(/a changé depuis l'aperçu.*nouvel aperçu/);
    const c = pieceDb({ conf: { arguments_hash: hash, executed_at: null, result: null }, execute: { error: "Pièce modifiée depuis l'aperçu : demander un nouvel aperçu", statut: "refused" } });
    expect(lu(await runFabricationPiece(c.context, { ...args, confirmation_id: C })).error).toMatch(/nouvel aperçu/);
    // arguments réellement différents : le message de la base est conservé
    const d = pieceDb({ conf: { arguments_hash: "autre", executed_at: null, result: null }, execute: { error: "Confirmation invalide ou arguments modifiés", statut: "refused" } });
    expect(lu(await runFabricationPiece(d.context, { ...args, confirmation_id: C })).error).toBe("Confirmation invalide ou arguments modifiés");
  });
  it("confirmation rejouée : même réponse, aucune nouvelle écriture", async () => {
    const b = pieceDb({ piece: { finition: "Laque noire", version_liste: 5 }, conf: { arguments_hash: await argumentsHash(args), executed_at: "2026-12-04T10:02:00Z", result: { piece_id: P1, version_liste: 5 } } });
    const r = await runFabricationPiece(b.context, { ...args, confirmation_id: C });
    expect(lu(r)).toMatchObject({ piece_id: P1, statut: "executed", idempotent: true });
    expect(b.appels.some(a => a.nom === "mcp_execute_write_locked" || a.nom === "mcp_write_preview")).toBe(false);
  });
  it("refus journalisés : pièce d'un autre chantier, droit refusé, métier terminé retiré, rien à changer, périmètre", async () => {
    const a = pieceDb({ piece: null });
    const r1 = await runFabricationPiece(a.context, args);
    expect("isError" in r1 && r1.isError).toBe(true); expect(lu(r1).error).toMatch(/absente de ce chantier/);
    expect(a.audits[0]).toMatchObject({ tool: "fabrication_piece_modifier", statut: "refused", arguments: { etape: "lecture de la pièce" } });
    expect(a.appels.some(x => x.nom === "mcp_write_preview")).toBe(false);
    const b = pieceDb({ droit: { data: null, error: { code: "42501", message: "x" } } });
    expect(lu(await runFabricationPiece(b.context, args)).error).toMatch(/modification refusée/);
    const c = pieceDb({ etats: [{ metier_id: 1, statut: "termine", actif: true, ordre: 1 }] });
    expect(lu(await runFabricationPiece(c.context, { ...args, metiers: [3] })).error).toMatch(/déjà terminé/);
    expect(c.audits[0]).toMatchObject({ arguments: { etape: "contrôle de la modification" } });
    const d = pieceDb({ piece: { finition: "Laque noire" } });
    expect(lu(await runFabricationPiece(d.context, args)).error).toMatch(/Aucune différence/);
    const e = pieceDb(); e.context.writeScopes = new Set();
    expect(lu(await runFabricationPiece(e.context, args)).error).toMatch(/périmètre global/);
    expect(JSON.stringify([a.audits, c.audits, d.audits])).not.toContain("Laque");
  });
});
