import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { PAS_PRETE, REFUS_AUTONOMIE } from "../charge-affaires";
import { HEURES_CHANGEES, LECTURE_HEURES_ATTENTE, readMesHeures, runHeures } from "../heures";

// Les deux propositions « heures » exécutées telles quelles sur PostgreSQL jetable, à partir de l'état actuel de la base
// (après 0196), avec les déclencheurs, politiques et notifications réels de heures_saisies. Le module TypeScript du connecteur
// parle à cette base : aperçu, puis confirmation. Données fictives ; chaque essai est annulé.
let db: PGlite;
const lire = (f: string) => readFileSync(f, "utf8");
const A = lire("docs/propositions/mcp-heures-a-additif.sql");
const B = lire("docs/propositions/mcp-heures-b-a-approuver.sql");
const REDEFINIES = ["mcp_assert_write(text)", "mcp_dispatch_write(text,jsonb,uuid,uuid)", "mcp_execute_write_locked(uuid,text,text,jsonb,jsonb)", "notify_heures_change()"];
/** Empreintes lues dans la base réelle le 27/12/2026. */
const MD5_LUS = ["5dc222d1f02f60ca2ad7a723dd437596", "71a7656b72756cf0e31fe92aa9cfb21d", "4919ad7b4d3bbf678f5ba60f3a9f7149", "414a1533bb3fdcae86a7cbfd89e0eedf"];

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = u(1), COM = u(2), CHEF = u(3), EMP = u(4), BE = u(5), EMP2 = u(6);
const SIGNE = u(10), SIGNE2 = u(11), TERMINE = u(12), OPP = u(13), ARCHIVEE = u(14);
const LILA = u(100), MARC = u(101), NOUR = u(102), INACTIF = u(103), FICHE_CHEF = u(104), FICHE_ADMIN = u(105), FICHE_BE = u(106);

const avant: { md5: string[]; def: string[]; acl: string[]; fonctions: Record<string, string>; apresA: Record<string, string>; politiques: string; politiquesA: string; gardeSansA: string; gardeModifiee: string } =
  { md5: [], def: [], acl: [], fonctions: {}, apresA: {}, politiques: "", politiquesA: "", gardeSansA: "", gardeModifiee: "" };
