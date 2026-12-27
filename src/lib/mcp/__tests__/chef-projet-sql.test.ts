import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";

// Les deux propositions « chef de projet » + « collègues IA » exécutées telles quelles sur PostgreSQL jetable, à partir de l'état
// actuel de la base (migrations 0191, 0193 et 0194). Partie A seule d'abord, puis A + B. Données fictives ; chaque essai est annulé.
let db: PGlite;
const lire = (f: string) => readFileSync(f, "utf8");
const A = lire("docs/propositions/mcp-chef-projet-a-additif.sql");
const B = lire("docs/propositions/mcp-chef-projet-b-a-approuver.sql");
const REDEFINIES = ["mcp_assert_write(text)", "mcp_dispatch_write(text,jsonb,uuid,uuid)", "mcp_execute_write_locked(uuid,text,text,jsonb,jsonb)", "mcp_fabrication_ouvert(text)"];
const MD5_LUS = ["fbd384e5d8c6ce44662ad23242334d0d", "108b3213139b6f6d7eac213a6b04d7e1", "311094f567a524db4ad9c771a90dd104", "87c357437cf058d51ab2172ce19f6b4a"];

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ADMIN = u(1), COM = u(2), CHEF = u(3), ATELIER = u(4), AGENT = u(5), PROJ = u(6);
const OPP = u(10), SIGNE = u(11), AUTRE = u(12);
const P1 = u(101), P2 = u(102), GROUPE = u(103), ETRANGERE = u(104), SUPPRIMEE = u(105);
const SIG = u(201), SIG_TRAITE = u(202);
const ST = u(301);
const avant: { md5: string[]; def: string[]; acl: string[]; gardeSansA: string; gardeModifiee: string; defB: string[] } = { md5: [], def: [], acl: [], gardeSansA: "", gardeModifiee: "", defB: [] };

