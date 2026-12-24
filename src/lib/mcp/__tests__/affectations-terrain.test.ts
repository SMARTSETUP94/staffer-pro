import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { TOOL_CAPS } from "../config";
import { affecterPersonneSchema, avertissementsJours, blocageRetrait, etatDesJours, joursEntre, lirePersonnesDisponibles, personnesDisponiblesSchema,
  resoudreJours, retirerPersonneSchema, runAffectationTerrain, terrainWriteEnabled, aujourdhuiParis } from "../affectations-terrain";
import server from "../index";

// Données fictives uniquement.
const E = "11111111-1111-4111-8111-111111111111", P = "22222222-2222-4222-8222-222222222222", A = "33333333-3333-4333-8333-333333333333";
const AUTRE = "44444444-4444-4444-8444-444444444444", C = "66666666-6666-4666-8666-666666666666", L1 = "77777777-7777-4777-8777-777777777771", L2 = "77777777-7777-4777-8777-777777777772";
const MAJ = "2026-12-20T09:00:00+00:00", SNAP = "2026-12-19T08:00:00+00:00";
const maintenant = () => new Date("2026-12-24T10:00:00Z"); // 24/12/2026 à Paris
const lu = (r: any) => JSON.parse(r.content[0].text);
const etape = { date_debut: "2026-12-22", date_fin: "2026-12-27" };

