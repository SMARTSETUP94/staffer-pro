import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { runHeures, readHeuresEquipe } from "@/lib/mcp/heures";

// « Heures de l'équipe » : la partie A appliquée en base (migration 0201) puis la partie B proposée, exécutées telles
// quelles sur un PostgreSQL jetable, avec les déclencheurs, politiques et notifications réels des heures. Données fictives.
let db: PGlite;
const lire = (f: string) => readFileSync(f, "utf8");
const A = lire("drizzle/migrations/0201_heures_equipe_additif.sql");
const B = lire("docs/propositions/heures-equipe-b-a-approuver.sql");
const REFERENCE_B = [
  "mcp_assert_write(text)",
  "mcp_dispatch_write(text,jsonb,uuid,uuid)",
  "mcp_execute_write_locked(uuid,text,text,jsonb,jsonb)",
  "notify_heures_change()",
  "log_heures_saisies_transition()",
];
const MD5_B = [...B.matchAll(/\('public\.[a-z_]+\([^)]*\)','([0-9a-f]{32})'\)/g)].map((m) => m[1]);

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = u(1),
  RH = u(2),
  C_PEINT = u(3),
  C_TERRAIN = u(4),
  CP = u(5),
  CA = u(6),
  PEINTRE = u(7),
  MACHINISTE = u(8),
  NUMERIQUE = u(9),
  AUTRE = u(10),
  C_NOMME = u(11);
const SIGNE = u(100),
  SIGNE2 = u(101);
const E = {
  admin: u(201),
  rh: u(202),
  cPeint: u(203),
  cTerrain: u(204),
  cp: u(205),
  ca: u(206),
  peintre: u(207),
  machiniste: u(208),
  numerique: u(209),
  autre: u(210),
  cNomme: u(211),
};
const TEL = u(300),
  JETON = "a".repeat(64),
  JETON2 = "b".repeat(64);
const hash = (j: string) => createHash("sha256").update(j).digest("hex");
let auj = "";
const J = (n: number) => new Date(Date.parse(auj) - n * 86_400_000).toISOString().slice(0, 10);

async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  const row = rows[0];
  if (!row) throw new Error("Résultat absent");
  return row.result;
}
const jeton = (sub: string, client?: string) =>
  db.exec(
    `SELECT set_config('request.jwt.claim.sub','${sub}',false); SELECT set_config('request.jwt.claims','${JSON.stringify({ role: sub ? "authenticated" : "anon", ...(client ? { client_id: client } : {}) })}',false);`,
  );
async function sous<T>(fn: () => Promise<T>, role = "authenticated") {
  await db.exec(`SAVEPOINT s; SET ROLE ${role}`);
  try {
    const r = await fn();
    await db.exec("RESET ROLE; RELEASE SAVEPOINT s");
    return { ok: true as const, r };
  } catch (e) {
    await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s; RESET ROLE");
    return { ok: false as const, message: String((e as Error).message) };
  }
}
/** Appel par un compte ; sans compte : le rôle anonyme du téléphone. */
async function appel<T = any>(qui: string, sql: string, args: unknown[] = [], client?: string) {
  await jeton(qui, client);
  return sous(() => value<T>(sql, args), qui ? "authenticated" : "anon");
}
async function ok<T = any>(qui: string, sql: string, args: unknown[] = []): Promise<T> {
  const r = await appel<T>(qui, sql, args);
  if (!r.ok) throw new Error(r.message);
  return r.r;
}
const refus = async (qui: string, sql: string, args: unknown[] = [], client?: string) => {
  const r = await appel(qui, sql, args, client);
  return r.ok ? null : r.message;
};
const nb = async (t: string, where = "true") => {
  await db.exec("RESET ROLE");
  return value<number>(`SELECT count(*)::int result FROM ${t} WHERE ${where}`);
};
const ligne = (extra: Record<string, unknown> = {}) => ({
  affaire_id: SIGNE,
  debut: "08:00",
  fin: "17:00",
  pause: 60,
  ...extra,
});
const envoyer = (qui: string, jour: string, lignes: unknown[], essai = false) =>
  appel(qui, "SELECT heures_moi_envoyer($1::date,$2::jsonb,false,NULL,$3) result", [
    jour,
    JSON.stringify(lignes),
    essai,
  ]);
