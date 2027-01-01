import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  createIsolatedDatabase,
  ACTEUR,
  AFFAIRE,
  SECOND_AFFAIRE,
} from "../../../../e2e/fabrication/isolated-db";
import { createScreenGateway, hashScreenToken } from "../ecran-core.server";

// PostgreSQL jetable, aucune connexion extérieure, aucune donnée réelle.
const SQL = readFileSync("docs/propositions/fiches-atelier-a-approuver.sql", "utf8");
const FICHE = JSON.parse(
  readFileSync("src/lib/fabrication/__tests__/fiches/cloison-essai.json", "utf8"),
) as Record<string, unknown>;
const OUTIL = "fabrication_fiche_rattacher";
const SIGNATURES = [
  "mcp_assert_write(text)",
  "mcp_dispatch_write(text,jsonb,uuid,uuid)",
  "mcp_fabrication_ouvert(text)",
];
let banc: Awaited<ReturnType<typeof createIsolatedDatabase>>,
  session: string,
  seconde: string,
  piece: string;
let enEssai = false;
let gateway: ReturnType<typeof createScreenGateway>;
let anciennes: { signature: string; definition: string; acl: string; owner: string }[];
let toutesAvant: { oid: number; definition: string }[];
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
const bureau = () =>
  banc.db.query(
    "SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [ACTEUR, '{"role":"authenticated"}'],
  );
const compte = () => nombre("SELECT count(*)::int v FROM fabrication_fiches");
const sonneries = () =>
  nombre(
    "SELECT count(*)::int v FROM realtime.test_events WHERE topic LIKE 'fabrication:metier:%' AND payload='{}'::jsonb AND private",
  );
const deposer = (
  contenu: unknown = FICHE,
  vue: string | null = null,
  cible = piece,
  affaire = AFFAIRE,
  genre = "montage",
) =>
  valeur<{ fiche_id: string; etat: string; coches_perdues: number }>(
    "SELECT fabrication_fiche_deposer($1,$2,$3,$4::jsonb,$5) v",
    [affaire, cible, genre, contenu === null ? null : JSON.stringify(contenu), vue],
  );
async function service(nom: string, args: Record<string, unknown>) {
  if (!/^fabrication_[a-z_]+$/.test(nom)) throw new Error("Fonction interdite au banc");
  const entries = Object.entries(args);
  await banc.db.query(
    "SELECT set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','{\"role\":\"service_role\"}',false)",
  );
  try {
    return await valeur<unknown>(
      `SELECT public.${nom}(${entries.map(([k], i) => `${k}=>$${i + 1}`).join(",")}) v`,
      entries.map(([, v]) => v),
    );
  } finally {
    await bureau();
  }
}
const cocher = (fiche: string, cle = "p:B1", coche = true, prenom = "Inès", empreinte = session) =>
  service("fabrication_ecran_fiche_cocher", {
    _empreinte: empreinte,
    _metier: 3,
    _piece: piece,
    _fiche: fiche,
    _cle: cle,
    _coche: coche,
    _prenom: prenom,
  }) as Promise<{ remplacee: boolean; coches: { cle: string; par: string }[] }>;
const signatures = () =>
  Promise.all(
    SIGNATURES.map(async (signature) => ({
      signature,
      definition: await valeur<string>(
        "SELECT pg_get_functiondef(('public.'||$1)::regprocedure) v",
        [signature],
      ),
      acl: await valeur<string>(
        "SELECT coalesce(proacl::text,'') v FROM pg_proc WHERE oid=('public.'||$1)::regprocedure",
        [signature],
      ),
      owner: await valeur<string>(
        "SELECT proowner::regrole::text v FROM pg_proc WHERE oid=('public.'||$1)::regprocedure",
        [signature],
      ),
    })),
  );
