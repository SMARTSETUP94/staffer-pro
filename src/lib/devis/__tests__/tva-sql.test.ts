import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

// Migration exacte (partie A) et proposition (partie B) sur PostgreSQL jetable, données fictives ; chaque essai est annulé.
let db: PGlite;
const SRC = "00000000-0000-0000-0000-000000000010", FAM = "00000000-0000-0000-0000-0000000000f1", SEP = "00000000-0000-0000-0000-0000000000f2", AFF = "00000000-0000-0000-0000-0000000000a1";
const BANC = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE public.devis(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid, redige_dans_staffing boolean NOT NULL DEFAULT true, est_modele boolean NOT NULL DEFAULT false,
  supprime_le timestamptz, statut_redaction text NOT NULL DEFAULT 'brouillon', tva_pct numeric(5,2), version_precedente_id uuid, famille_id uuid, revision int, updated_at timestamptz DEFAULT now());
CREATE TABLE public.devis_familles(id uuid PRIMARY KEY, reference_famille_id uuid);
CREATE VIEW public.v_devis_parametres_courants AS SELECT 'tva_pct'::text cle, 20::numeric valeur;
CREATE FUNCTION public.devis_assert_ecriture(_devis_id uuid) RETURNS void LANGUAGE plpgsql AS $$BEGIN
  IF (SELECT statut_redaction FROM devis WHERE id=_devis_id) <> 'brouillon' THEN RAISE EXCEPTION 'Devis verrouillé'; END IF; END$$;
`;
const lire = async (id = SRC) => (await db.query<{ t: string; m: string | null; x: string | null }>("SELECT tva_pct::float::text t, motif_tva m, motif_tva_texte x FROM devis WHERE id=$1", [id])).rows[0];
async function essai(sql: string, args: unknown[] = []) {
  await db.exec("SAVEPOINT essai");
  try { await db.query(sql, args); return ""; }
  catch (e) { await db.exec("ROLLBACK TO SAVEPOINT essai"); return String((e as Error).message); }
}
const regler = (taux: number, motif: string | null = null, texte: string | null = null) => essai("SELECT devis_tva_modifier($1,$2,$3,$4)", [SRC, taux, motif, texte]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BANC);
  await db.exec(readFileSync("docs/propositions/devis-tva-a-additif.sql", "utf8"));
  await db.exec(`INSERT INTO devis_familles VALUES ('${FAM}',NULL),('${SEP}','${FAM}'); INSERT INTO devis(id,affaire_id,tva_pct,famille_id,revision) VALUES ('${SRC}','${AFF}',20,'${FAM}',1);`);
});
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.exec("BEGIN"); });
afterEach(async () => { await db.exec("ROLLBACK"); });

describe("TVA d'un devis", () => {
  it("non applicable exige un motif ; « Autre » exige un texte", async () => {
    expect(await regler(0)).toContain("motif obligatoire");
    expect(await regler(0, "autre", "  ")).toContain("texte obligatoire");
    expect(await regler(0, "autre", "Exonération art. 262 ter")).toBe("");
    expect(await lire()).toEqual({ t: "0", m: "autre", x: "Exonération art. 262 ter" });
  });
  it("un taux non nul efface le motif ; un taux non proposé est refusé", async () => {
    expect(await regler(0, "hors_ue")).toBe("");
    expect(await regler(5.5)).toBe("");
    expect(await lire()).toEqual({ t: "5.5", m: null, x: null });
    expect(await regler(7)).toContain("non proposé");
  });
  it("brouillon uniquement", async () => {
    await db.query("UPDATE devis SET statut_redaction='valide' WHERE id=$1", [SRC]);
    expect(await regler(10)).toContain("verrouillé");
    expect((await lire())?.t).toBe("20");
  });
  it("une nouvelle version recopie le taux et le motif", async () => {
    await regler(0, "autoliquidation_ue");
    const { rows } = await db.query<{ id: string }>("INSERT INTO devis(affaire_id,version_precedente_id,famille_id,tva_pct) VALUES($1,$2,$3,0) RETURNING id", [AFF, SRC, FAM]);
    expect(await lire(rows[0]!.id)).toEqual({ t: "0", m: "autoliquidation_ue", x: null });
  });
  it("un devis séparé recopie ceux du devis de référence, pas le paramètre global", async () => {
    await regler(0, "hors_ue");
    const { rows } = await db.query<{ id: string }>("INSERT INTO devis(affaire_id,famille_id,tva_pct) VALUES($1,$2,20) RETURNING id", [AFF, SEP]);
    expect(await lire(rows[0]!.id)).toEqual({ t: "0", m: "hors_ue", x: null });
  });
});

describe("Connecteur (partie B, proposée)", () => {
  const appel = (champs: Record<string, unknown>) => essai("SELECT devis_mcp_appliquer('devis_modifier_entete',$1::jsonb,$2)", [JSON.stringify({ mode: "conversation", devis_id: SRC, champs }), AFF]);
  beforeEach(async () => {
    const def = readFileSync("docs/propositions/mcp-devis-tva-b-a-approuver.sql", "utf8");
    // Banc : définition de référence (celle de la base, avant la proposition), reconstruite en retirant les ajouts.
    const avant = def.slice(def.indexOf("CREATE OR REPLACE FUNCTION"))
      .replace(" v_tva record; v_taux numeric;", "").replace(",'tva_pct','motif_tva','motif_tva_texte') THEN", ") THEN")
      .replace(/    IF patch \?\| ARRAY\['tva_pct'[\s\S]*?\n    END IF;\n(?=    RETURN)/, "");
    await db.exec(`
      CREATE FUNCTION public.devis_mcp_etat(_id uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT jsonb_build_object('id',id,'affaire_id',affaire_id,'est_modele',est_modele,'statut_redaction',statut_redaction) FROM devis WHERE id=_id$$;
      CREATE FUNCTION public.devis_calculer(_id uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;`);
    await db.exec(avant);
    await db.exec(def);
  });
  it("règle le taux et le motif, en gardant le motif déjà saisi", async () => {
    expect(await appel({ tva_pct: 0, motif_tva: "hors_ue" })).toBe("");
    expect(await lire()).toEqual({ t: "0", m: "hors_ue", x: null });
    expect(await appel({ tva_pct: 10 })).toBe("");
    expect(await lire()).toEqual({ t: "10", m: null, x: null });
  });
  it("refuse un motif sans « non applicable » et « non applicable » sans motif", async () => {
    expect(await appel({ motif_tva: "hors_ue" })).toContain("ne s'emploie qu'avec");
    expect(await appel({ tva_pct: 0 })).toContain("motif obligatoire");
  });
});
