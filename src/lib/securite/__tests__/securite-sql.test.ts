// La proposition « Sécurité » jouée telle quelle sur un PostgreSQL jetable, puis retirée. Tout est inventé.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import {
  ADMIN, CHEF, CHEF_ATELIER, COUPE, C6101, C6102, E, EMPREINTE, ETAPE_MONTAGE, JETON_KARIM, JETON_REFUSE, JETON_YANN, LOGIS, MILA,
  PROPOSITION, RETOUR, RH, SALARIE, SANS_ADRESSE, TABLETTE, aujourdhui, affecter, monterSecurite, plusJours, semer, u,
} from "./banc-securite";

const ETAT = `SELECT jsonb_build_object(
  'fonctions', (SELECT jsonb_object_agg(p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid)) || coalesce((SELECT string_agg(a::text, ',' ORDER BY a::text) FROM unnest(p.proacl) a), ''))
    FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'),
  'tables', (SELECT jsonb_agg(c.relname ORDER BY c.relname) FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','i','S')),
  'droits', (SELECT jsonb_agg(r::text ORDER BY r::text) FROM role_capabilities r),
  'capacites', (SELECT jsonb_agg(c::text ORDER BY c::text) FROM capabilities c)) result`;
const SIGNATURE = `data:image/png;base64,${"A".repeat(200)}`;

let db: PGlite;
let jour: string;
let avant: unknown;

async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  return rows[0]!.result;
}
async function appel<T = any>(qui: string | "service" | null, sql: string, args: unknown[] = [], connecteur = false) {
  const role = qui === null ? "anon" : qui === "service" ? "service_role" : "authenticated";
  const sub = qui === null || qui === "service" ? "" : qui;
  const claims = { role, ...(sub ? { sub } : {}), ...(connecteur ? { client_id: "claude-fictif" } : {}) };
  await db.exec(`SELECT set_config('request.jwt.claim.sub','${sub}',false); SELECT set_config('request.jwt.claims','${JSON.stringify(claims)}',false); SAVEPOINT s; SET ROLE ${role}`);
  try {
    const r = await value<T>(sql, args);
    await db.exec("RESET ROLE; RELEASE SAVEPOINT s");
    return { ok: true as const, r };
  } catch (e) {
    await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s; RESET ROLE");
    return { ok: false as const, message: String((e as Error).message) };
  }
}
async function ok<T = any>(qui: string | "service" | null, sql: string, args: unknown[] = []): Promise<T> {
  const r = await appel<T>(qui, sql, args);
  if (!r.ok) throw new Error(r.message);
  return r.r;
}
const refus = async (qui: string | "service" | null, sql: string, args: unknown[] = [], connecteur = false) => {
  const r = await appel(qui, sql, args, connecteur);
  return r.ok ? null : r.message;
};
const admin = async <T = any>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows;
const nb = async (t: string, where = "true") => value<number>(`SELECT count(*)::int result FROM ${t} WHERE ${where}`);

const regler = async (qui = RH) => {
  await ok(qui, "SELECT securite_reglages_ecrire('etapes', $1::jsonb) result", [JSON.stringify(["Première étape écrite par la RH", "Deuxième"])]);
  await ok(qui, "SELECT securite_reglages_ecrire('personnes', $1::jsonb) result", [JSON.stringify([{ nom: "Personne inventée", numero: "06 00 00 00 99" }])]);
  await ok(qui, "SELECT securite_reglages_ecrire('rappel', $1::jsonb) result", [JSON.stringify("Rappel écrit par la RH")]);
  await ok(qui, "SELECT securite_reglages_ecrire('points_permis', $1::jsonb) result", [JSON.stringify(["Point un", "Point deux"])]);
};
const urgence = (qui: string) => ok<any>(qui, "SELECT securite_urgence() result");
const urgenceTel = (jeton: string) => ok<any>(null, "SELECT securite_public_urgence($1) result", [jeton]);

