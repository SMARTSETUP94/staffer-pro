import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";

// « RH : contrats, signatures, paie » : la migration exécutée telle quelle sur un PostgreSQL jetable,
// par-dessus la même préparation que les heures de l'équipe. Personnes, chantiers et taux inventés.
let db: PGlite;
const lire = (f: string) => readFileSync(f, "utf8");
// Ce qui est appliqué en base : les parties 1 à 4 (0203), puis la correction (0204) avec la partie 5.
const MIGRATION = [
  "drizzle/migrations/0203_rh_contrats_paie.sql",
  "drizzle/migrations/0204_rh_correction_heures_fichiers.sql",
]
  .map(lire)
  .join("\n");
const EXISTANT = `SELECT md5(string_agg(md5(pg_get_functiondef(p.oid)), '' order by p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT LIKE 'rh\\_%' AND p.proname NOT LIKE 'contrat\\_public\\_%'`;
const TABLES = [
  "rh_options",
  "rh_modeles",
  "rh_contrats",
  "rh_contrat_chantiers",
  "rh_demandes",
  "rh_ecartes",
  "rh_pieces",
  "rh_paie",
  "rh_journal",
];

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = u(1),
  RH = u(2),
  CHEF = u(3),
  CO = u(4),
  EMPLOYE = u(5);
const C1 = u(100),
  C2 = u(101);
const INES = u(200),
  YANN = u(201);
const TAUX = 43.21;
const NAISSANCE = "1990-05-17";
const SIGNATURE = `data:image/png;base64,${"A".repeat(300)}`;

