import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";

// « Mon atelier » (lot 2.20) : la migration exécutée telle quelle sur un PostgreSQL jetable,
// par-dessus la même préparation que la RH puis les tables de fabrication. Personnes et chantiers inventés.
let db: PGlite;
const lire = (f: string) => readFileSync(f, "utf8");
const MIGRATION = lire("drizzle/migrations/0205_mon_atelier.sql");
const PHRASE = lire("drizzle/migrations/0207_mon_atelier_phrase.sql");
const EXISTANT = `SELECT md5(string_agg(md5(pg_get_functiondef(p.oid)), '' order by p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT LIKE 'atelier\\_%'`;
const TABLES = [
  "atelier_options",
  "atelier_chantiers",
  "atelier_matieres",
  "atelier_controles",
  "atelier_reprises",
  "atelier_renforts",
  "atelier_machines",
  "atelier_machine_suivi",
  "atelier_accueils",
  "atelier_avis",
  "atelier_journal",
];
const ECRANS = [
  "atelier_module_version",
  "atelier_jour",
  "atelier_pieces",
  "atelier_matieres_lire",
  "atelier_semaine",
  "atelier_libres",
  "atelier_machines_lire",
  "atelier_bilan_lire",
  "atelier_reglages",
  "atelier_compte",
  "atelier_enregistrer",
];

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = u(1),
  COUPE = u(2),
  SALARIE = u(3),
  TABLETTE = u(4),
  MENUISERIE = u(5),
  PEINTURE = u(6),
  BE = u(7),
  CHARGE = u(8),
  LOGISTIQUE = u(9),
  RH = u(10),
  SANS_METIER = u(11);
const C1 = u(100),
  C2 = u(101);
const ADAM = u(200),
  BEA = u(201),
  CHEF_M = u(202),
  CHEF_P = u(203);
const P1 = u(300),
  P2 = u(301),
  P3 = u(302),
  TAPIS = u(303),
  METAL = u(304);
const DOC = u(400);
const TAUX = 43.21;
const MONTANT = 12345.67;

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
const SQL = "SELECT atelier_enregistrer($1::jsonb,$2) result";
const faire = (qui: string, ...g: Geste[]) => ok<Retour>(qui, SQL, [JSON.stringify(g), false]);
const interdit = (qui: string, ...g: Geste[]) => refus(qui, SQL, [JSON.stringify(g), false]);
const fini = (piece: string, metier: number) => ({
  geste: "fini",
  piece_id: piece,
  metier_id: metier,
});
const decocher = (piece: string, metier: number, plus: Geste) => ({
  geste: "rouvrir",
  piece_id: piece,
  metier_id: metier,
  ...plus,
});
const personne = (id: string) => ({ id, origine: "employe" });

