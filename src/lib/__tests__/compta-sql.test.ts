import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { GESTES_COMPTA } from "../mcp/compta";

// « Comptabilité » (lot 2.21) : la migration exécutée telle quelle sur un PostgreSQL jetable,
// par-dessus la même préparation que « Mon atelier ». Clients, fournisseurs et personnes inventés.
let db: PGlite;
const lire = (f: string) => readFileSync(f, "utf8");
const MIGRATION = lire("drizzle/migrations/0209_comptabilite.sql");
const LECTURES_RESSERREES = lire("drizzle/migrations/0210_comptabilite_lectures.sql");
const PIECE_LIEE = lire("drizzle/migrations/0211_comptabilite_piece_liee.sql");
const CONNECTEUR = lire("drizzle/migrations/0212_comptabilite_connecteur.sql");
const LISTE_BLANCHE = lire("drizzle/migrations/0213_comptabilite_liste_blanche.sql");
const EXISTANT = `SELECT md5(string_agg(md5(pg_get_functiondef(p.oid)), '' order by p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT LIKE 'compta\\_%'`;
const TABLES = [
  "compta_options",
  "compta_fournisseurs",
  "compta_lots",
  "compta_pieces",
  "compta_ventilations",
  "compta_accords",
  "compta_manques",
  "compta_factures",
  "compta_reglements",
  "compta_relances",
  "compta_ecartes",
  "compta_frais",
  "compta_papiers",
  "compta_journal",
];

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = u(1),
  COMPTABLE = u(2),
  SALARIE = u(3),
  TABLETTE = u(4),
  RH = u(5),
  COUPE = u(6),
  CHEF = u(7),
  CHEF2 = u(8),
  CHARGE = u(9),
  BE = u(10);
const C1 = u(100),
  C2 = u(101);
const CL1 = u(200),
  CL2 = u(201);
const D1 = u(300),
  D2 = u(301);
const L_FAB = u(400),
  L_POSE = u(401);
const IBAN = "FR7630006000011234567890189";
const BIC = "AGRIFRPPXXX";

async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  const row = rows[0];
  if (!row) throw new Error("Résultat absent");
  return row.result;
}
/** Appel par un compte (rôle connecté) ; sans compte : le rôle anonyme. */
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

type Geste = Record<string, unknown>;
type Retour = { phrases: string[]; alertes: string[]; ids: string[]; essai?: boolean };
const SQL = "SELECT compta_enregistrer($1::jsonb,$2) result";
const faire = (qui: string, ...g: Geste[]) => ok<Retour>(qui, SQL, [JSON.stringify(g), false]);
const interdit = (qui: string, ...g: Geste[]) => refus(qui, SQL, [JSON.stringify(g), false]);
/** Le premier identifiant rendu par un geste. */
const creer = async (qui: string, g: Geste) => (await faire(qui, g)).ids[0]!;
const champ = <T = string>(table: string, colonne: string, id: string) =>
  value<T>(`SELECT ${colonne} result FROM ${table} WHERE id = $1`, [id]);

let jours: (n: number) => string;
let empreintes = 0;
const fichier = (n = ++empreintes) => {
  const e = n.toString(16).padStart(64, "0");
  return {
    chemin: `compta/${u(900)}/${e}.pdf`,
    empreinte: e,
    nom: "facture.pdf",
    mime: "application/pdf",
  };
};
/** Une facture de fournisseur déposée, TVA à 20 %. */
const achat = (
  fournisseur: string,
  numero: string,
  ht: number,
  affaire: string,
  plus: Geste = {},
) => ({
  geste: "piece_deposer",
  genre: "facture",
  fournisseur,
  numero,
  ht,
  tva: ht / 5,
  ttc: ht + ht / 5,
  chantiers: [{ id: affaire }],
  fichier: fichier(),
  ...plus,
});

type Proposition = {
  cle: string;
  nature: string;
  pourcentage: number | null;
  ht: number;
  devis: { id: string } | null;
  stockage_id: string | null;
  periode: string | null;
};
const propositions = async (devis: string) =>
  (
    await ok<{ rows: Proposition[] }>(COMPTABLE, "SELECT compta_facturer_lire() result")
  ).rows.filter((r) => r.devis?.id === devis);
type Ligne = { nature: string; libelle: string; ht: number };
const lignes = (id: string) => champ<Ligne[]>("compta_factures", "lignes", id);
const somme = (l: Ligne[], nature: string) =>
  l.filter((x) => x.nature === nature).reduce((n, x) => n + x.ht, 0);
/** Prépare, valide et émet une facture. */
async function emettre(g: Geste, numero: string) {
  const id = await creer(COMPTABLE, { geste: "facture_preparer", ...g });
  await faire(COMPTABLE, { geste: "facture_valider", id });
  await faire(COMPTABLE, { geste: "facture_emise", id, numero });
  return id;
}

