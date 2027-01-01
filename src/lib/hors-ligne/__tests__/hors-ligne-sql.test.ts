// La proposition « Hors ligne 1 » jouée telle quelle sur un PostgreSQL jetable, puis retirée. Données fictives.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { runHeures } from "@/lib/mcp/heures";
import { monterBase } from "./banc-chaine";

const PROPOSITION = readFileSync("docs/propositions/hors-ligne-1-a-approuver.sql", "utf8");
const RETOUR = PROPOSITION.split("\n")
  .filter((l) => l.startsWith("--RETOUR"))
  .map((l) => l.slice("--RETOUR ".length))
  .join("\n");
/** Toutes les fonctions : texte et droits. */
const FONCTIONS = `SELECT jsonb_object_agg(p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid)) || coalesce((SELECT string_agg(a::text, ',' ORDER BY a::text) FROM unnest(p.proacl) a), '')) result
  FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'`;

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = u(1),
  RH = u(2),
  C_PEINT = u(3),
  C_BOIS = u(4),
  PEINTRE = u(5);
const SIGNE = u(100),
  SIGNE2 = u(101);
const E = { admin: u(201), rh: u(202), cPeint: u(203), cBois: u(204), nina: u(205), yann: u(206) };
const TEL = u(300),
  JETON = "a".repeat(64);
const hash = (j: string) => createHash("sha256").update(j).digest("hex");

let db: PGlite;
let avant: Record<string, string>;
let apres: Record<string, string>;

async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  const row = rows[0];
  if (!row) throw new Error("Résultat absent");
  return row.result;
}
async function appel<T = any>(qui: string, sql: string, args: unknown[] = [], client?: string) {
  const claims = { role: qui ? "authenticated" : "anon", ...(client ? { client_id: client } : {}) };
  await db.exec(
    `SELECT set_config('request.jwt.claim.sub','${qui}',false); SELECT set_config('request.jwt.claims','${JSON.stringify(claims)}',false); SAVEPOINT s; SET ROLE ${qui ? "authenticated" : "anon"}`,
  );
  try {
    const r = await value<T>(sql, args);
    await db.exec("RESET ROLE; RELEASE SAVEPOINT s");
    return { ok: true as const, r };
  } catch (e) {
    await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s; RESET ROLE");
    return { ok: false as const, message: String((e as Error).message) };
  }
}
async function ok<T = any>(qui: string, sql: string, args: unknown[] = []): Promise<T> {
  const r = await appel<T>(qui, sql, args);
  if (!r.ok) throw new Error(r.message);
  return r.r;
}
const refus = async (qui: string, sql: string, args: unknown[] = []) => {
  const r = await appel(qui, sql, args);
  return r.ok ? null : r.message;
};
const nb = async (t: string, where = "true") => {
  await db.exec("RESET ROLE");
  return value<number>(`SELECT count(*)::int result FROM ${t} WHERE ${where}`);
};
const JOUR = "2027-01-11";
const ligne = (extra: Record<string, unknown> = {}) => ({
  affaire_id: SIGNE,
  debut: "08:00",
  fin: "17:00",
  pause: 60,
  lieu: "atelier",
  ...extra,
});
type Opts = { cle?: string; vu?: string; essai?: boolean; jour?: string };
const moi = (qui: string, lignes: unknown[], o: Opts = {}) =>
  ok(qui, "SELECT heures_moi_envoyer($1::date,$2::jsonb,false,NULL,$3,$4,$5) result", [
    o.jour ?? JOUR,
    JSON.stringify(lignes),
    o.essai ?? false,
    o.cle ?? null,
    o.vu ?? null,
  ]);
const tel = (lignes: unknown[], o: Opts = {}) =>
  ok("", "SELECT heures_public_envoyer($1,$2::date,$3::jsonb,false,NULL,$4,$5) result", [
    JETON,
    o.jour ?? JOUR,
    JSON.stringify(lignes),
    o.cle ?? null,
    o.vu ?? null,
  ]);