const enregistrer = (qui: string, actions: unknown[], essai = false) =>
  appel(qui, "SELECT heures_equipe_enregistrer($1::jsonb,$2) result", [
    JSON.stringify(actions),
    essai,
  ]);
const idDe = (employe: string, jour: string) =>
  value<string>(
    "SELECT id result FROM heures_saisies WHERE employe_id=$1 AND date=$2 AND retire_le IS NULL",
    [employe, jour],
  );
/** Qui valide, vu par la base. */
const valideur = async (
  employe: string,
  jour: string,
  affaire: string,
  lieu: string,
  etape: string | null = null,
) => {
  await db.exec("RESET ROLE");
  return value<string | null>(
    "SELECT (SELECT chef FROM heures_int_valideur($1,$2,$3,$4,$5)) result",
    [employe, jour, affaire, lieu, etape],
  );
};

const md5Avant: string[] = [];
beforeAll(async () => {
  db = new PGlite({ extensions: { unaccent } });
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-charge-affaires.sql"));
  for (const r of ["atelier_chef", "atelier_metier", "ecran_atelier"])
    await db.exec(`ALTER TYPE public.app_role ADD VALUE '${r}'`);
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
  await db.exec(
    "REVOKE ALL ON FUNCTION public.merge_clients(uuid,uuid) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.merge_clients(uuid,uuid) TO authenticated, service_role",
  );
  await db.exec(lire("drizzle/migrations/0193_charge_affaires_suite_additif.sql"));
  await db.exec(lire("drizzle/migrations/0194_charge_affaires_suite_b.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-chef-projet.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-chef-projet.sql"));
  await db.exec(
    "REVOKE ALL ON FUNCTION public.mcp_fabrication_ouvert(text) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.mcp_fabrication_ouvert(text) TO service_role",
  );
  await db.exec(lire("drizzle/migrations/0195_chef_projet_additif.sql"));
  await db.exec(lire("drizzle/migrations/0196_chef_projet_b.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-heures.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-heures.sql"));
  await db.exec(`REVOKE ALL ON FUNCTION public.notify_heures_change(), public.create_notification(uuid,public.notification_type,text,text,text,jsonb) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.create_notification(uuid,public.notification_type,text,text,text,jsonb) TO service_role`);
  await db.exec(lire("src/lib/heures/__tests__/banc-heures-equipe.sql"));
  for (const f of REFERENCE_B)
    md5Avant.push(
      await value<string>(`SELECT md5(pg_get_functiondef('public.${f}'::regprocedure)) result`),
    );

  const comptes = [
    ADMIN,
    RH,
    C_PEINT,
    C_TERRAIN,
    CP,
    CA,
    PEINTRE,
    MACHINISTE,
    NUMERIQUE,
    AUTRE,
    C_NOMME,
  ];
  await db.exec(`ALTER TABLE public.employes ADD COLUMN IF NOT EXISTS taux_horaire_brut numeric DEFAULT 987.65;
    INSERT INTO metiers(id,libelle,code,ordre) VALUES (1,'Construction','construction',1),(3,'Peinture','peinture',3),(4,'Numérique','numerique',4),(6,'Machiniste','machiniste',6);
    INSERT INTO user_roles(user_id,role) VALUES ('${ADMIN}','admin'),('${RH}','rh'),('${C_PEINT}','employe'),('${C_TERRAIN}','employe'),('${CP}','bureau_etude'),('${CA}','commercial'),('${PEINTRE}','employe'),('${MACHINISTE}','employe'),('${NUMERIQUE}','employe'),('${AUTRE}','chef_chantier'),('${C_NOMME}','employe');
    INSERT INTO role_capabilities(role,capability) SELECT 'admin', c FROM unnest(ARRAY['api.mcp','api.mcp.write','dispos.view','heures.valider','planning.edit']) c;
    INSERT INTO mcp_connections SELECT x::uuid,'claude',NULL FROM unnest(ARRAY['${comptes.join("','")}']) x;
    INSERT INTO profiles(id,full_name) SELECT x::uuid,'Compte fictif' FROM unnest(ARRAY['${comptes.join("','")}']) x;
    INSERT INTO affaires(id,numero,nom,phase,statut,chef_projet_id,charge_affaires_id) VALUES ('${SIGNE}','7014','Plateau fictif','signe','en_cours','${CP}','${CA}'),('${SIGNE2}','7020','Vitrine fictive','signe','en_cours',NULL,'${CA}');
    INSERT INTO employes(id,profile_id,prenom,nom,metier_principal_id,type_contrat) VALUES ('${E.admin}','${ADMIN}','Ada','Admin',8,'CDI'),('${E.rh}','${RH}','Rose','Hache',8,'CDI'),('${E.cPeint}','${C_PEINT}','Oscar','Peint',3,'CDI'),
      ('${E.cTerrain}','${C_TERRAIN}','Raoul','Terrain',6,'CDI'),('${E.cp}','${CP}','Paul','Projet',8,'CDI'),('${E.ca}','${CA}','Chloé','Affaires',8,'CDI'),('${E.peintre}','${PEINTRE}','Nina','Peintre',3,'CDI'),
      ('${E.machiniste}','${MACHINISTE}','Tom','Machino',6,'Interim'),('${E.numerique}','${NUMERIQUE}','Léa','Numérique',4,'CDI'),('${E.autre}','${AUTRE}','Autre','Chef',1,'CDI'),('${E.cNomme}','${C_NOMME}','Nadia','Nommée',1,'CDI');
    INSERT INTO dispos_intervenants(id,prenom,nom,telephone,employe_id,jeton_hash) VALUES ('${TEL}','Nina','Peintre','0600000000','${E.peintre}','${hash(JETON)}');`);
  await db.exec(A);
  await db.exec(
    `INSERT INTO heures_chefs(perimetre,metier_id,employe_id) VALUES ('atelier',3,'${E.cPeint}'),('terrain',NULL,'${E.cTerrain}')`,
  );
  await db.exec(B);
  await db.exec(
    "INSERT INTO feature_flags(flag_key,enabled_globally) VALUES ('mcp_v1',true),('mcp_v2_write',true) ON CONFLICT (flag_key) DO UPDATE SET enabled_globally=true",
  );
  auj = await value<string>("SELECT (now() AT TIME ZONE 'Europe/Paris')::date::text result");
}, 120_000);
beforeEach(async () => {
  await db.exec("BEGIN");
  await jeton(ADMIN);
});
afterEach(async () => {
  await db.exec("ROLLBACK");
  await db.exec("RESET ROLE");
});
afterAll(async () => {
  await db.close();
});

