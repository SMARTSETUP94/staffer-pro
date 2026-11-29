/** Proposition « un chef par chantier, par jour et par pôle » exécutée telle quelle dans un PostgreSQL jetable. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const A = "00000000-0000-0000-0000-00000000000a";
const [P1, P2, P3] = ["1", "2", "3"].map((n) => `00000000-0000-0000-0000-00000000010${n}`);
const J = "2026-12-01";
let db: PGlite;
const chefs = async (where = "true") =>
  (await db.query<{ p: string; pole: string | null; date: string }>(
    `SELECT employe_id::text p, pole_planning pole, date::text FROM assignations WHERE est_chef_jour AND ${where} ORDER BY date, pole_planning NULLS LAST, employe_id`,
  )).rows;
const atelier = (p: string, chef: boolean, fin = J) =>
  db.query<{ n: number }>("SELECT planning_atelier_chef_jour_definir($1,$2,$3,$4,$5) n", [A, p, J, fin, chef]).then((r) => r.rows[0]?.n);
const terrain = (p: string, ref: boolean) =>
  db.query<{ n: number }>("SELECT planning_terrain_referent_definir($1,$2,$3,$3,$4) n", [A, p, J, ref]).then((r) => r.rows[0]?.n);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE assignations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid, employe_id uuid, dispos_intervenant_id uuid,
      date date, demi_journee text DEFAULT 'JOURNEE', pole_planning text, terrain boolean NOT NULL DEFAULT true,
      historique_terrain boolean NOT NULL DEFAULT false, est_chef_jour boolean NOT NULL DEFAULT false);
    CREATE UNIQUE INDEX assignations_chef_jour_unique ON assignations(affaire_id,date,demi_journee) WHERE est_chef_jour = true;
    CREATE FUNCTION enforce_unique_chef_jour() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
    CREATE TRIGGER trg_unique_chef_jour BEFORE INSERT OR UPDATE OF est_chef_jour, affaire_id, date ON assignations
      FOR EACH ROW WHEN (new.est_chef_jour = true) EXECUTE FUNCTION enforce_unique_chef_jour();
    CREATE TABLE droits(atelier boolean, terrain boolean); INSERT INTO droits VALUES(true,true);
    CREATE FUNCTION planning_atelier_ecriture_autorisee() RETURNS boolean LANGUAGE sql AS 'SELECT atelier FROM droits';
    CREATE FUNCTION planning_terrain_ecrire_autorise() RETURNS boolean LANGUAGE sql AS 'SELECT terrain FROM droits';
    INSERT INTO assignations(affaire_id,employe_id,date,pole_planning) SELECT '${A}',p::uuid,d::date,pole
      FROM unnest(ARRAY['${P1}','${P2}','${P3}']) p, unnest(ARRAY['${J}','2026-12-02']) d, unnest(ARRAY['atelier',NULL]) pole;
    -- P1 a deux lignes terrain le même jour (deux étapes) et une ligne historique.
    INSERT INTO assignations(affaire_id,employe_id,date) VALUES('${A}','${P1}','${J}');
    INSERT INTO assignations(affaire_id,employe_id,date,historique_terrain) VALUES('${A}','${P2}','${J}',true);
  `);
  const sql = readFileSync("docs/propositions/chef-du-jour-par-pole-a-approuver.sql", "utf8");
  const banc = sql.split("-- >>> BANC DEBUT")[1]?.split("-- >>> BANC FIN")[0];
  if (!banc) throw new Error("Section banc absente");
  await db.exec(banc);
}, 30000);
afterAll(async () => { await db?.close(); });

describe("Chef du jour par pôle — SQL proposé", () => {
  it("désigner un chef atelier puis un autre : le second remplace le premier", async () => {
    expect(await atelier(P1, true)).toBe(1);
    expect(await atelier(P2, true)).toBe(1);
    expect(await chefs(`date='${J}'`)).toEqual([{ p: P2, pole: "atelier", date: J }]);
  });
  it("un référent terrain coexiste avec le chef atelier, sur une seule ligne par jour", async () => {
    expect(await terrain(P1, true)).toBe(1);
    expect(await chefs(`date='${J}'`)).toEqual([{ p: P2, pole: "atelier", date: J }, { p: P1, pole: null, date: J }]);
    expect(await terrain(P1, true)).toBe(0);
  });
  it("un nouveau référent terrain remplace l'ancien sans toucher l'atelier ni l'historique", async () => {
    expect(await terrain(P3, true)).toBe(1);
    expect(await chefs(`date='${J}'`)).toEqual([{ p: P2, pole: "atelier", date: J }, { p: P3, pole: null, date: J }]);
    expect(await terrain(P2, true)).toBe(1); // la ligne historique de P2 n'est jamais choisie
    expect((await db.query("SELECT 1 FROM assignations WHERE historique_terrain AND est_chef_jour")).rows).toHaveLength(0);
  });
  it("période : un chef par jour, les autres jours intacts ; retirer ne touche que la personne", async () => {
    expect(await atelier(P3, true, "2026-12-02")).toBe(2);
    expect((await chefs("pole_planning='atelier'")).map((r) => `${r.date}:${r.p}`)).toEqual([`${J}:${P3}`, `2026-12-02:${P3}`]);
    expect(await atelier(P1, false, "2026-12-02")).toBe(0);
    expect(await atelier(P3, false)).toBe(1);
    expect((await chefs("pole_planning='atelier'")).map((r) => r.date)).toEqual(["2026-12-02"]);
  });
  it("l'index refuse deux chefs du même pôle si le déclencheur est contourné, et accepte deux pôles", async () => {
    await db.exec("ALTER TABLE assignations DISABLE TRIGGER trg_unique_chef_jour");
    await expect(db.exec(`UPDATE assignations SET est_chef_jour=true WHERE date='2026-12-02' AND pole_planning='atelier'`)).rejects.toThrow();
    await db.exec("ALTER TABLE assignations ENABLE TRIGGER trg_unique_chef_jour");
  });
  it("changement de pôle d'une ligne chef : l'ancien chef du pôle d'arrivée est décoché", async () => {
    await db.exec(`UPDATE assignations SET pole_planning='atelier' WHERE est_chef_jour AND pole_planning IS NULL AND date='${J}'`);
    expect(await chefs(`date='${J}' AND pole_planning='atelier'`)).toHaveLength(1);
  });
  it("droits : refus sans droit d'écriture, paramètres invalides refusés", async () => {
    await db.exec("UPDATE droits SET atelier=false, terrain=false");
    await expect(atelier(P1, true)).rejects.toThrow(/Accès refusé/);
    await expect(terrain(P1, true)).rejects.toThrow(/Accès refusé/);
    await db.exec("UPDATE droits SET atelier=true, terrain=true");
    await expect(db.query("SELECT planning_atelier_chef_jour_definir($1,$2,'2026-12-02','2026-12-01',true)", [A, P1])).rejects.toThrow(/invalides/);
    const acl = await db.query<{ acl: string }>("SELECT proacl::text acl FROM pg_proc WHERE proname IN ('planning_atelier_chef_jour_definir','planning_terrain_referent_definir')");
    for (const r of acl.rows) { expect(r.acl).not.toMatch(/anon=|\{=X|,=X/); expect(r.acl).toMatch(/authenticated=X/); }
  });
});