const chef = (qui: string, actions: unknown[], o: Opts = {}) =>
  appel(qui, "SELECT heures_equipe_enregistrer($1::jsonb,$2,$3,$4) result", [
    JSON.stringify(actions),
    o.essai ?? false,
    o.cle ?? null,
    o.vu ?? null,
  ]);
const vuDe = async (qui: string, jour = JOUR) => {
  const r = await ok(qui, "SELECT heures_moi($1::date) result", [jour]);
  return r.semaine.jours.find((j: { jour: string }) => j.jour === jour).vu as string;
};
const vuEquipe = async (qui: string, employe: string, jour = JOUR) => {
  const r = await ok(qui, "SELECT heures_equipe_jour($1::date) result", [jour]);
  return (r.lignes.find((l: { employe_id: string }) => l.employe_id === employe)?.vu ?? "vide") as string;
};
const saisir = (extra: Record<string, unknown> = {}) => ({
  type: "saisir",
  employe_id: E.nina,
  jour: JOUR,
  affaire_id: SIGNE,
  debut: "08:00",
  fin: "17:00",
  pause: 60,
  lieu: "atelier",
  ...extra,
});
const mode = (v: string) => ok(ADMIN, "SELECT heures_option_definir('hors_ligne',$1) result", [v]);

beforeAll(async () => {
  db = new PGlite({ extensions: { unaccent, pg_trgm } });
  await monterBase(db);
  const comptes = [ADMIN, RH, C_PEINT, C_BOIS, PEINTRE];
  await db.exec(`INSERT INTO metiers(id,libelle,code,ordre) VALUES (1,'Construction','construction',1),(3,'Peinture','peinture',3) ON CONFLICT DO NOTHING;
    INSERT INTO user_roles(user_id,role) VALUES ('${ADMIN}','admin'),('${RH}','rh'),('${C_PEINT}','employe'),('${C_BOIS}','employe'),('${PEINTRE}','employe');
    INSERT INTO profiles(id,full_name) SELECT x::uuid,'Compte fictif' FROM unnest(ARRAY['${comptes.join("','")}']) x;
    INSERT INTO affaires(id,numero,nom,phase,statut) VALUES ('${SIGNE}','7014','Plateau fictif','signe','en_cours'),('${SIGNE2}','7020','Vitrine fictive','signe','en_cours');
    INSERT INTO employes(id,profile_id,prenom,nom,metier_principal_id,type_contrat) VALUES
      ('${E.admin}','${ADMIN}','Ada','Admin',NULL,'CDI'),('${E.rh}','${RH}','Rose','Hache',NULL,'CDI'),
      ('${E.cPeint}','${C_PEINT}','Oscar','Couleur',3,'CDI'),('${E.cBois}','${C_BOIS}','Basile','Copeau',1,'CDI'),
      ('${E.nina}','${PEINTRE}','Nina','Peintre',3,'CDI'),('${E.yann}',NULL,'Yann','Fictif',3,'Interim');
    DELETE FROM heures_chefs;
    INSERT INTO heures_chefs(perimetre,metier_id,employe_id) VALUES ('atelier',3,'${E.cPeint}'),('atelier',1,'${E.cBois}');
    INSERT INTO dispos_intervenants(id,prenom,nom,telephone,employe_id,jeton_hash) VALUES ('${TEL}','Nina','Peintre','0611111111','${E.nina}','${hash(JETON)}');
    INSERT INTO heures_telephones(intervenant_id,jeton_hash,statut,demande_le) VALUES ('${TEL}','${hash(JETON)}','confirme',now());
    INSERT INTO mcp_connections SELECT x::uuid,'claude',NULL FROM unnest(ARRAY['${comptes.join("','")}']) x;
    INSERT INTO role_capabilities(role,capability) VALUES ('employe','api.mcp'),('employe','api.mcp.write') ON CONFLICT DO NOTHING;
    INSERT INTO feature_flags(flag_key,enabled_globally) VALUES ('mcp_v1',true),('mcp_v2_write',true) ON CONFLICT (flag_key) DO UPDATE SET enabled_globally=true;
    SELECT set_config('banc.maintenant','2027-01-12 20:00:00+01',false)`);
  avant = await value(FONCTIONS);
  await db.exec(PROPOSITION);
  apres = await value(FONCTIONS);
}, 240_000);
beforeEach(async () => {
  await db.exec("BEGIN");
});
afterEach(async () => {
  await db.exec("ROLLBACK");
  await db.exec("RESET ROLE");
});
afterAll(async () => {
  await db.close();
});

