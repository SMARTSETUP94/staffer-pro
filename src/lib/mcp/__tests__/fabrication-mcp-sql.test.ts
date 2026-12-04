import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { FIXTURE_SQL, SEED_SQL, ACTEUR, AFFAIRE } from "@/lib/fabrication/__tests__/fixture";

// Proposition exacte docs/propositions/mcp-fabrication-a-approuver.sql sur PostgreSQL jetable, données fictives ; chaque essai est annulé.
let db: PGlite;
const AUTRE = "00000000-0000-0000-0000-000000000011";
const INCONNU = "00000000-0000-0000-0000-00000000dead";
const sha = "a".repeat(64);
let piece: string, pieceAutre: string, doc: string;
async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  const row = rows[0]; if (!row) throw new Error("Résultat absent"); return row.result;
}
async function refuses(sql: string, args: unknown[] = []) {
  await db.exec("SAVEPOINT refus");
  try { await db.query(sql, args); return false; }
  catch { await db.exec("ROLLBACK TO SAVEPOINT refus"); return true; }
  finally { await db.exec("RELEASE SAVEPOINT refus"); }
}
const jeton = (sub: string, client?: string) => db.exec(`SELECT set_config('request.jwt.claim.sub','${sub}',false); SELECT set_config('request.jwt.claims','${JSON.stringify({ role: "authenticated", ...(client ? { client_id: client } : {}) })}',false);`);
const bureau = () => jeton(ACTEUR);
const claude = () => jeton(ACTEUR, "claude");
const droit = (action: string) => value<boolean>("SELECT fabrication_droit($1,$2) result", [AFFAIRE, action]);
/** Ouvre le contexte de confirmation comme mcp_execute_write_locked, puis appelle la répartition. */
async function confirmer(p: Record<string, unknown>, tool = "fabrication_plan_rattacher", affaire = AFFAIRE) {
  await db.query("INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),$1,$2,'claude')", [tool, ACTEUR]);
  // En cas de refus, l'appelant annule jusqu'à son point de reprise : le contexte disparaît avec.
  const out = await value<Record<string, any>>("SELECT mcp_dispatch_write('fabrication_plan_rattacher',$1::jsonb,$2,NULL) result", [JSON.stringify(p), affaire]);
  await db.exec("DELETE FROM mcp_write_dispatch_context WHERE txid=txid_current()");
  return out;
}
const fichier = (extra: Record<string, unknown> = {}) => ({ piece_id: piece, usage: "plan", storage_path: `${AFFAIRE}/mcp/${sha}.pdf`, mime: "application/pdf", size_bytes: 2048, empreinte_sha256: sha, nom: "plan_fictif.pdf", source: "lien fictif", ...extra });

beforeAll(async () => {
  db = new PGlite(); await db.exec(FIXTURE_SQL);
  await db.exec(`CREATE SCHEMA realtime; CREATE TABLE realtime.test_events(topic text,event text,payload jsonb,private boolean);
  CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS $$INSERT INTO realtime.test_events VALUES(topic,event,payload,private)$$;`);
  await db.exec(readFileSync("docs/propositions/fabrication-etape-1-v2.sql", "utf8"));
  await db.exec(readFileSync("docs/propositions/fabrication-etape-2.sql", "utf8"));
  await db.exec(readFileSync("src/lib/mcp/__tests__/sql/banc-fabrication.sql", "utf8"));
  await db.exec(SEED_SQL);
  await db.exec(readFileSync("docs/propositions/mcp-fabrication-a-approuver.sql", "utf8"));
  await db.exec(readFileSync("docs/propositions/mcp-fabrication-piece-modifier-a-approuver.sql", "utf8"));
  await db.exec(`UPDATE affaires SET phase='signe' WHERE id='${AFFAIRE}';
   INSERT INTO affaires(id,numero,nom,phase) VALUES ('${AUTRE}','TEST-001','Autre chantier fictif','signe');
   INSERT INTO mcp_connections VALUES ('${ACTEUR}','claude',NULL);`);
}, 30000);
beforeEach(async () => {
  await db.exec("BEGIN"); await bureau();
  await db.query("SELECT fabrication_liste_ajouter($1,$2::jsonb)", [AFFAIRE, JSON.stringify([{ nom: "Totem fictif", metiers: [1, 3] }])]);
  await db.query("SELECT fabrication_liste_ajouter($1,$2::jsonb)", [AUTRE, JSON.stringify([{ nom: "Pièce d'un autre chantier", metiers: [1] }])]);
  piece = await value<string>("SELECT id result FROM fabrication_pieces WHERE affaire_id=$1 LIMIT 1", [AFFAIRE]);
  pieceAutre = await value<string>("SELECT id result FROM fabrication_pieces WHERE affaire_id=$1 LIMIT 1", [AUTRE]);
  doc = await value<string>("INSERT INTO affaire_documents(affaire_id,filename,mime_type,taille_bytes,storage_path) VALUES($1,'plan_boite.pdf','application/pdf',10,'x/y.pdf') RETURNING id result", [AFFAIRE]);
});
afterEach(async () => { await db.exec("ROLLBACK"); });
afterAll(async () => { await db.close(); });

