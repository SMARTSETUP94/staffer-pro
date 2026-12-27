import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

// Les deux propositions du lot 2.17 exécutées telles quelles sur PostgreSQL jetable, à partir des fonctions de droits
// réelles (lues le 27/12/2026). Données fictives ; chaque essai est annulé.
let db: PGlite;
const lire = (f: string) => readFileSync(f, "utf8");
const A = lire("docs/propositions/mcp-acces-personnes-a-additif.sql");
const B = lire("docs/propositions/mcp-acces-personnes-b-a-approuver.sql");
const ASSERT_WRITE = lire("drizzle/migrations/0196_chef_projet_b.sql").match(/CREATE OR REPLACE FUNCTION public\.mcp_assert_write[\s\S]*?\$function\$[\s\S]*?\$function\$;?/)?.[0] ?? "";
const REDEFINIES = ["user_has_cap(text)", "user_has_capability(uuid,text)", "user_cap_scope(text)", "get_user_effective_caps(uuid)"];

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = u(1), COM = u(2), PATRICK = u(3), EMP = u(4), BE = u(5), ECRAN = u(6), PARTI = u(7), INVITE = u(8), SANS_ROLE = u(9), PARTAGE = u(10);
const COMPTES = [ADMIN, COM, PATRICK, EMP, BE, ECRAN, PARTI, INVITE, SANS_ROLE, PARTAGE];
const CAPS = ["api.mcp", "api.mcp.write", "section.admin", "section.affaires", "action.create_opportunite", "logistique.etape.edit", "devis.couts"];

const etat: { avant: unknown; apres: unknown; apresA: Record<string, string>; fonctions: Record<string, string>; aclAvant: string[]; sansA: string; modifiee: string; autrePorteur: string; pretApresA: boolean } =
  { avant: null, apres: null, apresA: {}, fonctions: {}, aclAvant: [], sansA: "", modifiee: "", autrePorteur: "", pretApresA: true };

