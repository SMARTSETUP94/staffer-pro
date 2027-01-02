// La proposition « La permanence » jouée telle quelle après « Mon chantier » sur un PostgreSQL jetable, puis retirée.
// Données inventées ; la base disparaît à la fin.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import {
  ADMIN, BE, E, ETAPE_PERM, JETON, JETON_KARIM, JETON_REFUSE, JETON_YANN, LOGIS, NINA, PLATEAU, PROJET, PROPOSITION,
  PROPOSITION_1, RETOUR, VITRINE, monterPermanence, permanenceVitrine, plusJours, semerPermanence,
} from "./banc-permanence";
import { monterBase } from "../../hors-ligne/__tests__/banc-chaine";

const ETAT = `SELECT jsonb_build_object(
  'fonctions', (SELECT jsonb_object_agg(p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid)) || coalesce((SELECT string_agg(a::text, ',' ORDER BY a::text) FROM unnest(p.proacl) a), ''))
    FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'),
  'tables', (SELECT jsonb_agg(c.relname ORDER BY c.relname) FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','i','S')),
  'declencheurs', (SELECT jsonb_agg(tgname ORDER BY tgname) FROM pg_trigger WHERE NOT tgisinternal),
  'droits', (SELECT jsonb_agg(r::text ORDER BY r::text) FROM role_capabilities r),
  'capacites', (SELECT jsonb_agg(key ORDER BY key) FROM capabilities)) result`;

let db: PGlite;
let jour: string;
let avant: unknown;

