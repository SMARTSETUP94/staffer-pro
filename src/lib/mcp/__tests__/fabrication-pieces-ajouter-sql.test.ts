import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { FIXTURE_SQL, SEED_SQL, ACTEUR, AFFAIRE } from "@/lib/fabrication/__tests__/fixture";

// Proposition exacte docs/propositions/mcp-fabrication-pieces-ajouter-a-approuver.sql sur PostgreSQL jetable (en mémoire), données fictives ;
// chaque essai est annulé. Les trois fonctions redéfinies partent de leur définition lue en base le 25/12/2026, ce que vérifie la garde MD5.
let db: PGlite;
const PROPOSITION = readFileSync("docs/propositions/mcp-fabrication-pieces-ajouter-a-approuver.sql", "utf8");
const OUTIL = "fabrication_pieces_ajouter";
const AUTRE = "00000000-0000-0000-0000-000000000011", OPP = "00000000-0000-0000-0000-000000000012";
const COM = "00000000-0000-0000-0000-000000000002", INCONNU = "00000000-0000-0000-0000-00000000dead";
const MD5 = { "mcp_fabrication_ouvert(text)": "c2e5386e321f2ebe5e3af0b4177fc619", "mcp_assert_write(text)": "d7110bd0cf73e77075ac3eecf5bf4543", "mcp_dispatch_write(text,jsonb,uuid,uuid)": "8474b56d4e924f70c0d8118419350442" };
const REDEFINIES = Object.keys(MD5);
const avant: { md5: Record<string, string>; acl: Record<string, string>; garde: string; creeeMalgreGarde: number } = { md5: {}, acl: {}, garde: "", creeeMalgreGarde: -1 };
async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  const row = rows[0]; if (!row) throw new Error("Résultat absent"); return row.result;
}
const jeton = (sub: string, client?: string) => db.exec(`SELECT set_config('request.jwt.claim.sub','${sub}',false); SELECT set_config('request.jwt.claims','${JSON.stringify({ role: "authenticated", ...(client ? { client_id: client } : {}) })}',false);`);
const bureau = () => jeton(ACTEUR);
const claude = () => jeton(ACTEUR, "claude");
const empreinte = (affaire = AFFAIRE) => value<string>("SELECT mcp_fabrication_liste_empreinte($1) result", [affaire]);
const actives = (affaire = AFFAIRE) => value<number>("SELECT count(*)::int result FROM fabrication_pieces WHERE affaire_id=$1 AND supprime_le IS NULL", [affaire]);
const acl = (f: string) => value<string>(`SELECT proowner::regrole::text||' '||coalesce(proacl::text,'') result FROM pg_proc WHERE oid='public.${f}'::regprocedure`);
type Opts = { affaire?: string; acteur?: string; contexte?: string | null; outil?: string };
/** Comme mcp_execute_write_locked : ouvre le contexte de confirmation, appelle la répartition, referme le contexte. Un refus annule tout l'essai. */
async function ajouter(p: Record<string, unknown>, o: Opts = {}) {
  const acteur = o.acteur ?? ACTEUR;
  await db.exec("SAVEPOINT essai");
  try {
    await jeton(acteur, "claude");
    if (o.contexte !== null) await db.query("INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),$1,$2,'claude')", [o.contexte ?? OUTIL, acteur]);
    const r = await value<Record<string, any>>("SELECT mcp_dispatch_write($1,$2::jsonb,$3,NULL) result", [o.outil ?? OUTIL, JSON.stringify(p), o.affaire ?? AFFAIRE]);
    await db.exec("DELETE FROM mcp_write_dispatch_context WHERE txid=txid_current()");
    await db.exec("RELEASE SAVEPOINT essai");
    return { ok: true as const, r };
  } catch (e) {
    await db.exec("ROLLBACK TO SAVEPOINT essai; RELEASE SAVEPOINT essai; RESET ROLE");
    return { ok: false as const, message: String((e as Error).message) };
  }
}
const refus = async (p: Record<string, unknown>, o: Opts = {}) => { const r = await ajouter(p, o); return r.ok ? null : r.message; };
const ligne = (nom: string, extra: Record<string, unknown> = {}) => ({ nom, metiers: [1], ...extra });

