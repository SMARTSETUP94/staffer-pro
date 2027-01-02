// Lot 2.29 : la proposition exacte, sur PostgreSQL jetable, après celle du lot 2.27. Aucune donnée réelle.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { z } from "zod";
import {
  createIsolatedDatabase,
  ACTEUR,
  AFFAIRE,
  SECOND_AFFAIRE,
} from "../../../../e2e/fabrication/isolated-db";
import { createScreenGateway, hashScreenToken } from "../ecran-core.server";
import { createApercuGateway } from "../apercu-gateway";
import { ficheDebitSchema, phraseDecoupe, type FicheDebit } from "../fiche-debit";
import {
  etapesPeintureSchema,
  ficheFinitionSchema,
  teinteBureauSchema,
  type FicheFinition,
} from "../fiche-finition";

const lireSql = (nom: string) => readFileSync(`docs/propositions/${nom}`, "utf8");
const SQL27 = lireSql("fiches-atelier-a-approuver.sql");
const SQL = lireSql("debit-peinture-a-approuver.sql");
const retourDe = (sql: string) =>
  sql
    .split("\n")
    .filter((l) => l.startsWith("--RETOUR "))
    .map((l) => l.slice(9))
    .join("\n");
const essai = (nom: string) =>
  JSON.parse(readFileSync(`src/lib/fabrication/__tests__/fiches/${nom}.json`, "utf8")) as unknown;
const P1 = "72443c3433278e20",
  P2 = "8f3d3596ef9106c4",
  B = "787c39420c38f1ec";
const AUTRE = "00000000-0000-0000-0000-000000000002";
const CHOISIE = [{ cle: "b679136a869dd7be", nuancier: "RAL", code: "9005", par: "Compte" }];

let banc: Awaited<ReturnType<typeof createIsolatedDatabase>>,
  session: string,
  seconde: string,
  piece: string,
  voisine: string;
let enEssai = false;
let gateway: ReturnType<typeof createScreenGateway>;
type Fonction = { signature: string; definition: string; acl: string; owner: string };
let avant: Fonction[];

async function valeur<T>(sql: string, args: unknown[] = []): Promise<T> {
  if (enEssai) await banc.db.exec("SAVEPOINT lecture");
  try {
    const r = (await banc.db.query<{ v: T }>(sql, args)).rows[0];
    if (!r) throw new Error("Résultat absent");
    if (enEssai) await banc.db.exec("RELEASE SAVEPOINT lecture");
    return r.v;
  } catch (error) {
    if (enEssai) await banc.db.exec("ROLLBACK TO SAVEPOINT lecture; RELEASE SAVEPOINT lecture");
    throw error;
  }
}
const nombre = (sql: string, args: unknown[] = []) => valeur<number>(sql, args);
async function identite(sub: string, claims = '{"role":"authenticated"}') {
  await banc.db.query(
    "SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [sub, claims],
  );
}
const bureau = () => identite(ACTEUR);
const connecteur = () => identite(ACTEUR, '{"role":"authenticated","client_id":"claude"}');
async function role(r: string) {
  await banc.db.query("DELETE FROM user_roles WHERE user_id=$1", [AUTRE]);
  await banc.db.query("INSERT INTO user_roles VALUES($1,$2::app_role)", [AUTRE, r]);
  await identite(AUTRE);
}
const fonctions = async () =>
  (
    await banc.db.query<Fonction>(
      `SELECT oid::regprocedure::text signature, pg_get_functiondef(oid) definition, coalesce(proacl::text,'') acl, proowner::regrole::text owner
       FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind='f' ORDER BY 1`,
    )
  ).rows;
const sonneries = () =>
  nombre(
    "SELECT count(*)::int v FROM realtime.test_events WHERE topic LIKE 'fabrication:metier:%'",
  );
type Depot = { fiche_id: string; etat: string; coches_perdues: number };
const deposer = (
  genre: string,
  contenu: unknown,
  cible: string | null,
  vue: string | null = null,
) =>
  valeur<Depot>("SELECT fabrication_fiche_deposer($1,$2,$3,$4::jsonb,$5) v", [
    AFFAIRE,
    cible,
    genre,
    contenu === null ? null : JSON.stringify(contenu),
    vue,
  ]);
