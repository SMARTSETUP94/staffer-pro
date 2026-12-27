import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";

// Les deux propositions « chargé d'affaires, suite » exécutées telles quelles sur PostgreSQL jetable, après la migration 0191.
// Partie A seule d'abord, puis A + B. Données fictives ; chaque essai est annulé.
let db: PGlite;
const lire = (f: string) => readFileSync(f, "utf8");
const A = lire("docs/propositions/mcp-charge-affaires-2-a-additif.sql");
const B = lire("docs/propositions/mcp-charge-affaires-2-b-a-approuver.sql");
const REDEFINIES = ["mcp_assert_write(text)", "mcp_dispatch_write(text,jsonb,uuid,uuid)", "mcp_execute_write_locked(uuid,text,text,jsonb,jsonb)", "merge_clients(uuid,uuid)"];
const MD5_LUS = ["64e479dce7896ce66c7992db10bd2a54", "9d83abf6a3886803a2084493e09f509a", "57480c09fc554cf418bf3e6b84f3c20e", "437be79e79dc1d95c6319c48dfa1ba3f"];

const ADMIN = "00000000-0000-0000-0000-000000000001", COM = "00000000-0000-0000-0000-000000000002", ATELIER = "00000000-0000-0000-0000-000000000004";
const OPP = "00000000-0000-0000-0000-000000000010", SIGNE = "00000000-0000-0000-0000-000000000011", STOCK = "00000000-0000-0000-0000-000000000013";
const CLIENT = "00000000-0000-0000-0000-000000000020", AUTRE_CLIENT = "00000000-0000-0000-0000-000000000021";
const DEVIS = "00000000-0000-0000-0000-000000000050", BROUILLON = "00000000-0000-0000-0000-000000000051";
const avant: { md5: string[]; acl: string[]; gardeSansA: string; gardeModifiee: string } = { md5: [], acl: [], gardeSansA: "", gardeModifiee: "" };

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
const nb = (t: string, where = "true") => value<number>(`SELECT count(*)::int result FROM ${t} WHERE ${where}`);
const jour = (decalage = 0) => value<string>(`SELECT ((now() AT TIME ZONE 'Europe/Paris')::date + ${decalage})::text result`);

async function confirmer(outil: string, p: Record<string, unknown>, opts: { affaire?: string | null; snapshot?: string | null; acteur?: string; modifie?: Record<string, unknown> } = {}) {
  const affaire = opts.affaire === undefined ? OPP : opts.affaire;
  await jeton(opts.acteur ?? ADMIN, "claude");
  const snapshot = opts.snapshot !== undefined ? opts.snapshot : affaire ? await value<string>("SELECT updated_at::text result FROM affaires WHERE id=$1", [affaire]) : null;
  const a = await appel<{ confirmation_id: string }>("SELECT mcp_write_preview($1,'hash',$2::jsonb,$3,NULL,$4,'{}'::jsonb) result", [outil, JSON.stringify(p), affaire, snapshot]);
  if (!a.ok) return { error: a.message } as Record<string, any>;
  const r = await appel<Record<string, any>>("SELECT mcp_execute_write_locked($1,$2,'hash',$3::jsonb,'{}'::jsonb) result", [a.r.confirmation_id, outil, JSON.stringify(opts.modifie ?? p)]);
  return { ...(r.ok ? r.r : { error: r.message }), confirmation_id: a.r.confirmation_id } as Record<string, any>;
}