async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  const row = rows[0]; if (!row) throw new Error("Résultat absent"); return row.result;
}
const jeton = (sub: string | null, client?: string) => db.exec(`SELECT set_config('request.jwt.claim.sub','${sub ?? ""}',false); SELECT set_config('request.jwt.claims','${JSON.stringify(client ? { client_id: client } : {})}',false);`);
/** Appel sous le rôle SQL d'un compte connecté (ou anonyme). Renvoie le message d'erreur, ou null. */
async function refus(sql: string, role: "authenticated" | "anon" = "authenticated") {
  await db.exec(`SAVEPOINT s; SET ROLE ${role}`);
  try { await db.exec(sql); await db.exec("RESET ROLE; RELEASE SAVEPOINT s"); return null; }
  catch (e) { await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s; RESET ROLE"); return String((e as Error).message); }
}
async function definir(acteur: string, cible: string, lecture: boolean, ecriture: boolean, client?: string) {
  await jeton(acteur, client);
  return refus(`SELECT public.mcp_acces_personne_definir('${cible}', ${lecture}, ${ecriture}, 'essai')`);
}
async function droits(compte: string) {
  await jeton(compte);
  return value<{ lire: boolean; ecrire: boolean }>(`SELECT jsonb_build_object('lire', public.user_has_cap('api.mcp'), 'ecrire', public.user_has_cap('api.mcp.write')) result`);
}
/** Ce que le connecteur obtient quand il demande à écrire : null si la base accepte. */
async function ecrireParConnecteur(compte: string) {
  await jeton(compte, "claude");
  return refus(`SELECT public.mcp_assert_write('creer_opportunite')`);
}
/** Tous les droits de tous les comptes, vus par les quatre fonctions. */
async function photo(comptes = COMPTES) {
  const tout: Record<string, unknown> = {};
  for (const c of comptes) {
    await jeton(c);
    tout[c] = await value(`SELECT jsonb_build_object(
      'droits', (SELECT jsonb_agg(jsonb_build_array(k, public.user_has_cap(k), public.user_has_capability('${c}', k), public.current_user_has_capability(k), public.user_cap_scope(k)) ORDER BY k) FROM unnest($1::text[]) k),
      'liste', (SELECT jsonb_agg(jsonb_build_array(e.capability, e.granted, e.scope_resolved) ORDER BY e.capability) FROM public.get_user_effective_caps('${c}') e)) result`, [CAPS]);
  }
  await jeton(null);
  return tout;
}
const empreintes = () => value<Record<string, string>>(`SELECT jsonb_object_agg(p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,'')||p.proowner::text)) result
  FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'`);
const aclDe = (f: string) => value<string>(`SELECT proowner::regrole::text||' '||coalesce(proacl::text,'') result FROM pg_proc WHERE oid='public.${f}'::regprocedure`);
const erreur = async (sql: string) => { try { await db.exec("BEGIN"); await db.exec(sql); return ""; } catch (e) { return String((e as Error).message); } finally { await db.exec("ROLLBACK"); } };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-acces-personnes.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-acces-personnes.sql"));
  await db.exec(ASSERT_WRITE);
  const comptes: [string, string, [string, string][]][] = [
    [ADMIN, "gabin@x.test", [["admin", "actif"]]], [COM, "com@x.test", [["commercial", "actif"]]],
    [PATRICK, "patrick.s@x.test", [["chef_chantier", "actif"], ["chef_metier_scoped", "actif"]]],
    [EMP, "emp@x.test", [["employe", "actif"]]], [BE, "be@x.test", [["bureau_etude", "actif"]]],
    [ECRAN, "ecran@x.test", [["ecran_atelier", "actif"]]], [PARTI, "parti@x.test", [["employe", "desactive"]]],
    [INVITE, "invite@x.test", [["employe", "invite"]]], [SANS_ROLE, "rien@x.test", []], [PARTAGE, "atelier@x.test", [["employe", "actif"]]],
  ];
  for (const [id, email, roles] of comptes) {
    await db.exec(`INSERT INTO auth.users VALUES ('${id}','${email}'); INSERT INTO public.profiles VALUES ('${id}','${email}'); INSERT INTO public.mcp_connections VALUES ('${id}','claude',NULL);`);
    for (const [role, statut] of roles) await db.exec(`INSERT INTO public.user_roles(user_id, role, status) VALUES ('${id}','${role}','${statut}')`);
  }
  const rc = (role: string, cap: string, scope = "all") => `('${role}','${cap}',true,'${scope}')`;
  await db.exec(`INSERT INTO public.role_capabilities VALUES ${[
    ...["admin", "commercial", "bureau_etude", "chef_metier_scoped"].flatMap((r) => [rc(r, "api.mcp"), rc(r, "api.mcp.write")]),
    rc("admin", "section.admin"), rc("admin", "action.create_opportunite"), rc("commercial", "action.create_opportunite"),
    rc("chef_chantier", "section.affaires", "team"), rc("chef_chantier", "action.create_opportunite"), rc("employe", "action.create_opportunite"),
  ].join(",")};
  INSERT INTO public.feature_flags(flag_key, enabled_globally) VALUES ('mcp_v1', true), ('mcp_v2_write', true);`);
  etat.avant = await photo();
  etat.aclAvant = await Promise.all(REDEFINIES.map(aclDe));
  etat.sansA = await erreur(B);
  etat.fonctions = await empreintes();
  await db.exec(A);
  etat.apresA = await empreintes();
  etat.pretApresA = await value<boolean>("SELECT public.mcp_acces_personnes_pret() result");
  etat.modifiee = await erreur(`CREATE OR REPLACE FUNCTION public.user_cap_scope(_cap text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT 'none' $f$; ${B}`);
  etat.autrePorteur = await erreur(`INSERT INTO public.user_roles(user_id, role) VALUES ('${EMP}','chef_metier_scoped'); ${B}`);
  await db.exec(B);
  etat.apres = await photo();
}, 60_000);
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.exec("BEGIN"); });
afterEach(async () => { await db.exec("ROLLBACK; RESET ROLE"); });