/** Le plan d'essai : le comptoir (objet A) relié à la pièce du banc, la cloison à aucune. */
function plan(cible: string | null = piece): FicheDebit {
  const f = ficheDebitSchema.parse(essai("debit-essai"));
  f.objets["A"]!.piece = cible;
  return f;
}
const finition = (): FicheFinition => ficheFinitionSchema.parse(essai("finition-essai"));
async function service(nom: string, args: Record<string, unknown>) {
  if (!/^fabrication_[a-z_]+$/.test(nom)) throw new Error("Fonction interdite au banc");
  const entries = Object.entries(args);
  await identite("", '{"role":"service_role"}');
  try {
    return await valeur<unknown>(
      `SELECT public.${nom}(${entries.map(([k], i) => `${k}=>$${i + 1}`).join(",")}) v`,
      entries.map(([, v]) => v),
    );
  } finally {
    await bureau();
  }
}
const operation = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const couper = (
  fiche: string,
  cle: string,
  de: number,
  a: number,
  op: number,
  o: { prenom?: string; empreinte?: string; metier?: number } = {},
) =>
  gateway.panneau(
    o.empreinte ?? session,
    o.metier ?? 4,
    piece,
    fiche,
    cle,
    de,
    a,
    operation(op),
    o.prenom ?? "Théo",
  );
const decoupe = () => gateway.decoupe(session, 1, piece);
const choisir = (cle: string, nuancier: string, code: string | null) =>
  valeur<unknown>("SELECT fabrication_teinte_choisir($1,$2,$3,$4) v", [
    AFFAIRE,
    cle,
    nuancier,
    code,
  ]).then((v) => z.array(teinteBureauSchema).parse(v));
const regler = (etapes: unknown, metier = 3) =>
  valeur<unknown>("SELECT fabrication_gamme_ecrire($1,$2::jsonb) v", [
    metier,
    JSON.stringify(etapes),
  ]).then((v) => etapesPeintureSchema.parse(v));
const apercu = (quoi: string, fiche: string | null = null) =>
  valeur<unknown>("SELECT fabrication_ecran_apercu_atelier(3,$1,$2,$3) v", [piece, quoi, fiche]);

beforeAll(async () => {
  banc = await createIsolatedDatabase(process.cwd());
  await banc.db.exec("ALTER TYPE public.app_role ADD VALUE 'logistique'");
  await banc.db.exec(readFileSync("drizzle/migrations/0235_ecran_suivi.sql", "utf8"));
  await banc.db.exec(readFileSync("src/lib/mcp/__tests__/sql/banc-fabrication.sql", "utf8"));
  await banc.db.exec(lireSql("mcp-fabrication-a-approuver.sql"));
  await banc.db.exec(
    readFileSync("src/lib/mcp/__tests__/sql/reference-avant-pieces-ajouter.sql", "utf8"),
  );
  const source = readFileSync("drizzle/migrations/0191_mcp_charge_affaires.sql", "utf8");
  const debut = source.indexOf("CREATE FUNCTION public.mcp_outil_en_cours(");
  const droit =
    "GRANT EXECUTE ON FUNCTION public.mcp_outil_en_cours(text) TO authenticated, service_role;";
  const fin = source.indexOf(droit, debut);
  if (debut < 0 || fin < 0) throw new Error("Fonction de confirmation absente");
  await banc.db.exec(source.slice(debut, fin) + droit);
  await banc.db
    .exec(`CREATE SCHEMA extensions; CREATE FUNCTION extensions.digest(text,text) RETURNS bytea LANGUAGE sql IMMUTABLE AS $$SELECT sha256(convert_to($1,'UTF8'))$$;
    GRANT EXECUTE ON FUNCTION public.mcp_assert_write(text) TO authenticated;
    INSERT INTO mcp_connections VALUES ('${ACTEUR}','claude',NULL);`);
  await banc.db.transaction(async (tx) => {
    await tx.exec(SQL27);
  });
  avant = await fonctions();
  await banc.db.transaction(async (tx) => {
    await tx.exec(SQL);
  });
  const [a, b] = banc.postes;
  if (!a || !b) throw new Error("Postes absents");
  session = await hashScreenToken("debit-1");
  seconde = await hashScreenToken("debit-2");
  await banc.gateway.pair(await hashScreenToken(a.ticket), session);
  await banc.gateway.pair(await hashScreenToken(b.ticket), seconde);
  gateway = createScreenGateway({ rpc: service });
}, 60000);
beforeEach(async () => {
  await banc.db.exec("BEGIN");
  enEssai = true;
  await bureau();
  const ids = await valeur<string[]>("SELECT fabrication_liste_ajouter($1,$2::jsonb) v", [
    AFFAIRE,
    JSON.stringify([
      { nom: "Comptoir fictif", quantite: 1, metiers: [1, 3, 4] },
      { nom: "Second comptoir fictif", quantite: 1, metiers: [3] },
    ]),
  ]);
  [piece, voisine] = ids as [string, string];
});
afterEach(async () => {
  await banc.db.exec("ROLLBACK");
  enEssai = false;
});
afterAll(async () => {
  await banc?.close();
});

