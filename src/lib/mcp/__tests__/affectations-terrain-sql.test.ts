import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

// Proposition exacte docs/propositions/mcp-affectations-terrain-a-approuver.sql sur PostgreSQL jetable (en mémoire), données fictives ;
// chaque essai est annulé. Les deux fonctions redéfinies partent de leur définition actuelle (migration 0185), ce que vérifie la garde MD5.
let db: PGlite; let auj = ""; let jour: (n: number) => string;
const PROPOSITION = readFileSync("docs/propositions/mcp-affectations-terrain-a-approuver.sql", "utf8");
const ACTUEL = readFileSync("drizzle/migrations/0185_mcp_fabrication_piece_modifier.sql", "utf8");
const definition = (nom: string) => { const m = ACTUEL.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${nom}\\([\\s\\S]*?\\$function\\$;`)); if (!m) throw new Error(nom); return m[0]; };
const ADMIN = "00000000-0000-0000-0000-000000000001", LOG = "00000000-0000-0000-0000-000000000002", COM = "00000000-0000-0000-0000-000000000003", CHEF = "00000000-0000-0000-0000-000000000004";
const AFF = "00000000-0000-0000-0000-000000000010", AFF2 = "00000000-0000-0000-0000-000000000011";
const ETAPE = "00000000-0000-0000-0000-000000000020", ETAPE2 = "00000000-0000-0000-0000-000000000021", ETAPE_AUTRE_AFF = "00000000-0000-0000-0000-000000000022";
const EMP = "00000000-0000-0000-0000-000000000030", EMP2 = "00000000-0000-0000-0000-000000000031", INACTIF = "00000000-0000-0000-0000-000000000032";
const BANC = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE mcp_business_rls NOLOGIN; GRANT authenticated TO mcp_business_rls;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
CREATE TYPE public.app_role AS ENUM ('admin','chef_chantier','employe','commercial','logistique');
CREATE TABLE public.user_roles(user_id uuid, role public.app_role);
CREATE TABLE public.role_capabilities(role public.app_role, capability text, scope text DEFAULT 'all', granted boolean DEFAULT true);
CREATE TABLE public.drapeaux(cle text PRIMARY KEY, actif boolean);
CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=_user_id AND role=_role)$$;
CREATE FUNCTION public.user_has_cap(_cap text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$SELECT EXISTS(SELECT 1 FROM user_roles ur JOIN role_capabilities rc ON rc.role=ur.role WHERE ur.user_id=auth.uid() AND rc.capability=_cap AND rc.granted)$$;
CREATE FUNCTION public.user_cap_scope(_cap text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$SELECT COALESCE((SELECT CASE WHEN bool_or(rc.scope='all') THEN 'all' ELSE 'own' END FROM user_roles ur JOIN role_capabilities rc ON rc.role=ur.role WHERE ur.user_id=auth.uid() AND rc.capability=_cap AND rc.granted),'none')$$;
CREATE FUNCTION public.is_feature_flag_enabled(_flag_key text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$SELECT COALESCE((SELECT actif FROM drapeaux WHERE cle=_flag_key),false)$$;
CREATE TABLE public.mcp_connections(user_id uuid, client_id text, revoked_at timestamptz);
CREATE TABLE public.mcp_write_dispatch_context(txid bigint, tool text, user_id uuid, client_id text, created_at timestamptz DEFAULT now());
CREATE TABLE public.affaires(id uuid PRIMARY KEY, numero text, nom text, phase text DEFAULT 'signe', statut text DEFAULT 'en_cours', archived_at timestamptz, updated_at timestamptz DEFAULT now(), statut_opportunite text);
CREATE TABLE public.affaire_etapes_logistiques(id uuid PRIMARY KEY, affaire_id uuid, type text DEFAULT 'montage', date_debut date, date_fin date, heure_debut time, heure_fin time, statut text DEFAULT 'valide', updated_at timestamptz DEFAULT now());
CREATE TABLE public.employes(id uuid PRIMARY KEY, prenom text, nom text, actif boolean DEFAULT true);
CREATE TABLE public.assignations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid NOT NULL, devis_id uuid, employe_id uuid, dispos_intervenant_id uuid, date date NOT NULL, demi_journee text NOT NULL,
  heures numeric NOT NULL DEFAULT 4, heure_debut time, heure_fin time, created_by uuid, statut_confirmation text NOT NULL DEFAULT 'non_requise', confirmee_le timestamptz, refusee_le timestamptz,
  est_chef_jour boolean NOT NULL DEFAULT false, etape_logistique_id uuid, terrain boolean NOT NULL DEFAULT false, historique_terrain boolean NOT NULL DEFAULT false, source_terrain text, role_terrain text NOT NULL DEFAULT 'equipier');
CREATE TABLE public.heures_saisies(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), assignation_id uuid, employe_id uuid, affaire_id uuid, date date);
-- Définitions lues en base le 24/12/2026 : la garde du planning terrain et les politiques terrain de la table assignations.
CREATE FUNCTION public.planning_terrain_ecrire_autorise() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT auth.uid() IS NOT NULL AND (auth.jwt()->>'client_id') IS NULL AND (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'logistique')) $function$;
ALTER TABLE public.assignations ENABLE ROW LEVEL SECURITY;
CREATE POLICY lecture ON public.assignations FOR SELECT TO authenticated USING (true);
CREATE POLICY terrain_insert ON public.assignations FOR INSERT TO authenticated WITH CHECK (terrain AND planning_terrain_ecrire_autorise());
CREATE POLICY terrain_restrict_insert ON public.assignations AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((NOT terrain) OR planning_terrain_ecrire_autorise());
CREATE POLICY terrain_update ON public.assignations FOR UPDATE TO authenticated USING (terrain AND planning_terrain_ecrire_autorise()) WITH CHECK (terrain AND planning_terrain_ecrire_autorise());
CREATE POLICY terrain_restrict_update ON public.assignations AS RESTRICTIVE FOR UPDATE TO authenticated USING ((NOT terrain) OR planning_terrain_ecrire_autorise()) WITH CHECK ((NOT terrain) OR planning_terrain_ecrire_autorise());
CREATE POLICY assignations_delete_chef_admin ON public.assignations FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'chef_chantier'));
CREATE POLICY terrain_restrict_delete ON public.assignations AS RESTRICTIVE FOR DELETE TO authenticated USING ((NOT terrain) OR planning_terrain_ecrire_autorise());
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role; GRANT CREATE ON SCHEMA public TO mcp_business_rls;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
${definition("mcp_assert_write")}
${definition("mcp_dispatch_write")}
ALTER FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) OWNER TO mcp_business_rls;
REVOKE ALL ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) TO service_role;
INSERT INTO drapeaux VALUES ('mcp_v1',true),('mcp_v2_write',true);
INSERT INTO user_roles VALUES ('${ADMIN}','admin'),('${LOG}','logistique'),('${COM}','commercial'),('${CHEF}','chef_chantier');
INSERT INTO role_capabilities(role,capability) SELECT r::public.app_role, c FROM unnest(ARRAY['admin','logistique','commercial','chef_chantier']) r, unnest(ARRAY['api.mcp','api.mcp.write','logistique.etape.edit']) c;
INSERT INTO mcp_connections SELECT u::uuid,'claude',NULL FROM unnest(ARRAY['${ADMIN}','${LOG}','${COM}','${CHEF}']) u;
INSERT INTO affaires(id,numero,nom) VALUES ('${AFF}','TEST-1','Chantier fictif'),('${AFF2}','TEST-2','Autre chantier fictif');
INSERT INTO employes VALUES ('${EMP}','Alex','Fictif',true),('${EMP2}','Sam','Inventé',true),('${INACTIF}','Ancien','Fictif',false);
`;
const texte = async (sql: string, args: unknown[] = []) => (await db.query<{ r: string }>(sql, args)).rows[0]?.r ?? "";
const nombre = async (sql: string, args: unknown[] = []) => Number(await texte(sql, args));
const jeton = (sub: string, client?: string) => db.exec(`SELECT set_config('request.jwt.claim.sub','${sub}',false); SELECT set_config('request.jwt.claims','${JSON.stringify({ role: "authenticated", ...(client ? { client_id: client } : {}) })}',false);`);
/** Exécute sous un point de reprise : résultat, ou message du refus (l'essai est alors annulé jusqu'au point de reprise). */
async function essai<T>(fn: () => Promise<T>) {
  await db.exec("SAVEPOINT essai");
  try { const r = await fn(); await db.exec("RELEASE SAVEPOINT essai"); return { ok: true as const, r }; }
  catch (e) { await db.exec("ROLLBACK TO SAVEPOINT essai; RELEASE SAVEPOINT essai; RESET ROLE"); return { ok: false as const, message: String((e as Error).message) }; }
}
/** Comme mcp_execute_write_locked : ouvre le contexte de confirmation de l'outil, appelle la répartition, referme le contexte. */
function confirmer(outil: string, p: Record<string, unknown>, opts: { acteur?: string; affaire?: string; contexte?: string | null } = {}) {
  const acteur = opts.acteur ?? ADMIN;
  return essai(async () => {
    await jeton(acteur, "claude");
    if (opts.contexte !== null) await db.query("INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),$1,$2,'claude')", [opts.contexte ?? outil, acteur]);
    const { rows } = await db.query<{ r: Record<string, any> }>("SELECT mcp_dispatch_write($1,$2::jsonb,$3,NULL) r", [outil, JSON.stringify(p), opts.affaire ?? AFF]);
    await db.exec("DELETE FROM mcp_write_dispatch_context WHERE txid=txid_current()");
    return rows[0]!.r;
  });
}
const maj = () => texte("SELECT updated_at::text r FROM affaire_etapes_logistiques WHERE id=$1", [ETAPE]);
const affecter = async (extra: Record<string, unknown> = {}, opts: Parameters<typeof confirmer>[2] = {}) =>
  confirmer("affecter_personne_etape", { etape_id: ETAPE, etape_maj: await maj(), employe_id: EMP, jours: [jour(0), jour(1)], role: "equipier", ...extra }, opts);
const lignes = (etape = ETAPE, emp = EMP) => db.query<Record<string, any>>("SELECT *, date::text jour, heure_debut::text hd, heure_fin::text hf FROM assignations WHERE etape_logistique_id=$1 AND employe_id=$2 ORDER BY date", [etape, emp]).then(r => r.rows);
const ids = async () => (await lignes()).map(l => l.id as string).sort();
const retirer = async (extra: Record<string, unknown> = {}, opts: Parameters<typeof confirmer>[2] = {}) =>
  confirmer("retirer_personne_etape", { etape_id: ETAPE, etape_maj: await maj(), employe_id: EMP, jours: [jour(0), jour(1)], assignation_ids: await ids(), ...extra }, opts);
const refus = (r: { ok: boolean; message?: string }) => r.ok ? "accepté" : r.message!;

beforeAll(async () => {
  db = new PGlite(); await db.exec(BANC);
  auj = await texte("SELECT to_char((now() AT TIME ZONE 'Europe/Paris')::date,'YYYY-MM-DD') r");
  jour = (n: number) => new Date(Date.parse(auj) + n * 86400000).toISOString().slice(0, 10);
  await db.exec(`INSERT INTO affaire_etapes_logistiques(id,affaire_id,date_debut,date_fin,heure_debut,heure_fin) VALUES
    ('${ETAPE}','${AFF}','${jour(-2)}','${jour(3)}','08:00','17:00'),('${ETAPE2}','${AFF}','${jour(0)}','${jour(1)}',NULL,NULL),('${ETAPE_AUTRE_AFF}','${AFF2}','${jour(0)}','${jour(1)}',NULL,NULL);`);
  await db.exec(PROPOSITION);
}, 30000);
beforeEach(async () => { await db.exec("BEGIN"); });
afterEach(async () => { await db.exec("ROLLBACK; RESET ROLE"); });
afterAll(async () => { await db.close(); });

describe("migration proposée : droits et garde", () => {
  const droit = (role: string, fn: string) => texte(`SELECT has_function_privilege('${role}','public.${fn}','EXECUTE')::text r`);
  it("fonctions d'écriture : exécutables par authenticated (donc par le rôle de répartition), ni par anon, ni par service_role, ni par PUBLIC", async () => {
    for (const fn of ["app_affecter_personne_etape(uuid,jsonb)", "app_retirer_personne_etape(uuid,jsonb)"]) {
      expect(await droit("authenticated", fn)).toBe("true"); expect(await droit("mcp_business_rls", fn)).toBe("true");
      expect(await droit("anon", fn)).toBe("false"); expect(await droit("service_role", fn)).toBe("false");
      expect(await texte(`SELECT (proacl::text ~ '(^|[{,])=X')::text r FROM pg_proc WHERE oid='public.${fn}'::regprocedure`)).toBe("false");
      expect(await texte(`SELECT (prosecdef AND proconfig::text ~ 'search_path')::text r FROM pg_proc WHERE oid='public.${fn}'::regprocedure`)).toBe("true");
    }
    for (const role of ["anon", "authenticated", "service_role", "mcp_business_rls"]) expect(await droit(role, "mcp_terrain_ouvert(text)")).toBe("false");
  });
  it("fonctions redéfinies : propriétaire et droits conservés", async () => {
    expect(await texte("SELECT pg_get_userbyid(proowner)::text r FROM pg_proc WHERE oid='public.mcp_dispatch_write(text,jsonb,uuid,uuid)'::regprocedure")).toBe("mcp_business_rls");
    expect(await droit("authenticated", "mcp_dispatch_write(text,jsonb,uuid,uuid)")).toBe("false");
    expect(await droit("service_role", "mcp_dispatch_write(text,jsonb,uuid,uuid)")).toBe("true");
  });
  it("garde MD5 : la migration s'arrête si une fonction redéfinie a changé", async () => {
    const garde = PROPOSITION.match(/DO \$garde\$[\s\S]*?\$garde\$;/)![0];
    const r = await essai(() => db.exec(garde)); // déjà appliquée ici : les fonctions ne sont plus celles de référence
    expect(refus(r)).toMatch(/a changé depuis la lecture de référence/);
  });
  it("les outils existants gardent leur droit ; un outil inconnu reste refusé", async () => {
    await jeton(COM, "claude");
    expect(await texte("SELECT mcp_assert_write('creer_etape_logistique') r")).toBe("logistique.etape.edit");
    expect(refus(await essai(() => db.query("SELECT mcp_assert_write('outil_inconnu')")))).toMatch(/Outil ou droit métier refusé/);
  });
});

describe("affecter_personne_etape", () => {
  it("crée la même ligne que planning_terrain_affecter, un jour à la fois", async () => {
    const r = await affecter({ role: "chef_equipe" });
    expect(r.ok && r.r).toMatchObject({ nb_crees: 2, jours_crees: [jour(0), jour(1)], jours_deja_affectes: [], role: "chef_equipe", affaire_id: AFF });
    const l = await lignes();
    expect(l).toHaveLength(2);
    for (const x of l) expect(x).toMatchObject({ affaire_id: AFF, employe_id: EMP, dispos_intervenant_id: null, demi_journee: "JOURNEE", heures: "0", terrain: true, historique_terrain: false,
      etape_logistique_id: ETAPE, source_terrain: "manuelle", role_terrain: "chef_equipe", created_by: ADMIN, hd: "08:00:00", hf: "17:00:00", est_chef_jour: false });
    expect(l.map(x => x.jour)).toEqual([jour(0), jour(1)]);
  });
  it("déjà affectée ce jour-là sur l'étape : rien de créé, et la réponse le dit", async () => {
    await affecter({ jours: [jour(0)] });
    const r = await affecter({ role: "chef_equipe" });
    expect(r.ok && r.r).toMatchObject({ nb_crees: 1, jours_crees: [jour(1)], jours_deja_affectes: [jour(0)] });
    const l = await lignes(); expect(l).toHaveLength(2); expect(l[0]!.role_terrain).toBe("equipier");
  });
  it("rôle logistique accepté ; commercial et chef de chantier refusés malgré le droit logistique.etape.edit", async () => {
    expect((await affecter({}, { acteur: LOG })).ok).toBe(true);
    expect(refus(await affecter({ employe_id: EMP2 }, { acteur: COM }))).toMatch(/Rôle admin ou logistique requis/);
    expect(refus(await affecter({ employe_id: EMP2 }, { acteur: CHEF }))).toMatch(/Rôle admin ou logistique requis/);
    expect(await lignes(ETAPE, EMP2)).toHaveLength(0);
  });
  it.each([["sans confirmation ouverte", { contexte: null }], ["pendant la confirmation d'un autre outil", { contexte: "creer_etape_logistique" }]])("refus %s", async (_n, opts) => {
    expect(refus(await affecter({}, opts))).toMatch(/confirmation et rôle admin ou logistique requis/);
    expect(await lignes()).toHaveLength(0);
  });
  it("appel direct de la fonction par un compte connecté (session de l'application ou jeton du connecteur) : refus", async () => {
    const p = JSON.stringify({ etape_id: ETAPE, etape_maj: await maj(), employe_id: EMP, jours: [jour(0)], role: "equipier" });
    for (const client of [undefined, "claude"]) {
      const r = await essai(async () => { await jeton(ADMIN, client); await db.exec("SET ROLE authenticated"); await db.query("SELECT app_affecter_personne_etape($1,$2::jsonb)", [AFF, p]); await db.exec("RESET ROLE"); });
      expect(refus(r)).toMatch(/confirmation et rôle admin ou logistique requis/);
    }
    // Le contexte de confirmation d'un autre compte ne sert à personne d'autre.
    await db.query("INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),'affecter_personne_etape',$1,'claude')", [LOG]);
    const r = await essai(async () => { await jeton(ADMIN, "claude"); await db.exec("SET ROLE authenticated"); await db.query("SELECT app_affecter_personne_etape($1,$2::jsonb)", [AFF, p]); await db.exec("RESET ROLE"); });
    expect(refus(r)).toMatch(/confirmation et rôle admin ou logistique requis/);
    expect(await lignes()).toHaveLength(0);
  });
  it("droits rejoués en base : drapeau coupé, connexion révoquée, périmètre non global", async () => {
    await db.exec("UPDATE drapeaux SET actif=false WHERE cle='mcp_v2_write'");
    expect(refus(await affecter())).toMatch(/Écriture MCP refusée/);
    await db.exec("UPDATE drapeaux SET actif=true; UPDATE mcp_connections SET revoked_at=now()");
    expect(refus(await affecter())).toMatch(/Écriture MCP refusée/);
    await db.exec("UPDATE mcp_connections SET revoked_at=NULL; UPDATE role_capabilities SET scope='own' WHERE capability='logistique.etape.edit'");
    expect(refus(await affecter())).toMatch(/confirmation et rôle admin ou logistique requis/);
    expect(await lignes()).toHaveLength(0);
  });
  it.each([
    ["personne inactive", () => ({ employe_id: INACTIF }), /inexistante ou inactive/],
    ["jour avant l'étape", () => ({ jours: [jour(-3)] }), /hors de l'étape/], ["jour après l'étape", () => ({ jours: [jour(4)] }), /hors de l'étape/],
    ["jour déjà passé", () => ({ jours: [jour(-1)] }), /déjà passé/], ["aucun jour", () => ({ jours: [] }), /1 à 31 dates/],
    ["jour en double", () => ({ jours: [jour(0), jour(0)] }), /1 à 31 dates/], ["rôle inconnu", () => ({ role: "referent" }), /Rôle invalide/],
    ["champ non prévu", () => ({ heures: 8 }), /Champ interdit/], ["étape modifiée depuis l'aperçu", () => ({ etape_maj: "2020-01-01T00:00:00Z" }), /modifiée depuis l'aperçu/],
    ["étape d'un autre chantier", () => ({ etape_id: ETAPE_AUTRE_AFF }), /introuvable sur ce chantier/],
  ] as const)("refus : %s", async (_n, extra, attendu) => {
    expect(refus(await affecter(extra()))).toMatch(attendu);
    expect(await nombre("SELECT count(*)::text r FROM assignations")).toBe(0);
  });
  it("refus : étape annulée ; plus de 31 jours", async () => {
    await db.exec(`UPDATE affaire_etapes_logistiques SET statut='annule' WHERE id='${ETAPE}'`);
    expect(refus(await affecter())).toMatch(/Étape annulée/);
    await db.exec(`UPDATE affaire_etapes_logistiques SET statut='valide', date_fin='${jour(40)}' WHERE id='${ETAPE}'`);
    expect(refus(await affecter({ jours: Array.from({ length: 32 }, (_, i) => jour(i)) }))).toMatch(/1 à 31 dates/);
    expect((await affecter({ jours: Array.from({ length: 31 }, (_, i) => jour(i)) })).ok).toBe(true);
  });
});

describe("retirer_personne_etape", () => {
  it("supprime uniquement les lignes de cette étape et de cette personne", async () => {
    await affecter(); await affecter({ employe_id: EMP2 });
    await confirmer("affecter_personne_etape", { etape_id: ETAPE2, etape_maj: await texte("SELECT updated_at::text r FROM affaire_etapes_logistiques WHERE id=$1", [ETAPE2]), employe_id: EMP, jours: [jour(0)], role: "equipier" });
    const r = await retirer();
    expect(r.ok && r.r).toMatchObject({ nb_retires: 2, jours_retires: [jour(0), jour(1)] });
    expect(await lignes()).toHaveLength(0); expect(await lignes(ETAPE, EMP2)).toHaveLength(2); expect(await lignes(ETAPE2, EMP)).toHaveLength(1);
  });
  it("un seul jour demandé : les autres jours restent", async () => {
    await affecter();
    const id = (await lignes())[0]!.id;
    expect((await retirer({ jours: [jour(0)], assignation_ids: [id] })).ok).toBe(true);
    expect((await lignes()).map(l => l.jour)).toEqual([jour(1)]);
  });
  it.each([
    ["affectation importée", "UPDATE assignations SET source_terrain='import'", /affectation importée/],
    ["personne ayant confirmé", "UPDATE assignations SET statut_confirmation='confirmee', confirmee_le=now()", /déjà répondu/],
    ["personne ayant refusé", "UPDATE assignations SET statut_confirmation='refusee'", /déjà répondu/],
    ["heures saisies liées à la ligne", "INSERT INTO heures_saisies(assignation_id) SELECT id FROM assignations LIMIT 1", /heures sont saisies/],
    ["heures saisies ce jour-là sur le chantier", `INSERT INTO heures_saisies(employe_id,affaire_id,date) SELECT employe_id,affaire_id,date FROM assignations LIMIT 1`, /heures sont saisies/],
    ["ligne d'historique", "UPDATE assignations SET historique_terrain=true", /hors planning terrain/],
  ] as const)("refus, rien n'est supprimé : %s", async (_n, sql, attendu) => {
    await affecter(); await db.exec(sql);
    expect(refus(await retirer())).toMatch(attendu);
    expect(await lignes()).toHaveLength(2);
  });
  it("refus : lignes changées depuis l'aperçu, aucune ligne, jour passé, autre outil, rôle", async () => {
    expect(refus(await retirer({ assignation_ids: [] }))).toMatch(/Aucune affectation de cette personne/);
    await affecter();
    expect(refus(await retirer({ assignation_ids: [(await ids())[0]] }))).toMatch(/modifiées depuis l'aperçu/);
    expect(refus(await retirer({ jours: [jour(-1)] }))).toMatch(/déjà passé/);
    expect(refus(await retirer({}, { contexte: "affecter_personne_etape" }))).toMatch(/confirmation et rôle admin ou logistique requis/);
    expect(refus(await retirer({}, { acteur: COM }))).toMatch(/Rôle admin ou logistique requis/);
    expect(await lignes()).toHaveLength(2);
  });
});

describe("politiques de la table assignations : inchangées", () => {
  const ligne = `INSERT INTO assignations(affaire_id,employe_id,date,demi_journee,heures,terrain,etape_logistique_id,source_terrain) VALUES('${AFF}','${EMP}','${"JOUR"}','JOURNEE',0,true,'${ETAPE}','manuelle')`;
  it("un jeton du connecteur ne peut toujours ni créer ni supprimer une ligne terrain en direct ; la session de l'application le peut toujours", async () => {
    const sql = ligne.replace("JOUR", jour(0));
    const direct = await essai(async () => { await jeton(ADMIN, "claude"); await db.exec("SET ROLE authenticated"); await db.exec(sql); await db.exec("RESET ROLE"); });
    expect(refus(direct)).toMatch(/row-level security/);
    await jeton(ADMIN); await db.exec("SET ROLE authenticated"); await db.exec(sql); await db.exec("RESET ROLE");
    expect(await lignes()).toHaveLength(1);
    await jeton(ADMIN, "claude"); await db.exec("SET ROLE authenticated; DELETE FROM assignations; RESET ROLE");
    expect(await lignes()).toHaveLength(1);
    await jeton(ADMIN); await db.exec("SET ROLE authenticated; DELETE FROM assignations; RESET ROLE");
    expect(await lignes()).toHaveLength(0);
  });
});
