// Lot 2.31 : la base décide. Droits, versions, états, fichier remplacé, tablette, connecteur, retour en arrière.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ACTEUR, AFFAIRE, DOC, DOC2, DOC_AUTRE, RETOUR, SECOND_AFFAIRE, creerBanc, photographier } from "./banc-visuels";
import { listeSchema, historiqueSchema } from "../regles";

let banc: Awaited<ReturnType<typeof creerBanc>>;
let tablette: string, autreTablette: string, piece: string;
beforeAll(async () => {
  banc = await creerBanc();
  const pieces = await banc.impression(AFFAIRE, ["Socle central"]);
  piece = pieces[0]!.id;
  tablette = await banc.tablette("Impression 1");
  autreTablette = await banc.tablette("Impression 2");
}, 120_000);
afterAll(async () => { await banc.close(); });
beforeEach(async () => { await banc.db.exec("BEGIN"); });
afterEach(async () => { await banc.db.exec("ROLLBACK"); });

/** Un refus attendu, sans casser la transaction d'essai. */
async function refus(f: () => Promise<unknown>, message?: RegExp) {
  await banc.db.exec("SAVEPOINT refus");
  let erreur: unknown;
  try { await f(); } catch (e) { erreur = e; }
  await banc.db.exec("ROLLBACK TO SAVEPOINT refus");
  expect(erreur, "un refus était attendu").toBeDefined();
  if (message) expect(String((erreur as Error).message)).toMatch(message);
}
const ajouter = async (champs: Record<string, unknown> = {}, qui = "bureau", affaire = AFFAIRE) =>
  (await banc.rpc(qui, "visuels_enregistrer", { _affaire: affaire, _lignes: [{ nom: "Panneau A", largeur_mm: 2400, hauteur_mm: 1200, exemplaires: 3, piece_id: affaire === AFFAIRE ? piece : null, ...champs }] })).ajoutes[0] as string;
const lire = async (affaire = AFFAIRE) => listeSchema.parse(await banc.rpc("bureau", "visuels_lire", { _affaire: affaire }));
const ligne = async (id: string) => (await lire()).lignes.find((l) => l.id === id)!;
const etat = async (id: string, cible: string, extra: Record<string, unknown> = {}) =>
  banc.rpc("bureau", "visuels_etat", { _visuel: id, _version: (await ligne(id)).version, _cible: cible, ...extra });
const relier = async (id: string, doc = DOC) => banc.rpc("bureau", "visuels_relier", { _visuel: id, _version: (await ligne(id)).version, _document: doc });
const bon = async (champs: Record<string, unknown> = {}) => { const id = await ajouter(champs); await relier(id); await etat(id, "bon"); return id; };
const imprimer = (id: string, de: number, a: number, options: { qui?: string; operation?: string; fichier?: string; prenom?: string; metier?: number } = {}) =>
  banc.rpc("service", "visuels_ecran_imprimer", { _empreinte: options.qui ?? tablette, _metier: options.metier ?? 9, _visuel: id, _fichier: options.fichier ?? DOC, _de: de, _a: a, _operation: options.operation ?? crypto.randomUUID(), _prenom: options.prenom ?? "Léa" });