describe("Droits fabrication : bureau inchangé, connecteur ouvert au plus juste", () => {
  it("bureau (sans client_id) : mêmes droits qu'avant", async () => {
    for (const a of ["lire", "modifier", "heures", "affichage", "historique"]) expect(await droit(a)).toBe(true);
    expect(await droit("inconnue")).toBe(false);
    await jeton(INCONNU); expect(await droit("lire")).toBe(false);
  });
  it("connecteur : lecture ouverte, modification, heures, affichage et historique fermés hors confirmation", async () => {
    await claude();
    expect(await droit("lire")).toBe(true);
    for (const a of ["modifier", "heures", "affichage", "historique"]) expect(await droit(a)).toBe(false);
    expect(await refuses("SELECT fabrication_document_rattacher($1,$2,$3,'plan')", [AFFAIRE, piece, doc])).toBe(true);
    expect(await refuses("SELECT fabrication_terminer($1,1)", [piece])).toBe(true);
  });
  it("connexion révoquée, absente ou d'un autre client : aucune lecture", async () => {
    await jeton(ACTEUR, "autre-client"); expect(await droit("lire")).toBe(false);
    await db.exec("UPDATE mcp_connections SET revoked_at=now()"); await claude(); expect(await droit("lire")).toBe(false);
  });
  it("le connecteur n'élargit jamais les droits de la personne", async () => {
    await db.query("INSERT INTO mcp_connections VALUES ($1,'claude',NULL)", [INCONNU]);
    await jeton(INCONNU, "claude"); expect(await droit("lire")).toBe(false);
    await db.query("INSERT INTO user_roles VALUES ($1,'ecran_atelier')", [ACTEUR]); await claude(); expect(await droit("lire")).toBe(false);
  });
  it("contexte de confirmation d'un autre outil : modification toujours fermée", async () => {
    await claude();
    await db.query("INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),'modifier_chantier',$1,'claude')", [ACTEUR]);
    expect(await droit("modifier")).toBe(false);
    await db.query("UPDATE mcp_write_dispatch_context SET tool='fabrication_plan_rattacher',user_id=$1", [INCONNU]);
    expect(await droit("modifier")).toBe(false);
  });
  it("fonctions internes non appelables par l'API", async () => {
    expect(await value<boolean>(`SELECT has_function_privilege('authenticated','fabrication_droit_interne(uuid,text)','EXECUTE')
      OR has_function_privilege('anon','fabrication_droit_interne(uuid,text)','EXECUTE')
      OR has_function_privilege('authenticated','mcp_fabrication_ouvert(text)','EXECUTE')
      OR has_function_privilege('anon','mcp_fabrication_apercu_assert(uuid)','EXECUTE')
      OR has_function_privilege('anon','mcp_fabrication_plan_rattacher(uuid,jsonb)','EXECUTE')
      OR has_function_privilege('authenticated','mcp_dispatch_write(text,jsonb,uuid,uuid)','EXECUTE') result`)).toBe(false);
    expect(await value<string>("SELECT proowner::regrole::text result FROM pg_proc WHERE proname='mcp_dispatch_write'")).toBe("mcp_business_rls");
  });
});

