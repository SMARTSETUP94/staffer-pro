// Lot 2.36 « L'étape complète » : la proposition exacte, sur une base jetable. Personnes, chantiers et lieux inventés.
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ADMIN, AILLEURS, ANNULEE, C6101, CAMION, CHEF, CHEF_PARTI, CLOISON, COMMERCIAL, CONTACT, COUPE, DOC_ARRETE, DOC_AUTRE, DOC_BILLET, E, JETON_KARIM, JETON_YANN,
  LIVRAISON, LOGIS, MILA, MONTAGE, NOE, PLATEAU, PROPOSITION, RETOUR, TABLETTE, monterEtape, plusJours, semer,
} from "./banc-etape";

let db: PGlite;
let jour: string;
let avant: unknown;
const PHOTO = `SELECT jsonb_build_object(
  'fonctions', (SELECT jsonb_agg(p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || coalesce(p.proacl::text,'') ORDER BY p.oid::regprocedure::text) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace),
  'tables', (SELECT jsonb_agg(c.relname ORDER BY c.relname) FROM pg_class c WHERE c.relnamespace='public'::regnamespace),
  'declencheurs', (SELECT jsonb_agg(t.tgname ORDER BY t.tgname) FROM pg_trigger t WHERE NOT t.tgisinternal),
  'droits', (SELECT jsonb_agg(c.role::text || c.capability ORDER BY c.role::text, c.capability) FROM role_capabilities c),
  'regles', (SELECT jsonb_agg(q.polname || coalesce(pg_get_expr(q.polqual, q.polrelid), '') ORDER BY q.polrelid::regclass::text, q.polname) FROM pg_policy q)) v`;

type R = { ok: true; v: any } | { ok: false; message: string };
/** qui : un compte, "anon" (téléphone) ou "service" ; « connecteur » : un jeton OAuth. */
async function appel(qui: string, sql: string, args: unknown[] = [], connecteur = false): Promise<R> {
  await db.exec("RESET ROLE");
  const compte = qui !== "anon" && qui !== "service";
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claims',$2,false)", [
    compte ? qui : "", compte ? JSON.stringify({ sub: qui, role: "authenticated", ...(connecteur ? { client_id: "claude" } : {}) }) : "{}",
  ]);
  await db.exec(`SAVEPOINT appel; SET ROLE ${qui === "anon" ? "anon" : qui === "service" ? "service_role" : "authenticated"}`);
  try {
    const v = (await db.query<{ v: unknown }>(sql, args)).rows[0]?.v;
    await db.exec("RELEASE SAVEPOINT appel");
    return { ok: true, v };
  } catch (e) {
    await db.exec("ROLLBACK TO SAVEPOINT appel");
    return { ok: false, message: (e as Error).message };
  } finally {
    await db.exec("RESET ROLE");
  }
}
const ok = async (qui: string, sql: string, args: unknown[] = []) => {
  const r = await appel(qui, sql, args);
  if (!r.ok) throw new Error(r.message);
  return r.v as any;
};
const refus = async (qui: string, sql: string, args: unknown[] = [], connecteur = false) => {
  const r = await appel(qui, sql, args, connecteur);
  return r.ok ? `ACCEPTÉ ${JSON.stringify(r.v)}` : r.message;
};
const valeur = async <T = any>(sql: string, args: unknown[] = []) => {
  await db.exec("RESET ROLE");
  return (await db.query<{ v: T }>(sql, args)).rows[0]?.v as T;
};

const ecrire = (qui: string, etape: string, x: Record<string, unknown>) => appel(qui, "SELECT etape_complet_enregistrer($1,$2::jsonb) v", [etape, JSON.stringify(x)]);
const lire = async (qui: string, etape: string) => (await ok(qui, "SELECT etape_depart_lire($1::uuid[]) v", [`{${etape}}`]))[etape];
const preparer = (qui: string, etape: string) => ok(qui, "SELECT etape_liste_preparer($1) v", [etape]);
const emporter = (qui: string, etape: string, jeton: string | null = null) => ok(qui, "SELECT etape_emporter_lire($1,$2) v", [jeton, etape]);
const cocher = (qui: string, ligne: string, quoi: string, valeurCochee: boolean, { jeton = null as string | null, cle = randomUUID() as string, mot = null as string | null, generation = 1 } = {}) =>
  ok(qui, "SELECT etape_cocher($1,$2,$3,$4,$5,$6,$7) v", [jeton, cle, ligne, quoi, valeurCochee, mot, generation]);