beforeAll(async () => {
  db = new PGlite({ extensions: { unaccent } });
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-charge-affaires.sql"));
  await db.exec("ALTER TYPE public.app_role ADD VALUE 'atelier_chef'");
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-charge-affaires-reel.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-charge-affaires.sql"));
  await db.exec(`ALTER FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) OWNER TO mcp_business_rls;
    GRANT USAGE ON SCHEMA public, auth, extensions TO anon, authenticated, service_role; GRANT CREATE ON SCHEMA public TO mcp_business_rls;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated; REVOKE ALL ON public.mcp_write_dispatch_context FROM authenticated;
    REVOKE ALL ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) TO service_role;
    REVOKE ALL ON FUNCTION public.mcp_assert_write(text) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.mcp_assert_write(text) TO authenticated, service_role;
    ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY; ALTER TABLE public.client_contacts ENABLE ROW LEVEL SECURITY; ALTER TABLE public.affaires ENABLE ROW LEVEL SECURITY;
    CREATE POLICY s ON public.clients FOR SELECT TO authenticated USING (true);
    CREATE POLICY i ON public.clients FOR INSERT TO authenticated WITH CHECK (is_chef_or_admin());
    CREATE POLICY s ON public.client_contacts FOR SELECT TO authenticated USING (true);
    CREATE POLICY i ON public.client_contacts FOR INSERT TO authenticated WITH CHECK (is_chef_or_admin());
    CREATE POLICY tout ON public.affaires TO authenticated USING (true) WITH CHECK (true);
    CREATE TRIGGER trg_clients_controle_pennylane BEFORE INSERT OR UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION clients_controle_pennylane();
    CREATE TRIGGER trg_clients_normalize BEFORE INSERT OR UPDATE OF nom ON public.clients FOR EACH ROW EXECUTE FUNCTION tg_clients_normalize();`);
  // La migration 0191 telle qu'appliquée : c'est l'état de départ du lot.
  await db.exec(lire("drizzle/migrations/0191_mcp_charge_affaires.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-charge-affaires-2.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-charge-affaires-2.sql"));
  await db.exec("REVOKE ALL ON FUNCTION public.merge_clients(uuid,uuid) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.merge_clients(uuid,uuid) TO authenticated, service_role");
  for (const f of REDEFINIES) {
    avant.md5.push(await value<string>(`SELECT md5(pg_get_functiondef('public.${f}'::regprocedure)) result`));
    avant.acl.push(await value<string>(`SELECT proowner::regrole::text||' '||coalesce(proacl::text,'') result FROM pg_proc WHERE oid='public.${f}'::regprocedure`));
  }
  try { await db.exec(B); } catch (e) { avant.gardeSansA = String((e as Error).message); await db.exec("ROLLBACK"); }
  await db.exec(A);
  await db.exec("BEGIN; SET LOCAL check_function_bodies = off");
  await db.exec(`CREATE OR REPLACE FUNCTION public.merge_clients(source_id uuid, target_id uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$`);
  try { await db.exec(B); } catch (e) { avant.gardeModifiee = String((e as Error).message); }
  await db.exec("ROLLBACK");
  const caps = ["api.mcp", "api.mcp.write", "clients.view", "clients.update", "clients.merge", "section.affaires", "devis.rediger", "devis.view", "action.edit_opportunite",
    "section.pipeline_opportunites", "opportunites.read.all"];
  await db.exec(`INSERT INTO user_roles VALUES ('${ADMIN}','admin'),('${COM}','commercial'),('${ATELIER}','atelier_chef');
    INSERT INTO role_capabilities(role,capability) SELECT r::app_role, c FROM unnest(ARRAY['admin','commercial']) r, unnest(ARRAY['${caps.join("','")}']) c;
    INSERT INTO role_capabilities(role,capability) VALUES ('atelier_chef','devis.view'),('atelier_chef','section.affaires');
    UPDATE role_capabilities SET scope='own' WHERE role='commercial' AND capability='action.edit_opportunite';
    INSERT INTO mcp_connections VALUES ('${ADMIN}','claude',NULL),('${COM}','claude',NULL);
    INSERT INTO profiles VALUES ('${ADMIN}','Admin Fictif'),('${COM}','Commercial Fictif');
    INSERT INTO clients(id,nom,adresse,code_postal,ville,emails_facturation) VALUES ('${CLIENT}','Société Fictive','1 rue Inventée','75001','Paris',ARRAY['compta@fictive.test']),
      ('${AUTRE_CLIENT}','Autre Entreprise',NULL,NULL,NULL,'{}');
    INSERT INTO affaires(id,numero,nom,phase,statut_opportunite,client_id,client,charge_affaires_id,date_opportunite) VALUES
      ('${OPP}','9001','Opportunité fictive','opportunite','a_faire','${CLIENT}','Société Fictive','${ADMIN}',current_date - 20),
      ('${SIGNE}','6001','Chantier fictif','signe',NULL,'${CLIENT}','Société Fictive','${ADMIN}',NULL),
      ('${STOCK}','20001','Stockage fictif','signe',NULL,'${CLIENT}','Société Fictive','${ADMIN}',NULL);
    SELECT set_config('app.devis_rpc','on',false);
    INSERT INTO devis(id,affaire_id,numero,version,statut_redaction,montant_ht,date_signature) VALUES
      ('${DEVIS}','${SIGNE}','6001-01-R1',1,'signe',1000,current_date - 3),('${BROUILLON}','${SIGNE}','6001-02-R1',2,'brouillon',50,NULL);
    SELECT set_config('app.devis_rpc','',false);`);
  await db.exec(B);
}, 90000);
beforeEach(async () => { await db.exec("BEGIN"); await jeton(ADMIN); });
afterEach(async () => { await db.exec("ROLLBACK"); });
afterAll(async () => { await db.close(); });