describe("Aperçu : contrôle des droits sans écriture", () => {
  it("accepté pour la personne qui peut modifier la fabrication, refusé sinon", async () => {
    await claude(); expect(await refuses("SELECT mcp_fabrication_apercu_assert($1)", [AFFAIRE])).toBe(false);
    await db.query("INSERT INTO mcp_connections VALUES ($1,'claude',NULL)", [INCONNU]);
    await jeton(INCONNU, "claude"); expect(await refuses("SELECT mcp_fabrication_apercu_assert($1)", [AFFAIRE])).toBe(true);
  });
  it("chantier archivé ou connexion révoquée : refusé", async () => {
    await db.query("UPDATE affaires SET archived_at=now() WHERE id=$1", [AUTRE]);
    await claude(); expect(await refuses("SELECT mcp_fabrication_apercu_assert($1)", [AUTRE])).toBe(true);
    await db.exec("UPDATE mcp_connections SET revoked_at=now()");
    expect(await refuses("SELECT mcp_fabrication_apercu_assert($1)", [AFFAIRE])).toBe(true);
  });
  it("mcp_assert_write connaît le nouvel outil et garde les anciens", async () => {
    await claude();
    expect(await value<string>("SELECT mcp_assert_write('fabrication_plan_rattacher') result")).toBe("section.affaires");
    expect(await value<string>("SELECT mcp_assert_write('documents_affaire_televerser') result")).toBe("section.affaires");
    expect(await value<string>("SELECT mcp_assert_write('creer_etape_logistique') result")).toBe("logistique.etape.edit");
    expect(await refuses("SELECT mcp_assert_write('outil_inconnu')")).toBe(true);
  });
});