async function confirmation(
  payload: Record<string, unknown>,
  contexte: string | null = OUTIL,
  acteur = ACTEUR,
) {
  await banc.db.exec("SAVEPOINT confirmation");
  try {
    await banc.db.query(
      "SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
      [acteur, '{"role":"authenticated","client_id":"claude"}'],
    );
    if (contexte !== null)
      await banc.db.query(
        "INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),$1,$2,'claude')",
        [contexte, acteur],
      );
    const r = await valeur<Record<string, unknown>>(
      "SELECT mcp_dispatch_write($1,$2::jsonb,$3,NULL) v",
      [OUTIL, JSON.stringify(payload), AFFAIRE],
    );
    await banc.db.exec(
      "DELETE FROM mcp_write_dispatch_context WHERE txid=txid_current(); RELEASE SAVEPOINT confirmation",
    );
    return r;
  } catch (error) {
    await banc.db.exec("ROLLBACK TO SAVEPOINT confirmation; RELEASE SAVEPOINT confirmation");
    throw error;
  } finally {
    await bureau();
  }
}
beforeAll(async () => {
  banc = await createIsolatedDatabase(process.cwd());
  await banc.db.exec("ALTER TYPE public.app_role ADD VALUE 'logistique'");
  await banc.db.exec(readFileSync("drizzle/migrations/0235_ecran_suivi.sql", "utf8"));
  await banc.db.exec(readFileSync("src/lib/mcp/__tests__/sql/banc-fabrication.sql", "utf8"));
  await banc.db.exec(readFileSync("docs/propositions/mcp-fabrication-a-approuver.sql", "utf8"));
  await banc.db.exec(
    readFileSync("src/lib/mcp/__tests__/sql/reference-avant-pieces-ajouter.sql", "utf8"),
  );
  const source = readFileSync("drizzle/migrations/0191_mcp_charge_affaires.sql", "utf8");
  const debut = source.indexOf("CREATE FUNCTION public.mcp_outil_en_cours(");
  const fin = source.indexOf(
    "GRANT EXECUTE ON FUNCTION public.mcp_outil_en_cours(text) TO authenticated, service_role;",
    debut,
  );
  if (debut < 0 || fin < 0) throw new Error("Fonction de confirmation absente");
  await banc.db.exec(
    source.slice(debut, fin) +
      "GRANT EXECUTE ON FUNCTION public.mcp_outil_en_cours(text) TO authenticated, service_role;",
  );
  // Même empreinte SHA-256 que pgcrypto ; doublure SQL du banc déjà utilisée par les essais chargé d'affaires.
  await banc.db
    .exec(`CREATE SCHEMA extensions; CREATE FUNCTION extensions.digest(text,text) RETURNS bytea LANGUAGE sql IMMUTABLE AS $$SELECT sha256(convert_to($1,'UTF8'))$$;
    GRANT EXECUTE ON FUNCTION public.mcp_assert_write(text) TO authenticated;
    INSERT INTO mcp_connections VALUES ('${ACTEUR}','claude',NULL);`);
  anciennes = await signatures();
  toutesAvant = (
    await banc.db.query<{ oid: number; definition: string }>(
      "SELECT oid,pg_get_functiondef(oid) definition FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind='f' ORDER BY oid",
    )
  ).rows;
  await banc.db.transaction(async (tx) => {
    await tx.exec(SQL);
  });
  const [a, b] = banc.postes;
  if (!a || !b) throw new Error("Postes absents");
  session = await hashScreenToken("fiche-1");
  seconde = await hashScreenToken("fiche-2");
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
    JSON.stringify([{ nom: "Cloison fictive", quantite: 1, metiers: [3] }]),
  ]);
  piece = ids[0]!;
});
afterEach(async () => {
  await banc.db.exec("ROLLBACK");
  enEssai = false;
});
afterAll(async () => {
  await banc?.close();
});

