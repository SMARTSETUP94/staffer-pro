// Lot 2.32 : la proposition exacte du carnet de teintes, après celles des lots 2.27 et 2.29. Aucune donnée réelle.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ACTEUR, AFFAIRE, AUTRE, CLE, RETOUR, SECOND_AFFAIRE, SQL, creerBanc, photographier } from "./banc-carnet";

let banc: Awaited<ReturnType<typeof creerBanc>>;
let tablette: string, menuiserie: string, piece: string, voisine: string;

beforeAll(async () => {
  banc = await creerBanc();
  tablette = await banc.tablette("Peinture essai");
  menuiserie = await banc.tablette("Menuiserie essai", "{1}");
}, 120_000);
afterAll(async () => { await banc?.close(); });
beforeEach(async () => {
  await banc.db.exec("BEGIN");
  piece = await banc.peinture(AFFAIRE, "Comptoir fictif");
  voisine = await banc.peinture(SECOND_AFFAIRE, "Cloison fictive", false);
});
afterEach(async () => { await banc.db.exec("ROLLBACK"); });

const op = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** Un appel qui doit échouer, sans casser la transaction de l'essai. */
async function refuse(motif: RegExp, f: () => Promise<unknown>) {
  await banc.db.exec("SAVEPOINT refus");
  await expect(f()).rejects.toThrow(motif);
  await banc.db.exec("ROLLBACK TO SAVEPOINT refus; RELEASE SAVEPOINT refus");
}
const FICHE = { nom: "Bleu du comptoir", nuancier: "RAL", code: "5015", produit: "Laque acrylique", brillance: "Satiné", couches: 2,
  sechage_couches_h: 4, sechage_manip_h: 12, recette: [{ nom: "Base", quantite: "2", unite: "L" }, { nom: "Durcisseur", quantite: "10", unite: "%" }],
  couleur: "#3A7CA5" };
const creer = (fiche: Record<string, unknown> = FICHE, o: { operation?: string; affaire?: string | null; cle?: string | null; qui?: string } = {}) =>
  banc.rpc(o.qui ?? "bureau", "carnet_enregistrer", { _operation: o.operation ?? op(1), _teinte: null, _version: null, _fiche: fiche, _affaire: o.affaire ?? null, _cle: o.cle ?? null });
const ecran = (fn: string, args: Record<string, unknown> = {}, empreinte = tablette) => banc.rpc("service", fn, { _empreinte: empreinte, _metier: 3, ...args });
const noter = (etat: string | null, version: number, champs: Record<string, unknown> = {}, affaire = AFFAIRE) =>
  banc.rpc("bureau", "carnet_echantillon_noter", { _affaire: affaire, _cle: CLE, _version: version, _etat: etat, _champs: champs });
const cocher = async (etape: string, coche = true, cible = piece) => {
  const f = await ecran("fabrication_ecran_finition", { _piece: cible });
  await ecran("fabrication_ecran_fiche_cocher", { _piece: cible, _fiche: f.id, _cle: `e:${etape}`, _coche: coche, _prenom: "Théo" });
};
const gamme = () => banc.rpc("bureau", "fabrication_gamme_ecrire", { _metier: 3, _etapes: [{ cle: "appret", t: "Apprêt", x: "" }, { cle: "laque", t: "Laque", x: "" }] });
const durees = (s: Record<string, number | null>) => banc.rpc("bureau", "carnet_sechages_ecrire", { _sechages: s });

