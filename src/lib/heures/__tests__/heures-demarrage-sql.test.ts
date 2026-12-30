import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { bilanMois, type MoisHeures } from "@/lib/heures-mois";

// « Mise en service des heures » (lot 2.22) : la migration exécutée telle quelle sur un PostgreSQL jetable,
// par-dessus toute la chaîne des heures, des contrats, de l'atelier et de la comptabilité. Données fictives.
// Seule l'horloge est remplacée après la migration, pour se placer après le 1er janvier 2027.
// La fin du lot : quatre fonctions remplacées (dont le geste « retirer » et ce qui a été changé) et un index.
// Puis la vie privée : cinq fonctions remplacées, un chef lit « absent » et jamais le motif.
// Puis les absences posées : une lecture interne ajoutée, quatre lectures remplacées, pour que la paie les compte.
// Puis les demi-journées : la lecture interne recréée avec sa « part », le mois et l'année remplacés.
let db: PGlite;
const lire = (f: string) => readFileSync(f, "utf8");
const MIGRATION = lire("drizzle/migrations/0214_heures_demarrage.sql");
// La suite : reconnaissance plus stricte et changement de numéro complet (deux fonctions remplacées).
const CORRECTIF = lire("drizzle/migrations/0215_heures_demarrage_2.sql");
const REMPLACEES = "('heures_int_reconnaitre','heures_telephones_accepter')";
const FIN = lire("drizzle/migrations/0216_heures_demarrage_3.sql");
const FINALES =
  "('heures_manquants','heures_telephones_reconnus','heures_int_appliquer','heures_int_semaine')";
const AUTRES_FIN = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ${FINALES}`;
const DROITS_FIN = `SELECT string_agg(p.proname || ' ' || coalesce(p.proacl::text,''), ' ; ' ORDER BY p.proname) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${FINALES}`;
const MOTIF = lire("drizzle/migrations/0217_heures_demarrage_4.sql");
const DISCRETES =
  "('heures_equipe_jour','heures_equipe_semaine','heures_equipe_prochaine','heures_int_appliquer','heures_telephones_reconnus')";
const AUTRES_MOTIF = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ${DISCRETES}`;
const DROITS_MOTIF = `SELECT string_agg(p.proname || ' ' || coalesce(p.proacl::text,''), ' ; ' ORDER BY p.proname) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${DISCRETES}`;
const POSEES = lire("drizzle/migrations/0218_heures_demarrage_5.sql");
const PAIE =
  "('heures_int_absences','heures_int_attendus','heures_mois_lire','heures_annee_lire','heures_telephones_reconnus')";