describe("propositions SQL du lot 2.17", () => {
  it("la partie A seule ne modifie aucune fonction existante et la base ne se dit pas prête", () => {
    for (const [nom, empreinte] of Object.entries(etat.fonctions)) expect(etat.apresA[nom], nom).toBe(empreinte);
    expect(etat.pretApresA).toBe(false);
  });
  it("la partie B s'arrête sans la partie A, sur une fonction changée ou sur un autre porteur du rôle provisoire", () => {
    expect(etat.sansA).toContain("partie A");
    expect(etat.modifiee).toContain("user_cap_scope a changé");
    expect(etat.autrePorteur).toContain("un autre compte porte le rôle");
  });
  it("les quatre fonctions gardent propriétaire et droits d'exécution", async () => {
    expect(await Promise.all(REDEFINIES.map(aclDe))).toEqual(etat.aclAvant);
  });
  it("les droits par rôle sont inchangés pour tous les comptes, Patrick compris après sa reprise", () => {
    expect(etat.apres).toEqual(etat.avant);
  });
  it("la reprise remplace le rôle provisoire sans toucher au reste", async () => {
    expect(await value(`SELECT jsonb_agg(role ORDER BY role::text) result FROM public.user_roles WHERE user_id='${PATRICK}'`)).toEqual(["chef_chantier"]);
    expect(await value("SELECT count(*)::int result FROM public.role_capabilities WHERE role='chef_metier_scoped'")).toBe(0);
    expect(await value("SELECT count(*)::int result FROM public.role_capabilities WHERE role='bureau_etude' AND granted")).toBe(2);
    expect(await value(`SELECT jsonb_build_array(lecture, ecriture, retire_le) result FROM public.mcp_acces_personnes WHERE user_id='${PATRICK}'`)).toEqual([true, true, null]);
    expect(await ecrireParConnecteur(PATRICK)).toBeNull();
  });
});