describe("Débit et peinture — la proposition", () => {
  it("s'arrête sans le lot 2.27, si elle est déjà appliquée, ou si le dépôt n'est plus celui du lot 2.27", async () => {
    const rejouer = async (motif: RegExp) => {
      await banc.db.exec("SAVEPOINT application");
      await expect(banc.db.exec(SQL)).rejects.toThrow(motif);
      await banc.db.exec("ROLLBACK TO SAVEPOINT application; RELEASE SAVEPOINT application");
    };
    await rejouer(/déjà appliquée/);
    await banc.db.exec(retourDe(SQL));
    const depot = await valeur<string>(
      "SELECT pg_get_functiondef('public.fabrication_fiche_deposer(uuid,uuid,text,jsonb,uuid)'::regprocedure) v",
    );
    await banc.db.exec(depot.replace("seul « montage » est ouvert", "autre texte"));
    await rejouer(/n'est plus celle du lot 2\.27/);
    await banc.db.exec(retourDe(SQL27));
    await rejouer(/Appliquer d'abord la proposition du lot 2\.27/);
    expect(
      await valeur<string | null>("SELECT to_regclass('public.fabrication_panneaux')::text v"),
    ).toBeNull();
  });
  it("trois tables vides, fermées : RLS, aucune politique, aucun droit direct", async () => {
    for (const table of ["fabrication_panneaux", "fabrication_teintes", "fabrication_gammes"]) {
      expect(await nombre(`SELECT count(*)::int v FROM ${table}`)).toBe(0);
      expect(
        await valeur<boolean>("SELECT relrowsecurity v FROM pg_class WHERE relname=$1", [table]),
      ).toBe(true);
      expect(
        await nombre("SELECT count(*)::int v FROM pg_policies WHERE tablename=$1", [table]),
      ).toBe(0);
      for (const r of ["anon", "authenticated", "service_role"])
        for (const droit of ["SELECT", "INSERT", "UPDATE", "DELETE"])
          expect(
            await valeur<boolean>("SELECT has_table_privilege($1,$2,$3) v", [r, table, droit]),
          ).toBe(false);
    }
  });
  it("droits des quinze fonctions neuves, et rien d'autre ne change que les deux fonctions annoncées", async () => {
    const neuves = [...SQL.matchAll(/^CREATE FUNCTION public\.(\w+)\(/gm)].map((m) => m[1]!);
    expect(neuves).toHaveLength(15);
    const serveur = [
      "fabrication_ecran_debit",
      "fabrication_ecran_debit_contenu",
      "fabrication_ecran_panneau",
      "fabrication_ecran_decoupe",
      "fabrication_ecran_finition",
    ];
    const comptes = [
      "fabrication_ecran_apercu_atelier",
      "fabrication_teintes_lire",
      "fabrication_teinte_choisir",
      "fabrication_gamme_lire",
      "fabrication_gamme_ecrire",
      "fabrication_panneaux_decoupes",
      "mcp_fiches_atelier_genres",
    ];
    for (const nom of neuves) {
      const r = await valeur<{ anon: boolean; auth: boolean; service: boolean; cfg: string }>(
        `SELECT jsonb_build_object('anon',has_function_privilege('anon',oid,'EXECUTE'),'auth',has_function_privilege('authenticated',oid,'EXECUTE'),
        'service',has_function_privilege('service_role',oid,'EXECUTE'),'cfg',array_to_string(proconfig,',')) v FROM pg_proc WHERE proname=$1`,
        [nom],
      );
      expect(r.anon, nom).toBe(false);
      expect(r.auth, nom).toBe(comptes.includes(nom));
      expect(r.service, nom).toBe(serveur.includes(nom));
      expect(r.cfg, nom).toBe('search_path=""');
    }
    const apres = await fonctions();
    const changees = avant.filter(
      (a) => apres.find((b) => b.signature === a.signature)?.definition !== a.definition,
    );
    expect(changees.map((f) => f.signature.split("(")[0]).sort()).toEqual([
      "fabrication_fiche_cle_interne",
      "fabrication_fiche_deposer",
    ]);
    for (const a of avant) {
      const b = apres.find((f) => f.signature === a.signature)!;
      expect([b.acl, b.owner], a.signature).toEqual([a.acl, a.owner]);
    }
  });
  it("retour au lot 2.27 : fonctions à l'identique, fiche de montage gardée, le reste retiré", async () => {
    const montage = await deposer("montage", essai("cloison-essai"), voisine);
    const d = await deposer("debit", plan(), null);
    await deposer("finition", finition(), piece);
    await couper(d.fiche_id, P1, 0, 1, 1);
    await choisir(CHOISIE[0]!.cle, "RAL", "9005");
    await regler([{ cle: "poncer", t: "Poncer", x: "" }]);
    const pieces = await nombre("SELECT count(*)::int v FROM fabrication_pieces");
    await banc.db.exec(retourDe(SQL));
    expect(await fonctions()).toEqual(avant);
    for (const table of ["fabrication_panneaux", "fabrication_teintes", "fabrication_gammes"])
      expect(
        await valeur<string | null>("SELECT to_regclass('public.'||$1)::text v", [table]),
      ).toBeNull();
    expect((await banc.db.query<{ id: string }>("SELECT id FROM fabrication_fiches")).rows).toEqual(
      [{ id: montage.fiche_id }],
    );
    expect(await nombre("SELECT count(*)::int v FROM fabrication_pieces")).toBe(pieces);
  });
});

describe("Débit — le plan du chantier", () => {
  it("déposer, lire sur la tablette, même plan deux fois, retirer", async () => {
    const n = await sonneries();
    const d = await deposer("debit", plan(), null);
    expect(d).toMatchObject({ etat: "ajoutee", coches_perdues: 0 });
    expect(await sonneries()).toBeGreaterThan(n);
    expect(await gateway.debit(session, 4, piece)).toMatchObject({ id: d.fiche_id, faits: [] });
    expect(await gateway.debitContenu(session, 4, piece, d.fiche_id)).toEqual(plan());
    await bureau();
    expect(await deposer("debit", plan(), null, d.fiche_id)).toMatchObject({
      etat: "identique",
      fiche_id: d.fiche_id,
    });
    expect(await deposer("debit", null, null, d.fiche_id)).toMatchObject({ etat: "retiree" });
    expect(await gateway.debit(session, 4, piece)).toBeNull();
    expect(await gateway.debitContenu(session, 4, piece, d.fiche_id)).toBeNull();
    await bureau();
    await expect(deposer("debit", null, null)).rejects.toThrow(/Aucune fiche/);
  });
  it("refusé sur une pièce, ou relié à une pièce d'un autre chantier ou supprimée", async () => {
    await expect(deposer("debit", plan(), piece)).rejects.toThrow(/chantier entier/);
    const [ailleurs] = await valeur<string[]>("SELECT fabrication_liste_ajouter($1,$2::jsonb) v", [
      SECOND_AFFAIRE,
      JSON.stringify([{ nom: "Ailleurs fictif", quantite: 1, metiers: [4] }]),
    ]);
    await expect(deposer("debit", plan(ailleurs!), null)).rejects.toThrow(/pièce absente/);
    await banc.db.query("UPDATE fabrication_pieces SET supprime_le=now() WHERE id=$1", [voisine]);
    await expect(deposer("debit", plan(voisine), null)).rejects.toThrow(/pièce absente/);
    expect(await nombre("SELECT count(*)::int v FROM fabrication_fiches")).toBe(0);
  });
  it("panneau découpé : compte et prénom, jamais une heure ; le même geste deux fois compte une fois", async () => {
    const d = await deposer("debit", plan(), null);
    const geste = await couper(d.fiche_id, B, 0, 1, 1);
    expect(geste).toEqual({
      remplacee: false,
      ecrit: true,
      faits: [{ cle: B, faits: 1, par: "Théo" }],
    });
    expect(await couper(d.fiche_id, B, 0, 1, 1)).toEqual(geste);
    expect((await gateway.debit(session, 4, piece))?.faits).toEqual(geste.faits);
    // Annuler : plus rien de compté.
    expect((await couper(d.fiche_id, B, 1, 0, 2)).faits).toEqual([]);
  });
  it("deux tablettes parties du même compte : une seule écrit, l'autre le sait", async () => {
    const d = await deposer("debit", plan(), null);
    await couper(d.fiche_id, B, 0, 1, 1);
    expect(
      await couper(d.fiche_id, B, 1, 2, 2, { empreinte: seconde, prenom: "Lila" }),
    ).toMatchObject({ ecrit: true, faits: [{ cle: B, faits: 2, par: "Lila" }] });
    expect(await couper(d.fiche_id, B, 1, 2, 3)).toMatchObject({
      remplacee: false,
      ecrit: false,
      faits: [{ cle: B, faits: 2, par: "Lila" }],
    });
  });
  it("une découpe annulée ne revient pas : le premier envoi qui repart laisse le compte à zéro", async () => {
    const d = await deposer("debit", plan(), null);
    await couper(d.fiche_id, B, 0, 1, 1);
    await couper(d.fiche_id, B, 1, 0, 2, { empreinte: seconde, prenom: "Lila" });
    expect(await couper(d.fiche_id, B, 0, 1, 1)).toMatchObject({ remplacee: false, faits: [] });
    expect((await gateway.debit(session, 4, piece))?.faits).toEqual([]);
  });
  it("les vingt derniers gestes d'un panneau sont retenus, pas plus", async () => {
    const d = await deposer("debit", plan(), null);
    // Impair : découpé. Pair : annulé. Après vingt gestes, le compte est à zéro.
    for (let i = 1; i <= 20; i++) await couper(d.fiche_id, B, (i + 1) % 2, i % 2, i);
    // Le plus ancien des vingt ne recommence toujours rien.
    expect((await couper(d.fiche_id, B, 0, 1, 1)).faits).toEqual([]);
    await couper(d.fiche_id, B, 0, 1, 21);
    await couper(d.fiche_id, B, 1, 0, 22);
    expect(await nombre("SELECT cardinality(operations)::int v FROM fabrication_panneaux")).toBe(
      20,
    );
  });
  it("les panneaux découpés par clé, pour l'aperçu : ce qu'un nouveau plan ne reprend pas", async () => {
    const lire = () =>
      valeur<Record<string, number>>("SELECT fabrication_panneaux_decoupes($1) v", [AFFAIRE]);
    expect(await lire()).toEqual({});
    const d = await deposer("debit", plan(), null);
    await couper(d.fiche_id, B, 0, 2, 1);
    await couper(d.fiche_id, P1, 0, 1, 2);
    await couper(d.fiche_id, P2, 0, 1, 3);
    await couper(d.fiche_id, P2, 1, 0, 4);
    await connecteur();
    // Un panneau annulé n'est plus « découpé ».
    const decoupes = await lire();
    expect(decoupes).toEqual({ [B]: 2, [P1]: 1 });
    await bureau();
    const nouveau = plan();
    // Le panneau B change : deux exemplaires découpés, un seul panneau perdu.
    for (const l of nouveau.lots)
      for (const p of l.pan) if (p.cle === B) p.cle = "aaaaaaaaaaaaaaaa";
    const repris = new Set(nouveau.lots.flatMap((l) => l.pan.map((p) => p.cle)));
    const perdus = Object.keys(decoupes).filter((c) => !repris.has(c)).length;
    // Le même compte que le dépôt annonce ensuite.
    expect(perdus).toBe(1);
    expect((await deposer("debit", nouveau, null, d.fiche_id)).coches_perdues).toBe(perdus);
    await identite("", "{}");
    await expect(lire()).rejects.toThrow(/connecté requis/);
  });
  it("un panneau déjà signalé perdu au remplacement d'avant n'est pas recompté", async () => {
    const lire = () =>
      valeur<Record<string, number>>("SELECT fabrication_panneaux_decoupes($1) v", [AFFAIRE]);
    const d = await deposer("debit", plan(), null);
    await couper(d.fiche_id, B, 0, 2, 1);
    await couper(d.fiche_id, P1, 0, 1, 2);
    await bureau();
    const sans = (cle: string, autre: string) => (p: ReturnType<typeof plan>) => {
      for (const l of p.lots) for (const q of l.pan) if (q.cle === cle) q.cle = autre;
      return p;
    };
    const deux = sans(B, "aaaaaaaaaaaaaaaa")(plan());
    const un = await deposer("debit", deux, null, d.fiche_id);
    expect(un.coches_perdues).toBe(1);
    // L'aperçu du connecteur ne voit plus que le panneau du plan en cours.
    await connecteur();
    expect(await lire()).toEqual({ [P1]: 1 });
    await bureau();
    const trois = sans(P1, "bbbbbbbbbbbbbbbb")(structuredClone(deux));
    expect((await deposer("debit", trois, null, un.fiche_id)).coches_perdues).toBe(1);
    await connecteur();
    expect(await lire()).toEqual({});
  });
  it("refuse hors Numérique, un panneau absent et un compte impossible", async () => {
    const d = await deposer("debit", plan(), null);
    await expect(couper(d.fiche_id, B, 0, 1, 1, { metier: 3 })).rejects.toThrow(/Numérique/);
    await expect(couper(d.fiche_id, "0000000000000000", 0, 1, 1)).rejects.toThrow(/absent/);
    await expect(couper(d.fiche_id, B, 0, 4, 1)).rejects.toThrow(/Compte impossible/);
    await expect(couper(d.fiche_id, B, 0, -1, 1)).rejects.toThrow(/Compte impossible/);
    expect(await nombre("SELECT count(*)::int v FROM fabrication_panneaux")).toBe(0);
  });
  it("« découpée » par repère, pour la pièce reliée seulement", async () => {
    expect(await decoupe()).toBeNull();
    await bureau();
    const d = await deposer("debit", plan(), null);
    expect(phraseDecoupe(await decoupe(), "A8", "Étagère")?.texte).toBe("Pas encore découpées");
    await couper(d.fiche_id, P1, 0, 1, 1);
    const lu = await decoupe();
    expect(lu?.["A1"]).toEqual([1, 1, "Plateau"]);
    expect(lu?.["A8"]).toEqual([1, 2, "Étagère"]);
    expect(lu?.["A9"]?.slice(0, 2)).toEqual([2, 2]);
    // La cloison (B1) n'est reliée à aucune pièce.
    expect(lu).not.toHaveProperty("B1");
    expect(await gateway.decoupe(session, 3, voisine)).toBeNull();
  });
  it("plan remplacé pendant la découpe : l'ancien n'écrit plus, les panneaux identiques gardent leur compte", async () => {
    const d = await deposer("debit", plan(), null);
    await couper(d.fiche_id, B, 0, 2, 1);
    await couper(d.fiche_id, P1, 0, 1, 2);
    await couper(d.fiche_id, P2, 0, 1, 3);
    await bureau();
    const nouveau = plan();
    nouveau.lots[1]!.pan[1]!.cle = "aaaaaaaaaaaaaaaa";
    const g = await deposer("debit", nouveau, null, d.fiche_id);
    // Un panneau découpé n'est plus dans le plan : le dépôt le dit.
    expect(g).toMatchObject({ etat: "remplacee", coches_perdues: 1 });
    expect(await couper(d.fiche_id, B, 2, 3, 4)).toMatchObject({ remplacee: true, ecrit: false });
    const faits = (await gateway.debit(session, 4, piece))!.faits;
    expect(faits.find((f) => f.cle === B)?.faits).toBe(2);
    expect(faits.find((f) => f.cle === P1)?.faits).toBe(1);
    expect(faits.find((f) => f.cle === "aaaaaaaaaaaaaaaa")).toBeUndefined();
    expect((await decoupe())?.["A8"]).toEqual([1, 2, "Étagère"]);
  });
});

describe("Peinture — teintes et étapes", () => {
  const cle = CHOISIE[0]!.cle;
  it("une référence choisie vaut pour tout le chantier, et se retire", async () => {
    await deposer("finition", finition(), piece);
    await deposer("finition", finition(), voisine);
    const n = await sonneries();
    const teintes = await choisir(cle, "RAL", "9005");
    expect(await sonneries()).toBeGreaterThan(n);
    expect(teintes).toMatchObject([
      { cle, m2: 14.4, decor: null, choisie: { code: "9005", par: "Compte" } },
    ]);
    expect(teintes[0]!.objets.sort()).toEqual(["Comptoir fictif", "Second comptoir fictif"]);
    for (const p of [piece, voisine])
      expect(await gateway.finition(session, 3, p)).toMatchObject({
        references: CHOISIE,
        chantier: [{ cle, m2: 14.4, objets: 2 }],
      });
    await bureau();
    expect((await choisir(cle, "RAL", null))[0]!.choisie).toBeNull();
    expect((await gateway.finition(session, 3, piece))?.references).toEqual([]);
  });
  it("référence refusée : RAL incomplet, lien, nuancier inconnu, teinte absente, connecteur, sans droit", async () => {
    await deposer("finition", finition(), piece);
    await expect(choisir(cle, "RAL", "90")).rejects.toThrow(/quatre chiffres/);
    await expect(choisir(cle, "libre", "www.exemple.fr")).rejects.toThrow(/sans lien/);
    await expect(choisir(cle, "HKS", "12")).rejects.toThrow(/Nuancier inconnu/);
    await expect(choisir("0000000000000000", "RAL", "9005")).rejects.toThrow(/Teinte absente/);
    await connecteur();
    await expect(choisir(cle, "RAL", "9005")).rejects.toThrow(/dans Staffing/);
    await role("employe");
    await expect(choisir(cle, "RAL", "9005")).rejects.toThrow(/refus/);
    expect(await nombre("SELECT count(*)::int v FROM fabrication_teintes")).toBe(0);
  });
  it("étapes : vides au départ, réglées puis cochées avec un prénom", async () => {
    const f = await deposer("finition", finition(), piece);
    expect(await gateway.finition(session, 3, piece)).toEqual(
      expect.objectContaining({ id: f.fiche_id, etapes: [], coches: [], references: [] }),
    );
    expect(await gateway.finitionContenu(session, 3, piece, f.fiche_id)).toEqual(finition());
    await bureau();
    expect(await valeur<unknown>("SELECT fabrication_gamme_lire(3) v")).toEqual([]);
    await expect(
      gateway.cocher(session, 3, piece, f.fiche_id, "e:poncer", true, "Olivier"),
    ).rejects.toThrow(/Ligne absente/);
    await bureau();
    expect(await regler([{ cle: "poncer", t: "  Poncer ", x: "" }])).toEqual([
      { cle: "poncer", t: "Poncer", x: "" },
    ]);
    const geste = await gateway.cocher(session, 3, piece, f.fiche_id, "e:poncer", true, "Olivier");
    expect(geste.coches).toEqual([{ cle: "e:poncer", par: "Olivier" }]);
    expect(await gateway.finition(session, 3, piece)).toMatchObject({
      etapes: [{ cle: "poncer" }],
      coches: geste.coches,
    });
    await expect(
      gateway.cocher(session, 3, piece, f.fiche_id, "p:A3", true, "Olivier"),
    ).rejects.toThrow(/Ligne absente/);
  });
  it("étapes réglées par le chef d'atelier ou un administrateur seulement, vingt au plus", async () => {
    const une = [{ cle: "a", t: "Poncer", x: "" }];
    await role("chef_chantier");
    await expect(regler(une)).rejects.toThrow(/Réservé/);
    await connecteur();
    await expect(regler(une)).rejects.toThrow(/Réservé/);
    await role("atelier_chef");
    expect(await regler(une)).toEqual(une);
    await expect(regler(une, 1)).rejects.toThrow(/Seule la Peinture/);
    await expect(regler([...une, ...une])).rejects.toThrow(/même clé/);
    await expect(
      regler(Array.from({ length: 21 }, (_, i) => ({ cle: `e${i}`, t: "Étape", x: "" }))),
    ).rejects.toThrow(/Vingt étapes/);
    await expect(regler([{ cle: "b", t: "", x: "" }])).rejects.toThrow(/Étape refusée/);
    expect(await valeur<unknown>("SELECT fabrication_gamme_lire(3) v")).toEqual(une);
  });
});

describe("Débit et peinture — l'aperçu et les accès", () => {
  it("l'aperçu du bureau lit la même chose que la tablette, sans rien écrire", async () => {
    const d = await deposer("debit", plan(), null);
    const f = await deposer("finition", finition(), piece);
    await couper(d.fiche_id, P1, 0, 1, 1);
    const tablette = {
      debit: await gateway.debit(session, 3, piece),
      contenu: await gateway.debitContenu(session, 3, piece, d.fiche_id),
      decoupe: await gateway.decoupe(session, 3, piece),
      finition: await gateway.finition(session, 3, piece),
    };
    await bureau();
    const vue = createApercuGateway(
      async () => null,
      undefined,
      undefined,
      async (a) =>
        valeur<unknown>("SELECT fabrication_ecran_apercu_fiche($1,$2,$3,$4) v", [
          a._metier,
          a._piece,
          a._genre,
          a._fiche ?? null,
        ]),
      async (a) =>
        valeur<unknown>("SELECT fabrication_ecran_apercu_atelier($1,$2,$3,$4) v", [
          a._metier,
          a._piece,
          a._quoi,
          a._fiche ?? null,
        ]),
    );
    expect({
      debit: await vue.debit(3, piece),
      contenu: await vue.debitContenu(3, piece, d.fiche_id),
      decoupe: await vue.decoupe(3, piece),
      finition: await vue.finition(3, piece),
    }).toEqual(tablette);
    expect(await vue.finitionContenu(3, piece, f.fiche_id)).toEqual(finition());
    expect(await nombre("SELECT count(*)::int v FROM fabrication_panneaux")).toBe(1);
  });
  it("les quatre lectures de l'aperçu suivent la tablette : sans fiche, en cours, plan remplacé puis retiré", async () => {
    const vue = createApercuGateway(
      async () => null,
      undefined,
      undefined,
      undefined,
      async (a) =>
        valeur<unknown>("SELECT fabrication_ecran_apercu_atelier($1,$2,$3,$4) v", [
          a._metier,
          a._piece,
          a._quoi,
          a._fiche ?? null,
        ]),
    );
    // Chaque lecture sous le métier qui s'en sert : Numérique, Menuiserie, Peinture.
    async function comparer(fiche: string, cible = piece) {
      const tablette = {
        debit: await gateway.debit(session, 4, cible),
        contenu: await gateway.debitContenu(session, 4, cible, fiche),
        decoupe: await gateway.decoupe(session, 1, cible),
        finition: await gateway.finition(session, 3, cible),
      };
      await bureau();
      expect({
        debit: await vue.debit(4, cible),
        contenu: await vue.debitContenu(4, cible, fiche),
        decoupe: await vue.decoupe(1, cible),
        finition: await vue.finition(3, cible),
      }).toEqual(tablette);
      return tablette;
    }
    const rien = { debit: null, contenu: null, decoupe: null, finition: null };
    expect(await comparer(operation(0))).toEqual(rien);

    const d = await deposer("debit", plan(), null);
    await deposer("finition", finition(), piece);
    await choisir(CHOISIE[0]!.cle, "RAL", "9005");
    await regler([{ cle: "poncer", t: "Poncer", x: "" }]);
    await couper(d.fiche_id, P1, 0, 1, 1);
    await couper(d.fiche_id, B, 0, 2, 2, { empreinte: seconde, prenom: "Lila" });
    const f = (await gateway.finition(session, 3, piece))!;
    await gateway.cocher(session, 3, piece, f.id, "e:poncer", true, "Olivier");
    await bureau();
    const enCours = await comparer(d.fiche_id);
    // L'égalité porte bien sur des lectures remplies.
    expect(enCours.debit?.faits).toHaveLength(2);
    expect(enCours.contenu).toEqual(plan());
    expect(enCours.decoupe?.["A1"]).toEqual([1, 1, "Plateau"]);
    expect(enCours.finition).toMatchObject({
      references: CHOISIE,
      etapes: [{ cle: "poncer" }],
      coches: [{ cle: "e:poncer", par: "Olivier" }],
    });

    const nouveau = plan();
    nouveau.lots[1]!.pan[1]!.cle = "aaaaaaaaaaaaaaaa";
    const g = await deposer("debit", nouveau, null, d.fiche_id);
    // L'ancienne fiche ne se lit plus, ni d'un côté ni de l'autre.
    expect((await comparer(d.fiche_id)).contenu).toBeNull();
    await bureau();
    expect((await comparer(g.fiche_id)).contenu).toEqual(nouveau);
    // La voisine n'est qu'à la Peinture : refusée au Numérique des deux côtés, et rien de « découpé » pour elle.
    await expect(gateway.debit(session, 4, voisine)).rejects.toThrow();
    await bureau();
    await expect(vue.debit(4, voisine)).rejects.toThrow(/non affichée/);
    expect(await vue.decoupe(3, voisine)).toBeNull();
    expect(await gateway.decoupe(session, 3, voisine)).toBeNull();

    await bureau();
    await deposer("debit", null, null, g.fiche_id);
    const apres = await comparer(g.fiche_id);
    expect([apres.debit, apres.contenu, apres.decoupe]).toEqual([null, null, null]);
    expect(apres.finition?.coches).toEqual([{ cle: "e:poncer", par: "Olivier" }]);
  });
  it("session révoquée : rien ; aperçu refusé au visiteur, au connecteur et aux autres rôles", async () => {
    const d = await deposer("debit", plan(), null);
    await banc.db.query(
      "UPDATE fabrication_ecran_sessions SET revoque_le=now() WHERE empreinte=$1",
      [session],
    );
    await expect(gateway.debit(session, 4, piece)).rejects.toThrow();
    await expect(decoupe()).rejects.toThrow();
    await expect(gateway.finition(session, 3, piece)).rejects.toThrow();
    await expect(couper(d.fiche_id, B, 0, 1, 1)).rejects.toThrow();
    for (const passer of [() => identite("", "{}"), connecteur, () => role("employe")]) {
      await passer();
      await expect(apercu("debit")).rejects.toThrow(/Aperçu réservé/);
    }
    await role("bureau_etude");
    expect(await apercu("debit_contenu", d.fiche_id)).toEqual(plan());
  });
});

describe("Débit et finition — par le connecteur", () => {
  async function confirmation(payload: Record<string, unknown>) {
    await connecteur();
    await banc.db.query(
      "INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),'fabrication_fiche_rattacher',$1,'claude')",
      [ACTEUR],
    );
    const r = await valeur<Record<string, unknown>>(
      "SELECT mcp_dispatch_write('fabrication_fiche_rattacher',$1::jsonb,$2,NULL) v",
      [JSON.stringify(payload), AFFAIRE],
    );
    await banc.db.exec("DELETE FROM mcp_write_dispatch_context WHERE txid=txid_current()");
    await bureau();
    return r;
  }
  it("les deux nouveaux genres s'annoncent et se déposent après confirmation", async () => {
    expect(await valeur<string[]>("SELECT mcp_fiches_atelier_genres() v")).toEqual([
      "montage",
      "debit",
      "finition",
    ]);
    expect(
      await confirmation({ piece_id: null, genre: "debit", contenu: plan(), fiche_vue: null }),
    ).toMatchObject({ etat: "ajoutee", genre: "debit", piece_id: null });
    expect(
      await confirmation({
        piece_id: piece,
        genre: "finition",
        contenu: finition(),
        fiche_vue: null,
      }),
    ).toMatchObject({ etat: "ajoutee", genre: "finition" });
    expect(await nombre("SELECT count(*)::int v FROM fabrication_fiches")).toBe(2);
  });
});