describe("La proposition", () => {
  it("ne change que les sept fonctions annoncées ; interrupteur fermé ; tables fermées à tous", async () => {
    const changees = Object.keys(avant).filter((f) => avant[f] !== apres[f]);
    expect(changees.map((f) => f.split("(")[0]).sort()).toEqual(
      [
        "heures_equipe_enregistrer",
        "heures_equipe_jour",
        "heures_int_semaine",
        "heures_moi_envoyer",
        "heures_public_envoyer",
        "heures_public_moi",
        "planning_public_moi",
      ].sort(),
    );
    expect(await value("SELECT valeur result FROM heures_options WHERE cle='hors_ligne'")).toBe("ferme");
    for (const t of ["heures_hors_ligne_essai", "heures_envois_recus"]) {
      expect(await value(`SELECT relrowsecurity result FROM pg_class WHERE oid='public.${t}'::regclass`)).toBe(true);
      for (const r of ["anon", "authenticated", "service_role"])
        expect(await value(`SELECT has_table_privilege('${r}','public.${t}','SELECT') OR has_table_privilege('${r}','public.${t}','INSERT') result`), `${r} ${t}`).toBe(false);
    }
    const anon = await value<string[]>(
      `SELECT jsonb_agg(p.proname ORDER BY p.proname) result FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname ~ '(hors_ligne|envoi|envoyer|enregistrer|empreinte|cle_|gestes)' AND has_function_privilege('anon', p.oid, 'EXECUTE') AND p.proname ~ '^(heures_|hors_)'`,
    );
    expect(anon).toEqual(["heures_public_envoyer", "hors_ligne_moi"]);
  });
  it("deux fois le même nom de fonction : jamais", async () => {
    expect(
      await nb("pg_proc", "proname IN ('heures_moi_envoyer','heures_public_envoyer','heures_equipe_enregistrer') AND pronamespace='public'::regnamespace"),
    ).toBe(3);
  });
});

describe("Interrupteur", () => {
  const etat = async () => ({
    admin: (await ok(ADMIN, "SELECT hors_ligne_moi() result")).ouvert,
    nina: (await ok(PEINTRE, "SELECT hors_ligne_moi() result")).ouvert,
    sansCompte: (await ok("", "SELECT hors_ligne_moi() result")).ouvert,
    telephone: (await ok("", "SELECT heures_public_moi($1) result", [JETON])).hors_ligne,
    planning: (await ok("", "SELECT planning_public_moi($1) result", [JETON])).hors_ligne,
  });
  it("fermé : personne", async () => {
    expect(await etat()).toEqual({ admin: false, nina: false, sansCompte: false, telephone: false, planning: false });
    expect(await ok("", "SELECT heures_public_moi($1) result", [JETON])).not.toHaveProperty("fiche");
  });
  it("à l'essai : seulement les personnes choisies, par les admins et la RH", async () => {
    await mode("essai");
    await ok(RH, "SELECT heures_hors_ligne_essai_ajouter($1) result", [E.yann]);
    expect(await etat()).toEqual({ admin: false, nina: false, sansCompte: false, telephone: false, planning: false });
    expect(await refus(C_PEINT, "SELECT heures_hors_ligne_essai_ajouter($1) result", [E.nina])).toMatch(/administrateurs et à la RH/);
    expect(await refus(C_PEINT, "SELECT heures_hors_ligne_reglages() result")).toMatch(/administrateurs/);
    const r = await ok(ADMIN, "SELECT heures_hors_ligne_essai_ajouter($1) result", [E.nina]);
    expect(r.essai.map((x: { personne: string }) => x.personne)).toEqual(["Nina Peintre", "Yann Fictif"]);
    expect(await etat()).toEqual({ admin: false, nina: true, sansCompte: false, telephone: true, planning: true });
    expect((await ok("", "SELECT heures_public_moi($1) result", [JETON])).fiche).toBe(E.nina);
    await ok(ADMIN, "SELECT heures_hors_ligne_essai_retirer($1) result", [E.nina]);
    expect((await ok(PEINTRE, "SELECT hors_ligne_moi() result")).ouvert).toBe(false);
  });
  it("ouvert puis refermé ; un chef ne règle rien", async () => {
    await mode("ouvert");
    expect(await etat()).toEqual({ admin: true, nina: true, sansCompte: true, telephone: true, planning: true });
    await mode("ferme");
    expect((await etat()).telephone).toBe(false);
    expect(await refus(C_PEINT, "SELECT heures_option_definir('hors_ligne','ouvert') result")).toMatch(/Réservé/);
    expect(await refus(ADMIN, "SELECT heures_option_definir('telephone','essai') result")).toMatch(/check constraint/);
  });
});