describe("droits", () => {
  it("les tables n'ont aucun accès direct et chaque fonction a ses seuls appelants", async () => {
    const q = async (s: string) => (await banc.db.query<{ v: boolean }>(`SELECT ${s} v`)).rows[0]!.v;
    for (const role of ["anon", "authenticated", "service_role"]) for (const t of ["visuels", "visuels_historique"])
      expect(await q(`has_table_privilege('${role}','public.${t}','SELECT,INSERT,UPDATE,DELETE')`)).toBe(false);
    const fonctions = (await banc.db.query<{ f: string; n: string }>("SELECT oid::regprocedure::text f, proname n FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname ~ '^(mcp_)?visuels_'")).rows;
    expect(fonctions.length).toBeGreaterThan(20);
    for (const { f, n } of fonctions) {
      expect(await q(`has_function_privilege('anon','${f}','EXECUTE')`), `anon ${n}`).toBe(false);
      if (n.includes("_int_") || n === "mcp_visuels_assert") for (const r of ["authenticated", "service_role"]) expect(await q(`has_function_privilege('${r}','${f}','EXECUTE')`), `${r} ${n}`).toBe(false);
      if (n.startsWith("visuels_ecran")) expect(await q(`has_function_privilege('authenticated','${f}','EXECUTE')`), n).toBe(false);
    }
  });
  it("lit qui lit la fabrication, écrit qui la modifie", async () => {
    await ajouter();
    const commercial = await banc.role("commercial");
    expect((await banc.rpc(commercial, "visuels_lire", { _affaire: AFFAIRE })).modifier).toBe(false);
    await refus(() => ajouter({}, commercial), /modification refusée/);
    const be = await banc.role("bureau_etude");
    await ajouter({ nom: "Par le BE" }, be);
    for (const r of ["atelier_metier", "ecran_atelier", "employe", null]) {
      const qui = await banc.role(r);
      await refus(() => banc.rpc(qui, "visuels_lire", { _affaire: AFFAIRE }), /lecture refusée/);
    }
  });
  it("un responsable de projet n'écrit que sur son chantier", async () => {
    const qui = await banc.role(null);
    await banc.db.query("INSERT INTO employes(id,profile_id,actif,prenom) VALUES('00000000-0000-0000-0000-0000000000e1',$1,true,'Sam')", [qui]);
    await banc.db.query("INSERT INTO affaire_roles VALUES($1,'00000000-0000-0000-0000-0000000000e1','responsable_projet')", [AFFAIRE]);
    const id = await ajouter({}, qui);
    expect((await ligne(id)).maj_par).toBe("Sam");
    await refus(() => ajouter({}, qui, SECOND_AFFAIRE), /modification refusée/);
    await refus(() => banc.rpc(qui, "visuels_lire", { _affaire: SECOND_AFFAIRE }), /lecture refusée/);
  });
  it("le connecteur ne passe jamais par les écritures du bureau", async () => {
    await refus(() => ajouter({}, "claude"), /modification refusée/);
    const id = await ajouter();
    await refus(() => banc.rpc("claude", "visuels_etat", { _visuel: id, _version: 1, _cible: "bon" }), /modification refusée/);
    expect((await banc.rpc("claude", "visuels_lire", { _affaire: AFFAIRE })).modifier).toBe(false);
  });
});