const ECRITES = [
  ...TABLES,
  "notifications",
  "facturation_demandes",
  "clients",
  "notes_de_frais",
  "affaire_bons_commande",
  "affaires",
  "devis",
];
const photo = () =>
  value<string>(
    `SELECT md5(concat_ws('|', ${ECRITES.map((t) => `(SELECT coalesce(string_agg(x::text, ',' ORDER BY x::text), '') FROM ${t} x)`).join(",")})) result`,
  );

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
  await db.exec(lire("drizzle/migrations/0203_rh_contrats_paie.sql"));
  await db.exec(lire("drizzle/migrations/0204_rh_correction_heures_fichiers.sql"));
  await db.exec(lire("src/lib/__tests__/banc-mon-atelier.sql"));
  await db.exec(lire("drizzle/migrations/0208_role_comptable.sql"));
  await db.exec(lire("src/lib/__tests__/banc-compta.sql"));
  md5Avant = await value<string>(EXISTANT);
  await db.exec(MIGRATION);
  await db.exec(LECTURES_RESSERREES);
  await db.exec(PIECE_LIEE);
  md5Apres = await value<string>(EXISTANT);

  const comptes = [
    [ADMIN, "admin", "actif"],
    [COMPTABLE, "comptable", "actif"],
    [SALARIE, "employe", "actif"],
    [TABLETTE, "ecran_atelier", "actif"],
    [TABLETTE, "chef_chantier", "actif"],
    [RH, "rh", "actif"],
    [COUPE, "chef_chantier", "desactive"],
    [CHEF, "chef_chantier", "actif"],
    [CHEF2, "chef_chantier", "actif"],
    [CHARGE, "commercial", "actif"],
    [BE, "bureau_etude", "actif"],
  ];
  // Les droits tels qu'en base ; ceux de la comptable viennent de la migration.
  const droits = [
    ["admin", "section.affaires", "all"],
    ["admin", "devis.view", "all"],
    ["admin", "devis.couts", "all"],
    ["admin", "devis.rediger", "all"],
    ["commercial", "section.affaires", "own"],
    ["commercial", "devis.view", "all"],
    ["commercial", "devis.couts", "all"],
    ["chef_chantier", "section.affaires", "all"],
    ["chef_chantier", "devis.view", "all"],
    ["rh", "section.affaires", "all"],
    ["bureau_etude", "section.affaires", "metier"],
    ["bureau_etude", "devis.view", "all"],
  ];
  await db.exec(`
    INSERT INTO user_roles(user_id,role,status) VALUES ${comptes.map(([i, r, s]) => `('${i}','${r}','${s}')`).join(",")};
    INSERT INTO profiles(id,full_name) SELECT DISTINCT x::uuid, 'Compte fictif ' || right(x, 2) FROM unnest(ARRAY['${comptes.map(([i]) => i).join("','")}']) x;
    INSERT INTO role_capabilities(role,capability,granted,scope) VALUES ${droits.map(([r, c, s]) => `('${r}','${c}',true,'${s}')`).join(",")};
    INSERT INTO clients(id,nom,nom_normalise,adresse,code_postal,ville,siren,emails_facturation) VALUES
      ('${CL1}','Maison Inventée','maison inventee','1 rue Fictive','75001','Paris','732829320','{compta@fictive.example}'),
      ('${CL2}','Galerie Imaginaire','galerie imaginaire',NULL,NULL,NULL,NULL,'{}');
    INSERT INTO affaires(id,numero,nom,client_id,phase,statut,chef_projet_id,charge_affaires_id,date_montage) VALUES
      ('${C1}','7201','Stand inventé','${CL1}','signe','en_cours','${CHEF}','${CHARGE}',current_date + 40),
      ('${C2}','7202','Vitrine inventée','${CL2}','signe','en_cours','${CHEF2}',NULL,current_date + 60);
    INSERT INTO parametres_entreprise(raison_sociale,marque_commerciale,adresse_ligne1,code_postal,ville,siret,iban,bic)
      VALUES ('Société Fictive','Fictive','2 rue Inventée','94400','Vitry','73282932000074','${IBAN}','${BIC}');`);
  jours = await db
    .query<{ j: string }>("SELECT heures_int_aujourdhui()::text j")
    .then(({ rows }) => (n: number) => {
      const d = new Date(`${rows[0]!.j}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + n);
      return d.toISOString().slice(0, 10);
    });
  const devis = (id: string, affaire: string, numero: string, snapshot: unknown) =>
    db.query(
      "INSERT INTO devis(id,affaire_id,numero,libelle,version,statut_redaction,statut,date_devis,date_signature,tva_pct,montant_ht,totaux_snapshot) VALUES ($1,$2,$3,'Devis inventé',1,'signe','signe',$4,$4,20,($5::jsonb->>'net_ht')::numeric,$5::jsonb)",
      [id, affaire, numero, jours(0), JSON.stringify(snapshot)],
    );
  await devis(D1, C1, "D-7201", {
    total_ht: 10000,
    remise: 1000,
    net_ht: 9000,
    tva_pct: 20,
    lignes: { [L_FAB]: 8000, [L_POSE]: 2000 },
    racines: { [L_FAB]: 8000, [L_POSE]: 2000 },
  });
  await devis(D2, C2, "D-7202", { total_ht: 5000, net_ht: 5000, tva_pct: 20 });
  await db.exec(`INSERT INTO devis_lignes(id,devis_id,type,libelle,ordre) VALUES
    ('${L_FAB}','${D1}','objet','Comptoir',1), ('${L_POSE}','${D1}','chapitre_pose','Montage sur place',2)`);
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
  it("quatorze tables fermées : RLS, aucune règle, aucun droit", async () => {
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
  it("85 fonctions : les internes à personne, les 26 autres aux comptes, jamais à l'anonyme", async () => {
    const { rows } = await db.query<{ n: string; anon: boolean; compte: boolean }>(
      `SELECT p.proname n, has_function_privilege('anon',p.oid,'execute') anon, has_function_privilege('authenticated',p.oid,'execute') compte
       FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'compta\\_%'`,
    );
    expect(rows).toHaveLength(85);
    expect(rows.filter((f) => !f.n.startsWith("compta_int_"))).toHaveLength(26);
    for (const f of rows)
      expect([f.anon, f.compte], f.n).toEqual([false, !f.n.startsWith("compta_int_")]);
  });
  it("au départ : version 1, 8 réglages, rien d'autre, et les droits du rôle comptable", async () => {
    expect(await value<number>("SELECT compta_module_version() result")).toBe(1);
    expect(await value<number>("SELECT count(*)::int result FROM compta_options")).toBe(8);
    for (const t of TABLES.filter((t) => t !== "compta_options"))
      expect(await value<number>(`SELECT count(*)::int result FROM ${t}`), t).toBe(0);
    expect(
      await value<number>(
        "SELECT count(*)::int result FROM role_capabilities WHERE role='comptable'",
      ),
    ).toBe(15);
    expect(
      await value<number>(
        "SELECT count(*)::int result FROM role_capabilities WHERE role='comptable' AND capability IN ('devis.couts','devis.rediger')",
      ),
    ).toBe(0);
  });
});

const LECTURES = [
  "SELECT compta_moi() result",
  "SELECT compta_accueil() result",
  "SELECT compta_facturer_lire() result",
  "SELECT compta_factures_lire() result",
  `SELECT compta_facture_lire('${u(999)}') result`,
  "SELECT compta_achats_lire() result",
  `SELECT compta_piece_lire('${u(999)}') result`,
  "SELECT compta_frais_lire() result",
  "SELECT compta_chantiers_lire() result",
  `SELECT compta_chantier_lire('${C1}') result`,
  "SELECT compta_devis_lire() result",
  `SELECT compta_devis_detail('${D1}') result`,
  "SELECT compta_fournisseurs_lire() result",
  "SELECT compta_papiers_lire() result",
  "SELECT compta_reglages_lire() result",
  "SELECT compta_listes() result",
  "SELECT compta_manques_lire() result",
  "SELECT compta_pennylane_a_relire() result",
  `SELECT compta_fichier('piece','${u(999)}') result`,
  `SELECT compta_pennylane_reserver('${u(999)}') result`,
  `SELECT compta_pennylane_rendre('${u(999)}','{}') result`,
];

describe("Accès", () => {
  it("anonyme, salarié, tablette, RH et compte coupé : ni lire ni écrire", async () => {
    const g = achat("Bois Fictif", "A-1", 100, C1);
    for (const qui of [SALARIE, TABLETTE, RH, COUPE]) {
      for (const sql of LECTURES)
        expect(await refus(qui, sql), `${qui} ${sql}`).toMatch(/La comptabilité est réservée/);
      expect(await interdit(qui, g)).toMatch(/La comptabilité est réservée/);
      expect(await refus(qui, SQL, [JSON.stringify([g]), true])).toMatch(
        /La comptabilité est réservée/,
      );
      expect(await ok<number>(qui, "SELECT compta_compte() result")).toBe(0);
    }
    for (const sql of [
      ...LECTURES,
      "SELECT compta_compte() result",
      "SELECT compta_mes_questions() result",
      `SELECT compta_repondre('${u(999)}','x') result`,
    ])
      expect(await refus("", sql), sql).toMatch(/permission denied/);
    expect(await interdit("", g)).toMatch(/permission denied/);
    expect(await value<number>("SELECT count(*)::int result FROM compta_pieces")).toBe(0);
  });
  it("aucun compte ne touche les tables ni les briques en direct", async () => {
    for (const qui of [ADMIN, COMPTABLE]) {
      expect(await refus(qui, "SELECT count(*) result FROM compta_factures")).toMatch(
        /permission denied/,
      );
      expect(await refus(qui, "SELECT compta_int_opt('depuis') result")).toMatch(
        /permission denied/,
      );
      expect(await refus(qui, "SELECT compta_int_appliquer('[]') result")).toMatch(
        /permission denied/,
      );
    }
  });
  it("un jeton de connecteur lit et essaie, mais n'écrit pas", async () => {
    const lot = JSON.stringify([achat("Bois Fictif", "A-1", 100, C1)]);
    for (const sql of [
      "SELECT compta_moi() result",
      "SELECT compta_facturer_lire() result",
      "SELECT compta_accueil() result",
    ])
      expect((await appel(COMPTABLE, sql, [], "claude")).ok, sql).toBe(true);
    const essai = await appel<Retour>(COMPTABLE, SQL, [lot, true], "claude");
    expect(essai.ok && essai.r.essai).toBe(true);
    expect(await refus(COMPTABLE, SQL, [lot, false], "claude")).toMatch(/connecteur/);
    expect(
      await refus(COMPTABLE, `SELECT compta_repondre('${u(999)}','x') result`, [], "claude"),
    ).toMatch(/application/);
    expect(
      await refus(COMPTABLE, `SELECT compta_pennylane_reserver('${u(999)}') result`, [], "claude"),
    ).toMatch(/application/);
    expect(await value<number>("SELECT count(*)::int result FROM compta_pieces")).toBe(0);
  });
});

describe("Chef de projet", () => {
  it("ne voit que ses chantiers, ses pièces et ce qu'on lui demande", async () => {
    const mienne = await creer(COMPTABLE, achat("Bois Fictif", "A-1", 100, C1));
    const autre = await creer(COMPTABLE, achat("Bois Fictif", "A-2", 200, C2));
    const generale = await creer(
      COMPTABLE,
      achat("Papeterie Fictive", "A-3", 30, C1, { chantiers: [], hors_chantier: true }),
    );
    const vues = async () =>
      (
        await ok<{ rows: { id: string }[] }>(CHEF, "SELECT compta_achats_lire('toutes') result")
      ).rows.map((p) => p.id);
    expect(await vues()).toEqual([mienne]);
    expect(
      (
        await ok<{ rows: { numero: string }[] }>(CHEF, "SELECT compta_chantiers_lire() result")
      ).rows.map((a) => a.numero),
    ).toEqual(["7201"]);
    for (const id of [autre, generale]) {
      expect(await refus(CHEF, "SELECT compta_piece_lire($1) result", [id])).toMatch(
        /vous ne suivez pas/,
      );
      expect(await refus(CHEF, "SELECT compta_fichier('piece',$1) result", [id])).toMatch(
        /vous ne suivez pas/,
      );
      expect(await interdit(CHEF, { geste: "piece_litige", id, texte: "x" })).toMatch(
        /vous ne suivez pas/,
      );
    }
    expect((await appel(CHEF, "SELECT compta_fichier('piece',$1) result", [mienne])).ok).toBe(true);
    const dossier = await ok<{
      pieces: unknown[];
      frais: unknown[];
      documents: unknown[];
      chiffres: object;
    }>(CHEF, `SELECT compta_chantier_lire('${C2}') result`);
    expect([dossier.pieces, dossier.frais, dossier.documents]).toEqual([[], [], []]);
    expect(Object.keys(dossier.chiffres)).not.toContain("achats");
    expect(await interdit(CHEF, achat("Bois Fictif", "A-4", 10, C1, { chantiers: [] }))).toMatch(
      /Pour quel chantier/,
    );
    await faire(COMPTABLE, { geste: "accord_demander", id: autre, a: [CHEF] });
    expect((await vues()).sort()).toEqual([mienne, autre].sort());
  });
  const deuxAcomptes = async () => {
    await faire(COMPTABLE, {
      geste: "client_completer",
      client_id: CL2,
      adresse: "3 rue Vide",
      code_postal: "75002",
      ville: "Paris",
    });
    await emettre({ devis_id: D1, nature: "acompte" }, "F-1");
    return emettre({ devis_id: D2, nature: "acompte" }, "F-2");
  };
  it("ni la liste ni la fiche de nos factures, et à l'accueil seulement les siennes", async () => {
    const autre = await deuxAcomptes();
    for (const sql of [
      "SELECT compta_factures_lire('toutes') result",
      `SELECT compta_facture_lire('${autre}') result`,
      "SELECT compta_facturer_lire() result",
    ])
      expect(await refus(CHEF, sql), sql).toMatch(/Réservé à la comptable/);
    const accueil = await ok<{
      mes_factures: { numero: string }[];
      taches: unknown[];
      chiffres: unknown;
    }>(CHEF, "SELECT compta_accueil() result");
    expect(accueil.mes_factures.map((f) => f.numero)).toEqual(["F-1"]);
    expect([accueil.taches, accueil.chiffres]).toEqual([[], null]);
  });
  // Un chantier ne montre ses devis, ses factures, son « vendu » et ses achats qu'à qui y est nommé.
  it("le dossier d'un autre chantier ne montre ni devis, ni facture, ni vendu, ni achats", async () => {
    await deuxAcomptes();
    await creer(COMPTABLE, achat("Bois Fictif", "A-9", 200, C2));
    type Dossier = { devis: unknown[]; factures: unknown[]; pieces: unknown[]; chiffres: object };
    const dossier = (qui: string) =>
      ok<Dossier>(qui, `SELECT compta_chantier_lire('${C2}') result`);
    // Témoin : la cheffe de projet de ce chantier voit tout cela.
    const nomme = await dossier(CHEF2);
    expect([nomme.devis.length, nomme.factures.length, nomme.pieces.length]).toEqual([1, 1, 1]);
    expect(nomme.chiffres).toMatchObject({ vendu: 5000, achats: 200 });
    for (const qui of [CHEF, BE]) {
      const d = await dossier(qui);
      expect([d.devis, d.factures, d.pieces]).toEqual([[], [], []]);
      expect(Object.keys(d.chiffres)).not.toContain("vendu");
      expect(Object.keys(d.chiffres)).not.toContain("achats");
    }
  });
  it("la fiche d'une pièce tait les doublons et pièces liées d'un chantier qu'il ne suit pas", async () => {
    const commande = await creer(COMPTABLE, {
      geste: "piece_deposer",
      genre: "commande",
      fournisseur: "Bois Fictif",
      ht: 1000,
      chantiers: [{ id: C1 }],
    });
    // Trois factures du même montant et du même fournisseur : deux sur son chantier, une ailleurs.
    const ici = await creer(COMPTABLE, achat("Bois Fictif", "B-1", 300, C1));
    const voisine = await creer(COMPTABLE, achat("Bois Fictif", "B-2", 300, C1));
    const ailleurs = await creer(COMPTABLE, achat("Bois Fictif", "B-3", 300, C2));
    for (const id of [ici, ailleurs])
      await faire(COMPTABLE, { geste: "piece_rapprocher", id, parent_id: commande });
    await faire(COMPTABLE, { geste: "piece_rapprocher", id: voisine, parent_id: null });
    type Fiche = { jumelles: { id: string }[]; enfants: { id: string }[] };
    const fiche = (qui: string, id: string) =>
      ok<Fiche>(qui, "SELECT compta_piece_lire($1) result", [id]);
    const ids = (l: { id: string }[]) => l.map((x) => x.id).sort();
    expect(ids((await fiche(CHEF, ici)).jumelles)).toEqual([voisine]);
    expect(ids((await fiche(CHEF, commande)).enfants)).toEqual([ici]);
    expect(ids((await fiche(COMPTABLE, ici)).jumelles)).toEqual([voisine, ailleurs].sort());
    expect(ids((await fiche(COMPTABLE, commande)).enfants)).toEqual([ici, ailleurs].sort());
  });
});

describe("La pièce en face", () => {
  it("la commande d'un autre chantier et l'écart ne se voient pas ; la comptable voit les deux", async () => {
    const commande = await creer(COMPTABLE, {
      geste: "piece_deposer",
      genre: "commande",
      fournisseur: "Bois Fictif",
      ht: 1000,
      chantiers: [{ id: C2 }],
    });
    const facture = await creer(COMPTABLE, achat("Bois Fictif", "B-1", 300, C1));
    await faire(COMPTABLE, { geste: "piece_rapprocher", id: facture, parent_id: commande });
    type Fiche = { parent: { id: string; ht: number } | null; ecart: { attendu: number } | null };
    const fiche = (qui: string) => ok<Fiche>(qui, "SELECT compta_piece_lire($1) result", [facture]);
    const projet = await fiche(CHEF);
    expect([projet.parent, projet.ecart]).toEqual([null, null]);
    const compta = await fiche(COMPTABLE);
    expect(compta.parent).toMatchObject({ id: commande, ht: 1000 });
    expect(compta.ecart).toMatchObject({ attendu: 1000 });
  });
});

describe("Facturer un devis signé", () => {
  it("propose 50 % d'acompte, puis à la livraison le solde exact ; la remise se répartit", async () => {
    expect((await propositions(D1)).map((p) => [p.nature, p.pourcentage, p.ht])).toEqual([
      ["acompte", 50, 4500],
    ]);
    const acompte = await emettre({ devis_id: D1, nature: "acompte" }, "F-1");
    const a = await lignes(acompte);
    expect([somme(a, "fabrication"), somme(a, "prestation")]).toEqual([3600, 900]);
    expect(a.map((l) => [l.libelle, l.ht])).toEqual([
      ["Fabrication (50 %)", 4000],
      ["Prestations (50 %)", 1000],
      ["Remise sur fabrication", -400],
      ["Remise sur prestations", -100],
    ]);
    expect([
      await champ("compta_factures", "ht::float", acompte),
      await champ("compta_factures", "ttc::float", acompte),
    ]).toEqual([4500, 5400]);
    expect(await propositions(D1)).toEqual([]);
    await db.query("UPDATE devis SET livre_le = now() - interval '2 days' WHERE id = $1", [D1]);
    expect((await propositions(D1)).map((p) => [p.nature, p.ht])).toEqual([["solde", 4500]]);
    const solde = await creer(COMPTABLE, {
      geste: "facture_preparer",
      devis_id: D1,
      nature: "solde",
    });
    const s = await lignes(solde);
    expect([somme(s, "fabrication"), somme(s, "prestation")]).toEqual([3600, 900]);
    expect(s.filter((l) => l.libelle.startsWith("Déjà facturé")).map((l) => l.ht)).toEqual([
      -3600, -900,
    ]);
  });
  it("on ne dépasse jamais le devis", async () => {
    await emettre({ devis_id: D1, nature: "situation", pourcentage: 60 }, "F-1");
    const trop = await faire(COMPTABLE, {
      geste: "facture_preparer",
      devis_id: D1,
      nature: "situation",
      pourcentage: 50,
    });
    expect(trop.alertes.join(" ")).toMatch(/dépasse le devis D-7201 de 900,00/);
    expect(await interdit(COMPTABLE, { geste: "facture_valider", id: trop.ids[0] })).toMatch(
      /dépasse le devis/,
    );
    expect(await champ("compta_factures", "statut", trop.ids[0]!)).toBe("a_valider");
  });
  it("une facture validée ne change plus", async () => {
    const id = await creer(COMPTABLE, {
      geste: "facture_preparer",
      devis_id: D1,
      nature: "acompte",
    });
    await faire(COMPTABLE, { geste: "facture_valider", id });
    for (const g of [{ pourcentage: 30 }, { objet: "Autre" }, { tva_pct: 0 }])
      expect(await interdit(COMPTABLE, { geste: "facture_modifier", id, ...g })).toMatch(
        /ne change plus/,
      );
    expect(await champ("compta_factures", "ht::float", id)).toBe(4500);
    await faire(COMPTABLE, { geste: "facture_emise", id, numero: "F-1" });
    expect(await interdit(COMPTABLE, { geste: "facture_annuler", id, motif: "x" })).toMatch(
      /préparez un avoir/,
    );
  });
  it("seuls la comptable et la direction préparent nos factures", async () => {
    for (const qui of [CHEF, CHARGE])
      expect(
        await interdit(qui, { geste: "facture_preparer", devis_id: D1, nature: "acompte" }),
      ).toMatch(/Réservé à la comptable/);
    await faire(ADMIN, { geste: "facture_preparer", devis_id: D1, nature: "acompte" });
  });
});

describe("Payer les fournisseurs", () => {
  it("le même fichier et le même numéro de facture d'un fournisseur sont refusés", async () => {
    const doc = fichier();
    await faire(COMPTABLE, achat("Bois Fictif SAS", "F-100", 1000, C1, { fichier: doc }));
    expect(await interdit(COMPTABLE, achat("Autre Bois", "Z-9", 50, C1, { fichier: doc }))).toMatch(
      /fichier est déjà enregistré/,
    );
    expect(await interdit(COMPTABLE, achat("bois fictif", " f-100 ", 500, C1))).toMatch(
      /déjà enregistrée/,
    );
    expect(await value<number>("SELECT count(*)::int result FROM compta_pieces")).toBe(1);
  });
  const commande = (fournisseur: string) => ({
    geste: "piece_deposer",
    genre: "commande",
    fournisseur,
    ht: 1000,
    chantiers: [{ id: C1 }],
  });
  it("au-delà de la marge : l'accord du chantier ou le nom de qui l'a donné", async () => {
    await faire(COMPTABLE, commande("Métal Fictif"));
    const depot = await faire(COMPTABLE, achat("Métal Fictif", "M-1", 1100, C1));
    expect(depot.alertes.join(" ")).toMatch(/100,00 € de plus que la commande/);
    const id = depot.ids[0]!;
    expect(await interdit(COMPTABLE, { geste: "bon_a_payer", id })).toMatch(/dépasse la commande/);
    await faire(COMPTABLE, { geste: "accord_demander", id });
    expect(await interdit(CHEF2, { geste: "accord_repondre", id, ok: true })).toMatch(
      /vous ne suivez pas/,
    );
    await faire(CHEF, { geste: "accord_repondre", id, ok: true });
    expect(await champ("compta_pieces", "statut", id)).toBe("bon");
    const nomme = await creer(COMPTABLE, achat("Métal Fictif", "M-2", 500, C1));
    await faire(COMPTABLE, {
      geste: "bon_a_payer",
      id: nomme,
      texte: "Accord donné par Marc Fictif",
    });
    expect(await champ("compta_pieces", "bon_motif", nomme)).toBe("Accord donné par Marc Fictif");
  });
  it("dans la marge : bon à payer direct ; sans commande : non", async () => {
    await faire(COMPTABLE, commande("Toile Fictive"));
    const dedans = await creer(COMPTABLE, achat("Toile Fictive", "T-1", 1015, C1));
    await faire(COMPTABLE, { geste: "bon_a_payer", id: dedans });
    expect(await champ("compta_pieces", "statut", dedans)).toBe("bon");
    const sans = await creer(COMPTABLE, achat("Vis Fictives", "V-1", 40, C1));
    expect(await interdit(COMPTABLE, { geste: "bon_a_payer", id: sans })).toMatch(
      /Pas de commande en face/,
    );
  });
  it("seule la direction valide une liste de paiements", async () => {
    const id = await creer(COMPTABLE, achat("Vis Fictives", "V-1", 40, C1));
    await faire(COMPTABLE, { geste: "bon_a_payer", id, texte: "Marc" });
    const lot = await creer(COMPTABLE, { geste: "lot_creer", pieces: [id], frais: [] });
    expect(await interdit(COMPTABLE, { geste: "lot_paye", id: lot })).toMatch(/d'abord valider/);
    expect(await interdit(COMPTABLE, { geste: "lot_valider", id: lot })).toMatch(
      /C'est la direction/,
    );
    expect(await interdit(CHEF, { geste: "lot_valider", id: lot })).toMatch(
      /Réservé à la comptable/,
    );
    await faire(ADMIN, { geste: "lot_valider", id: lot });
    await faire(COMPTABLE, { geste: "lot_paye", id: lot });
    expect(await champ("compta_pieces", "statut", id)).toBe("payee");
  });
});

describe("Notes de frais", () => {
  const note = (qui: string, montant: number) =>
    value<string>(
      "INSERT INTO notes_de_frais(user_id,fournisseur,montant_ttc,montant_ht,montant_tva,affaire_id) VALUES ($1,'Commerce fictif',$2,$2,0,$3) RETURNING id result",
      [qui, montant, C1],
    );
  it("la comptable contrôle, la direction valide", async () => {
    const autre = await note(CHEF, 12);
    await faire(COMPTABLE, { geste: "frais_controler", id: autre });
    expect(await interdit(COMPTABLE, { geste: "frais_valider", id: autre })).toMatch(
      /C'est la direction/,
    );
    await faire(ADMIN, { geste: "frais_valider", id: autre });
    expect(await champ("notes_de_frais", "statut", autre)).toBe("validee");
  });
  it("la comptable ne valide jamais ses propres notes, même quand la garde lui est ouverte (partie B)", async () => {
    const sienne = await note(COMPTABLE, 30);
    const autre = await note(CHEF, 12);
    expect(await interdit(COMPTABLE, { geste: "frais_valider", id: sienne })).toMatch(
      /C'est la direction/,
    );
    await db.exec(`CREATE OR REPLACE FUNCTION public.guard_note_frais() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
      BEGIN IF TG_OP = 'UPDATE' AND NOT (public.is_admin() OR public.compta_int_role('comptable')) THEN NEW.statut := 'en_attente'; END IF; RETURN NEW; END $$`);
    expect(await interdit(COMPTABLE, { geste: "frais_valider", id: sienne })).toMatch(
      /Vos propres notes/,
    );
    expect(await interdit(COMPTABLE, { geste: "frais_valider", ids: [autre, sienne] })).toMatch(
      /Vos propres notes/,
    );
    await faire(COMPTABLE, { geste: "frais_valider", id: autre });
    expect([
      await champ("notes_de_frais", "statut", autre),
      await champ("notes_de_frais", "statut", sienne),
    ]).toEqual(["validee", "en_attente"]);
  });
});

describe("Ce que le chantier et un compte coupé ne lisent pas", () => {
  const note = (qui: string) =>
    value<string>(
      "INSERT INTO notes_de_frais(user_id,fournisseur,montant_ttc,montant_ht,montant_tva,affaire_id,commentaire) VALUES ($1,'Commerce fictif',24,20,4,$2,'Commentaire privé') RETURNING id result",
      [qui, C1],
    );
  const demander = (id: string) =>
    faire(COMPTABLE, { geste: "frais_controler", id, etat: "question", texte: "Pour quoi ?" });
  const repondre = "SELECT compta_repondre($1,$2) result";

  it("dans les frais d'un chantier, le projet lit « L'équipe », jamais un nom ni un commentaire", async () => {
    const id = await note(SALARIE);
    await demander(id);
    await ok(SALARIE, repondre, [id, "Réponse privée"]);
    type Frais = Record<string, unknown> & { qui: { id: string | null; nom: string } };
    const frais = async (qui: string) =>
      (await ok<{ frais: Frais[] }>(qui, `SELECT compta_chantier_lire('${C1}') result`)).frais;
    const projet = await frais(CHEF);
    expect(projet).toHaveLength(1);
    expect(projet[0]).toMatchObject({
      qui: { id: null, nom: "L'équipe" },
      ttc: 24,
      commentaire: null,
      question: null,
      reponse: null,
      controle_par: null,
      motif_rejet: null,
    });
    for (const secret of [SALARIE, "Compte fictif", "Commentaire privé", "Réponse privée"])
      expect(JSON.stringify(projet), secret).not.toContain(secret);
    // Témoin : la comptable lit qui a payé et ce qui a été écrit.
    expect((await frais(COMPTABLE))[0]).toMatchObject({
      qui: { id: SALARIE, nom: "Compte fictif 03" },
      commentaire: "Commentaire privé",
      question: "Pour quoi ?",
      reponse: "Réponse privée",
    });
  });
  it("un compte coupé ne lit plus ses questions et ne répond plus", async () => {
    const id = await note(CHEF);
    await demander(id);
    // Témoin : tant que le compte est actif, il lit la question et y répond.
    expect(await ok<unknown[]>(CHEF, "SELECT compta_mes_questions() result")).toHaveLength(1);
    await ok(CHEF, repondre, [id, "Avant"]);
    await demander(id);
    await db.query("UPDATE user_roles SET status = 'desactive' WHERE user_id = $1", [CHEF]);
    expect(await ok<unknown[]>(CHEF, "SELECT compta_mes_questions() result")).toEqual([]);
    expect(await refus(CHEF, repondre, [id, "Après"])).toMatch(/n'est plus actif/);
    expect(
      await value<string>(
        "SELECT coalesce(reponse,'') result FROM compta_frais WHERE note_id = $1",
        [id],
      ),
    ).not.toBe("Après");
  });
});

describe("Essai et tout ou rien", () => {
  const lot = () => [
    achat("Bois Fictif", "A-1", 100, C1),
    { geste: "facture_preparer", devis_id: D1, nature: "acompte" },
    { geste: "client_completer", client_id: CL2, ville: "Paris" },
    { geste: "manque_demander", a: CHEF, texte: "Ticket inventé" },
    { geste: "papier_enregistrer", genre: "kbis", titre: "Kbis inventé" },
    { geste: "reglage", cle: "acompte_pct", valeur: 40 },
  ];
  it("l'essai rend les phrases et n'écrit rien", async () => {
    const g = lot();
    const avant = await photo();
    const r = await ok<Retour>(COMPTABLE, SQL, [JSON.stringify(g), true]);
    expect(r.essai).toBe(true);
    expect(r.ids).toEqual([]);
    expect(r.phrases).toHaveLength(6);
    expect(await photo()).toBe(avant);
    await faire(COMPTABLE, ...g);
    expect(await photo()).not.toBe(avant);
  });
  it("un lot avec un geste refusé n'écrit rien", async () => {
    const avant = await photo();
    expect(await interdit(COMPTABLE, ...lot(), { geste: "lot_valider", id: u(999) })).toMatch(
      /Paiements introuvables/,
    );
    expect(await photo()).toBe(avant);
  });
});

describe("Tous les gestes et toutes les lectures", () => {
  it("s'enchaînent sans erreur, et aucune lecture ne contient d'IBAN", async () => {
    // Nos factures.
    await faire(COMPTABLE, {
      geste: "facture_reprise",
      devis_id: D2,
      nature: "acompte",
      pourcentage: 30,
      numero: "ANC-1",
      le: jours(-1),
      paye_le: jours(-1),
    });
    await faire(COMPTABLE, {
      geste: "client_completer",
      client_id: CL2,
      adresse: "3 rue Vide",
      code_postal: "75002",
      ville: "Paris",
      siren: "732829320",
      emails: ["paie@imaginaire.example"],
    });
    expect(
      await interdit(COMPTABLE, { geste: "client_completer", client_id: CL2, siren: "123" }),
    ).toMatch(/SIREN n'est pas valable/);
    const libre = (objet: string) => ({
      geste: "facture_preparer",
      affaire_id: C1,
      nature: "libre",
      objet,
      lignes: [{ nature: "prestation", libelle: "Reprise peinture", ht: "100" }],
    });
    await faire(COMPTABLE, { geste: "bon_client", affaire_id: C1, numero: "BC-77" });
    const retiree = await creer(COMPTABLE, libre("À retirer"));
    await faire(COMPTABLE, {
      geste: "facture_modifier",
      id: retiree,
      bdc: "BC-77",
      note: "Inventée",
      tva_pct: "10",
    });
    await faire(COMPTABLE, { geste: "facture_valider", id: retiree });
    await faire(COMPTABLE, { geste: "facture_devalider", id: retiree });
    await faire(COMPTABLE, { geste: "facture_annuler", id: retiree, motif: "Erreur" });
    const emise = await creer(COMPTABLE, libre("À suivre"));
    await faire(COMPTABLE, { geste: "facture_valider", id: emise });
    await faire(COMPTABLE, { geste: "facture_emise", id: emise, numero: "F-2" });
    await faire(COMPTABLE, { geste: "facture_envoyee", id: emise });
    await faire(COMPTABLE, {
      geste: "relance",
      id: emise,
      moyen: "telephone",
      promis_le: jours(5),
      texte: "Vu avec eux",
    });
    await faire(COMPTABLE, { geste: "reglement", id: emise, montant: "50", mode: "virement" });
    const reglement = await value<string>(
      "SELECT id result FROM compta_reglements WHERE facture_id = $1",
      [emise],
    );
    await faire(COMPTABLE, { geste: "reglement_annuler", id: reglement });
    await faire(COMPTABLE, { geste: "reglement", id: emise });
    const avoir = await creer(COMPTABLE, {
      geste: "avoir_preparer",
      id: emise,
      motif: "Geste commercial",
      ht: 40,
    });
    await faire(COMPTABLE, { geste: "facture_valider", id: avoir });
    await faire(COMPTABLE, { geste: "facture_emise", id: avoir, numero: "AV-1" });
    await faire(COMPTABLE, { geste: "proposition_ecarter", cle: `devis:${D1}:acompte` });
    await faire(COMPTABLE, { geste: "proposition_reprendre", cle: `devis:${D1}:acompte` });
    // Une demande du chargé d'affaires, puis une période de stockage.
    const demande = await value<string>(
      "INSERT INTO facturation_demandes(affaire_id,devis_id,nature,pourcentage,demandee_par) VALUES ($1,$2,'acompte',20,$3) RETURNING id result",
      [C1, D1, CHARGE],
    );
    const pennylane = await creer(COMPTABLE, { geste: "facture_preparer", demande_id: demande });
    const stock = u(102);
    await db.query(
      "INSERT INTO affaires(id,numero,nom,client_id,phase,statut) VALUES ($1,'27201','Décors gardés',$2,'signe','en_cours')",
      [stock, CL2],
    );
    await db.query(
      "INSERT INTO stockage_periodes(affaire_id,debut,fin,periodicite,created_by) VALUES ($1,$2,$3,'mensuelle',$4)",
      [stock, jours(0), jours(100), ADMIN],
    );
    const periode = (
      await ok<{ rows: Proposition[] }>(COMPTABLE, "SELECT compta_facturer_lire() result")
    ).rows.find((p) => p.nature === "periode")!;
    await faire(COMPTABLE, {
      geste: "facture_preparer",
      affaire_id: stock,
      nature: "periode",
      stockage_id: periode.stockage_id,
      periode: periode.periode,
      ht: 80,
    });
    // Pennylane : un brouillon, puis la relecture.
    await faire(COMPTABLE, { geste: "facture_valider", id: pennylane });
    await ok(COMPTABLE, "SELECT compta_pennylane_reserver($1) result", [pennylane]);
    await ok(COMPTABLE, "SELECT compta_pennylane_rendre($1,$2::jsonb) result", [
      pennylane,
      JSON.stringify({ etat: "brouillon", id: "pl-1", customer_id: "cli-1" }),
    ]);
    await ok(COMPTABLE, "SELECT compta_pennylane_a_relire() result");
    await ok(COMPTABLE, "SELECT compta_pennylane_rendre($1,$2::jsonb) result", [
      pennylane,
      JSON.stringify({ etat: "relu", numero: "PL-2027-1", brouillon: false, reste: 0 }),
    ]);
    expect(await champ("compta_factures", "statut", pennylane)).toBe("emise");
    // Les achats.
    const piece = (genre: string, plus: Geste = {}) => ({
      geste: "piece_deposer",
      genre,
      fournisseur: "Atelier Imaginaire",
      ht: 200,
      chantiers: [{ id: C1 }],
      ...plus,
    });
    const offre = await creer(COMPTABLE, piece("devis"));
    await faire(COMPTABLE, { geste: "devis_choisir", id: offre });
    const cde = await creer(COMPTABLE, {
      geste: "commander",
      id: offre,
      numero: "CF-1",
      promis_le: jours(3),
    });
    await faire(COMPTABLE, { geste: "commande_livree", id: cde });
    await faire(COMPTABLE, piece("livraison"));
    const facture = await creer(COMPTABLE, achat("Atelier Imaginaire", "AI-1", 200, C1));
    await faire(COMPTABLE, { geste: "piece_rapprocher", id: facture, parent_id: null });
    await faire(COMPTABLE, { geste: "piece_rapprocher", id: facture, parent_id: cde });
    await faire(COMPTABLE, { geste: "piece_modifier", id: facture, ht: 210, tva: 42, ttc: 252 });
    await faire(COMPTABLE, { geste: "piece_litige", id: facture, texte: "Manque une pièce" });
    await faire(COMPTABLE, { geste: "litige_regler", id: facture });
    await faire(COMPTABLE, { geste: "accord_demander", id: facture });
    await faire(CHEF, { geste: "accord_repondre", id: facture, ok: false, texte: "Pas arrivé" });
    await faire(COMPTABLE, { geste: "bon_a_payer", id: facture, texte: "Finalement arrivé" });
    await faire(COMPTABLE, { geste: "piece_payee", id: facture });
    await faire(COMPTABLE, { geste: "paiement_annuler", id: facture });
    const lot = await creer(COMPTABLE, { geste: "lot_creer", pieces: [facture], frais: [] });
    await faire(ADMIN, { geste: "lot_valider", id: lot });
    await faire(COMPTABLE, { geste: "lot_modifier", id: lot, retirer: [facture] });
    await faire(COMPTABLE, {
      geste: "lot_modifier",
      id: lot,
      pieces: [facture],
      prevu_le: jours(7),
    });
    await faire(COMPTABLE, { geste: "lot_annuler", id: lot });
    await faire(COMPTABLE, { geste: "commande_close", id: cde });
    const jetee = await creer(COMPTABLE, piece("devis", { ht: 1 }));
    await faire(COMPTABLE, { geste: "piece_annuler", id: jetee });
    const fournisseur = await champ("compta_pieces", "fournisseur_id", facture);
    await faire(COMPTABLE, {
      geste: "fournisseur_enregistrer",
      id: fournisseur,
      sous_traitant: true,
      delai_jours: "45",
      mode: "virement",
      categorie: "sous_traitance",
    });
    expect(
      await interdit(COMPTABLE, {
        geste: "fournisseur_enregistrer",
        id: fournisseur,
        note: `Virer sur ${IBAN}`,
      }),
    ).toMatch(/coordonnées bancaires/);
    await faire(COMPTABLE, {
      geste: "papier_enregistrer",
      genre: "urssaf",
      titre: "Attestation inventée",
      fournisseur_id: fournisseur,
      emis_le: jours(0),
      fichier: fichier(),
    });
    const papier = await creer(COMPTABLE, {
      geste: "papier_enregistrer",
      genre: "autre",
      titre: "À retirer",
    });
    await faire(COMPTABLE, { geste: "papier_retirer", id: papier });
    const manque = await creer(COMPTABLE, {
      geste: "manque_demander",
      a: CHEF,
      texte: "Ticket inventé",
      montant: "12,50",
      affaire_id: C1,
    });
    await faire(COMPTABLE, { geste: "manque_rappeler", id: manque });
    await faire(CHEF, { geste: "manque_repondre", id: manque, texte: "Je cherche" });
    // Les notes de frais.
    const note = () =>
      value<string>(
        "INSERT INTO notes_de_frais(user_id,fournisseur,montant_ttc,montant_ht,montant_tva,affaire_id,justificatif_path) VALUES ($1,'Commerce fictif',24,20,4,$2,'x/ticket.jpg') RETURNING id result",
        [CHEF, C1],
      );
    const n1 = await note();
    await faire(COMPTABLE, {
      geste: "frais_controler",
      id: n1,
      etat: "question",
      texte: "Pour quoi ?",
    });
    expect(await ok<unknown[]>(CHEF, "SELECT compta_mes_questions() result")).toHaveLength(1);
    await ok(CHEF, "SELECT compta_repondre($1,'Des vis') result", [n1]);
    await faire(COMPTABLE, { geste: "frais_controler", id: n1 });
    await faire(ADMIN, { geste: "frais_valider", id: n1 });
    await faire(ADMIN, { geste: "frais_rembourser", id: n1 });
    const n2 = await note();
    await faire(ADMIN, { geste: "frais_rejeter", id: n2, texte: "Personnel" });
    await faire(COMPTABLE, { geste: "reglage", cle: "mode_acompte", valeur: "deduit" });
    await faire(COMPTABLE, {
      geste: "facture_preparer",
      devis_id: D1,
      nature: "acompte",
      pourcentage: 5,
    });
    await db.query(
      "INSERT INTO devis_exports(devis_id,version,statut_redaction,niveau,storage_path,cree_par) VALUES ($1,1,'signe','detaille','x/devis.pdf',$2)",
      [D1, ADMIN],
    );

    // Toutes les lectures, sur ces données.
    const lectures = LECTURES.filter((s) => !s.includes(u(999))).concat(
      `SELECT compta_facture_lire('${emise}') result`,
      `SELECT compta_facture_lire('${pennylane}') result`,
      `SELECT compta_piece_lire('${facture}') result`,
      `SELECT compta_chantier_lire('${C2}') result`,
      "SELECT compta_factures_lire('toutes') result",
      "SELECT compta_achats_lire('payer') result",
      "SELECT compta_achats_lire('commandes') result",
      "SELECT compta_devis_lire('tous') result",
      "SELECT compta_facturer_lire(true) result",
      "SELECT compta_frais_lire('finies') result",
      "SELECT compta_compte() result",
      `SELECT compta_fichier('devis','${D1}') result`,
      `SELECT compta_fichier('frais','${n1}') result`,
    );
    let tout = "";
    for (const qui of [ADMIN, COMPTABLE])
      for (const sql of lectures) tout += JSON.stringify(await ok(qui, sql));
    for (const sql of [
      "SELECT compta_accueil() result",
      "SELECT compta_chantiers_lire() result",
      `SELECT compta_chantier_lire('${C1}') result`,
      "SELECT compta_devis_lire() result",
      `SELECT compta_devis_detail('${D1}') result`,
      "SELECT compta_listes() result",
      "SELECT compta_manques_lire() result",
    ])
      tout += JSON.stringify(await ok(CHEF, sql));
    expect(tout.length).toBeGreaterThan(10_000);
    expect(tout).not.toContain(IBAN);
    expect(tout).not.toContain(BIC);
    expect(tout).not.toMatch(/"(iban|bic)"/i);
  });
});

describe("Par le connecteur : une liste blanche de gestes", () => {
  beforeEach(async () => {
    await db.exec(CONNECTEUR);
    await db.exec(LISTE_BLANCHE);
  });
  /** Appel direct de la confirmation, contexte du distributeur ouvert comme lors d'une vraie confirmation. */
  async function confirmer(actions: unknown) {
    const claims = JSON.stringify({ role: "authenticated", client_id: "claude" });
    await db.exec(
      `SELECT set_config('request.jwt.claim.sub','${COMPTABLE}',false); SELECT set_config('request.jwt.claims','${claims}',false); SAVEPOINT c`,
    );
    try {
      await db.query(
        "INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES(txid_current(),'compta_enregistrer',$1,'claude')",
        [COMPTABLE],
      );
      await db.query("SELECT mcp_compta_confirme(NULL,$1::jsonb)", [
        JSON.stringify({ mode: "conversation", actions, empreinte: "x" }),
      ]);
      return "";
    } catch (e) {
      return String((e as Error).message);
    } finally {
      await db.exec("ROLLBACK TO SAVEPOINT c; RELEASE SAVEPOINT c");
    }
  }
  const REFUS = "Ce geste se fait dans l'application, écran Comptabilité";

  it("la liste écrite en base est exactement celle de l'outil, dans les deux sens", async () => {
    const corps = await value<string>(
      "SELECT prosrc result FROM pg_proc WHERE oid='public.mcp_compta_confirme(uuid,jsonb)'::regprocedure",
    );
    const liste = [...corps.match(/NOT IN \(([^)]*)\)/)![1]!.matchAll(/'([a-z_]+)'/g)].map(
      (m) => m[1]!,
    );
    expect([...liste].sort()).toEqual([...GESTES_COMPTA].sort());
    for (const geste of GESTES_COMPTA) expect(await confirmer([{ geste }]), geste).not.toBe(REFUS);
  });
  it("tout autre geste est refusé par un appel direct, même mêlé à un geste permis", async () => {
    const absents = [
      "reglement_annuler",
      "papier_enregistrer",
      "papier_retirer",
      "lot_valider",
      "lot_paye",
      "frais_valider",
      "frais_rembourser",
      "frais_rejeter",
      "reglage",
      "facture_emise",
      "geste_inconnu",
    ];
    for (const geste of absents) {
      expect(GESTES_COMPTA as readonly string[], geste).not.toContain(geste);
      expect(await confirmer([{ geste }]), geste).toBe(REFUS);
      expect(await confirmer([{ geste: "lot_creer" }, { geste }]), geste).toBe(REFUS);
    }
    for (const actions of [[{}], [{ geste: null }], { geste: "lot_creer" }, null])
      expect(await confirmer(actions), JSON.stringify(actions)).toBe(REFUS);
  });
  it("la confirmation n'est appelable ni par l'anonyme ni par un compte", async () => {
    for (const r of ["anon", "authenticated"])
      expect(
        await value<boolean>(
          `SELECT has_function_privilege('${r}','public.mcp_compta_confirme(uuid,jsonb)','execute') result`,
        ),
        r,
      ).toBe(false);
  });
});