describe("Migrations", () => {
  it("la référence reproduit les cinq définitions que la partie B attend", () => {
    expect(MD5_B).toHaveLength(5);
    expect(md5Avant).toEqual(MD5_B);
  });
  it("tables nouvelles fermées, module en version 2 après B", async () => {
    for (const t of [
      "heures_chefs",
      "heures_journees",
      "heures_hors_chantier",
      "heures_telephones",
      "heures_regimes",
      "heures_mois",
      "heures_options",
      "equipe_demandes",
      "heures_journal",
    ]) {
      for (const r of ["anon", "authenticated"])
        expect(
          await value<boolean>(`SELECT has_table_privilege('${r}','public.${t}','SELECT') result`),
          `${r} ${t}`,
        ).toBe(false);
      expect(
        await value<boolean>(
          `SELECT relrowsecurity result FROM pg_class WHERE oid='public.${t}'::regclass`,
        ),
        t,
      ).toBe(true);
    }
    expect(await ok<number>("", "SELECT heures_module_version() result")).toBe(2);
  });
});

describe("Qui valide", () => {
  it("peintre à l'atelier : chef de la peinture ; machiniste au montage : chef de terrain", async () => {
    expect(await valideur(E.peintre, J(1), SIGNE, "atelier")).toBe(C_PEINT);
    expect(await valideur(E.machiniste, J(1), SIGNE, "terrain", "Montage")).toBe(C_TERRAIN);
  });
  it("numérique : chef de projet, sinon chargé d'affaires", async () => {
    expect(await valideur(E.numerique, J(1), SIGNE, "atelier")).toBe(CP);
    expect(await valideur(E.numerique, J(1), SIGNE2, "atelier")).toBe(CA);
  });
  it("un chef n'est jamais son propre valideur", async () => {
    expect(await valideur(E.cTerrain, J(1), SIGNE, "terrain", "Montage")).toBe(CP);
    expect(await valideur(E.cPeint, J(1), SIGNE, "atelier")).toBe(CP);
    await ok(C_TERRAIN, "SELECT heures_moi_envoyer($1::date,$2::jsonb) result", [
      J(1),
      JSON.stringify([ligne({ lieu: "terrain" })]),
    ]);
    const id = await idDe(E.cTerrain, J(1));
    const r = await enregistrer(C_TERRAIN, [{ type: "valider", id }]);
    expect(r.ok ? null : r.message).toMatch(/cette journée est validée par/);
  });
  it("un rôle nommé sur l'affaire passe avant", async () => {
    await db.exec(
      `INSERT INTO affaire_roles(affaire_id,role,employe_id) VALUES ('${SIGNE}','chef_montage','${E.cNomme}')`,
    );
    expect(await valideur(E.machiniste, J(1), SIGNE, "terrain", "Montage")).toBe(C_NOMME);
  });
  it("un chef est refusé chez un autre chef", async () => {
    await envoyer(PEINTRE, J(1), [ligne({ lieu: "atelier" })]);
    const id = await idDe(E.peintre, J(1));
    for (const qui of [C_TERRAIN, AUTRE]) {
      const r = await enregistrer(qui, [{ type: "valider", id }]);
      expect(r.ok ? null : r.message).toMatch(
        /Nina Peintre le .* : cette journée est validée par Oscar Peint/,
      );
    }
    expect((await enregistrer(C_PEINT, [{ type: "valider", id }])).ok).toBe(true);
  });
});