const ligne = (liste: any, nom: string) => liste.lignes.find((l: any) => l.nom === nom);
const regler = (type: string, materiel: unknown[], criteres: string[], qui = LOGIS) =>
  appel(qui, "SELECT etape_reglages_ecrire($1,$2::jsonb,$3::text[]) v", [type, JSON.stringify(materiel), `{${criteres.join(",")}}`]);

beforeAll(async () => {
  db = new PGlite({ extensions: { unaccent, pg_trgm } });
  await monterEtape(db);
  jour = await semer(db);
});
beforeEach(async () => {
  await db.exec("RESET ROLE");
  await db.exec("BEGIN");
  avant = await valeur(PHOTO);
  await db.exec(PROPOSITION);
  return async () => {
    await db.exec("RESET ROLE");
    await db.exec("ROLLBACK");
  };
});

describe("les droits", () => {
  it("tables fermées à tous ; anon n'a que les quatre portes du téléphone", async () => {
    const ouvertes = await db.query(
      `SELECT t FROM unnest(ARRAY['etape_complements','etape_a_rendre','etape_voyages','etape_modeles','etape_listes','etape_lignes','etape_gestes']) t,
        unnest(ARRAY['anon','authenticated','service_role']) r WHERE has_table_privilege(r, 'public.'||t, 'SELECT,INSERT,UPDATE,DELETE')`,
    );
    expect(ouvertes.rows).toEqual([]);
    const anon = await db.query<{ n: string }>(
      "SELECT proname n FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'etape\\_%' AND proname <> 'etape_prete' AND has_function_privilege('anon', oid, 'EXECUTE') ORDER BY 1",
    );
    expect(anon.rows.map((r) => r.n)).toEqual(["etape_cocher", "etape_emporter_chantier", "etape_emporter_lire", "etape_moi"]);
    const internes = await db.query<{ n: string }>(
      "SELECT proname n FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'etape\\_int\\_%' AND (has_function_privilege('authenticated', oid, 'EXECUTE') OR has_function_privilege('anon', oid, 'EXECUTE'))",
    );
    expect(internes.rows).toEqual([]);
    for (const q of [TABLETTE, COUPE, MILA]) expect(await refus(q, "SELECT etape_departs_lire() v"), q).toContain("Accès refusé");
    expect(await refus("anon", "SELECT etape_departs_lire() v")).toContain("permission denied");
  });

  it("modifier : ceux qui modifient déjà l'étape, selon leur portée ; lire sans les portables pour les autres", async () => {
    const x = { chauffeur_nom: "Paul Transport", chauffeur_portable: "06 99 88 77 66", contact_id: CONTACT };
    for (const q of [MILA, COMMERCIAL, COUPE, TABLETTE]) expect((await ecrire(q, MONTAGE, x)).ok, q).toBe(false);
    // Nora ne modifie que les chantiers où elle est.
    expect((await ecrire(CHEF, AILLEURS, x)).ok).toBe(false);
    expect((await ecrire(CHEF, MONTAGE, x)).ok).toBe(true);
    const pourLogis = await lire(LOGIS, MONTAGE);
    expect(pourLogis.complet.chauffeur.portable).toBe("06 99 88 77 66");
    expect(pourLogis.complet.sur_place).toMatchObject({ nom: "Rosa Gardienne", portable: "06 11 22 33 44", role: "Gardienne" });
    const pourCommercial = await lire(COMMERCIAL, MONTAGE);
    expect(pourCommercial.complet.sur_place.nom).toBe("Rosa Gardienne");
    expect(JSON.stringify(pourCommercial)).not.toMatch(/06 ?99|06 ?11/);
  });

  it("le carnet lui-même : ses portables ne se lisent plus que par qui modifie ; la personne placée garde le contact de son étape", async () => {
    await ecrire(LOGIS, MONTAGE, { contact_id: CONTACT });
    const carnet = "SELECT coalesce(string_agg(telephone, ','), '') v FROM contacts_logistiques";
    expect(await ok(COMMERCIAL, carnet)).toBe("");
    expect(await ok(MILA, carnet)).toBe("");
    expect(await ok(LOGIS, carnet)).toBe("06 11 22 33 44");
    expect(JSON.stringify(await ok(MILA, "SELECT planning_moi() v"))).toContain("06 11 22 33 44");
  });

  it("le connecteur n'écrit que par la confirmation : hors d'elle, refusé", async () => {
    expect(await refus(ADMIN, "SELECT etape_complet_enregistrer($1,'{\"transporteur\":\"X\"}'::jsonb) v", [MONTAGE], true)).toContain("confirmation MCP");
    expect(await refus(ADMIN, "SELECT app_modifier_etape_logistique($1,'{\"complet\":{\"transporteur\":\"X\"}}'::jsonb) v", [MONTAGE], true)).toContain("confirmation MCP");
    for (const sql of ["SELECT etape_liste_preparer($1) v", "SELECT etape_liste_materiel($1,'{\"nom\":\"x\"}'::jsonb) v"])
      expect(await refus(ADMIN, sql, [MONTAGE], true)).toContain("Staffing");
  });

  it("les réglages : logistique et administrateurs seulement ; vides au départ", async () => {
    expect(await ok(LOGIS, "SELECT etape_reglages_lire() v")).toEqual({});
    for (const q of [CHEF, COMMERCIAL, MILA]) expect((await regler("montage", [], ["camion"], q)).ok, q).toBe(false);
    expect((await regler("montage", [], ["camion"], ADMIN)).ok).toBe(true);
    expect((await regler("montage", [{ nom: "Caisse à 40 €" }], [])).ok).toBe(false);
    expect((await regler("montage", [], ["prix"])).ok).toBe(false);
  });
});