describe("accès au connecteur personne par personne", () => {
  it("une personne sans accès est refusée", async () => {
    expect(await droits(EMP)).toEqual({ lire: false, ecrire: false });
    expect(await ecrireParConnecteur(EMP)).toContain("Écriture MCP refusée");
  });
  it("un accès en lecture seule ne permet pas d'écrire", async () => {
    expect(await definir(ADMIN, EMP, true, false)).toBeNull();
    expect(await droits(EMP)).toEqual({ lire: true, ecrire: false });
    expect(await ecrireParConnecteur(EMP)).toContain("Écriture MCP refusée");
  });
  it("un accès en lecture et écriture ouvre les deux, avec une portée globale", async () => {
    expect(await definir(ADMIN, EMP, true, true)).toBeNull();
    expect(await droits(EMP)).toEqual({ lire: true, ecrire: true });
    expect(await ecrireParConnecteur(EMP)).toBeNull();
    await jeton(EMP);
    expect(await value("SELECT public.user_cap_scope('api.mcp.write') result")).toBe("all");
    expect(await value("SELECT public.mcp_mon_acces_personne() result")).toEqual({ lecture: true, ecriture: true });
  });
  it("le retrait prend effet à l'appel suivant et conserve la ligne datée", async () => {
    await definir(ADMIN, EMP, true, true);
    expect(await definir(ADMIN, EMP, false, false)).toBeNull();
    expect(await droits(EMP)).toEqual({ lire: false, ecrire: false });
    expect(await ecrireParConnecteur(EMP)).toContain("Écriture MCP refusée");
    expect(await value(`SELECT jsonb_build_array(lecture, ecriture, retire_le IS NOT NULL) result FROM public.mcp_acces_personnes WHERE user_id='${EMP}'`)).toEqual([false, false, true]);
  });
  it("la table n'accorde jamais une autre capacité", async () => {
    await definir(ADMIN, EMP, true, true);
    await jeton(EMP);
    for (const cap of CAPS.filter((c) => !c.startsWith("api.mcp") && c !== "action.create_opportunite")) {
      expect(await value(`SELECT jsonb_build_array(public.user_has_cap('${cap}'), public.user_has_capability('${EMP}','${cap}'), public.user_cap_scope('${cap}')) result`), cap).toEqual([false, false, "none"]);
    }
    expect(await value(`SELECT jsonb_agg(capability ORDER BY capability) result FROM public.get_user_effective_caps('${EMP}')`)).toEqual(["action.create_opportunite", "api.mcp", "api.mcp.write"]);
  });
  it("seul un administrateur, hors connecteur, peut donner ou retirer un accès", async () => {
    expect(await definir(COM, EMP, true, true)).toContain("administrateurs");
    expect(await definir(ADMIN, EMP, true, true, "claude")).toContain("connecteur Claude ne peut pas");
    await jeton(null);
    expect(await refus(`SELECT public.mcp_acces_personne_definir('${EMP}', true, false, NULL)`)).toContain("administrateurs");
    expect(await refus(`SELECT public.mcp_acces_personne_definir('${EMP}', true, false, NULL)`, "anon")).toContain("permission denied");
    expect(await droits(EMP)).toEqual({ lire: false, ecrire: false });
  });
  it("aucune écriture directe, aucun accès anonyme, aucune fonction interne appelable", async () => {
    await jeton(ADMIN);
    expect(await refus(`INSERT INTO public.mcp_acces_personnes(user_id, lecture) VALUES ('${EMP}', true)`)).toContain("permission denied");
    expect(await refus("UPDATE public.mcp_acces_personnes SET ecriture = true")).toContain("permission denied");
    expect(await refus("DELETE FROM public.mcp_acces_personnes")).toContain("permission denied");
    expect(await refus("SELECT * FROM public.mcp_acces_personnes", "anon")).toContain("permission denied");
    expect(await refus(`SELECT public.mcp_acces_personne_actif('${PATRICK}', 'api.mcp')`)).toContain("permission denied");
    expect(await refus("SELECT public.mcp_mon_acces_personne()", "anon")).toContain("permission denied");
  });
  it("chacun lit sa ligne seulement, l'administrateur lit tout et le journal", async () => {
    await definir(ADMIN, EMP, true, false);
    const lignes = async (compte: string, table: string) => {
      await jeton(compte); await db.exec("SET ROLE authenticated");
      const n = await value<number>(`SELECT count(*)::int result FROM public.${table}`);
      await db.exec("RESET ROLE"); return n;
    };
    expect(await lignes(EMP, "mcp_acces_personnes")).toBe(1);
    expect(await lignes(COM, "mcp_acces_personnes")).toBe(0);
    expect(await lignes(ADMIN, "mcp_acces_personnes")).toBe(2);
    expect(await lignes(EMP, "mcp_acces_personnes_journal")).toBe(0);
    expect(await lignes(ADMIN, "mcp_acces_personnes_journal")).toBe(2);
  });
  it("refusé pour un écran d'atelier, un compte désactivé, seulement invité ou sans rôle, et sans lecture", async () => {
    expect(await definir(ADMIN, ECRAN, true, false)).toContain("écran d'atelier");
    for (const compte of [PARTI, INVITE, SANS_ROLE]) expect(await definir(ADMIN, compte, true, false)).toContain("non actif");
    expect(await definir(ADMIN, EMP, false, true)).toContain("Pas d'écriture sans lecture");
    await expect(db.exec(`INSERT INTO public.mcp_acces_personnes(user_id, ecriture) VALUES ('${EMP}', true)`)).rejects.toThrow("ecriture_suppose_lecture");
  });
  it("un compte désactivé ou passé écran d'atelier perd son accès personnel", async () => {
    await definir(ADMIN, EMP, true, true);
    await db.exec(`UPDATE public.user_roles SET status='desactive' WHERE user_id='${EMP}'`);
    expect(await droits(EMP)).toEqual({ lire: false, ecrire: false });
    await db.exec(`UPDATE public.user_roles SET status='actif', role='ecran_atelier' WHERE user_id='${EMP}'`);
    expect(await droits(EMP)).toEqual({ lire: false, ecrire: false });
  });
  it("modifier les rôles d'une personne ne retire pas son accès personnel", async () => {
    await jeton(ADMIN);
    expect(await refus(`SELECT public.replace_user_roles('${PATRICK}', ARRAY['poseur']::public.app_role[])`)).toBeNull();
    expect(await droits(PATRICK)).toEqual({ lire: true, ecrire: true });
  });
  it("le journal garde qui, avant et après, et ne se modifie ni ne s'efface", async () => {
    await definir(ADMIN, EMP, true, true);
    await definir(ADMIN, EMP, false, false);
    expect(await value(`SELECT jsonb_agg(jsonb_build_array(fait_par, avant->>'ecriture', apres->>'ecriture') ORDER BY id) result FROM public.mcp_acces_personnes_journal WHERE user_id='${EMP}'`))
      .toEqual([[ADMIN, null, "true"], [ADMIN, "true", "false"]]);
    for (const sql of ["UPDATE public.mcp_acces_personnes_journal SET fait_par = NULL", "DELETE FROM public.mcp_acces_personnes_journal", "TRUNCATE public.mcp_acces_personnes_journal"]) {
      await db.exec("SAVEPOINT j");
      await expect(db.exec(sql)).rejects.toThrow("ajout seul");
      await db.exec("ROLLBACK TO SAVEPOINT j");
    }
  });
  it("supprimer un compte reste possible et laisse sa trace au journal", async () => {
    await definir(ADMIN, PARTAGE, true, false);
    await db.exec(`DELETE FROM auth.users WHERE id='${PARTAGE}'`);
    expect(await value(`SELECT count(*)::int result FROM public.mcp_acces_personnes_journal WHERE user_id='${PARTAGE}'`)).toBe(2);
  });
});