beforeAll(async () => {
  db = new PGlite(); await db.exec(FIXTURE_SQL);
  await db.exec(`CREATE SCHEMA realtime; CREATE TABLE realtime.test_events(topic text,event text,payload jsonb,private boolean);
  CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS $$INSERT INTO realtime.test_events VALUES(topic,event,payload,private)$$;`);
  for (const f of ["docs/propositions/fabrication-etape-1-v2.sql", "docs/propositions/fabrication-etape-2.sql", "src/lib/mcp/__tests__/sql/banc-fabrication.sql"]) await db.exec(readFileSync(f, "utf8"));
  await db.exec(SEED_SQL);
  await db.exec("ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'logistique'"); // rôle cité par la définition actuelle de mcp_assert_write
  await db.exec(readFileSync("docs/propositions/mcp-fabrication-a-approuver.sql", "utf8"));
  await db.exec(readFileSync("docs/propositions/mcp-fabrication-piece-modifier-a-approuver.sql", "utf8"));
  // État de départ : les trois fonctions telles qu'elles sont en base (après les migrations 0185 et 0189), droits compris.
  await db.exec(readFileSync("src/lib/mcp/__tests__/sql/reference-avant-pieces-ajouter.sql", "utf8"));
  await db.exec(`REVOKE ALL ON FUNCTION public.mcp_fabrication_ouvert(text) FROM PUBLIC, anon, authenticated;
   REVOKE ALL ON FUNCTION public.mcp_assert_write(text) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.mcp_assert_write(text) TO authenticated, service_role;
   REVOKE ALL ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) TO service_role;`);
  for (const f of REDEFINIES) { avant.md5[f] = await value<string>(`SELECT md5(pg_get_functiondef('public.${f}'::regprocedure)) result`); avant.acl[f] = await acl(f); }
  // Garde : une des trois fonctions modifiée → la proposition s'arrête avant toute création.
  await db.exec("BEGIN");
  await db.exec(readFileSync("src/lib/mcp/__tests__/sql/reference-avant-pieces-ajouter.sql", "utf8").replace("AND c.revoked_at IS NULL)", "AND c.revoked_at IS NULL )"));
  try { await db.exec(PROPOSITION); } catch (e) { avant.garde = String((e as Error).message); }
  await db.exec("ROLLBACK");
  avant.creeeMalgreGarde = await value<number>("SELECT count(*)::int result FROM pg_proc WHERE proname IN ('mcp_fabrication_liste_empreinte','mcp_fabrication_pieces_ajouter')");
  await db.exec(PROPOSITION);
  await db.exec(`UPDATE affaires SET phase='signe' WHERE id='${AFFAIRE}';
   INSERT INTO affaires(id,numero,nom,phase) VALUES ('${AUTRE}','TEST-001','Autre chantier fictif','signe'),('${OPP}','TEST-002','Opportunité fictive','opportunite');
   INSERT INTO user_roles VALUES ('${COM}','commercial');
   INSERT INTO mcp_connections VALUES ('${ACTEUR}','claude',NULL),('${COM}','claude',NULL);`);
}, 30000);
beforeEach(async () => {
  await db.exec("BEGIN"); await bureau();
  await db.query("SELECT fabrication_liste_ajouter($1,$2::jsonb)", [AFFAIRE, JSON.stringify([{ nom: "Totem fictif", code: "T1", metiers: [1, 3] }])]);
});
afterEach(async () => { await db.exec("ROLLBACK"); });
afterAll(async () => { await db.close(); });