describe("la fiche de l'étape", () => {
  it("sans rien de saisi ni réglé, une étape n'est pas rendue du tout", async () => {
    expect(await ok(LOGIS, "SELECT etape_depart_lire($1::uuid[]) v", [`{${MONTAGE},${LIVRAISON}}`])).toEqual({});
  });
  it("app_modifier_etape_logistique : sans « complet » comme avant ; avec lui, les deux à la fois", async () => {
    expect((await appel(LOGIS, "SELECT app_modifier_etape_logistique($1,'{\"acces\":\"quai B\"}'::jsonb) v", [MONTAGE])).ok).toBe(true);
    expect(await lire(LOGIS, MONTAGE)).toBeUndefined();
    expect((await appel(LOGIS, "SELECT app_modifier_etape_logistique($1,$2::jsonb) v", [MONTAGE, JSON.stringify({ note: "ok", complet: { stationnement: "demande", demande_le: jour } })])).ok).toBe(true);
    expect((await lire(LOGIS, MONTAGE)).complet.stationnement).toMatchObject({ etat: "demande", demande_le: jour });
    expect(await valeur("SELECT note || '/' || acces v FROM affaire_etapes_logistiques WHERE id=$1", [MONTAGE])).toBe("ok/quai B");
    expect(await refus(LOGIS, "SELECT app_modifier_etape_logistique($1,'{\"contact_id\":null}'::jsonb) v", [MONTAGE])).toContain("Champ interdit");
    expect(await refus(LOGIS, "SELECT app_modifier_etape_logistique($1,'{}'::jsonb) v", [MONTAGE])).toContain("Modification vide");
  });
  it("chauffeur : une personne ou un transporteur ; contact repris sans doublon ; documents du chantier seulement", async () => {
    expect((await ecrire(LOGIS, MONTAGE, { transporteur: "Transports Imaginaires", chauffeur_nom: "Ali", chauffeur_portable: "0600000009" })).ok).toBe(true);
    expect((await ecrire(LOGIS, MONTAGE, { chauffeur_employe_id: E.noe })).ok).toBe(true);
    expect((await lire(LOGIS, MONTAGE)).complet.chauffeur).toEqual({ employe_id: E.noe, nom: "Noé Ailleurs" });
    const nouveau = { contact_nouveau: { nom: "Rosa gardienne", portable: "06.11.22.33.44", role: "Loge" }, ouvre_a: "07:30" };
    expect((await ecrire(LOGIS, MONTAGE, nouveau)).ok).toBe(true);
    expect(await valeur("SELECT count(*)::int v FROM contacts_logistiques")).toBe(1);
    expect((await lire(LOGIS, MONTAGE)).complet.sur_place).toMatchObject({ contact_id: CONTACT, ouvre_a: "07:30" });
    expect((await ecrire(LOGIS, MONTAGE, { contact_nouveau: { nom: "Marc Loge", portable: "0700000000", role: "Gardien" } })).ok).toBe(true);
    expect(await valeur("SELECT count(*)::int v FROM contacts_logistiques")).toBe(2);
    expect((await ecrire(LOGIS, MONTAGE, { stationnement: "accorde", accorde_du: plusJours(jour, 1), accorde_au: plusJours(jour, 1), stationnement_numero: "AR-12", stationnement_document_id: DOC_ARRETE })).ok).toBe(true);
    expect((await lire(LOGIS, MONTAGE)).complet.stationnement).toMatchObject({ numero: "AR-12", document: { nom: "arrete.pdf" } });
    expect(await ecrire(LOGIS, MONTAGE, { stationnement_document_id: DOC_AUTRE })).toMatchObject({ ok: false });
    expect(await ecrire(LOGIS, MONTAGE, { contraintes: "Quai à 150 EUR" })).toMatchObject({ ok: false, message: expect.stringContaining("Aucun montant") });
    expect(await ecrire(LOGIS, MONTAGE, { prix: 3 })).toMatchObject({ ok: false });
    expect(await ecrire(LOGIS, ANNULEE, { contraintes: "x" })).toMatchObject({ ok: false });
  });
  it("à rendre : alerte deux jours avant, une fois, à la logistique et au chef de projet", async () => {
    const x = { a_rendre_ajouter: [{ quoi: "Groupe électrogène", a_qui: "Loueur Démo", avant: plusJours(jour, 2) }, { quoi: "Barrières", avant: plusJours(jour, 9) }] };
    expect((await ecrire(LOGIS, MONTAGE, x)).ok).toBe(true);
    expect((await ecrire(LOGIS, MONTAGE, x)).ok).toBe(true);
    expect(await valeur("SELECT count(*)::int v FROM etape_a_rendre")).toBe(2);
    await db.exec("RESET ROLE; SELECT etape_int_alerter()");
    const n = (await db.query<{ user_id: string; message: string }>("SELECT user_id, message FROM notifications WHERE titre='À rendre'")).rows;
    expect(n.map((r) => r.user_id)).toEqual([LOGIS]);
    expect(n[0]!.message).toContain("Groupe électrogène, chantier 6101");
    const d = await ok(LOGIS, "SELECT etape_departs_lire() v");
    expect(d.a_rendre.map((r: any) => r.quoi)).toEqual(["Groupe électrogène"]);
    const id = (await lire(LOGIS, MONTAGE)).complet.a_rendre[0].id;
    expect((await ecrire(LOGIS, MONTAGE, { a_rendre_rendu: [{ id, rendu_le: jour }] })).ok).toBe(true);
    expect((await ok(LOGIS, "SELECT etape_departs_lire() v")).a_rendre).toEqual([]);
  });
});