describe("la liste", () => {
  it("garde qui a ajouté, modifié et retiré", async () => {
    const id = await ajouter();
    let v = await ligne(id);
    expect(v).toMatchObject({ etat: "attendu", imprimes: 0, maj_par: "Camille", piece_nom: "Socle central", version: 1, jalons: { attendu: { par: "Camille" } } });
    await banc.rpc("bureau", "visuels_enregistrer", { _affaire: AFFAIRE, _lignes: [{ id, version: 1, nom: "Panneau accueil", finition: "mat" }] });
    v = await ligne(id);
    expect(v).toMatchObject({ nom: "Panneau accueil", finition: "mat", largeur_mm: 2400, version: 2 });
    await banc.rpc("bureau", "visuels_retirer", { _visuel: id, _version: 2 });
    expect((await lire()).lignes).toHaveLength(0);
    const h = historiqueSchema.parse(await banc.rpc("bureau", "visuels_historique_lire", { _affaire: AFFAIRE }));
    expect(h.map((e) => [e.geste, e.par])).toEqual([["retrait", "Camille"], ["modification", "Camille"], ["ajout", "Camille"]]);
    expect((h[1]!.detail.avant as Record<string, unknown>).nom).toBe("Panneau A");
  });
  it("prévient la personne qui enregistre sur une ligne changée, sans rien écrire", async () => {
    const id = await ajouter();
    await banc.rpc("bureau", "visuels_enregistrer", { _affaire: AFFAIRE, _lignes: [{ id, version: 1, mot: "première" }] });
    const r = await banc.rpc("bureau", "visuels_enregistrer", { _affaire: AFFAIRE, _lignes: [{ id, version: 1, mot: "seconde" }] });
    expect(r.modifies).toEqual([]);
    expect(r.conflits[0]).toMatchObject({ id, voulu: { mot: "seconde" }, actuel: { mot: "première", version: 2 } });
    expect((await ligne(id)).mot).toBe("première");
    expect((await banc.rpc("bureau", "visuels_etat", { _visuel: id, _version: 1, _cible: "retour" })).conflit).toBe(true);
  });
  it("refuse un champ inconnu, une pièce d'ailleurs et un autre imprimeur sans nom", async () => {
    await refus(() => ajouter({ prix: 12 }), /Champ refusé/);
    await refus(() => ajouter({ imprimeur: "autre" }), /visuels_autre/);
    const ailleurs = (await banc.db.query<{ id: string }>("SELECT id FROM fabrication_pieces WHERE affaire_id=$1 LIMIT 1", [SECOND_AFFAIRE])).rows[0]!.id;
    await refus(() => ajouter({ piece_id: ailleurs }), /Pièce absente/);
  });
  it("un chantier archivé ne se modifie plus, et quitte les tablettes", async () => {
    const id = await bon();
    await banc.db.query("UPDATE affaires SET archived_at=now() WHERE id=$1", [AFFAIRE]);
    await refus(() => ajouter(), /archivé/);
    expect((await banc.rpc("bureau", "visuels_lire", { _affaire: AFFAIRE })).modifier).toBe(false);
    expect(await banc.rpc("service", "visuels_ecran", { _empreinte: tablette, _metier: 9 })).toEqual([]);
    await refus(() => imprimer(id, 0, 1), /absent ou non affiché|non affichée/);
  });
  it("liste ce qui manque des chantiers montés dans les trois semaines", async () => {
    await ajouter();
    const proche = (await banc.db.query<{ d: string }>("SELECT ((current_timestamp AT TIME ZONE 'Europe/Paris')::date+6)::text d")).rows[0]!.d;
    await banc.db.query("UPDATE affaires SET date_montage=$1 WHERE id=$2", [proche, AFFAIRE]);
    const r = await banc.rpc("bureau", "visuels_manquants", {});
    expect(r).toHaveLength(1);
    expect(r[0].lignes[0].nom).toBe("Panneau A");
    await banc.db.query("UPDATE affaires SET date_montage=$1::date+40 WHERE id=$2", [proche, AFFAIRE]);
    expect(await banc.rpc("bureau", "visuels_manquants", {})).toEqual([]);
  });
});

