import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

// Proposition exacte docs/propositions/mcp-opportunite-perdu.sql sur PostgreSQL jetable, données fictives ; chaque essai est annulé.
let db: PGlite;
const OPP = "00000000-0000-0000-0000-000000000010", SIGNEE = "00000000-0000-0000-0000-000000000011", ACTEUR = "00000000-0000-0000-0000-000000000001";
const BANC = `
CREATE TYPE public.opp_action_type AS ENUM ('note_interne','relance_email');
CREATE TABLE public.affaires(id uuid PRIMARY KEY, numero text, nom text, phase text DEFAULT 'opportunite', archived_at timestamptz, statut_opportunite text DEFAULT 'envoye');
CREATE TABLE public.devis(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid, est_modele boolean NOT NULL DEFAULT false, supprime_le timestamptz, redige_dans_staffing boolean NOT NULL DEFAULT true, statut_redaction text, statut text NOT NULL DEFAULT 'signe');
CREATE TABLE public.opportunite_actions(affaire_id uuid, type public.opp_action_type, texte text, auteur_id uuid, prochaine_action_due_le date, created_at timestamptz DEFAULT now());
CREATE TABLE public.opportunite_jalons(affaire_id uuid, etape text, date_prevue date);
CREATE FUNCTION public.mcp_assert_write(_tool text) RETURNS text LANGUAGE sql AS $$SELECT 'action.edit_opportunite'$$;
CREATE FUNCTION public.app_modifier_affaire(_id uuid, _patch jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$BEGIN
  IF _patch ? 'statut_opportunite' THEN UPDATE affaires SET statut_opportunite=_patch->>'statut_opportunite' WHERE id=_id; END IF;
  IF _patch ? 'lieu' THEN NULL; END IF; RETURN jsonb_build_object('id',_id); END$$;
CREATE FUNCTION public.app_ajouter_action_opportunite(_affaire_id uuid, _type public.opp_action_type, _note text, _echeance date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$BEGIN
  INSERT INTO opportunite_actions(affaire_id,type,texte,auteur_id,prochaine_action_due_le) VALUES(_affaire_id,_type,_note,'${ACTEUR}',_echeance); RETURN '{}'::jsonb; END$$;
INSERT INTO affaires(id,numero,nom) VALUES ('${OPP}','9990','Opportunité fictive'),('${SIGNEE}','6990','Chantier fictif');
UPDATE affaires SET phase='signe' WHERE id='${SIGNEE}';
`;
async function appel(champs: Record<string, unknown>, affaire = OPP) {
  await db.exec("SAVEPOINT essai");
  try {
    const { rows } = await db.query<{ r: unknown }>("SELECT mcp_dispatch_write('mettre_a_jour_opportunite',$1::jsonb,$2,NULL) r", [JSON.stringify(champs), affaire]);
    return { ok: true as const, r: rows[0]?.r };
  } catch (e) { await db.exec("ROLLBACK TO SAVEPOINT essai"); return { ok: false as const, message: String((e as Error).message) }; }
}
const statut = async () => (await db.query<{ s: string }>("SELECT statut_opportunite s FROM affaires WHERE id=$1", [OPP])).rows[0]?.s;
const notes = async () => (await db.query<{ texte: string; auteur_id: string }>("SELECT texte, auteur_id FROM opportunite_actions WHERE affaire_id=$1", [OPP])).rows;
const perdu = (extra: Record<string, unknown> = {}) => ({ patch: { statut_opportunite: "perdu" }, motif: "Budget annulé par le client", mode: "conversation", ...extra });

beforeAll(async () => { db = new PGlite(); await db.exec(BANC); await db.exec(readFileSync("docs/propositions/mcp-opportunite-perdu.sql", "utf8")); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.exec("BEGIN"); });
afterEach(async () => { await db.exec("ROLLBACK"); });