describe("par Claude : le même aperçu, la même confirmation", () => {
  it("les nouveaux champs passent par modifier_etape_logistique, une seule fois, et seulement après l'aperçu", async () => {
    await db.exec(`RESET ROLE; INSERT INTO role_capabilities(role,capability,granted,scope) VALUES ('admin','api.mcp',true,'all'),('admin','api.mcp.write',true,'all') ON CONFLICT DO NOTHING;
      UPDATE feature_flags SET enabled_globally=true WHERE flag_key IN ('mcp_v1','mcp_v2_write');
      INSERT INTO feature_flags(flag_key,enabled_globally) VALUES ('mcp_v1',true),('mcp_v2_write',true) ON CONFLICT DO NOTHING;
      INSERT INTO mcp_connections(user_id,client_id) VALUES ('${ADMIN}','claude')`);
    const payload = JSON.stringify({ patch: { complet: { transporteur: "Transports Imaginaires", chauffeur_portable: "0600000009", ouvre_a: "07:00" } } });
    const snapshot = await valeur<string>("SELECT updated_at::text v FROM affaire_etapes_logistiques WHERE id=$1", [MONTAGE]);
    const apercu = await appel(ADMIN, "SELECT mcp_write_preview('modifier_etape_logistique','h',$1::jsonb,$2,$3,$4,'{}'::jsonb) v", [payload, C6101, MONTAGE, snapshot], true);
    expect(apercu.ok ? "" : apercu.message).toBe("");
    const id = (apercu as { v: any }).v.confirmation_id;
    expect(await lire(LOGIS, MONTAGE)).toBeUndefined();
    const confirmer = () => appel(ADMIN, "SELECT mcp_execute_write_locked($1,'modifier_etape_logistique','h',$2::jsonb,'{}'::jsonb) v", [id, payload], true);
    const r = await confirmer();
    expect(r).toMatchObject({ ok: true });
    expect((r as { v: any }).v.error).toBeUndefined();
    expect((await lire(LOGIS, MONTAGE)).complet.chauffeur).toMatchObject({ transporteur: "Transports Imaginaires", portable: "0600000009" });
    expect((await confirmer() as { v: any }).v).toMatchObject({ id: MONTAGE });
    expect(await valeur("SELECT count(*)::int v FROM etape_complements")).toBe(1);
    // Claude lit avec les mêmes droits : le portable seulement pour qui peut modifier.
    const lu = await appel(COMMERCIAL, "SELECT etape_depart_lire($1::uuid[]) v", [`{${MONTAGE}}`], true);
    expect(JSON.stringify(lu)).not.toContain("0600000009");
  });
});