describe("Envoi d'une personne", () => {
  it("sans clé : comme avant, la journée porte son empreinte", async () => {
    const r = await moi(PEINTRE, [ligne()]);
    expect(r).not.toHaveProperty("vu");
    expect(r).not.toHaveProperty("rejoue");
    expect(r.semaine.jours.find((j: any) => j.jour === JOUR).vu).toMatch(/^[0-9a-f]{32}$/);
    expect(await nb("heures_envois_recus")).toBe(0);
    await ok(PEINTRE, "SELECT heures_moi_envoyer($1::date,$2::jsonb) result", [JOUR, JSON.stringify([ligne()])]);
    await ok("", "SELECT heures_public_envoyer($1,$2::date,$3::jsonb,false,NULL) result", [JETON, JOUR, JSON.stringify([ligne()])]);
  });
  it("clé rejouée : rien n'est réécrit ; même clé, autre contenu : refus", async () => {
    const cle = randomUUID();
    const a = await moi(PEINTRE, [ligne()], { cle, vu: await vuDe(PEINTRE) });
    expect(a.vu).toMatch(/^[0-9a-f]{32}$/);
    const envois = await nb("heures_journal", "action='envoi'");
    const b = await moi(PEINTRE, [ligne()], { cle, vu: "vide" });
    expect(b).toMatchObject({ rejoue: true, vu: a.vu });
    expect(await nb("heures_journal", "action='envoi'")).toBe(envois);
    expect(await refus(PEINTRE, "SELECT heures_moi_envoyer($1::date,$2::jsonb,false,NULL,false,$3) result", [JOUR, JSON.stringify([ligne({ fin: "16:00" })]), cle])).toMatch(
      /ne correspond pas/,
    );
    expect(await nb("heures_saisies", "heures_reelles=8")).toBe(1);
    expect(await nb("heures_envois_recus")).toBe(1);
    expect(await value("SELECT count(*)::int result FROM information_schema.columns WHERE table_name='heures_envois_recus'")).toBe(6);
  });
  it("refus puis même clé ; un essai ne garde rien", async () => {
    const cle = randomUUID();
    expect(await refus(PEINTRE, "SELECT heures_moi_envoyer($1::date,$2::jsonb,false,NULL,false,$3) result", ["2027-01-20", JSON.stringify([ligne()]), cle])).toMatch(
      /à venir/,
    );
    expect(await nb("heures_envois_recus")).toBe(0);
    await moi(PEINTRE, [ligne()], { cle, essai: true });
    expect(await nb("heures_envois_recus")).toBe(0);
    await moi(PEINTRE, [ligne()], { cle });
    expect(await nb("heures_envois_recus")).toBe(1);
  });
  it("quelqu'un a changé la journée : conflit, rien n'est écrit ; même contenu : accepté", async () => {
    await moi(PEINTRE, [ligne()]);
    const vu = await vuDe(PEINTRE);
    const id = await value<string>("SELECT id result FROM heures_saisies WHERE employe_id=$1 AND retire_le IS NULL", [E.nina]);
    await ok(C_PEINT, "SELECT heures_equipe_enregistrer($1::jsonb) result", [
      JSON.stringify([{ type: "corriger", id, debut: "09:00", fin: "17:00", pause: 60 }]),
    ]);
    const cle = randomUUID();
    const r = await moi(PEINTRE, [ligne({ fin: "18:00" })], { cle, vu });
    expect(r).toMatchObject({ conflit: true, leur: { par: "Oscar Couleur" } });
    expect(r.semaine.jours.find((j: any) => j.jour === JOUR).lignes[0].debut).toBe("09:00");
    expect(r.vu).not.toBe(vu);
    expect(await nb("heures_envois_recus")).toBe(0);
    expect(await nb("heures_saisies", "heure_fin='18:00'")).toBe(0);
    // Choisir la mienne : nouvelle clé, la version vue. La ligne validée garde sa règle.
    expect(await refus(PEINTRE, "SELECT heures_moi_envoyer($1::date,$2::jsonb,false,NULL,false,$3,$4) result", [JOUR, JSON.stringify([ligne({ fin: "18:00" })]), randomUUID(), r.vu])).toMatch(
      /déjà validée/,
    );
    const pareil = await moi(PEINTRE, [ligne({ debut: "09:00" })], { cle: randomUUID(), vu });
    expect(pareil).not.toHaveProperty("conflit");
    expect(await nb("heures_journal", "action='envoi'")).toBe(1);
  });
  it("rejouée après le changement d'un autre : la correction qui attend sera proposée au choix", async () => {
    const cle = randomUUID();
    await moi(PEINTRE, [ligne()], { cle, vu: "vide" });
    await moi(PEINTRE, [ligne({ fin: "16:00" })]);
    const r = await moi(PEINTRE, [ligne()], { cle, vu: "vide" });
    expect(r).toMatchObject({ rejoue: true, vu: "change" });
  });
  it("téléphone : rejeu, conflit, refus en clair sans garder la clé", async () => {
    const cle = randomUUID();
    const refuse = await tel([ligne()], { cle, jour: "2027-01-20" });
    expect(refuse.erreur).toMatch(/à venir/);
    expect(await nb("heures_envois_recus")).toBe(0);
    const a = await tel([ligne()], { cle, vu: "vide" });
    expect(a).toMatchObject({ acces: "ouvert" });
    expect(a.vu).toMatch(/^[0-9a-f]{32}$/);
    expect(await tel([ligne()], { cle })).toMatchObject({ rejoue: true, vu: a.vu });
    expect((await tel([ligne({ fin: "16:00" })], { cle })).erreur).toMatch(/ne correspond pas/);
    expect(await tel([ligne({ fin: "16:00" })], { cle: randomUUID(), vu: "vide" })).toMatchObject({
      conflit: true,
      leur: { par: "Nina" },
    });
    expect(await nb("heures_saisies", "heure_fin='16:00'")).toBe(0);
  });
  it("le connecteur ne change pas : aperçu puis confirmation", async () => {
    const contexte = {
      db: {
        rpc: async (nom: string, args: Record<string, unknown> = {}) => {
          const cles = Object.keys(args);
          const r = await appel(
            PEINTRE,
            `SELECT public.${nom}(${cles.map((k, i) => `${k} => $${i + 1}`).join(",")}) result`,
            cles.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k])),
            "claude",
          );
          return r.ok ? { data: r.r, error: null } : { data: null, error: { message: r.message } };
        },
        from: (table: string) => ({
          insert: async (l: Record<string, unknown>) => {
            await db.exec("RESET ROLE");
            const cles = Object.keys(l);
            await db.query(
              `INSERT INTO ${table}(${cles.join(",")}) VALUES (${cles.map((_, i) => `$${i + 1}`).join(",")})`,
              cles.map((k) => (l[k] !== null && typeof l[k] === "object" ? JSON.stringify(l[k]) : l[k])),
            );
            return { error: null };
          },
          select: (c: string) => ({
            eq: (col: string, v: unknown) => ({
              maybeSingle: async () => {
                await db.exec("RESET ROLE");
                const r = await db.query(`SELECT ${c} FROM ${table} WHERE ${col}=$1`, [v]);
                return { data: r.rows[0] ?? null, error: null };
              },
            }),
          }),
        }),
      },
      userId: PEINTRE,
      clientId: "claude",
      caps: new Set(["api.mcp", "api.mcp.write"]),
      writeScopes: new Set(["api.mcp", "api.mcp.write"]),
      canWrite: true,
      roles: new Set<string>(),
      heuresPretes: true,
    } as any;
    const corps = (r: any) => JSON.parse(r.content[0].text);
    const args = { mode: "conversation", jour: JOUR, lignes: [ligne()] };
    const a = corps(await runHeures(contexte, "heures_moi_envoyer", args));
    expect(a.statut).toBe("preview");
    const b = corps(await runHeures(contexte, "heures_moi_envoyer", { ...args, confirmation_id: a.confirmation_id }));
    expect(b.statut).toBe("executed");
    expect(await nb("heures_saisies", "statut='soumis'")).toBe(1);
    expect(await nb("heures_envois_recus")).toBe(0);
  });
});