beforeAll(async () => {
  db = new PGlite({ extensions: { unaccent, pg_trgm } });
  await monterSecurite(db);
  jour = await semer(db);
  avant = await value(ETAT);
  await db.exec(PROPOSITION);
}, 120_000);
afterAll(async () => {
  await db.close();
});
beforeEach(() => db.exec("BEGIN"));
afterEach(() => db.exec("ROLLBACK"));

describe("qui peut quoi", () => {
  it("ferme les tables et les fonctions internes à tous, les fonctions de compte aux visiteurs", async () => {
    for (const t of ["securite_accidents", "securite_reglages", "securite_permis", "securite_controles"])
      for (const q of [null, MILA, ADMIN, "service"] as const) expect(await refus(q, `SELECT count(*)::int result FROM ${t}`)).toMatch(/permission denied/);
    for (const f of ["securite_urgence()", "securite_moi()", "securite_reglages_lire()", "securite_controles_lire()", "securite_accidents_ouverts()",
      `securite_signaler('${randomUUID()}', NULL, 'inconnu', now())`])
      expect(await refus(null, `SELECT ${f} result`)).toMatch(/permission denied/);
    for (const f of [`securite_srv_ecran('${EMPREINTE}')`, `securite_int_urgence('${E.mila}')`, "securite_int_alerter()"])
      expect(await refus(ADMIN, `SELECT ${f} result`)).toMatch(/permission denied/);
  });
  it("refuse le connecteur et un compte coupé", async () => {
    expect(await refus(ADMIN, "SELECT securite_urgence() result", [], true)).toMatch(/Accès refusé/);
    expect(await refus(ADMIN, "SELECT securite_reglages_lire() result", [], true)).toMatch(/Accès refusé/);
    expect(await refus(COUPE, "SELECT securite_urgence() result")).toMatch(/Accès refusé/);
  });
  it("laisse les textes à la RH et aux administrateurs seulement", async () => {
    for (const q of [LOGIS, CHEF, CHEF_ATELIER, MILA]) expect(await refus(q, "SELECT securite_reglages_ecrire('rappel', '\"x\"'::jsonb) result")).toMatch(/Accès refusé/);
    await regler(ADMIN);
    await regler(RH);
    expect(await refus(RH, "SELECT securite_reglages_ecrire('personnes', $1::jsonb) result", [JSON.stringify([{ nom: "A", numero: "appelle-moi" }])])).toMatch(/Numéro illisible/);
  });
  it("dit à chacun ce qu'il peut : contrôles aux chefs d'atelier, à la logistique et aux administrateurs", async () => {
    const moi = async (q: string) => ok<any>(q, "SELECT securite_moi() result");
    for (const q of [ADMIN, LOGIS, CHEF_ATELIER]) expect((await moi(q)).controles).toBe(true);
    for (const q of [RH, CHEF, MILA, TABLETTE]) expect((await moi(q)).controles).toBe(false);
    expect((await moi(RH)).regler).toBe(true);
    expect((await moi(LOGIS)).regler).toBe(false);
  });
  it("ajoute le bouton à tous les rôles de personnes, jamais à un compte d'écran", async () => {
    const roles = (await admin<{ role: string }>("SELECT role::text FROM role_capabilities WHERE capability='securite.urgence'")).map((r) => r.role);
    const tous = (await admin<{ r: string }>("SELECT e::text AS r FROM unnest(enum_range(NULL::app_role)) e")).map((x) => x.r);
    expect([...roles].sort()).toEqual(tous.filter((r) => r !== "ecran_atelier").sort());
  });
});