describe("planning terrain MCP : règles pures", () => {
  it("jours par défaut : tous les jours de l'étape à partir d'aujourd'hui, les jours passés écartés et signalés", () => {
    expect(resoudreJours(etape, undefined, "2026-12-24")).toEqual({ jours: ["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"], passes: ["2026-12-22", "2026-12-23"] });
    expect(resoudreJours({ date_debut: "2026-12-26", date_fin: null }, undefined, "2026-12-24")).toEqual({ jours: ["2026-12-26"], passes: [] });
  });
  it("jours demandés : hors étape ou passé refusé, triés et dédoublonnés", () => {
    expect(resoudreJours(etape, ["2026-12-26", "2026-12-24", "2026-12-26"], "2026-12-24").jours).toEqual(["2026-12-24", "2026-12-26"]);
    expect(() => resoudreJours(etape, ["2026-12-28"], "2026-12-24")).toThrow(/hors de l'étape.*28\/12\/2026/);
    expect(() => resoudreJours(etape, ["2026-12-23"], "2026-12-24")).toThrow(/déjà passé.*23\/12\/2026/);
    expect(() => resoudreJours({ date_debut: "2026-12-01", date_fin: "2026-12-10" }, undefined, "2026-12-24")).toThrow(/entièrement passée/);
    expect(() => resoudreJours({ date_debut: "2027-01-01", date_fin: "2027-02-15" }, undefined, "2026-12-24")).toThrow(/préciser « jours »/);
  });
  it("aujourd'hui est celui de Paris, pas celui du serveur", () => {
    expect(aujourdhuiParis(new Date("2026-12-23T23:30:00Z"))).toBe("2026-12-24");
    expect(joursEntre("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });
  it("avertissements : affaire du jour, indisponibilité sans motif, jours passés", () => {
    const a = avertissementsJours(["2026-12-24", "2026-12-25"], ["2026-12-23"], [{ date: "2026-12-24", numero: "6094" }], [{ date_debut: "2026-12-25", date_fin: "2026-12-26" }]);
    expect(a).toEqual(["24/12/2026 : déjà affecté(e) ailleurs (affaire 6094).", "25/12/2026 : indisponibilité validée.", "Jours déjà passés, non concernés : 23/12/2026."]);
  });
  it("retrait : seules les lignes saisies à la main, sans réponse de la personne ni heures", () => {
    const l = (extra: Record<string, unknown> = {}) => ({ id: L1, date: "2026-12-24", terrain: true, historique_terrain: false, source_terrain: "manuelle", statut_confirmation: "non_requise", confirmee_le: null, refusee_le: null, est_chef_jour: false, ...extra }) as any;
    expect(blocageRetrait(l(), new Set())).toBeNull();
    expect(blocageRetrait(l({ statut_confirmation: "en_attente" }), new Set())).toBeNull();
    expect(blocageRetrait(l({ source_terrain: "import" }), new Set())).toMatch(/importée/);
    expect(blocageRetrait(l({ source_terrain: null }), new Set())).toMatch(/importée/);
    expect(blocageRetrait(l({ statut_confirmation: "confirmee" }), new Set())).toMatch(/déjà répondu/);
    expect(blocageRetrait(l({ refusee_le: "2026-12-20T10:00:00Z" }), new Set())).toMatch(/déjà répondu/);
    expect(blocageRetrait(l(), new Set(["2026-12-24"]))).toMatch(/heures/);
    expect(blocageRetrait(l({ historique_terrain: true }), new Set())).toMatch(/hors planning terrain/);
    expect(blocageRetrait(l({ terrain: false }), new Set())).toMatch(/hors planning terrain/);
  });
  it("état par jour : libre, affecté (numéros d'affaire) ou indisponible, jamais de motif", () => {
    const j = etatDesJours(["2026-12-24", "2026-12-25", "2026-12-26"], [{ date: "2026-12-24", numero: "6094" }, { date: "2026-12-24", numero: "4130" }, { date: "2026-12-26", numero: "6094" }],
      [{ date_debut: "2026-12-26", date_fin: "2026-12-26", demi_journee: "AM", type: "arret_maladie", motif: "secret" } as any]);
    expect(j).toEqual([{ date: "2026-12-24", etat: "affecte", affaires: ["4130", "6094"] }, { date: "2026-12-25", etat: "libre" },
      { date: "2026-12-26", etat: "indisponible", demi_journee: "AM", affaires: ["6094"] }]);
    expect(JSON.stringify(j)).not.toMatch(/maladie|secret|motif|type/);
  });
  it("schémas : rôle équipier par défaut, 31 jours au plus, pas de doublon", () => {
    const s = z.object(affecterPersonneSchema);
    expect(s.parse({ etape_id: E, employe_id: P }).role).toBe("equipier");
    expect(s.safeParse({ etape_id: E, employe_id: P, role: "chef_equipe", jours: ["2026-12-24"] }).success).toBe(true);
    expect(s.safeParse({ etape_id: E, employe_id: P, role: "referent" }).success).toBe(false);
    expect(s.safeParse({ etape_id: E, employe_id: P, jours: ["2026-12-24", "2026-12-24"] }).success).toBe(false);
    expect(s.safeParse({ etape_id: E, employe_id: P, jours: joursEntre("2027-01-01", "2027-02-01") }).success).toBe(false);
    expect(s.safeParse({ etape_id: E, employe_id: P, jours: [] }).success).toBe(false);
    expect("role" in z.object(retirerPersonneSchema).parse({ etape_id: E, employe_id: P })).toBe(false);
    expect(z.object(personnesDisponiblesSchema).parse({ du: "2026-12-24", au: "2026-12-26" })).toMatchObject({ limit: 25, cursor: "0" });
  });
  it("visibilité : admin ou logistique seulement, avec l'écriture MCP et la logistique en périmètre global", () => {
    const c = (roles: string[], extra: Record<string, unknown> = {}) => ({ canWrite: true, caps: new Set(["api.mcp.write", "logistique.etape.edit"]), writeScopes: new Set(["logistique.etape.edit"]), roles: new Set(roles), ...extra }) as any;
    expect(terrainWriteEnabled(c(["admin"]))).toBe(true);
    expect(terrainWriteEnabled(c(["logistique"]))).toBe(true);
    expect(terrainWriteEnabled(c(["commercial"]))).toBe(false);
    expect(terrainWriteEnabled(c(["chef_chantier"]))).toBe(false);
    expect(terrainWriteEnabled(c(["admin"], { canWrite: false }))).toBe(false);
    expect(terrainWriteEnabled(c(["admin"], { writeScopes: new Set() }))).toBe(false);
    expect(terrainWriteEnabled(c(["admin"], { caps: new Set(["logistique.etape.edit"]) }))).toBe(false);
    expect(terrainWriteEnabled(c([], { roles: undefined }))).toBe(false);
  });
  it("connecteur : trois outils déclarés, lecture sous planning.view, consigne « jamais en autonomie »", () => {
    const text = JSON.stringify(server);
    for (const nom of ["personnes_disponibles", "affecter_personne_etape", "retirer_personne_etape"]) expect(text).toContain(nom);
    expect(TOOL_CAPS.personnes_disponibles).toBe("planning.view");
    expect(String((server as any).instructions ?? text)).toMatch(/affecter_personne_etape et retirer_personne_etape[^.]*jamais en autonomie/);
  });
});

/** Fausse base : chaque table renvoie ses lignes ; les sélections et filtres sont relevés. */
function fausseBase(tables: Record<string, unknown[] | { data: unknown; error: unknown }>, rpcs: Record<string, any> = {}) {
  const selections: Record<string, string> = {}, filtres: { table: string; op: string; args: unknown[] }[] = [], appels: { nom: string; args: any }[] = [], journal: any[] = [];
  const from = vi.fn((table: string) => {
    const q: any = {};
    for (const op of ["eq", "is", "in", "gte", "lte", "or", "order", "limit", "range"]) q[op] = (...args: unknown[]) => { filtres.push({ table, op, args }); return q; };
    q.select = (s: string) => { selections[table] = s; return q; };
    q.insert = async (row: unknown) => { journal.push(row); return { error: null }; };
    const res = () => { const t = tables[table]; return Array.isArray(t) ? { data: t, error: null } : t ?? { data: [], error: null }; };
    q.maybeSingle = async () => { const r = res(); return Array.isArray(r.data) ? { data: r.data[0] ?? null, error: r.error } : r; };
    q.then = (ok: any, ko: any) => Promise.resolve(res()).then(ok, ko);
    return q;
  });
  const rpc = vi.fn(async (nom: string, args: any) => { appels.push({ nom, args }); const r = rpcs[nom]; return typeof r === "function" ? r(args) : r ?? { data: null, error: null }; });
  return { db: { from, rpc }, selections, filtres, appels, journal };
}

describe("personnes_disponibles", () => {
  const tables = {
    employes: [{ id: P, prenom: "Alex", nom: "Fictif", metier_principal_id: 7 }, { id: AUTRE, prenom: "Sam", nom: "Inventé", metier_principal_id: null }],
    metiers: [{ id: 7, libelle: "Logistique" }],
    assignations: [{ id: L1, employe_id: P, date: "2026-12-24", affaires: { numero: "6094" } }],
    absences: [{ id: "a", employe_id: AUTRE, date_debut: "2026-12-25", date_fin: "2026-12-25", demi_journee: null }],
  };
  const ctx = (b: ReturnType<typeof fausseBase>) => ({ db: b.db, userId: "u", clientId: "c", caps: new Set(["planning.view"]) }) as any;
  it("salariés actifs seulement, champs explicites, un état par jour", async () => {
    const b = fausseBase(tables, { user_cap_scope: { data: "all", error: null } });
    const r = await lirePersonnesDisponibles(ctx(b), { du: "2026-12-24", au: "2026-12-25", limit: 25, cursor: "0", recherche: "fic%tif" });
    expect(b.selections["employes"]).toBe("id,prenom,nom,metier_principal_id");
    expect(b.selections["absences"]).toBe("id,employe_id,date_debut,date_fin,demi_journee");
    expect(b.filtres).toContainEqual({ table: "employes", op: "eq", args: ["actif", true] });
    expect(b.filtres).toContainEqual({ table: "absences", op: "eq", args: ["valide", true] });
    expect(b.filtres.find(f => f.table === "employes" && f.op === "or")?.args[0]).toBe("nom.ilike.%fic tif%,prenom.ilike.%fic tif%");
    expect(r.rows).toEqual([
      { id: P, prenom: "Alex", nom: "Fictif", metier_principal: "Logistique", jours: [{ date: "2026-12-24", etat: "affecte", affaires: ["6094"] }, { date: "2026-12-25", etat: "libre" }] },
      { id: AUTRE, prenom: "Sam", nom: "Inventé", metier_principal: null, jours: [{ date: "2026-12-24", etat: "libre" }, { date: "2026-12-25", etat: "indisponible" }] }]);
    expect(Object.values(b.selections).join(",")).not.toMatch(/taux|salaire|forfait|contrat|statut|email|telephone|mobile|adresse|motif|type|naissance/);
  });
  it("pagination par personne", async () => {
    const b = fausseBase(tables, { user_cap_scope: { data: "all", error: null } });
    const r = await lirePersonnesDisponibles(ctx(b), { du: "2026-12-24", au: "2026-12-24", limit: 1, cursor: "0" });
    expect(r.rows).toHaveLength(1); expect(r["next_cursor"]).toBe("1");
    expect(b.filtres).toContainEqual({ table: "employes", op: "range", args: [0, 1] });
  });
  it("période de plus de 31 jours ou accès non global : refus", async () => {
    const b = fausseBase(tables, { user_cap_scope: { data: "all", error: null } });
    await expect(lirePersonnesDisponibles(ctx(b), { du: "2026-12-01", au: "2027-01-01" })).rejects.toThrow(/31 jours/);
    await expect(lirePersonnesDisponibles(ctx(b), { du: "2026-12-02", au: "2026-12-01" })).rejects.toThrow(/Période invalide/);
    const limite = fausseBase(tables, { user_cap_scope: { data: "own", error: null } });
    await expect(lirePersonnesDisponibles(ctx(limite), { du: "2026-12-24", au: "2026-12-24" })).rejects.toThrow(/accès global/);
    expect(limite.selections["employes"]).toBeUndefined();
  });
});

describe("affecter_personne_etape / retirer_personne_etape : aperçu puis confirmation", () => {
  const ligne = (id: string, date: string, extra: Record<string, unknown> = {}) => ({ id, date, affaire_id: A, etape_logistique_id: E, terrain: true, historique_terrain: false, source_terrain: "manuelle",
    statut_confirmation: "non_requise", confirmee_le: null, refusee_le: null, est_chef_jour: false, role_terrain: "equipier", affaires: { numero: "6094" }, ...extra });
  function banc(opts: { lignes?: unknown[]; absences?: unknown[]; heures?: unknown[]; etape?: Record<string, unknown>; employe?: Record<string, unknown>; confirmation?: unknown; roles?: string[]; execute?: any } = {}) {
    const b = fausseBase({
      affaire_etapes_logistiques: [{ id: E, affaire_id: A, type: "montage", date_debut: "2026-12-22", date_fin: "2026-12-26", heure_debut: "08:00:00", heure_fin: "17:00:00", statut: "valide", updated_at: MAJ, ...opts.etape }],
      affaires: [{ id: A, numero: "6094", nom: "Chantier fictif", updated_at: SNAP }],
      employes: [{ id: P, prenom: "Alex", nom: "Fictif", actif: true, ...opts.employe }],
      assignations: opts.lignes ?? [], absences: opts.absences ?? [], heures_saisies: opts.heures ?? [],
      mcp_write_confirmations: opts.confirmation ? [opts.confirmation] : [],
    }, { mcp_assert_write: { data: "logistique.etape.edit", error: null }, mcp_preview_assert_affaire: { data: null, error: null },
      mcp_write_preview: { data: { confirmation_id: C, expires_at: "2026-12-24T10:10:00Z" }, error: null },
      mcp_execute_write_locked: opts.execute ?? { data: { statut: "executed", nb_crees: 2 }, error: null } });
    const context = { db: b.db, userId: "u", clientId: "c", canWrite: true, caps: new Set(["api.mcp.write", "logistique.etape.edit"]), writeScopes: new Set(["logistique.etape.edit"]), roles: new Set(opts.roles ?? ["admin"]) } as any;
    return { ...b, context };
  }
  const args = { etape_id: E, employe_id: P, role: "equipier" };

  it("affectation : aperçu sans écriture (jours à créer, avertissements), puis confirmation avec la même charge", async () => {
    const b = banc({ lignes: [ligne(L1, "2026-12-24"), ligne(L2, "2026-12-25", { etape_logistique_id: AUTRE, affaires: { numero: "4130" } })], absences: [{ id: "x", date_debut: "2026-12-26", date_fin: "2026-12-26" }] });
    const apercu = lu(await runAffectationTerrain(b.context, "affecter_personne_etape", args, maintenant));
    expect(apercu).toMatchObject({ statut: "preview", confirmation_id: C, action: "affecter", role: "equipier", affaire: { numero: "6094" }, personne: { id: P, nom: "Alex Fictif" },
      avant: { jours_deja_affectes: ["2026-12-24"] }, apres: { jours_a_creer: ["2026-12-25", "2026-12-26"], lignes_creees: 2 } });
    expect(apercu.avertissements).toEqual(["Déjà affecté(e) à cette étape : 24/12/2026. Rien ne sera créé ces jours-là (rôle inchangé).",
      "25/12/2026 : déjà affecté(e) ailleurs (affaire 4130).", "26/12/2026 : indisponibilité validée.", "Jours déjà passés, non concernés : 22/12/2026, 23/12/2026."]);
    expect(apercu.consigne).toMatch(/accord explicite/);
    expect(b.appels.some(a => a.nom === "mcp_execute_write_locked")).toBe(false);
    const p = b.appels.find(a => a.nom === "mcp_write_preview")!.args;
    expect(p).toMatchObject({ _tool: "affecter_personne_etape", _affaire_id: A, _etape_id: null, _snapshot: SNAP,
      _payload: { etape_id: E, etape_maj: MAJ, employe_id: P, jours: ["2026-12-24", "2026-12-25", "2026-12-26"], role: "equipier" } });
    expect(b.selections["absences"]).toBe("id,date_debut,date_fin");
    const fin = lu(await runAffectationTerrain(b.context, "affecter_personne_etape", { ...args, confirmation_id: C }, maintenant));
    expect(fin).toMatchObject({ statut: "executed", nb_crees: 2 });
    const x = b.appels.find(a => a.nom === "mcp_execute_write_locked")!.args;
    expect(x).toMatchObject({ _confirmation_id: C, _tool: "affecter_personne_etape", _arguments_hash: p._arguments_hash, _payload: p._payload });
  });
  it("déjà affectée tous les jours demandés : rien à créer, refus tracé", async () => {
    const b = banc({ lignes: [ligne(L1, "2026-12-24")] });
    const r = await runAffectationTerrain(b.context, "affecter_personne_etape", { ...args, jours: ["2026-12-24"] }, maintenant);
    expect((r as any).isError).toBe(true); expect(lu(r).error).toMatch(/déjà affecté\(e\) à cette étape.*rien à créer/);
    expect(b.appels.some(a => a.nom === "mcp_write_preview")).toBe(false);
    expect(b.journal[0]).toMatchObject({ tool: "affecter_personne_etape", statut: "refused" });
  });
  it.each([["personne inactive", { employe: { actif: false } }, /inactive/], ["étape annulée", { etape: { statut: "annule" } }, /annulée/],
    ["étape entièrement passée", { etape: { date_debut: "2026-12-01", date_fin: "2026-12-02" } }, /entièrement passée/]] as const)("affectation refusée : %s", async (_n, opts, attendu) => {
    const b = banc(opts as any);
    const r = await runAffectationTerrain(b.context, "affecter_personne_etape", args, maintenant);
    expect((r as any).isError).toBe(true); expect(lu(r).error).toMatch(attendu);
    expect(b.appels.some(a => a.nom.startsWith("mcp_write") || a.nom === "mcp_execute_write_locked")).toBe(false);
  });
  it("jour passé ou hors étape demandé : refus", async () => {
    const b = banc();
    expect(lu(await runAffectationTerrain(b.context, "affecter_personne_etape", { ...args, jours: ["2026-12-23"] }, maintenant)).error).toMatch(/déjà passé/);
    expect(lu(await runAffectationTerrain(b.context, "affecter_personne_etape", { ...args, jours: ["2026-12-27"] }, maintenant)).error).toMatch(/hors de l'étape/);
  });
  it.each([["commercial"], ["chef_chantier"]])("rôle %s sans rôle logistique : refusé avant toute lecture", async (role) => {
    const b = banc({ roles: [role] });
    const r = await runAffectationTerrain(b.context, "affecter_personne_etape", args, maintenant);
    expect(lu(r).error).toMatch(/rôle admin ou logistique/); expect(b.appels).toHaveLength(0);
  });
  it("droits retirés en base entre-temps : refus", async () => {
    const b = banc(); (b.db.rpc as any).mockImplementationOnce(async () => ({ data: null, error: { message: "Rôle admin ou logistique requis" } }));
    expect(lu(await runAffectationTerrain(b.context, "affecter_personne_etape", args, maintenant)).error).toMatch(/droits, rôle ou connexion/);
  });
  it("retrait : aperçu avec les lignes exactes, puis confirmation", async () => {
    const b = banc({ lignes: [ligne(L2, "2026-12-25", { est_chef_jour: true }), ligne(L1, "2026-12-24"), ligne("autre", "2026-12-24", { etape_logistique_id: AUTRE })] });
    const sans = { etape_id: E, employe_id: P };
    const apercu = lu(await runAffectationTerrain(b.context, "retirer_personne_etape", sans, maintenant));
    expect(apercu).toMatchObject({ statut: "preview", action: "retirer", avant: { jours_affectes: ["2026-12-24", "2026-12-25"] }, apres: { lignes_supprimees: 2 } });
    expect(apercu.avertissements).toEqual(["Aucune affectation sur cette étape : 26/12/2026. Rien à retirer ces jours-là.", "25/12/2026 : cette personne est référent du chantier ce jour-là.",
      "Jours déjà passés, non concernés : 22/12/2026, 23/12/2026.", "Le retrait supprime la ligne d'affectation, comme le bouton « Retirer » de l'écran Planning."]);
    const p = b.appels.find(a => a.nom === "mcp_write_preview")!.args;
    expect(p._payload).toEqual({ etape_id: E, etape_maj: MAJ, employe_id: P, jours: ["2026-12-24", "2026-12-25", "2026-12-26"], assignation_ids: [L1, L2] });
    await runAffectationTerrain(b.context, "retirer_personne_etape", { ...sans, confirmation_id: C }, maintenant);
    expect(b.appels.find(a => a.nom === "mcp_execute_write_locked")!.args._payload).toEqual(p._payload);
  });
  it.each([["importée", { lignes: [ligne(L1, "2026-12-24", { source_terrain: "import" })] }, /24\/12\/2026 : affectation importée/],
    ["confirmée par la personne", { lignes: [ligne(L1, "2026-12-24", { statut_confirmation: "confirmee" })] }, /déjà répondu/],
    ["heures saisies", { lignes: [ligne(L1, "2026-12-24")], heures: [{ id: "h", date: "2026-12-24" }] }, /heures sont saisies/],
    ["aucune ligne", { lignes: [] }, /rien à retirer/]] as const)("retrait refusé : %s", async (_n, opts, attendu) => {
    const b = banc(opts as any);
    const r = await runAffectationTerrain(b.context, "retirer_personne_etape", { etape_id: E, employe_id: P }, maintenant);
    expect((r as any).isError).toBe(true); expect(lu(r).error).toMatch(attendu);
    expect(b.appels.some(a => a.nom === "mcp_write_preview")).toBe(false);
  });
  it("confirmation déjà exécutée avec les mêmes arguments : même réponse, sans nouvelle écriture", async () => {
    const premier = banc();
    await runAffectationTerrain(premier.context, "affecter_personne_etape", args, maintenant);
    const hash = premier.appels.find(a => a.nom === "mcp_write_preview")!.args._arguments_hash;
    const b = banc({ lignes: [ligne(L1, "2026-12-24"), ligne(L2, "2026-12-25")], confirmation: { arguments_hash: hash, executed_at: "2026-12-24T10:01:00Z", result: { nb_crees: 3 } } });
    const r = lu(await runAffectationTerrain(b.context, "affecter_personne_etape", { ...args, confirmation_id: C }, maintenant));
    expect(r).toEqual({ nb_crees: 3, statut: "executed", idempotent: true });
    expect(b.appels.some(a => a.nom === "mcp_execute_write_locked")).toBe(false);
  });
  it("situation changée entre l'aperçu et la confirmation : message clair", async () => {
    const b = banc({ execute: { data: { error: "Étape modifiée depuis l'aperçu : demander un nouvel aperçu", statut: "refused" }, error: null } });
    const r = await runAffectationTerrain(b.context, "affecter_personne_etape", { ...args, confirmation_id: C }, maintenant);
    expect((r as any).isError).toBe(true); expect(lu(r).error).toMatch(/situation a changé depuis l'aperçu/);
  });
});