describe("« Il manque »", () => {
  it("rien tant que rien n'est réglé ; réglé, les manques dans l'ordre ; tout rempli, plus rien", async () => {
    expect((await regler("montage", [], ["chauffeur", "camion", "contact", "stationnement", "voyage", "liste"])).ok).toBe(true);
    expect((await lire(LOGIS, MONTAGE)).manque).toEqual(["le chauffeur", "le camion", "le contact sur place", "le stationnement", "la réservation (hôtel, train ou repas)", "la liste à emporter"]);
    await preparer(LOGIS, MONTAGE);
    await appel(LOGIS, "SELECT app_modifier_etape_logistique($1,$2::jsonb) v", [MONTAGE, JSON.stringify({ vehicule_id: CAMION })]);
    await ecrire(LOGIS, MONTAGE, { chauffeur_nom: "Ali", contact_id: CONTACT, stationnement: "accorde", accorde_du: plusJours(jour, 2), voyage_ajouter: [{ genre: "train", reserve: false }] });
    expect((await lire(LOGIS, MONTAGE)).manque).toEqual(["le stationnement sur ces dates", "la réservation (hôtel, train ou repas)"]);
    const v = (await lire(LOGIS, MONTAGE)).complet.voyage[0];
    await ecrire(LOGIS, MONTAGE, { accorde_du: plusJours(jour, 1), voyage_modifier: [{ ...v, reserve: true, document_id: DOC_BILLET }] });
    const apres = await lire(LOGIS, MONTAGE);
    expect(apres.manque).toBeUndefined();
    expect(apres.regle).toBe(true);
    // Le contact du chantier compte aussi.
    await db.exec("RESET ROLE; UPDATE affaires SET contact_site_nom='Loge' WHERE id='" + C6101 + "'");
    await regler("livraison", [], ["contact"]);
    expect((await lire(LOGIS, LIVRAISON)).manque).toBeUndefined();
  });
  it("les départs des sept jours : par date, avec ce qui manque ; ni annulée ni au-delà", async () => {
    await regler("montage", [], ["camion"]);
    const d = await ok(COMMERCIAL, "SELECT etape_departs_lire() v");
    expect(d.departs.map((x: any) => x.id)).toEqual([MONTAGE, AILLEURS, LIVRAISON]);
    expect(d.departs[0].manque).toEqual(["le camion"]);
    expect(d.regle).toBe(false);
  });
});