describe("Téléphone", () => {
  const moi = (j: string) => ok("", "SELECT heures_public_moi($1) result", [j]);
  it("fermé, demandé, confirmé, puis de nouveau fermé si un autre téléphone prend le numéro", async () => {
    expect((await moi(JETON)).acces).toBe("ferme");
    expect((await ok("", "SELECT heures_public_demander($1) result", [JETON])).acces).toBe("ferme");
    await ok(ADMIN, "SELECT heures_option_definir('telephone','ouvert') result");
    expect((await moi(JETON)).acces).toBe("a_demander");
    expect((await ok("", "SELECT heures_public_demander($1) result", [JETON])).acces).toBe(
      "en_attente",
    );
    expect((await moi(JETON)).acces).toBe("en_attente");
    await ok(C_TERRAIN, "SELECT heures_telephones_decider($1::uuid[],true) result", [`{${TEL}}`]);
    expect(await moi(JETON)).toMatchObject({ acces: "ouvert", prenom: "Nina" });
    await db.exec("RESET ROLE");
    await db.exec(`UPDATE dispos_intervenants SET jeton_hash='${hash(JETON2)}' WHERE id='${TEL}'`);
    expect((await moi(JETON)).acces).toBe("session");
    expect((await moi(JETON2)).acces).toBe("a_demander");
    await ok(ADMIN, "SELECT heures_option_definir('telephone','ferme') result");
    expect((await moi(JETON2)).acces).toBe("ferme");
    expect(
      (
        await ok("", "SELECT heures_public_envoyer($1,$2,$3::jsonb) result", [
          JETON2,
          J(1),
          JSON.stringify([ligne()]),
        ])
      ).acces,
    ).toBe("ferme");
    expect(await nb("heures_saisies")).toBe(0);
  });
});

