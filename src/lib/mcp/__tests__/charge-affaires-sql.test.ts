import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { cleNomClient, empreinteClient } from "../charge-affaires";

// Proposition exacte docs/propositions/mcp-charge-affaires-a-approuver.sql sur PostgreSQL jetable (en mémoire), données fictives ;
// chaque essai est annulé. Les quatre fonctions redéfinies partent de leur définition lue en base le 26/12/2026 (garde MD5).
let db: PGlite;
const lire = (f: string) => readFileSync(f, "utf8");
const PROPOSITION = lire("docs/propositions/mcp-charge-affaires-a-approuver.sql");
const REFERENCE = lire("src/lib/mcp/__tests__/sql/reference-avant-charge-affaires.sql");
const MD5 = { "mcp_assert_write(text)": "31c97c0b5422a24b3b7537ece946ef1e", "mcp_dispatch_write(text,jsonb,uuid,uuid)": "7d68d74cc994ce922c07b06a4a38a39f",
  "devis_marquer_envoye(uuid,date,text,text)": "032c35e868aeec5d2e87baf00e6aa467", "devis_signer_version(uuid,date,boolean)": "cdb252fe55461c5838c0e64493d154e0" };
const REDEFINIES = Object.keys(MD5);
// Partie C : redéfinie pour fermer l'appel direct par un jeton du connecteur.
const CLASSEMENT = "affaire_document_categoriser(uuid,text,text,text)", MD5_CLASSEMENT = "b34a6dc67ebf13556fae06695a2f0b0b";
const ADMIN = "00000000-0000-0000-0000-000000000001", COM = "00000000-0000-0000-0000-000000000002", CHEF = "00000000-0000-0000-0000-000000000003";
const OPP = "00000000-0000-0000-0000-000000000010", SIGNE = "00000000-0000-0000-0000-000000000011", AUTRE = "00000000-0000-0000-0000-000000000012";
const CLIENT = "00000000-0000-0000-0000-000000000020", ETRANGER = "00000000-0000-0000-0000-000000000021", CONTACT = "00000000-0000-0000-0000-000000000022";
const DOC = "00000000-0000-0000-0000-000000000030", DOC2 = "00000000-0000-0000-0000-000000000031", DOC_AUTRE = "00000000-0000-0000-0000-000000000032";
const F1 = "00000000-0000-0000-0000-000000000040", F2 = "00000000-0000-0000-0000-000000000041", GROUPE = "00000000-0000-0000-0000-000000000042";
const V1 = "00000000-0000-0000-0000-000000000050", V2 = "00000000-0000-0000-0000-000000000051", OPTION = "00000000-0000-0000-0000-000000000052", BROUILLON = "00000000-0000-0000-0000-000000000053";
const SIREN = "732829320", SIRET_OK = "73282932000074";
const avant: { md5: Record<string, string>; acl: Record<string, string>; garde: string; gardeC: string; creeeMalgreGarde: number } = { md5: {}, acl: {}, garde: "", gardeC: "", creeeMalgreGarde: -1 };