describe("Migrations : ajouts seuls, puis redéfinitions gardées", () => {
  it("la partie A ne redéfinit rien d'existant et la partie B part des définitions lues en base", () => {
    expect(A).not.toMatch(/CREATE OR REPLACE|DROP |ALTER FUNCTION|DELETE FROM|TRUNCATE/);
    expect(avant.md5).toEqual(MD5_LUS);
    expect(avant.gardeSansA).toMatch(/Appliquer d'abord la partie A/);
    expect(avant.gardeModifiee).toMatch(/merge_clients a changé depuis la lecture de référence : migration arrêtée/);
  });
  it("partie B : propriétaires et droits conservés, seuls des ajouts", async () => {
    for (const [i, f] of REDEFINIES.entries())
      expect(await value<string>(`SELECT proowner::regrole::text||' '||coalesce(proacl::text,'') result FROM pg_proc WHERE oid='public.${f}'::regprocedure`)).toBe(avant.acl[i]);
    const ajoutees = await value<string>("SELECT pg_get_functiondef('public.mcp_dispatch_write(text,jsonb,uuid,uuid)'::regprocedure) result");
    expect(ajoutees).toContain("ELSIF _tool='note_de_frais_creer' THEN result:=mcp_note_de_frais_confirme(_affaire_id,_p); ELSE RAISE EXCEPTION 'Outil interdit'");
  });
  it("aucune fonction nouvelle n'est ouverte à la clé publique ; les tables sont en lecture seule", async () => {
    const noms = [...A.matchAll(/^CREATE FUNCTION public\.(\w+)/gm)].map(m => m[1]!);
    const ouvertes = await value<number>("SELECT count(*)::int result FROM pg_proc WHERE proname=ANY($1::text[]) AND has_function_privilege('anon',oid,'EXECUTE')", [noms]);
    expect(ouvertes).toBe(0);
    for (const t of ["affaire_budgets_client", "rappels_commerciaux", "facturation_demandes", "stockage_periodes"]) {
      const d = await value<any>(`SELECT jsonb_build_object('ecrire', has_table_privilege('authenticated','${t}','INSERT') OR has_table_privilege('authenticated','${t}','UPDATE') OR has_table_privilege('authenticated','${t}','DELETE'),
        'anon', has_table_privilege('anon','${t}','SELECT'), 'rls', (SELECT relrowsecurity FROM pg_class WHERE relname='${t}')) result`);
      expect(d).toEqual({ ecrire: false, anon: false, rls: true });
    }
  });
});

describe("Refus communs", () => {
  it("jeton du connecteur : les fonctions de l'application sont refusées hors confirmation", async () => {
    await jeton(ADMIN, "claude");
    expect(await echec("SELECT budget_client_enregistrer($1,100) result", [OPP])).toMatch(/uniquement via confirmation MCP/);
    expect(await echec("SELECT rappel_commercial_creer($1,'prospect','x') result", [CLIENT])).toMatch(/uniquement via confirmation MCP/);
    expect(await echec("SELECT facturation_demande_creer($1,'total',$2) result", [SIGNE, DEVIS])).toMatch(/uniquement via confirmation MCP/);
  });
  it("écriture interne du connecteur hors confirmation, ou en autonomie : refusée", async () => {
    await jeton(ADMIN, "claude");
    expect(await echec("SELECT mcp_budget_client_confirme($1,'{\"mode\":\"conversation\",\"montant_ht\":1}') result", [OPP])).toMatch(/hors confirmation/);
    const r = await confirmer("budget_client_enregistrer", { mode: "autonomie", montant_ht: 100, annonce_le: null, source: null, avant: null });
    expect(r.error).toMatch(/autonomie/);
    expect(await nb("affaire_budgets_client")).toBe(0);
  });
  it("arguments modifiés entre l'aperçu et la confirmation : refusés", async () => {
    const p = { mode: "conversation", montant_ht: 100, annonce_le: null, source: null, avant: null };
    const r = await confirmer("budget_client_enregistrer", p, { modifie: { ...p, montant_ht: 999 } });
    expect(r.error).toMatch(/Confirmation invalide ou arguments modifiés/);
    expect(await nb("affaire_budgets_client")).toBe(0);
  });
});

describe("Budget annoncé et raison de perte", () => {
  it("enregistre le budget sans toucher au CA estimé ; l'atelier ne voit aucun montant", async () => {
    const r = await confirmer("budget_client_enregistrer", { mode: "conversation", montant_ht: 15000, annonce_le: await jour(), source: "au téléphone", avant: null });
    expect(r.statut).toBe("executed");
    expect(await value<string>("SELECT coalesce(ca_estime_ht::text,'vide') result FROM affaires WHERE id=$1", [OPP])).toBe("vide");
    await jeton(ADMIN);
    expect((await appel("SELECT count(*)::int result FROM affaire_budgets_client")) ).toMatchObject({ ok: true, r: 1 });
    await jeton(ATELIER);
    expect(await appel("SELECT count(*)::int result FROM affaire_budgets_client")).toMatchObject({ ok: true, r: 0 });
    expect(await echec("SELECT budget_client_enregistrer($1,1) result", [OPP])).toMatch(/Droits insuffisants/);
    expect(await echec("SELECT facturation_suivi_lire() result")).toMatch(/refusé/);
  });
  it("aperçu périmé : budget modifié entre-temps", async () => {
    await appel("SELECT budget_client_enregistrer($1,500) result", [OPP]);
    const r = await confirmer("budget_client_enregistrer", { mode: "conversation", montant_ht: 700, annonce_le: null, source: null, avant: null });
    expect(r.error).toMatch(/ont changé/);
  });
  it("raison de perte : note ajoutée, statut inchangé, liste fermée, commercial limité à ses affaires par le connecteur", async () => {
    const avantStatut = await value<string>("SELECT statut_opportunite::text result FROM affaires WHERE id=$1", [OPP]);
    const r = await confirmer("opportunite_raison_perte", { mode: "conversation", raison: "prix", detail: "Trop cher", avant: { raison: null, detail: null } });
    expect(r.statut).toBe("executed");
    expect(await value<string>("SELECT statut_opportunite::text result FROM affaires WHERE id=$1", [OPP])).toBe(avantStatut);
    expect(await value<string>("SELECT texte result FROM opportunite_actions WHERE affaire_id=$1", [OPP])).toBe("Raison de la perte : Prix — Trop cher");
    await jeton(ADMIN);
    expect(await echec("SELECT opportunite_perte_raison_enregistrer($1,'trop_loin') result", [OPP])).toMatch(/inconnue/);
    expect(await echec("SELECT opportunite_perte_raison_enregistrer($1,'prix') result", [SIGNE])).toMatch(/non signée/);
    const com = await confirmer("opportunite_raison_perte", { mode: "conversation", raison: "delai", detail: null, avant: { raison: "prix", detail: "Trop cher" } }, { acteur: COM });
    expect(com.error).toMatch(/Périmètre global|Outil ou droit|Accès affaire refusé/);
  });
});

describe("Facturation", () => {
  const demander = (nature: string, pourcentage: number | null, devis: string | null = DEVIS) =>
    appel("SELECT facturation_demande_creer($1,$2,$3,$4) result", [SIGNE, nature, devis, pourcentage]);
  it("aucune colonne de montant ; devis non signé refusé", async () => {
    expect(await nb("information_schema.columns", "table_name='facturation_demandes' AND column_name ~ 'montant|prix|total|ht$'")).toBe(0);
    expect(await echec("SELECT facturation_demande_creer($1,'total',$2) result", [SIGNE, BROUILLON])).toMatch(/pas signé/);
  });
  it("la somme des pourcentages d'un devis ne dépasse pas 100 ; une seule demande total ou solde", async () => {
    expect((await demander("acompte", 60)).ok).toBe(true);
    expect((await demander("situation", 50))).toMatchObject({ ok: false, message: expect.stringMatching(/dépasse 100/) });
    expect((await demander("solde", null)).ok).toBe(true);
    expect((await demander("total", null))).toMatchObject({ ok: false, message: expect.stringMatching(/existe déjà/) });
  });
  it("seul un administrateur note la facture ; l'annulation garde la ligne avec son motif", async () => {
    const d = await demander("acompte", 30); expect(d.ok).toBe(true);
    const id = (d as { r: any }).r.demande_id;
    await jeton(COM);
    expect(await echec("SELECT facturation_demande_facturer($1,'F-1',current_date) result", [id])).toMatch(/administrateurs/);
    await jeton(ADMIN);
    expect((await appel("SELECT facturation_demande_facturer($1,'F-2026-001',$2::date) result", [id, await jour()])).ok).toBe(true);
    await jeton(COM);
    expect(await echec("SELECT facturation_demande_annuler($1,'erreur') result", [id])).toMatch(/administrateur/);
    await jeton(ADMIN);
    expect((await appel("SELECT facturation_demande_annuler($1,'erreur') result", [id])).ok).toBe(true);
    expect(await nb("facturation_demandes")).toBe(1);
  });
  it("suivi : à demander, puis demandées, puis facturées, avec le net HT", async () => {
    const lire = async (etat: string) => { const r = await appel<any>("SELECT facturation_suivi_lire($1) result", [etat]); if (!r.ok) throw new Error(r.message); return r.r; };
    expect((await lire("a_demander")).rows.map((x: any) => [x.devis_id, Number(x.montant_ht)])).toEqual([[DEVIS, 1000]]);
    const r = await confirmer("facturation_demander", { mode: "conversation", devis_id: DEVIS, nature: "total", pourcentage: null, periode: null, libelle: null, bon_de_commande_id: null, note: null,
      empreinte: await (async () => { await jeton(ADMIN, "claude"); return (await value<any>("SELECT mcp_facturation_etat($1) result", [SIGNE])).empreinte; })() }, { affaire: SIGNE });
    expect(r.statut).toBe("executed");
    await jeton(ADMIN);
    expect((await lire("a_demander")).rows).toEqual([]);
    expect((await lire("demandees")).rows[0].pourcentage_demande).toBe(100);
    await appel("SELECT facturation_demande_facturer($1,'F-1',$2::date) result", [r.demande_id, await jour()]);
    expect((await lire("facturees")).rows).toHaveLength(1);
    expect((await lire("demandees")).rows).toHaveLength(0);
  });
});

describe("Stockage", () => {
  const periode = async (debut: number, fin: number, affaire = STOCK) =>
    appel("SELECT stockage_periode_enregistrer($1,$2::date,$3::date) result", [affaire, await jour(debut), await jour(fin)]);
  it("périodes sans chevauchement, réservées au stockage, historique conservé, dates de l'affaire intactes", async () => {
    expect((await periode(-60, -1)).ok).toBe(true);
    expect((await periode(0, 30)).ok).toBe(true);
    expect(await periode(20, 90)).toMatchObject({ ok: false, message: expect.stringMatching(/chevauche/) });
    expect(await periode(0, 30, SIGNE)).toMatchObject({ ok: false, message: expect.stringMatching(/réservée aux affaires de stockage/) });
    const lu = ((await appel("SELECT stockages_suivi_lire() result")) as { r: any[] }).r;
    expect(lu).toHaveLength(1);
    expect(lu[0].periodes).toHaveLength(2);
    expect(lu[0].jours_restants).toBe(30);
    expect(await value<string>("SELECT coalesce(date_montage::text,'vide') result FROM affaires WHERE id=$1", [STOCK])).toBe("vide");
    await jeton(ATELIER);
    expect(((await appel("SELECT stockages_suivi_lire() result")) as { r: any[] }).r[0].notes).toBeUndefined();
  });
  it("connecteur : empreinte des périodes relue à la confirmation", async () => {
    await jeton(ADMIN, "claude");
    const empreinte = (await value<any>("SELECT mcp_stockage_etat($1) result", [STOCK])).empreinte;
    const p = { mode: "conversation", debut: await jour(), fin: await jour(10), surface_m2: 12, emplacement: "Allée B", periodicite: "mensuelle", devis_id: null, note: null, empreinte };
    const r = await confirmer("stockage_periode_enregistrer", p, { affaire: STOCK });
    expect(r.statut).toBe("executed");
    const encore = await confirmer("stockage_periode_enregistrer", p, { affaire: STOCK });
    expect(encore.error).toMatch(/ont changé/);
  });
});

describe("Rappels commerciaux (sans affaire obligatoire)", () => {
  const empreinte = async (p: Record<string, unknown>, acteur = ADMIN) => { await jeton(acteur, "claude"); return value<string>("SELECT mcp_rappel_empreinte($1::jsonb) result", [JSON.stringify(p)]); };
  const enregistrer = async (extra: Record<string, unknown>, acteur = ADMIN) => {
    const p = { mode: "conversation", affaire_id: null, ...extra };
    return confirmer("rappel_commercial_enregistrer", p, { affaire: null, snapshot: await empreinte(p, acteur), acteur });
  };
  it("créer, terminer avec une suite, rejouer sans doublon", async () => {
    const c = await enregistrer({ client_id: CLIENT, type: "prospect", objet: "Rappeler en janvier", echeance: await jour(5) });
    expect(c.statut).toBe("executed");
    const p = { mode: "conversation", affaire_id: null, rappel_id: c.rappel_id, fait: { resultat: "interesse", satisfaction: 4, suite: { objet: "Envoyer le book", echeance: await jour(10) } } };
    const t = await confirmer("rappel_commercial_enregistrer", p, { affaire: null, snapshot: await empreinte(p) });
    expect(t.statut).toBe("executed");
    await jeton(ADMIN, "claude");
    const rejeu = await appel<any>("SELECT mcp_execute_write_locked($1,'rappel_commercial_enregistrer','hash',$2::jsonb,'{}'::jsonb) result", [t.confirmation_id, JSON.stringify(p)]);
    expect(rejeu).toMatchObject({ ok: true, r: { idempotent: true } });
    expect(await nb("rappels_commerciaux")).toBe(2);
  });
  it("aperçu périmé : le client a changé", async () => {
    const p = { mode: "conversation", affaire_id: null, client_id: CLIENT, type: "avis", objet: "Demander un avis" };
    const snapshot = await empreinte(p);
    await db.exec(`UPDATE clients SET nom='Société Renommée' WHERE id='${CLIENT}'`);
    const r = await confirmer("rappel_commercial_enregistrer", p, { affaire: null, snapshot });
    expect(r.error).toMatch(/Données changées/);
  });
  it("nouveau client : doublon refusé, création réservée comme sur la fiche client", async () => {
    const dup = await enregistrer({ nouveau_client: { nom: "société  fictive" }, type: "prospect", objet: "x" });
    expect(dup.error).toMatch(/porte déjà ce nom/);
    const com = await enregistrer({ nouveau_client: { nom: "Agence Neuve" }, type: "agence", objet: "x" }, COM);
    expect(com.error).toMatch(/réservée aux chefs/);
    const ok = await enregistrer({ nouveau_client: { nom: "Agence Neuve", contact: { prenom: "Lou", email: "lou@agence.test" } }, type: "agence", objet: "Présenter l'atelier" });
    expect(ok.client_cree).toBe(true);
    expect(await nb("client_contacts", "email='lou@agence.test'")).toBe(1);
  });
  it("les rappels suivent la fiche gardée, par les deux fusions", async () => {
    await appel("SELECT rappel_commercial_creer($1,'autre','x') result", [AUTRE_CLIENT]);
    await db.exec(`UPDATE clients SET actif=false, fusionne_dans='${CLIENT}' WHERE id='${AUTRE_CLIENT}'`);
    expect(await nb("rappels_commerciaux", `client_id='${CLIENT}'`)).toBe(1);
    await db.exec(`INSERT INTO clients(id,nom) VALUES ('00000000-0000-0000-0000-000000000099','Doublon Fictif')`);
    await appel("SELECT rappel_commercial_creer('00000000-0000-0000-0000-000000000099','autre','y') result");
    expect((await appel("SELECT merge_clients('00000000-0000-0000-0000-000000000099',$1) result", [CLIENT])).ok).toBe(true);
    expect(await nb("rappels_commerciaux", `client_id='${CLIENT}'`)).toBe(2);
  });
});

describe("Notes de frais et lectures", () => {
  const note = (extra: Record<string, unknown> = {}) => ({ mode: "conversation", date_depense: "2026-01-15", fournisseur: "Station fictive", categorie: "carburant", montant_ttc: 120, taux_tva: 20,
    montant_ht: 100, montant_tva: 20, affaire_id: null, chantier_libre: "Dépôt", commentaire: null, justificatif_path: `${ADMIN}/abc.pdf`, ...extra });
  it("note pour soi, en attente ; justificatif d'un autre refusé ; on ne lit pas la note d'un autre", async () => {
    const r = await confirmer("note_de_frais_creer", note(), { affaire: null, snapshot: null });
    expect(r.statut).toBe("executed");
    expect(await value<string>("SELECT statut::text||' '||user_id::text result FROM notes_de_frais")).toBe(`en_attente ${ADMIN}`);
    const autre = await confirmer("note_de_frais_creer", note({ justificatif_path: `${COM}/x.pdf` }), { affaire: null, snapshot: null });
    expect(autre.error).toMatch(/Justificatif refusé/);
    await jeton(COM);
    expect(await appel("SELECT count(*)::int result FROM notes_de_frais")).toMatchObject({ r: 0 });
  });
  it("perdues : raisons et mois, sans montant", async () => {
    await db.exec(`UPDATE affaires SET statut_opportunite='perdu', statut_opportunite_depuis=now() WHERE id='${OPP}'`);
    await appel("SELECT opportunite_perte_raison_enregistrer($1,'delai') result", [OPP]);
    const r = ((await appel("SELECT opportunites_perdues_lire() result")) as { r: any }).r;
    expect(r.rows[0]).toMatchObject({ affaire_id: OPP, raison: "delai", jours_ouverts: 20 });
    expect(r.synthese.par_raison).toEqual({ delai: 1 });
    expect(JSON.stringify(r)).not.toMatch(/montant/);
  });
  it("suivi clients : comptes et manques, aucun montant ; clients.view requis", async () => {
    const r = ((await appel("SELECT clients_suivi_lire() result")) as { r: any[] }).r;
    expect(r.find(c => c.id === CLIENT)).toMatchObject({ nb_opportunites: 3, nb_signees: 2, nb_en_cours: 1 });
    expect(JSON.stringify(r)).not.toMatch(/montant/);
    await jeton(ATELIER);
    expect(await echec("SELECT clients_suivi_lire() result")).toMatch(/refusé/);
  });
});

describe("Partie A seule", () => {
  it("les lectures marchent, les écritures du connecteur attendent la partie B", async () => {
    await db.exec("SAVEPOINT a");
    // Revenir aux fonctions d'avant la partie B.
    await db.exec("SET LOCAL check_function_bodies = off");
    await db.exec(lire("src/lib/mcp/__tests__/sql/reference-charge-affaires-reel.sql").match(/CREATE OR REPLACE FUNCTION public\.mcp_execute_write_locked[\s\S]*?\$function\$\n?;/)![0]);
    const m = lire("drizzle/migrations/0191_mcp_charge_affaires.sql").match(/CREATE OR REPLACE FUNCTION public\.mcp_assert_write[\s\S]*?\$function\$\n?;/)![0];
    await db.exec(m);
    await jeton(ADMIN, "claude");
    expect(await value<boolean>("SELECT mcp_charge_affaires_2_prete() result")).toBe(false);
    expect((await appel("SELECT facturation_suivi_lire() result")).ok).toBe(true);
    const r = await confirmer("budget_client_enregistrer", { mode: "conversation", montant_ht: 1, avant: null });
    expect(r.error).toMatch(/Outil ou droit métier refusé/);
    await db.exec("ROLLBACK TO SAVEPOINT a; RELEASE SAVEPOINT a");
    expect(await value<boolean>("SELECT mcp_charge_affaires_2_prete() result")).toBe(true);
  });
});