describe("Carnet de teintes — la proposition", () => {
  it("s'arrête sans le lot 2.29, avec une phrase claire, et ne s'applique pas deux fois", async () => {
    await refuse(/déjà appliquée/, () => banc.db.exec(SQL));
    await banc.db.exec(RETOUR);
    await banc.db.exec("DROP TABLE public.fabrication_gammes CASCADE");
    await refuse(/Appliquer d'abord la proposition du lot 2\.29/, () => banc.db.exec(SQL));
  });
  it("huit tables fermées : RLS, aucune politique, aucun droit direct", async () => {
    const tables = ["teintes", "versions", "chantiers", "echantillons", "historique", "photos", "envois", "sechages"].map((t) => `carnet_${t}`);
    for (const t of tables) {
      const r = (await banc.db.query<{ rls: boolean; pol: number }>(`SELECT relrowsecurity rls,(SELECT count(*)::int FROM pg_policies WHERE tablename=$1) pol FROM pg_class WHERE relname=$1`, [t])).rows[0]!;
      expect(r, t).toEqual({ rls: true, pol: 0 });
      for (const role of ["anon", "authenticated", "service_role"]) for (const droit of ["SELECT", "INSERT", "UPDATE", "DELETE"])
        expect((await banc.db.query<{ v: boolean }>("SELECT has_table_privilege($1,$2,$3) v", [role, t, droit])).rows[0]!.v, `${role} ${t}`).toBe(false);
    }
  });
  it("droits fonction par fonction : rien pour anon, la tablette par le serveur seulement, l'interne pour personne", async () => {
    const r = (await banc.db.query<{ nom: string; anon: boolean; auth: boolean; service: boolean; cfg: string }>(
      `SELECT proname nom, has_function_privilege('anon',oid,'EXECUTE') anon, has_function_privilege('authenticated',oid,'EXECUTE') auth,
       has_function_privilege('service_role',oid,'EXECUTE') service, array_to_string(proconfig,',') cfg FROM pg_proc
       WHERE pronamespace='public'::regnamespace AND (proname LIKE 'carnet\\_%' OR proname LIKE 'mcp\\_carnet\\_%')`)).rows;
    expect(r.length).toBeGreaterThan(40);
    for (const f of r) {
      expect(f.anon, f.nom).toBe(false);
      expect(f.cfg, f.nom).toBe('search_path=""');
      if (f.nom.startsWith("carnet_ecran_")) expect([f.auth, f.service], f.nom).toEqual([false, true]);
      else if (/^(mcp_)?carnet_int_|^mcp_carnet_assert$/.test(f.nom)) expect([f.auth, f.service], f.nom).toEqual([false, false]);
      else expect([f.auth, f.service], f.nom).toEqual([true, false]);
    }
  });
  it("retour en arrière : la base revient à l'identique du lot 2.29", async () => {
    await creer(FICHE, { affaire: AFFAIRE, cle: CLE });
    await noter("demande", 0);
    await gamme(); await durees({ appret: 4 }); await cocher("appret");
    await banc.db.exec(RETOUR);
    expect(await photographier(banc.db)).toEqual(banc.avant);
  });
});

describe("Carnet — écrire et relire", () => {
  it("une fiche garde ses champs, « Sans référence » est permis, le code n'est jamais deviné", async () => {
    const r = await creer(FICHE, { affaire: AFFAIRE, cle: CLE });
    expect(r.ligne).toMatchObject({ nom: "Bleu du comptoir", nuancier: "RAL", code: "5015", couleur: "#3a7ca5", couches: 2, version: 1,
      cree_par: "Camille", chantiers: [{ numero: "REC-6001" }] });
    const sans = await creer({ nom: "Gris d'essai", nuancier: "RAL", code: "" }, { operation: op(2) });
    expect(sans.ligne).toMatchObject({ nuancier: null, code: null, couches: null, recette: [] });
  });
  it("refuse un prix, un lien, un champ inconnu, une couche ou un séchage impossibles, un RAL à deux chiffres", async () => {
    await refuse(/Ni prix/, () => creer({ ...FICHE, mot: "Pot à 42 € chez le fournisseur" }));
    await refuse(/Ni prix/, () => creer({ ...FICHE, produit: "Laque 35 euros" }));
    await refuse(/Ni prix/, () => creer({ ...FICHE, mot: "voir https://exemple.invalid" }));
    await refuse(/Champ refusé/, () => creer({ ...FICHE, prix: 12 }));
    await refuse(/couches/, () => creer({ ...FICHE, couches: 0 }));
    await refuse(/séchage/i, () => creer({ ...FICHE, sechage_manip_h: 1000 }));
    await refuse(/RAL/, () => creer({ ...FICHE, code: "12" }));
    await refuse(/Recette/, () => creer({ ...FICHE, recette: [{ nom: "", quantite: "1" }] }));
    await refuse(/Nom de la teinte/, () => creer({ ...FICHE, nom: " " }));
  });
  it("le même envoi deux fois ne crée qu'une fiche", async () => {
    const a = await creer(), b = await creer();
    expect(b.ligne.id).toBe(a.ligne.id);
    expect((await banc.rpc("bureau", "carnet_lire", { _q: "", _debut: 0 })).total).toBe(1);
  });
  it("une correction garde l'ancienne version ; deux corrections à la fois : la seconde est prévenue", async () => {
    const { ligne } = await creer();
    const corriger = (n: number, version: number, mot: string) =>
      banc.rpc("bureau", "carnet_enregistrer", { _operation: op(n), _teinte: ligne.id, _version: version, _fiche: { mot }, _affaire: null, _cle: null });
    expect((await corriger(2, 1, "Première correction")).ligne).toMatchObject({ version: 2, mot: "Première correction", code: "5015" });
    const seconde = await corriger(3, 1, "Autre correction");
    expect(seconde).toMatchObject({ conflit: true, ligne: { version: 2, mot: "Première correction" } });
    const lu = await banc.rpc("bureau", "carnet_fiche_lire", { _teinte: ligne.id });
    expect(lu.versions).toHaveLength(1);
    expect(lu.versions[0]).toMatchObject({ version: 1, par: "Camille", fiche: { mot: "" } });
    // Rien de changé : pas de nouvelle version.
    expect((await corriger(4, 2, "Première correction")).ligne.version).toBe(2);
  });
  it("une fiche retirée sort de la recherche, ne se modifie plus, et reste en base", async () => {
    const { ligne } = await creer();
    await banc.rpc("bureau", "carnet_retirer", { _teinte: ligne.id, _version: 1 });
    expect((await banc.rpc("bureau", "carnet_lire", { _q: "", _debut: 0 })).total).toBe(0);
    await refuse(/retirée/, () => banc.rpc("bureau", "carnet_enregistrer", { _operation: op(5), _teinte: ligne.id, _version: 2, _fiche: { mot: "x" }, _affaire: null, _cle: null }));
    expect((await banc.db.query<{ n: number }>("SELECT count(*)::int n FROM carnet_teintes")).rows[0]!.n).toBe(1);
  });
  it("cherche par nom sans accent, référence, chantier et effet ; les plus récentes d'abord, 30 au plus", async () => {
    for (let i = 0; i < 32; i++) await creer({ nom: `Teinte ${i}` }, { operation: op(100 + i) });
    await creer({ nom: "Béton ciré", effet: "beton" }, { operation: op(200), affaire: AFFAIRE, cle: CLE });
    await creer(FICHE, { operation: op(201) });
    const chercher = async (q: string, debut = 0) => banc.rpc("bureau", "carnet_lire", { _q: q, _debut: debut });
    expect((await chercher("")).lignes).toHaveLength(30);
    expect((await chercher("", 30)).lignes).toHaveLength(4);
    expect((await chercher("beton cire")).lignes[0].nom).toBe("Béton ciré");
    expect((await chercher("ral 5015")).total).toBe(1);
    expect((await chercher("pavillon des")).total).toBe(1);
    expect((await chercher("%")).total).toBe(0);
    expect((await banc.rpc("bureau", "carnet_couleurs")).map((c: { nom: string }) => c.nom)).toEqual(["Bleu du comptoir"]);
  });
  it("chaque droit : lire la fabrication pour lire, la modifier ou être chef d'atelier pour écrire", async () => {
    await creer();
    for (const [r, lit, ecrit] of [["atelier_chef", true, true], ["admin", true, true], ["bureau_etude", true, true], ["commercial", true, false],
      ["chef_chantier", false, false], ["employe", false, false], ["atelier_metier", false, false], ["ecran_atelier", false, false]] as const) {
      await banc.role(r);
      if (lit) expect((await banc.rpc(AUTRE, "carnet_lire")).ecrire, r).toBe(ecrit);
      else await refuse(/accès refusé/, () => banc.rpc(AUTRE, "carnet_lire"));
      if (!ecrit) await refuse(/accès refusé/, () => creer(FICHE, { qui: AUTRE, operation: op(300) }));
    }
    await refuse(/accès refusé|permission denied/, () => banc.rpc("00000000-0000-0000-0000-0000000000ff", "carnet_lire"));
    await refuse(/accès refusé/, () => creer(FICHE, { qui: "claude", operation: op(301) }));
    await refuse(/accès refusé/, () => banc.rpc("claude", "carnet_retirer", { _teinte: op(1), _version: 1 }));
    await refuse(/accès refusé/, () => banc.rpc("claude", "carnet_photo_chemin", { _photo: op(1) }));
  });
});

describe("Carnet — la tablette", () => {
  it("garde la teinte du chantier, puis la retrouve sous « Dans le carnet » ici et par sa référence ailleurs", async () => {
    let t = await ecran("carnet_ecran_teintes", { _piece: piece });
    expect(t.teintes).toEqual([{ cle: CLE, carnet: [] }]);
    const r = await ecran("carnet_ecran_enregistrer", { _piece: piece, _operation: op(1), _teinte: null, _version: null, _fiche: FICHE, _cle: CLE, _prenom: "Théo" });
    expect(r.ligne).toMatchObject({ cree_par: "Théo", chantiers: [{ numero: "REC-6001" }] });
    t = await ecran("carnet_ecran_teintes", { _piece: piece });
    expect(t.teintes[0].carnet[0].nom).toBe("Bleu du comptoir");
    // Autre chantier : la même référence choisie par le chef la fait apparaître, sans lien.
    await banc.rpc("bureau", "fabrication_affichage_enregistrer", { _affaire: SECOND_AFFAIRE, _affiche: true });
    expect((await ecran("carnet_ecran_teintes", { _piece: voisine })).teintes[0].carnet).toEqual([]);
    await banc.rpc("bureau", "fabrication_teinte_choisir", { _affaire: SECOND_AFFAIRE, _cle: CLE, _nuancier: "RAL", _code: "RAL 5015" });
    expect((await ecran("carnet_ecran_teintes", { _piece: voisine })).teintes[0].carnet[0].id).toBe(r.ligne.id);
    await ecran("carnet_ecran_servir", { _piece: voisine, _teinte: r.ligne.id, _cle: CLE, _prenom: "" });
    expect((await ecran("carnet_ecran_lire", { _q: "galerie" })).total).toBe(1);
  });
  it("sans prénom, la fiche porte le nom du poste", async () => {
    const r = await ecran("carnet_ecran_enregistrer", { _piece: null, _operation: op(1), _teinte: null, _version: null, _fiche: { nom: "Blanc" }, _cle: null, _prenom: "" });
    expect(r.ligne.cree_par).toBe("Peinture essai");
    expect(r.ligne.chantiers).toEqual([]);
  });
  it("un autre métier, une autre pièce, un jeton inconnu : refusés", async () => {
    await refuse(/métier Peinture/, () => banc.rpc("service", "carnet_ecran_lire", { _empreinte: menuiserie, _metier: 1 }));
    await refuse(/Session|session|écran/, () => banc.rpc("service", "carnet_ecran_lire", { _empreinte: "0".repeat(64), _metier: 3 }));
    await refuse(/non affichée/, () => ecran("carnet_ecran_teintes", { _piece: voisine }));
    await refuse(/permission denied/, () => banc.db.exec("SET LOCAL ROLE authenticated; SELECT public.carnet_ecran_lire('x',3)"));
  });
  it("comme les teintes et les étapes, toute tablette appairée passée sur Peinture a le carnet (choix du 30/11)", async () => {
    // Chaque tablette d'atelier accède aux six métiers : le poste « Menuiserie » n'est refusé qu'à son propre métier.
    expect((await banc.rpc("service", "carnet_ecran_lire", { _empreinte: menuiserie, _metier: 3 })).total).toBe(0);
  });
  it("les photos : chemin imposé, quatre au plus, le même envoi une seule fois, jamais le chemin dans la fiche", async () => {
    const { ligne } = await creer();
    const photo = (n: number, chemin?: string) => ecran("carnet_ecran_photo", { _photo: op(n), _teinte: ligne.id, _echantillon: null,
      _chemin: chemin ?? `carnet-teintes/${ligne.id}/${op(n)}.jpg`, _taille: 1000, _prenom: "Théo" });
    await refuse(/Photo invalide/, () => photo(10, "chantier-envois/autre.jpg"));
    for (let i = 10; i < 14; i++) await photo(i);
    expect(await photo(10)).toMatchObject({ deja: true });
    await refuse(/Quatre photos/, () => photo(14));
    const lu = (await ecran("carnet_ecran_lire", {})).lignes[0];
    expect(lu.photos).toHaveLength(4);
    expect(JSON.stringify(lu)).not.toContain("carnet-teintes/");
    expect(await ecran("carnet_ecran_photo_chemin", { _photo: op(10) })).toBe(`carnet-teintes/${ligne.id}/${op(10)}.jpg`);
    await banc.rpc("bureau", "carnet_photo_retirer", { _photo: op(10) });
    expect(await ecran("carnet_ecran_photo_chemin", { _photo: op(10) })).toBeNull();
    await photo(14);
  });
  it("l'échantillon demandé apparaît ; « Fait » une seule fois, avec le prénom, et jamais pour un chantier masqué", async () => {
    await noter("demande", 0, { voulu_le: "2027-01-15", a_qui: "Client fictif" });
    const t = await ecran("carnet_ecran_teintes", { _piece: piece });
    expect(t.demandes).toMatchObject([{ voulu_le: "2027-01-15", etat: "demande" }]);
    const id = t.demandes[0].id;
    const fait = await ecran("carnet_ecran_echantillon_fait", { _echantillon: id, _prenom: "Théo" });
    expect(fait.echantillon).toMatchObject({ etat: "fait", jalons: { fait: { par: "Théo" } } });
    const encore = await ecran("carnet_ecran_echantillon_fait", { _echantillon: id, _prenom: "Autre" });
    expect(encore.echantillon.jalons.fait.par).toBe("Théo");
    await banc.rpc("bureau", "fabrication_affichage_enregistrer", { _affaire: AFFAIRE, _affiche: false });
    await refuse(/non affiché/, () => ecran("carnet_ecran_echantillon_fait", { _echantillon: id, _prenom: "Théo" }));
  });
});

describe("Carnet — les échantillons au bureau", () => {
  it("demandé, fait, envoyé, accepté ; revenir d'un pas ; un nouvel essai repart de « Demandé »", async () => {
    await refuse(/commence par/, () => noter("fait", 0));
    let r = (await noter("demande", 0)).echantillon;
    expect(r).toMatchObject({ etat: "demande", version: 1, nom: "Peinture satinée au pistolet", couleur: "#8fb8c9" });
    await refuse(/Demandé, puis fait/, () => noter("accepte", 1));
    r = (await noter("fait", 1)).echantillon;
    r = (await noter("envoye", 2, { a_qui: "Cliente fictive" })).echantillon;
    r = (await noter("accepte", 3, { mot: "Validé au téléphone" })).echantillon;
    expect(Object.keys(r.jalons).sort()).toEqual(["accepte", "demande", "envoye", "fait"]);
    r = (await noter("retour", 4)).echantillon;
    expect(r.etat).toBe("envoye");
    r = (await noter("refuse", 5)).echantillon;
    r = (await noter("demande", 6)).echantillon;
    expect(Object.keys(r.jalons)).toEqual(["demande"]);
    expect((await noter("fait", 2))).toMatchObject({ conflit: true, echantillon: { version: 7 } });
    await refuse(/Ni prix/, () => noter(null, 7, { mot: "Devis à 300 €" }));
    const lu = await banc.rpc("bureau", "carnet_chantier_lire", { _affaire: AFFAIRE });
    expect(lu.teintes[0]).toMatchObject({ cle: CLE, echantillon: { etat: "demande" } });
    expect(lu.teintes[0].objets[0]).toMatchObject({ nom: "Comptoir fictif" });
    expect(lu.teintes[0].objets[0].faces.length).toBeGreaterThan(0);
  });
  it("modifier demande le droit de modifier la fabrication, jamais par le connecteur", async () => {
    await banc.role("commercial");
    await banc.rpc(AUTRE, "carnet_chantier_lire", { _affaire: AFFAIRE });
    await refuse(/modification refusée/, () => banc.rpc(AUTRE, "carnet_echantillon_noter", { _affaire: AFFAIRE, _cle: CLE, _version: 0, _etat: "demande", _champs: {} }));
    await refuse(/modification refusée/, () => banc.rpc("claude", "carnet_echantillon_noter", { _affaire: AFFAIRE, _cle: CLE, _version: 0, _etat: "demande", _champs: {} }));
    await banc.db.query("UPDATE affaires SET archived_at=now() WHERE id=$1", [AFFAIRE]);
    await refuse(/archivé|refusée/, () => noter("demande", 0));
  });
});

describe("Carnet — le séchage", () => {
  it("durées réglées par le chef d'atelier ou un admin seulement ; une étape sans durée ne change rien", async () => {
    await gamme();
    await banc.role("bureau_etude");
    await refuse(/chef d'atelier/, () => banc.rpc(AUTRE, "carnet_sechages_ecrire", { _sechages: { appret: 4 } }));
    await banc.role("atelier_chef");
    expect(await banc.rpc(AUTRE, "carnet_sechages_ecrire", { _sechages: { appret: 4, laque: null } })).toEqual({ appret: 4 });
    await refuse(/720/, () => durees({ appret: 721 }));
    await cocher("laque");
    expect((await ecran("carnet_ecran_teintes", { _piece: piece })).sechage).toEqual([]);
    expect(await ecran("carnet_ecran_ca_seche")).toEqual([]);
  });
  it("une étape cochée sèche N heures après ; décochée, plus rien ; « Ça sèche » sans nom ni début, la prochaine prête d'abord", async () => {
    await gamme(); await durees({ appret: 4, laque: 12 });
    const seconde = await banc.peinture(SECOND_AFFAIRE, "Socle fictif");
    const avant = Date.now();
    await cocher("laque"); await cocher("appret", true, seconde);
    const t = await ecran("carnet_ecran_teintes", { _piece: piece });
    const fin = Date.parse(t.sechage[0].fin);
    expect(t.sechage[0].cle).toBe("e:laque");
    expect(fin - avant).toBeGreaterThanOrEqual(12 * 3_600_000 - 60_000);
    expect(fin - avant).toBeLessThanOrEqual(12 * 3_600_000 + 60_000);
    const seche = await ecran("carnet_ecran_ca_seche");
    expect(seche.map((x: { piece: string }) => x.piece)).toEqual(["Socle fictif", "Comptoir fictif"]);
    expect(Object.keys(seche[0]).sort()).toEqual(["chantier", "code", "etape", "fin", "numero", "piece", "piece_id"]);
    await cocher("laque", false);
    expect((await ecran("carnet_ecran_ca_seche")).map((x: { piece: string }) => x.piece)).toEqual(["Socle fictif"]);
    // Déjà sec : la pièce sort de la liste.
    await banc.db.query("UPDATE fabrication_fiche_coches SET le = now() - interval '5 hours'");
    expect(await ecran("carnet_ecran_ca_seche")).toEqual([]);
  });
  it("une case cochée avant la proposition n'a pas d'instant : elle ne « sèche » pas", async () => {
    await gamme(); await durees({ appret: 4 });
    await cocher("appret");
    await banc.db.query("UPDATE fabrication_fiche_coches SET le = NULL");
    expect(await ecran("carnet_ecran_ca_seche")).toEqual([]);
  });
});

describe("Carnet — sans compte", () => {
  it("anon ne peut rien appeler", async () => {
    await refuse(/permission denied/, () => banc.db.exec("SET LOCAL ROLE anon; SELECT public.carnet_lire()"));
    await refuse(/permission denied/, () => banc.db.exec("SET LOCAL ROLE anon; SELECT public.carnet_pret()"));
  });
});