async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  const row = rows[0]; if (!row) throw new Error("Résultat absent"); return row.result;
}
const jeton = (sub: string, client?: string) => db.exec(`SELECT set_config('request.jwt.claim.sub','${sub}',false); SELECT set_config('request.jwt.claims','${JSON.stringify({ role: "authenticated", ...(client ? { client_id: client } : {}) })}',false);`);
const acl = (f: string) => value<string>(`SELECT proowner::regrole::text||' '||coalesce(proacl::text,'') result FROM pg_proc WHERE oid='public.${f}'::regprocedure`);
/** Exécute sous un compte connecté (comme l'interface de données) ; un refus annule seulement cet essai. */
async function sous<T>(fn: () => Promise<T>) {
  await db.exec("SAVEPOINT s; SET ROLE authenticated");
  try { const r = await fn(); await db.exec("RESET ROLE; RELEASE SAVEPOINT s"); return { ok: true as const, r }; }
  catch (e) { await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s; RESET ROLE"); return { ok: false as const, message: String((e as Error).message) }; }
}
const echec = async (sql: string, args: unknown[] = []) => { const r = await sous(() => db.query(sql, args)); return r.ok ? null : r.message; };

/** Le circuit réel : aperçu (mcp_write_preview) puis confirmation (mcp_execute_write_locked → mcp_dispatch_write). */
async function apercu(outil: string, p: Record<string, unknown>, affaire = OPP, acteur = ADMIN) {
  await jeton(acteur, "claude");
  const snapshot = await value<string>("SELECT updated_at::text result FROM affaires WHERE id=$1", [affaire]);
  return sous(() => value<{ confirmation_id: string }>("SELECT mcp_write_preview($1,'hash',$2::jsonb,$3,NULL,$4,'{}'::jsonb) result", [outil, JSON.stringify(p), affaire, snapshot]));
}
const executer = async (cid: string, outil: string, p: Record<string, unknown>) =>
  sous(() => value<Record<string, any>>("SELECT mcp_execute_write_locked($1,$2,'hash',$3::jsonb,'{}'::jsonb) result", [cid, outil, JSON.stringify(p)]));
async function confirmer(outil: string, p: Record<string, unknown>, affaire = OPP, acteur = ADMIN) {
  const a = await apercu(outil, p, affaire, acteur);
  if (!a.ok) return { error: a.message } as Record<string, any>;
  const r = await executer(a.r.confirmation_id, outil, p);
  return (r.ok ? r.r : { error: r.message }) as Record<string, any>;
}
const etatDevis = async (affaire = OPP, acteur = ADMIN) => { await jeton(acteur, "claude"); return value<any>("SELECT mcp_devis_affaire_etat($1) result", [affaire]); };
const etatClient = async (id = CLIENT) => { await jeton(ADMIN, "claude"); return value<{ empreinte: string }>("SELECT mcp_client_etat($1) result", [id]); };
const etatDocs = async (ids: string[]) => { await jeton(ADMIN, "claude"); return value<any>("SELECT mcp_documents_etat($1,$2::uuid[]) result", [OPP, ids]); };
const affaire = (id = OPP) => value<any>("SELECT to_jsonb(a) result FROM affaires a WHERE id=$1", [id]);
const statut = (id: string) => value<string>("SELECT statut_redaction::text result FROM devis WHERE id=$1", [id]);
const nb = (t: string, where = "true") => value<number>(`SELECT count(*)::int result FROM ${t} WHERE ${where}`);
const aujourdhui = () => value<string>("SELECT current_date::text result");

async function charge(outil: string, extra: Record<string, unknown> = {}, affaireId = OPP) {
  return { mode: "conversation", ...extra, empreinte_devis: (await etatDevis(affaireId)).empreinte };
}
const corriger = async (champs: Record<string, unknown>, contacts: unknown[] = [], client = CLIENT) =>
  ({ ...(await charge("client_enregistrer")), client_id: client, champs, contacts, empreinte_client: (await etatClient(client)).empreinte });
const creer = async (champs: Record<string, unknown>, rattacher = false, contacts: unknown[] = []) => ({ ...(await charge("client_enregistrer")), rattacher, champs, contacts });
const signer = async (extra: Record<string, unknown> = {}) => ({ ...(await charge("opportunite_signer")), devis_id: V2, date_signature: await aujourdhui(), code: "6100", chef_projet_id: CHEF, dessinateur_id: null, bon_de_commande: null, ...extra });
const BON = async () => ({ numero: "BC-2026-001", date_reception: await aujourdhui(), mentions_facture: "Référence fictive 42", document_id: DOC });

beforeAll(async () => {
  db = new PGlite({ extensions: { unaccent } });
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-charge-affaires.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-charge-affaires-reel.sql"));
  await db.exec(REFERENCE);
  await db.exec(`ALTER FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) OWNER TO mcp_business_rls;
    GRANT USAGE ON SCHEMA public, auth, extensions TO anon, authenticated, service_role; GRANT CREATE ON SCHEMA public TO mcp_business_rls;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated; REVOKE ALL ON public.mcp_write_dispatch_context FROM authenticated;
    REVOKE ALL ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) TO service_role;
    REVOKE ALL ON FUNCTION public.mcp_assert_write(text) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.mcp_assert_write(text) TO authenticated, service_role;
    CREATE TRIGGER trg_clients_controle_pennylane BEFORE INSERT OR UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION clients_controle_pennylane();
    CREATE TRIGGER trg_clients_normalize BEFORE INSERT OR UPDATE OF nom ON public.clients FOR EACH ROW EXECUTE FUNCTION tg_clients_normalize();
    CREATE TRIGGER trg_guard_affaire_signature BEFORE UPDATE ON public.affaires FOR EACH ROW EXECUTE FUNCTION guard_affaire_signature();
    CREATE TRIGGER trg_guard_devis_staffing_direct BEFORE INSERT OR DELETE OR UPDATE ON public.devis FOR EACH ROW EXECUTE FUNCTION guard_devis_staffing_direct_write();
    ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY; ALTER TABLE public.client_contacts ENABLE ROW LEVEL SECURITY; ALTER TABLE public.affaires ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.affaire_documents ENABLE ROW LEVEL SECURITY; ALTER TABLE public.devis ENABLE ROW LEVEL SECURITY;
    CREATE POLICY s ON public.clients FOR SELECT TO authenticated USING (is_chef_or_admin() OR has_role(auth.uid(),'commercial') OR user_has_capability(auth.uid(),'clients.view'));
    CREATE POLICY i ON public.clients FOR INSERT TO authenticated WITH CHECK (is_chef_or_admin());
    CREATE POLICY u ON public.clients FOR UPDATE TO authenticated USING (user_has_capability(auth.uid(),'clients.update')) WITH CHECK (user_has_capability(auth.uid(),'clients.update'));
    CREATE POLICY b ON public.clients AS RESTRICTIVE FOR UPDATE TO authenticated USING ((auth.jwt()->>'client_id') IS NULL OR CURRENT_USER='mcp_business_rls');
    CREATE POLICY s ON public.client_contacts FOR SELECT TO authenticated USING (is_chef_or_admin() OR has_role(auth.uid(),'commercial') OR user_has_capability(auth.uid(),'clients.view'));
    CREATE POLICY i ON public.client_contacts FOR INSERT TO authenticated WITH CHECK (is_chef_or_admin());
    CREATE POLICY u ON public.client_contacts FOR UPDATE TO authenticated USING (user_has_capability(auth.uid(),'clients.update')) WITH CHECK (user_has_capability(auth.uid(),'clients.update'));
    CREATE POLICY tout ON public.affaires TO authenticated USING (true) WITH CHECK (true);
    CREATE POLICY lecture ON public.affaire_documents FOR SELECT TO authenticated USING (deleted_at IS NULL AND current_user_has_capability('section.affaires'));
    CREATE POLICY chef ON public.devis TO authenticated USING (is_chef_or_admin()) WITH CHECK (is_chef_or_admin());`);
  await db.exec(`REVOKE ALL ON FUNCTION public.${CLASSEMENT} FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.${CLASSEMENT} TO authenticated, service_role;
    ALTER TABLE public.opportunite_actions ENABLE ROW LEVEL SECURITY;
    CREATE POLICY lecture ON public.opportunite_actions FOR SELECT TO authenticated USING (user_has_cap('opportunites.read.all'));
    CREATE POLICY ajout ON public.opportunite_actions FOR INSERT TO authenticated WITH CHECK (user_has_cap('action.edit_opportunite') AND EXISTS (SELECT 1 FROM affaires a
      WHERE a.id=opportunite_actions.affaire_id AND a.phase='opportunite' AND (user_has_cap('opportunites.read.all') OR a.charge_affaires_id=auth.uid())));
    CREATE POLICY jeton ON public.opportunite_actions AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((auth.jwt()->>'client_id') IS NULL OR CURRENT_USER='mcp_business_rls');`);
  for (const f of [...REDEFINIES, CLASSEMENT]) { avant.md5[f] = await value<string>(`SELECT md5(pg_get_functiondef('public.${f}'::regprocedure)) result`); avant.acl[f] = await acl(f); }
  // Garde : une des quatre fonctions modifiée → la proposition s'arrête avant toute création.
  await db.exec("BEGIN; SET LOCAL check_function_bodies = off");
  await db.exec(REFERENCE.replace("Envoi réservé à l''application", "Envoi réservé à l''application."));
  try { await db.exec(PROPOSITION); } catch (e) { avant.garde = String((e as Error).message); }
  await db.exec("ROLLBACK");
  await db.exec("BEGIN; SET LOCAL check_function_bodies = off");
  await db.exec(`CREATE OR REPLACE FUNCTION public.affaire_document_categoriser(_id uuid, _categorie text, _nom_lisible text, _source text) RETURNS boolean LANGUAGE sql AS $$SELECT false$$`);
  try { await db.exec(PROPOSITION); } catch (e) { avant.gardeC = String((e as Error).message); }
  await db.exec("ROLLBACK");
  avant.creeeMalgreGarde = await value<number>("SELECT count(*)::int result FROM pg_proc WHERE proname IN ('mcp_outil_en_cours','bon_commande_enregistrer','devis_objets_rechercher')");
  await db.exec("RESET check_function_bodies");
  await db.exec(PROPOSITION);
  const caps = ["api.mcp", "api.mcp.write", "clients.view", "clients.update", "section.affaires", "devis.rediger", "devis.view", "action.sign_opportunite", "action.edit_opportunite"];
  await db.exec(`INSERT INTO user_roles VALUES ('${ADMIN}','admin'),('${COM}','commercial'),('${CHEF}','chef_chantier');
    INSERT INTO role_capabilities(role,capability) SELECT r::app_role, c FROM unnest(ARRAY['admin','commercial']) r, unnest(ARRAY['${caps.join("','")}']) c;
    UPDATE role_capabilities SET scope='own' WHERE role='commercial' AND capability='section.affaires';
    INSERT INTO mcp_connections VALUES ('${ADMIN}','claude',NULL),('${COM}','claude',NULL);
    INSERT INTO profiles VALUES ('${CHEF}','Chef Fictif'),('${ADMIN}','Admin Fictif');
    INSERT INTO clients(id,nom,adresse,code_postal,ville,emails_facturation) VALUES ('${CLIENT}','Société Fictive','1 rue Inventée','75001','Paris',ARRAY['compta@fictive.test']),
      ('${ETRANGER}','Autre Entreprise','2 rue Inventée','69001','Lyon','{}');
    INSERT INTO client_contacts(id,client_id,prenom,nom,email) VALUES ('${CONTACT}','${CLIENT}','Camille','Inventée','camille@fictive.test');
    INSERT INTO affaires(id,numero,nom,phase,statut_opportunite,typologie_future,client_id,client,charge_affaires_id) VALUES
      ('${OPP}','9001','Opportunité fictive','opportunite','a_faire','fabrication','${CLIENT}','Société Fictive','${ADMIN}'),
      ('${SIGNE}','6001','Chantier fictif','signe',NULL,NULL,NULL,NULL,'${ADMIN}'),('${AUTRE}','6002','Autre fictif','signe',NULL,NULL,NULL,NULL,'${ADMIN}');
    INSERT INTO affaire_documents(id,affaire_id,filename) VALUES ('${DOC}','${OPP}','bon.pdf'),('${DOC2}','${OPP}','plan.pdf'),('${DOC_AUTRE}','${AUTRE}','autre.pdf');
    INSERT INTO devis_familles VALUES ('${F1}','${GROUPE}'),('${F2}','${GROUPE}');
    SELECT set_config('app.devis_rpc','on',false);
    INSERT INTO devis(id,affaire_id,numero,version,revision,famille_id,statut_redaction,montant_ht,client_id) VALUES
      ('${V1}','${OPP}','9001-01-R1',1,1,'${F1}','valide',1000,'${CLIENT}'),('${V2}','${OPP}','9001-01-R2',2,2,'${F1}','transfere',1200,'${CLIENT}'),
      ('${OPTION}','${OPP}','9001-02-R1',3,1,'${F2}','valide',300,'${CLIENT}'),('${BROUILLON}','${AUTRE}','6002-01-R1',1,1,NULL,'brouillon',50,'${CLIENT}');
    SELECT set_config('app.devis_rpc','',false);`);
}, 60000);
beforeEach(async () => { await db.exec("BEGIN"); await jeton(ADMIN); });
afterEach(async () => { await db.exec("ROLLBACK"); });
afterAll(async () => { await db.close(); });

describe("Migration : garde MD5 et droits", () => {
  it("le banc part exactement des définitions de référence, et la garde arrête tout si l'une a changé", async () => {
    for (const f of REDEFINIES) expect(avant.md5[f]).toBe(MD5[f as keyof typeof MD5]);
    expect(avant.garde).toMatch(/devis_marquer_envoye a changé depuis la lecture de référence : migration arrêtée/);
    expect(avant.creeeMalgreGarde).toBe(0);
    await db.exec("SAVEPOINT rejeu");
    let message = ""; try { await db.exec(PROPOSITION); } catch (e) { message = String((e as Error).message); }
    await db.exec("ROLLBACK TO SAVEPOINT rejeu; RELEASE SAVEPOINT rejeu");
    expect(message).toMatch(/a changé depuis la lecture de référence/);
  });
  it("partie C : même garde MD5, propriétaire et droits conservés, un seul ajout", async () => {
    expect(avant.md5[CLASSEMENT]).toBe(MD5_CLASSEMENT);
    expect(avant.gardeC).toMatch(/affaire_document_categoriser a changé depuis la lecture de référence : migration arrêtée/);
    expect(await acl(CLASSEMENT)).toBe(avant.acl[CLASSEMENT]);
    const apres = await value<string>(`SELECT pg_get_functiondef('public.${CLASSEMENT}'::regprocedure) result`);
    const sansAjout = apres.replace("  PERFORM mcp_assert_legacy_oauth_write('affaire_document_categoriser');\n", "");
    expect(sansAjout).not.toBe(apres);
    expect(await value<string>("SELECT md5($1) result", [sansAjout])).toBe(MD5_CLASSEMENT);
  });
  it("fonctions redéfinies : propriétaire et droits conservés ; fonctions nouvelles : jamais anonymes", async () => {
    for (const f of REDEFINIES) expect(await acl(f)).toBe(avant.acl[f]);
    expect(await acl("mcp_dispatch_write(text,jsonb,uuid,uuid)")).toMatch(/^mcp_business_rls /);
    const nouvelles = [...PROPOSITION.matchAll(/^CREATE FUNCTION public\.(\w+)/gm)].map(m => m[1]!);
    expect(nouvelles).toHaveLength(15);
    const d = await value<any[]>(`SELECT jsonb_agg(jsonb_build_object('nom',proname,'anon',has_function_privilege('anon',oid,'EXECUTE'),'auth',has_function_privilege('authenticated',oid,'EXECUTE'),
      'public',EXISTS(SELECT 1 FROM aclexplode(proacl) a WHERE a.grantee=0),'definer',prosecdef)) result FROM pg_proc WHERE proname=ANY($1::text[])`, [nouvelles]);
    expect(d).toHaveLength(15);
    for (const f of d) expect(f).toMatchObject({ anon: false, auth: true, public: false });
    expect(d.filter(f => f.definer).map(f => f.nom).sort()).toEqual(["bon_commande_annuler", "bon_commande_enregistrer", "devis_objets_rechercher", "mcp_client_etat", "mcp_devis_affaire_etat", "mcp_documents_etat", "mcp_outil_en_cours", "mcp_signature_contexte"]);
    const t = await value<any>(`SELECT jsonb_build_object('lire',has_table_privilege('authenticated','affaire_bons_commande','SELECT'),'inserer',has_table_privilege('authenticated','affaire_bons_commande','INSERT'),
      'modifier',has_table_privilege('authenticated','affaire_bons_commande','UPDATE'),'supprimer',has_table_privilege('authenticated','affaire_bons_commande','DELETE'),'anon',has_table_privilege('anon','affaire_bons_commande','SELECT'),
      'rls',(SELECT relrowsecurity FROM pg_class WHERE relname='affaire_bons_commande'),'montant',(SELECT count(*) FROM information_schema.columns WHERE table_name='affaire_bons_commande' AND column_name ~ 'montant|prix|total|ht')) result`);
    expect(t).toEqual({ lire: true, inserer: false, modifier: false, supprimer: false, anon: false, rls: true, montant: 0 });
  });
  it("mcp_assert_write : les six outils ont leur droit, les autres sont intacts", async () => {
    await jeton(ADMIN, "claude");
    const cap = (t: string) => value<string>("SELECT mcp_assert_write($1) result", [t]);
    expect(await cap("client_enregistrer")).toBe("clients.update");
    expect(await cap("documents_affaire_classer")).toBe("section.affaires");
    expect(await cap("devis_finaliser")).toBe("devis.rediger");
    expect(await cap("devis_marquer_envoye")).toBe("devis.rediger");
    expect(await cap("opportunite_signer")).toBe("action.sign_opportunite");
    expect(await cap("bon_de_commande_enregistrer")).toBe("section.affaires");
    expect(await cap("devis_remplir")).toBe("devis.rediger");
    expect(await cap("fabrication_pieces_ajouter")).toBe("section.affaires");
    await jeton(COM, "claude");
    expect(await cap("bon_de_commande_enregistrer")).toBe("devis.rediger");
    await db.exec("SAVEPOINT s"); await expect(cap("outil_inconnu")).rejects.toThrow(/Outil ou droit métier refusé/); await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s");
  });
});

describe("Refus des jetons OAuth hors confirmation : toujours actif", () => {
  const contexte = async (outil: string, user = ADMIN) => {
    await db.query("INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),$1,$2,'claude')", [outil, user]);
  };
  const envoyer = () => echec("SELECT devis_marquer_envoye($1,current_date,'mail',NULL)", [V1]);
  const signerDirect = () => echec("SELECT devis_signer_version($1,current_date)", [V1]);
  it("envoi et signature : refusés à un jeton sans contexte, avec le contexte d'un autre outil ou d'un autre compte", async () => {
    await jeton(ADMIN, "claude");
    expect(await envoyer()).toMatch(/Envoi réservé à l'application/);
    expect(await signerDirect()).toMatch(/Signature réservée à l'application/);
    for (const [outil, user] of [["devis_finaliser", ADMIN], ["opportunite_signer", ADMIN], ["devis_marquer_envoye", COM]] as const) {
      await db.exec("SAVEPOINT c"); await contexte(outil, user);
      expect(await envoyer()).toMatch(/Envoi réservé à l'application/);
      await db.exec("ROLLBACK TO SAVEPOINT c; RELEASE SAVEPOINT c");
    }
    await db.exec("SAVEPOINT c"); await contexte("devis_marquer_envoye");
    expect(await signerDirect()).toMatch(/Signature réservée à l'application/);
    await db.exec("ROLLBACK TO SAVEPOINT c; RELEASE SAVEPOINT c");
    expect(await echec("SELECT devis_marquer_envoye($1,current_date)", [V1])).toMatch(/Envoi réservé à l'application/);
    expect(await statut(V1)).toBe("valide");
  });
  it("l'application (sans jeton OAuth) envoie et signe comme avant", async () => {
    await jeton(ADMIN);
    expect(await echec("SELECT devis_marquer_envoye($1,current_date,'mail',NULL)", [V1])).toBeNull();
    expect(await statut(V1)).toBe("transfere");
  });
  it("bons de commande, signature et fonctions d'écriture du connecteur : refusés hors confirmation", async () => {
    await jeton(ADMIN, "claude");
    expect(await echec("SELECT bon_commande_enregistrer($1,'X1',current_date)", [OPP])).toMatch(/uniquement via confirmation MCP/);
    expect(await echec("SELECT bon_commande_annuler($1,'motif')", [OPP])).toMatch(/uniquement via confirmation MCP/);
    expect(await echec("SELECT sign_opportunite($1,'6100',NULL,NULL)", [OPP])).toMatch(/uniquement via confirmation MCP/);
    for (const f of ["mcp_client_enregistrer", "mcp_documents_affaire_classer", "mcp_devis_finaliser_confirme", "mcp_devis_marquer_envoye_confirme", "mcp_opportunite_signer_confirme", "mcp_bon_de_commande_confirme"])
      expect(await echec(`SELECT ${f}($1,'{"mode":"conversation"}'::jsonb)`, [OPP])).toMatch(/hors confirmation refusée/);
    expect(await echec("INSERT INTO affaire_bons_commande(affaire_id,numero,date_reception,created_by) VALUES($1,'X',current_date,$2)", [OPP, ADMIN])).toMatch(/permission denied/);
    expect(await nb("affaire_bons_commande")).toBe(0);
  });
  it("autonomie refusée par chaque fonction SQL, même dans une confirmation", async () => {
    const outils = ["client_enregistrer", "documents_affaire_classer", "devis_finaliser", "devis_marquer_envoye", "opportunite_signer", "bon_de_commande_enregistrer"];
    for (const outil of outils) {
      const out = await confirmer(outil, { mode: "autonomie" });
      expect(out.error).toMatch(/Refusé en autonomie/);
    }
    expect((await affaire()).phase).toBe("opportunite");
  });
});

describe("opportunite_signer : tout en une fois", () => {
  it("signature complète : gagné, version signée, autres remplacées, option non retenue, bon de commande, nouveau numéro", async () => {
    const p = await signer({ bon_de_commande: await BON() });
    const a = await apercu("opportunite_signer", p);
    if (!a.ok) throw new Error(a.message);
    expect((await affaire()).phase).toBe("opportunite");
    const out = await executer(a.r.confirmation_id, "opportunite_signer", p);
    if (!out.ok) throw new Error(out.message);
    expect(out.r).toMatchObject({ statut: "executed", ancien_numero: "9001", numero: "6100", devis_signe: "9001-01-R2", versions_remplacees: 1, options_non_retenues: 1 });
    expect(await affaire()).toMatchObject({ phase: "signe", numero: "6100", code_opportunite: "9001", statut_opportunite: null, statut: "en_cours", chef_projet_id: CHEF });
    expect([await statut(V1), await statut(V2), await statut(OPTION)]).toEqual(["remplace", "signe", "remplace"]);
    expect(await value<any>("SELECT jsonb_build_object('n',numero,'d',devis_id,'doc',document_id,'par',created_by) result FROM affaire_bons_commande")).toEqual({ n: "BC-2026-001", d: V2, doc: DOC, par: ADMIN });
    expect(await nb("mcp_audit_log", "statut='executed' AND tool='opportunite_signer'")).toBe(1);
    // Rejouer la même confirmation : même réponse, aucune seconde écriture.
    const rejeu = await executer(a.r.confirmation_id, "opportunite_signer", p);
    expect(rejeu.ok && rejeu.r).toMatchObject({ idempotent: true, numero: "6100" });
    expect(await nb("affaire_bons_commande")).toBe(1);
  });
  const notes = () => value<any>("SELECT coalesce(jsonb_agg(jsonb_build_object('type',type,'texte',texte,'auteur',auteur_id)),'[]') result FROM opportunite_actions WHERE affaire_id=$1 AND texte LIKE 'Accord du client%'", [OPP]);
  it("sans devis_id : la date de l'accord est tracée dans le suivi, au nom de la personne", async () => {
    const date = await value<string>("SELECT (current_date - 3)::text result");
    expect(await confirmer("opportunite_signer", await signer({ devis_id: null, date_signature: date }))).toMatchObject({ statut: "executed", numero: "6100", devis_signe: null });
    const [a, m, j] = date.split("-");
    expect(await notes()).toEqual([{ type: "note_interne", texte: `Accord du client daté du ${j}/${m}/${a}, sans version de devis signée dans Staffing`, auteur: ADMIN }]);
    expect(await statut(V2)).toBe("transfere");
  });
  it("avec devis_id : pas de note d'accord ; signature refusée : aucune note", async () => {
    expect((await confirmer("opportunite_signer", await signer({ devis_id: null, code: "6002" }))).error).toBeTruthy();
    expect(await notes()).toEqual([]);
    expect(await confirmer("opportunite_signer", await signer())).toMatchObject({ statut: "executed" });
    expect(await notes()).toEqual([]);
  });
  it("tout ou rien : un bon de commande en double annule aussi la signature", async () => {
    await jeton(ADMIN); await db.query("SELECT bon_commande_enregistrer($1,'bc-2026-001',current_date)", [OPP]);
    const out = await confirmer("opportunite_signer", await signer({ bon_de_commande: await BON() }));
    expect(out.error).toMatch(/déjà enregistré/);
    expect((await affaire()).statut_opportunite).toBe("a_faire");
    expect([await statut(V1), await statut(V2)]).toEqual(["valide", "transfere"]);
  });
  it("devis modifié depuis l'aperçu, code pris, affaire perdue ou signée : refusés sans rien écrire", async () => {
    const p = await signer();
    await db.exec(`SELECT set_config('app.devis_rpc','on',true); UPDATE devis SET updated_at=now()+interval '1 second' WHERE id='${V1}'; SELECT set_config('app.devis_rpc','',true)`);
    expect((await confirmer("opportunite_signer", p)).error).toMatch(/ont changé/);
    expect((await confirmer("opportunite_signer", await signer({ code: "6001" }))).error).toMatch(/déjà utilisé/);
    expect((await confirmer("opportunite_signer", await signer({ devis_id: BROUILLON }))).error).toMatch(/Devis absent/);
    await db.query("UPDATE affaires SET statut_opportunite='perdu' WHERE id=$1", [OPP]);
    expect((await confirmer("opportunite_signer", await signer())).error).toMatch(/perdue ou clôturée/);
    expect((await confirmer("opportunite_signer", { ...(await charge("opportunite_signer", {}, SIGNE)), date_signature: await aujourdhui(), code: "6101" }, SIGNE)).error).toMatch(/déjà signée/);
    expect((await affaire()).phase).toBe("opportunite");
    expect(await statut(V2)).toBe("transfere");
  });
  it("affaire modifiée depuis l'aperçu : confirmation refusée par le circuit commun", async () => {
    const p = await signer(); const a = await apercu("opportunite_signer", p); if (!a.ok) throw new Error(a.message);
    await db.query("UPDATE affaires SET updated_at=now()+interval '1 second' WHERE id=$1", [OPP]);
    const out = await executer(a.r.confirmation_id, "opportunite_signer", p);
    expect(out.ok && out.r.error).toMatch(/Données changées/);
  });
  it("prochain code : calculé pour qui peut signer, refusé sinon ; code saisi contrôlé", async () => {
    await jeton(COM, "claude");
    const ctx = await value<any>("SELECT mcp_signature_contexte(6,'6001',$1,NULL) result", [CHEF]);
    expect(ctx).toMatchObject({ prochain: "6003", libre: false, chef: { nom: "Chef Fictif" }, dessinateur: null });
    expect((await value<any>("SELECT mcp_signature_contexte(4,NULL,NULL,NULL) result")).prochain).toBe("4000");
    await jeton(CHEF);
    expect(await echec("SELECT mcp_signature_contexte(6,NULL,NULL,NULL)")).toMatch(/Droit de signer/);
  });
});

describe("devis_finaliser et devis_marquer_envoye", () => {
  const finaliser = async (empreinte: string, confirmer_avertissements = false) => ({ ...(await charge("devis_finaliser", {}, AUTRE)), devis_id: BROUILLON, confirmer_avertissements, empreinte_controles: empreinte });
  const controles = () => value<any>("SELECT devis_controles_lire($1) result", [BROUILLON]);
  it("finalisation par la fonction existante, puis envoi, chacun par confirmation", async () => {
    await jeton(ADMIN, "claude");
    const ctl = await controles();
    expect((await confirmer("devis_finaliser", await finaliser("autre"), AUTRE)).error).toMatch(/a changé/);
    expect(await confirmer("devis_finaliser", await finaliser(ctl.empreinte), AUTRE)).toMatchObject({ statut: "executed", statut_redaction: "valide", numero: "6002-01-R1" });
    expect(await statut(BROUILLON)).toBe("valide");
    expect(await nb("devis_mcp_journal", "outil='devis_finaliser' AND statut='execute'")).toBe(1);
    const envoi = { ...(await charge("devis_marquer_envoye", {}, AUTRE)), devis_id: BROUILLON, date_envoi: await aujourdhui(), canal: "mail", note: "Envoi fictif" };
    expect(await confirmer("devis_marquer_envoye", envoi, AUTRE)).toMatchObject({ statut: "executed", numero: "6002-01-R1" });
    expect(await statut(BROUILLON)).toBe("transfere");
    expect(await nb("opportunite_actions", "type='devis_envoye'")).toBe(1);
  });
  it("avertissements non confirmés : refusés par la fonction existante", async () => {
    await db.query("INSERT INTO essai_controles VALUES ($1,0,2)", [BROUILLON]);
    await jeton(ADMIN, "claude");
    const ctl = await controles();
    expect((await confirmer("devis_finaliser", await finaliser(ctl.empreinte), AUTRE)).error).toMatch(/Confirmez les avertissements/);
    expect(await statut(BROUILLON)).toBe("brouillon");
  });
});

describe("client_enregistrer", () => {
  const client = (id = CLIENT) => value<any>("SELECT to_jsonb(c) result FROM clients c WHERE id=$1", [id]);
  it("correction de la fiche et des contacts, ajout d'un contact, rien de supprimé", async () => {
    const out = await confirmer("client_enregistrer", await corriger({ siret: SIRET_OK, ville: "Vitry", emails_facturation: ["factures@fictive.test"] },
      [{ contact_id: CONTACT, fonction: "Achats" }, { prenom: "Sacha", nom: "Inventé", email: "sacha@fictive.test" }]));
    expect(out).toMatchObject({ statut: "executed", cree: false, contacts: 2, rattache: false });
    expect(await client()).toMatchObject({ siret: SIRET_OK, siren: SIREN, ville: "Vitry", adresse: "1 rue Inventée", emails_facturation: ["factures@fictive.test"] });
    expect(await nb("client_contacts", `client_id='${CLIENT}'`)).toBe(2);
    expect(await value<string>("SELECT fonction result FROM client_contacts WHERE id=$1", [CONTACT])).toBe("Achats");
  });
  it("valeur non conforme : refusée, jamais effacée en silence", async () => {
    for (const champs of [{ siret: "12345678900000" }, { code_postal: "ABC" }, { emails_facturation: ["pas-un-email"] }]) {
      expect((await confirmer("client_enregistrer", await corriger(champs))).error).toMatch(/Valeur non conforme|serait effacée/);
    }
    expect(await client()).toMatchObject({ siret: null, code_postal: "75001", emails_facturation: ["compta@fictive.test"], notes: null });
    expect((await confirmer("client_enregistrer", await corriger({ ville: "" }))).error).toMatch(/Valeur vide refusée/);
    expect((await confirmer("client_enregistrer", await corriger({ numero_compte_client: "411X" }))).error).toMatch(/Champ interdit/);
  });
  it("client étranger à l'affaire et fiche modifiée depuis l'aperçu : refusés", async () => {
    expect((await confirmer("client_enregistrer", await corriger({ ville: "Nice" }, [], ETRANGER))).error).toMatch(/ni celui de l'affaire/);
    const p = await corriger({ ville: "Nice" });
    await db.query("UPDATE client_contacts SET telephone='0100000000' WHERE id=$1", [CONTACT]);
    expect((await confirmer("client_enregistrer", p)).error).toMatch(/ont changé/);
    expect((await client()).ville).toBe("Paris");
  });
  it("création, rattachement sur opportunité ; doublons de nom ou de SIREN refusés", async () => {
    expect((await confirmer("client_enregistrer", await creer({ nom: "société  fictive" }))).error).toMatch(/porte déjà ce nom/);
    await db.query("UPDATE clients SET siren=$1 WHERE id=$2", [SIREN, ETRANGER]);
    expect((await confirmer("client_enregistrer", await creer({ nom: "Nouvelle Société", siren: SIREN }))).error).toMatch(/SIREN/);
    expect((await confirmer("client_enregistrer", await creer({ nom: "Nouvelle Société" }, true))).error).toMatch(/finalisé, envoyé ou signé/);
    await db.exec(`SELECT set_config('app.devis_rpc','on',true); UPDATE devis SET statut_redaction='brouillon' WHERE affaire_id='${OPP}'; SELECT set_config('app.devis_rpc','',true)`);
    const out = await confirmer("client_enregistrer", await creer({ nom: "Nouvelle Société", ville: "Ivry", pays: "FR" }, true, [{ nom: "Contact Fictif" }]));
    expect(out).toMatchObject({ statut: "executed", cree: true, rattache: true, contacts: 1 });
    expect(await affaire()).toMatchObject({ client_id: out.client_id, client: "Nouvelle Société" });
    expect(await client(out.client_id)).toMatchObject({ created_by: ADMIN, conditions_paiement: "Paiement sous 30 jours", nom_normalise: "nouvelle soci t " });
  });
  it("commercial : peut corriger, pas créer un client ni ajouter un contact (règles actuelles)", async () => {
    await db.query("UPDATE affaires SET charge_affaires_id=$1 WHERE id=$2", [COM, OPP]);
    const creation = { mode: "conversation", rattacher: false, champs: { nom: "Refusée" }, contacts: [], empreinte_devis: (await etatDevis(OPP, COM)).empreinte };
    expect((await confirmer("client_enregistrer", creation, OPP, COM)).error).toMatch(/réservée aux chefs/);
    expect(await nb("clients")).toBe(2);
  });
  it("empreinte et nom normalisé : le code calcule exactement comme la base", async () => {
    await db.query("UPDATE clients SET raison_sociale='Fictive SAS', emails_facturation=ARRAY['a@x.test','b@x.test'], tva_intracom=NULL WHERE id=$1", [CLIENT]);
    await db.query("INSERT INTO client_contacts(client_id,prenom,actif) VALUES($1,'Éloïse',false)", [CLIENT]);
    const contacts = await value<any[]>("SELECT jsonb_agg(to_jsonb(c)) result FROM client_contacts c WHERE client_id=$1", [CLIENT]);
    expect(empreinteClient(await client(), contacts)).toBe((await etatClient()).empreinte);
    for (const nom of ["Société  Fictive", "  S.A.S. L'Été & Fils  ", "ACME-2000", ""]) expect(cleNomClient(nom)).toBe(await value<string>("SELECT normalize_client_name($1) result", [nom]));
  });
});

describe("documents_affaire_classer", () => {
  const classer = async (documents: any[]) => ({ mode: "conversation", documents, empreinte: (await etatDocs(documents.map(d => d.document_id))).empreinte });
  const direct = () => echec("SELECT affaire_document_categoriser($1,'visuel',NULL,'humain')", [DOC]);
  const categorie = () => value<string | null>("SELECT categorie result FROM affaire_documents WHERE id=$1", [DOC]);
  it("classement direct : l'application (sans jeton du connecteur) fonctionne comme avant", async () => {
    await jeton(ADMIN);
    expect(await direct()).toBeNull();
    expect(await categorie()).toBe("visuel");
  });
  it("classement direct : un jeton du connecteur hors confirmation est refusé, quelle que soit la source", async () => {
    await jeton(ADMIN, "claude");
    for (const source of ["humain", "ia", "regle"])
      expect(await echec("SELECT affaire_document_categoriser($1,'visuel',NULL,$2)", [DOC, source])).toMatch(/uniquement via confirmation MCP \(affaire_document_categoriser\)/);
    expect(await categorie()).toBeNull();
  });
  it("classement par documents_affaire_classer (confirmation) : fonctionne toujours", async () => {
    expect(await confirmer("documents_affaire_classer", await classer([{ document_id: DOC, categorie: "visuel" }]))).toMatchObject({ statut: "executed", nombre: 1 });
    expect(await categorie()).toBe("visuel");
  });
  it("catégories posées avec la source « humain », nom lisible facultatif", async () => {
    const out = await confirmer("documents_affaire_classer", await classer([{ document_id: DOC, categorie: "offre_fournisseur", nom_lisible: "Bon signé" }, { document_id: DOC2, categorie: "plan" }]));
    expect(out).toMatchObject({ statut: "executed", nombre: 2 });
    expect(await value<any>("SELECT jsonb_agg(jsonb_build_object('c',categorie,'s',categorie_source,'n',nom_lisible) ORDER BY id) result FROM affaire_documents WHERE affaire_id=$1", [OPP]))
      .toEqual([{ c: "offre_fournisseur", s: "humain", n: "Bon signé" }, { c: "plan", s: "humain", n: null }]);
  });
  it("document d'une autre affaire, retiré, catégorie inconnue ou classement changé : refusés", async () => {
    expect((await confirmer("documents_affaire_classer", await classer([{ document_id: DOC_AUTRE, categorie: "plan" }]))).error).toMatch(/absent ou retiré/);
    expect((await confirmer("documents_affaire_classer", await classer([{ document_id: DOC, categorie: "logistique" }]))).error).toMatch(/Catégorie invalide/);
    const p = await classer([{ document_id: DOC, categorie: "plan" }]);
    await db.query("UPDATE affaire_documents SET categorie='autre' WHERE id=$1", [DOC]);
    expect((await confirmer("documents_affaire_classer", p)).error).toMatch(/ont changé/);
  });
});

describe("bons de commande", () => {
  const enregistrer = async (extra: Record<string, unknown> = {}) => ({ mode: "conversation", devis_id: V2, ...(await BON()), note: null, ...extra });
  it("enregistré par confirmation ; doublon insensible à la casse et aux espaces ; documents et devis d'une autre affaire refusés", async () => {
    expect(await confirmer("bon_de_commande_enregistrer", await enregistrer())).toMatchObject({ statut: "executed", numero: "BC-2026-001" });
    expect((await confirmer("bon_de_commande_enregistrer", await enregistrer({ numero: "  bc-2026-001 " }))).error).toMatch(/déjà enregistré/);
    expect((await confirmer("bon_de_commande_enregistrer", await enregistrer({ numero: "B2", document_id: DOC_AUTRE }))).error).toMatch(/Document absent/);
    expect((await confirmer("bon_de_commande_enregistrer", await enregistrer({ numero: "B3", devis_id: BROUILLON }))).error).toMatch(/Devis absent/);
    expect((await confirmer("bon_de_commande_enregistrer", await enregistrer({ numero: "B4", date_reception: "2999-01-01" }))).error).toMatch(/futur/);
    expect(await nb("affaire_bons_commande")).toBe(1);
  });
  it("annulation avec motif obligatoire, sans suppression ; le numéro redevient libre ; lecture par les droits Affaires", async () => {
    await jeton(ADMIN);
    const { r } = await sous(() => value<any>("SELECT bon_commande_enregistrer($1,'BC9',current_date) result", [OPP])) as { r: any };
    expect(await echec("SELECT bon_commande_annuler($1,'  ')", [r.bon_commande_id])).toMatch(/Motif d'annulation obligatoire/);
    expect(await echec("SELECT bon_commande_annuler($1,'Erreur de saisie')", [r.bon_commande_id])).toBeNull();
    expect(await echec("SELECT bon_commande_annuler($1,'Encore')", [r.bon_commande_id])).toMatch(/déjà annulé/);
    expect(await echec("SELECT bon_commande_enregistrer($1,'BC9',current_date)", [OPP])).toBeNull();
    expect(await nb("affaire_bons_commande")).toBe(2);
    const lu = await sous(() => nb("affaire_bons_commande")); expect(lu.ok && lu.r).toBe(2);
    await jeton(CHEF);
    const sansDroit = await sous(() => nb("affaire_bons_commande")); expect(sansDroit.ok && sansDroit.r).toBe(0);
    expect(await echec("SELECT bon_commande_enregistrer($1,'BC10',current_date)", [OPP])).toMatch(/Droits insuffisants/);
  });
});

describe("devis_objets_rechercher", () => {
  const L = (n: number) => `00000000-0000-0000-0000-0000000001${String(n).padStart(2, "0")}`;
  const semer = () => db.exec(`INSERT INTO devis_postes_ref(id,code) VALUES ('${L(90)}','construction'),('${L(91)}','peinture');
    INSERT INTO devis_lignes(id,devis_id,type,libelle,quantite,descriptif_client,longueur_mm,largeur_mm,hauteur_mm,finition,supprime_le) VALUES
      ('${L(1)}','${V2}','objet','Comptoirs d''accueil courbés',2,'${"Plateau stratifié. ".repeat(90)}',2000,600,1100,'Laqué blanc',NULL),
      ('${L(2)}','${V1}','objet','Comptoir ancienne version',1,NULL,NULL,NULL,NULL,NULL,NULL),
      ('${L(3)}','${BROUILLON}','objet','Estrade',1,'Devant le comptoir d''accueil',NULL,NULL,NULL,NULL,NULL),
      ('${L(4)}','${OPTION}','option','Meuble bas',1,'Sans rapport',NULL,NULL,NULL,'comptoir',NULL),
      ('${L(5)}','${V2}','objet','Comptoir supprimé',1,NULL,NULL,NULL,NULL,NULL,now()),
      ('${L(6)}','${V2}','commentaire','Comptoir en commentaire',1,NULL,NULL,NULL,NULL,NULL,NULL);
    INSERT INTO devis_heures(ligne_id,poste_id,heures,par_unite,taux_vente,cout_revient,montant_force,supprime_le) VALUES
      ('${L(1)}','${L(90)}',10,false,987.65,876.54,765.43,NULL),('${L(1)}','${L(90)}',1,true,987.65,876.54,NULL,NULL),
      ('${L(1)}','${L(91)}',4,true,987.65,876.54,NULL,NULL),('${L(1)}','${L(91)}',100,true,987.65,876.54,NULL,now());
    INSERT INTO devis_materiaux(ligne_id,materiau_id,designation,epaisseur_mm,quantite,unite,prix_achat,coefficient,ordre,supprime_le)
      SELECT '${L(1)}', NULL, 'MDF ' || i, 19, i, 'm2', 654.32, 543.21, i, CASE WHEN i = 1 THEN now() END FROM generate_series(1,15) i;`);
  const chercher = async (q: string, cotes: (number | null)[] = [null, null, null], limit = 20) =>
    (await value<{ rows: any[] }>("SELECT devis_objets_rechercher($1,$2,$3,$4,$5) result", [q, ...cotes, limit])).rows;
  const ids = (rows: any[]) => rows.map(r => r.ligne_id);
  const signer = (id: string) => db.exec(`SELECT set_config('app.devis_rpc','on',true); UPDATE devis SET statut_redaction='signe' WHERE id='${id}'; SELECT set_config('app.devis_rpc','',true);`);

  it("une version par famille : la plus récente, sauf si une autre est signée ; sans famille, le devis lui-même", async () => {
    await semer();
    expect(ids(await chercher("comptoir"))).toEqual(expect.arrayContaining([L(1), L(3), L(4)].slice(0, 1)));
    expect(ids(await chercher("comptoir"))).not.toContain(L(2));
    await signer(V1);
    const apres = ids(await chercher("comptoir"));
    expect(apres).toContain(L(2));
    expect(apres).not.toContain(L(1));
  });
  it("mots sans accents ni pluriel ; gardé avec un mot au libellé ou la moitié des mots ailleurs ; lignes supprimées et commentaires exclus", async () => {
    await semer();
    // Estrade : les deux mots dans le descriptif. Meuble bas : un mot sur deux, dans la finition.
    expect(ids(await chercher("COMPTOIR accueils"))).toEqual([L(1), L(3), L(4)]);
    // Un mot sur trois, hors libellé : écarté.
    expect(ids(await chercher("comptoir vitrine lumineuse"))).toEqual([L(1)]);
    expect(await chercher("zz !")).toEqual([]);
  });
  it("score : 70 pour les mots, 20 pour la taille, 5 pour les heures, 5 si signé", async () => {
    await semer();
    const score = async (q: string, cotes?: (number | null)[]) => (await chercher(q, cotes)).find(r => r.ligne_id === L(1))!.score;
    expect(await score("comptoir courbe")).toBe(75);                         // 70 + 5 (heures)
    expect(await score("comptoir courbe", [1000, 600, null])).toBe(90);      // + 20 × (0,5 + 1) / 2
    expect(await score("comptoir stratifié", [2000, 600, 1100])).toBe(72);   // 70 × 4/6 + 20 + 5
    await signer(V2);
    expect(await score("comptoir courbe", [2000, null, null])).toBe(100);
  });
  it("heures pour un exemplaire, 12 matières au plus, champs exacts et aucun montant", async () => {
    await semer();
    const [r] = await chercher("comptoir courbe");
    expect(Object.keys(r).sort()).toEqual(["affaire_id", "affaire_nom", "affaire_numero", "date_devis", "descriptif", "devis_id", "devis_numero", "finition", "hauteur_mm", "heures", "largeur_mm", "libelle", "ligne_id", "longueur_mm", "materiaux", "quantite", "score", "statut", "type"]);
    expect(r).toMatchObject({ devis_id: V2, devis_numero: "9001-01-R2", statut: "transfere", affaire_numero: "9001", affaire_nom: "Opportunité fictive", type: "objet", heures: { construction: 6, peinture: 4 } });
    expect(r.descriptif).toHaveLength(1200);
    expect(r.materiaux).toHaveLength(12);
    expect(r.materiaux[0]).toEqual({ materiau_id: null, designation: "MDF 2", epaisseur_mm: 19, quantite: 2, unite: "m2" });
    expect(JSON.stringify(r)).not.toMatch(/987\.65|876\.54|765\.43|654\.32|543\.21|prix|taux|cout|coefficient|montant/);
    expect((await chercher("comptoir", undefined, 1))).toHaveLength(1);
    expect((await chercher("comptoir", undefined, 0))).toHaveLength(1);
  });
  it("droits : devis.rediger ou devis.parametres ; jeton du connecteur avec connexion active seulement ; jamais anonyme", async () => {
    await semer();
    const appel = () => echec("SELECT devis_objets_rechercher('comptoir',NULL,NULL,NULL,5)");
    for (const [user, client] of [[ADMIN, undefined], [ADMIN, "claude"], [COM, "claude"]] as const) { await jeton(user, client); expect(await appel()).toBeNull(); }
    await jeton(CHEF); expect(await appel()).toMatch(/Accès aux objets chiffrés refusé/);
    await jeton(ADMIN, "autre-client"); expect(await appel()).toMatch(/refusé/);
    await jeton(ADMIN, "claude"); await db.exec("UPDATE mcp_connections SET revoked_at=now()"); expect(await appel()).toMatch(/refusé/);
    const droits = await acl("devis_objets_rechercher(text,numeric,numeric,numeric,integer)");
    expect(droits).not.toMatch(/anon=|\{=X|,=X/);
  });
});