describe("Rattachement : uniquement pendant une confirmation", () => {
  it("hors confirmation : refusé pour le bureau comme pour le connecteur", async () => {
    expect(await refuses("SELECT mcp_fabrication_plan_rattacher($1,$2::jsonb)", [AFFAIRE, JSON.stringify({ piece_id: piece, document_id: doc })])).toBe(true);
    await claude();
    expect(await refuses("SELECT mcp_fabrication_plan_rattacher($1,$2::jsonb)", [AFFAIRE, JSON.stringify({ piece_id: piece, document_id: doc })])).toBe(true);
    expect(await value<number>("SELECT count(*)::int result FROM fabrication_documents")).toBe(0);
  });
  it("document de la boîte rattaché à la pièce : lien, journal et signal aux tablettes", async () => {
    await claude();
    const avant = await value<number>("SELECT count(*)::int result FROM realtime.test_events WHERE topic IN ('fabrication:metier:1','fabrication:metier:3')");
    const out = await confirmer({ piece_id: piece, usage: "plan", document_id: doc });
    expect(out).toMatchObject({ document_id: doc, piece_id: piece, usage: "plan", filename: "plan_boite.pdf", rattache: true, document_deja_present: false, affaire_id: AFFAIRE });
    expect(await value<number>("SELECT count(*)::int result FROM fabrication_documents WHERE piece_id=$1 AND document_id=$2 AND usage='plan' AND cree_par=$3", [piece, doc, ACTEUR])).toBe(1);
    expect(await value<number>("SELECT count(*)::int result FROM fabrication_journal WHERE piece_id=$1 AND evenement='document' AND reference_document=$2", [piece, doc])).toBe(1);
    expect(await value<number>("SELECT count(*)::int result FROM realtime.test_events WHERE topic IN ('fabrication:metier:1','fabrication:metier:3')")).toBeGreaterThan(avant);
    // rejouer ne crée pas de doublon
    expect((await confirmer({ piece_id: piece, usage: "plan", document_id: doc })).rattache).toBe(true);
    expect(await value<number>("SELECT count(*)::int result FROM fabrication_documents")).toBe(1);
  });
  it("chantier entier (piece_id null) et usage par défaut « plan »", async () => {
    await claude();
    const out = await confirmer({ piece_id: null, document_id: doc });
    expect(out).toMatchObject({ piece_id: null, usage: "plan", rattache: true });
    expect(await value<number>("SELECT count(*)::int result FROM fabrication_documents WHERE piece_id IS NULL AND document_id=$1", [doc])).toBe(1);
  });
  it("pièce d'un autre chantier, pièce supprimée, document inconnu ou usage inconnu : refusés, rien d'écrit", async () => {
    await claude();
    for (const p of [{ piece_id: pieceAutre, document_id: doc }, { piece_id: piece, document_id: INCONNU }, { piece_id: piece, document_id: doc, usage: "devis" }]) {
      await db.exec("SAVEPOINT essai");
      await expect(confirmer(p)).rejects.toThrow();
      await db.exec("ROLLBACK TO SAVEPOINT essai");
    }
    await db.query("UPDATE fabrication_pieces SET supprime_le=now() WHERE id=$1", [piece]);
    await db.exec("SAVEPOINT essai");
    await expect(confirmer({ piece_id: piece, document_id: doc })).rejects.toThrow();
    await db.exec("ROLLBACK TO SAVEPOINT essai");
    expect(await value<number>("SELECT count(*)::int result FROM fabrication_documents")).toBe(0);
  });
  it("fichier envoyé : document créé dans la boîte du chantier puis rattaché ; même fichier renvoyé = pas de copie", async () => {
    await claude();
    const out = await confirmer(fichier());
    expect(out).toMatchObject({ piece_id: piece, usage: "plan", filename: "plan_fictif.pdf", rattache: true, document_deja_present: false });
    expect(await value<number>("SELECT count(*)::int result FROM affaire_documents WHERE affaire_id=$1 AND empreinte_sha256=$2 AND uploaded_by=$3", [AFFAIRE, sha, ACTEUR])).toBe(1);
    const encore = await confirmer(fichier({ piece_id: null }));
    expect(encore).toMatchObject({ document_id: out.document_id, piece_id: null, document_deja_present: true, rattache: true });
    expect(await value<number>("SELECT count(*)::int result FROM affaire_documents WHERE empreinte_sha256=$1", [sha])).toBe(1);
    expect(await value<number>("SELECT count(*)::int result FROM fabrication_documents WHERE document_id=$1", [out.document_id])).toBe(2);
  });
  it("chemin de dépôt ou type incohérent : refusé", async () => {
    await claude();
    for (const p of [fichier({ storage_path: `${AUTRE}/mcp/${sha}.pdf` }), fichier({ mime: "application/zip" })]) {
      await db.exec("SAVEPOINT essai");
      await expect(confirmer(p)).rejects.toThrow();
      await db.exec("ROLLBACK TO SAVEPOINT essai");
    }
    expect(await value<number>("SELECT count(*)::int result FROM affaire_documents WHERE empreinte_sha256=$1", [sha])).toBe(0);
  });
  it("rattachement en échec après dépôt : le fichier reste dans les documents du chantier et la réponse le dit", async () => {
    await db.exec(`CREATE FUNCTION public.panne_fictive() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'panne fictive'; END $$;
      CREATE TRIGGER panne_fictive BEFORE INSERT ON public.fabrication_documents FOR EACH ROW EXECUTE FUNCTION public.panne_fictive();`);
    await claude();
    const out = await confirmer(fichier());
    expect(out.rattache).toBe(false);
    expect(out.erreur_rattachement).toMatch(/conservé dans les documents du chantier.*panne fictive/);
    expect(await value<number>("SELECT count(*)::int result FROM affaire_documents WHERE id=$1 AND deleted_at IS NULL", [out.document_id])).toBe(1);
    expect(await value<number>("SELECT count(*)::int result FROM fabrication_documents")).toBe(0);
    // sans fichier déposé, l'erreur remonte : rien à conserver
    await db.exec("SAVEPOINT essai");
    await expect(confirmer({ piece_id: piece, document_id: doc })).rejects.toThrow(/panne fictive/);
    await db.exec("ROLLBACK TO SAVEPOINT essai");
  });
  it("personne sans droit de modification : refusée même pendant une confirmation", async () => {
    await db.query("INSERT INTO mcp_connections VALUES ($1,'claude',NULL)", [INCONNU]);
    await jeton(INCONNU, "claude");
    await db.query("INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),'fabrication_plan_rattacher',$1,'claude')", [INCONNU]);
    expect(await refuses("SELECT mcp_dispatch_write('fabrication_plan_rattacher',$1::jsonb,$2,NULL)", [JSON.stringify({ piece_id: piece, document_id: doc }), AFFAIRE])).toBe(true);
  });
  it("les autres outils d'écriture restent répartis comme avant (outil inconnu refusé)", async () => {
    await claude();
    expect(await refuses("SELECT mcp_dispatch_write('outil_inconnu','{}'::jsonb,$1,NULL)", [AFFAIRE])).toBe(true);
  });
});