describe("Fiches atelier — proposition exacte sur base jetable", () => {
  it("aucune ligne créée, tables RLS sans politique ni accès direct", async () => {
    expect(await compte()).toBe(0);
    expect(
      await nombre(
        "SELECT count(*)::int v FROM pg_class WHERE relname IN ('fabrication_fiches','fabrication_fiche_coches') AND relrowsecurity",
      ),
    ).toBe(2);
    expect(
      await nombre(
        "SELECT count(*)::int v FROM pg_policies WHERE tablename IN ('fabrication_fiches','fabrication_fiche_coches')",
      ),
    ).toBe(0);
    for (const table of ["fabrication_fiches", "fabrication_fiche_coches"])
      for (const role of ["anon", "authenticated", "service_role"])
        for (const droit of ["SELECT", "INSERT", "UPDATE", "DELETE"])
          expect(
            await valeur<boolean>("SELECT has_table_privilege($1,$2,$3) v", [
              role,
              `public.${table}`,
              droit,
            ]),
          ).toBe(false);
  });
  it("droits de chaque fonction : quatre lectures/gestes serveur, aperçu et liste aux comptes, dépôt au distributeur seulement", async () => {
    const fonctions = SQL.matchAll(/CREATE FUNCTION public\.(\w+)\(/g);
    const noms = [...fonctions].map((m) => m[1]!);
    expect(noms).toHaveLength(12);
    for (const nom of noms) {
      const r = await valeur<{ anon: boolean; auth: boolean; service: boolean; cfg: string }>(
        `SELECT jsonb_build_object('anon',has_function_privilege('anon',oid,'EXECUTE'),'auth',has_function_privilege('authenticated',oid,'EXECUTE'),
        'service',has_function_privilege('service_role',oid,'EXECUTE'),'cfg',array_to_string(proconfig,',')) v FROM pg_proc WHERE proname=$1`,
        [nom],
      );
      expect(r.anon, nom).toBe(false);
      expect(r.auth, nom).toBe(
        [
          "fabrication_ecran_apercu_fiche",
          "fabrication_fiches_lire",
          "mcp_fiches_atelier_pretes",
        ].includes(nom),
      );
      expect(r.service, nom).toBe(
        [
          "fabrication_ecran_fiche",
          "fabrication_ecran_fiche_contenu",
          "fabrication_ecran_fiche_cocher",
          "fabrication_ecran_fiche_tout_decocher",
        ].includes(nom),
      );
      expect(r.cfg, nom).toBe('search_path=""');
    }
  });
  it("trois ajouts exacts, même propriétaire et mêmes droits ; toutes les autres fonctions inchangées", async () => {
    const apres = await signatures();
    const remplacements = [
      [
        "'fabrication_plan_rattacher','fabrication_piece_modifier'",
        "'fabrication_plan_rattacher','fabrication_fiche_rattacher','fabrication_piece_modifier'",
      ],
      [
        "ELSIF _tool='fabrication_piece_modifier' THEN",
        "ELSIF _tool='fabrication_fiche_rattacher' THEN result:=mcp_fabrication_fiche_rattacher(_affaire_id,_p); ELSIF _tool='fabrication_piece_modifier' THEN",
      ],
      [
        "'fabrication_plan_rattacher','fabrication_piece_modifier'",
        "'fabrication_plan_rattacher','fabrication_fiche_rattacher','fabrication_piece_modifier'",
      ],
    ];
    for (let i = 0; i < anciennes.length; i += 1) {
      const a = anciennes[i]!,
        b = apres[i]!,
        [avant, ajout] = remplacements[i]!;
      expect(a.definition.split(avant!).length - 1).toBe(1);
      expect(b.definition).toBe(a.definition.replace(avant!, ajout!));
      expect(b.acl).toBe(a.acl);
      expect(b.owner).toBe(a.owner);
    }
    for (const f of toutesAvant)
      if (!anciennes.some((a) => a.definition === f.definition))
        expect(await valeur<string>("SELECT pg_get_functiondef($1::oid) v", [f.oid])).toBe(
          f.definition,
        );
    expect(await valeur<boolean>("SELECT mcp_fiches_atelier_pretes() v")).toBe(true);
  });
  it("une définition avec deux occurrences arrête toute la transaction", async () => {
    // Le retour ramène les trois définitions, puis on double le motif dans un commentaire du banc.
    const retour = SQL.split("\n")
      .filter((l) => l.startsWith("--RETOUR "))
      .map((l) => l.slice(9))
      .join("\n");
    await banc.db.exec(retour);
    const a = anciennes[0]!;
    await banc.db.exec(
      a.definition.replace(
        "BEGIN",
        "BEGIN /* 'fabrication_plan_rattacher','fabrication_piece_modifier' */",
      ),
    );
    await banc.db.exec("SAVEPOINT application");
    await expect(banc.db.exec(SQL)).rejects.toThrow(/a changé/);
    await banc.db.exec("ROLLBACK TO SAVEPOINT application; RELEASE SAVEPOINT application");
    expect(
      await valeur<string | null>("SELECT to_regclass('public.fabrication_fiches')::text v"),
    ).toBeNull();
  });
  it("déposer puis lire sur tablette et dans l'aperçu, signal vide comme un plan", async () => {
    const n = await sonneries();
    const f = await deposer();
    expect(f.etat).toBe("ajoutee");
    expect(await sonneries()).toBeGreaterThan(n);
    expect(await gateway.fiche(session, 3, piece)).toMatchObject({ id: f.fiche_id, coches: [] });
    expect(await gateway.ficheContenu(session, 3, piece, f.fiche_id)).toEqual(FICHE);
    await bureau();
    expect(
      await valeur<unknown>("SELECT fabrication_ecran_apercu_fiche(3,$1,'montage',$2) v", [
        piece,
        f.fiche_id,
      ]),
    ).toEqual(FICHE);
    expect(
      await valeur<unknown[]>("SELECT fabrication_fiches_lire($1) v", [AFFAIRE]),
    ).toMatchObject([{ fiche_id: f.fiche_id, coches: 0 }]);
  });
  it("même fiche deux fois : même identifiant, aucune nouvelle sonnerie, coches gardées", async () => {
    const f = await deposer();
    await cocher(f.fiche_id);
    const n = await sonneries();
    await bureau();
    expect(await deposer(FICHE, f.fiche_id)).toMatchObject({
      etat: "identique",
      fiche_id: f.fiche_id,
      coches_perdues: 0,
    });
    expect(await compte()).toBe(1);
    expect(await sonneries()).toBe(n);
  });
  it("remplacer : ancienne retirée, deux coches perdues, nouvelle vide", async () => {
    const f = await deposer();
    await cocher(f.fiche_id);
    await cocher(f.fiche_id, "m:0:1");
    await bureau();
    const g = await deposer({ ...FICHE, achoisir: 1 }, f.fiche_id);
    expect(g).toMatchObject({ etat: "remplacee", coches_perdues: 2 });
    expect(g.fiche_id).not.toBe(f.fiche_id);
    expect(await compte()).toBe(2);
    expect(await gateway.fiche(session, 3, piece)).toMatchObject({ id: g.fiche_id, coches: [] });
    expect(await gateway.ficheContenu(session, 3, piece, f.fiche_id)).toBeNull();
  });
  it("retirer : plus de fiche, ancienne conservée ; second retrait refusé", async () => {
    const f = await deposer();
    const n = await sonneries();
    expect(await deposer(null, f.fiche_id)).toMatchObject({ etat: "retiree" });
    expect(await sonneries()).toBeGreaterThan(n);
    expect(await gateway.fiche(session, 3, piece)).toBeNull();
    expect(await compte()).toBe(1);
    await bureau();
    await expect(deposer(null)).rejects.toThrow(/Aucune fiche/);
  });
  it.each([
    {},
    { ...FICHE, version: 2 },
    { ...FICHE, modules: {} },
    { ...FICHE, texte: "<b>x</b>" },
    { ...FICHE, texte: "https://exemple.fr" },
  ])("fiche mal formée refusée sans ligne créée", async (contenu) => {
    await expect(deposer(contenu)).rejects.toThrow(/Fiche|Ni lien/);
    expect(await compte()).toBe(0);
  });
  it("fiche trop lourde refusée ; débit et finition restent fermés au dépôt", async () => {
    await expect(deposer({ ...FICHE, texte: "a".repeat(600_001) })).rejects.toThrow(/trop lourde/);
    for (const genre of ["debit", "finition"])
      await expect(deposer(FICHE, null, piece, AFFAIRE, genre)).rejects.toThrow(/seul « montage »/);
  });
  it("pièce d'un autre chantier, supprimée ou groupe : aucun dépôt", async () => {
    await expect(deposer(FICHE, null, piece, SECOND_AFFAIRE)).rejects.toThrow(/absente/);
    await banc.db.query("UPDATE fabrication_pieces SET supprime_le=now() WHERE id=$1", [piece]);
    await expect(deposer()).rejects.toThrow(/supprimée/);
    await banc.db.query(
      "UPDATE fabrication_pieces SET supprime_le=NULL,est_groupe=true WHERE id=$1",
      [piece],
    );
    await expect(deposer()).rejects.toThrow(/groupe/);
    expect(await compte()).toBe(0);
  });
  it("cocher deux fois : la première tablette garde son prénom ; aucune sonnerie", async () => {
    const f = await deposer(),
      n = await sonneries();
    expect((await cocher(f.fiche_id)).coches).toEqual([{ cle: "p:B1", par: "Inès" }]);
    expect((await cocher(f.fiche_id, "p:B1", true, "Paul", seconde)).coches).toEqual([
      { cle: "p:B1", par: "Inès" },
    ]);
    expect(await sonneries()).toBe(n);
  });
  it("décocher deux fois ne change plus rien ; sans prénom, le poste est conservé", async () => {
    const f = await deposer();
    expect((await cocher(f.fiche_id, "p:B1", true, "")).coches[0]?.par).toBe(
      banc.postes[0]!.libelle,
    );
    expect((await cocher(f.fiche_id, "p:B1", false)).coches).toEqual([]);
    expect((await cocher(f.fiche_id, "p:B1", false)).coches).toEqual([]);
  });
  it("clés inconnues et exemplaire de module absent : refus sans coche", async () => {
    const f = await deposer();
    for (const cle of ["p:Z9", "q:absente", "o:absent", "m:0:2", "m:99:1", "m:0:0"])
      await expect(cocher(f.fiche_id, cle)).rejects.toThrow(/Ligne absente/);
    expect(await nombre("SELECT count(*)::int v FROM fabrication_fiche_coches")).toBe(0);
  });
  it("fiche remplacée pendant la coche : réponse remplacee, rien d'écrit", async () => {
    const f = await deposer();
    await deposer({ ...FICHE, achoisir: 1 }, f.fiche_id);
    expect(await cocher(f.fiche_id)).toEqual({ remplacee: true, coches: [] });
    expect(await nombre("SELECT count(*)::int v FROM fabrication_fiche_coches")).toBe(0);
  });
  it("tout décocher garde les modules déjà montés", async () => {
    const f = await deposer();
    for (const cle of ["p:B1", "q:Vis 4 × 50", "o:Mètre, équerre, crayon", "m:0:1"])
      await cocher(f.fiche_id, cle);
    expect(
      await service("fabrication_ecran_fiche_tout_decocher", {
        _empreinte: session,
        _metier: 3,
        _piece: piece,
        _fiche: f.fiche_id,
      }),
    ).toEqual({ remplacee: false, coches: [{ cle: "m:0:1", par: "Inès" }] });
  });
  it("session révoquée : aucune lecture ni coche ; aperçu refuse visiteur et connecteur", async () => {
    const f = await deposer();
    await banc.db.query(
      "UPDATE fabrication_ecran_sessions SET revoque_le=now() WHERE empreinte=$1",
      [session],
    );
    await expect(gateway.fiche(session, 3, piece)).rejects.toThrow();
    await expect(cocher(f.fiche_id)).rejects.toThrow();
    for (const claims of ["{}", '{"role":"authenticated","client_id":"claude"}']) {
      await banc.db.query(
        "SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
        [claims === "{}" ? "" : ACTEUR, claims],
      );
      await expect(
        valeur("SELECT fabrication_ecran_apercu_fiche(3,$1,'montage',NULL) v", [piece]),
      ).rejects.toThrow(/Aperçu réservé/);
    }
  });
  it("retour en arrière exact : les trois définitions restaurées, fiches et coches retirées, pièces intactes", async () => {
    const f = await deposer();
    await cocher(f.fiche_id);
    const pieces = await nombre("SELECT count(*)::int v FROM fabrication_pieces");
    const retour = SQL.split("\n")
      .filter((l) => l.startsWith("--RETOUR "))
      .map((l) => l.slice(9))
      .join("\n");
    await banc.db.exec(retour);
    expect(await signatures()).toEqual(anciennes);
    expect(
      await valeur<string | null>("SELECT to_regclass('public.fabrication_fiches')::text v"),
    ).toBeNull();
    expect(await nombre("SELECT count(*)::int v FROM fabrication_pieces")).toBe(pieces);
  });
});
describe("Fiche atelier — droits du connecteur dans PostgreSQL", () => {
  const payload = () => ({ piece_id: piece, genre: "montage", contenu: FICHE, fiche_vue: null });
  it("confirmation appelle le distributeur, qui dépose sous ses droits ; relecture par le bureau", async () => {
    const r = await confirmation(payload());
    expect(r).toMatchObject({ etat: "ajoutee", affaire_id: AFFAIRE });
    await bureau();
    expect(await compte()).toBe(1);
  });
  it("hors confirmation ou contexte d'un autre outil : refus sans fiche", async () => {
    for (const contexte of [null, "fabrication_plan_rattacher"])
      await expect(confirmation(payload(), contexte)).rejects.toThrow(/hors confirmation/);
    expect(await compte()).toBe(0);
  });
  it("fiche changée depuis l'aperçu : le dépôt refuse et ne remplace rien", async () => {
    const f = await deposer();
    await expect(confirmation(payload())).rejects.toThrow(/a changé depuis l'aperçu/);
    expect(await compte()).toBe(1);
    expect(await gateway.fiche(session, 3, piece)).toMatchObject({ id: f.fiche_id });
  });
  it("champ hors liste et fiche_vue manquante : refus", async () => {
    await expect(confirmation({ ...payload(), prix: 12 })).rejects.toThrow(/Champ interdit/);
    const { fiche_vue: _, ...incomplet } = payload();
    await expect(confirmation(incomplet)).rejects.toThrow(/Fiche incomplète/);
  });
});