describe("les états", () => {
  it("suivent l'ordre, avec prénom et date, un mot pour revenir de « Bon à imprimer »", async () => {
    const id = await ajouter();
    await refus(() => etat(id, "bon"), /reçu, avec son fichier/);
    await relier(id);
    expect(await ligne(id)).toMatchObject({ etat: "recu", jalons: { recu: { par: "Camille" } }, fichier: { nom: "panneau-v1.pdf" } });
    await refus(() => etat(id, "imprime", { _imprimes: 1 }), /Bon à imprimer/);
    await etat(id, "bon");
    await refus(() => etat(id, "retour", { _mot: "" }), /mot est obligatoire/);
    await etat(id, "imprime", { _imprimes: 2 });
    await refus(() => etat(id, "pose"), /Tous les exemplaires/);
    await etat(id, "imprime", { _imprimes: 3 });
    await etat(id, "pose");
    expect((await ligne(id)).etat).toBe("pose");
    await etat(id, "retour"); await etat(id, "retour");
    expect(await ligne(id)).toMatchObject({ etat: "bon", imprimes: 0 });
    await etat(id, "retour", { _mot: "mauvaise couleur" });
    await etat(id, "retour");
    expect(await ligne(id)).toMatchObject({ etat: "attendu", fichier: null });
  });
  it("un fichier changé après « Bon » revient à « Reçu » et le dit", async () => {
    const id = await bon();
    await etat(id, "imprime", { _imprimes: 1 });
    await relier(id, DOC2);
    expect(await ligne(id)).toMatchObject({ etat: "recu", imprimes: 0, alerte: "Le fichier a changé après « Bon à imprimer »", fichier: { id: DOC2 } });
    expect((await ligne(id)).jalons.bon).toBeUndefined();
  });
  it("le même document dont le contenu est remplacé, ou retiré des documents, fait aussi revenir", async () => {
    const id = await bon();
    await banc.db.query("UPDATE affaire_documents SET taille_bytes=9999 WHERE id=$1", [DOC]);
    expect(await ligne(id)).toMatchObject({ etat: "recu", alerte: "Le fichier a changé après « Bon à imprimer »" });
    await banc.db.query("UPDATE affaire_documents SET deleted_at=now() WHERE id=$1", [DOC]);
    expect(await ligne(id)).toMatchObject({ etat: "attendu", fichier: null, alerte: "Le fichier a été retiré des documents" });
  });
  it("une nouvelle empreinte du même fichier au contrôle fait aussi revenir", async () => {
    const id = await ajouter(); await relier(id);
    const ctl = (c: string) => banc.rpc("bureau", "visuels_controle", { _visuel: id, _document: DOC, _controle: { niveau: "ok", phrases: [], empreinte: c.repeat(64), format: "2400x1200" } });
    await ctl("a"); await etat(id, "bon");
    expect((await ligne(id)).etat).toBe("bon");
    await ctl("b");
    expect(await ligne(id)).toMatchObject({ etat: "recu", alerte: "Le fichier a changé après « Bon à imprimer »" });
  });
  it("refuse le fichier d'un autre chantier", async () => {
    const id = await ajouter();
    await refus(() => relier(id, DOC_AUTRE), /Document absent/);
  });
});