describe("« À emporter »", () => {
  beforeEach(async () => {
    await regler("montage", [{ nom: "Visseuse", quantite: 2 }], ["chargement"]);
  });
  it("pièces puis matériel ; les pièces absentes, changées ou arrivées se disent", async () => {
    const l = await preparer(LOGIS, MONTAGE);
    expect(l.lignes.map((x: any) => [x.repere, x.nom, Number(x.quantite)])).toEqual([["A1", "Plateau", 4], ["B1", "Cloison", 2], [undefined, "Visseuse", 2]]);
    expect((await lire(LOGIS, MONTAGE)).manque).toEqual(["3 lignes à charger"]);
    await cocher(LOGIS, ligne(l, "Cloison").id, "charge", true);
    await db.exec(`RESET ROLE; UPDATE fabrication_pieces SET quantite=6 WHERE id='${PLATEAU}'; UPDATE fabrication_pieces SET supprime_le=now() WHERE id='${CLOISON}';
      INSERT INTO fabrication_pieces(affaire_id,code,nom,quantite,est_groupe,ordre,cree_par) VALUES ('${C6101}','C1','Marche',1,false,3,'${ADMIN}')`);
    const change = (await emporter(LOGIS, MONTAGE)).liste;
    expect(ligne(change, "Plateau")).toMatchObject({ etat: "quantite", quantite_maintenant: 6 });
    expect(ligne(change, "Cloison")).toMatchObject({ etat: "supprimee", charge: "Lou" });
    expect(change.nouvelles).toBe(1);
    const maj = await preparer(LOGIS, MONTAGE);
    expect(Number(ligne(maj, "Plateau").quantite)).toBe(6);
    expect(ligne(maj, "Cloison").etat).toBe("supprimee");
    expect(ligne(maj, "Marche")).toBeDefined();
    expect(maj.lignes.filter((x: any) => x.nom === "Visseuse")).toHaveLength(1);
  });
  it("cochent : ceux qui modifient et les personnes placées, au téléphone aussi ; un prénom, jamais l'heure", async () => {
    const l = await preparer(LOGIS, MONTAGE);
    const plateau = ligne(l, "Plateau").id;
    expect((await cocher(MILA, plateau, "charge", true)).ok).toBe(true);
    expect((await cocher("anon", plateau, "decharge", true, { jeton: JETON_YANN })).ok).toBe(true);
    expect((await cocher(NOE, plateau, "charge", true)).refus).toContain("placé");
    expect((await cocher(COMMERCIAL, plateau, "charge", true)).refus).toContain("placé");
    expect((await cocher("anon", plateau, "charge", true, { jeton: JETON_KARIM })).refus).toContain("fermé");
    expect((await cocher(TABLETTE, plateau, "charge", true)).refus).toContain("fermé");
    const vu = await emporter("anon", MONTAGE, JETON_YANN);
    expect(ligne(vu.liste, "Plateau")).toMatchObject({ charge: "Mila", decharge: "Yann" });
    expect(JSON.stringify(vu)).not.toMatch(/\d{2}:\d{2}/);
    // Mila lit la liste de son étape, sans droit au planning ; Noé non.
    expect((await emporter(MILA, MONTAGE)).acces).toBe("ouvert");
    expect((await emporter(NOE, MONTAGE)).acces).toBe("non");
    expect((await emporter(COMMERCIAL, MONTAGE))).toMatchObject({ acces: "ouvert", coche: false });
    expect((await ok(MILA, "SELECT etape_emporter_chantier(NULL,$1) v", [C6101])).map((x: any) => x.etape_id)).toEqual([MONTAGE]);
    expect(await ok(NOE, "SELECT etape_emporter_chantier(NULL,$1) v", [C6101])).toEqual([]);
  });
  it("chacun garde sa case ; le même envoi deux fois compte une fois ; un manque demande un mot", async () => {
    const l = await preparer(LOGIS, MONTAGE);
    const id = ligne(l, "Visseuse").id;
    const cle = randomUUID();
    // Le même instant sur deux connexions se joue sur un vrai serveur : e2e/etape/concurrence.ts.
    await cocher(LOGIS, id, "charge", true, { cle });
    await cocher(MILA, id, "decharge", true);
    let x = ligne((await emporter(LOGIS, MONTAGE)).liste, "Visseuse");
    expect(x).toMatchObject({ charge: "Lou", decharge: "Mila" });
    await cocher(LOGIS, id, "charge", false);
    // Rejoué après qu'on a décoché : ne recoche pas.
    expect((await cocher(LOGIS, id, "charge", true, { cle })).rejoue).toBe(true);
    x = ligne((await emporter(LOGIS, MONTAGE)).liste, "Visseuse");
    expect(x.charge).toBeUndefined();
    expect((await cocher(MILA, id, "manque", true)).refus).toContain("mot");
    await cocher(MILA, id, "manque", true, { mot: "Une seule dans le camion" });
    expect((await lire(LOGIS, MONTAGE)).manque).toEqual(["2 lignes à charger", "1 chose signalée manquante"]);
  });
  it("étape déplacée : la liste suit, les cases repartent de zéro, un envoi resté en route est refusé ; annulée : rien", async () => {
    const l = await preparer(LOGIS, MONTAGE);
    const id = ligne(l, "Plateau").id;
    await cocher(LOGIS, id, "charge", true);
    await appel(LOGIS, "SELECT deplacer_etape_logistique($1,$2::date,NULL) v", [MONTAGE, plusJours(jour, 3)]).catch(() => undefined);
    await db.exec(`RESET ROLE; UPDATE affaire_etapes_logistiques SET date_debut='${plusJours(jour, 3)}' WHERE id='${MONTAGE}'`);
    const apres = (await emporter(LOGIS, MONTAGE)).liste;
    expect(apres.generation).toBe(2);
    expect(apres.lignes).toHaveLength(3);
    expect(ligne(apres, "Plateau").charge).toBeUndefined();
    expect((await cocher(LOGIS, id, "charge", true, { generation: 1 })).refus).toContain("déplacée");
    expect((await cocher(LOGIS, id, "charge", true, { generation: 2 })).ok).toBe(true);
    // Une heure qui change ne remet rien à zéro.
    await db.exec(`RESET ROLE; UPDATE affaire_etapes_logistiques SET heure_debut='09:00' WHERE id='${MONTAGE}'`);
    expect(ligne((await emporter(LOGIS, MONTAGE)).liste, "Plateau").charge).toBe("Lou");
    await db.exec(`RESET ROLE; UPDATE affaire_etapes_logistiques SET statut='annule' WHERE id='${MONTAGE}'`);
    expect((await cocher(LOGIS, id, "decharge", true, { generation: 2 })).refus).toContain("annulée");
    expect(await refus(LOGIS, "SELECT etape_liste_preparer($1) v", [MONTAGE])).toContain("annulée");
  });
  it("matériel ajouté ou retiré sur cette liste seulement", async () => {
    await preparer(LOGIS, MONTAGE);
    const l = await ok(LOGIS, "SELECT etape_liste_materiel($1,'{\"nom\":\"Bâches\",\"quantite\":\"3\"}'::jsonb) v", [MONTAGE]);
    await ok(LOGIS, "SELECT etape_liste_materiel($1,$2::jsonb) v", [MONTAGE, JSON.stringify({ retirer: ligne(l, "Visseuse").id })]);
    const apres = (await emporter(LOGIS, MONTAGE)).liste;
    expect(apres.lignes.map((x: any) => x.nom)).toEqual(["Plateau", "Cloison", "Bâches"]);
    expect((await ok(LOGIS, "SELECT etape_reglages_lire() v")).montage.materiel).toEqual([{ nom: "Visseuse", quantite: 2 }]);
  });
});