describe("mcp_dispatch_write : passage en perdu", () => {
  it("perdu avec motif en conversation : statut changé et note d'historique au nom de l'utilisateur", async () => {
    expect((await appel(perdu())).ok).toBe(true);
    expect(await statut()).toBe("perdu");
    expect(await notes()).toEqual([{ texte: "Clôturée perdue via Claude (MCP) – motif : Budget annulé par le client", auteur_id: ACTEUR }]);
  });
  it("gagné reste refusé", async () => {
    const r = await appel({ patch: { statut_opportunite: "gagne" }, motif: "x", mode: "conversation" });
    expect(r.ok).toBe(false); expect(r.ok || r.message).toContain("gagné réservé"); expect(await statut()).toBe("envoye");
  });
  it.each([["sans motif", { motif: undefined }], ["motif vide", { motif: "   " }], ["motif trop long", { motif: "x".repeat(1901) }]])("refus %s", async (_n, extra) => {
    const r = await appel(perdu(extra)); expect(r.ok).toBe(false); expect(r.ok || r.message).toContain("Motif obligatoire"); expect(await statut()).toBe("envoye");
  });
  it.each([["autonomie", "autonomie"], ["mode absent", undefined]])("refus en %s", async (_n, mode) => {
    const r = await appel(perdu({ mode })); expect(r.ok).toBe(false); expect(r.ok || r.message).toContain("hors conversation"); expect(await statut()).toBe("envoye");
  });
  it("refus si un devis Staffing est signé", async () => {
    await db.query("INSERT INTO devis(affaire_id,statut_redaction) VALUES($1,'signe')", [OPP]);
    const r = await appel(perdu()); expect(r.ok).toBe(false); expect(r.ok || r.message).toContain("devis est signé"); expect(await statut()).toBe("envoye");
  });
  it("refus si un ancien devis importé est signé", async () => {
    await db.query("INSERT INTO devis(affaire_id,redige_dans_staffing,statut) VALUES($1,false,'signe')", [OPP]);
    expect((await appel(perdu())).ok).toBe(false);
  });
  it("un devis signé supprimé, un modèle ou un devis ouvert ne bloquent pas", async () => {
    await db.query("INSERT INTO devis(affaire_id,statut_redaction,supprime_le,est_modele) VALUES($1,'signe',now(),false),($1,'signe',NULL,true),($1,'transfere',NULL,false)", [OPP]);
    expect((await appel(perdu())).ok).toBe(true);
  });
  it("refus si l'affaire n'est plus une opportunité", async () => {
    const r = await appel(perdu(), SIGNEE); expect(r.ok).toBe(false); expect(r.ok || r.message).toContain("Opportunité non signée requise");
  });
  it.each(["perdu", "gagne", "termine"])("refus si déjà %s", async (s) => {
    await db.query("UPDATE affaires SET statut_opportunite=$2 WHERE id=$1", [OPP, s]);
    const r = await appel(perdu()); expect(r.ok).toBe(false); expect(r.ok || r.message).toContain("déjà"); expect(await notes()).toEqual([]);
  });
  it("refus avec prochaine action ou jalon", async () => {
    expect((await appel(perdu({ prochaine_action: "Relancer" }))).ok).toBe(false);
    expect((await appel(perdu({ jalon: "negociation" }))).ok).toBe(false);
  });
  it("les autres statuts gardent leur comportement : motif enregistré tel quel, sans mode", async () => {
    expect((await appel({ patch: { statut_opportunite: "a_faire" }, motif: "En attente du budget" })).ok).toBe(true);
    expect(await statut()).toBe("a_faire");
    expect((await notes()).map(n => n.texte)).toEqual(["En attente du budget"]);
    expect((await appel({ patch: { statut_opportunite: "presque_gagne" } })).ok).toBe(true);
    expect((await appel({ patch: { statut_opportunite: "a_l_etude" } })).ok).toBe(true);
    expect((await appel({ patch: { numero: "6001" } })).ok).toBe(false);
  });
});