describe("Migration : garde MD5 et droits", () => {
  it("le banc part exactement des définitions de référence, et la garde arrête tout si l'une a changé", () => {
    for (const f of REDEFINIES) expect(avant.md5[f]).toBe(MD5[f as keyof typeof MD5]);
    expect(avant.garde).toMatch(/mcp_fabrication_ouvert a changé depuis la lecture de référence : migration arrêtée/);
    expect(avant.creeeMalgreGarde).toBe(0);
  });
  it("rejouée sur une base déjà migrée : arrêtée par la garde", async () => {
    await db.exec("SAVEPOINT rejeu");
    let message = ""; try { await db.exec(PROPOSITION); } catch (e) { message = String((e as Error).message); }
    await db.exec("ROLLBACK TO SAVEPOINT rejeu; RELEASE SAVEPOINT rejeu");
    expect(message).toMatch(/a changé depuis la lecture de référence/);
  });
  it("deux fonctions nouvelles : droits exacts, sans élévation de privilèges", async () => {
    for (const f of ["mcp_fabrication_liste_empreinte(uuid)", "mcp_fabrication_pieces_ajouter(uuid,jsonb)"]) {
      const d = await value<Record<string, unknown>>(`SELECT jsonb_build_object('anon',has_function_privilege('anon','public.${f}','EXECUTE'),
        'authenticated',has_function_privilege('authenticated','public.${f}','EXECUTE'),'service_role',has_function_privilege('service_role','public.${f}','EXECUTE'),
        'public',EXISTS(SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee=0),'definer',p.prosecdef,'config',p.proconfig) result
        FROM pg_proc p WHERE p.oid='public.${f}'::regprocedure`);
      expect(d).toEqual({ anon: false, authenticated: true, service_role: true, public: false, definer: false, config: ["search_path=public"] });
    }
  });
  it("trois fonctions redéfinies : propriétaire et droits d'exécution conservés, une seule ligne ajoutée chacune", async () => {
    for (const f of REDEFINIES) {
      expect(await acl(f)).toBe(avant.acl[f]);
      expect(await value<string>(`SELECT md5(pg_get_functiondef('public.${f}'::regprocedure)) result`)).not.toBe(avant.md5[f]);
    }
    expect(await acl("mcp_dispatch_write(text,jsonb,uuid,uuid)")).toMatch(/^mcp_business_rls /);
    expect(await value<boolean>(`SELECT has_function_privilege('authenticated','mcp_fabrication_ouvert(text)','EXECUTE')
      OR has_function_privilege('authenticated','mcp_dispatch_write(text,jsonb,uuid,uuid)','EXECUTE')
      OR has_function_privilege('anon','mcp_assert_write(text)','EXECUTE') result`)).toBe(false);
  });
  it("mcp_assert_write connaît le nouvel outil et garde tous les autres", async () => {
    await claude();
    const cap = (t: string) => value<string>("SELECT mcp_assert_write($1) result", [t]);
    expect(await cap(OUTIL)).toBe("section.affaires");
    expect(await cap("fabrication_piece_modifier")).toBe("section.affaires");
    expect(await cap("fabrication_plan_rattacher")).toBe("section.affaires");
    expect(await cap("creer_etape_logistique")).toBe("logistique.etape.edit");
    expect(await cap("affecter_personne_etape")).toBe("logistique.etape.edit");
    expect(await cap("devis_remplir")).toBe("devis.rediger");
    await db.exec("SAVEPOINT s"); await expect(cap("outil_inconnu")).rejects.toThrow(/Outil ou droit métier refusé/); await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s");
  });
});

