/** La migration de lecture des métiers exécutée telle quelle dans un PostgreSQL jetable. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const [ACTIF, INVITE, DESACTIVE, SANS_ROLE] = ["1", "2", "3", "4"].map((n) => `00000000-0000-0000-0000-00000000000${n}`);
let db: PGlite;

const lus = async (uid: string) => {
  await db.exec(`RESET ROLE; SELECT set_config('test.uid','${uid}',false); SET ROLE authenticated;`);
  return (await db.query("SELECT id FROM public.metiers")).rows.length;
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid', true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TYPE public.user_status AS ENUM ('invite','actif','desactive');
    CREATE TABLE public.user_roles(user_id uuid, status public.user_status);
    ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
    CREATE POLICY self ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());
    CREATE TABLE public.metiers(id integer PRIMARY KEY);
    ALTER TABLE public.metiers ENABLE ROW LEVEL SECURITY;
    CREATE POLICY metiers_select_all ON public.metiers FOR SELECT TO authenticated USING (true);
    GRANT SELECT ON public.user_roles, public.metiers TO authenticated;
    INSERT INTO public.metiers VALUES (1),(2);
    INSERT INTO public.user_roles VALUES ('${ACTIF}','actif'),('${INVITE}','invite'),('${DESACTIVE}','desactive');
  `);
  await db.exec(readFileSync("drizzle/migrations/0192_metiers_lecture_membres.sql", "utf8"));
}, 30000);
afterAll(async () => { await db?.close(); });

describe("Lecture de la liste des métiers", () => {
  it("réservée aux comptes ayant un rôle et non désactivés", async () => {
    expect(await lus(ACTIF)).toBe(2);
    expect(await lus(INVITE)).toBe(2);
    expect(await lus(DESACTIVE)).toBe(0);
    expect(await lus(SANS_ROLE)).toBe(0);
  });
});