// Proposition exacte docs/propositions/mcp-fabrication-piece-modifier-a-approuver.sql, chargée après la précédente.
describe("fabrication_piece_modifier : écriture confirmée, mêmes fonctions que le bureau", () => {
  const OUTIL = "fabrication_piece_modifier";
  async function modifier(p: Record<string, unknown>, affaire = AFFAIRE) {
    await db.query("INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),$1,$2,'claude')", [OUTIL, ACTEUR]);
    const out = await value<Record<string, any>>("SELECT mcp_dispatch_write($1,$2::jsonb,$3,NULL) result", [OUTIL, JSON.stringify(p), affaire]);
    await db.exec("DELETE FROM mcp_write_dispatch_context WHERE txid=txid_current()");
    return out;
  }
  async function refuse(p: Record<string, unknown>, affaire = AFFAIRE) {
    await db.exec("SAVEPOINT essai");
    try { await modifier(p, affaire); return null; } catch (e) { return e instanceof Error ? e.message : String(e); }
    finally { await db.exec("ROLLBACK TO SAVEPOINT essai"); await db.exec("RELEASE SAVEPOINT essai"); }
  }
  const version = () => value<number>("SELECT version_liste result FROM fabrication_pieces WHERE id=$1", [piece]);
  const actifs = () => value<number[]>("SELECT coalesce(array_agg(metier_id ORDER BY metier_id),'{}') result FROM fabrication_piece_metiers WHERE piece_id=$1 AND actif", [piece]);

  it("outil connu de mcp_assert_write ; les autres inchangés", async () => {
    await claude();
    expect(await value<string>("SELECT mcp_assert_write('fabrication_piece_modifier') result")).toBe("section.affaires");
    expect(await value<string>("SELECT mcp_assert_write('fabrication_plan_rattacher') result")).toBe("section.affaires");
    expect(await value<string>("SELECT mcp_assert_write('creer_etape_logistique') result")).toBe("logistique.etape.edit");
    expect(await refuses("SELECT mcp_assert_write('outil_inconnu')")).toBe(true);
  });
  it("hors confirmation : refusé pour le bureau comme pour le connecteur, rien n'est écrit", async () => {
    const p = JSON.stringify({ piece_id: piece, version_liste: await version(), valeurs: { finition: "Laque fictive" } });
    expect(await refuses("SELECT mcp_fabrication_piece_modifier($1,$2::jsonb)", [AFFAIRE, p])).toBe(true);
    await claude();
    expect(await refuses("SELECT mcp_fabrication_piece_modifier($1,$2::jsonb)", [AFFAIRE, p])).toBe(true);
    expect(await refuses("SELECT fabrication_piece_enregistrer($1,$2,$3,'{\"finition\":\"x\"}'::jsonb)", [AFFAIRE, piece, await version()])).toBe(true);
    expect(await refuses("SELECT fabrication_metiers_enregistrer($1,ARRAY[1])", [piece])).toBe(true);
    expect(await value<string | null>("SELECT finition result FROM fabrication_pieces WHERE id=$1", [piece])).toBeNull();
  });
  it("champs modifiés : valeur écrite, version augmentée, journal « modifie », signal aux tablettes", async () => {
    await claude();
    const v = await version();
    const avant = await value<number>("SELECT count(*)::int result FROM realtime.test_events WHERE topic IN ('fabrication:metier:1','fabrication:metier:3')");
    const out = await modifier({ piece_id: piece, version_liste: v, valeurs: { finition: "Laque fictive", emplacement: "Travée 3", note_atelier: "Chant visible à soigner", dimensions: "1000 × 500", quantite: 4 } });
    expect(out).toMatchObject({ piece_id: piece, nom: "Totem fictif", version_liste: v + 1, champs_modifies: ["dimensions", "emplacement", "finition", "note_atelier", "quantite"], metiers: null, affaire_id: AFFAIRE });
    expect(await value<any>("SELECT jsonb_build_object('f',finition,'e',emplacement,'n',note_atelier,'d',dimensions,'q',quantite,'nom',nom) result FROM fabrication_pieces WHERE id=$1", [piece]))
      .toEqual({ f: "Laque fictive", e: "Travée 3", n: "Chant visible à soigner", d: "1000 × 500", q: 4, nom: "Totem fictif" });
    expect(await value<number>("SELECT count(*)::int result FROM fabrication_journal WHERE piece_id=$1 AND evenement='modifie' AND acteur_id=$2", [piece, ACTEUR])).toBe(1);
    expect(await value<number>("SELECT count(*)::int result FROM realtime.test_events WHERE topic IN ('fabrication:metier:1','fabrication:metier:3')")).toBeGreaterThan(avant);
    expect(await actifs()).toEqual([1, 3]);
  });
  it("null vide un texte ; métiers appliqués seulement s'ils sont fournis", async () => {
    await claude();
    const journal = () => value<number>("SELECT count(*)::int result FROM fabrication_journal WHERE piece_id=$1 AND evenement='metiers'", [piece]);
    const avant = await journal();
    await modifier({ piece_id: piece, version_liste: await version(), valeurs: { note_atelier: "Note fictive" } });
    expect(await actifs()).toEqual([1, 3]); expect(await journal()).toBe(avant);
    const out = await modifier({ piece_id: piece, version_liste: await version(), valeurs: { note_atelier: null }, metiers: [1, 9] });
    expect(out.metiers).toEqual([1, 9]); expect(await actifs()).toEqual([1, 9]);
    expect(await value<string | null>("SELECT note_atelier result FROM fabrication_pieces WHERE id=$1", [piece])).toBeNull();
    expect(await journal()).toBe(avant + 1);
  });
  it("pièce modifiée depuis l'aperçu : refusée, rien n'est écrit", async () => {
    const v = await version();
    await db.query("SELECT fabrication_piece_enregistrer($1,$2,$3,'{\"emplacement\":\"Bureau fictif\"}'::jsonb)", [AFFAIRE, piece, v]);
    await claude();
    expect(await refuse({ piece_id: piece, version_liste: v, valeurs: { finition: "Laque fictive" } })).toMatch(/modifiée depuis l'aperçu/);
    expect(await value<string | null>("SELECT finition result FROM fabrication_pieces WHERE id=$1", [piece])).toBeNull();
    expect(await version()).toBe(v + 1);
  });
  it("retrait d'un métier déjà terminé : refusé, et la modification des champs est annulée avec lui", async () => {
    await db.query("SELECT fabrication_terminer($1,1)", [piece]);
    await claude();
    const v = await version();
    expect(await refuse({ piece_id: piece, version_liste: v, valeurs: { finition: "Laque fictive" }, metiers: [3] })).toMatch(/déjà terminé/);
    expect(await value<string | null>("SELECT finition result FROM fabrication_pieces WHERE id=$1", [piece])).toBeNull();
    expect(await version()).toBe(v); expect(await actifs()).toEqual([1, 3]);
    expect((await modifier({ piece_id: piece, version_liste: v, valeurs: { finition: "Laque fictive" }, metiers: [1] })).metiers).toEqual([1]);
  });
  it("champs et arguments hors liste, valeurs vides, quantité invalide : refusés", async () => {
    await claude();
    const v = await version();
    for (const valeurs of [{ nom: "Autre nom" }, { code: "X1" }, { lien_3d: "https://exemple.test/x" }, {}, { quantite: 0 }, { quantite: "3" }, { finition: "x", prix: 1 }])
      expect(await refuse({ piece_id: piece, version_liste: v, valeurs })).not.toBeNull();
    expect(await refuse({ piece_id: piece, version_liste: v })).toMatch(/Au moins un champ/);
    expect(await refuse({ piece_id: piece, version_liste: v, valeurs: { finition: "x" }, supprimer: true })).toMatch(/Argument refusé/);
    expect(await refuse({ piece_id: piece, valeurs: { finition: "x" } })).toMatch(/version/);
    expect(await refuse({ piece_id: piece, version_liste: v, valeurs: { finition: "x" }, metiers: [6] })).toMatch(/Métiers atelier attendus/);
    expect(await version()).toBe(v);
  });
  it("pièce d'un autre chantier, supprimée, ou chantier archivé : refusés", async () => {
    await claude();
    expect(await refuse({ piece_id: pieceAutre, version_liste: 1, valeurs: { finition: "x" } })).toMatch(/absente de ce chantier/);
    await db.query("UPDATE fabrication_pieces SET supprime_le=now() WHERE id=$1", [piece]);
    expect(await refuse({ piece_id: piece, version_liste: await version(), valeurs: { finition: "x" } })).toMatch(/absente de ce chantier/);
    await db.query("UPDATE affaires SET archived_at=now() WHERE id=$1", [AUTRE]);
    expect(await refuse({ piece_id: pieceAutre, version_liste: 1, valeurs: { finition: "x" } }, AUTRE)).toMatch(/archivé/);
  });
  it("droits : personne sans droit refusée même en confirmation ; le contexte d'un autre outil n'ouvre rien", async () => {
    const v = await version();
    await db.query("INSERT INTO mcp_connections VALUES ($1,'claude',NULL)", [INCONNU]);
    await jeton(INCONNU, "claude");
    await db.query("INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),$1,$2,'claude')", [OUTIL, INCONNU]);
    expect(await refuses("SELECT mcp_dispatch_write($1,$2::jsonb,$3,NULL)", [OUTIL, JSON.stringify({ piece_id: piece, version_liste: v, valeurs: { finition: "x" } }), AFFAIRE])).toBe(true);
    await db.exec("DELETE FROM mcp_write_dispatch_context");
    await claude();
    await db.query("INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),'modifier_chantier',$1,'claude')", [ACTEUR]);
    expect(await droit("modifier")).toBe(false);
    await db.query("UPDATE mcp_write_dispatch_context SET tool=$1", [OUTIL]);
    expect(await droit("modifier")).toBe(true);
    for (const a of ["heures", "affichage", "historique"]) expect(await droit(a)).toBe(false);
    await db.exec("DELETE FROM mcp_write_dispatch_context");
    expect(await droit("modifier")).toBe(false);
    expect(await refuses("SELECT fabrication_terminer($1,1)", [piece])).toBe(true);
    expect(await value<boolean>(`SELECT has_function_privilege('anon','mcp_fabrication_piece_modifier(uuid,jsonb)','EXECUTE')
      OR has_function_privilege('authenticated','mcp_fabrication_ouvert(text)','EXECUTE')
      OR has_function_privilege('authenticated','mcp_dispatch_write(text,jsonb,uuid,uuid)','EXECUTE') result`)).toBe(false);
    expect(await value<string>("SELECT proowner::regrole::text result FROM pg_proc WHERE proname='mcp_dispatch_write'")).toBe("mcp_business_rls");
  });
  it("le rattachement de plan et le bureau fonctionnent comme avant", async () => {
    await claude();
    expect((await confirmer({ piece_id: piece, usage: "plan", document_id: doc })).rattache).toBe(true);
    await bureau();
    for (const a of ["lire", "modifier", "heures", "affichage", "historique"]) expect(await droit(a)).toBe(true);
    await db.query("SELECT fabrication_piece_enregistrer($1,$2,$3,'{\"nom\":\"Totem renommé\"}'::jsonb)", [AFFAIRE, piece, await version()]);
    expect(await value<string>("SELECT nom result FROM fabrication_pieces WHERE id=$1", [piece])).toBe("Totem renommé");
  });
});