describe("Envoi d'un chef", () => {
  it("une personne, un jour : saisie, rejeu, autre contenu, essai, ancien appel", async () => {
    const cle = randomUUID();
    const vu = await vuEquipe(C_PEINT, E.nina);
    expect(vu).toBe("vide");
    const gestes = [saisir({ fin: "12:00", pause: 0 }), saisir({ affaire_id: SIGNE2, debut: "13:00", fin: "17:00", pause: 0 })];
    const a = await chef(C_PEINT, gestes, { cle, vu });
    expect(a.ok && a.r).toMatchObject({ saisies: 2, employe_id: E.nina, jour: JOUR });
    expect(a.ok && a.r.vu).toBe(await vuEquipe(C_PEINT, E.nina));
    const b = await chef(C_PEINT, gestes, { cle, vu });
    expect(b.ok && b.r).toMatchObject({ rejoue: true, vu: a.ok ? a.r.vu : "" });
    expect(await nb("heures_saisies")).toBe(2);
    expect((await chef(C_PEINT, [saisir()], { cle })).ok).toBe(false);
    const essai = await chef(C_PEINT, [saisir({ employe_id: E.yann })], { essai: true, cle: randomUUID() });
    expect(essai.ok && essai.r.essai).toBe(true);
    expect(await nb("heures_envois_recus")).toBe(1);
    const ancien = await appel(C_PEINT, "SELECT heures_equipe_enregistrer($1::jsonb) result", [JSON.stringify([saisir({ employe_id: E.yann })])]);
    expect(ancien.ok && ancien.r).toMatchObject({ saisies: 1 });
    expect(ancien.ok && ancien.r).not.toHaveProperty("vu");
  });
  it("deux personnes dans un envoi à clé : refusé ; un renfort aussi", async () => {
    const r = await chef(C_PEINT, [saisir(), saisir({ employe_id: E.yann })], { cle: randomUUID() });
    expect(r.ok ? null : r.message).toMatch(/une seule personne et un seul jour/);
    const s = await chef(C_PEINT, [{ type: "renfort" }], { cle: randomUUID() });
    expect(s.ok ? null : s.message).toMatch(/réseau/);
    expect(await nb("heures_saisies")).toBe(0);
  });
  it("deux chefs sur la même personne : le second choisit ; contenu identique accepté", async () => {
    const vu = await vuEquipe(C_PEINT, E.nina);
    await chef(RH, [saisir({ fin: "16:00" })]);
    const r = await chef(C_PEINT, [saisir()], { cle: randomUUID(), vu });
    expect(r.ok && r.r).toMatchObject({ conflit: true, leur: { par: "Rose Hache" } });
    expect(r.ok && r.r.leur.lignes.map((l: any) => l.fin)).toEqual(["16:00"]);
    expect(await nb("heures_saisies", "heure_fin='17:00'")).toBe(0);
    expect(await nb("heures_envois_recus")).toBe(0);
    const pareil = await chef(C_PEINT, [saisir({ fin: "16:00" })], { cle: randomUUID(), vu });
    expect(pareil.ok && pareil.r).toMatchObject({ saisies: 0, vu: r.ok ? r.r.vu : "" });
    // « Garder la mienne » : la version vue et une nouvelle clé ; la règle reste celle de la base.
    const id = await value<string>("SELECT id result FROM heures_saisies WHERE employe_id=$1 AND retire_le IS NULL", [E.nina]);
    const mienne = await chef(C_PEINT, [{ type: "corriger", id, debut: "08:00", fin: "17:00", pause: 60, motif: "Fin à 17 h" }], {
      cle: randomUUID(),
      vu: r.ok ? r.r.vu : "",
    });
    expect(mienne.ok && mienne.r).toMatchObject({ corrigees: 1 });
  });
  it("sans le droit : la phrase habituelle, même avec une clé ; jamais la raison d'une absence", async () => {
    await db.exec(`INSERT INTO absences(employe_id,date_debut,date_fin,type,valide) VALUES ('${E.yann}','${JOUR}','${JOUR}','arret_maladie',true)`);
    const r = await chef(C_BOIS, [saisir()], { cle: randomUUID(), vu: "autre" });
    expect(r.ok ? null : r.message).toMatch(/validées par Oscar Couleur/);
    await chef(ADMIN, [saisir({ employe_id: E.yann, code: "maladie", affaire_id: undefined, debut: undefined, fin: undefined, pause: 0 })]);
    const conflit = await chef(C_PEINT, [saisir({ employe_id: E.yann })], { cle: randomUUID(), vu: "vide" });
    expect(conflit.ok && conflit.r.conflit).toBe(true);
    expect(JSON.stringify(conflit.ok && conflit.r)).not.toMatch(/maladie/);
  });
  it("mois arrêté puis rouvert : refus sans clé gardée, puis la même clé passe", async () => {
    await db.exec(`INSERT INTO heures_mois(mois,arrete) VALUES ('2027-01-01',true) ON CONFLICT (mois) DO UPDATE SET arrete=true`);
    const cle = randomUUID();
    const r = await chef(C_PEINT, [saisir()], { cle, vu: "vide" });
    expect(r.ok ? null : r.message).toMatch(/arrêté/);
    expect(await nb("heures_envois_recus")).toBe(0);
    await db.exec(`UPDATE heures_mois SET arrete=false WHERE mois='2027-01-01'`);
    expect((await chef(C_PEINT, [saisir()], { cle, vu: "vide" })).ok).toBe(true);
  });
  it("une ligne s'efface après 120 jours", async () => {
    await db.exec(`INSERT INTO heures_envois_recus(cle,employe_id,fonction,jour,empreinte,recu_le) VALUES ('${u(900)}','${E.nina}','x','2026-09-01','x',now() - interval '121 days')`);
    await moi(PEINTRE, [ligne()], { cle: randomUUID() });
    expect(await nb("heures_envois_recus", `cle='${u(900)}'`)).toBe(0);
    expect(await nb("heures_envois_recus")).toBe(1);
  });
});

describe("Retour en arrière", () => {
  it("rend les fonctions et leurs droits à l'identique", async () => {
    await db.exec(RETOUR);
    expect(await value(FONCTIONS)).toEqual(avant);
    expect(await nb("pg_class", "relname IN ('heures_hors_ligne_essai','heures_envois_recus')")).toBe(0);
    expect(await nb("heures_options", "cle='hors_ligne'")).toBe(0);
  });
});