describe("le bouton « En cas d'accident »", () => {
  it("ne donne rien tant que les étapes, les personnes et le rappel ne sont pas écrits", async () => {
    expect(await urgence(MILA)).toEqual({ pret: false });
    await ok(RH, "SELECT securite_reglages_ecrire('etapes', '[\"Une\"]'::jsonb) result");
    await ok(RH, "SELECT securite_reglages_ecrire('personnes', '[{\"nom\":\"A\",\"numero\":\"0600000000\"}]'::jsonb) result");
    expect(await urgence(MILA)).toEqual({ pret: false });
    await ok(RH, "SELECT securite_reglages_ecrire('rappel', '\"R\"'::jsonb) result");
    expect((await urgence(MILA)).pret).toBe(true);
    await ok(RH, "SELECT securite_reglages_ecrire('etapes', '[]'::jsonb) result");
    expect(await urgence(MILA)).toEqual({ pret: false });
  });
  it("donne les deux chantiers du jour, l'accès et le code, et l'atelier", async () => {
    await regler();
    const u = await urgence(MILA);
    const auj = u.jours.filter((j: any) => j.jour === jour);
    expect(auj.map((j: any) => j.numero)).toEqual(["6101", "6102"]);
    expect(auj[0]).toMatchObject({ adresse: "12 rue Inventée, Paris", acces: "Quai B, 3e étage", code: "4521", debut: "08:00", fin: "17:00", etape: "montage" });
    expect(u.atelier).toBe("8 avenue Fictive, 94400 Vitry");
  });
  it("sépare deux adresses d'un même chantier, chacune avec ses heures et son étape, une nuit comprise", async () => {
    await regler();
    const e = (n: number, type: string, debut: string, fin: string, lieu: string) =>
      db.exec(`INSERT INTO affaire_etapes_logistiques(id,affaire_id,type,date_debut,date_fin,heure_debut,heure_fin,statut,updated_at,lieu_libre)
        VALUES ('${u(n)}','${C6101}','${type}','${jour}','${jour}','${debut}','${fin}','valide',now(),'${lieu}')`);
    await e(410, "chargement", "06:30", "09:00", "Quai atelier");
    await e(411, "demontage", "22:00", "02:00", "Quai atelier");
    await e(412, "finitions", "18:00", "19:00", "Hall client");
    for (const n of [410, 411, 412]) await affecter(db, E.karim, C6101, jour, { etape: u(n) });
    const lignes = (await urgenceTel(JETON_KARIM)).jours.filter((j: any) => j.jour === jour && j.numero === "6101");
    expect(lignes.map((j: any) => [j.adresse, j.debut, j.fin, j.etape, j.nuit ?? false])).toEqual([
      ["Quai atelier", "06:30", "02:00", "chargement", true], ["Hall client", "18:00", "19:00", "finitions", false]]);
  });
  it("laisse l'adresse absente quand Staffing ne la connaît pas, et ne liste rien sans chantier", async () => {
    await regler();
    const karim = await urgenceTel(JETON_KARIM);
    expect(karim.jours[0].numero).toBe("6103");
    expect(karim.jours[0]).not.toHaveProperty("adresse");
    expect((await urgence(SALARIE)).jours).toEqual([]);
  });
  it("répond à un téléphone accepté, jamais à un téléphone refusé", async () => {
    await regler();
    expect((await urgenceTel(JETON_YANN)).jours[0].numero).toBe("6101");
    expect(await urgenceTel(JETON_REFUSE)).toEqual({ pret: false, refuse: true });
  });
  it("sert un écran d'atelier avec l'adresse de l'atelier seulement, et jamais sans session", async () => {
    await regler();
    const e = await ok<any>("service", "SELECT securite_srv_ecran($1) result", [EMPREINTE]);
    expect(e.pret).toBe(true);
    expect(e.atelier).toBe("8 avenue Fictive, 94400 Vitry");
    expect(e).not.toHaveProperty("jours");
    expect(await refus("service", "SELECT securite_srv_ecran($1) result", ["0".repeat(64)])).toMatch(/refusée/);
  });
});