const AUTRES_POSEES = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ${PAIE}`;
// La lecture ajoutée n'existe pas avant : seuls les droits des quatre remplacées se comparent.
const DROITS_POSEES = `SELECT string_agg(p.proname || ' ' || coalesce(p.proacl::text,''), ' ; ' ORDER BY p.proname) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${PAIE} AND p.proname <> 'heures_int_absences'`;
const DEMIS = lire("drizzle/migrations/0219_heures_demarrage_6.sql");
const PARTS = "('heures_int_absences','heures_mois_lire','heures_annee_lire')";
const AUTRES_DEMIS = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ${PARTS}`;
// La lecture interne est recréée : ses droits doivent revenir à l'identique, comme ceux des deux autres.
const DROITS_DEMIS = `SELECT string_agg(p.proname || ' ' || coalesce(p.proacl::text,''), ' ; ' ORDER BY p.proname) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${PARTS}`;
const AUTRES = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ${REMPLACEES}`;
const DROITS = `SELECT string_agg(p.proname || ' ' || coalesce(p.proacl::text,''), ' ; ' ORDER BY p.proname) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${REMPLACEES}`;

const PUBLIQUES = [
  "heures_demarrage",
  "heures_manquants",
  "heures_moi_contexte",
  "heures_public_contexte",
  "heures_regimes_definir",
  "heures_regimes_lire",
  "heures_telephones_accepter",
  "heures_telephones_reconnus",
  "mcp_heures_suivi",
];
const INTERNES = [
  "heures_int_attendus",
  "heures_int_contexte",
  "heures_int_debut",
  "heures_int_fini",
  "heures_int_mots",
  "heures_int_portable",
  "heures_int_reconnaitre",
];
const NEUVES = [...PUBLIQUES, ...INTERNES];
const LISTE = NEUVES.map((n) => `'${n}'`).join(",");
const EXISTANT = `SELECT md5(string_agg(md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN (${LISTE})`;

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = u(1),
  RH = u(2),
  C_PEINT = u(3),
  C_BOIS = u(4);
const SIGNE = u(100);
const E = {
  admin: u(201),
  rh: u(202),
  cPeint: u(203),
  cBois: u(204),
  nina: u(207),
  ines: u(208),
  yann: u(209),
};
const ANCIEN = u(300),
  NOUVEAU = u(301),
  SUR = u(302);
const jetonDe = (c: string) => c.repeat(64);
const hash = (j: string) => createHash("sha256").update(j).digest("hex");

async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  const row = rows[0];
  if (!row) throw new Error("Résultat absent");
  return row.result;
}
/** Appel par un compte ; sans compte : le rôle anonyme du téléphone. */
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
async function ok<T = any>(qui: string, sql: string, args: unknown[] = []): Promise<T> {
  const r = await appel<T>(qui, sql, args);
  if (!r.ok) throw new Error(r.message);
  return r.r;
}
const refus = async (qui: string, sql: string, args: unknown[] = [], client?: string) => {
  const r = await appel(qui, sql, args, client);
  return r.ok ? null : r.message;
};
const heureDeParis = (iso: string) =>
  db.exec(`SELECT set_config('banc.maintenant','${iso}+01',false)`);

type Manquant = {
  employe_id: string;
  jours: string[];
  chef: string | null;
  matricule: string | null;
};
const manquants = async (qui: string) =>
  ok<{ total: boolean; personnes: Manquant[] }>(
    qui,
    "SELECT heures_manquants('2026-12-28','2027-01-12') result",
  );
const joursDe = async (qui: string, employe: string) =>
  (await manquants(qui)).personnes.find((p) => p.employe_id === employe)?.jours ?? null;

const telephone = (id: string, numero: string, jeton: string, employe: string | null) =>
  db.query(
    "INSERT INTO dispos_intervenants(id,prenom,nom,telephone,employe_id,jeton_hash) VALUES ($1,'Nina','Peintre',$2,$3,$4)",
    [id, numero, employe, hash(jeton)],
  );
const accepter = (qui: string, intervenant: string, employe: string, client?: string) =>
  appel(
    qui,
    "SELECT heures_telephones_accepter($1::jsonb) result",
    [JSON.stringify([{ intervenant_id: intervenant, employe_id: employe }])],
    client,
  );
const accesDe = async (jeton: string) =>
  (await ok<{ acces: string }>("", "SELECT heures_public_contexte($1) result", [jeton])).acces;
const journal = () =>
  db.query<{ par: string; employe_id: string; detail: Record<string, unknown> }>(
    "SELECT par, employe_id, detail FROM heures_journal WHERE action='telephone_relie'",
  );

let md5Avant = "";
let md5Apres = "";
const correctif = { avant: ["", ""], apres: ["", ""] };
const fin = { avant: ["", ""], apres: ["", ""] };
const motif = { avant: ["", ""], apres: ["", ""] };
const posees = { avant: ["", ""], apres: ["", ""] };
const demis = { avant: ["", ""], apres: ["", ""] };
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
  for (const f of [
    "src/lib/heures/__tests__/banc-heures-equipe.sql",
    "drizzle/migrations/0201_heures_equipe_additif.sql",
    "docs/propositions/heures-equipe-b-a-approuver.sql",
    "src/lib/__tests__/banc-rh.sql",
    "drizzle/migrations/0203_rh_contrats_paie.sql",
    "drizzle/migrations/0204_rh_correction_heures_fichiers.sql",
    "src/lib/__tests__/banc-mon-atelier.sql",
    "drizzle/migrations/0205_mon_atelier.sql",
    "drizzle/migrations/0207_mon_atelier_phrase.sql",
    "drizzle/migrations/0208_role_comptable.sql",
    "src/lib/__tests__/banc-compta.sql",
    "drizzle/migrations/0209_comptabilite.sql",
    "drizzle/migrations/0210_comptabilite_lectures.sql",
    "drizzle/migrations/0211_comptabilite_piece_liee.sql",
  ])
    await db.exec(lire(f));

  // Ce que la base a et que le banc n'avait pas : colonnes, contraintes et normalisation des fiches Dispos.
  await db.exec(`ALTER TABLE public.employes ADD COLUMN IF NOT EXISTS sous_type_contrat text;
    ALTER TABLE public.dispos_intervenants ADD COLUMN IF NOT EXISTS a_valider boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS cree_le timestamptz NOT NULL DEFAULT now(),
      ADD CONSTRAINT dispos_intervenants_telephone_check CHECK (telephone ~ '^0[67][0-9]{8}$'), ADD CONSTRAINT dispos_intervenants_telephone_key UNIQUE (telephone),
      ADD CONSTRAINT dispos_intervenants_jeton_hash_key UNIQUE (jeton_hash);
    CREATE UNIQUE INDEX dispos_intervenants_employe_unique ON public.dispos_intervenants (employe_id) WHERE employe_id IS NOT NULL;
    ALTER TABLE public.dispos_jours ADD UNIQUE (intervenant_id, jour);
    ALTER TABLE public.dispos_notes ADD PRIMARY KEY (intervenant_id, semaine);`);

  md5Avant = await value<string>(EXISTANT);
  await db.exec(MIGRATION);
  md5Apres = await value<string>(EXISTANT);
  correctif.avant = [await value<string>(AUTRES), await value<string>(DROITS)];
  await db.exec(CORRECTIF);
  correctif.apres = [await value<string>(AUTRES), await value<string>(DROITS)];
  fin.avant = [await value<string>(AUTRES_FIN), await value<string>(DROITS_FIN)];
  await db.exec(FIN);
  fin.apres = [await value<string>(AUTRES_FIN), await value<string>(DROITS_FIN)];
  motif.avant = [await value<string>(AUTRES_MOTIF), await value<string>(DROITS_MOTIF)];
  await db.exec(MOTIF);
  motif.apres = [await value<string>(AUTRES_MOTIF), await value<string>(DROITS_MOTIF)];
  posees.avant = [await value<string>(AUTRES_POSEES), await value<string>(DROITS_POSEES)];
  await db.exec(POSEES);
  posees.apres = [await value<string>(AUTRES_POSEES), await value<string>(DROITS_POSEES)];
  demis.avant = [await value<string>(AUTRES_DEMIS), await value<string>(DROITS_DEMIS)];
  await db.exec(DEMIS);
  demis.apres = [await value<string>(AUTRES_DEMIS), await value<string>(DROITS_DEMIS)];

  // L'horloge du banc : les vraies définitions, « now() » remplacé. La règle des 19 h reste celle de la migration.
  await db.exec(`CREATE FUNCTION public.banc_maintenant() RETURNS timestamptz LANGUAGE sql STABLE AS
    $$ SELECT coalesce(nullif(current_setting('banc.maintenant', true), '')::timestamptz, now()) $$`);
  for (const f of ["heures_int_fini()", "heures_int_aujourdhui()"]) {
    const def = await value<string>(
      `SELECT pg_get_functiondef('public.${f}'::regprocedure) result`,
    );
    expect(def).toContain("now()");
    await db.exec(def.replaceAll("now()", "public.banc_maintenant()"));
  }

  const comptes = [ADMIN, RH, C_PEINT, C_BOIS];
  await db.exec(`INSERT INTO metiers(id,libelle,code,ordre) VALUES (1,'Construction','construction',1),(3,'Peinture','peinture',3) ON CONFLICT DO NOTHING;
    INSERT INTO user_roles(user_id,role) VALUES ('${ADMIN}','admin'),('${RH}','rh'),('${C_PEINT}','employe'),('${C_BOIS}','employe');
    INSERT INTO profiles(id,full_name) SELECT x::uuid,'Compte fictif' FROM unnest(ARRAY['${comptes.join("','")}']) x;
    INSERT INTO affaires(id,numero,nom,phase,statut) VALUES ('${SIGNE}','7014','Plateau fictif','signe','en_cours');
    INSERT INTO employes(id,profile_id,prenom,nom,metier_principal_id,type_contrat,mobile,matricule_silae) VALUES
      ('${E.admin}','${ADMIN}','Ada','Admin',NULL,'CDI',NULL,NULL),('${E.rh}','${RH}','Rose','Hache',NULL,'CDI',NULL,NULL),
      ('${E.cPeint}','${C_PEINT}','Oscar','Couleur',3,'CDI',NULL,'M-CHEF'),('${E.cBois}','${C_BOIS}','Basile','Copeau',1,'CDI',NULL,NULL),
      ('${E.nina}',NULL,'Nina','Peintre',3,'CDI','06 11 11 11 11','M-NINA'),('${E.ines}',NULL,'Inès','Inventée',3,'Interim',NULL,NULL),
      ('${E.yann}',NULL,'Yann','Fictif',3,'Interim','+33 6 33 33 33 33',NULL);
    DELETE FROM heures_chefs;
    INSERT INTO heures_chefs(perimetre,metier_id,employe_id) VALUES ('atelier',3,'${E.cPeint}'),('atelier',1,'${E.cBois}')`);
}, 180_000);
beforeEach(async () => {
  await db.exec("BEGIN");
  await heureDeParis("2027-01-12 20:00:00");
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
  it("le correctif ne change aucune autre fonction, ni les droits des deux qu'il remplace", () => {
    expect(correctif.apres).toEqual(correctif.avant);
  });
  it("la fin du lot ne change aucune autre fonction, ni les droits des quatre qu'elle remplace", () => {
    expect(fin.apres).toEqual(fin.avant);
  });
  it("la vie privée ne change aucune autre fonction, ni les droits des cinq qu'elle remplace", () => {
    expect(motif.apres).toEqual(motif.avant);
  });
  it("les absences posées ne changent aucune autre fonction ; la lecture ajoutée ne s'appelle pas", async () => {
    expect(posees.apres).toEqual(posees.avant);
    expect(
      await value<boolean>(
        "SELECT has_function_privilege('anon', 'public.heures_int_absences(date,date,uuid)', 'EXECUTE') OR has_function_privilege('authenticated', 'public.heures_int_absences(date,date,uuid)', 'EXECUTE') result",
      ),
    ).toBe(false);
  });
  it("les demi-journées ne changent aucune autre fonction, ni les droits des trois touchées", () => {
    expect(demis.apres).toEqual(demis.avant);
  });
  it("seize fonctions neuves ; sans compte, une seule ; les internes ne s'appellent pas", async () => {
    const { rows } = await db.query<{ nom: string; anon: boolean; connecte: boolean }>(
      `SELECT p.proname AS nom, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS connecte
       FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN (${LISTE})`,
    );
    expect(rows).toHaveLength(16);
    const noms = (f: (r: (typeof rows)[number]) => boolean) =>
      rows
        .filter(f)
        .map((r) => r.nom)
        .sort();
    expect(noms((r) => r.anon)).toEqual(["heures_public_contexte"]);
    expect(noms((r) => r.connecte)).toEqual(PUBLIQUES);
  });
});

describe("Qui n'a rien envoyé", () => {
  const ATTENDUS = [
    "2027-01-04",
    "2027-01-05",
    "2027-01-07",
    "2027-01-08",
    "2027-01-11",
    "2027-01-12",
  ];
  beforeEach(async () => {
    await db.query(
      "INSERT INTO absences(employe_id,date_debut,date_fin,valide) VALUES ($1,'2027-01-06','2027-01-06',true)",
      [E.nina],
    );
  });
  it("un permanent sans saisie ni planning : vu par la RH et son chef de métier, pas par un autre chef", async () => {
    // Ni le 1er janvier (férié), ni les week-ends, ni le 6 (absence validée), ni avant le 1er janvier 2027.
    expect(await joursDe(RH, E.nina)).toEqual(ATTENDUS);
    expect(await joursDe(C_PEINT, E.nina)).toEqual(ATTENDUS);
    expect(await joursDe(C_BOIS, E.nina)).toBeNull();
    const rh = (await manquants(RH)).personnes.find((p) => p.employe_id === E.nina);
    expect(rh).toMatchObject({ chef: "Oscar Couleur", matricule: "M-NINA" });
    const chef = (await manquants(C_PEINT)).personnes.find((p) => p.employe_id === E.nina);
    expect(chef?.matricule).toBeNull();
  });
  it("la journée en cours ne manque qu'à partir de 19 h", async () => {
    await heureDeParis("2027-01-12 18:59:00");
    expect(await joursDe(RH, E.nina)).toEqual(ATTENDUS.slice(0, -1));
    await heureDeParis("2027-01-12 19:00:00");
    expect(await joursDe(RH, E.nina)).toEqual(ATTENDUS);
  });
  it("un intermittent n'est attendu qu'au planning ; une saisie retire le jour", async () => {
    expect(await joursDe(RH, E.ines)).toBeNull();
    // Au planning, on est attendu même un samedi.
    await db.query(
      "INSERT INTO assignations(affaire_id,employe_id,date,demi_journee) VALUES ($1,$2,'2027-01-09','JOURNEE')",
      [SIGNE, E.ines],
    );
    expect(await joursDe(RH, E.ines)).toEqual(["2027-01-09"]);
    await db.query(
      "INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut) VALUES ($1,$2,'2027-01-09',7,'soumis')",
      [E.ines, SIGNE],
    );
    expect(await joursDe(RH, E.ines)).toBeNull();
  });
});

describe("Relier un téléphone", () => {
  it("un chef est refusé quand le portable n'est pas celui de la fiche ; la RH peut ; le journal est écrit", async () => {
    await telephone(NOUVEAU, "0622222222", jetonDe("b"), null);
    const vus = await ok<any[]>(RH, "SELECT heures_telephones_reconnus() result");
    expect(vus[0].propositions[0]).toMatchObject({
      employe_id: E.nina,
      sur: false,
      pourquoi: "même nom, autre portable sur la fiche",
    });
    const non = await accepter(C_PEINT, NOUVEAU, E.nina);
    expect(non.ok ? null : non.message).toMatch(/Nina Peintre : à relier par la RH/);
    expect((await journal()).rows).toHaveLength(0);
    const connecteur = await accepter(RH, NOUVEAU, E.nina, "claude");
    expect(connecteur.ok ? null : connecteur.message).toMatch(/aperçu puis confirmation/);
    expect((await accepter(RH, NOUVEAU, E.nina)).ok).toBe(true);
    expect((await journal()).rows).toEqual([
      { par: RH, employe_id: E.nina, detail: { intervenant: NOUVEAU, numero_change: false } },
    ]);
    expect(await accesDe(jetonDe("b"))).toBe("ouvert");
  });
  it("un chef accepte une fiche sûre : même nom et même portable", async () => {
    await telephone(SUR, "0611111111", jetonDe("c"), null);
    expect((await accepter(C_PEINT, SUR, E.nina)).ok).toBe(true);
    expect(await accesDe(jetonDe("c"))).toBe("ouvert");
  });
  it("changement de numéro : l'ancienne fiche Dispos prend le nouveau numéro, rien n'est effacé", async () => {
    await telephone(ANCIEN, "0611111111", jetonDe("a"), E.nina);
    await telephone(NOUVEAU, "0622222222", jetonDe("b"), null);
    await db.query(
      "INSERT INTO heures_telephones(intervenant_id,jeton_hash,statut) VALUES ($1,$2,'confirme')",
      [ANCIEN, hash(jetonDe("a"))],
    );
    await db.query(
      "INSERT INTO dispos_jours(intervenant_id,jour,journee) VALUES ($1,'2027-01-20',true),($2,'2027-01-21',true),($2,'2027-01-20',false)",
      [ANCIEN, NOUVEAU],
    );
    await db.query(
      "INSERT INTO dispos_notes(intervenant_id,semaine,note) VALUES ($1,'2027-01-18','Fictif')",
      [NOUVEAU],
    );
    expect((await accepter(C_PEINT, NOUVEAU, E.nina)).ok).toBe(false);
    expect((await accepter(RH, NOUVEAU, E.nina)).ok).toBe(true);
    const fiches = await db.query(
      "SELECT id, telephone, jeton_hash, employe_id, actif FROM dispos_intervenants ORDER BY id",
    );
    expect(fiches.rows).toEqual([
      {
        id: ANCIEN,
        telephone: "0622222222",
        jeton_hash: hash(jetonDe("b")),
        employe_id: E.nina,
        actif: true,
      },
      { id: NOUVEAU, telephone: "0611111111", jeton_hash: null, employe_id: null, actif: false },
    ]);
    // Les réponses du nouveau numéro suivent ; le jour déjà répondu sur l'ancienne fiche reste tel quel.
    const jours = await db.query(
      "SELECT intervenant_id AS qui, jour::text AS jour, journee FROM dispos_jours ORDER BY intervenant_id, jour",
    );
    expect(jours.rows).toEqual([
      { qui: ANCIEN, jour: "2027-01-20", journee: true },
      { qui: ANCIEN, jour: "2027-01-21", journee: true },
      { qui: NOUVEAU, jour: "2027-01-20", journee: false },
    ]);
    expect(await value<string>("SELECT intervenant_id::text result FROM dispos_notes")).toBe(
      ANCIEN,
    );
    expect((await journal()).rows[0]?.detail).toEqual({
      intervenant: NOUVEAU,
      numero_change: true,
    });
    expect(await accesDe(jetonDe("b"))).toBe("ouvert");
    expect(await accesDe(jetonDe("a"))).toBe("session");
  });
});

describe("Reconnaissance stricte", () => {
  const inscrire = (id: string, prenom: string, nom: string, numero: string, jeton: string) =>
    db.query(
      "INSERT INTO dispos_intervenants(id,prenom,nom,telephone,jeton_hash) VALUES ($1,$2,$3,$4,$5)",
      [id, prenom, nom, numero, hash(jeton)],
    );
  const propositions = async (id: string) =>
    (await ok<any[]>(RH, "SELECT heures_telephones_reconnus() result")).find(
      (x) => x.intervenant_id === id,
    ).propositions;

  it("« Lou Peintre » avec le numéro de « Nina Peintre » : proposée, jamais sûre, refusée à un chef", async () => {
    await inscrire(NOUVEAU, "Lou", "Peintre", "0611111111", jetonDe("b"));
    expect(await propositions(NOUVEAU)).toEqual([
      expect.objectContaining({
        employe_id: E.nina,
        sur: false,
        pourquoi: "même portable, mais pas le même prénom ou pas le même nom",
      }),
    ]);
    const non = await accepter(C_PEINT, NOUVEAU, E.nina);
    expect(non.ok ? null : non.message).toMatch(/Nina Peintre : à relier par la RH/);
    expect((await journal()).rows).toHaveLength(0);
  });
  it("deux fiches possibles : aucune n'est sûre", async () => {
    await db.query(
      "INSERT INTO employes(id,prenom,nom,metier_principal_id,type_contrat,mobile) VALUES ($1,'Nina','Peintre',3,'CDI','06 11 11 11 11')",
      [u(210)],
    );
    await inscrire(NOUVEAU, "Nina", "Peintre", "0611111111", jetonDe("b"));
    expect((await propositions(NOUVEAU)).map((p: { sur: boolean }) => p.sur)).toEqual([
      false,
      false,
    ]);
    expect((await accepter(C_PEINT, NOUVEAU, E.nina)).ok).toBe(false);
  });
  it("une fiche Dispos fermée mais encore reliée ne bloque pas le lot : la RH la rouvre, pas un chef", async () => {
    await telephone(ANCIEN, "0699999999", jetonDe("a"), E.nina);
    await db.query(
      "UPDATE dispos_intervenants SET actif = false, jeton_hash = NULL WHERE id = $1",
      [ANCIEN],
    );
    await inscrire(NOUVEAU, "Nina", "Peintre", "0611111111", jetonDe("b"));
    await inscrire(SUR, "Yann", "Fictif", "0633333333", jetonDe("c"));
    const non = await accepter(C_PEINT, NOUVEAU, E.nina);
    expect(non.ok ? null : non.message).toMatch(/Nina Peintre : à relier par la RH/);
    const lot = await appel(RH, "SELECT heures_telephones_accepter($1::jsonb) result", [
      JSON.stringify([
        { intervenant_id: NOUVEAU, employe_id: E.nina },
        { intervenant_id: SUR, employe_id: E.yann },
      ]),
    ]);
    expect(lot).toEqual({ ok: true, r: { acceptes: 2 } });
    const rouverte = await db.query(
      "SELECT telephone, employe_id, actif FROM dispos_intervenants WHERE id = $1",
      [ANCIEN],
    );
    expect(rouverte.rows).toEqual([{ telephone: "0611111111", employe_id: E.nina, actif: true }]);
    expect(await accesDe(jetonDe("b"))).toBe("ouvert");
  });
});

describe("Régimes et démarrage", () => {
  const definir = "SELECT heures_regimes_definir($1::jsonb) result";
  const liste = () => [JSON.stringify([{ employe_id: E.ines, regime: "intermittent" }])];
  it("refusés à un chef", async () => {
    for (const [sql, args] of [
      [definir, liste()],
      ["SELECT heures_regimes_lire() result", []],
      ["SELECT heures_demarrage() result", []],
    ] as const)
      expect(await refus(C_PEINT, sql, [...args])).toMatch(/administrateurs et à la RH/);
    expect(await value<number>("SELECT count(*)::int result FROM heures_regimes")).toBe(0);
  });
  it("la RH range en une fois et lit ce qui reste", async () => {
    expect(await ok(RH, definir, liste())).toEqual({ ranges: 1 });
    expect(await ok(RH, "SELECT heures_demarrage() result")).toMatchObject({
      debut: "2027-01-01",
      regimes_intermittents: 1,
    });
  });
});

describe("Lecture par le connecteur", () => {
  const suivi = "SELECT mcp_heures_suivi($1,'2027-01-06') result";
  it("oublis de la semaine sans numéro ni matricule ; démarrage réservé ; rien d'autre", async () => {
    await telephone(ANCIEN, "0611111111", jetonDe("a"), E.nina);
    const r = await ok<any>(RH, suivi, ["oublis"]);
    expect(r).toMatchObject({ du: "2027-01-04", au: "2027-01-10", total: true });
    expect(r.personnes.map((p: Manquant) => p.employe_id)).toContain(E.nina);
    expect(JSON.stringify(r)).not.toMatch(/telephone|matricule|M-NINA|0[67]\d{8}/);
    expect(await ok<any>(RH, suivi, ["mes_oublis"])).toHaveProperty("manques");
    expect(await refus(C_PEINT, suivi, ["demarrage"])).toMatch(/administrateurs et à la RH/);
    expect(await refus(RH, suivi, ["mois"])).toMatch(/Vue inconnue/);
  });
});

describe("La RH se voit, le chef non", () => {
  it("la RH qui a une fiche figure dans ses manquants, signalée « moi » ; un chef jamais lui-même", async () => {
    const rh = (await manquants(RH)).personnes;
    expect(rh.find((p) => p.employe_id === E.rh)).toMatchObject({ moi: true });
    expect(rh.find((p) => p.employe_id === E.cPeint)).toMatchObject({ moi: false });
    const chef = (await manquants(C_PEINT)).personnes;
    expect(chef.map((p) => p.employe_id)).toContain(E.nina);
    expect(chef.map((p) => p.employe_id)).not.toContain(E.cPeint);
  });
});

type Proposition = { employe_id: string; sur: boolean; pourquoi: string };
const reconnu = async (qui: string, intervenant: string) =>
  (
    await ok<{ intervenant_id: string; propositions: Proposition[] }[]>(
      qui,
      "SELECT heures_telephones_reconnus() result",
    )
  ).find((x) => x.intervenant_id === intervenant)?.propositions;

describe("Reconnus : le téléphone du chef, et un numéro déjà accepté", () => {
  it("le téléphone du chef lui est proposé sans être « sûr » ; il l'est pour la RH", async () => {
    await db.query("UPDATE employes SET mobile='06 44 44 44 44' WHERE id=$1", [E.cPeint]);
    await db.query(
      "INSERT INTO dispos_intervenants(id,prenom,nom,telephone,jeton_hash) VALUES ($1,'Oscar','Couleur','0644444444',$2)",
      [SUR, hash(jetonDe("c"))],
    );
    expect(await reconnu(C_PEINT, SUR)).toEqual([
      expect.objectContaining({
        employe_id: E.cPeint,
        sur: false,
        pourquoi: "votre propre téléphone : un autre l'accepte",
      }),
    ]);
    expect(await reconnu(RH, SUR)).toEqual([
      expect.objectContaining({ employe_id: E.cPeint, sur: true }),
    ]);
  });
  it("un numéro déjà accepté puis redemandé est « sûr » pour un chef comme pour la RH", async () => {
    // Autre portable sur la fiche : la première fois, seule la RH peut accepter.
    await telephone(NOUVEAU, "0622222222", jetonDe("b"), null);
    expect((await reconnu(RH, NOUVEAU))?.[0]).toMatchObject({ sur: false });
    expect((await accepter(RH, NOUVEAU, E.nina)).ok).toBe(true);
    // La même fiche Dispos se réinscrit (navigateur vidé) : nouveau jeton, de nouveau à accepter.
    await db.query("UPDATE dispos_intervenants SET jeton_hash=$2 WHERE id=$1", [
      NOUVEAU,
      hash(jetonDe("d")),
    ]);
    for (const qui of [C_PEINT, RH])
      expect(await reconnu(qui, NOUVEAU)).toEqual([
        expect.objectContaining({
          employe_id: E.nina,
          sur: true,
          pourquoi: expect.stringMatching(/^même numéro, déjà accepté le \d\d\/\d\d$/),
        }),
      ]);
    expect((await accepter(C_PEINT, NOUVEAU, E.nina)).ok).toBe(true);
    expect(await accesDe(jetonDe("d"))).toBe("ouvert");
  });
});

describe("Retirer une ligne notée par erreur", () => {
  const JOUR = "2027-01-11";
  const enregistrer = (qui: string, geste: Record<string, unknown>) =>
    appel<any>(qui, "SELECT heures_equipe_enregistrer($1::jsonb) result", [
      JSON.stringify([geste]),
    ]);
  const message = async (qui: string, geste: Record<string, unknown>) => {
    const r = await enregistrer(qui, geste);
    return r.ok ? null : r.message;
  };
  const arreter = (qui: string) =>
    appel(qui, "SELECT heures_mois_arreter('2027-01-01', true) result");
  const ligne = { affaire_id: SIGNE, debut: "08:00", fin: "17:00", pause: 60 };
  const envoyer = () =>
    ok<any>("", "SELECT heures_public_envoyer($1,$2,$3::jsonb,true,null) result", [
      jetonDe("c"),
      JOUR,
      JSON.stringify([ligne]),
    ]);
  const idDe = (employe: string) =>
    value<string>(
      "SELECT id::text result FROM heures_saisies WHERE employe_id=$1 AND date=$2 AND retire_le IS NULL",
      [employe, JOUR],
    );
  const jourDeNina = async () =>
    (
      await ok<any>("", "SELECT heures_public_moi($1,$2) result", [jetonDe("c"), JOUR])
    ).semaine.jours.find((j: { jour: string }) => j.jour === JOUR);
  const repas = () =>
    value<boolean>(
      "SELECT repas_non_fourni result FROM heures_journees WHERE employe_id=$1 AND jour=$2",
      [E.nina, JOUR],
    );
  let id = "";
  beforeEach(async () => {
    await telephone(SUR, "0611111111", jetonDe("c"), null);
    expect((await accepter(C_PEINT, SUR, E.nina)).ok).toBe(true);
    await envoyer();
    id = await idDe(E.nina);
  });

  it("refusé sans raison, et à un autre chef", async () => {
    expect(await message(C_PEINT, { type: "retirer", id })).toMatch(
      /dire pourquoi ces heures sont retirées/,
    );
    expect(await message(C_BOIS, { type: "retirer", id, motif: "Erreur" })).toMatch(
      /cette journée est validée par Oscar Couleur/,
    );
    expect(
      await value<number>(
        "SELECT count(*)::int result FROM heures_saisies WHERE retire_le IS NOT NULL",
      ),
    ).toBe(0);
  });
  it("refusé sur ses propres heures", async () => {
    await ok(C_PEINT, "SELECT heures_moi_envoyer($1,$2::jsonb) result", [
      JOUR,
      JSON.stringify([ligne]),
    ]);
    expect(
      await message(C_PEINT, { type: "retirer", id: await idDe(E.cPeint), motif: "Erreur" }),
    ).toMatch(/cette journée est validée par/);
  });
  it("refusé quand le mois est arrêté", async () => {
    expect((await enregistrer(C_PEINT, { type: "valider", id })).ok).toBe(true);
    expect((await arreter(RH)).ok).toBe(true);
    expect(await message(RH, { type: "retirer", id, motif: "Erreur" })).toMatch(
      /Le mois de 01\/2027 est arrêté/,
    );
  });
  it("la ligne reste en base, le repas tombe, le mois s'arrête ensuite", async () => {
    expect(await repas()).toBe(true);
    const avant = await arreter(RH);
    expect(avant.ok ? null : avant.message).toMatch(/Il reste 1 ligne/);
    const r = await enregistrer(C_PEINT, { type: "retirer", id, motif: "Mauvais chantier" });
    expect(r.ok ? r.r : r.message).toMatchObject({ retirees: 1 });
    const { rows } = await db.query(
      "SELECT retire_le IS NOT NULL AS retiree, statut::text AS statut, heures_reelles::int AS heures FROM heures_saisies WHERE id=$1",
      [id],
    );
    expect(rows).toEqual([{ retiree: true, statut: "brouillon", heures: 0 }]);
    expect(await repas()).toBe(false);
    expect((await arreter(RH)).ok).toBe(true);
  });
  it("le repas reste s'il y a encore des heures ce jour-là", async () => {
    await ok(C_PEINT, "SELECT heures_equipe_enregistrer($1::jsonb) result", [
      JSON.stringify([
        {
          type: "saisir",
          employe_id: E.nina,
          jour: JOUR,
          code: "atelier",
          debut: "18:00",
          fin: "20:00",
          pause: 0,
        },
      ]),
    ]);
    expect((await enregistrer(C_PEINT, { type: "retirer", id, motif: "Doublon" })).ok).toBe(true);
    expect(await repas()).toBe(true);
  });
  it("la personne lit la raison, puis « suivi » se vide quand elle renvoie sa journée", async () => {
    // Les gestes d'un essai partagent la même heure : on recule le premier envoi avant le retrait.
    await db.exec("UPDATE heures_journees SET envoye_le = envoye_le - interval '1 hour'");
    expect((await jourDeNina()).suivi).toEqual([]);
    expect(
      (await enregistrer(C_PEINT, { type: "retirer", id, motif: "Mauvais chantier" })).ok,
    ).toBe(true);
    expect((await jourDeNina()).suivi).toEqual([
      {
        geste: "retirer",
        ou: "7014",
        effet: "8 h, retiré",
        motif: "Mauvais chantier",
        par: "Oscar Couleur",
      },
    ]);
    await envoyer();
    expect((await jourDeNina()).suivi).toEqual([]);
  });
});

type Lu = {
  lignes: { employe_id: string; jour?: string; code: string | null }[];
  personnes: {
    employe_id: string;
    lignes: { jour: string; code: string | null }[];
    jours: { jour: string; absence: string | null }[];
  }[];
};
type Retour = { phrases: string[] };
const gestes = (qui: string, geste: Record<string, unknown>) =>
  ok<Retour>(qui, "SELECT heures_equipe_enregistrer($1::jsonb) result", [JSON.stringify([geste])]);

describe("Le motif d'une absence reste à la RH et aux administrateurs", () => {
  const JOUR = "2027-01-11";
  // Les trois lectures de l'équipe : la journée, la semaine, la semaine à préparer.
  const lus = async (qui: string) => {
    const jour = await ok<Lu>(qui, "SELECT heures_equipe_jour($1) result", [JOUR]);
    const semaine = await ok<Lu>(qui, "SELECT heures_equipe_semaine($1) result", [JOUR]);
    const prochaine = await ok<Lu>(qui, "SELECT heures_equipe_prochaine($1) result", [JOUR]);
    return [
      jour.lignes.find((l) => l.employe_id === E.nina)?.code,
      semaine.personnes.find((p) => p.employe_id === E.nina)?.lignes.find((l) => l.jour === JOUR)
        ?.code,
      prochaine.personnes.find((p) => p.employe_id === E.nina)?.jours.find((j) => j.jour === JOUR)
        ?.absence,
    ];
  };
  beforeEach(async () => {
    await db.exec(
      "INSERT INTO role_capabilities(role,capability,granted) VALUES ('employe','dispos.view',true)",
    );
    await db.query(
      "INSERT INTO absences(employe_id,date_debut,date_fin,valide,type) VALUES ($1,$2,$2,true,'arret_maladie')",
      [E.nina, JOUR],
    );
  });
  it("pour un arrêt maladie : le chef lit « absent » dans les trois lectures, la RH le motif", async () => {
    expect(await lus(C_PEINT)).toEqual(["absent", "absent", "absent"]);
    expect(await lus(RH)).toEqual(["maladie", "maladie", "maladie"]);
  });
  it("la phrase du retrait dit « absence » au chef, et la donnée enregistrée ne change pas", async () => {
    const saisir = { type: "saisir", employe_id: E.nina, jour: JOUR, code: "maladie" };
    await gestes(C_PEINT, saisir);
    const id = await value<string>(
      "SELECT id::text result FROM heures_hors_chantier WHERE employe_id=$1 AND jour=$2",
      [E.nina, JOUR],
    );
    expect(await lus(C_PEINT)).toEqual(["absent", "absent", "absent"]);
    const retrait = { type: "retirer", id, motif: "Erreur" };
    const chef = await gestes(C_PEINT, retrait);
    expect(chef.phrases).toEqual(["Nina Peintre, 11/01, absence : retiré"]);
    expect(
      await value<string>("SELECT code result FROM heures_hors_chantier WHERE id=$1", [id]),
    ).toBe("maladie");
    await gestes(RH, saisir);
    const nouvelle = await value<string>(
      "SELECT id::text result FROM heures_hors_chantier WHERE employe_id=$1 AND jour=$2 AND retire_le IS NULL",
      [E.nina, JOUR],
    );
    const rh = await gestes(RH, { ...retrait, id: nouvelle });
    expect(rh.phrases).toEqual(["Nina Peintre, 11/01, arrêt maladie : retiré"]);
  });
});

describe("Retirer une ligne saisie par un administrateur", () => {
  const notifications = () =>
    value<number>("SELECT count(*)::int result FROM notifications WHERE user_id=$1", [C_BOIS]);
  it("ne crée aucune notification pour la personne, qui a un compte", async () => {
    await gestes(ADMIN, {
      type: "saisir",
      employe_id: E.cBois,
      jour: "2027-01-11",
      affaire_id: SIGNE,
      debut: "08:00",
      fin: "17:00",
      pause: 60,
    });
    const avant = await notifications();
    // La saisie, elle, a bien prévenu : le chemin des notifications est actif sur le banc.
    expect(avant).toBe(1);
    const id = await value<string>(
      "SELECT id::text result FROM heures_saisies WHERE employe_id=$1",
      [E.cBois],
    );
    await gestes(ADMIN, { type: "retirer", id, motif: "Mauvaise personne" });
    expect(await notifications()).toBe(avant);
  });
});

describe("Un numéro confirmé depuis « Tous les téléphones »", () => {
  it("puis réinscrit est « sûr » : déjà accepté", async () => {
    // Fiche déjà reliée mais autre portable : sans confirmation passée, rien n'est sûr.
    await telephone(NOUVEAU, "0622222222", jetonDe("b"), E.nina);
    expect((await reconnu(RH, NOUVEAU))?.[0]).toMatchObject({ sur: false });
    await ok(RH, "SELECT heures_telephones_decider($1::uuid[], true) result", [[NOUVEAU]]);
    await db.query("UPDATE dispos_intervenants SET jeton_hash=$2 WHERE id=$1", [
      NOUVEAU,
      hash(jetonDe("d")),
    ]);
    for (const qui of [C_PEINT, RH])
      expect(await reconnu(qui, NOUVEAU)).toEqual([
        expect.objectContaining({
          employe_id: E.nina,
          sur: true,
          pourquoi: expect.stringMatching(/^même numéro, déjà accepté le \d\d\/\d\d$/),
        }),
      ]);
  });
});

describe("Les absences posées dans « Absences » comptent pour la paie", () => {
  // Le 8 janvier 2027 est un vendredi, le 12 un mardi.
  const JOUR = "2027-01-11";
  const poser = (du: string, au: string, type = "conges", demi: string | null = null, ok = true) =>
    db.query(
      "INSERT INTO absences(employe_id,date_debut,date_fin,type,demi_journee,valide) VALUES ($1,$2,$3,$4,$5,$6)",
      [E.nina, du, au, type, demi, ok],
    );
  const noter = (jour: string, heures: number) =>
    db.query(
      "INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut) VALUES ($1,$2,$3,$4,'valide')",
      [E.nina, SIGNE, jour, heures],
    );
  const mois = async () => {
    const m = await ok<MoisHeures>(RH, "SELECT heures_mois_lire('2027-01-01') result");
    const p = m.personnes.find((x) => x.employe_id === E.nina);
    const bilan = p ? bilanMois(p, m.du, m.au) : null;
    return {
      lignes: (p?.lignes ?? []).map((l) => [l.jour, l.code, "posee" in l]),
      parts: (p?.lignes ?? []).filter((l) => l.posee).map((l) => [l.code, l.part]),
      conges: bilan?.conges ?? 0,
      maladie: bilan?.maladie ?? 0,
      jours: bilan?.jours ?? 0,
    };
  };
  const annee = async () => {
    const a = await ok<{
      personnes: {
        employe_id: string;
        absences: { jour: string; code: string; part: number }[];
      }[];
    }>(RH, "SELECT heures_annee_lire(2027) result");
    return a.personnes.find((p) => p.employe_id === E.nina)?.absences ?? [];
  };
  beforeEach(async () => {
    await db.query("INSERT INTO heures_regimes(employe_id,regime) VALUES ($1,'annualise')", [
      E.nina,
    ]);
  });

  it("un congé du vendredi au mardi fait 3 jours dans le mois, sans le week-end", async () => {
    await poser("2027-01-08", "2027-01-12");
    expect(await mois()).toMatchObject({
      conges: 3,
      lignes: [
        ["2027-01-08", "conge", true],
        ["2027-01-11", "conge", true],
        ["2027-01-12", "conge", true],
      ],
    });
  });
  it("un arrêt posé compte en jours de maladie dans le mois et dans l'année", async () => {
    await poser("2027-01-11", "2027-01-12", "arret_maladie");
    expect(await mois()).toMatchObject({ maladie: 2, conges: 0 });
    expect(await annee()).toEqual([
      { jour: "2027-01-11", code: "maladie", part: 1 },
      { jour: "2027-01-12", code: "maladie", part: 1 },
    ]);
  });
  it("posé et noté : compté une seule fois", async () => {
    await poser(JOUR, JOUR, "arret_maladie");
    await gestes(RH, { type: "saisir", employe_id: E.nina, jour: JOUR, code: "maladie" });
    expect(await mois()).toMatchObject({ maladie: 1, lignes: [[JOUR, "maladie", false]] });
    expect(await annee()).toEqual([{ jour: JOUR, code: "maladie", part: 1 }]);
  });
  it("des heures notées ce jour-là : le congé ne compte plus", async () => {
    await poser(JOUR, JOUR);
    await noter(JOUR, 7);
    expect(await mois()).toMatchObject({ conges: 0, jours: 1, lignes: [[JOUR, null, false]] });
    expect(await annee()).toEqual([]);
  });
  it("une demi-journée posée et des heures : les deux comptent", async () => {
    await poser(JOUR, JOUR, "conges", "AM");
    await noter(JOUR, 4);
    expect(await mois()).toMatchObject({ conges: 0.5, jours: 1 });
  });
  it.each(["atelier", "bureau", "ecole"])(
    "une demi-journée posée et l'autre moitié notée « %s » : 0,5",
    async (code) => {
      await poser(JOUR, JOUR, "conges", "AM");
      const saisir = { type: "saisir", employe_id: E.nina, jour: JOUR, code };
      await gestes(RH, { ...saisir, debut: "13:00", fin: "17:00", pause: 0 });
      expect(await mois()).toMatchObject({ conges: 0.5, jours: 1, parts: [["conge", 0.5]] });
      expect(await annee()).toEqual([{ jour: JOUR, code: "conge", part: 0.5 }]);
    },
  );
  it("une demi-journée d'arrêt sans heures : 0,5 dans le mois et dans l'année", async () => {
    await poser(JOUR, JOUR, "arret_maladie", "PM");
    expect(await mois()).toMatchObject({ maladie: 0.5, parts: [["maladie", 0.5]] });
    expect(await annee()).toEqual([{ jour: JOUR, code: "maladie", part: 0.5 }]);
  });
  it("matin en congé et après-midi en arrêt : 0,5 et 0,5 ; deux moitiés de congé : 1 jour", async () => {
    await poser(JOUR, JOUR, "conges", "AM");
    await poser(JOUR, JOUR, "arret_maladie", "PM");
    await poser("2027-01-12", "2027-01-12", "conges", "AM");
    await poser("2027-01-12", "2027-01-12", "conges", "PM");
    expect(await mois()).toMatchObject({ conges: 1.5, maladie: 0.5 });
    expect((await annee()).map((a) => `${a.jour} ${a.code} ${a.part}`).sort()).toEqual([
      "2027-01-11 conge 0.5",
      "2027-01-11 maladie 0.5",
      "2027-01-12 conge 0.5",
      "2027-01-12 conge 0.5",
    ]);
  });
  it("journée entière et demi-journées posées en double : la journée seule", async () => {
    await poser(JOUR, JOUR);
    await poser(JOUR, JOUR, "arret_maladie", "AM");
    await poser(JOUR, JOUR, "conges", "PM");
    expect(await mois()).toMatchObject({ conges: 1, maladie: 0, parts: [["conge", 1]] });
    expect(await annee()).toEqual([{ jour: JOUR, code: "conge", part: 1 }]);
  });
  it("une formation posée laisse le jour attendu, sans rien compter", async () => {
    await poser(JOUR, JOUR, "formation");
    expect(await joursDe(RH, E.nina)).toContain(JOUR);
    expect((await mois()).lignes).toEqual([]);
  });
  it("une absence non validée ne compte pour rien", async () => {
    await poser(JOUR, JOUR, "conges", null, false);
    expect((await mois()).lignes).toEqual([]);
    expect(await annee()).toEqual([]);
    expect(await joursDe(RH, E.nina)).toContain(JOUR);
  });
});

describe("Un téléphone refusé depuis", () => {
  it("accepté, refusé, puis réinscrit : plus « sûr »", async () => {
    await telephone(NOUVEAU, "0622222222", jetonDe("b"), null);
    expect((await accepter(RH, NOUVEAU, E.nina)).ok).toBe(true);
    await ok(RH, "SELECT heures_telephones_decider($1::uuid[], false) result", [[NOUVEAU]]);
    await db.query("UPDATE dispos_intervenants SET jeton_hash=$2 WHERE id=$1", [
      NOUVEAU,
      hash(jetonDe("d")),
    ]);
    for (const qui of [C_PEINT, RH])
      expect(await reconnu(qui, NOUVEAU)).toEqual([
        expect.objectContaining({ employe_id: E.nina, sur: false }),
      ]);
  });
});