async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  const row = rows[0];
  if (!row) throw new Error("Résultat absent");
  return row.result;
}
/** Appel par un compte ; sans compte : le rôle anonyme du lien. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function appel<T = any>(qui: string, sql: string, args: unknown[] = [], client?: string) {
  const claims = { role: qui ? "authenticated" : "anon", ...(client ? { client_id: client } : {}) };
  await db.exec(
    `SELECT set_config('request.jwt.claim.sub','${qui}',false); SELECT set_config('request.jwt.claims','${JSON.stringify(claims)}',false); SAVEPOINT s; SET ROLE ${qui ? "authenticated" : "anon"}`,
  );
  try {
    const r = await value<T>(sql, args);
    await db.exec("RESET ROLE; RELEASE SAVEPOINT s");
    return { ok: true as const, r };
  } catch (e) {
    await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s; RESET ROLE");
    return { ok: false as const, message: String((e as Error).message) };
  }
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function ok<T = any>(qui: string, sql: string, args: unknown[] = []): Promise<T> {
  const r = await appel<T>(qui, sql, args);
  if (!r.ok) throw new Error(r.message);
  return r.r;
}
const refus = async (qui: string, sql: string, args: unknown[] = [], client?: string) => {
  const r = await appel(qui, sql, args, client);
  return r.ok ? null : r.message;
};

const prevoir = (employe: string, jour: string, affaire = C1) =>
  db.query("INSERT INTO assignations(affaire_id,employe_id,date) VALUES ($1,$2,$3)", [
    affaire,
    employe,
    jour,
  ]);
type Proposition = { genre: string; du: string; au: string; chantiers: { id: string }[] };
const propositions = async (du = "2027-03-01", au = "2027-04-30") =>
  (
    await ok<{ a_faire: Proposition[] }>(RH, "SELECT rh_contrats_lire($1,$2) result", [du, au])
  ).a_faire.filter((p) => p.genre === "creer");
const periodes = async () => (await propositions()).map((p) => [p.du, p.au]);
const preparer = async (du = "2027-03-09", au = "2027-03-10") =>
  (
    await ok<{ ids: string[] }>(RH, "SELECT rh_contrats_preparer($1::jsonb) result", [
      JSON.stringify([{ employe_id: INES, du, au, chantiers: [C1] }]),
    ])
  ).ids[0]!;
const figer = (id: string) =>
  ok<{ figes: number; bloques: { manques: string[] }[] }>(
    RH,
    "SELECT rh_contrats_figer($1::uuid[]) result",
    [`{${id}}`],
  );
const lireContrat = (id: string) => ok(RH, "SELECT rh_contrat_lire($1) result", [id]);
const signataires = (ids: string[]) =>
  ok(ADMIN, "SELECT rh_option_definir('signataires',$1::jsonb) result", [JSON.stringify(ids)]);
const ouvrirLien = () =>
  ok(ADMIN, `SELECT rh_option_definir('signature_lien','"ouvert"'::jsonb) result`);
const envoyer = (id: string, mode = "lien") =>
  appel<{ envois: { jeton: string }[] }>(RH, "SELECT rh_contrats_envoyer($1::uuid[],$2) result", [
    `{${id}}`,
    mode,
  ]);
const jetonDe = async (id: string) => {
  const r = await envoyer(id);
  if (!r.ok) throw new Error(r.message);
  return r.r.envois[0]!.jeton;
};
const ouvrir = (jeton: string, naissance: string | null = null) =>
  ok("", "SELECT contrat_public_lire($1,$2::date) result", [jeton, naissance]);
const signer = (jeton: string, empreinte: string, lu = true) =>
  ok("", "SELECT contrat_public_signer($1,$2::date,$3,$4,$5) result", [
    jeton,
    NAISSANCE,
    SIGNATURE,
    empreinte,
    lu,
  ]);

let md5Avant = "";
let md5Apres = "";
beforeAll(async () => {
  db = new PGlite({ extensions: { unaccent } });
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-charge-affaires.sql"));
  for (const r of ["atelier_chef", "atelier_metier", "ecran_atelier"])
    await db.exec(`ALTER TYPE public.app_role ADD VALUE '${r}'`);
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-charge-affaires-reel.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-charge-affaires.sql"));
  await db.exec(`ALTER FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) OWNER TO mcp_business_rls;
    GRANT USAGE ON SCHEMA public, auth, extensions TO anon, authenticated, service_role; GRANT CREATE ON SCHEMA public TO mcp_business_rls;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated; REVOKE ALL ON public.mcp_write_dispatch_context FROM authenticated;
    REVOKE ALL ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) TO service_role;
    REVOKE ALL ON FUNCTION public.mcp_assert_write(text) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.mcp_assert_write(text) TO authenticated, service_role;
    CREATE TRIGGER trg_clients_normalize BEFORE INSERT OR UPDATE OF nom ON public.clients FOR EACH ROW EXECUTE FUNCTION tg_clients_normalize();`);
  await db.exec(lire("drizzle/migrations/0191_mcp_charge_affaires.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-charge-affaires-2.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-charge-affaires-2.sql"));
  await db.exec(
    "REVOKE ALL ON FUNCTION public.merge_clients(uuid,uuid) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.merge_clients(uuid,uuid) TO authenticated, service_role",
  );
  await db.exec(lire("drizzle/migrations/0193_charge_affaires_suite_additif.sql"));
  await db.exec(lire("drizzle/migrations/0194_charge_affaires_suite_b.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-chef-projet.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-chef-projet.sql"));
  await db.exec(
    "REVOKE ALL ON FUNCTION public.mcp_fabrication_ouvert(text) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.mcp_fabrication_ouvert(text) TO service_role",
  );
  await db.exec(lire("drizzle/migrations/0195_chef_projet_additif.sql"));
  await db.exec(lire("drizzle/migrations/0196_chef_projet_b.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-heures.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-heures.sql"));
  await db.exec(`REVOKE ALL ON FUNCTION public.notify_heures_change(), public.create_notification(uuid,public.notification_type,text,text,text,jsonb) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.create_notification(uuid,public.notification_type,text,text,text,jsonb) TO service_role`);
  await db.exec(lire("src/lib/heures/__tests__/banc-heures-equipe.sql"));
  await db.exec(lire("drizzle/migrations/0201_heures_equipe_additif.sql"));
  await db.exec(lire("docs/propositions/heures-equipe-b-a-approuver.sql"));
  await db.exec(lire("src/lib/__tests__/banc-rh.sql"));

  const comptes = [ADMIN, RH, CHEF, CO, EMPLOYE];
  await db.exec(`INSERT INTO metiers(id,libelle,code,ordre) VALUES (1,'Construction','construction',1);
    INSERT INTO user_roles(user_id,role) VALUES ('${ADMIN}','admin'),('${RH}','rh'),('${CHEF}','chef_chantier'),('${CO}','commercial'),('${EMPLOYE}','employe');
    INSERT INTO profiles(id,full_name) SELECT x::uuid,'Compte fictif' FROM unnest(ARRAY['${comptes.join("','")}']) x;
    INSERT INTO affaires(id,numero,nom,phase,statut,lieu) VALUES ('${C1}','7014','Plateau fictif','signe','en_cours','Hall fictif'),('${C2}','7020','Vitrine fictive','signe','en_cours',NULL);
    INSERT INTO employes(id,prenom,nom,metier_principal_id,statut_contrat,poste_principal,taux_horaire_brut,date_naissance,telephone) VALUES
      ('${INES}','Inès','Inventée',1,'CDDU intermittent','Décoratrice',${TAUX},'${NAISSANCE}','0600000001'),
      ('${YANN}','Yann','Fictif',1,'CDI','Menuisier',${TAUX},'1985-01-02','0600000002');`);
  md5Avant = await value<string>(EXISTANT);
  await db.exec(MIGRATION);
  md5Apres = await value<string>(EXISTANT);
}, 120_000);
beforeEach(async () => {
  await db.exec("BEGIN");
});
afterEach(async () => {
  await db.exec("ROLLBACK");
  await db.exec("RESET ROLE");
});
afterAll(async () => {
  await db.close();
});

describe("Mise en place", () => {
  it("aucune fonction existante ne change", () => {
    expect(md5Apres).toBe(md5Avant);
  });
  it("neuf tables fermées : RLS, aucune règle, aucun droit", async () => {
    for (const t of TABLES) {
      expect(
        await value<boolean>(
          `SELECT relrowsecurity result FROM pg_class WHERE oid='public.${t}'::regclass`,
        ),
        t,
      ).toBe(true);
      expect(
        await value<number>(`SELECT count(*)::int result FROM pg_policies WHERE tablename='${t}'`),
        t,
      ).toBe(0);
      for (const r of ["anon", "authenticated"])
        expect(
          await value<boolean>(
            `SELECT has_table_privilege('${r}','public.${t}','SELECT, INSERT, UPDATE, DELETE') result`,
          ),
          `${r} ${t}`,
        ).toBe(false);
    }
  });
  it("droits des fonctions : internes à personne, RH aux comptes, lien à tous", async () => {
    const { rows } = await db.query<{ n: string; anon: boolean; compte: boolean }>(
      `SELECT p.proname n, has_function_privilege('anon',p.oid,'execute') anon, has_function_privilege('authenticated',p.oid,'execute') compte
       FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND (p.proname LIKE 'rh\\_%' OR p.proname LIKE 'contrat\\_public\\_%')`,
    );
    expect(rows).toHaveLength(66);
    for (const f of rows) {
      const attendu = f.n.startsWith("contrat_public_")
        ? [true, true]
        : [false, !f.n.startsWith("rh_int_")];
      expect([f.anon, f.compte], f.n).toEqual(attendu);
    }
  });
  it("au départ : version 1, rien d'enregistré, un seul modèle actif, lien fermé", async () => {
    expect(await value<number>("SELECT rh_module_version() result")).toBe(1);
    for (const t of ["rh_contrats", "rh_demandes", "rh_paie"])
      expect(await value<number>(`SELECT count(*)::int result FROM ${t}`), t).toBe(0);
    expect(await value<number>("SELECT count(*)::int result FROM rh_modeles")).toBe(3);
    expect(
      await value<string>(
        "SELECT string_agg(nom, ',') result FROM rh_modeles WHERE statut='actif'",
      ),
    ).toBe("Contrat actuel (générateur Excel)");
    expect(
      await value<string>(
        "SELECT valeur #>> '{}' result FROM rh_options WHERE cle='signature_lien'",
      ),
    ).toBe("ferme");
  });
});

describe("Accès", () => {
  it("un chef et un commercial sont refusés sur les contrats, la paie et les personnes", async () => {
    for (const qui of [CHEF, CO])
      for (const sql of [
        "SELECT rh_contrats_lire('2027-03-01','2027-03-31') result",
        "SELECT rh_paie_lire('2027-03-01') result",
        "SELECT rh_personnes() result",
      ])
        expect(await refus(qui, sql), sql).toMatch(/Réservé à la RH/);
  });
  it("un jeton de connecteur est refusé par chaque fonction rh_", async () => {
    const { rows } = await db.query<{ n: string; a: string }>(
      `SELECT p.proname n, oidvectortypes(p.proargtypes) a FROM pg_proc p WHERE p.pronamespace='public'::regnamespace
       AND p.proname LIKE 'rh\\_%' AND p.proname NOT LIKE 'rh\\_int\\_%' AND p.proname NOT IN ('rh_module_version','rh_fichiers_autorises')`,
    );
    expect(rows.length).toBeGreaterThan(25);
    for (const f of rows) {
      const args = f.a ? f.a.split(", ").map((t) => `NULL::${t}`) : [];
      expect(
        await refus(ADMIN, `SELECT public.${f.n}(${args.join(",")}) result`, [], "claude"),
        f.n,
      ).toMatch(/ne passent pas par le connecteur|Accès refusé/);
    }
  });
  it("les autres rangements de fichiers restent lisibles et ouverts au dépôt", async () => {
    let attendus = 0;
    for (const qui of [EMPLOYE, CHEF, CO, RH]) {
      expect(
        await refus(
          qui,
          "INSERT INTO storage.objects(bucket_id,name) VALUES ('photos','a/b.jpg') RETURNING 1 result",
        ),
      ).toBeNull();
      attendus++;
      expect(
        await ok<number>(
          qui,
          "SELECT count(*)::int result FROM storage.objects WHERE bucket_id='photos'",
        ),
      ).toBe(attendus);
    }
  });
  it("le rangement « rh/ » : RH et administrateur oui, les autres et le connecteur non", async () => {
    const depot =
      "INSERT INTO storage.objects(bucket_id,name) VALUES ('contrats-intermittents','rh/x/signe.pdf') RETURNING 1 result";
    const vus = "SELECT count(*)::int result FROM storage.objects";
    for (const qui of [EMPLOYE, CHEF, CO])
      expect(await refus(qui, depot)).toMatch(/row-level security/);
    expect(await refus(RH, depot, [], "claude")).toMatch(/row-level security/);
    expect(await refus(RH, depot)).toBeNull();
    expect(await refus(ADMIN, depot)).toBeNull();
    expect(await ok<number>(RH, vus)).toBe(2);
    for (const qui of [EMPLOYE, CHEF, CO]) expect(await ok<number>(qui, vus)).toBe(0);
  });
  it("une seule fonction du lot est appelée par une règle, et les comptes peuvent l'exécuter", async () => {
    const { rows } = await db.query<{ n: string; compte: boolean }>(
      `SELECT DISTINCT p.proname n, has_function_privilege('authenticated',p.oid,'execute') compte
       FROM pg_depend d JOIN pg_proc p ON p.oid=d.refobjid
       WHERE d.classid='pg_policy'::regclass AND d.refclassid='pg_proc'::regclass
       AND (p.proname LIKE 'rh\\_%' OR p.proname LIKE 'contrat\\_public\\_%')`,
    );
    expect(rows).toEqual([{ n: "rh_fichiers_autorises", compte: true }]);
  });
});

describe("Heures du devis, par chantier", () => {
  const devis = (
    affaire: string,
    famille: number,
    version: number,
    statut: string,
    heures: Record<string, number>,
  ) =>
    db.query(
      "INSERT INTO devis(affaire_id,famille_id,version,statut_redaction,totaux_snapshot) VALUES ($1,$2,$3,$4,$5::jsonb)",
      [affaire, u(famille), version, statut, JSON.stringify({ heures_metier: heures })],
    );
  const heuresDevis = async (affaire: string) => {
    await prevoir(INES, "2027-03-09", affaire);
    const r = await ok<{ chantiers: { id: string; devis: number | null }[] }>(
      RH,
      "SELECT rh_heures_chantiers('2027-03-01') result",
    );
    return r.chantiers.find((c) => c.id === affaire)!.devis;
  };
  it("deux versions signées comptent une fois, l'avenant signé s'ajoute, le brouillon non", async () => {
    await devis(C1, 900, 1, "signe", { "1": 10, "2": 5 });
    await devis(C1, 900, 2, "signe", { "1": 12, "2": 6 });
    await devis(C1, 901, 1, "signe", { "1": 4 });
    await devis(C1, 902, 1, "brouillon", { "1": 100 });
    expect(await heuresDevis(C1)).toBe(22);
  });
  it("sans devis signé : pas d'heures de devis", async () => {
    await devis(C2, 903, 1, "brouillon", { "1": 100 });
    expect(await heuresDevis(C2)).toBeNull();
  });
});

describe("Du planning au contrat", () => {
  it("deux chantiers dans la même semaine : un seul contrat ; un permanent : rien", async () => {
    await prevoir(INES, "2027-03-08", C1);
    await prevoir(INES, "2027-03-10", C2);
    await prevoir(YANN, "2027-03-08", C1);
    const p = await propositions();
    expect(p).toHaveLength(1);
    expect([p[0]!.du, p[0]!.au]).toEqual(["2027-03-08", "2027-03-10"]);
    expect(p[0]!.chantiers.map((c) => c.id).sort()).toEqual([C1, C2]);
  });
  it("trois jours ouvrés d'écart : un contrat ; davantage : deux", async () => {
    await prevoir(INES, "2027-03-09");
    await prevoir(INES, "2027-03-12");
    expect(await periodes()).toEqual([["2027-03-09", "2027-03-12"]]);
    await prevoir(INES, "2027-03-19");
    expect(await periodes()).toEqual([
      ["2027-03-09", "2027-03-12"],
      ["2027-03-19", "2027-03-19"],
    ]);
  });
  it("coupe au changement de mois, réglable", async () => {
    await prevoir(INES, "2027-03-31");
    await prevoir(INES, "2027-04-01");
    expect(await periodes()).toEqual([
      ["2027-03-31", "2027-03-31"],
      ["2027-04-01", "2027-04-01"],
    ]);
    await ok(RH, "SELECT rh_option_definir('coupe_mois','false'::jsonb) result");
    expect(await periodes()).toEqual([["2027-03-31", "2027-04-01"]]);
  });
});

describe("Préparer, figer, signer", () => {
  it("figer est refusé tant que l'adresse manque", async () => {
    const id = await preparer();
    const sans = await figer(id);
    expect(sans.figes).toBe(0);
    expect(sans.bloques[0]!.manques).toContain("adresse");
    await ok(RH, "SELECT rh_fiche_completer($1,$2::jsonb) result", [
      INES,
      JSON.stringify({ adresse: "1 rue Inventée", code_postal: "75001", ville: "Paris" }),
    ]);
    expect((await figer(id)).figes).toBe(1);
    expect((await lireContrat(id)).statut).toBe("pret");
  });
  const pret = async () => {
    await db.exec(`UPDATE employes SET adresse='1 rue Inventée, 75001 Paris' WHERE id='${INES}'`);
    const id = await preparer();
    await figer(id);
    return id;
  };
  it("seule la personne désignée signe pour Set Up", async () => {
    const id = await pret();
    const sql = "SELECT rh_contrats_signer_employeur($1::uuid[],$2) result";
    const args = [`{${id}}`, SIGNATURE];
    for (const qui of [RH, ADMIN]) expect(await refus(qui, sql, args)).toMatch(/personne désignée/);
    await signataires([ADMIN]);
    expect(await refus(RH, sql, args)).toMatch(/personne désignée/);
    expect((await ok(ADMIN, sql, args)).signes).toBe(1);
  });
  it("aucun envoi par lien tant que l'option est fermée", async () => {
    const id = await pret();
    const r = await envoyer(id);
    expect(r.ok ? null : r.message).toMatch(/fermée dans les réglages/);
    expect((await lireContrat(id)).statut).toBe("pret");
  });
  it("cinq mauvaises dates de naissance ferment le lien", async () => {
    const id = await pret();
    await ouvrirLien();
    const jeton = await jetonDe(id);
    const sans = await ouvrir(jeton);
    expect(sans.etat).toBe("naissance");
    expect(sans.texte).toBeUndefined();
    for (let i = 0; i < 4; i++) expect((await ouvrir(jeton, "2000-01-01")).etat).toBe("erreur");
    expect((await ouvrir(jeton, "2000-01-01")).etat).toBe("bloque");
    expect((await ouvrir(jeton, NAISSANCE)).etat).toBe("bloque");
  });
  it("bonne date : le texte ; mauvaise empreinte refusée ; puis signé", async () => {
    const id = await pret();
    await signataires([ADMIN]);
    await ok(ADMIN, "SELECT rh_contrats_signer_employeur($1::uuid[],$2) result", [
      `{${id}}`,
      SIGNATURE,
    ]);
    await ouvrirLien();
    const jeton = await jetonDe(id);
    const lu = await ouvrir(jeton, NAISSANCE);
    expect(lu.etat).toBe("a_signer");
    expect(lu.texte).toContain("INVENTÉE Inès");
    expect((await signer(jeton, "0".repeat(64))).erreur).toMatch(/a changé/);
    expect((await signer(jeton, lu.empreinte, false)).erreur).toMatch(/Lu et approuvé/);
    expect((await lireContrat(id)).statut).toBe("envoye");
    expect((await signer(jeton, lu.empreinte)).etat).toBe("signe");
    expect((await lireContrat(id)).statut).toBe("signe");
  });
  it("le jeton n'est jamais gardé en clair", async () => {
    const id = await pret();
    await ouvrirLien();
    const jeton = await jetonDe(id);
    expect(jeton).toMatch(/^[0-9a-f]{48}$/);
    await ouvrir(jeton, NAISSANCE);
    for (const t of ["rh_contrats", "rh_journal", "rh_options", "notifications"])
      expect(
        await value<number>(
          `SELECT count(*)::int result FROM ${t} x WHERE strpos(to_jsonb(x)::text, $1) > 0`,
          [jeton],
        ),
        t,
      ).toBe(0);
  });
});

describe("Demandes des chefs et réglages", () => {
  it("un chef demande et suit, sans jamais voir un taux", async () => {
    await prevoir(INES, "2027-03-09");
    await ok(CHEF, "SELECT rh_demander($1::jsonb) result", [
      JSON.stringify([{ employe_id: INES, du: "2027-03-09", au: "2027-03-10", chantiers: [C1] }]),
    ]);
    const vues = [
      await ok(CHEF, "SELECT rh_demandes_lire('2027-03-08') result"),
      await ok(CHEF, "SELECT rh_demande_chercher('') result"),
    ];
    expect(vues[0].demandes).toHaveLength(1);
    expect(vues[0].prevus).toHaveLength(1);
    expect(JSON.stringify(vues)).not.toMatch(/taux|43\.21|naissance|adresse|1990-05-17/);
  });
  it("activer un modèle et ouvrir le lien sont réservés aux administrateurs", async () => {
    const modele = await value<string>(
      "SELECT id result FROM rh_modeles WHERE genre='avenant' LIMIT 1",
    );
    expect(await refus(RH, "SELECT rh_modele_activer($1) result", [modele])).toMatch(
      /administrateur/,
    );
    expect(
      await refus(RH, `SELECT rh_option_definir('signature_lien','"ouvert"'::jsonb) result`),
    ).toMatch(/administrateurs/);
    expect(await refus(ADMIN, "SELECT rh_modele_activer($1) result", [modele])).toBeNull();
    await ouvrirLien();
  });
});