describe("« Prévenir la direction et la RH »", () => {
  const envoyer = (qui: string, cle: string, le = new Date().toISOString(), affaire: string | null = C6101, lieu = "chantier") =>
    ok<any>(qui, "SELECT securite_signaler($1,$2,$3,$4) result", [cle, affaire, lieu, le]);
  it("écrit la phrase demandée, à la direction et à la RH, une seule fois pour le même envoi", async () => {
    const cle = randomUUID(), le = `${jour}T14:10:00+01:00`;
    const a = await envoyer(MILA, cle, le);
    expect(a.ok).toBe(true);
    const b = await envoyer(MILA, cle, le);
    expect(b.rejoue).toBe(true);
    expect(await nb("securite_accidents")).toBe(1);
    const n = await admin<{ user_id: string; message: string }>("SELECT user_id, message FROM notifications WHERE titre='Accident signalé' ORDER BY user_id");
    expect(n.map((x) => x.user_id)).toEqual([ADMIN, RH]);
    // L'heure réelle est bornée à maintenant : la phrase garde le numéro et le prénom.
    expect(n[0]!.message).toMatch(/^Un accident a été signalé sur 6101 (le \d\d\/\d\d )?à \d{1,2} h \d\d par Mila\. Appelle Mila\.$/);
  });
  it("refuse de reprendre la clé d'une autre personne", async () => {
    const cle = randomUUID();
    await envoyer(MILA, cle);
    expect((await envoyer(SALARIE, cle)).refus).toBeTruthy();
    expect(await nb("securite_accidents")).toBe(1);
  });
  it("part d'un téléphone accepté et d'un écran, pas d'un téléphone refusé", async () => {
    const tel = (j: string) => ok<any>(null, "SELECT securite_public_signaler($1,$2,$3,'chantier',now()) result", [j, randomUUID(), C6101]);
    expect((await tel(JETON_YANN)).ok).toBe(true);
    expect((await tel(JETON_REFUSE)).refus).toMatch(/appelle directement/);
    await ok("service", "SELECT securite_srv_ecran_signaler($1,$2,now()) result", [EMPREINTE, randomUUID()]);
    const m = await admin<{ message: string }>("SELECT DISTINCT message FROM notifications WHERE titre='Accident signalé' AND message LIKE '%atelier%'");
    expect(m[0]!.message).toMatch(/^Un accident a été signalé à l'atelier à .* depuis l'écran « Menuiserie »\. Appelle l'atelier\.$/);
  });
  it("reste en tête chez la RH, avec son rappel, jusqu'à « C'est traité »", async () => {
    await regler();
    await envoyer(MILA, randomUUID());
    const ouverts = await ok<any>(RH, "SELECT securite_accidents_ouverts() result");
    expect(ouverts.rappel).toBe("Rappel écrit par la RH");
    expect(ouverts.lignes).toHaveLength(1);
    expect(await refus(LOGIS, "SELECT securite_accident_traiter($1) result", [ouverts.lignes[0].id])).toMatch(/Accès refusé/);
    expect((await ok<any>(RH, "SELECT securite_accident_traiter($1) result", [ouverts.lignes[0].id])).lignes).toEqual([]);
  });
  it("n'a aucune colonne capable de recevoir un nom de blessé", async () => {
    const colonnes = await admin<{ c: string }>(
      "SELECT column_name AS c FROM information_schema.columns WHERE table_name='securite_accidents' AND data_type IN ('text','character varying','jsonb','json') ORDER BY 1",
    );
    // Une seule, et la base n'y accepte que trois mots.
    expect(colonnes.map((x) => x.c)).toEqual(["lieu"]);
    expect(await admin("SELECT 1 FROM pg_constraint WHERE conrelid='securite_accidents'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%lieu%inconnu%'")).toHaveLength(1);
    // Partout ailleurs, le texte libre est celui du permis, du contrôle et des réglages de la RH.
    const libres = await admin<{ c: string }>(`
      SELECT c.table_name || '.' || c.column_name AS c FROM information_schema.columns c
      WHERE c.table_name LIKE 'securite\\_%' AND c.data_type IN ('text','jsonb')
        AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = ('public.' || c.table_name)::regclass AND k.contype = 'c'
          AND pg_get_constraintdef(k.oid) ~ ('\\y' || c.column_name || '\\y') AND pg_get_constraintdef(k.oid) ~ '(ANY|~|securite_int_signature)')
      ORDER BY 1`);
    expect(libres.map((x) => x.c)).toEqual([
      "securite_controle_faits.par_qui", "securite_controles.endroit", "securite_controles.mot", "securite_controles.nom",
      "securite_permis.autorise_par", "securite_permis.lieu", "securite_permis.points", "securite_permis.qui_fait", "securite_permis.ronde_par",
      "securite_permis.travail", "securite_reglages.valeur",
    ]);
  });
});

describe("les contrôles à l'heure", () => {
  const creer = async (x: Record<string, unknown> = {}, qui = CHEF_ATELIER) =>
    (await ok<any>(qui, "SELECT securite_controle_enregistrer(NULL,$1,$2::jsonb) result", [randomUUID(), JSON.stringify({ nom: "Contrôle inventé", famille: "extincteur", metier_id: 1, periodicite: 30, ...x })])).id as string;
  const faire = (id: string, le: string, par: string | null = null, qui = LOGIS) =>
    ok<any>(qui, "SELECT securite_controle_faire($1,$2,$3,$4,NULL,NULL) result", [id, randomUUID(), le, par]);
  const alerter = () => value<number>("SELECT securite_int_alerter() result");

  it("ne compte qu'une fois un contrôle fait deux fois le même jour", async () => {
    const id = await creer();
    await faire(id, jour);
    const b = await faire(id, jour, "Entreprise inventée", ADMIN);
    expect(b.deja).toBe(true);
    const f = await admin<{ par_qui: string }>("SELECT par_qui FROM securite_controle_faits");
    expect(f).toEqual([{ par_qui: "Entreprise inventée" }]);
  });
  it("refuse une date à venir, un mot de santé et qui n'a pas le droit", async () => {
    const id = await creer();
    expect(await refus(LOGIS, "SELECT securite_controle_faire($1,$2,$3,NULL,NULL,NULL) result", [id, randomUUID(), plusJours(jour, 1)])).toMatch(/aujourd'hui au plus tard/);
    await expect(creer({ nom: "Brancard du blessé" })).rejects.toThrow(/Aucune donnée de santé/);
    for (const q of [CHEF, MILA, RH]) expect(await refus(q, "SELECT securite_controles_lire() result")).toMatch(/Accès refusé/);
    expect(await refus(LOGIS, "SELECT securite_controle_faire($1,$2,$3,NULL,'securite/controles/x/y.jpg','image/jpeg') result", [id, randomUUID(), jour])).toMatch(/photo n'est pas arrivée/);
  });
  it("prévient le chef du métier une seule fois par échéance, dès quatorze jours avant", async () => {
    const id = await creer({ periodicite: 30 });
    await faire(id, plusJours(jour, -15)); // échéance dans 15 jours : pas encore
    expect(await alerter()).toBe(0);
    await admin("UPDATE securite_controle_faits SET fait_le = fait_le - 1"); // dans 14 jours
    expect(await alerter()).toBe(1);
    expect(await alerter()).toBe(0);
    await admin("UPDATE securite_controle_faits SET fait_le = fait_le - 40"); // autre échéance, dépassée
    expect(await alerter()).toBe(1);
    const n = await admin<{ user_id: string; titre: string }>("SELECT user_id, titre FROM notifications WHERE titre LIKE 'Contrôle%'");
    expect(n.map((x) => x.user_id)).toEqual([CHEF_ATELIER, CHEF_ATELIER]);
    expect(n.map((x) => x.titre).sort()).toEqual(["Contrôle en retard", "Contrôle à faire dans deux semaines"]);
  });
  it("sans date ou sans rythme, aucune alerte", async () => {
    await creer({ periodicite: 30 });
    const b = await creer({ periodicite: "" });
    await faire(b, plusJours(jour, -400));
    expect(await alerter()).toBe(0);
    const l = (await ok<any>(LOGIS, "SELECT securite_controles_lire() result")).lignes;
    expect(l.find((x: any) => x.id === b)).not.toHaveProperty("echeance");
  });
});

describe("le permis de feu", () => {
  const champs = (x: Record<string, unknown> = {}) => ({ jour, debut: "09:00", fin: "11:00", lieu: "Hall inventé, allée 3", travail: "Soudure d'un cadre", qui_fait: "Entreprise inventée", autorise_par: "Responsable du lieu", points: [{ texte: "Point un", etat: "oui" }, { texte: "Point deux", etat: "sans_objet" }], ...x });
  const enregistrer = (qui: string | null, x = champs(), id: string | null = null, jeton: string | null = null, affaire = C6101) =>
    ok<any>(qui, "SELECT securite_permis_enregistrer($1,$2,$3,$4,$5::jsonb) result", [jeton, randomUUID(), id, affaire, JSON.stringify(x)]);
  const signer = (qui: string | null, p: { id: string; version: string }, jeton: string | null = null, deux = true) =>
    ok<any>(qui, "SELECT securite_permis_signer($1,$2,$3,$4,$5) result", [jeton, p.id, p.version, SIGNATURE, deux ? SIGNATURE : null]);

  it("s'écrit par qui modifie les étapes et par le chef d'équipe du jour, sur un compte ou un téléphone", async () => {
    await regler();
    expect((await enregistrer(LOGIS)).id).toBeTruthy();
    expect((await enregistrer(null, champs(), null, JETON_YANN)).id).toBeTruthy();
    for (const q of [MILA, SALARIE, CHEF, RH]) expect((await enregistrer(q)).refus).toMatch(/chef d'équipe du jour/);
    expect((await enregistrer(null, champs(), null, JETON_KARIM)).refus).toBeTruthy();
    // Chef un jour, pas le lendemain.
    expect((await enregistrer(null, champs({ jour: plusJours(jour, 1) }), null, JETON_YANN)).refus).toBeTruthy();
    // Chef sur le 6101, pas sur le 6102.
    expect((await enregistrer(null, champs(), null, JETON_YANN, C6102)).refus).toBeTruthy();
    await affecter(db, E.chef, C6102, jour, { chef: true });
    expect((await enregistrer(CHEF, champs(), null, null, C6102)).id).toBeTruthy();
  });
  it("reste « à signer » tant qu'il manque une case ou une signature, puis ne change plus", async () => {
    await regler();
    const incomplet = await enregistrer(LOGIS, champs({ autorise_par: "" }));
    expect((await signer(LOGIS, incomplet)).refus).toMatch(/avant de signer/);
    const sansPoint = await enregistrer(LOGIS, champs({ points: [{ texte: "Point un" }] }));
    expect((await signer(LOGIS, sansPoint)).refus).toMatch(/chaque point/);
    const p = await enregistrer(LOGIS);
    expect((await signer(LOGIS, p, null, false)).refus).toMatch(/deux signatures/);
    expect((await signer(LOGIS, { id: p.id, version: "ancienne" })).refus).toMatch(/a changé/);
    expect((await signer(LOGIS, p)).ok).toBe(true);
    expect((await signer(LOGIS, p)).deja).toBe(true);
    expect((await enregistrer(LOGIS, champs(), p.id)).refus).toMatch(/ne se change plus/);
    expect((await ok<any>(LOGIS, "SELECT securite_permis_retirer(NULL,$1) result", [p.id])).refus).toBeTruthy();
    const ronde = (par: string) => ok<any>(LOGIS, "SELECT securite_permis_ronde(NULL,$1,'12:30',$2) result", [p.id, par]);
    expect((await ronde("victime")).refus).toMatch(/santé/);
    expect((await ronde("Nora")).ok).toBe(true);
    expect((await ronde("Autre")).deja).toBe(true);
  });
  it("ne se signe pas sans la liste de la RH, et n'accepte aucun point inventé", async () => {
    const p = await enregistrer(LOGIS, champs({ points: [] }));
    expect((await signer(LOGIS, p)).refus).toMatch(/La RH n'a pas encore écrit/);
    expect((await enregistrer(LOGIS)).refus).toMatch(/liste des points/);
  });
  it("range le PDF signé dans les documents : sans catégorie tant que « securite » n'existe pas", async () => {
    await regler();
    const p = await enregistrer(LOGIS);
    const chemin = `${C6101}/securite/permis-${p.id}-${"a".repeat(16)}.pdf`;
    const ranger = (c = chemin, compte: string | null = LOGIS, jeton: string | null = null) =>
      ok<any>("service", "SELECT securite_srv_permis_ranger($1,$2,$3,false,$4,1200) result", [jeton, compte, p.id, c]);
    await admin("INSERT INTO storage.objects(bucket_id,name) VALUES ('affaires-photos',$1)", [chemin]);
    expect(await ranger()).toBeNull(); // pas signé
    await signer(LOGIS, p);
    expect(await ranger(chemin, MILA)).toBeNull(); // pas le droit
    expect(await ranger(`${C6101}/ailleurs.pdf`)).toBeNull();
    const d = await ranger();
    expect(d.id).toBeTruthy();
    expect((await ranger()).deja).toBe(true);
    const docs = await admin<{ categorie: string | null; filename: string }>("SELECT categorie, filename FROM affaire_documents");
    expect(docs).toHaveLength(1);
    expect(docs[0]!.categorie).toBeNull();
    expect(docs[0]!.filename).toMatch(/^Permis de feu 6101 du \d\d-\d\d-\d{4} 09h00\.pdf$/);
  });
  it("prend la catégorie « securite » si elle existe", async () => {
    await regler();
    await admin("ALTER TABLE affaire_documents DROP CONSTRAINT banc_categorie");
    const p = await enregistrer(null, champs(), null, JETON_YANN);
    await signer(null, p, JETON_YANN);
    const chemin = `${C6101}/securite/permis-${p.id}-${"b".repeat(16)}.pdf`;
    await admin("INSERT INTO storage.objects(bucket_id,name) VALUES ('affaires-photos',$1)", [chemin]);
    await ok("service", "SELECT securite_srv_permis_ranger($1,NULL,$2,false,$3,1200) result", [JETON_YANN, p.id, chemin]);
    expect((await admin<{ categorie: string }>("SELECT categorie FROM affaire_documents"))[0]!.categorie).toBe("securite");
  });
});

describe("l'encadré d'un chantier", () => {
  it("laisse marquer « nécessaire » à qui modifie le chantier, et seulement lire aux autres", async () => {
    expect((await ok<any>(LOGIS, "SELECT securite_attendu($1,'note_calcul',true) result", [C6101])).attendus).toEqual(["note_calcul"]);
    const chef = await ok<any>(CHEF, "SELECT securite_chantier($1) result", [C6101]);
    expect(chef).toEqual({ peut_marquer: false, attendus: ["note_calcul"] });
    expect(await refus(CHEF, "SELECT securite_attendu($1,'pv_feu',true) result", [C6101])).toMatch(/Accès refusé/);
    expect(await ok(SALARIE, "SELECT securite_chantier($1) result", [SANS_ADRESSE])).toBeNull();
    expect(await ok(LOGIS, "SELECT securite_permis_lire(NULL,$1) result", [ETAPE_MONTAGE])).toBeNull();
  });
});

it("retire tout : la base revient exactement à ce qu'elle était", async () => {
  await db.exec("ROLLBACK; BEGIN");
  await db.exec(RETOUR);
  expect(await value(ETAT)).toEqual(avant);
  expect(await aujourdhui(db)).toBe(jour);
});