let aujourdhui = "";
/** Date ISO n jours avant aujourd'hui (heure de Paris) ; n négatif : dans le futur. */
const J = (n: number) => new Date(Date.parse(aujourdhui) - n * 86_400_000).toISOString().slice(0, 10);
const jjmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  const row = rows[0]; if (!row) throw new Error("Résultat absent"); return row.result;
}
const jeton = (sub: string, client?: string) => db.exec(`SELECT set_config('request.jwt.claim.sub','${sub}',false); SELECT set_config('request.jwt.claims','${JSON.stringify({ role: "authenticated", ...(client ? { client_id: client } : {}) })}',false);`);
async function sous<T>(fn: () => Promise<T>) {
  await db.exec("SAVEPOINT s; SET ROLE authenticated");
  try { const r = await fn(); await db.exec("RESET ROLE; RELEASE SAVEPOINT s"); return { ok: true as const, r }; }
  catch (e) { await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s; RESET ROLE"); return { ok: false as const, message: String((e as Error).message), code: (e as { code?: string }).code }; }
}
const appel = <T = any>(sql: string, args: unknown[] = []) => sous(() => value<T>(sql, args));
const echec = async (sql: string, args: unknown[] = []) => { const r = await appel(sql, args); return r.ok ? null : r.message; };
const nb = (t: string, where = "true") => value<number>(`SELECT count(*)::int result FROM ${t} WHERE ${where}`);
const def = (f: string) => value<string>(`SELECT pg_get_functiondef('public.${f}'::regprocedure) result`);
const acl = (f: string) => value<string>(`SELECT proowner::regrole::text||' '||coalesce(proacl::text,'') result FROM pg_proc WHERE oid='public.${f}'::regprocedure`);
const empreintes = () => value<Record<string, string>>(`SELECT jsonb_object_agg(p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,'')||p.proowner::text)) result
  FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'`);
const politiques = () => value<string>(`SELECT md5(coalesce(string_agg(tablename||policyname||cmd||coalesce(qual,'')||coalesce(with_check,''), ',' ORDER BY tablename, policyname),'')
  ||(SELECT string_agg(table_name||column_name||data_type, ',' ORDER BY table_name, column_name) FROM information_schema.columns WHERE table_schema='public')) result FROM pg_policies`);

/** La base jetable vue comme le client du connecteur : appels sous le rôle connecté, avec le jeton du compte. */
function clientBase(acteur: string) {
  return {
    rpc: async (nom: string, args: Record<string, unknown> = {}) => {
      await jeton(acteur, "claude");
      const cles = Object.keys(args);
      const valeurs = cles.map((k) => { const v = args[k]; return v !== null && typeof v === "object" ? JSON.stringify(v) : v; });
      const r = await appel(`SELECT public.${nom}(${cles.map((k, i) => `${k} => $${i + 1}`).join(",")}) result`, valeurs);
      return r.ok ? { data: r.r, error: null } : { data: null, error: { message: r.message, code: r.code } };
    },
    from: (table: string) => ({
      insert: async (ligne: Record<string, unknown>) => {
        const cles = Object.keys(ligne);
        await db.query(`INSERT INTO ${table}(${cles.join(",")}) VALUES (${cles.map((_, i) => `$${i + 1}`).join(",")})`,
          cles.map((k) => { const v = ligne[k]; return v !== null && typeof v === "object" ? JSON.stringify(v) : v; }));
        return { error: null };
      },
      select: (colonnes: string) => ({ eq: (col: string, v: unknown) => ({ maybeSingle: async () => {
        const r = await db.query(`SELECT ${colonnes} FROM ${table} WHERE ${col}=$1`, [v]); return { data: r.rows[0] ?? null, error: null };
      } }) }),
    }),
  };
}
async function contexte(acteur: string) {
  const caps = await value<string[]>("SELECT coalesce(array_agg(DISTINCT rc.capability),'{}') result FROM user_roles ur JOIN role_capabilities rc ON rc.role=ur.role AND rc.granted WHERE ur.user_id=$1", [acteur]);
  return { db: clientBase(acteur), userId: acteur, clientId: "claude", caps: new Set(caps), writeScopes: new Set(caps), canWrite: true, roles: new Set<string>(), heuresPretes: true } as any;
}
const corps = (r: any) => JSON.parse(r.content[0].text);
type Demande = { statut?: string; remplacer?: boolean; mode?: string; lignes: Record<string, unknown>[] };
const demande = (d: Demande) => ({ mode: "conversation", statut: "brouillon", remplacer: false, ...d });
const apercu = async (acteur: string, d: Demande) => corps(await runHeures(await contexte(acteur), demande(d)));
const confirmer = async (acteur: string, d: Demande, id: string) => corps(await runHeures(await contexte(acteur), { ...demande(d), confirmation_id: id }));
async function enregistrer(acteur: string, d: Demande) {
  const a = await apercu(acteur, d);
  return a.error ? a : confirmer(acteur, d, a.confirmation_id);
}
const ligne = (employe: string | null, n: number, heures = 7, extra: Record<string, unknown> = {}) =>
  ({ ...(employe ? { employe_id: employe } : {}), affaire_id: SIGNE, date: J(n), heures, ...extra });
const mesHeures = async (acteur: string, args: Record<string, unknown> = {}) => corps(await readMesHeures(await contexte(acteur), args));
/** Une ligne posée directement, hors connecteur et sans déclencheurs de notification à vérifier. */
const poser = (employe: string, n: number, statut: string, heures = 7, extra = "", valeurs = "") =>
  value<string>(`INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut${extra}) VALUES ('${employe}','${SIGNE}','${J(n)}',${heures},'${statut}'${valeurs}) RETURNING id result`);
const etat = (id: string) => value<any>("SELECT jsonb_build_object('h',heures_reelles,'s',statut,'c',commentaire) result FROM heures_saisies WHERE id=$1", [id]);
const raisons = (a: any) => a.lignes.map((l: any) => [l.etat, l.raison]);

beforeAll(async () => {
  db = new PGlite({ extensions: { unaccent } });
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-charge-affaires.sql"));
  for (const r of ["atelier_chef", "atelier_metier", "ecran_atelier"]) await db.exec(`ALTER TYPE public.app_role ADD VALUE '${r}'`);
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-charge-affaires-reel.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-charge-affaires.sql"));
  await db.exec(`ALTER FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) OWNER TO mcp_business_rls;
    GRANT USAGE ON SCHEMA public, auth, extensions TO anon, authenticated, service_role; GRANT CREATE ON SCHEMA public TO mcp_business_rls;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated; REVOKE ALL ON public.mcp_write_dispatch_context FROM authenticated;
    REVOKE ALL ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) TO service_role;
    REVOKE ALL ON FUNCTION public.mcp_assert_write(text) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.mcp_assert_write(text) TO authenticated, service_role;
    CREATE TRIGGER trg_clients_normalize BEFORE INSERT OR UPDATE OF nom ON public.clients FOR EACH ROW EXECUTE FUNCTION tg_clients_normalize();`);
  await db.exec(lire("drizzle/migrations/0191_mcp_charge_affaires.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-charge-affaires-2.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-charge-affaires-2.sql"));
  await db.exec("REVOKE ALL ON FUNCTION public.merge_clients(uuid,uuid) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.merge_clients(uuid,uuid) TO authenticated, service_role");
  await db.exec(lire("drizzle/migrations/0193_charge_affaires_suite_additif.sql"));
  await db.exec(lire("drizzle/migrations/0194_charge_affaires_suite_b.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-chef-projet.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-chef-projet.sql"));
  await db.exec("REVOKE ALL ON FUNCTION public.mcp_fabrication_ouvert(text) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.mcp_fabrication_ouvert(text) TO service_role");
  await db.exec(lire("drizzle/migrations/0195_chef_projet_additif.sql"));
  await db.exec(lire("drizzle/migrations/0196_chef_projet_b.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-heures.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-heures.sql"));
  await db.exec(`REVOKE ALL ON FUNCTION public.notify_heures_change(), public.create_notification(uuid,public.notification_type,text,text,text,jsonb) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.create_notification(uuid,public.notification_type,text,text,text,jsonb) TO service_role`);
  for (const f of REDEFINIES) {
    avant.md5.push(await value<string>(`SELECT md5(pg_get_functiondef('public.${f}'::regprocedure)) result`));
    avant.def.push(await def(f)); avant.acl.push(await acl(f));
  }
  avant.fonctions = await empreintes(); avant.politiques = await politiques();
  try { await db.exec(B); } catch (e) { avant.gardeSansA = String((e as Error).message); await db.exec("ROLLBACK"); }
  await db.exec(A);
  avant.apresA = await empreintes(); avant.politiquesA = await politiques();
  await db.exec("BEGIN; SET LOCAL check_function_bodies = off");
  await db.exec("CREATE OR REPLACE FUNCTION public.notify_heures_change() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NEW; END$$");
  try { await db.exec(B); } catch (e) { avant.gardeModifiee = String((e as Error).message); }
  await db.exec("ROLLBACK");

  const roles = ["admin", "chef_chantier", "employe", "bureau_etude", "commercial"];
  const equipe = ["admin", "chef_chantier", "bureau_etude", "commercial"];
  await db.exec(`ALTER TABLE public.employes ADD COLUMN taux_horaire_brut numeric DEFAULT 987.65;
    INSERT INTO user_roles(user_id,role) VALUES ('${ADMIN}','admin'),('${COM}','commercial'),('${CHEF}','chef_chantier'),('${EMP}','employe'),('${BE}','bureau_etude'),('${EMP2}','employe');
    INSERT INTO role_capabilities(role,capability) SELECT r::app_role, c FROM unnest(ARRAY['${roles.join("','")}']) r, unnest(ARRAY['api.mcp','api.mcp.write','heures.personnelles.saisir']) c;
    INSERT INTO role_capabilities(role,capability) SELECT r::app_role, c FROM unnest(ARRAY['${equipe.join("','")}']) r, unnest(ARRAY['heures.equipe.saisir','heures.valider']) c;
    INSERT INTO mcp_connections SELECT x::uuid,'claude',NULL FROM unnest(ARRAY['${[ADMIN, COM, CHEF, EMP, BE, EMP2].join("','")}']) x;
    INSERT INTO profiles(id,full_name) SELECT x::uuid,'Compte fictif' FROM unnest(ARRAY['${[ADMIN, COM, CHEF, EMP, BE, EMP2].join("','")}']) x;
    INSERT INTO metiers VALUES (1,'Construction'),(3,'Peinture');
    INSERT INTO affaires(id,numero,nom,phase,statut,statut_opportunite,date_demontage,archived_at) VALUES
      ('${SIGNE}','6001','Chantier fictif','signe','en_cours',NULL,NULL,NULL),('${SIGNE2}','6002','Second chantier fictif','signe','en_cours',NULL,NULL,NULL),
      ('${TERMINE}','6003','Chantier démonté','signe','termine',NULL,(now() AT TIME ZONE 'Europe/Paris')::date - 10,NULL),
      ('${OPP}','9001','Opportunité fictive','opportunite','prospect','a_faire',NULL,NULL),('${ARCHIVEE}','6004','Chantier archivé','signe','en_cours',NULL,NULL,now());
    INSERT INTO employes(id,profile_id,prenom,nom,actif) VALUES ('${LILA}','${EMP}','Lila','Benali',true),('${MARC}','${EMP2}','Marc','Fictif',true),
      ('${NOUR}',NULL,'Nour','Inventée',true),('${INACTIF}',NULL,'Ancien','Salarié',false),('${FICHE_CHEF}','${CHEF}','Chef','Fictif',true),
      ('${FICHE_ADMIN}','${ADMIN}','Admin','Fictif',true),('${FICHE_BE}','${BE}','Bureau','Fictif',true);`);
  await db.exec(B);
  aujourdhui = await value<string>("SELECT (now() AT TIME ZONE 'Europe/Paris')::date::text result");
}, 120_000);
beforeEach(async () => { await db.exec("BEGIN"); await jeton(ADMIN); });
afterEach(async () => { await db.exec("ROLLBACK"); });
afterAll(async () => { await db.close(); });

describe("Migrations", () => {
  it("la référence reproduit les quatre définitions lues en base", () => { expect(avant.md5).toEqual(MD5_LUS); });
  it("partie A seule : aucune fonction, politique ni table existante modifiée ; cinq fonctions nouvelles, fermées à la clé publique", async () => {
    expect(A).not.toMatch(/CREATE OR REPLACE|DROP |ALTER |CREATE (TABLE|POLICY|TRIGGER|INDEX)/);
    for (const [f, h] of Object.entries(avant.fonctions)) expect(avant.apresA[f], f).toBe(h);
    const nouvelles = Object.keys(avant.apresA).filter((f) => !(f in avant.fonctions));
    expect(nouvelles).toHaveLength(5);
    expect(avant.politiquesA).toBe(avant.politiques);
    for (const f of nouvelles) {
      expect(await value<boolean>("SELECT has_function_privilege('anon',$1::regprocedure,'EXECUTE') result", [f]), f).toBe(false);
      expect(await value<boolean>("SELECT has_function_privilege('authenticated',$1::regprocedure,'EXECUTE') result", [f]), f).toBe(true);
    }
  });
  it("partie B : s'arrête sans la partie A ou si une fonction a changé ; propriétaires et droits conservés ; uniquement des ajouts", async () => {
    expect(avant.gardeSansA).toMatch(/Appliquer d'abord la partie A/);
    expect(avant.gardeModifiee).toMatch(/notify_heures_change a changé depuis la lecture de référence : migration arrêtée/);
    for (const [i, f] of REDEFINIES.entries()) expect(await acl(f)).toBe(avant.acl[i]);
    const apres = await Promise.all([def(REDEFINIES[0]!), def(REDEFINIES[1]!), def(REDEFINIES[2]!), def(REDEFINIES[3]!)]);
    expect(apres[0]!.replace(" WHEN _tool='heures_enregistrer' THEN 'api.mcp.write'", "")).toBe(avant.def[0]);
    expect(apres[1]!.replace("ELSIF _tool='heures_enregistrer' THEN result:=mcp_heures_enregistrer_confirme(_affaire_id,_p); ", "")).toBe(avant.def[1]);
    expect(apres[2]!.replace(",'heures_enregistrer'", "")).toBe(avant.def[2]);
    expect(apres[3]!.replace("    IF current_setting('app.heures_groupees', true) = 'oui' THEN RETURN NEW; END IF;\n", "")).toBe(avant.def[3]);
  });
  it("partie A seule : mes_heures répond, l'écriture attend la partie B", async () => {
    await db.exec("SET LOCAL check_function_bodies = off");
    for (const d of avant.def) await db.exec(`${d};`);
    expect((await clientBase(EMP).rpc("mcp_heures_pretes")).data).toBe(false);
    expect((await mesHeures(EMP)).employe).toMatchObject({ prenom: "Lila" });
    expect((await apercu(EMP, { lignes: [ligne(null, 1)] })).error).toBe(PAS_PRETE);
    expect(await nb("mcp_write_confirmations")).toBe(0);
  });
  it("partie A absente : « Mise à jour de Staffing en attente »", async () => {
    await db.exec("DROP FUNCTION public.mcp_mes_heures(date,date)");
    expect((await mesHeures(EMP)).error).toBe(LECTURE_HEURES_ATTENTE);
  });
  it("après B, le témoin est vrai", async () => { expect((await clientBase(EMP).rpc("mcp_heures_pretes")).data).toBe(true); });
});

describe("Mes heures", () => {
  it("brouillon puis soumis : colonnes comme à l'écran, saisi par moi, aucune validation", async () => {
    const a = await apercu(EMP, { lignes: [ligne(null, 1, 7.25, { metier_id: 1, heure_debut: "08:00", heure_fin: "16:00", pause_minutes: 45, commentaire: "Commentaire discret", etape: "Montage" })] });
    expect(a).toMatchObject({ statut: "preview", statut_demande: "brouillon", a_ecrire: 1, ignorees: 0 });
    expect(a.lignes[0]).toMatchObject({ personne: "Lila Benali", affaire: { numero: "6001", nom: "Chantier fictif" }, heures: 7.25, metier: "Construction", etat: "nouvelle", avant: null });
    expect(await nb("heures_saisies")).toBe(0);
    const d = { lignes: [ligne(null, 1, 7.25, { metier_id: 1, heure_debut: "08:00", heure_fin: "16:00", pause_minutes: 45, commentaire: "Commentaire discret", etape: "Montage" })] };
    const r = await enregistrer(EMP, d);
    expect(r).toMatchObject({ statut: "executed", enregistrees: 1, ignorees: 0, total_heures: 7.25 });
    expect(await value<any>(`SELECT to_jsonb(h) result FROM heures_saisies h WHERE id=$1`, [r.ids[0]])).toMatchObject({
      employe_id: LILA, affaire_id: SIGNE, date: J(1), heure_debut: "08:00:00", heure_fin: "16:00:00", duree_pause_minutes: 45, heures_reelles: 7.25, heures_nuit: 0,
      commentaire: "Commentaire discret", etape_chantier: "Montage", fabrication_objet_id: null, fabrication_etape_type: null, statut: "brouillon", metier_id: 1,
      valide_par: null, valide_le: null, devis_id: null, saisi_par: EMP, saisi_par_chef: false });
    expect(await enregistrer(EMP, { statut: "soumis", lignes: [ligne(null, 2)] })).toMatchObject({ enregistrees: 1 });
    const lues = await mesHeures(EMP, { du: J(10), au: J(0) });
    expect(lues).toMatchObject({ fiche_absente: false, employe: { id: LILA, nom: "Benali" }, droits: { equipe: false, valider: false } });
    expect(lues.rows.map((x: any) => [x.date, x.statut, x.heures])).toEqual([[J(2), "soumis", 7], [J(1), "brouillon", 7.25]]);
    expect(lues.rows[1]).toMatchObject({ affaire: { numero: "6001" }, metier: "Construction", heure_debut: "08:00", pause_minutes: 45, commentaire: "Commentaire discret", saisi_par_chef: false });
  });
  it("jamais les heures d'une autre personne ; jours prévus comme qui_est_ou ; sans fiche : fiche_absente sans erreur", async () => {
    await poser(LILA, 1, "brouillon"); await poser(MARC, 1, "brouillon", 3);
    await db.exec(`INSERT INTO affaire_etapes_logistiques(id,affaire_id,type,heure_debut,heure_fin) VALUES ('${u(500)}','${SIGNE}','montage','07:00','17:00');
      INSERT INTO assignations(affaire_id,employe_id,date,demi_journee,etape_logistique_id) VALUES ('${SIGNE}','${LILA}','${J(1)}','AM','${u(500)}'),('${SIGNE}','${LILA}','${J(1)}','PM','${u(500)}'),('${SIGNE}','${MARC}','${J(1)}','AM',NULL);`);
    const r = await mesHeures(EMP, { du: J(3), au: J(0) });
    expect(r.rows).toHaveLength(1);
    expect(r.jours_prevus).toEqual([{ date: J(1), affaire: { id: SIGNE, numero: "6001", nom: "Chantier fictif" }, etape: "montage", heure_debut: "07:00", heure_fin: "17:00" }]);
    expect(await mesHeures(COM)).toMatchObject({ fiche_absente: true, employe: null, rows: [], jours_prevus: [] });
    expect((await mesHeures(EMP, { du: J(100), au: J(0) })).error).toMatch(/62 jours/);
  });
  it("droits annoncés : un chef saisit et valide ; un bureau d'études sans rôle chef ne saisit pas pour l'équipe", async () => {
    expect((await mesHeures(CHEF)).droits).toEqual({ equipe: true, valider: true });
    expect((await mesHeures(BE)).droits).toEqual({ equipe: false, valider: true });
  });
  it("personne ne valide ses propres heures, même un administrateur, même mêlées à celles de l'équipe", async () => {
    for (const [acteur, d] of [[CHEF, [ligne(null, 1)]], [ADMIN, [ligne(FICHE_ADMIN, 1)]], [CHEF, [ligne(LILA, 1), ligne(FICHE_CHEF, 1)]], [EMP, [ligne(LILA, 1)]]] as const)
      expect((await apercu(acteur, { statut: "valide", lignes: [...d] })).error).toMatch(/Personne ne valide ses propres heures/);
    expect(await nb("heures_saisies")).toBe(0);
  });
  it("sans fiche salarié, « moi » est refusé", async () => {
    expect((await apercu(COM, { lignes: [ligne(null, 1)] })).error).toMatch(/Aucune fiche salarié/);
  });
});

describe("Heures de l'équipe", () => {
  it("un chef saisit pour deux personnes en « valide » : validé par lui, marqué saisi par le chef", async () => {
    const r = await enregistrer(CHEF, { statut: "valide", lignes: [ligne(LILA, 1), ligne(NOUR, 1, 8)] });
    expect(r).toMatchObject({ statut: "executed", enregistrees: 2, total_heures: 15 });
    expect(await nb("heures_saisies", `statut='valide' AND valide_par='${CHEF}' AND valide_le IS NOT NULL AND saisi_par='${CHEF}' AND saisi_par_chef`)).toBe(2);
    expect(await nb("notifications", "type='heures_soumises'")).toBe(0);
  });
  it("un employé ne saisit pas pour un autre ; un bureau d'études ou un commercial sans rôle chef non plus", async () => {
    for (const acteur of [EMP, BE, COM]) {
      expect((await apercu(acteur, { lignes: [ligne(MARC, 1)] })).error).toMatch(/réservé à la saisie d'équipe/);
      // Même en appelant les fonctions de la base à la main : rien n'est révélé.
      await jeton(acteur, "claude");
      expect(await echec("SELECT mcp_heures_empreinte($1::jsonb) result", [JSON.stringify([{ employe_id: MARC, date: J(1) }])])).toMatch(/accès refusé/);
    }
    expect(await nb("heures_saisies")).toBe(0);
  });
  it("salarié inactif, date future, plus de 62 jours, affaire non signée, archivée ou démontée : refusés", async () => {
    const cas: [Record<string, unknown>, RegExp][] = [[ligne(INACTIF, 1), /salarié inactif/], [ligne(LILA, -1), /date dans le futur/], [ligne(LILA, 63), /plus de 62 jours/],
      [ligne(LILA, 1, 7, { affaire_id: OPP }), /non signée/], [ligne(LILA, 1, 7, { affaire_id: ARCHIVEE }), /archivée/], [ligne(LILA, 1, 7, { affaire_id: TERMINE }), /après le démontage/]];
    for (const [l, message] of cas) expect((await apercu(CHEF, { lignes: [l] })).error).toMatch(message);
    // Avant le démontage, la saisie reste ouverte ; 62 jours pile aussi.
    expect(await apercu(CHEF, { lignes: [ligne(LILA, 12, 7, { affaire_id: TERMINE }), ligne(LILA, 62), ligne(LILA, 0)] })).toMatchObject({ a_ecrire: 3 });
  });
  it("valeurs hors règles refusées en base aussi", async () => {
    const cas: [Record<string, unknown>, RegExp][] = [[ligne(LILA, 1, 7.1), /quart d'heure/], [ligne(LILA, 1, 0), /quart d'heure/], [ligne(LILA, 1, 4, { heures_nuit: 5 }), /nuit/],
      [ligne(LILA, 1, 7, { pause_minutes: 601 }), /pause/], [ligne(LILA, 1, 7, { heure_debut: "8h" }), /HH:MM/], [ligne(LILA, 1, 7, { etape: "Sieste" }), /étape inconnue/],
      [ligne(LILA, 1, 7, { commentaire: "x".repeat(301) }), /300/], [ligne(LILA, 1, 7, { metier_id: 99 }), /métier inconnu/], [ligne(LILA, 1, 7, { taux: 1 }), /argument refusé/]];
    for (const [l, message] of cas) expect((await apercu(CHEF, { lignes: [l] })).error, JSON.stringify(l)).toMatch(message);
  });
  it("doublon dans l'envoi refusé, y compris « moi » et ma fiche nommée", async () => {
    expect((await apercu(CHEF, { lignes: [ligne(LILA, 1), ligne(LILA, 1, 2)] })).error).toMatch(/en double/);
    expect((await apercu(CHEF, { lignes: [ligne(null, 1), ligne(FICHE_CHEF, 1, 2)] })).error).toMatch(/en double/);
  });
  it("deux fiches d'un même compte comptent pour une seule personne dans l'envoi ; deux fiches sans compte restent séparées", async () => {
    await db.exec(`INSERT INTO employes(id,profile_id,prenom,nom) VALUES ('${u(110)}','${EMP}','Lila','Benali'),('${u(111)}',NULL,'Autre','Sanscompte')`);
    expect((await apercu(CHEF, { lignes: [ligne(LILA, 1, 13), ligne(u(110), 1, 13, { affaire_id: SIGNE2 })] })).error).toMatch(/Plus de 24 h/);
    expect((await apercu(CHEF, { lignes: [ligne(LILA, 1, 4), ligne(u(110), 1, 4)] })).error).toMatch(/en double/);
    const a = await apercu(CHEF, { lignes: [ligne(LILA, 1, 6), ligne(u(110), 1, 7, { affaire_id: SIGNE2 })] });
    expect(a.totaux).toEqual([{ personne: "Lila Benali", date: J(1), heures: 13 }]);
    expect(await apercu(CHEF, { lignes: [ligne(NOUR, 1, 13), ligne(u(111), 1, 13)] })).toMatchObject({ a_ecrire: 2 });
  });
  it("plus de 24 h refusé (autres affaires et lignes existantes comprises), plus de 12 h seulement averti", async () => {
    await poser(LILA, 1, "valide", 10);
    expect((await apercu(CHEF, { lignes: [ligne(LILA, 1, 14.25, { affaire_id: SIGNE2 })] })).error).toMatch(/Plus de 24 h/);
    const a = await apercu(CHEF, { lignes: [ligne(LILA, 1, 4, { affaire_id: SIGNE2 }), ligne(MARC, 1, 12)] });
    expect(a.a_ecrire).toBe(2);
    expect(a.avertissements).toEqual([expect.stringMatching(/^Lila Benali : 14 h le .* \(plus de 12 h\)\.$/)]);
    expect(a.totaux).toEqual([{ personne: "Lila Benali", date: J(1), heures: 14 }, { personne: "Marc Fictif", date: J(1), heures: 12 }]);
  });
});

describe("Lignes déjà saisies", () => {
  it("validée ou rejetée : jamais touchée, même avec remplacer ; rien à écrire = refus clair", async () => {
    const v = await poser(LILA, 1, "valide", 6);
    const rej = await poser(LILA, 2, "rejete", 5, ",motif_rejet", ",'Erreur'");
    const d = { statut: "soumis", remplacer: true, lignes: [ligne(LILA, 1), ligne(LILA, 2), ligne(LILA, 3)] };
    const a = await apercu(CHEF, d);
    expect(raisons(a)).toEqual([["ignoree", "Déjà validée : jamais modifiée"], ["ignoree", "Rejetée : jamais modifiée ici, à reprendre dans l'écran"], ["nouvelle", null]]);
    expect(a.lignes[0].avant).toEqual({ heures: 6, statut: "valide" });
    expect(await confirmer(CHEF, d, a.confirmation_id)).toMatchObject({ enregistrees: 1, ignorees: 2, total_heures: 7 });
    expect(await etat(v)).toMatchObject({ h: 6, s: "valide" });
    expect(await etat(rej)).toMatchObject({ h: 5, s: "rejete" });
    expect((await apercu(CHEF, { remplacer: true, lignes: [ligne(LILA, 1)] })).error).toMatch(/^Rien à enregistrer \(ligne 1 : Déjà validée/);
  });
  it("brouillon remplacé seulement avec remplacer ; ce qui sera effacé est annoncé", async () => {
    const b = await poser(LILA, 1, "brouillon", 3, ",commentaire,etape_chantier,metier_id", ",'Ancien','Montage',3");
    expect((await apercu(CHEF, { lignes: [ligne(LILA, 1)] })).error).toMatch(/remplacement n'est pas demandé/);
    const d = { remplacer: true, lignes: [ligne(LILA, 1, 8)] };
    const a = await apercu(CHEF, d);
    expect(a.lignes[0]).toMatchObject({ etat: "remplace", metier: "Peinture", avant: { heures: 3, statut: "brouillon" } });
    expect(a.avertissements).toEqual(["Ligne 1 : le remplacement efface le commentaire, l'étape."]);
    expect(await confirmer(CHEF, d, a.confirmation_id)).toMatchObject({ enregistrees: 1, ids: [b] });
    expect(await etat(b)).toEqual({ h: 8, s: "brouillon", c: null });
    expect(await nb("heures_saisies")).toBe(1);
  });
  it("jamais de soumis vers brouillon ; soumis remplacé par soumis ou validé", async () => {
    const s = await poser(LILA, 1, "soumis", 4);
    expect((await apercu(CHEF, { remplacer: true, lignes: [ligne(LILA, 1)] })).error).toMatch(/pas de retour en brouillon/);
    expect(await etat(s)).toMatchObject({ h: 4, s: "soumis" });
    expect(await enregistrer(CHEF, { statut: "valide", remplacer: true, lignes: [ligne(LILA, 1, 6)] })).toMatchObject({ enregistrees: 1 });
    expect(await etat(s)).toMatchObject({ h: 6, s: "valide" });
  });
  it("brouillon dont le rejet n'est pas lu : non resoumis (la garde existante reste) ; deux lignes le même jour : à corriger à l'écran", async () => {
    await poser(LILA, 1, "brouillon", 4, ",motif_rejet", ",'Trop'");
    await poser(LILA, 2, "brouillon", 4); await poser(LILA, 2, "brouillon", 3);
    const a = await apercu(CHEF, { statut: "soumis", remplacer: true, lignes: [ligne(LILA, 1), ligne(LILA, 2), ligne(LILA, 3)] });
    expect(raisons(a)).toEqual([["ignoree", "Motif de rejet pas encore lu par la personne"], ["ignoree", "Plusieurs lignes existent déjà : à corriger dans l'écran"], ["nouvelle", null]]);
  });
});

describe("Aperçu puis confirmation", () => {
  it("données changées entre les deux : rien n'est écrit", async () => {
    const b = await poser(LILA, 1, "brouillon", 3);
    const d = { remplacer: true, lignes: [ligne(LILA, 1, 8), ligne(MARC, 1)] };
    const a = await apercu(CHEF, d);
    await db.exec(`UPDATE heures_saisies SET heures_reelles=5 WHERE id='${b}'`);
    expect((await confirmer(CHEF, d, a.confirmation_id)).error).toBe(HEURES_CHANGEES);
    expect(await nb("heures_saisies")).toBe(1);
    // Une ligne apparue sur une autre affaire le même jour compte aussi.
    const a2 = await apercu(CHEF, d);
    await db.exec(`INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut) VALUES ('${MARC}','${SIGNE2}','${J(1)}',2,'brouillon')`);
    expect((await confirmer(CHEF, d, a2.confirmation_id)).error).toBe(HEURES_CHANGEES);
    expect(await etat(b)).toMatchObject({ h: 5 });
    // La base elle-même le dit, avec sa phrase exacte, sous verrou.
    const payload = { mode: "conversation", statut: "brouillon", remplacer: true, lignes: d.lignes, empreinte: "perimee" };
    await jeton(CHEF, "claude");
    const p = await appel<any>("SELECT mcp_write_preview('heures_enregistrer','h',$1::jsonb,NULL,NULL,'perimee','{}'::jsonb) result", [JSON.stringify(payload)]);
    if (!p.ok) throw new Error(p.message);
    const x = await appel<any>("SELECT mcp_execute_write_locked($1,'heures_enregistrer','h',$2::jsonb,'{}'::jsonb) result", [p.r.confirmation_id, JSON.stringify(payload)]);
    expect(x).toMatchObject({ ok: true, r: { error: "Données changées : demander un nouvel aperçu" } });
  });
  it("arguments modifiés à la confirmation : refusé", async () => {
    const a = await apercu(CHEF, { lignes: [ligne(LILA, 1)] });
    expect((await confirmer(CHEF, { lignes: [ligne(LILA, 1, 9)] }, a.confirmation_id)).error).toBeTruthy();
    expect(await nb("heures_saisies")).toBe(0);
  });
  it("mode autre que conversation refusé, par le connecteur et par la base", async () => {
    expect((await apercu(CHEF, { mode: "autonomie", lignes: [ligne(LILA, 1)] })).error).toBe(REFUS_AUTONOMIE);
    await jeton(CHEF, "claude");
    const payload = { mode: "autonomie", statut: "brouillon", remplacer: false, lignes: [ligne(LILA, 1)], empreinte: "x" };
    const p = await appel<any>("SELECT mcp_write_preview('heures_enregistrer','h',$1::jsonb,NULL,NULL,'x','{}'::jsonb) result", [JSON.stringify(payload)]);
    if (!p.ok) throw new Error(p.message);
    const x = await appel<any>("SELECT mcp_execute_write_locked($1,'heures_enregistrer','h',$2::jsonb,'{}'::jsonb) result", [p.r.confirmation_id, JSON.stringify(payload)]);
    expect(x.ok && x.r.error).toMatch(/autonomie/);
    expect(await nb("heures_saisies")).toBe(0);
  });
  it("double confirmation : une seule écriture, une seule notification groupée", async () => {
    const d = { statut: "soumis", lignes: [ligne(LILA, 1), ligne(MARC, 1)] };
    const a = await apercu(CHEF, d);
    const r1 = await confirmer(CHEF, d, a.confirmation_id);
    const avant_ = await nb("notifications");
    const r2 = await confirmer(CHEF, d, a.confirmation_id);
    expect(r2).toMatchObject({ idempotent: true, enregistrees: 2, ids: r1.ids });
    expect(await nb("heures_saisies")).toBe(2);
    expect(await nb("notifications")).toBe(avant_);
  });
  it("appel direct de la confirmation hors connecteur : refusé", async () => {
    const p = JSON.stringify({ mode: "conversation", statut: "brouillon", remplacer: false, lignes: [ligne(LILA, 1)], empreinte: "x" });
    for (const client of [undefined, "claude"]) {
      await jeton(ADMIN, client);
      expect(await echec("SELECT mcp_heures_enregistrer_confirme(NULL,$1::jsonb) result", [p])).toMatch(/hors confirmation/);
      expect(await echec("SELECT mcp_dispatch_write('heures_enregistrer',$1::jsonb,NULL,NULL) result", [p])).toMatch(/permission denied/);
    }
    expect(await nb("heures_saisies")).toBe(0);
  });
});

describe("Notifications", () => {
  const soumises = () => value<any[]>("SELECT coalesce(jsonb_agg(jsonb_build_object('pour',user_id,'m',message,'lien',lien) ORDER BY message, user_id),'[]'::jsonb) result FROM notifications WHERE type='heures_soumises'");
  it("une notification par destinataire et par personne, pas une par ligne", async () => {
    const lignes = [5, 4, 3, 2, 1].map((n) => ligne(null, n, n === 1 ? 6 : 8));
    expect(await enregistrer(EMP, { statut: "soumis", lignes })).toMatchObject({ enregistrees: 5, total_heures: 38 });
    const message = `Lila Benali a soumis 5 lignes d'heures, 38 h, du ${jjmm(J(5))} au ${jjmm(J(1))}.`;
    expect(await soumises()).toEqual([{ pour: ADMIN, m: message, lien: "/validation-heures" }, { pour: CHEF, m: message, lien: "/validation-heures" }]);
  });
  it("deux personnes : deux messages ; une seule ligne au singulier ; un soumis remplacé par soumis ne renotifie pas", async () => {
    await poser(MARC, 2, "soumis", 4);
    await db.exec("DELETE FROM notifications");
    await enregistrer(CHEF, { statut: "soumis", remplacer: true, lignes: [ligne(LILA, 1, 7.5), ligne(MARC, 1), ligne(MARC, 2)] });
    const l = await soumises();
    expect(l).toHaveLength(4);
    expect([...new Set(l.map((x) => x.m))]).toEqual([`Lila Benali a soumis 1 ligne d'heures, 7,5 h, le ${jjmm(J(1))}.`, `Marc Fictif a soumis 1 ligne d'heures, 7 h, le ${jjmm(J(1))}.`]);
  });
  it("écrans existants : toujours une notification par ligne, avant comme après un envoi groupé", async () => {
    const ecran = async (n: number) => {
      await jeton(EMP);
      expect((await appel("INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut) VALUES ($1,$2,$3,7,'soumis') RETURNING id result", [LILA, SIGNE, J(n)])).ok).toBe(true);
    };
    await ecran(10); await ecran(11);
    expect(await nb("notifications", "type='heures_soumises'")).toBe(4);
    await enregistrer(EMP, { statut: "soumis", lignes: [ligne(null, 1)] });
    await db.exec("DELETE FROM notifications");
    await ecran(12);
    expect((await soumises()).map((x) => x.m)).toEqual(Array(2).fill(`Lila Benali a soumis ses heures du ${J(12).split("-").reverse().join("/")} sur 6001.`));
  });
});

describe("Confidentialité", () => {
  it("aucun taux ni salaire dans les réponses ; aucun commentaire d'heures dans le journal", async () => {
    const d = { statut: "soumis", lignes: [ligne(LILA, 1, 7, { commentaire: "Commentaire discret" })] };
    const a = await apercu(CHEF, d);
    const r = await confirmer(CHEF, d, a.confirmation_id);
    const lu = await mesHeures(EMP);
    const reponses = JSON.stringify([a, r, await mesHeures(EMP, { du: J(5), au: J(0) }), lu]);
    expect(reponses.match(/\btaux|_taux|salaire|forfait|\bco[uû]t|_co[uû]t|987\.65/i)).toBeNull();
    const journal = await value<string>("SELECT jsonb_agg(to_jsonb(j))::text result FROM mcp_audit_log j");
    expect(journal).not.toContain("discret");
    expect(await value<any>("SELECT jsonb_build_object('n',nb_lignes,'a',arguments) result FROM mcp_audit_log WHERE tool='heures_enregistrer' AND statut='ok'"))
      .toEqual({ n: 1, a: { statut: "soumis", nouvelles: 1, remplacees: 0, ignorees: 0 } });
  });
});