describe("la tablette", () => {
  it("montre la file de l'atelier, grise ce qui n'est pas prêt, sans heure ni chemin", async () => {
    const pret = await bon(); const attendu = await ajouter({ nom: "Panneau B" });
    await ajouter({ nom: "Chez Smart Sery", imprimeur: "smart_sery" });
    const file = await banc.rpc("service", "visuels_ecran", { _empreinte: tablette, _metier: 9 });
    expect(file.map((v: any) => v.id).sort()).toEqual([pret, attendu].sort());
    const texte = JSON.stringify(file);
    expect(texte).not.toMatch(/essai\/|"le":|maj_le/);
    const dePiece = await banc.rpc("service", "visuels_ecran", { _empreinte: tablette, _metier: 9, _piece: piece });
    expect(dePiece).toHaveLength(3);
    const fichier = await banc.rpc("service", "visuels_ecran_fichier", { _empreinte: tablette, _metier: 9, _visuel: pret });
    expect(fichier.storage_path).toBe("essai/v1.pdf");
  });
  it("garde un visuel fini du jour pour annuler, puis le retire de la file le lendemain", async () => {
    const id = await bon({ exemplaires: 1 });
    await imprimer(id, 0, 1);
    const file = () => banc.rpc("service", "visuels_ecran", { _empreinte: tablette, _metier: 9 });
    expect((await file()).map((v: any) => [v.etat, v.imprimes])).toEqual([["imprime", 1]]);
    await banc.db.query("UPDATE visuels SET jalons=jsonb_set(jalons,'{imprime,le}',to_jsonb(now()-interval '2 days')) WHERE id=$1", [id]);
    expect(await file()).toEqual([]);
  });
  it("donne à l'aperçu du bureau la même lecture qu'à la tablette, sans rien écrire", async () => {
    await bon(); await ajouter({ nom: "Panneau B" });
    for (const _piece of [null, piece])
      expect(await banc.rpc("bureau", "visuels_apercu_ecran", { _piece })).toEqual(await banc.rpc("service", "visuels_ecran", { _empreinte: tablette, _metier: 9, _piece }));
    await refus(() => banc.rpc("claude", "visuels_apercu_ecran", { _piece: null }), /Aperçu réservé/);
    const commercial = await banc.role("commercial");
    await refus(() => banc.rpc(commercial, "visuels_apercu_ecran", { _piece: null }), /Aperçu réservé/);
  });
  it("refuse un autre métier, une session inconnue et le bureau", async () => {
    await bon();
    await refus(() => banc.rpc("service", "visuels_ecran", { _empreinte: tablette, _metier: 3 }), /Impression UV/);
    await refus(() => banc.rpc("service", "visuels_ecran", { _empreinte: "0".repeat(64), _metier: 9 }), /Session/);
    await refus(() => banc.rpc("bureau", "visuels_ecran", { _empreinte: tablette, _metier: 9 }));
  });
  it("compte exemplaire par exemplaire, le même envoi une seule fois, sans écraser une autre tablette", async () => {
    const id = await bon();
    const operation = crypto.randomUUID();
    expect(await imprimer(id, 0, 1, { operation })).toMatchObject({ ecrit: true, etat: "imprime", imprimes: 1, par: "Léa" });
    expect(await imprimer(id, 0, 1, { operation })).toMatchObject({ ecrit: true, imprimes: 1 });
    // L'autre tablette croit encore qu'il n'y en a aucun : rien n'est écrit, le vrai compte revient.
    expect(await imprimer(id, 0, 1, { qui: autreTablette, prenom: "" })).toMatchObject({ ecrit: false, imprimes: 1 });
    expect(await imprimer(id, 1, 2, { qui: autreTablette, prenom: "" })).toMatchObject({ ecrit: true, imprimes: 2, par: "Impression 2" });
    expect(await imprimer(id, 2, 1)).toMatchObject({ ecrit: true, imprimes: 1 });
    expect(await imprimer(id, 1, 0)).toMatchObject({ ecrit: true, etat: "bon", imprimes: 0, par: null });
    // Un envoi répété après d'autres gestes ne recommence rien.
    expect(await imprimer(id, 0, 1, { operation })).toMatchObject({ imprimes: 0 });
  });
  it("n'imprime ni avant « Bon » ni après un changement de fichier", async () => {
    const id = await ajouter(); await relier(id);
    expect(await imprimer(id, 0, 1)).toMatchObject({ ecrit: false, etat: "recu" });
    await etat(id, "bon"); await relier(id, DOC2); await etat(id, "bon");
    expect(await imprimer(id, 0, 1, { fichier: DOC })).toMatchObject({ ecrit: false, imprimes: 0 });
    await refus(() => imprimer(id, 0, 2), /Geste invalide/);
    await refus(() => imprimer(id, 0, 1, { metier: 3 }), /Impression UV/);
  });
});