describe("« Mon planning » et les documents", () => {
  it("ni devis, ni offre fournisseur, ni page dérivée : refusés, non proposés et non servis après reclassement", async () => {
    for (const categorie of ["devis_setup", "offre_fournisseur"]) {
      await db.exec(`RESET ROLE; UPDATE affaire_documents SET categorie='${categorie}' WHERE id='${DOC_ARRETE}'`);
      expect((await ecrire(LOGIS, MONTAGE, { stationnement_document_id: DOC_ARRETE })).ok).toBe(false);
      const choix = await ok(LOGIS, "SELECT etape_choix($1) v", [MONTAGE]);
      expect(choix.documents.map((d: any) => d.id)).not.toContain(DOC_ARRETE);
      await db.exec(`RESET ROLE; UPDATE affaire_documents SET document_parent_id='${DOC_ARRETE}' WHERE id='${DOC_BILLET}'`);
      expect((await ecrire(LOGIS, MONTAGE, { voyage_ajouter: [{ genre: "train", document_id: DOC_BILLET }] })).ok).toBe(false);
      expect((await ok(LOGIS, "SELECT etape_choix($1) v", [MONTAGE])).documents.map((d: any) => d.id)).not.toContain(DOC_BILLET);
      await db.exec(`RESET ROLE; UPDATE affaire_documents SET categorie=NULL WHERE id='${DOC_ARRETE}'`);
      expect((await ecrire(LOGIS, MONTAGE, { voyage_ajouter: [{ genre: "train", document_id: DOC_BILLET }] })).ok).toBe(true);
      await db.exec(`RESET ROLE; UPDATE affaire_documents SET categorie='${categorie}' WHERE id='${DOC_ARRETE}'`);
      expect(await ok("service", "SELECT etape_srv_document($1,NULL,$2) v", [JETON_YANN, DOC_BILLET])).toBeNull();
    }
  });
  it("une liste sans ligne compte zéro, et un écran atelier même doté du droit planning reste exclu", async () => {
    await db.exec(`RESET ROLE; INSERT INTO etape_listes(etape_id) VALUES ('${MONTAGE}'); INSERT INTO role_capabilities(role,capability,granted,scope) VALUES ('ecran_atelier','logistique.planning.view',true,'all')`);
    expect((await lire(LOGIS, MONTAGE)).liste.total).toBe(0);
    expect(await refus(TABLETTE, "SELECT etape_depart_lire($1::uuid[]) v", [`{${MONTAGE}}`])).toContain("Accès refusé");
    expect(await refus(TABLETTE, "SELECT etape_departs_lire() v")).toContain("Accès refusé");
  });
  it("le voyage se voit la veille et le jour même, par la personne placée seulement", async () => {
    await ecrire(LOGIS, MONTAGE, { voyage_ajouter: [{ genre: "train", reserve: true, numero: "TGV 123", document_id: DOC_BILLET }] });
    await ecrire(LOGIS, LIVRAISON, { voyage_ajouter: [{ genre: "hotel", reserve: true, lieu: "Hôtel Démo" }] });
    const yann = await ok("anon", "SELECT etape_moi($1) v", [JETON_YANN]);
    expect(Object.keys(yann.etapes)).toEqual([MONTAGE]);
    expect(yann.etapes[MONTAGE].voyage[0]).toMatchObject({ genre: "train", numero: "TGV 123" });
    expect((await ok(MILA, "SELECT etape_moi(NULL) v")).etapes[MONTAGE]).toBeDefined();
    expect((await ok(NOE, "SELECT etape_moi(NULL) v")).etapes).toEqual({});
    // Dans deux jours seulement : rien aujourd'hui.
    await db.exec(`RESET ROLE; UPDATE affaire_etapes_logistiques SET date_debut='${plusJours(jour, 2)}' WHERE id='${MONTAGE}'; UPDATE assignations SET date='${plusJours(jour, 2)}' WHERE etape_logistique_id='${MONTAGE}'`);
    expect((await ok("anon", "SELECT etape_moi($1) v", [JETON_YANN])).etapes).toEqual({});
  });
  it("le fichier : seulement par le serveur, pour la personne placée ou qui modifie, s'il est sur un voyage ou un stationnement", async () => {
    await ecrire(LOGIS, MONTAGE, { voyage_ajouter: [{ genre: "train", document_id: DOC_BILLET }] });
    const doc = (jeton: string | null, compte: string | null, d: string) => appel("service", "SELECT etape_srv_document($1,$2,$3) v", [jeton, compte, d]);
    expect(await doc(JETON_YANN, null, DOC_BILLET)).toMatchObject({ ok: true, v: { chemin: `${C6101}/billet.pdf` } });
    expect(await doc(null, MILA, DOC_BILLET)).toMatchObject({ ok: true, v: { nom: "billet.pdf" } });
    for (const [j, c, d] of [[null, NOE, DOC_BILLET], [JETON_KARIM, null, DOC_BILLET], [JETON_YANN, null, DOC_ARRETE], [null, COMMERCIAL, DOC_BILLET], [null, CHEF_PARTI, DOC_BILLET]] as const)
      expect(await doc(j, c, d), `${j} ${c} ${d}`).toMatchObject({ ok: true, v: null });
    expect(await refus(ADMIN, "SELECT etape_srv_document(NULL,$1,$2) v", [ADMIN, DOC_BILLET])).toContain("permission denied");
  });
});

describe("le retour en arrière", () => {
  it("la base redevient à l'identique", async () => {
    await regler("montage", [{ nom: "Visseuse" }], ["camion"]);
    await preparer(LOGIS, MONTAGE);
    await db.exec("RESET ROLE");
    await db.exec(RETOUR);
    expect(await valeur(PHOTO)).toEqual(avant);
    expect((await appel(LOGIS, "SELECT app_modifier_etape_logistique($1,'{\"acces\":\"x\"}'::jsonb) v", [MONTAGE])).ok).toBe(true);
  });
});