/** Le lundi de la semaine d'après la semaine prochaine, et les jours suivants. */
let lundi = "";
const jour = (n: number) => {
  const d = new Date(`${lundi}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const etat = (piece: string, metier: number) =>
  value<string>(
    "SELECT statut result FROM fabrication_piece_metiers WHERE piece_id=$1 AND metier_id=$2",
    [piece, metier],
  );
const prevenus = (qui: string) =>
  value<number>(
    "SELECT count(*)::int result FROM notifications WHERE user_id=$1 AND titre LIKE 'Du travail arrive%'",
    [qui],
  );
const posees = (employe: string) =>
  value<string>(
    "SELECT coalesce(string_agg(date::text || ':' || coalesce(pole_planning,'montage'), ',' ORDER BY date, pole_planning), '') result FROM assignations WHERE employe_id=$1",
    [employe],
  );
const ECRITES = [
  ...TABLES,
  "assignations",
  "fabrication_piece_metiers",
  "fabrication_journal",
  "fabrication_signalements",
  "affaire_planning_metier",
  "affaire_commentaires",
  "notifications",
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
  md5Avant = await value<string>(EXISTANT);
  await db.exec(MIGRATION);
  md5Apres = await value<string>(EXISTANT);
  await db.exec(PHRASE);

  const comptes = [
    [ADMIN, "admin", "actif"],
    [COUPE, "chef_chantier", "desactive"],
    [SALARIE, "employe", "actif"],
    [TABLETTE, "ecran_atelier", "actif"],
    [TABLETTE, "atelier_chef", "actif"],
    [MENUISERIE, "chef_chantier", "actif"],
    [PEINTURE, "atelier_chef", "actif"],
    [BE, "bureau_etude", "actif"],
    [CHARGE, "commercial", "actif"],
    [LOGISTIQUE, "logistique", "actif"],
    [RH, "rh", "actif"],
    [SANS_METIER, "atelier_chef", "actif"],
  ];
  await db.exec(`
    INSERT INTO user_roles(user_id,role,status) VALUES ${comptes.map(([i, r, s]) => `('${i}','${r}','${s}')`).join(",")};
    INSERT INTO profiles(id,full_name) SELECT DISTINCT x::uuid, 'Compte fictif ' || right(x, 2) FROM unnest(ARRAY['${comptes.map(([i]) => i).join("','")}']) x;
    INSERT INTO role_capabilities(role,capability,granted) VALUES ('bureau_etude','section.fabrication',true);
    INSERT INTO employes(id,profile_id,prenom,nom,metier_principal_id,type_contrat,statut_contrat,taux_horaire_brut) VALUES
      ('${ADAM}',NULL,'Adam','Fictif',1,'CDI','CDI',${TAUX}),
      ('${BEA}',NULL,'Béa','Inventée',3,'Interim','CDDU intermittent',${TAUX}),
      ('${CHEF_M}','${MENUISERIE}','Marc','Menuisier',1,'CDI','CDI',${TAUX}),
      ('${CHEF_P}','${PEINTURE}','Paula','Peintre',3,'CDI','CDI',${TAUX});
    DELETE FROM heures_chefs;
    INSERT INTO heures_chefs(perimetre,metier_id,employe_id) VALUES ('atelier',1,'${CHEF_M}'),('atelier',3,'${CHEF_P}');
    INSERT INTO affaires(id,numero,nom,phase,statut,chef_projet_id,charge_affaires_id,dessinateur_id,date_montage) VALUES
      ('${C1}','7101','Stand inventé','signe','en_cours','${ADMIN}','${CHARGE}','${BE}',current_date + 40),
      ('${C2}','7102','Vitrine inventée','signe','en_cours',NULL,'${CHARGE}',NULL,current_date - 7);
    INSERT INTO fabrication_pieces(id,affaire_id,nom,quantite,cree_par) VALUES
      ('${P1}','${C1}','Comptoir',1,'${ADMIN}'),('${P2}','${C1}','Étagère',2,'${ADMIN}'),('${P3}','${C1}','Estrade',1,'${ADMIN}'),
      ('${TAPIS}','${C1}','Banquette',1,'${ADMIN}'),('${METAL}','${C1}','Pied métal',1,'${ADMIN}');
    INSERT INTO fabrication_piece_metiers(piece_id,metier_id,ordre) VALUES
      ('${P1}',1,1),('${P1}',3,3),('${P2}',1,1),('${P2}',3,3),('${P3}',1,1),('${P3}',3,3),('${TAPIS}',5,5),('${METAL}',2,2);
    INSERT INTO affaire_documents(id,affaire_id,filename,storage_path,mime_type) VALUES ('${DOC}','${C1}','plan.pdf','x/plan.pdf','application/pdf');
    INSERT INTO fabrication_documents(affaire_id,piece_id,document_id,usage,cree_par) VALUES ('${C1}','${P1}','${DOC}','plan','${ADMIN}');`);
  await db.query(
    "INSERT INTO devis(affaire_id,famille_id,version,statut_redaction,montant_ht,totaux_snapshot) VALUES ($1,$2,1,'signe',$3,$4::jsonb)",
    [C2, u(900), MONTANT, JSON.stringify({ total_ht: MONTANT, heures_metier: { "1": 12 } })],
  );
  lundi = await value<string>(
    "SELECT (date_trunc('week', heures_int_aujourdhui())::date + 14)::text result",
  );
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

describe("Phrase des pièces cochées", () => {
  it("compte les pièces avec leur quantité, pas les lignes", async () => {
    const r = await faire(MENUISERIE, { geste: "fini", pieces: [P1, P2], metier_id: 1 });
    expect(r.phrases[0]).toBe("7101 Stand inventé, menuiserie : 3 pièces finies");
  });
});

describe("Mise en place", () => {
  it("aucune fonction existante ne change", () => {
    expect(md5Apres).toBe(md5Avant);
  });
  it("onze tables fermées : RLS, aucune règle, aucun droit", async () => {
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
  it("49 fonctions : les internes à personne, les 11 d'écran aux comptes, jamais à l'anonyme", async () => {
    const { rows } = await db.query<{ n: string; anon: boolean; compte: boolean }>(
      `SELECT p.proname n, has_function_privilege('anon',p.oid,'execute') anon, has_function_privilege('authenticated',p.oid,'execute') compte
       FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'atelier\\_%'`,
    );
    expect(rows).toHaveLength(49);
    expect(
      rows
        .filter((f) => !f.n.startsWith("atelier_int_"))
        .map((f) => f.n)
        .sort(),
    ).toEqual([...ECRANS].sort());
    for (const f of rows)
      expect([f.anon, f.compte], f.n).toEqual([false, !f.n.startsWith("atelier_int_")]);
  });
  it("au départ : version 1, 7 machines, 5 listes, rien d'autre", async () => {
    expect(await value<number>("SELECT atelier_module_version() result")).toBe(1);
    expect(await value<number>("SELECT count(*)::int result FROM atelier_machines")).toBe(7);
    expect(await value<number>("SELECT count(*)::int result FROM atelier_options")).toBe(5);
    for (const t of TABLES.filter((t) => !["atelier_machines", "atelier_options"].includes(t)))
      expect(await value<number>(`SELECT count(*)::int result FROM ${t}`), t).toBe(0);
  });
});

describe("Accès", () => {
  it("compte coupé, salarié, tablette et anonyme : ni lire ni écrire", async () => {
    for (const qui of [COUPE, SALARIE, TABLETTE]) {
      for (const sql of [
        "SELECT atelier_jour() result",
        "SELECT atelier_semaine() result",
        "SELECT atelier_matieres_lire() result",
        "SELECT atelier_machines_lire() result",
        "SELECT atelier_bilan_lire() result",
        "SELECT atelier_reglages() result",
        `SELECT atelier_pieces('${C1}') result`,
        `SELECT atelier_libres(1,'${jour(0)}','${jour(4)}') result`,
      ])
        expect(await refus(qui, sql), sql).toMatch(/L'atelier est réservé/);
      expect(await interdit(qui, fini(P1, 1))).toMatch(/L'atelier est réservé/);
      expect(await ok<number>(qui, "SELECT atelier_compte() result")).toBe(0);
    }
    expect(await refus("", "SELECT atelier_jour() result")).toMatch(/permission denied/);
    expect(await interdit("", fini(P1, 1))).toMatch(/permission denied/);
    expect(await etat(P1, 1)).toBe("a_faire");
  });
  it("un jeton de connecteur lit et essaie, mais n'écrit pas", async () => {
    const lot = JSON.stringify([fini(P1, 1)]);
    expect((await appel(ADMIN, "SELECT atelier_jour() result", [], "claude")).ok).toBe(true);
    const essai = await appel<Retour>(ADMIN, SQL, [lot, true], "claude");
    expect(essai.ok && essai.r.essai).toBe(true);
    expect(await refus(ADMIN, SQL, [lot, false], "claude")).toMatch(/connecteur/);
    expect(await etat(P1, 1)).toBe("a_faire");
  });
});

describe("Cocher", () => {
  it("un chef ne coche que son métier", async () => {
    expect(await interdit(MENUISERIE, fini(P1, 3))).toMatch(/Seul le chef de ce métier/);
    expect(await interdit(PEINTURE, fini(P1, 1))).toMatch(/Seul le chef de ce métier/);
    await faire(MENUISERIE, fini(P1, 1));
    await faire(PEINTURE, fini(P1, 3));
    expect([await etat(P1, 1), await etat(P1, 3)]).toEqual(["termine", "termine"]);
  });
  it("un métier sans chef : tout chef d'atelier ; un compte sans métier : non", async () => {
    expect(await interdit(SANS_METIER, fini(TAPIS, 5))).toMatch(/Seul le chef/);
    expect(await interdit(LOGISTIQUE, fini(TAPIS, 5))).toMatch(/Seul le chef/);
    await faire(MENUISERIE, fini(TAPIS, 5));
    await faire(PEINTURE, fini(METAL, 2));
    expect([await etat(TAPIS, 5), await etat(METAL, 2)]).toEqual(["termine", "termine"]);
  });
  it("le bureau d'études et l'administrateur le peuvent encore", async () => {
    await faire(BE, fini(P1, 1));
    await faire(ADMIN, fini(P2, 1));
    expect([await etat(P1, 1), await etat(P2, 1)]).toEqual(["termine", "termine"]);
  });
  it("écrit comme fabrication_terminer, dans les métiers de la pièce et le journal", async () => {
    await ok(ADMIN, "SELECT fabrication_terminer($1,1) result", [P1]);
    await faire(ADMIN, fini(P2, 1));
    const trace = (piece: string) =>
      value(
        `SELECT jsonb_build_object('statut', m.statut, 'par', m.termine_par, 'libelle', m.termine_par_libelle, 'date', m.termine_le IS NOT NULL,
          'evenement', j.evenement, 'acteur', j.acteur_id, 'nom_acteur', j.acteur_libelle, 'metier', j.metier_id, 'motif', j.motif,
          'piece', j.nom_piece = p.nom, 'affaire', j.affaire_id = p.affaire_id, 'lien', j.reference_operation = m.validation_id) result
         FROM fabrication_piece_metiers m JOIN fabrication_pieces p ON p.id = m.piece_id JOIN fabrication_journal j ON j.piece_id = m.piece_id AND j.metier_id = m.metier_id
         WHERE m.piece_id = $1 AND m.metier_id = 1`,
        [piece],
      );
    const reference = await trace(P1);
    expect(reference).toMatchObject({ statut: "termine", evenement: "termine", lien: true });
    expect(await trace(P2)).toEqual(reference);
  });
  it("le métier d'après est prévenu une fois par trois heures, puis quand tout est là", async () => {
    await faire(MENUISERIE, fini(P1, 1));
    expect(await prevenus(PEINTURE)).toBe(1);
    await faire(MENUISERIE, fini(P2, 1));
    expect(await prevenus(PEINTURE)).toBe(1);
    await faire(MENUISERIE, fini(P3, 1));
    expect(await prevenus(PEINTURE)).toBe(2);
  });
  it("décocher sans motif : la même personne, dans les dix minutes", async () => {
    await faire(MENUISERIE, fini(P1, 1));
    expect(await interdit(ADMIN, decocher(P1, 1, { annuler: true }))).toMatch(/Trop tard/);
    await faire(MENUISERIE, decocher(P1, 1, { annuler: true }));
    expect(await etat(P1, 1)).toBe("a_faire");
    await faire(MENUISERIE, fini(P1, 1));
    await db.exec(
      `UPDATE fabrication_piece_metiers SET termine_le = now() - interval '11 minutes' WHERE piece_id='${P1}' AND metier_id=1`,
    );
    expect(await interdit(MENUISERIE, decocher(P1, 1, { annuler: true }))).toMatch(/Trop tard/);
    expect(await interdit(MENUISERIE, decocher(P1, 1, {}))).toMatch(/motif/);
    await faire(MENUISERIE, decocher(P1, 1, { motif: "Cote fausse" }));
    expect(await etat(P1, 1)).toBe("a_faire");
  });
});

describe("Donner le travail", () => {
  const travail = (...jours: string[]) => ({
    geste: "travail",
    affaire_id: C1,
    metier_id: 1,
    jours,
    personnes: [personne(ADAM)],
  });
  it("saute les jours d'absence et ne donne jamais la raison", async () => {
    await db.query(
      "INSERT INTO absences(employe_id,date_debut,date_fin,type,valide) VALUES ($1,$2,$2,'arret_maladie',true)",
      [ADAM, jour(1)],
    );
    const r = await faire(MENUISERIE, travail(jour(0), jour(1), jour(2)));
    expect(await posees(ADAM)).toBe(`${jour(0)}:atelier,${jour(2)}:atelier`);
    expect(r.alertes.join(" ")).toMatch(/Adam est absent/);
    const tout = [
      r,
      await ok(MENUISERIE, "SELECT atelier_jour($1) result", [jour(1)]),
      await ok(MENUISERIE, "SELECT atelier_semaine($1) result", [jour(0)]),
      await ok(MENUISERIE, "SELECT atelier_libres(1,$1,$2) result", [jour(0), jour(4)]),
      await ok(MENUISERIE, "SELECT atelier_machines_lire() result"),
    ];
    expect(JSON.stringify(tout)).not.toMatch(/maladie|arret_|absence_type/i);
  });
  it("retirer ne touche pas au montage", async () => {
    await db.query(
      "INSERT INTO assignations(affaire_id,employe_id,date,demi_journee,heures) VALUES ($1,$2,$3,'AM',4)",
      [C2, ADAM, jour(0)],
    );
    const r = await faire(MENUISERIE, travail(jour(0)));
    expect(r.alertes.join(" ")).toMatch(/prévu au montage : 7102/);
    expect(await posees(ADAM)).toBe(`${jour(0)}:atelier,${jour(0)}:montage`);
    await faire(MENUISERIE, { geste: "retirer", jours: [jour(0)], personnes: [personne(ADAM)] });
    expect(await posees(ADAM)).toBe(`${jour(0)}:montage`);
  });
});

describe("Commander", () => {
  it("seuls le bureau d'études, le chargé d'affaires et l'administrateur commandent", async () => {
    const demander = async () =>
      (
        await faire(MENUISERIE, {
          geste: "manque",
          affaire_id: C1,
          metier_id: 1,
          texte: "Contreplaqué inventé",
        })
      ).ids[0]!;
    const id = await demander();
    for (const qui of [MENUISERIE, PEINTURE, LOGISTIQUE, RH])
      expect(await interdit(qui, { geste: "commande", id })).toMatch(/Commander : réservé/);
    for (const qui of [BE, CHARGE, ADMIN]) {
      const ligne = await demander();
      await faire(qui, { geste: "commande", id: ligne, fournisseur: "Scierie fictive" });
      expect(
        await value<string>("SELECT statut result FROM atelier_matieres WHERE id=$1", [ligne]),
      ).toBe("commande");
    }
  });
});

describe("Essai et tout ou rien", () => {
  const lot = () => [
    fini(P1, 1),
    {
      geste: "travail",
      affaire_id: C1,
      metier_id: 1,
      jours: [jour(0)],
      personnes: [personne(ADAM)],
    },
    { geste: "manque", affaire_id: C1, texte: "Vis inventées", bloque: true },
    { geste: "bloque", piece_id: P2, motif: "cote_a_verifier" },
    { geste: "lancer", affaire_id: C1, zone: "Fond" },
    { geste: "prevenir", affaire_id: C1, quoi: "question", texte: "Quelle teinte ?" },
  ];
  it("l'essai rend les phrases et n'écrit rien", async () => {
    const avant = await photo();
    const r = await ok<Retour>(ADMIN, SQL, [JSON.stringify(lot()), true]);
    expect(r.essai).toBe(true);
    expect(r.ids).toEqual([]);
    expect(r.phrases.length).toBeGreaterThanOrEqual(6);
    expect(await photo()).toBe(avant);
    // Le même lot, pour de vrai, change bien quelque chose.
    await faire(ADMIN, ...lot());
    expect(await photo()).not.toBe(avant);
  });
  it("un lot avec un geste refusé n'écrit rien", async () => {
    const avant = await photo();
    expect(await interdit(MENUISERIE, fini(P1, 1), lot()[1]!, lot()[2]!, fini(P2, 3))).toMatch(
      /Seul le chef/,
    );
    expect(await photo()).toBe(avant);
  });
});

describe("Tous les gestes et toutes les lectures", () => {
  it("s'enchaînent sans erreur, et aucune lecture ne contient de taux ni de montant", async () => {
    await faire(
      ADMIN,
      { geste: "lancer", affaire_id: C1, texte: "On commence" },
      { geste: "ranger", affaire_id: C1, zone: "Quai" },
      { geste: "note", affaire_id: C1, texte: "Fragile" },
      { geste: "priorite", affaire_id: C1 },
      { geste: "periode", affaire_id: C1, metier_id: 1, du: jour(0), au: jour(4) },
      { geste: "pieces_du_devis", affaire_id: C1 },
      { geste: "clore", affaire_id: C1 },
      { geste: "reprendre", affaire_id: C1 },
    );
    const bloquee = (
      await faire(MENUISERIE, { geste: "bloque", piece_id: P2, motif: "piece_a_refaire" })
    ).ids[0]!;
    await faire(BE, { geste: "repondre", id: bloquee, texte: "Refaite" });
    const ligne = (
      await faire(MENUISERIE, {
        geste: "manque",
        piece_id: P1,
        texte: "Charnières",
        quantite: "12",
        pour_le: jour(0),
      })
    ).ids[0]!;
    await faire(BE, { geste: "commande", id: ligne, promis_le: jour(1) });
    await faire(MENUISERIE, { geste: "recu", id: ligne, etat: "partiel" });
    await faire(MENUISERIE, { geste: "recu", id: ligne, etat: "abime", texte: "Une cassée" });
    await faire(MENUISERIE, { geste: "recu", id: ligne, place: "Étagère 3" });
    await faire(MENUISERIE, { geste: "recu", affaire_id: C1, texte: "Colle arrivée sans demande" });
    const autre = (await faire(MENUISERIE, { geste: "manque", texte: "Gants" })).ids[0]!;
    await faire(MENUISERIE, { geste: "matiere_annuler", id: autre });
    const renfort = (
      await faire(MENUISERIE, {
        geste: "renfort",
        metier_id: 1,
        nombre: 2,
        du: jour(0),
        affaire_id: C1,
      })
    ).ids[0]!;
    await faire(LOGISTIQUE, { geste: "renfort_regler", id: renfort, texte: "Deux trouvés" });
    await faire(MENUISERIE, fini(P1, 1), fini(P2, 1), fini(P3, 1));
    for (const genre of ["depart", "revue", "ronde"])
      await faire(MENUISERIE, {
        geste: "controle",
        genre,
        ...(genre === "ronde" ? {} : { affaire_id: C1, photos: [DOC] }),
        points: [
          {
            texte: "Point inventé",
            etat: genre === "depart" ? "bon" : "a_reprendre",
            note: "à voir",
          },
        ],
      });
    await faire(MENUISERIE, {
      geste: "reprise",
      piece_id: P1,
      metier_id: 1,
      decision: "refaire",
      cause: "casse",
      heures: 2,
    });
    expect(await etat(P1, 1)).toBe("a_faire");
    const machine = await value<string>("SELECT id result FROM atelier_machines WHERE ordre=1");
    await faire(MENUISERIE, {
      geste: "machine",
      id: machine,
      etat: "arret",
      texte: "Courroie",
      retour_le: jour(3),
    });
    await faire(MENUISERIE, { geste: "entretien", id: machine });
    await faire(MENUISERIE, { geste: "machine", id: machine, etat: "marche" });
    const neuve = (
      await faire(MENUISERIE, {
        geste: "machine_fiche",
        nom: "Scie inventée",
        metier_id: 1,
        entretien_jours: 30,
        entretien_quoi: "Lame",
      })
    ).ids[0]!;
    await faire(MENUISERIE, { geste: "machine_fiche", id: neuve, emplacement: "Mur nord" });
    await faire(MENUISERIE, { geste: "option", cle: "points_ronde", valeur: ["Sol balayé"] });
    await faire(RH, {
      geste: "accueil",
      employe_id: ADAM,
      points: ["Visite"],
      machines: [neuve],
      signature: `data:image/png;base64,${"A".repeat(40)}`,
    });
    await faire(MENUISERIE, { geste: "machine_fiche", id: neuve, retirer: true });
    await faire(MENUISERIE, {
      geste: "prevenir",
      affaire_id: C1,
      quoi: "retard",
      metier_id: 1,
      jours: 2,
    });
    await faire(MENUISERIE, { geste: "prevenir", affaire_id: C1, quoi: "date" });
    await faire(MENUISERIE, { geste: "temps", affaire_id: C2, metier_id: 1, avis: "court" });
    await faire(MENUISERIE, {
      geste: "travail",
      affaire_id: C1,
      metier_id: 1,
      jours: [jour(0)],
      personnes: [personne(ADAM), personne(BEA)],
      remplacer: true,
    });

    const lectures = [
      await ok(MENUISERIE, "SELECT atelier_jour($1) result", [jour(0)]),
      await ok(MENUISERIE, "SELECT atelier_jour() result"),
      await ok(MENUISERIE, "SELECT atelier_pieces($1) result", [C1]),
      await ok(MENUISERIE, "SELECT atelier_matieres_lire() result"),
      await ok(MENUISERIE, "SELECT atelier_semaine($1) result", [jour(0)]),
      await ok(MENUISERIE, "SELECT atelier_libres(1,$1,$2) result", [jour(0), jour(4)]),
      await ok(MENUISERIE, "SELECT atelier_machines_lire() result"),
      await ok(MENUISERIE, "SELECT atelier_bilan_lire() result"),
      await ok(MENUISERIE, "SELECT atelier_reglages() result"),
      await ok(ADMIN, "SELECT atelier_jour() result"),
    ];
    await ok<number>(MENUISERIE, "SELECT atelier_compte() result");
    await ok<number>(ADMIN, "SELECT atelier_compte() result");
    const bilan = lectures[7] as { chantiers: { numero: string; metiers: { devis: number }[] }[] };
    expect(bilan.chantiers.map((c) => [c.numero, c.metiers[0]!.devis])).toEqual([["7102", 12]]);
    expect(JSON.stringify(lectures)).not.toMatch(/taux|montant|prix|_ht"|43\.21|12345/i);
  });
});