describe("le connecteur", () => {
  const apercu = (lignes: unknown[], hash = "h".repeat(64), affaire = AFFAIRE) => banc.rpc("claude", "mcp_visuels_apercu", { _affaire: affaire, _arguments_hash: hash, _lignes: lignes });
  const confirmer = (id: string, lignes: unknown[], hash = "h".repeat(64)) => banc.rpc("claude", "mcp_visuels_confirmer", { _confirmation_id: id, _arguments_hash: hash, _lignes: lignes });
  it("montre avant d'écrire, écrit une seule fois, et seulement ce qui a été montré", async () => {
    const lignes = [{ nom: "Depuis Claude", largeur_mm: 600, hauteur_mm: 400 }];
    const a = await apercu(lignes);
    expect(a.lignes[0]).toMatchObject({ nouveau: true, apres: { nom: "Depuis Claude", etat: "attendu" } });
    expect((await lire()).lignes).toHaveLength(0);
    expect(await confirmer(a.confirmation_id, [{ nom: "Autre chose" }])).toMatchObject({ statut: "refused" });
    expect((await confirmer(a.confirmation_id, lignes)).statut).toBe("executed");
    expect((await confirmer(a.confirmation_id, lignes)).idempotent).toBe(true);
    const toutes = (await lire()).lignes;
    expect(toutes).toHaveLength(1);
    expect(toutes[0]!.maj_par).toBe("Camille · Claude");
    const journal = (await banc.db.query<{ statut: string }>("SELECT statut FROM mcp_audit_log WHERE tool='visuels_enregistrer' ORDER BY created_at, statut")).rows.map((r) => r.statut);
    expect(journal.sort()).toEqual(["executed", "preview", "refused"]);
  });
  it("refuse si la ligne a changé depuis l'aperçu", async () => {
    const id = await ajouter();
    const lignes = [{ id, version: 1, mot: "de Claude" }];
    const a = await apercu(lignes);
    await banc.rpc("bureau", "visuels_enregistrer", { _affaire: AFFAIRE, _lignes: [{ id, version: 1, mot: "du bureau" }] });
    expect(await confirmer(a.confirmation_id, lignes)).toMatchObject({ statut: "refused", error: expect.stringContaining("a changé entre-temps") });
    expect((await ligne(id)).mot).toBe("du bureau");
  });
  it("ne dit jamais « Bon à imprimer » et ne retire rien", async () => {
    const id = await ajouter(); await relier(id);
    const v = (await ligne(id)).version;
    await refus(() => apercu([{ id, version: v, geste: "bon" }]), /Bon à imprimer/);
    await refus(() => apercu([{ id, version: v, etat: "bon" }]), /Champ refusé/);
    await refus(() => apercu([{ id, version: v, retire_le: "2027-01-01" }]), /Champ refusé/);
    await etat(id, "bon"); await etat(id, "imprime", { _imprimes: 1 });
    // Revenir d'« Imprimé » ferait redire « Bon » : refusé aussi.
    await refus(async () => apercu([{ id, version: (await ligne(id)).version, geste: "retour" }]), /Bon à imprimer/);
    await refus(async () => apercu([{ id, version: (await ligne(id)).version, imprimes: 0 }]), /Bon à imprimer/);
  });
  it("suit les droits, la connexion et les interrupteurs ; 60 lignes au plus", async () => {
    await refus(() => apercu(Array.from({ length: 61 }, (_, i) => ({ nom: `V${i}` }))), /60 lignes/);
    await banc.db.query("UPDATE mcp_connections SET revoked_at=now()");
    await refus(() => apercu([{ nom: "X" }]), /Écriture MCP refusée/);
    await banc.db.query("UPDATE mcp_connections SET revoked_at=NULL");
    await banc.db.query("DELETE FROM flags_essai WHERE cle='mcp_v2_write'");
    await refus(() => apercu([{ nom: "X" }]), /Écriture MCP refusée/);
    await banc.db.query("INSERT INTO flags_essai VALUES('mcp_v2_write')");
    await banc.db.query("UPDATE user_roles SET role='commercial' WHERE user_id=$1", [ACTEUR]);
    await refus(() => apercu([{ nom: "X" }]), /modification refusée/);
  });
});

describe("retour en arrière", () => {
  it("rend la base à l'identique, les documents restent", async () => {
    await bon();
    await banc.db.exec(RETOUR);
    expect(await photographier(banc.db)).toEqual(banc.avant);
    expect((await banc.db.query("SELECT 1 FROM affaire_documents WHERE id=$1", [DOC])).rows).toHaveLength(1);
  });
});