describe("fabrication_pieces_ajouter : écriture confirmée, même fonction que le bureau", () => {
  it("création : identifiants dans l'ordre des lignes, mêmes effets que « Coller une liste »", async () => {
    const e = await empreinte(), n = await actives();
    await claude();
    const signaux = () => value<number>("SELECT count(*)::int result FROM realtime.test_events WHERE topic LIKE 'fabrication:metier:%'");
    const s0 = await signaux();
    const out = await ajouter({ empreinte: e, lignes: [
      ligne("Zèbre fictif", { code: "Z9", quantite: 3, dimensions: "1000 × 500", finition: "Laque fictive", emplacement: "Travée 2", note_atelier: "Chant visible", metiers: [1, 3] }),
      ligne("Arche fictive", { metiers: [2] }), ligne("Marche fictive", { quantite: 2.5, metiers: [9, 5] })] });
    if (!out.ok) throw new Error(out.message);
    expect(out.r).toMatchObject({ nombre: 3, affaire_id: AFFAIRE });
    expect(out.r.pieces.map((p: any) => [p.nom, p.code, Number(p.quantite)])).toEqual([["Zèbre fictif", "Z9", 3], ["Arche fictive", null, 1], ["Marche fictive", null, 2.5]]);
    expect(Object.keys(out.r.pieces[0]).sort()).toEqual(["code", "nom", "piece_id", "quantite"]);
    const ids = out.r.pieces.map((p: any) => p.piece_id) as string[];
    expect(await actives()).toBe(n + 3);
    expect(await value<any>("SELECT jsonb_build_object('d',dimensions,'f',finition,'e',emplacement,'n',note_atelier,'par',cree_par,'ligne',devis_ligne_id,'groupe',groupe_id,'est_groupe',est_groupe,'lien',lien_3d) result FROM fabrication_pieces WHERE id=$1", [ids[0]]))
      .toEqual({ d: "1000 × 500", f: "Laque fictive", e: "Travée 2", n: "Chant visible", par: ACTEUR, ligne: null, groupe: null, est_groupe: false, lien: null });
    expect(await value<number[]>("SELECT array_agg(metier_id ORDER BY metier_id) result FROM fabrication_piece_metiers WHERE piece_id=$1 AND actif", [ids[2]])).toEqual([5, 9]);
    expect(await value<number>("SELECT count(*)::int result FROM fabrication_journal WHERE piece_id=ANY($1::uuid[]) AND evenement='cree' AND acteur_id=$2", [ids, ACTEUR])).toBe(3);
    expect(await signaux()).toBeGreaterThan(s0);
    // Rejouer la même charge : la liste n'est plus celle de l'aperçu, rien n'est créé deux fois.
    expect(await refus({ empreinte: e, lignes: [ligne("Zèbre fictif bis")] })).toMatch(/liste des pièces a changé depuis l'aperçu/);
    expect(await actives()).toBe(n + 3);
  });
  it("appel direct hors confirmation : refusé pour le bureau comme pour le connecteur, rien n'est créé", async () => {
    const n = await actives(), p = JSON.stringify({ empreinte: await empreinte(), lignes: [ligne("Pièce fictive")] });
    for (const qui of [bureau, claude]) {
      await qui(); await db.exec("SAVEPOINT s");
      await expect(db.query("SELECT mcp_fabrication_pieces_ajouter($1,$2::jsonb)", [AFFAIRE, p])).rejects.toThrow(/hors confirmation refusée/);
      await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s");
    }
    // Le connecteur ne peut pas non plus appeler la fonction du bureau, ni la répartition sans contexte.
    await claude(); await db.exec("SAVEPOINT s");
    await expect(db.query("SELECT fabrication_liste_ajouter($1,$2::jsonb)", [AFFAIRE, JSON.stringify([ligne("Pièce fictive")])])).rejects.toThrow(/accès refusé/);
    await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s");
    expect(await refus({ empreinte: await empreinte(), lignes: [ligne("Pièce fictive")] }, { contexte: null })).toMatch(/hors confirmation refusée/);
    expect(await actives()).toBe(n);
  });
  it("contexte de confirmation d'un autre outil ou d'un autre compte : refusé", async () => {
    const e = await empreinte(), n = await actives(), p = { empreinte: e, lignes: [ligne("Pièce fictive")] };
    expect(await refus(p, { contexte: "modifier_chantier" })).toMatch(/accès refusé/);
    expect(await refus(p, { contexte: "creer_etape_logistique" })).toMatch(/accès refusé/);
    // Répartition d'un autre outil de fabrication : la charge d'ajout n'y est pas acceptée.
    expect(await refus(p, { contexte: "fabrication_piece_modifier", outil: "fabrication_piece_modifier" })).toMatch(/Argument refusé/);
    await db.exec("SAVEPOINT s"); await claude();
    await db.query("INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),$1,$2,'claude')", [OUTIL, COM]);
    await expect(db.query("SELECT mcp_dispatch_write($1,$2::jsonb,$3,NULL)", [OUTIL, JSON.stringify(p), AFFAIRE])).rejects.toThrow(/accès refusé/);
    await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s; RESET ROLE");
    expect(await actives()).toBe(n);
  });
  it("commercial (lecture seule sur la fabrication), compte sans droit, connexion révoquée : refusés même en confirmation", async () => {
    const e = await empreinte(), n = await actives(), p = { empreinte: e, lignes: [ligne("Pièce fictive")] };
    await jeton(COM, "claude");
    expect(await value<boolean>("SELECT fabrication_droit($1,'lire') result", [AFFAIRE])).toBe(true);
    expect(await refus(p, { acteur: COM })).toMatch(/accès refusé/);
    await db.query("INSERT INTO mcp_connections VALUES ($1,'claude',NULL)", [INCONNU]);
    expect(await refus(p, { acteur: INCONNU })).toMatch(/accès refusé/);
    await db.exec("UPDATE mcp_connections SET revoked_at=now()");
    expect(await refus(p)).toMatch(/Écriture MCP refusée/);
    expect(await actives()).toBe(n);
  });
  it("chantier non signé ou archivé : refusés", async () => {
    const eo = await empreinte(OPP), ea = await empreinte(AUTRE);
    expect(await refus({ empreinte: eo, lignes: [ligne("Pièce fictive")] }, { affaire: OPP })).toMatch(/Chantier signé requis/);
    await db.query("UPDATE affaires SET archived_at=now() WHERE id=$1", [AUTRE]);
    expect(await refus({ empreinte: ea, lignes: [ligne("Pièce fictive")] }, { affaire: AUTRE })).toMatch(/archivé/);
    expect(await actives(OPP)).toBe(0); expect(await actives(AUTRE)).toBe(0);
  });
  it("liste changée depuis l'aperçu (pièce ajoutée ou supprimée au bureau) : refusée, rien n'est créé", async () => {
    const e = await empreinte();
    await bureau(); await db.query("SELECT fabrication_liste_ajouter($1,$2::jsonb)", [AFFAIRE, JSON.stringify([ligne("Ajout du bureau")])]);
    const n = await actives();
    expect(await refus({ empreinte: e, lignes: [ligne("Pièce fictive")] })).toMatch(/liste des pièces a changé depuis l'aperçu : demander un nouvel aperçu/);
    const e2 = await empreinte(); expect(e2).not.toBe(e);
    await db.query("UPDATE fabrication_pieces SET supprime_le=now() WHERE affaire_id=$1 AND nom='Ajout du bureau'", [AFFAIRE]);
    expect(await empreinte()).toBe(e);
    expect(await refus({ empreinte: e2, lignes: [ligne("Pièce fictive")] })).toMatch(/liste des pièces a changé/);
    expect(await refus({ lignes: [ligne("Pièce fictive")] })).toMatch(/liste des pièces a changé/);
    expect(await actives()).toBe(n - 1);
    expect(await empreinte(AUTRE)).toBe("d41d8cd98f00b204e9800998ecf8427e");
  });
  it("0 et 31 lignes refusées ; 30 acceptées", async () => {
    const e = await empreinte(), n = await actives();
    const lot = (k: number) => Array.from({ length: k }, (_, i) => ligne(`Pièce fictive ${i + 1}`));
    expect(await refus({ empreinte: e, lignes: [] })).toMatch(/De 1 à 30 pièces/);
    expect(await refus({ empreinte: e, lignes: lot(31) })).toMatch(/De 1 à 30 pièces/);
    expect(await refus({ empreinte: e })).toMatch(/Liste de pièces attendue/);
    expect(await refus({ empreinte: e, lignes: { nom: "x" } })).toMatch(/Liste de pièces attendue/);
    expect(await actives()).toBe(n);
    const out = await ajouter({ empreinte: e, lignes: lot(30) });
    expect(out.ok && out.r.nombre).toBe(30); expect(await actives()).toBe(n + 30);
  });
  it("heures, lien 3D, groupe, lien devis et arguments hors liste : refusés", async () => {
    const e = await empreinte(), n = await actives();
    for (const interdit of [{ heures: [{ metier_id: 1, heures_unite: 2 }] }, { lien_3d: "https://exemple.test/x" }, { groupe_id: AUTRE }, { est_groupe: true }, { devis_ligne_id: AUTRE }, { reperes: [] }, { prix: 1 }])
      expect(await refus({ empreinte: e, lignes: [ligne("Pièce fictive", interdit)] })).toMatch(/Champ refusé à la création par le connecteur/);
    expect(await refus({ empreinte: e, lignes: [ligne("Pièce fictive")], supprimer: true })).toMatch(/Argument refusé/);
    expect(await refus({ empreinte: e, lignes: ["Pièce fictive"] })).toMatch(/Ligne de pièce invalide/);
    expect(await actives()).toBe(n);
  });
  it("nom, quantité et métiers : contrôlés avant toute création", async () => {
    const e = await empreinte(), n = await actives();
    expect(await refus({ empreinte: e, lignes: [{ nom: "Sans métier" }] })).toMatch(/Au moins un métier par pièce/);
    expect(await refus({ empreinte: e, lignes: [{ nom: "Métiers vides", metiers: [] }] })).toMatch(/Au moins un métier par pièce/);
    expect(await refus({ empreinte: e, lignes: [ligne("Bonne pièce"), { nom: "Sans métier" }] })).toMatch(/Au moins un métier par pièce/);
    expect(await refus({ empreinte: e, lignes: [ligne("Métier inconnu", { metiers: [6] })] })).toMatch(/Métiers atelier attendus/);
    expect(await refus({ empreinte: e, lignes: [{ metiers: [1] }] })).toMatch(/Nom de pièce obligatoire/);
    expect(await refus({ empreinte: e, lignes: [ligne("   ")] })).toMatch(/Nom de pièce obligatoire/);
    for (const quantite of [0, -1, "3"]) expect(await refus({ empreinte: e, lignes: [ligne("Pièce fictive", { quantite })] })).toMatch(/Quantité/);
    expect(await actives()).toBe(n);
  });
  it("code en double (dans la liste ou déjà pris dans le chantier) : refusé sans création partielle", async () => {
    const e = await empreinte(), n = await actives();
    const journal = () => value<number>("SELECT count(*)::int result FROM fabrication_journal WHERE affaire_id=$1", [AFFAIRE]);
    const j = await journal();
    expect(await refus({ empreinte: e, lignes: [ligne("Première", { code: "A1" }), ligne("Deuxième"), ligne("Troisième", { code: "a1" })] })).not.toBeNull();
    expect(await refus({ empreinte: e, lignes: [ligne("Première"), ligne("Homonyme de code", { code: "t1" })] })).not.toBeNull();
    expect(await actives()).toBe(n); expect(await journal()).toBe(j);
    // Un homonyme de nom n'est pas bloquant.
    const out = await ajouter({ empreinte: e, lignes: [ligne("Totem fictif")] });
    expect(out.ok).toBe(true); expect(await actives()).toBe(n + 1);
  });
  it("les autres écritures de fabrication et le bureau fonctionnent comme avant", async () => {
    const piece = await value<string>("SELECT id result FROM fabrication_pieces WHERE affaire_id=$1 LIMIT 1", [AFFAIRE]);
    const version = await value<number>("SELECT version_liste result FROM fabrication_pieces WHERE id=$1", [piece]);
    const out = await ajouter({ piece_id: piece, version_liste: version, valeurs: { finition: "Laque fictive" } }, { contexte: "fabrication_piece_modifier", outil: "fabrication_piece_modifier" });
    expect(out.ok && out.r.champs_modifies).toEqual(["finition"]);
    await claude();
    for (const a of ["modifier", "heures", "affichage", "historique"]) expect(await value<boolean>("SELECT fabrication_droit($1,$2) result", [AFFAIRE, a])).toBe(false);
    await bureau();
    for (const a of ["lire", "modifier", "heures", "affichage", "historique"]) expect(await value<boolean>("SELECT fabrication_droit($1,$2) result", [AFFAIRE, a])).toBe(true);
    await db.query("SELECT fabrication_liste_ajouter($1,$2::jsonb)", [AFFAIRE, JSON.stringify([{ nom: "Collage du bureau", metiers: [], heures: [] }])]);
  });
});