describe("Envoi", () => {
  it("envoi, renvoi, ligne retirée sans être effacée ; aucune notification d'envoi", async () => {
    expect(
      (
        await envoyer(PEINTRE, J(1), [
          ligne({ fin: "12:00", pause: 0 }),
          ligne({ affaire_id: SIGNE2, debut: "13:00", fin: "17:00", pause: 0 }),
        ])
      ).ok,
    ).toBe(true);
    expect((await envoyer(PEINTRE, J(1), [ligne()])).ok).toBe(true);
    expect(await nb("heures_saisies")).toBe(2);
    expect(
      await nb(
        "heures_saisies",
        `retire_le IS NOT NULL AND affaire_id='${SIGNE2}' AND heures_reelles=0`,
      ),
    ).toBe(1);
    expect(
      await nb(
        "heures_saisies",
        `retire_le IS NULL AND heures_reelles=8 AND statut='soumis' AND source='compte'`,
      ),
    ).toBe(1);
    expect(await nb("notifications")).toBe(0);
  });
  it("une journée validée ne se change plus par la personne", async () => {
    await envoyer(PEINTRE, J(1), [ligne()]);
    await enregistrer(C_PEINT, [{ type: "valider", id: await idDe(E.peintre, J(1)) }]);
    const r = await envoyer(PEINTRE, J(1), [ligne({ fin: "18:00" })]);
    expect(r.ok ? null : r.message).toMatch(/déjà validée/);
    expect(await nb("heures_saisies", "statut='valide' AND heures_reelles=8")).toBe(1);
  });
  it("motif obligatoire ; une correction demandée notifie une fois", async () => {
    await envoyer(PEINTRE, J(1), [ligne()]);
    const id = await idDe(E.peintre, J(1));
    const sans = await enregistrer(C_PEINT, [{ type: "demander", id }]);
    expect(sans.ok ? null : sans.message).toMatch(/dire quoi corriger/);
    await enregistrer(C_PEINT, [{ type: "valider", id }]);
    const c = await enregistrer(C_PEINT, [
      { type: "corriger", id, debut: "08:00", fin: "16:00", pause: 60 },
    ]);
    expect(c.ok ? null : c.message).toMatch(/dire pourquoi/);
    expect(await nb("notifications")).toBe(0);
    expect((await enregistrer(C_PEINT, [{ type: "demander", id, motif: "Fin à 16 h" }])).ok).toBe(
      true,
    );
    expect(await nb("notifications", "type='heures_rejetees'")).toBe(1);
    expect(await nb("notifications")).toBe(1);
  });
  it("_essai ne change rien", async () => {
    const r = await envoyer(PEINTRE, J(1), [ligne()], true);
    expect(r.ok && r.r.essai).toBe(true);
    expect(await nb("heures_saisies")).toBe(0);
    await envoyer(PEINTRE, J(1), [ligne()]);
    const v = await enregistrer(
      C_PEINT,
      [{ type: "valider", id: await idDe(E.peintre, J(1)) }],
      true,
    );
    expect(v.ok && v.r).toMatchObject({ essai: true, validees: 1 });
    expect(await nb("heures_saisies", "statut='soumis'")).toBe(1);
    expect(await nb("heures_journal", "action='valider'")).toBe(0);
  });
  it("mois arrêté : plus rien ne bouge", async () => {
    await envoyer(PEINTRE, J(1), [ligne()]);
    const id = await idDe(E.peintre, J(1));
    await enregistrer(C_PEINT, [{ type: "valider", id }]);
    await ok(ADMIN, "SELECT heures_mois_arreter($1::date,true) result", [J(1)]);
    const r = await envoyer(PEINTRE, J(1), [
      ligne({ affaire_id: SIGNE2, debut: "18:00", fin: "20:00", pause: 0 }),
    ]);
    expect(r.ok ? null : r.message).toMatch(/est arrêté/);
    const c = await enregistrer(RH, [
      { type: "corriger", id, debut: "08:00", fin: "16:00", pause: 60, motif: "x" },
    ]);
    expect(c.ok ? null : c.message).toMatch(/est arrêté/);
    await db.exec("RESET ROLE");
    await expect(db.exec(`DELETE FROM heures_saisies WHERE id='${id}'`)).rejects.toThrow(
      /est arrêté/,
    );
  });
});