async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  const row = rows[0]; if (!row) throw new Error("Résultat absent"); return row.result;
}
const jeton = (sub: string, client?: string) => db.exec(`SELECT set_config('request.jwt.claim.sub','${sub}',false); SELECT set_config('request.jwt.claims','${JSON.stringify({ role: "authenticated", ...(client ? { client_id: client } : {}) })}',false);`);
async function sous<T>(fn: () => Promise<T>) {
  await db.exec("SAVEPOINT s; SET ROLE authenticated");
  try { const r = await fn(); await db.exec("RESET ROLE; RELEASE SAVEPOINT s"); return { ok: true as const, r }; }
  catch (e) { await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s; RESET ROLE"); return { ok: false as const, message: String((e as Error).message) }; }
}
const appel = <T = any>(sql: string, args: unknown[] = []) => sous(() => value<T>(sql, args));
const echec = async (sql: string, args: unknown[] = []) => { const r = await appel(sql, args); return r.ok ? null : r.message; };
/** Sous le rôle propriétaire (sans politiques) : pour éprouver les règles posées par déclencheurs. */
const echecBase = async (sql: string) => {
  await db.exec("SAVEPOINT b");
  try { await db.exec(sql); await db.exec("RELEASE SAVEPOINT b"); return null; }
  catch (e) { await db.exec("ROLLBACK TO SAVEPOINT b; RELEASE SAVEPOINT b"); return String((e as Error).message); }
};
const nb = (t: string, where = "true") => value<number>(`SELECT count(*)::int result FROM ${t} WHERE ${where}`);
const def = (f: string) => value<string>(`SELECT pg_get_functiondef('public.${f}'::regprocedure) result`);
const acl = (f: string) => value<string>(`SELECT proowner::regrole::text||' '||coalesce(proacl::text,'') result FROM pg_proc WHERE oid='public.${f}'::regprocedure`);

async function confirmer(outil: string, p: Record<string, unknown>, opts: { affaire?: string | null; acteur?: string } = {}) {
  const affaire = opts.affaire === undefined ? SIGNE : opts.affaire;
  await jeton(opts.acteur ?? ADMIN, "claude");
  const snapshot = affaire ? await value<string>("SELECT updated_at::text result FROM affaires WHERE id=$1", [affaire]) : null;
  const a = await appel<{ confirmation_id: string }>("SELECT mcp_write_preview($1,'hash',$2::jsonb,$3,NULL,$4,'{}'::jsonb) result", [outil, JSON.stringify(p), affaire, snapshot]);
  if (!a.ok) return { error: a.message } as Record<string, any>;
  const r = await appel<Record<string, any>>("SELECT mcp_execute_write_locked($1,$2,'hash',$3::jsonb,'{}'::jsonb) result", [a.r.confirmation_id, outil, JSON.stringify(p)]);
  return { ...(r.ok ? r.r : { error: r.message }), confirmation_id: a.r.confirmation_id } as Record<string, any>;
}
const terminer = (elements: { piece_id: string; metier_id: number }[], opts: { affaire?: string; acteur?: string; mode?: string } = {}) =>
  confirmer("fabrication_metiers_terminer", { mode: opts.mode ?? "conversation", elements }, opts);
const statut = (piece: string, metier: number) => value<string>("SELECT statut result FROM fabrication_piece_metiers WHERE piece_id=$1 AND metier_id=$2", [piece, metier]);
const suivi = (sujet: string, contenu: unknown, revision: number, opts: { affaire?: string | null; acteur?: string } = {}) => {
  const affaire = opts.affaire === undefined ? SIGNE : opts.affaire;
  return confirmer("chantier_suivi_enregistrer", { mode: "conversation", affaire_id: affaire, sujet, contenu, revision_attendue: revision }, { affaire, ...(opts.acteur ? { acteur: opts.acteur } : {}) });
};

/** Réglages faits par un administrateur, en personne (sans jeton du connecteur). */
async function agent(code = "assistante_chantier", niveau = 1, plafond = 2) {
  await jeton(ADMIN);
  const r = await appel<string>("SELECT agent_ia_enregistrer(NULL,$1,'Collègue fictif','suivi','',$2,'ia@fictive.test') result", [code, ADMIN]);
  if (!r.ok) throw new Error(r.message);
  await appel("SELECT agent_ia_tache_regler($1,'preparer_relance',$2,$3)::text result", [r.r, niveau, plafond]);
  await appel("SELECT agent_ia_statut($1,'en_service')::text result", [r.r]);
  return r.r;
}
const allumer = () => db.exec("UPDATE feature_flags SET enabled_globally=true WHERE flag_key='agents_ia_v1'");
const travail = (extra: Record<string, unknown> = {}) => ({ mode: "autonomie", agent: "assistante_chantier", affaire_id: SIGNE, tache: "preparer_relance", titre: "Relance fictive",
  resume: "Un brouillon à relire.", contenu: { texte: "Bonjour" }, actions: [{ outil: "ajouter_note_chantier", arguments: { texte: "x" } }], ...extra });
const deposer = (extra: Record<string, unknown> = {}, acteur = ADMIN) => {
  const p = travail(extra);
  return confirmer("travail_ia_deposer", p, { affaire: p.affaire_id as string | null, acteur });
};
const decider = (travail_id: string, decision: string, opts: { acteur?: string; motif?: string | null; affaire?: string | null; mode?: string } = {}) => {
  const affaire = opts.affaire === undefined ? SIGNE : opts.affaire;
  return confirmer("travail_ia_decider", { mode: opts.mode ?? "conversation", travail_id, affaire_id: affaire, decision, motif: opts.motif ?? null }, { affaire, ...(opts.acteur ? { acteur: opts.acteur } : {}) });
};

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
    ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY; ALTER TABLE public.client_contacts ENABLE ROW LEVEL SECURITY; ALTER TABLE public.affaires ENABLE ROW LEVEL SECURITY;
    CREATE POLICY s ON public.clients FOR SELECT TO authenticated USING (true);
    CREATE POLICY s ON public.client_contacts FOR SELECT TO authenticated USING (true);
    CREATE TRIGGER trg_clients_normalize BEFORE INSERT OR UPDATE OF nom ON public.clients FOR EACH ROW EXECUTE FUNCTION tg_clients_normalize();`);
  await db.exec(lire("drizzle/migrations/0191_mcp_charge_affaires.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-charge-affaires-2.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-charge-affaires-2.sql"));
  await db.exec("REVOKE ALL ON FUNCTION public.merge_clients(uuid,uuid) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.merge_clients(uuid,uuid) TO authenticated, service_role");
  await db.exec(lire("drizzle/migrations/0193_charge_affaires_suite_additif.sql"));
  await db.exec(lire("drizzle/migrations/0194_charge_affaires_suite_b.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-chef-projet.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-chef-projet.sql"));
  await db.exec(`REVOKE ALL ON FUNCTION public.mcp_fabrication_ouvert(text) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.mcp_fabrication_ouvert(text) TO service_role;
    CREATE POLICY affaires_banc ON public.affaires FOR SELECT TO authenticated USING (
      user_cap_scope('section.affaires')='all' OR (user_cap_scope('section.affaires')='own' AND charge_affaires_id=auth.uid())
      OR (phase='opportunite' AND current_user_has_capability('section.pipeline_opportunites'))
      OR EXISTS (SELECT 1 FROM affaire_roles r JOIN employes e ON e.id=r.employe_id WHERE r.affaire_id=affaires.id AND e.profile_id=auth.uid()));
    ALTER TABLE public.fabrication_pieces ENABLE ROW LEVEL SECURITY; ALTER TABLE public.fabrication_piece_metiers ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.fabrication_piece_heures ENABLE ROW LEVEL SECURITY; ALTER TABLE public.fabrication_signalements ENABLE ROW LEVEL SECURITY;
    CREATE POLICY l ON public.fabrication_pieces FOR SELECT TO authenticated USING (affaire_id IN (SELECT a.id FROM affaires a WHERE fabrication_droit(a.id,'lire')));
    CREATE POLICY l ON public.fabrication_piece_metiers FOR SELECT TO authenticated USING (piece_id IN (SELECT p.id FROM fabrication_pieces p));
    CREATE POLICY l ON public.fabrication_piece_heures FOR SELECT TO authenticated USING (piece_id IN (SELECT p.id FROM fabrication_pieces p WHERE fabrication_droit(p.affaire_id,'heures')));
    CREATE POLICY l ON public.fabrication_signalements FOR SELECT TO authenticated USING (affaire_id IN (SELECT a.id FROM affaires a WHERE fabrication_droit(a.id,'lire')));`);
  for (const f of REDEFINIES) {
    avant.md5.push(await value<string>(`SELECT md5(pg_get_functiondef('public.${f}'::regprocedure)) result`));
    avant.def.push(await def(f)); avant.acl.push(await acl(f));
  }
  try { await db.exec(B); } catch (e) { avant.gardeSansA = String((e as Error).message); await db.exec("ROLLBACK"); }
  await db.exec(A);
  await db.exec("BEGIN; SET LOCAL check_function_bodies = off");
  await db.exec(`CREATE OR REPLACE FUNCTION public.mcp_fabrication_ouvert(_action text) RETURNS boolean LANGUAGE sql AS $$SELECT false$$`);
  try { await db.exec(B); } catch (e) { avant.gardeModifiee = String((e as Error).message); }
  await db.exec("ROLLBACK");
  const commun = ["api.mcp", "api.mcp.write", "clients.update", "section.pipeline_opportunites", "action.edit_opportunite", "section.fabrication"];
  await db.exec(`INSERT INTO user_roles(user_id,role) VALUES ('${ADMIN}','admin'),('${COM}','commercial'),('${CHEF}','chef_chantier'),('${ATELIER}','atelier_chef'),('${AGENT}','commercial'),('${PROJ}','commercial');
    INSERT INTO role_capabilities(role,capability) SELECT r::app_role, c FROM unnest(ARRAY['admin','commercial']) r, unnest(ARRAY['${commun.join("','")}']) c;
    INSERT INTO role_capabilities(role,capability,scope) VALUES ('admin','section.affaires','all'),('commercial','section.affaires','own'),('chef_chantier','section.affaires','all'),('atelier_chef','section.affaires','metier');
    INSERT INTO mcp_connections VALUES ('${ADMIN}','claude',NULL),('${COM}','claude',NULL),('${PROJ}','claude',NULL),('${AGENT}','claude',NULL),('${CHEF}','claude',NULL);
    INSERT INTO profiles VALUES ('${ADMIN}','Admin Fictif'),('${COM}','Commercial Fictif'),('${PROJ}','Projet Fictif'),('${AGENT}','Compte Agent Fictif');
    INSERT INTO affaires(id,numero,nom,phase,statut_opportunite,charge_affaires_id) VALUES
      ('${OPP}','9001','Opportunité fictive','opportunite','a_faire','${ADMIN}'),
      ('${SIGNE}','6001','Chantier fictif','signe',NULL,'${ADMIN}'),
      ('${AUTRE}','6002','Autre chantier fictif','signe',NULL,'${ADMIN}');
    INSERT INTO employes(id,profile_id,prenom,nom) VALUES ('${u(400)}','${PROJ}','Paul','Fictif');
    INSERT INTO affaire_roles VALUES ('${SIGNE}','responsable_projet','${u(400)}');
    INSERT INTO fabrication_pieces(id,affaire_id,code,nom,quantite,est_groupe,supprime_le) VALUES
      ('${P1}','${SIGNE}','1.1','Comptoir fictif',2,false,NULL),('${P2}','${SIGNE}','1.2','Totem fictif',1,false,NULL),('${GROUPE}','${SIGNE}','1','Stand fictif',1,true,NULL),
      ('${ETRANGERE}','${AUTRE}','9.9','Pièce étrangère',1,false,NULL),('${SUPPRIMEE}','${SIGNE}','1.3','Pièce supprimée',5,false,now());
    INSERT INTO fabrication_piece_metiers(piece_id,metier_id,ordre,statut,termine_le,validation_id) VALUES
      ('${P1}',1,0,'a_faire',NULL,NULL),('${P1}',3,1,'a_faire',NULL,NULL),('${P2}',1,0,'termine','2026-03-02 10:00+01','${u(500)}'),
      ('${GROUPE}',1,0,'a_faire',NULL,NULL),('${ETRANGERE}',1,0,'a_faire',NULL,NULL),('${SUPPRIMEE}',1,0,'a_faire',NULL,NULL);
    INSERT INTO fabrication_piece_heures VALUES ('${P1}',1,1.5),('${P1}',3,2),('${P2}',1,4),('${GROUPE}',1,100),('${SUPPRIMEE}',1,50);
    INSERT INTO fabrication_signalements(id,affaire_id,piece_id,motif,note,cree_par,traite_le) VALUES
      ('${SIG}','${SIGNE}','${P1}','Cote manquante','Voir plan','${ADMIN}',NULL),('${SIG_TRAITE}','${SIGNE}','${P1}','Ancien',NULL,'${ADMIN}',now());
    INSERT INTO sous_traitants(id,nom,type,adresse,siret,tarif_jour_eur,tarif_km_eur,notes) VALUES
      ('${ST}','Transports Fictifs','transport','1 rue Inventée, 94400 Ville-Fictive','12345678900011',500,1.2,'Ponctuel');`);
  await db.exec(B);
  for (const f of REDEFINIES) avant.defB.push(await def(f));
}, 90000);
beforeEach(async () => { await db.exec("BEGIN"); await jeton(ADMIN); });
afterEach(async () => { await db.exec("ROLLBACK"); });
afterAll(async () => { await db.close(); });

describe("Migrations : ajouts seuls, puis redéfinitions gardées", () => {
  it("la partie A ne redéfinit ni ne supprime rien ; la partie B part des définitions lues en base et s'arrête sinon", () => {
    expect(A).not.toMatch(/CREATE OR REPLACE|DROP |ALTER FUNCTION|DELETE FROM|TRUNCATE TABLE/);
    for (const [, t] of A.matchAll(/ALTER TABLE public\.(\w+)/g)) expect(A).toContain(`CREATE TABLE public.${t} (`);
    expect(avant.md5).toEqual(MD5_LUS);
    expect(avant.gardeSansA).toMatch(/Appliquer d'abord la partie A/);
    expect(avant.gardeModifiee).toMatch(/mcp_fabrication_ouvert a changé depuis la lecture de référence : migration arrêtée/);
  });
  it("partie B : propriétaires et droits conservés, uniquement des ajouts", async () => {
    for (const [i, f] of REDEFINIES.entries()) expect(await acl(f)).toBe(avant.acl[i]);
    const [assert_, dispatch, execute, ouvert] = avant.defB as [string, string, string, string];
    expect(assert_.replace(/WHEN _tool IN \('fabrication_metiers_terminer'.*?THEN 'api\.mcp\.write' /, "").replace(/IF _tool='sous_traitant_enregistrer'.*?END IF; /, "")).toBe(avant.def[0]);
    expect(dispatch.replace(/ELSIF _tool='fabrication_metiers_terminer'.*?(?=ELSE RAISE EXCEPTION 'Outil interdit')/, "")).toBe(avant.def[1]);
    expect(execute.replace(/ELSIF _tool IN \('sous_traitant_enregistrer'.*?c\.snapshot:=NULL;\n/s, "")).toBe(avant.def[2]);
    expect(ouvert.replace(",'fabrication_metiers_terminer','fabrication_metier_rouvrir','fabrication_signalement_traiter'", "")).toBe(avant.def[3]);
  });
  it("aucune fonction nouvelle n'est ouverte à la clé publique ; les tables sont en lecture seule ; aucun agent ; drapeau éteint", async () => {
    const noms = [...A.matchAll(/^CREATE FUNCTION public\.(\w+)/gm)].map(m => m[1]!);
    expect(noms.length).toBeGreaterThan(25);
    expect(await value<number>("SELECT count(*)::int result FROM pg_proc WHERE proname=ANY($1::text[]) AND has_function_privilege('anon',oid,'EXECUTE')", [noms])).toBe(0);
    for (const t of ["chantier_suivis", "chantier_suivis_historique", "agents_ia", "agents_ia_taches", "agents_ia_travaux", "agents_ia_journal"]) {
      const d = await value<any>(`SELECT jsonb_build_object('ecrire', has_table_privilege('authenticated','${t}','INSERT') OR has_table_privilege('authenticated','${t}','UPDATE') OR has_table_privilege('authenticated','${t}','DELETE'),
        'anon', has_table_privilege('anon','${t}','SELECT'), 'rls', (SELECT relrowsecurity FROM pg_class WHERE relname='${t}')) result`);
      expect(d).toEqual({ ecrire: false, anon: false, rls: true });
    }
    expect(await nb("agents_ia")).toBe(0);
    expect(await value<boolean>("SELECT enabled_globally result FROM feature_flags WHERE flag_key='agents_ia_v1'")).toBe(false);
  });
});

describe("Avancement et écritures d'atelier", () => {
  it("heures prévues × quantité, groupes et pièces supprimées exclus, date seule, signalements ouverts, aucun nom", async () => {
    const r = await appel<any>("SELECT fabrication_avancement_lire($1) result", [SIGNE]);
    if (!r.ok) throw new Error(r.message);
    const nombres = r.r.metiers.map((m: any) => [m.metier_id, Number(m.pieces_concernees), Number(m.pieces_terminees), Number(m.pieces_a_faire), Number(m.heures_prevues), Number(m.heures_prevues_terminees), m.derniere_validation]);
    expect(nombres).toEqual([[1, 3, 1, 2, 7, 4, "2026-03-02"], [3, 2, 0, 2, 4, 0, null]]);
    expect(r.r.signalements).toHaveLength(1);
    expect(r.r.signalements[0]).toMatchObject({ id: SIG, piece_nom: "Comptoir fictif", motif: "Cote manquante" });
    expect(JSON.stringify(r.r)).not.toMatch(/termine_par|cout|taux|Fictif Paul/);
  });
  it("jeton du connecteur : lecture possible, écriture d'atelier hors confirmation refusée", async () => {
    await jeton(ADMIN, "claude");
    expect((await appel("SELECT fabrication_avancement_lire($1) result", [SIGNE])).ok).toBe(true);
    expect(await echec("SELECT fabrication_terminer($1,1) result", [P1])).toMatch(/accès refusé/);
    expect(await echec("SELECT mcp_fabrication_metiers_terminer_confirme($1,'{\"mode\":\"conversation\",\"elements\":[]}') result", [SIGNE])).toMatch(/hors confirmation/);
  });
  it("termine plusieurs métiers ; un compte d'atelier ne lit pas l'avancement du bureau", async () => {
    const r = await terminer([{ piece_id: P1, metier_id: 1 }, { piece_id: P1, metier_id: 3 }]);
    expect(r).toMatchObject({ statut: "executed", termines: 2, deja_termines: 0 });
    expect(await statut(P1, 3)).toBe("termine");
    await jeton(ATELIER);
    expect(await echec("SELECT fabrication_avancement_lire($1) result", [SIGNE])).toMatch(/accès refusé/);
  });
  it("tout ou rien : une pièce d'une autre affaire annule l'ensemble", async () => {
    const r = await terminer([{ piece_id: P1, metier_id: 1 }, { piece_id: ETRANGERE, metier_id: 1 }]);
    expect(r.error).toMatch(/absente de ce chantier/);
    expect(await statut(P1, 1)).toBe("a_faire");
    const g = await terminer([{ piece_id: P1, metier_id: 1 }, { piece_id: GROUPE, metier_id: 1 }]);
    expect(g.error).toMatch(/pas un groupe/);
    expect(await statut(P1, 1)).toBe("a_faire");
  });
  it("autonomie refusée", async () => {
    expect((await terminer([{ piece_id: P1, metier_id: 1 }], { mode: "autonomie" })).error).toMatch(/autonomie/);
    expect(await statut(P1, 1)).toBe("a_faire");
  });
  it("rouvre avec motif, et refuse une validation qui a changé ou un motif trop court", async () => {
    const p = { mode: "conversation", piece_id: P2, metier_id: 1, validation_id: u(500), motif: "Retouche demandée" };
    expect((await confirmer("fabrication_metier_rouvrir", { ...p, motif: "no" })).error).toMatch(/3 à 300/);
    expect((await confirmer("fabrication_metier_rouvrir", { ...p, validation_id: u(501) })).error).toMatch(/Validation déjà changée/);
    expect(await confirmer("fabrication_metier_rouvrir", p)).toMatchObject({ statut: "executed", rouvert: true });
    expect(await statut(P2, 1)).toBe("a_faire");
  });
  it("traite un signalement une seule fois, avec le droit du bureau ; commercial sans droit de modification refusé", async () => {
    const p = { mode: "conversation", signalement_id: SIG, reponse: "Cote ajoutée au plan" };
    expect((await confirmer("fabrication_signalement_traiter", p, { acteur: COM })).error).toBeTruthy();
    expect(await confirmer("fabrication_signalement_traiter", p)).toMatchObject({ statut: "executed", traite: true });
    expect(await value<string>("SELECT reponse result FROM fabrication_signalements WHERE id=$1", [SIG])).toBe("Cote ajoutée au plan");
    expect((await confirmer("fabrication_signalement_traiter", p)).error).toMatch(/déjà traité/);
  });
});

describe("Sous-traitants", () => {
  const champs = { nom: "Manutention Inventée", type: "manutention", email: "contact@inventee.test", siret: "98765432100017" };
  const enregistrer = (p: Record<string, unknown>, acteur = ADMIN) => confirmer("sous_traitant_enregistrer", { mode: "conversation", sous_traitant_id: null, attendu: null, champs, ...p }, { affaire: null, acteur });
  it("création sans aucun tarif, réponse sans tarif", async () => {
    const r = await enregistrer({});
    expect(r).toMatchObject({ statut: "executed", cree: true });
    expect(JSON.stringify(r)).not.toMatch(/tarif/);
    expect(await value<any>("SELECT jsonb_build_object('j',tarif_jour_eur,'k',tarif_km_eur) result FROM sous_traitants WHERE id=$1", [r.sous_traitant_id])).toEqual({ j: null, k: null });
  });
  it("correction : tarifs intacts ; refusée si la fiche a changé ou si un tarif est glissé dans les champs", async () => {
    const attendu = await value<string>("SELECT updated_at::text result FROM sous_traitants WHERE id=$1", [ST]);
    const p = { sous_traitant_id: ST, attendu, champs: { nom: "Transports Fictifs", type: "transport", telephone: "01 00 00 00 00" } };
    expect((await enregistrer({ ...p, champs: { ...p.champs, tarif_jour_eur: "1" } })).error).toMatch(/Champ interdit/);
    expect((await enregistrer({ ...p, attendu: "2000-01-01T00:00:00Z" })).error).toMatch(/Données changées/);
    expect(await enregistrer(p)).toMatchObject({ statut: "executed", cree: false });
    expect(await value<any>("SELECT jsonb_build_object('t',telephone,'j',tarif_jour_eur,'n',notes) result FROM sous_traitants WHERE id=$1", [ST])).toEqual({ t: "01 00 00 00 00", j: 500, n: "Ponctuel" });
  });
  it("null vide un champ facultatif, jamais le nom ni le type ; le masque « [montant] » ne s'écrit pas", async () => {
    const attendu = await value<string>("SELECT updated_at::text result FROM sous_traitants WHERE id=$1", [ST]);
    const fiche = { nom: "Transports Fictifs", type: "transport" };
    const p = { sous_traitant_id: ST, attendu };
    for (const champs of [{ ...fiche, nom: null }, { ...fiche, type: null }])
      expect((await enregistrer({ ...p, champs })).error).toMatch(/Valeur vide refusée/);
    expect((await enregistrer({ champs: { ...fiche, notes: null } })).error).toMatch(/Valeur vide refusée pour notes/);
    expect((await enregistrer({ ...p, champs: { ...fiche, notes: "Forfait [montant]" } })).error).toMatch(/\[montant\]/);
    expect(await enregistrer({ ...p, champs: { ...fiche, adresse: null, siret: null, notes: null } })).toMatchObject({ statut: "executed", cree: false });
    expect(await value<any>("SELECT jsonb_build_object('a',adresse,'s',siret,'n',notes,'nom',nom,'j',tarif_jour_eur) result FROM sous_traitants WHERE id=$1", [ST]))
      .toEqual({ a: null, s: null, n: null, nom: "Transports Fictifs", j: 500 });
  });
  it("un commercial n'a pas le droit de l'écran : refusé", async () => {
    expect((await enregistrer({}, COM)).error).toMatch(/chef d'équipe ou admin/);
    expect(await nb("sous_traitants")).toBe(1);
  });
});

describe("Suivi partagé d'un chantier", () => {
  it("révision 1 puis 2 ; une révision dépassée est refusée sans rien écrire ; historique conservé", async () => {
    expect(await suivi("plans", { etat: "à dessiner" }, 0)).toMatchObject({ statut: "executed", revision: 1 });
    expect(await suivi("plans", { etat: "envoyés" }, 1)).toMatchObject({ revision: 2 });
    expect((await suivi("plans", { etat: "écrasement" }, 1)).error).toMatch(/Modifié entre-temps : la révision actuelle est 2/);
    expect(await value<any>("SELECT contenu result FROM chantier_suivis WHERE affaire_id=$1 AND sujet='plans'", [SIGNE])).toEqual({ etat: "envoyés" });
    expect(await nb("chantier_suivis_historique")).toBe(2);
    expect(await echecBase("UPDATE chantier_suivis_historique SET revision=9")).toMatch(/ajout seulement/);
    expect(await echecBase("DELETE FROM chantier_suivis_historique")).toMatch(/ajout seulement/);
  });
  it("aucun montant : clés et textes refusés, mots voisins acceptés", async () => {
    for (const contenu of [{ prix: 1 }, { montantHT: 1 }, { lignes: [{ coût_unitaire: 2 }] }, { total_tarifs: 3 }, { Taux: 1 }, { note: "environ 300 €" }, { note: "300EUR" }, { liste: ["quinze euros"] }, { "1 200 €": true }, { note: "Forfait 900 HT" }, { note: "1.250,00 ttc" }, { note: "2\u00a0k H.T." }])
      expect((await suivi("achats", contenu, 0)).error, JSON.stringify(contenu)).toMatch(/Aucun montant dans le suivi/);
    expect(await suivi("achats", { fournisseur: "Europe Bois", pieces: ["moteur", "bateaux"], quantite: 12, note: "Ligne HT à 8 h, tél. 06 12 34 56 78, 3 htm" }, 0)).toMatchObject({ revision: 1 });
    expect(await nb("chantier_suivis")).toBe(1);
  });
  it("chef de projet de l'affaire : oui ; autre commercial : non ; atelier : non ; pas d'écriture directe", async () => {
    expect(await suivi("montage", { jour: "lundi" }, 0, { acteur: PROJ })).toMatchObject({ revision: 1 });
    expect((await suivi("montage", { jour: "mardi" }, 1, { acteur: COM })).error).toMatch(/écriture refusée/);
    await jeton(ATELIER);
    expect(await echec("SELECT chantier_suivi_enregistrer($1,'atelier','{}',0) result", [SIGNE])).toMatch(/écriture refusée/);
    await jeton(ADMIN);
    expect(await echec("INSERT INTO chantier_suivis(affaire_id,sujet,contenu,revision,modifie_par) VALUES ($1,'retro','{}',1,$2) RETURNING id result", [SIGNE, ADMIN])).toMatch(/permission denied/);
    await jeton(ADMIN, "claude");
    expect(await echec("SELECT chantier_suivi_enregistrer($1,'retro','{}',0) result", [SIGNE])).toMatch(/uniquement via confirmation MCP/);
  });
  it("lecture à qui voit l'affaire, et les 50 dernières révisions seulement", async () => {
    for (let r = 0; r < 52; r++) await appel("SELECT chantier_suivi_enregistrer($1,'retro',$2::jsonb,$3) result", [SIGNE, JSON.stringify({ r }), r]);
    const lues = () => appel<number>("SELECT count(*)::int result FROM chantier_suivis_historique");
    expect(await lues()).toEqual({ ok: true, r: 50 });
    await jeton(COM);
    expect(await appel("SELECT count(*)::int result FROM chantier_suivis")).toEqual({ ok: true, r: 0 });
    expect(await lues()).toEqual({ ok: true, r: 0 });
  });
  it("« delais » : une seule ligne, sans affaire ; les autres sujets exigent une affaire", async () => {
    expect(await suivi("delais", { bois: "3 semaines" }, 0, { affaire: null })).toMatchObject({ revision: 1 });
    expect(await suivi("delais", { bois: "4 semaines" }, 1, { affaire: null })).toMatchObject({ revision: 2 });
    expect(await nb("chantier_suivis", "sujet='delais'")).toBe(1);
    expect((await suivi("delais", {}, 0)).error).toMatch(/seul sujet sans affaire/);
    expect((await suivi("retro", {}, 0, { affaire: null })).error).toMatch(/seul sujet sans affaire/);
    expect((await suivi("delais", {}, 2, { affaire: null, acteur: PROJ })).error).toMatch(/écriture refusée/);
  });
});

describe("Collègues IA : réglages", () => {
  it("seul un administrateur en personne crée et règle un agent", async () => {
    for (const [sub, client] of [[COM, undefined], [ADMIN, "claude"]] as const) {
      await jeton(sub, client);
      expect(await echec("SELECT agent_ia_enregistrer(NULL,'intrus','Intrus','','',NULL,NULL) result")).toMatch(/Réservé à un administrateur/);
      expect(await echec("SELECT agents_ia_tout_suspendre()::text result")).toMatch(/Réservé à un administrateur/);
    }
  });
  it("mise en service impossible sans responsable ; « fait seul » réservé à la liste fermée", async () => {
    const r = await appel<string>("SELECT agent_ia_enregistrer(NULL,'trieuse','Trieuse','','',NULL,NULL) result");
    if (!r.ok) throw new Error(r.message);
    expect(await echec("SELECT agent_ia_statut($1,'en_service')::text result", [r.r])).toMatch(/personne qui en répond/);
    expect(await echec("SELECT agent_ia_tache_regler($1,'preparer_devis',3,5)::text result", [r.r])).toMatch(/sans accord d'une personne/);
    expect(await echecBase(`INSERT INTO agents_ia_taches(agent_id,tache,niveau) VALUES ('${r.r}','signer_devis',3)`)).toMatch(/agents_ia_taches_seul/);
    expect((await appel("SELECT agent_ia_tache_regler($1,'trier_demandes',3,5)::text result", [r.r])).ok).toBe(true);
  });
  it("aucune suppression, même par la base", async () => {
    const id = await agent();
    expect(await echecBase(`DELETE FROM agents_ia_taches WHERE agent_id='${id}'`)).toMatch(/aucune suppression/);
    expect(await echecBase(`DELETE FROM agents_ia WHERE id='${id}'`)).toMatch(/aucune suppression/);
  });
  it("un compte d'agent ne change ni niveau, ni responsable, ni statut, même devenu administrateur", async () => {
    const id = await agent();
    await db.exec(`UPDATE agents_ia SET compte_user_id=NULL; SELECT set_config('request.jwt.claim.sub','',false)`);
    await db.exec(`UPDATE agents_ia SET compte_user_id='${AGENT}' WHERE id='${id}'`);
    await db.exec(`UPDATE user_roles SET role='admin' WHERE user_id='${AGENT}'`);
    await jeton(AGENT);
    for (const sql of ["SELECT agent_ia_tache_regler($1,'preparer_relance',2,500)::text result", "SELECT agent_ia_statut($1,'suspendu')::text result",
      "SELECT agent_ia_enregistrer($1,'assistante_chantier','x','','',NULL,NULL)::text result"]) expect(await echec(sql, [id])).toMatch(/Réservé à un administrateur/);
    expect(await echecBase(`UPDATE agents_ia SET responsable_id='${COM}' WHERE id='${id}'`)).toMatch(/Réservé à un administrateur/);
  });
});

describe("Collègues IA : journal des réglages", () => {
  const journal = () => value<any[]>("SELECT coalesce(jsonb_agg(jsonb_build_object('e',evenement,'a',avant,'p',apres,'qui',fait_par,'agent',agent_id IS NOT NULL) ORDER BY fait_le), '[]'::jsonb) result FROM agents_ia_journal");
  it("création, fiche, statut, niveau et « Tout suspendre » tracés avec avant, après et auteur ; rien si rien ne change", async () => {
    const id = await agent("assistante_chantier", 1, 2);
    await jeton(ADMIN);
    const fiche = "SELECT agent_ia_enregistrer($1,'assistante_chantier',$2,'suivi','',$3,'ia@fictive.test')::text result";
    await appel(fiche, [id, "Nouveau nom", ADMIN]);
    await appel(fiche, [id, "Nouveau nom", ADMIN]);
    await appel("SELECT agent_ia_tache_regler($1,'preparer_relance',2,5)::text result", [id]);
    await appel("SELECT agent_ia_tache_regler($1,'preparer_relance',2,5)::text result", [id]);
    await appel("SELECT agent_ia_statut($1,'en_service')::text result", [id]);
    await allumer(); await jeton(ADMIN);
    await appel("SELECT agents_ia_tout_suspendre()::text result");
    const l = await journal();
    expect(l.map((x) => x.e)).toEqual(["cree", "niveau", "statut", "modifie", "niveau", "tout_suspendre"]);
    expect(l.every((x) => x.qui === ADMIN)).toBe(true);
    expect(l[0]).toMatchObject({ a: null, p: { nom: "Collègue fictif" } });
    expect(l[2]).toMatchObject({ a: { statut: "projet" }, p: { statut: "en_service" } });
    expect(l[3]).toMatchObject({ a: { nom: "Collègue fictif" }, p: { nom: "Nouveau nom" } });
    expect(l[4]).toMatchObject({ a: { niveau: 1, plafond_jour: 2 }, p: { niveau: 2, plafond_jour: 5 } });
    expect(l[5]).toMatchObject({ agent: false, a: { allume: true }, p: { allume: false } });
  });
  it("ni modification ni effacement, même par la base ; lu par les seuls administrateurs ; aucune écriture directe", async () => {
    await agent();
    for (const sql of ["UPDATE agents_ia_journal SET fait_par=gen_random_uuid()", "DELETE FROM agents_ia_journal", "TRUNCATE agents_ia_journal"])
      expect(await echecBase(sql), sql).toMatch(/ajout seulement/);
    const vus = () => appel<number>("SELECT count(*)::int result FROM agents_ia_journal");
    await jeton(ADMIN); expect(await vus()).toEqual({ ok: true, r: 3 });
    for (const qui of [COM, PROJ, ATELIER]) { await jeton(qui); expect(await vus()).toEqual({ ok: true, r: 0 }); }
    await jeton(ADMIN);
    expect(await echec("INSERT INTO agents_ia_journal(evenement,fait_par) VALUES ('tout_suspendre',$1) RETURNING id result", [ADMIN])).toMatch(/permission denied/);
  });
});

describe("Collègues IA : dépôt et décision", () => {
  it("drapeau éteint : aucun dépôt et aucune décision", async () => {
    await agent();
    expect((await deposer()).error).toMatch(/désactivés : aucun dépôt/);
    await allumer();
    const d = await deposer();
    await db.exec("UPDATE feature_flags SET enabled_globally=false, enabled_for_roles='{admin}' WHERE flag_key='agents_ia_v1'");
    expect((await decider(d.travail_id, "accepte")).error).toMatch(/désactivés : aucune décision/);
  });
  it("dépôt en autonomie accepté, à valider ; décision en autonomie refusée ; accepter n'exécute rien", async () => {
    await agent(); await allumer();
    const d = await deposer();
    expect(d).toMatchObject({ statut: "executed" });
    expect(await value<string>("SELECT statut result FROM agents_ia_travaux WHERE id=$1", [d.travail_id])).toBe("a_valider");
    expect((await decider(d.travail_id, "accepte", { mode: "autonomie" })).error).toMatch(/autonomie/);
    expect(await decider(d.travail_id, "accepte")).toMatchObject({ statut: "executed", execute: false });
    expect(await nb("opportunite_actions")).toBe(0);
    expect((await decider(d.travail_id, "refuse", { motif: "Trop tard" })).error).toMatch(/déjà décidé/);
    expect(await echecBase(`UPDATE agents_ia_travaux SET statut='a_valider' WHERE id='${d.travail_id}'`)).toMatch(/la trace ne se modifie pas/);
    expect(await echecBase(`DELETE FROM agents_ia_travaux WHERE id='${d.travail_id}'`)).toMatch(/aucune suppression/);
  });
  it("niveau 0, plafond du jour, tâche inconnue et agent hors service refusent le dépôt", async () => {
    const id = await agent("assistante_chantier", 1, 2); await allumer();
    expect((await deposer({ tache: "autre_chose" })).error).toMatch(/non prévue/);
    await deposer(); await deposer();
    expect((await deposer()).error).toMatch(/Plafond du jour atteint/);
    await jeton(ADMIN);
    await appel("SELECT agent_ia_tache_regler($1,'preparer_relance',0,20)::text result", [id]);
    expect((await deposer()).error).toMatch(/niveau 0/);
    await jeton(ADMIN);
    await appel("SELECT agent_ia_tache_regler($1,'preparer_relance',1,20)::text result", [id]);
    await appel("SELECT agent_ia_statut($1,'suspendu')::text result", [id]);
    expect((await deposer()).error).toMatch(/pas en service/);
  });
  it("actions mal formées ou portant une confirmation refusées", async () => {
    await agent(); await allumer();
    expect((await deposer({ actions: [{ outil: "x", arguments: {}, autre: 1 }] })).error).toMatch(/mal formée/);
    expect((await deposer({ actions: [{ outil: "devis_finaliser", arguments: { confirmation_id: "c" } }] })).error).toMatch(/jamais de confirmation/);
    expect(await nb("agents_ia_travaux")).toBe(0);
  });
  it("aucun montant dans un travail : titre, résumé, contenu, arguments des actions et motif", async () => {
    await agent("assistante_chantier", 1, 20); await allumer();
    for (const extra of [{ titre: "Relance 1 200 €" }, { resume: "Environ 450 EUR" }, { titre: "Forfait 900 HT" }, { contenu: { lignes: [{ texte: "900 TTC" }] } },
      { actions: [{ outil: "ajouter_note_chantier", arguments: { texte: "Forfait 900 HT" } }] }, { contenu: { montant: 3 } }, { contenu: { texte: "35€/h" } },
      { actions: [{ outil: "budget_client_enregistrer", arguments: { montant_ht: 1200 } }] }, { actions: [{ outil: "x_note", arguments: {} }, { outil: "ajouter_note_chantier", arguments: { texte: "300 euros" } }] }])
      expect((await deposer(extra)).error, JSON.stringify(extra)).toMatch(/Aucun montant dans un travail IA/);
    expect(await nb("agents_ia_travaux")).toBe(0);
    const d = await deposer();
    expect((await decider(d.travail_id, "refuse", { motif: "Trop cher : 900 €" })).error).toMatch(/Aucun montant dans un travail IA/);
    expect((await decider(d.travail_id, "accepte", { motif: "Vu pour 900 EUR" })).error).toMatch(/Aucun montant dans un travail IA/);
    expect((await decider(d.travail_id, "refuse", { motif: "Forfait 900 HT trop élevé" })).error).toMatch(/Aucun montant dans un travail IA/);
    expect(await value<string>("SELECT statut result FROM agents_ia_travaux WHERE id=$1", [d.travail_id])).toBe("a_valider");
  });
  it("un compte d'agent dépose pour lui seul et ne décide jamais", async () => {
    const id = await agent(); await agent("autre_agent"); await allumer();
    await db.exec(`SELECT set_config('request.jwt.claim.sub','',false); UPDATE agents_ia SET compte_user_id='${AGENT}' WHERE id='${id}'; UPDATE affaires SET charge_affaires_id='${AGENT}' WHERE id='${SIGNE}'`);
    expect((await deposer({ agent: "autre_agent" }, AGENT)).error).toMatch(/Dépôt refusé/);
    const d = await deposer({}, AGENT);
    expect(d).toMatchObject({ statut: "executed" });
    expect((await decider(d.travail_id, "accepte", { acteur: AGENT })).error).toMatch(/ne décide jamais/);
    await db.exec(`SELECT set_config('request.jwt.claim.sub','${AGENT}',false)`);
    expect(await echecBase(`UPDATE agents_ia_travaux SET statut='accepte', decide_par='${AGENT}', decide_le=now() WHERE id='${d.travail_id}'`)).toMatch(/ne décide jamais/);
    expect(await value<string>("SELECT statut result FROM agents_ia_travaux WHERE id=$1", [d.travail_id])).toBe("a_valider");
  });
  it("qui décide : chef de projet oui, commercial étranger non ; refus motivé ; travail expiré indécidable", async () => {
    await agent("assistante_chantier", 1, 20); await allumer();
    const d = await deposer();
    expect((await decider(d.travail_id, "accepte", { acteur: COM })).error).toBeTruthy();
    expect((await decider(d.travail_id, "refuse", { acteur: PROJ })).error).toMatch(/Motif obligatoire/);
    expect(await decider(d.travail_id, "refuse", { acteur: PROJ, motif: "Hors sujet" })).toMatchObject({ statut: "executed" });
    const vieux = await value<string>(`INSERT INTO agents_ia_travaux(agent_id,affaire_id,tache,titre,resume,contenu,prepare_par,expire_le)
      SELECT id,'${SIGNE}','preparer_relance','Ancien','x','{}','${ADMIN}', now() - interval '1 day' FROM agents_ia LIMIT 1 RETURNING id result`);
    expect((await decider(vieux, "accepte")).error).toMatch(/expiré/);
  });
  it("travaux lisibles à qui voit l'affaire ; sans affaire, aux administrateurs seulement ; agents lisibles par tous", async () => {
    await agent("assistante_chantier", 1, 20); await allumer();
    await deposer(); await deposer({ affaire_id: null });
    const vus = () => appel<number>("SELECT count(*)::int result FROM agents_ia_travaux");
    await jeton(ADMIN); expect(await vus()).toEqual({ ok: true, r: 2 });
    await jeton(PROJ); expect(await vus()).toEqual({ ok: true, r: 1 });
    await jeton(COM); expect(await vus()).toEqual({ ok: true, r: 0 });
    expect(await appel("SELECT count(*)::int result FROM agents_ia")).toEqual({ ok: true, r: 1 });
    await db.exec(`UPDATE user_roles SET status='desactive' WHERE user_id='${COM}'`);
    expect(await appel("SELECT count(*)::int result FROM agents_ia")).toEqual({ ok: true, r: 0 });
  });
  it("« Tout suspendre » coupe le drapeau sans toucher aux agents", async () => {
    await agent(); await allumer();
    await jeton(ADMIN);
    expect((await appel("SELECT agents_ia_tout_suspendre()::text result")).ok).toBe(true);
    expect(await value<boolean>("SELECT agents_ia_actifs() result")).toBe(false);
    expect(await value<string>("SELECT statut result FROM agents_ia")).toBe("en_service");
    expect((await deposer()).error).toMatch(/désactivés/);
  });
});

describe("Partie A seule", () => {
  it("les lectures marchent, les écritures du connecteur attendent la partie B", async () => {
    await db.exec("SAVEPOINT a");
    await db.exec("SET LOCAL check_function_bodies = off");
    // Retour aux quatre définitions d'avant B, dans cet essai seulement.
    for (const d of avant.def) await db.exec(`${d};`);
    expect(await appel("SELECT mcp_chef_projet_pret() result")).toEqual({ ok: true, r: false });
    expect(await appel("SELECT chef_projet_lectures_pretes() result")).toEqual({ ok: true, r: true });
    expect((await appel("SELECT fabrication_avancement_lire($1) result", [SIGNE])).ok).toBe(true);
    for (const [outil, affaire] of [["fabrication_metiers_terminer", SIGNE], ["chantier_suivi_enregistrer", SIGNE], ["travail_ia_deposer", null], ["sous_traitant_enregistrer", null]] as const)
      expect((await confirmer(outil, { mode: "conversation" }, { affaire })).error).toMatch(/Outil ou droit métier refusé/);
    await db.exec("ROLLBACK TO SAVEPOINT a");
  });
  it("après B, le témoin des écritures est vrai", async () => {
    expect(await value<boolean>("SELECT mcp_chef_projet_pret() result")).toBe(true);
  });
});