async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  return rows[0]!.result;
}
type Qui = string | { service: true };
async function appel<T = any>(qui: Qui, sql: string, args: unknown[] = [], client?: string) {
  const role = typeof qui === "object" ? "service_role" : qui ? "authenticated" : "anon";
  const sub = typeof qui === "string" ? qui : "";
  const claims = { role, ...(sub ? { sub } : {}), ...(client ? { client_id: client } : {}) };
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
async function ok<T = any>(qui: Qui, sql: string, args: unknown[] = []): Promise<T> {
  const r = await appel<T>(qui, sql, args);
  if (!r.ok) throw new Error(r.message);
  return r.r;
}
const refus = async (qui: Qui, sql: string, args: unknown[] = [], client?: string) => {
  const r = await appel(qui, sql, args, client);
  return r.ok ? "" : r.message;
};
const S = { service: true } as const;
const nb = (t: string, where = "true") => value<number>(`SELECT count(*)::int result FROM ${t} WHERE ${where}`);
/** L'instant « ce jour-là à cette heure », heure de Paris. */
const instant = (d: string, h: string) => value<string>(`SELECT to_jsonb(($1::date + $2::time) AT TIME ZONE 'Europe/Paris') #>> '{}' result`, [d, h]);

const page = (jeton = JETON, affaire = PLATEAU) => ok<any>("", "SELECT chantier_public_lire($1,$2) result", [jeton, affaire]);
const perm = async (jeton = JETON, affaire = PLATEAU) => (await page(jeton, affaire)).permanence;
const ecrire = (jeton: string | null, geste: Record<string, unknown>, qui = "") =>
  ok<any>(qui, "SELECT permanence_ecrire($1,$2::jsonb) result", [jeton, JSON.stringify(geste)]);
const POINTS = [
  { id: "00000000-0000-4000-8000-00000000a001", texte: "Décor fixé" },
  { id: "00000000-0000-4000-8000-00000000a002", texte: "Câbles rangés" },
];
const ronde = (jeton: string, plus: Record<string, unknown> = {}) =>
  ecrire(jeton, { genre: "ronde", affaire_id: PLATEAU, points: POINTS.map((p) => ({ ...p, etat: "bon" })), finie: false, ...plus });
const envoyer = (jeton: string | null, e: Record<string, unknown>, fichiers: string[] = [], controle = false, compte: string | null = null) =>
  ok<any>(S, "SELECT permanence_srv_envoi($1,$2,$3::jsonb,$4::text[],$5) result", [jeton, compte, JSON.stringify(e), fichiers, controle]);
const depannage = (plus: Record<string, unknown> = {}) => ({
  genre: "depannage", cle: randomUUID(), affaire_id: PLATEAU, quoi: "Porte de décor recollée", pourquoi: "casse", servi: "Colle, deux vis", demande_par: "Rose Imaginée", ...plus,
});
const relais = (plus: Record<string, unknown> = {}) => ({ genre: "relais", cle: randomUUID(), affaire_id: PLATEAU, texte: "La trappe grince", ...plus });
const empreinte = "0123456789abcdef".repeat(4);
async function photo(cle: string, n = 1, affaire = PLATEAU) {
  const chemin = `permanence/${affaire}/${cle}-${n}-${empreinte.slice(0, 16)}.jpg`;
  await db.exec(`INSERT INTO storage.objects(bucket_id,name) VALUES ('affaires-photos','${chemin}')`);
  return chemin;
}
const SIGNATURE = `data:image/png;base64,${"A".repeat(200)}`;
const bureau = (qui: string, affaire = PLATEAU) => ok<any>(qui, "SELECT permanence_bureau($1) result", [affaire]);
const demande = (affaire = PLATEAU, note: string | null = null) =>
  value<string>(`INSERT INTO facturation_demandes(affaire_id, nature, note, demandee_par) VALUES ($1,'situation',$2,'${ADMIN}') RETURNING id result`, [affaire, note]);
const noteDe = (id: string) => value<string | null>("SELECT note result FROM facturation_demandes WHERE id = $1", [id]);

beforeAll(async () => {
  db = new PGlite({ extensions: { unaccent, pg_trgm } });
  await monterPermanence(db);
  avant = await value(ETAT);
  await db.exec(PROPOSITION);
  jour = await semerPermanence(db);
}, 240_000);
afterAll(async () => {
  await db?.close();
});
beforeEach(() => db.exec("BEGIN"));
afterEach(() => db.exec("ROLLBACK"));

describe("qui peut quoi", () => {
  it("s'arrête avec une phrase claire sans « Mon chantier »", async () => {
    const vide = new PGlite({ extensions: { unaccent, pg_trgm } });
    await monterBase(vide);
    await vide.exec(PROPOSITION_1);
    await expect(vide.exec(PROPOSITION)).rejects.toThrow("Il faut d'abord appliquer hors-ligne-2-a-approuver.sql");
    await vide.close();
  }, 240_000);
  it("ferme les tables et les fonctions internes à tous", async () => {
    for (const t of ["permanence_listes", "permanence_rondes", "permanence_depannages", "permanence_relais", "permanence_lus"])
      for (const q of ["", NINA, ADMIN, S] as const) expect(await refus(q, `SELECT count(*)::int result FROM ${t}`)).toMatch(/permission denied/);
    for (const f of [`permanence_bureau('${PLATEAU}')`, "permanence_a_regarder()", `permanence_connecteur_lire(ARRAY['${PLATEAU}']::uuid[])`])
      expect(await refus("", `SELECT ${f} result`)).toMatch(/permission denied/);
    for (const f of [`permanence_int_page('${PLATEAU}', NULL, NULL)`, `permanence_int_noter('${randomUUID()}')`,
      `permanence_srv_photo(NULL, '${ADMIN}', 'relais', '${randomUUID()}', 1)`])
      expect(await refus(ADMIN, `SELECT ${f} result`)).toMatch(/permission denied/);
  });
  it("laisse la liste au chef de projet, au bureau d'études et aux administrateurs, jamais au connecteur", async () => {
    const ecrit = (q: string, rev: number, client?: string) =>
      appel(q, "SELECT permanence_liste_ecrire($1,$2::jsonb,$3) result", [PLATEAU, JSON.stringify([{ texte: "Décor fixé" }]), rev], client);
    for (const q of [LOGIS, NINA]) expect((await ecrit(q, 0)).ok).toBe(false);
    expect((await ecrit(ADMIN, 0, "claude")).ok).toBe(false);
    expect((await ecrit(PROJET, 0)).ok).toBe(true);
    expect((await ecrit(BE, 1)).ok).toBe(true);
    const perime = await ecrit(ADMIN, 1);
    expect(perime.ok ? "" : perime.message).toMatch(/La liste a changé entre-temps/);
    expect((await bureau(ADMIN)).points).toHaveLength(1);
    // Une autre liste pour partir : celle du Plateau, proposée à la Vitrine.
    const autres = await ok<any>(ADMIN, "SELECT permanence_listes_autres($1) result", [VITRINE]);
    expect(autres).toEqual([{ affaire_id: PLATEAU, numero: "7014", nom: "Plateau fictif", points: ["Décor fixé"] }]);
    expect(await refus(LOGIS, "SELECT permanence_listes_autres($1) result", [VITRINE])).toMatch(/Réservé/);
  });
});

describe("où ça se passe", () => {
  it("un jour de tournage pour la personne placée, ou une étape « permanence » ; sinon rien", async () => {
    expect((await perm()).jours.map((j: any) => j.jour)).toEqual([jour, plusJours(jour, 1)]);
    expect((await perm(JETON_KARIM, VITRINE)).jours).toEqual([]);
    await permanenceVitrine(db, plusJours(jour, 1));
    expect((await perm(JETON_KARIM, VITRINE)).jours.map((j: any) => j.jour)).toEqual([plusJours(jour, 1)]);
    expect((await page(JETON_KARIM, PLATEAU)).acces).toBe("non");
  });
  it("une nuit qui passe minuit compte pour la veille, jusqu'à midi", async () => {
    const nuit = plusJours(jour, -2);
    await permanenceVitrine(db, nuit, "20:00", "02:00");
    const j = (h: string, d = plusJours(nuit, 1)) => instant(d, h).then((q) => value<string | null>("SELECT permanence_int_jour($1,$2,$3)::text result", [E.karim, VITRINE, q]));
    expect(await j("01:00")).toBe(nuit);
    expect(await j("11:00")).toBe(nuit);
    expect(await j("13:00")).toBeNull();
    expect(await j("23:00", nuit)).toBe(nuit);
    const r = await ecrire(JETON_KARIM, { genre: "ronde", affaire_id: VITRINE, quand: await instant(plusJours(nuit, 1), "01:00"), points: [{ ...POINTS[0], etat: "bon" }], finie: true });
    expect(r).toEqual({ ok: true, jour: nuit });
  });
});

describe("la ronde", () => {
  it("une par personne et par jour, avec un prénom et le jour, jamais l'heure ; on la rouvre le jour même", async () => {
    expect(await ronde(JETON, { finie: true })).toEqual({ ok: true, jour });
    expect(await ronde(JETON_YANN)).toEqual({ ok: true, jour });
    expect(await ronde(JETON, { finie: true })).toEqual({ ok: true, jour });
    expect(await nb("permanence_rondes")).toBe(2);
    const mienne = (await perm()).rondes;
    expect(mienne).toEqual([{ jour, prenom: "Nina", finie: true, points: POINTS.map((p) => ({ ...p, etat: "bon" })) }]);
    await ronde(JETON, { finie: false });
    expect((await perm()).rondes[0].finie).toBe(false);
    const colonnes = await value<string[]>("SELECT jsonb_agg(column_name) result FROM information_schema.columns WHERE table_name='permanence_rondes' AND data_type LIKE '%time%'");
    expect(colonnes).toBeNull();
  });
  it("refuse un autre chantier, un jour sans permanence et le lendemain du dernier jour ; accepte une ronde de la veille", async () => {
    expect((await ronde(JETON_KARIM)).refus).toMatch(/plus accessible/);
    expect((await ecrire(JETON_KARIM, { genre: "ronde", affaire_id: VITRINE, points: [] })).refus).toMatch(/Pas de permanence/);
    const hier = plusJours(jour, -1);
    await permanenceVitrine(db, hier);
    await db.exec(`DELETE FROM assignations WHERE affaire_id='${VITRINE}' AND date='${jour}'`);
    expect((await ecrire(JETON_KARIM, { genre: "ronde", affaire_id: VITRINE, points: [] })).refus).toBeTruthy();
    expect(await ecrire(JETON_KARIM, { genre: "ronde", affaire_id: VITRINE, quand: await instant(hier, "15:00"), points: [] })).toEqual({ ok: true, jour: hier });
    expect((await ecrire(JETON_REFUSE, { genre: "ronde", affaire_id: PLATEAU, points: [] })).refus).toMatch(/plus accessible/);
    await db.exec("UPDATE heures_options SET valeur='ferme' WHERE cle='hors_ligne'");
    expect((await ronde(JETON)).refus).toMatch(/plus accessible/);
    expect((await page()).acces).toBe("non");
  });
  it("garde ce que la personne a vu quand la liste change pendant la ronde ; un problème demande un mot", async () => {
    await ok(PROJET, "SELECT permanence_liste_ecrire($1,$2::jsonb,0) result", [PLATEAU, JSON.stringify(POINTS)]);
    await ronde(JETON);
    await ok(PROJET, "SELECT permanence_liste_ecrire($1,$2::jsonb,1) result", [PLATEAU, JSON.stringify([{ id: POINTS[0]!.id, texte: "Décor bien fixé" }, { texte: "Issue dégagée" }])]);
    await ronde(JETON, { finie: true });
    const p = await perm();
    expect(p.points.map((x: any) => x.texte)).toEqual(["Décor bien fixé", "Issue dégagée"]);
    expect(p.rondes[0].points.map((x: any) => x.texte)).toEqual(["Décor fixé", "Câbles rangés"]);
    expect((await ronde(JETON, { points: [{ ...POINTS[0], etat: "probleme" }] })).refus).toBe("Envoi illisible");
    const cle = randomUUID();
    await ronde(JETON, { points: [{ ...POINTS[0], etat: "probleme", mot: "Une latte bouge", envoi: cle }], finie: true });
    const b = await bureau(ADMIN);
    expect(b.rondes[0]).toMatchObject({ prenom: "Nina", jour, finie: true, points: [{ texte: "Décor fixé", etat: "probleme", mot: "Une latte bouge", envoi: cle }] });
  });
});

describe("le dépannage", () => {
  it("une fois par clé, avec ses photos arrivées et une signature ; le chargé d'affaires est prévenu", async () => {
    const d = depannage({ empreintes: [empreinte], signature: SIGNATURE });
    expect(await envoyer(JETON, d, [], true)).toEqual({ ok: true, controle: true, affaire_id: PLATEAU });
    expect((await envoyer(JETON, d, [`permanence/${PLATEAU}/${d.cle}-1-${empreinte.slice(0, 16)}.jpg`])).refus).toBe("La photo n'est pas arrivée.");
    const chemin = await photo(d.cle as string);
    expect(await envoyer(JETON, d, [chemin])).toEqual({ ok: true });
    expect(await envoyer(JETON, d, [chemin])).toEqual({ ok: true, rejoue: true });
    expect((await envoyer(JETON, { ...d, quoi: "Autre chose" }, [chemin])).refus).toMatch(/ne correspond pas/);
    expect((await envoyer(JETON_YANN, d, [chemin])).refus).toMatch(/ne correspond pas/);
    expect(await nb("permanence_depannages")).toBe(1);
    expect(await nb("notifications", `titre='Dépannage à regarder' AND user_id='${ADMIN}'`)).toBe(1);
    const b = await bureau(ADMIN);
    expect(b.depannages[0]).toMatchObject({ quoi: "Porte de décor recollée", pourquoi: "casse", demande_par: "Rose Imaginée", photos: 1, signe: true, prenom: "Nina" });
    expect(await ok(ADMIN, "SELECT to_jsonb(permanence_signature($1)) result", [b.depannages[0].id])).toBe(SIGNATURE);
    expect((await envoyer(JETON, depannage({ signature: "data:text/html;base64,AAAA" }))).refus).toBe("Envoi illisible");
    expect((await envoyer(JETON, depannage({ pourquoi: "prix" }))).refus).toBe("Envoi illisible");
    expect((await envoyer(JETON_KARIM, depannage({ affaire_id: VITRINE }))).refus).toMatch(/Pas de permanence/);
    expect(await envoyer(JETON_KARIM, depannage())).toBeNull();
  });
  it("une photo qui attend depuis la veille part encore, et compte pour la veille", async () => {
    const hier = plusJours(jour, -1);
    await permanenceVitrine(db, hier);
    const d = depannage({ affaire_id: VITRINE, quand: await instant(hier, "17:00"), empreintes: [empreinte] });
    const chemin = await photo(d.cle as string, 1, VITRINE);
    expect(await envoyer(JETON_KARIM, d, [chemin])).toEqual({ ok: true });
    expect(await value("SELECT jour::text result FROM permanence_depannages")).toBe(hier);
  });
  it("« à facturer » s'ajoute une seule fois à la note de la demande, sans montant ; annulée, il attend la suivante", async () => {
    await envoyer(JETON, depannage());
    const id = (await bureau(ADMIN)).depannages[0].id;
    const repondre = (r: string, q = ADMIN) => appel(q, "SELECT permanence_repondre($1,$2) result", [id, r]);
    expect((await repondre("a_facturer", NINA)).ok).toBe(false);
    expect((await repondre("a_facturer")).ok).toBe(true);
    // Pas encore de demande : rien ne part tout seul.
    expect(await nb("facturation_demandes")).toBe(0);
    const un = await demande(PLATEAU, "Solde du plateau");
    expect(await noteDe(un)).toBe(`Solde du plateau\nDépannage du ${jour.slice(8, 10)}/${jour.slice(5, 7)} : Porte de décor recollée (casse pendant le tournage). Servi : Colle, deux vis. Demandé par : Rose Imaginée`);
    expect(await noteDe(un)).not.toMatch(/€|EUR/);
    await repondre("a_facturer");
    const deux = await demande(PLATEAU);
    expect(await noteDe(deux)).toBeNull();
    expect((await noteDe(un))!.match(/Dépannage du/g)).toHaveLength(1);
    const change = await repondre("compris");
    expect(change.ok ? "" : change.message).toMatch(/Déjà noté/);
    // Annulée : il revient, sur l'autre demande encore ouverte.
    await db.exec(`UPDATE facturation_demandes SET annulee_le=now(), motif_annulation='erreur' WHERE id='${un}'`);
    expect(await noteDe(deux)).toMatch(/Porte de décor recollée/);
    expect((await bureau(ADMIN)).depannages[0].note).toBe(true);
  });
  it("sur une demande déjà ouverte, l'ajout est immédiat ; ce qui déborde attend", async () => {
    const ouverte = await demande(PLATEAU, "x".repeat(990));
    await envoyer(JETON, depannage());
    const id = (await bureau(ADMIN)).depannages[0].id;
    await ok(ADMIN, "SELECT permanence_repondre($1,'a_facturer') result", [id]);
    expect(await noteDe(ouverte)).toBe("x".repeat(990));
    expect(await nb("permanence_depannages", "facturation_id IS NULL")).toBe(1);
    await db.exec(`UPDATE facturation_demandes SET facture_numero='F1', facturee_le=current_date WHERE id='${ouverte}'`);
    expect(await noteDe(await demande(PLATEAU))).toMatch(/Porte de décor/);
  });
});

describe("le relais", () => {
  const moi = async (jeton = JETON) => (await perm(jeton)).relais;
  const lire = async (jeton: string) => ecrire(jeton, { genre: "lu", relais_id: (await moi(jeton))[0].id });
  it("en tête pour le suivant jusqu'à « J'ai lu » ; retiré avant d'être lu, il disparaît ; lu, il reste", async () => {
    await envoyer(JETON, relais());
    expect((await moi(JETON_YANN))[0]).toMatchObject({ texte: "La trappe grince", prenom: "Nina", mien: false, lu: false, vu: false });
    const id = (await moi())[0].id;
    expect((await moi())[0].mien).toBe(true);
    expect((await ecrire(JETON_YANN, { genre: "retirer", relais_id: id })).refus).toMatch(/Seule la personne/);
    expect(await ecrire(JETON, { genre: "retirer", relais_id: id })).toEqual({ ok: true });
    expect(await moi(JETON_YANN)).toEqual([]);
    await envoyer(JETON, relais({ texte: "Clé chez le régisseur" }));
    expect(await lire(JETON_YANN)).toEqual({ ok: true });
    expect((await moi(JETON_YANN))[0]).toMatchObject({ lu: true, vu: true });
    expect((await ecrire(JETON, { genre: "retirer", relais_id: (await moi())[0].id })).refus).toBe("Déjà lu : il reste.");
    expect((await envoyer(JETON, relais({ texte: "x".repeat(501) }))).refus).toBe("Envoi illisible");
    expect((await ecrire(JETON_KARIM, { genre: "lu", relais_id: (await moi())[0].id })).refus).toMatch(/plus accessible/);
  });
  it("garde sept jours, et plus tant que personne ne l'a lu", async () => {
    await envoyer(JETON, relais());
    await db.exec(`UPDATE permanence_relais SET jour = jour - 20`);
    expect(await moi(JETON_YANN)).toHaveLength(1);
    await lire(JETON_YANN);
    expect(await moi(JETON_YANN)).toEqual([]);
  });
  it("sa photo se lit par les personnes du chantier et le bureau ; celle d'un dépannage par le bureau seul", async () => {
    const r = relais({ empreintes: [empreinte] });
    await envoyer(JETON, r, [await photo(r.cle as string)]);
    const d = depannage({ empreintes: [empreinte] });
    await envoyer(JETON, d, [await photo(d.cle as string)]);
    const rid = await value<string>("SELECT id result FROM permanence_relais");
    const did = await value<string>("SELECT id result FROM permanence_depannages");
    const lirePhoto = (jeton: string | null, q: string | null, g: string, id: string) =>
      ok<any>(S, "SELECT permanence_srv_photo($1,$2,$3,$4,1) result", [jeton, q, g, id]);
    expect(await lirePhoto(JETON_YANN, null, "relais", rid)).toMatchObject({ mime: "image/jpeg" });
    expect(await lirePhoto(JETON_KARIM, null, "relais", rid)).toBeNull();
    expect(await lirePhoto(null, ADMIN, "relais", rid)).not.toBeNull();
    expect(await lirePhoto(null, ADMIN, "depannage", did)).not.toBeNull();
    expect(await lirePhoto(JETON, null, "depannage", did)).toBeNull();
    await db.exec(`UPDATE permanence_relais SET retire_le = now()`);
    expect(await lirePhoto(JETON_YANN, null, "relais", rid)).toBeNull();
  });
});

describe("au bureau et par le connecteur", () => {
  it("« Dépannages à regarder » : ceux du chargé d'affaires et des administrateurs, tant qu'ils n'ont pas de réponse", async () => {
    await envoyer(JETON, depannage());
    expect(await ok(ADMIN, "SELECT permanence_a_regarder() result")).toHaveLength(1);
    expect(await ok(PROJET, "SELECT permanence_a_regarder() result")).toEqual([]);
    expect(await ok(NINA, "SELECT permanence_a_regarder() result")).toEqual([]);
    await ok(ADMIN, "SELECT permanence_repondre($1,'chez_nous') result", [(await bureau(ADMIN)).depannages[0].id]);
    expect(await ok(ADMIN, "SELECT permanence_a_regarder() result")).toEqual([]);
    expect(await bureau(NINA)).toBeNull();
    await db.exec("UPDATE heures_options SET valeur='ferme' WHERE cle='hors_ligne'");
    expect(await bureau(ADMIN)).toBeNull();
  });
  it("le connecteur lit les rondes, les dépannages et les relais, sans photo, signature ni lien", async () => {
    await ronde(JETON, { points: [{ ...POINTS[0], etat: "probleme", mot: "Latte" }], finie: true });
    const d = depannage({ empreintes: [empreinte], signature: SIGNATURE });
    await envoyer(JETON, d, [await photo(d.cle as string)]);
    await envoyer(JETON, relais());
    const lire = (q: string) => appel<any>(q, `SELECT permanence_connecteur_lire(ARRAY['${PLATEAU}']::uuid[]) result`, [], "claude");
    const r = await lire(ADMIN);
    expect(r.ok && r.r[PLATEAU]).toMatchObject({
      rondes: [{ jour, prenom: "Nina", finie: true, problemes: [{ point: "Décor fixé", mot: "Latte" }] }],
      depannages: [{ prenom: "Nina", signe: true, pourquoi: "casse pendant le tournage" }],
      relais: [{ texte: "La trappe grince" }],
    });
    expect(JSON.stringify(r)).not.toMatch(/permanence\/|base64|photo|chemin/);
    expect(await lire(NINA)).toEqual({ ok: true, r: null });
  });
});

describe("retour en arrière", () => {
  it("rend la base identique", async () => {
    await db.exec(RETOUR);
    expect(await value(ETAT)).toEqual(avant);
  });
});