describe("Accès après la partie B", () => {
  it("un jeton de connecteur n'écrit pas directement", async () => {
    expect(
      await refus(
        PEINTRE,
        "SELECT heures_moi_envoyer($1::date,$2::jsonb) result",
        [J(1), JSON.stringify([ligne()])],
        "claude",
      ),
    ).toMatch(/aperçu puis confirmation/);
    expect(
      await refus(
        PEINTRE,
        "INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut) VALUES ($1,$2,$3,7,'soumis') RETURNING id result",
        [E.peintre, SIGNE, J(2)],
        "claude",
      ),
    ).toMatch(/row-level security/);
    expect(await nb("heures_saisies")).toBe(0);
  });
  it("chacun lit ses lignes et celles dont il est chef ; RH et administrateur tout", async () => {
    await envoyer(PEINTRE, J(1), [ligne({ lieu: "atelier" })]);
    await envoyer(MACHINISTE, J(1), [ligne({ lieu: "terrain" })]);
    const lues = async (qui: string) =>
      (
        await ok<string[]>(
          qui,
          "SELECT coalesce(array_agg(employe_id::text ORDER BY employe_id),'{}') result FROM heures_saisies",
        )
      ).sort();
    const tous = [E.peintre, E.machiniste].sort();
    expect(await lues(PEINTRE)).toEqual([E.peintre]);
    expect(await lues(MACHINISTE)).toEqual([E.machiniste]);
    expect(await lues(C_PEINT)).toEqual([E.peintre]);
    expect(await lues(C_TERRAIN)).toEqual([E.machiniste]);
    expect(await lues(AUTRE)).toEqual([]);
    expect(await lues(RH)).toEqual(tous);
    expect(await lues(ADMIN)).toEqual(tous);
  });
});

describe("Connecteur : aperçu puis confirmation", () => {
  /** La base jetable vue comme le client du connecteur, avec le jeton du compte. */
  function contexte(acteur: string) {
    const caps = new Set(["api.mcp", "api.mcp.write"]);
    const base = {
      rpc: async (nom: string, args: Record<string, unknown> = {}) => {
        const cles = Object.keys(args);
        const valeurs = cles.map((k) => {
          const v = args[k];
          return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
        });
        const r = await appel(
          acteur,
          `SELECT public.${nom}(${cles.map((k, i) => `${k} => $${i + 1}`).join(",")}) result`,
          valeurs,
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
            cles.map((k) => {
              const v = l[k];
              return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
            }),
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
    };
    return {
      db: base,
      userId: acteur,
      clientId: "claude",
      caps,
      writeScopes: caps,
      canWrite: true,
      roles: new Set<string>(),
      heuresPretes: true,
    } as any;
  }
  const corps = (r: any) => JSON.parse(r.content[0].text);
  it("valider par le connecteur ; données changées : nouvel aperçu ; lecture sans montant", async () => {
    await db.exec(
      "RESET ROLE; INSERT INTO role_capabilities(role,capability) VALUES ('employe','api.mcp'),('employe','api.mcp.write') ON CONFLICT DO NOTHING",
    );
    await envoyer(PEINTRE, J(1), [ligne()]);
    const id = await idDe(E.peintre, J(1));
    const args = { mode: "conversation", actions: [{ type: "valider", id }] };
    const a = corps(await runHeures(contexte(C_PEINT), "heures_equipe_enregistrer", args));
    expect(a).toMatchObject({ statut: "preview", validees: 1 });
    expect(a.gestes[0]).toMatch(/Nina Peintre/);
    expect(await nb("heures_saisies", "statut='soumis'")).toBe(1);
    const r = corps(
      await runHeures(contexte(C_PEINT), "heures_equipe_enregistrer", {
        ...args,
        confirmation_id: a.confirmation_id,
      }),
    );
    expect(r).toMatchObject({ statut: "executed", validees: 1, enregistrees: 1 });
    expect(await nb("heures_saisies", "statut='valide'")).toBe(1);
    const moi = { mode: "conversation", jour: J(2), lignes: [ligne()] };
    const p = corps(await runHeures(contexte(PEINTRE), "heures_moi_envoyer", moi));
    expect(p.statut).toBe("preview");
    await envoyer(PEINTRE, J(2), [ligne({ fin: "16:00" })]);
    const q = corps(
      await runHeures(contexte(PEINTRE), "heures_moi_envoyer", {
        ...moi,
        confirmation_id: p.confirmation_id,
      }),
    );
    expect(q.error).toMatch(/Données changées/);
    const lu = corps(await readHeuresEquipe(contexte(PEINTRE), { vue: "moi" }));
    expect(lu.version).toBe(2);
    expect(JSON.stringify(lu)).not.toMatch(/taux|salaire|987\.65/i);
  });
});
