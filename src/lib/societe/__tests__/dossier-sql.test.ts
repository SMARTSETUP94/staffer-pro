// La proposition « Le dossier de la société » jouée telle quelle sur un PostgreSQL jetable, puis retirée.
// Société, personnes, chantiers et numéros inventés.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { monterBase } from "../../hors-ligne/__tests__/banc-chaine";
import { BANC_SOCIETE } from "./banc-societe";

const PROPOSITION = readFileSync("docs/propositions/dossier-societe-a-approuver.sql", "utf8");
const RETOUR = PROPOSITION.split("\n")
  .filter((l) => l.startsWith("--RETOUR"))
  .map((l) => l.slice("--RETOUR ".length))
  .join("\n");
const ETAT = `SELECT jsonb_build_object(
  'fonctions', (SELECT jsonb_object_agg(p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid)) || coalesce((SELECT string_agg(a::text, ',' ORDER BY a::text) FROM unnest(p.proacl) a), ''))
    FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'),
  'tables', (SELECT jsonb_agg(c.relname ORDER BY c.relname) FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','i','S')),
  'droits', (SELECT jsonb_agg(r::text ORDER BY r::text) FROM role_capabilities r),
  'capacites', (SELECT jsonb_agg(c::text ORDER BY c::text) FROM capabilities c)) result`;

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = u(1),
  COMPTABLE = u(2),
  RH = u(3),
  CHARGE = u(4),
  CHEF = u(5),
  AUTRE = u(6),
  SALARIE = u(7),
  TABLETTE = u(8),
  COUPE = u(9);
const C1 = u(100),
  C2 = u(101),
  CLIENT = u(110),
  FOURNISSEUR = u(120);

let db: PGlite;
let avant: unknown;
let jours: (n: number) => string;

async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  const row = rows[0];
  if (!row) throw new Error("Résultat absent");
  return row.result;
}
async function appel<T = any>(qui: string | "service" | null, sql: string, args: unknown[] = [], connecteur = false) {
  const role = qui === null ? "anon" : qui === "service" ? "service_role" : "authenticated";
  const sub = qui === null || qui === "service" ? "" : qui;
  const claims = { role, ...(sub ? { sub } : {}), ...(connecteur ? { client_id: "claude-fictif" } : {}) };
  await db.exec(
    `SELECT set_config('request.jwt.claim.sub','${sub}',false); SELECT set_config('request.jwt.claims','${JSON.stringify(claims)}',false); SAVEPOINT s; SET ROLE ${role}`,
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
async function ok<T = any>(qui: string | "service", sql: string, args: unknown[] = []): Promise<T> {
  const r = await appel<T>(qui, sql, args);
  if (!r.ok) throw new Error(r.message);
  return r.r;
}
const refus = async (qui: string | "service" | null, sql: string, args: unknown[] = [], connecteur = false) => {
  const r = await appel(qui, sql, args, connecteur);
  return r.ok ? null : r.message;
};
const admin = async (sql: string, args: unknown[] = []) => {
  await db.exec("RESET ROLE");
  return db.query(sql, args);
};
const nb = async (t: string, where = "true") => {
  await db.exec("RESET ROLE");
  return value<number>(`SELECT count(*)::int result FROM ${t} WHERE ${where}`);
};

const empreinte = (s: string) => createHash("sha256").update(s).digest("hex");
const fichier = (quoi: string, cle: string, nom: string, contenu = nom, ext = "pdf") => ({
  nom,
  mime: ext === "pdf" ? "application/pdf" : "image/jpeg",
  taille: 1200,
  empreinte: empreinte(contenu),
  chemin: `societe/${quoi}s/${cle}-${empreinte(contenu).slice(0, 16)}.${ext}`,
});
const deposer = (qui: string, quoi: string, x: Record<string, unknown>, f: unknown, controle = false) =>
  appel<any>("service", "SELECT societe_srv_deposer($1,$2,$3::jsonb,$4::jsonb,$5) result", [
    qui,
    quoi,
    JSON.stringify(x),
    f === null ? null : JSON.stringify(f),
    controle,
  ]);
async function papier(
  extra: Record<string, unknown> = {},
  nom = "kbis.pdf",
  qui = COMPTABLE,
  cle: string = randomUUID(),
) {
  const r = await deposer(
    qui,
    "papier",
    { cle, genre: "kbis", societe: "Société Fictive", ...extra },
    fichier("papier", cle, nom),
  );
  if (!r.ok) throw new Error(r.message);
  return r.r as { id: string; version: number; rejoue?: boolean };
}
const lire = (qui = COMPTABLE) => ok<any>(qui, "SELECT societe_lire() result");
const versionsDe = async () =>
  (await lire()).papiers.map((p: any) => p.versions[0].id) as string[];
const envoyer = (qui: string, cle: string, x: Record<string, unknown>) =>
  appel<any>(qui, "SELECT societe_envoyer($1,$2::jsonb) result", [cle, JSON.stringify(x)]);
const garantie = async (extra: Record<string, unknown> = {}, qui = COMPTABLE, cle: string = randomUUID()) =>
  deposer(
    qui,
    "garantie",
    {
      cle,
      genre: "retenue",
      affaire_id: C1,
      client_id: CLIENT,
      montant: "1234.5",
      le: jours(-30),
      motif: "Retenue de garantie 5 %, soit 1 234,50 €",
      a_rendre_le: jours(40),
      ...extra,
    },
    null,
  );
const sinistre = (extra: Record<string, unknown> = {}, qui = COMPTABLE, cle: string = randomUUID()) =>
  appel<any>(qui, "SELECT societe_sinistre_declarer($1,$2::jsonb) result", [
    cle,
    JSON.stringify({
      lieu_genre: "chantier",
      affaire_id: C1,
      survenu_le: jours(0),
      lieu: "Hall 3, stand B12",
      degats: "Comptoir fendu, vitre cassée",
      circonstances: "Choc d'un chariot pendant le montage",
      tiers: "Transporteur Imaginaire",
      ...extra,
    }),
  ]);
const notes = async (qui: string) => {
  await db.exec("RESET ROLE");
  return (await db.query<{ titre: string; message: string; lien: string }>(
    "SELECT titre, message, lien FROM notifications WHERE user_id = $1 ORDER BY titre",
    [qui],
  )).rows;
};

beforeAll(async () => {
  db = new PGlite({ extensions: { unaccent, pg_trgm } });
  await monterBase(db);
  await db.exec(BANC_SOCIETE);
  avant = await value(ETAT);
  await db.exec(PROPOSITION);
  const comptes: [string, string, string][] = [
    [ADMIN, "admin", "actif"],
    [COMPTABLE, "comptable", "actif"],
    [RH, "rh", "actif"],
    [CHARGE, "commercial", "actif"],
    [CHEF, "chef_chantier", "actif"],
    [AUTRE, "chef_chantier", "actif"],
    [SALARIE, "employe", "actif"],
    [TABLETTE, "ecran_atelier", "actif"],
    [TABLETTE, "admin", "actif"],
    [COUPE, "comptable", "desactive"],
  ];
  await db.exec(`
    INSERT INTO user_roles(user_id,role,status) VALUES ${comptes.map(([i, r, s]) => `('${i}','${r}','${s}')`).join(",")};
    INSERT INTO profiles(id,full_name) SELECT DISTINCT x::uuid, 'Compte fictif ' || right(x, 1) FROM unnest(ARRAY['${comptes.map(([i]) => i).join("','")}']) x ON CONFLICT DO NOTHING;
    INSERT INTO clients(id,nom,nom_normalise) VALUES ('${CLIENT}','Maison Inventée','maison inventee');
    INSERT INTO compta_fournisseurs(id,nom,cle) VALUES ('${FOURNISSEUR}','Atelier Imaginaire','atelierimaginaire');
    INSERT INTO affaires(id,numero,nom,client_id,phase,statut,chef_projet_id) VALUES
      ('${C1}','7201','Stand inventé','${CLIENT}','signe','en_cours','${CHEF}'),
      ('${C2}','7202','Vitrine inventée','${CLIENT}','signe','en_cours',NULL);
    INSERT INTO vehicules(nom,immatriculation,date_expiration_assurance,actif) VALUES ('Fourgon fictif','AA-000-AA',current_date + 10,true), ('Ancien fictif','BB-000-BB',NULL,false);`);
  const auj = await value<string>("SELECT heures_int_aujourdhui()::text result");
  jours = (n) => {
    const d = new Date(`${auj}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
}, 180_000);
beforeEach(async () => {
  await db.exec("BEGIN");
});
afterEach(async () => {
  await db.exec("ROLLBACK; RESET ROLE");
});
afterAll(async () => {
  await db.close();
});

describe("mise en place et droits", () => {
  it("huit tables fermées ; rien pour l'anonyme ; les fichiers pour le serveur seulement", async () => {
    const t = (await db.query<{ n: string; rls: boolean; a: boolean }>(
      `SELECT c.relname n, c.relrowsecurity rls, has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE') a
       FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND c.relname LIKE 'societe\\_%'`,
    )).rows;
    expect(t).toHaveLength(8);
    for (const x of t) expect([x.n, x.rls, x.a]).toEqual([x.n, true, false]);
    const f = (await db.query<{ n: string; anon: boolean; compte: boolean; srv: boolean }>(
      `SELECT p.proname n, has_function_privilege('anon',p.oid,'execute') anon, has_function_privilege('authenticated',p.oid,'execute') compte,
        has_function_privilege('service_role',p.oid,'execute') srv FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'societe\\_%'`,
    )).rows;
    for (const x of f) {
      expect([x.n, x.anon]).toEqual([x.n, false]);
      if (x.n.startsWith("societe_int_")) expect([x.n, x.compte, x.srv]).toEqual([x.n, false, false]);
      else if (x.n.startsWith("societe_srv_")) expect([x.n, x.compte, x.srv]).toEqual([x.n, false, true]);
      else expect([x.n, x.compte]).toEqual([x.n, true]);
    }
    expect(await refus(null, "SELECT societe_lire() result")).toMatch(/permission denied/);
    expect(await refus(null, "SELECT societe_documents_lire() result")).toMatch(/permission denied/);
    await expect(db.exec(PROPOSITION)).rejects.toThrow(/déjà appliquée/);
  });

  it("papiers : la comptable, la RH, la direction déposent ; chargés d'affaires et chefs de projet consultent", async () => {
    for (const qui of [COMPTABLE, RH, ADMIN])
      expect((await ok(qui, "SELECT societe_moi() result")).depose).toBe(true);
    for (const qui of [CHARGE, CHEF]) {
      const m = await ok(qui, "SELECT societe_moi() result");
      expect([m.papiers, m.depose]).toEqual([true, false]);
      const r = await deposer(qui, "papier", { cle: randomUUID(), genre: "kbis", societe: "X Y" }, null);
      expect(r.ok).toBe(false);
    }
    for (const qui of [AUTRE, SALARIE, TABLETTE, COUPE]) {
      expect((await ok(qui, "SELECT societe_moi() result")).papiers).toBe(false);
      expect(await refus(qui, "SELECT societe_lire() result")).toMatch(/Accès refusé/);
      expect(await refus(qui, "SELECT societe_documents_lire() result")).toMatch(/Accès refusé/);
    }
    const { id } = await papier();
    expect((await lire(CHEF)).papiers).toHaveLength(1);
    expect(await refus(CHEF, "SELECT societe_papier_retirer($1) result", [id])).toMatch(/Accès refusé/);
    expect(await refus(CHARGE, "SELECT societe_papier_modifier($1,'{}') result", [id])).toMatch(/Accès refusé/);
  });

  it("le connecteur lit les papiers et leurs dates, sans lien ni chemin, et rien d'autre", async () => {
    await papier({ valable_jusquau: jours(90) });
    const r = await appel<any>(RH, "SELECT societe_documents_lire() result", [], true);
    expect(r.ok && r.r.papiers[0]).toMatchObject({ type: "Kbis", etat: "bon", valable_jusquau: jours(90) });
    expect(JSON.stringify(r.ok && r.r)).not.toMatch(/societe\/|chemin|kbis\.pdf|[0-9a-f]{64}|"id"/);
    expect(r.ok && r.r.vehicules).toEqual([{ vehicule: "Fourgon fictif", assurance_jusquau: jours(10), etat: "bientot" }]);
    for (const s of [
      "SELECT societe_lire() result",
      "SELECT societe_garanties_lire() result",
      "SELECT societe_sinistres_lire() result",
      "SELECT societe_envoyer(gen_random_uuid(),'{}') result",
      "SELECT societe_papier_retirer(gen_random_uuid()) result",
      "SELECT societe_garantie_rendue(gen_random_uuid()) result",
    ])
      expect(await refus(ADMIN, s, [], true), s).toMatch(/Accès refusé/);
    expect((await appel<any>(ADMIN, "SELECT societe_moi() result", [], true))).toMatchObject({ r: { papiers: false } });
  });
});

describe("refus : jamais de RIB, d'IBAN, de mot de passe ni de pièce d'identité", () => {
  const IBAN = "FR76 3000 6000 0112 3456 7890 189";
  it.each([
    ["FR7630006000011234567890189.pdf", /IBAN/],
    ["attestation FR76-3000-6000-0112-3456-7890-189.pdf", /IBAN/],
    ["DE89 3704 0044 0532 0130 00.pdf", /IBAN/],
    ["RIB_societe.pdf", /RIB/],
    ["releve d'identite bancaire.pdf", /RIB/],
    ["30004 00800 00012345678 73.pdf", /RIB/],
    ["mot de passe impots.pdf", /mot de passe/],
    ["CNI gerant.pdf", /identité/],
    ["carte_d_identite.jpg", /identité/],
    ["Passeport gérant.pdf", /identité/],
    ["titre de sejour.pdf", /identité/],
  ])("dans un nom de fichier : %s", async (nom, attendu) => {
    const cle = randomUUID();
    const r = await deposer(COMPTABLE, "papier", { cle, genre: "kbis", societe: "Société Fictive" }, { nom }, true);
    expect(r.ok ? null : r.message).toMatch(attendu);
    expect(await nb("societe_papiers")).toBe(0);
  });
  it("dans un mot, un nom de société, un destinataire, un motif, un sinistre", async () => {
    const m = (x: Record<string, unknown>) =>
      deposer(COMPTABLE, "papier", { cle: randomUUID(), genre: "rc", societe: "Société Fictive", ...x }, { nom: "rc.pdf" }, true);
    for (const x of [{ mot: `à virer sur ${IBAN}` }, { societe: `S ${IBAN}` }, { intitule: "Mot de passe : azerty" }]) {
      const r = await m(x);
      expect(r.ok, JSON.stringify(x)).toBe(false);
    }
    await papier();
    const versions = await versionsDe();
    expect((await envoyer(CHARGE, randomUUID(), { destinataire: "Client", mot: IBAN, versions })).ok).toBe(false);
    expect((await envoyer(CHARGE, randomUUID(), { destinataire: `Client ${IBAN}`, versions })).ok).toBe(false);
    expect((await garantie({ motif: `Virement ${IBAN}` })).ok).toBe(false);
    expect((await sinistre({ circonstances: `Rembourser sur ${IBAN}` })).ok).toBe(false);
  });
  it("les numéros ordinaires passent : dates, SIRET, TVA, police d'assurance", async () => {
    for (const nom of [
      "attestation_2026-01-01_2026-12-31.pdf",
      "Kbis 732 829 320 00074.pdf",
      "TVA FR 44 732829320.pdf",
      "contrat 000123456789012345678901.pdf",
      "distribution Ribambelle.pdf",
    ]) {
      const r = await deposer(COMPTABLE, "papier", { cle: randomUUID(), genre: "autre", intitule: "Divers", societe: "Société Fictive" }, { nom }, true);
      expect(r.ok ? "" : r.message, nom).toBe("");
    }
  });
  it("la liste des salariés étrangers peut parler des titres de séjour", async () => {
    const r = await deposer(RH, "papier", { cle: randomUUID(), genre: "etrangers", societe: "Société Fictive", mot: "avec les titres de séjour à jour" }, { nom: "liste.pdf" }, true);
    expect(r.ok).toBe(true);
  });
  it("sa fiche se corrige aussi (la date, le mot), pas celle d'un autre papier avec ces mots", async () => {
    const r = await deposer(RH, "papier", { cle: randomUUID(), genre: "etrangers", societe: "Société Corrigée", mot: "titres de séjour à revoir" }, { nom: "liste.pdf" }, true);
    expect(r.ok).toBe(true);
    const un = await papier({ genre: "etrangers", societe: "Société Corrigée", mot: "titres de séjour à revoir" }, "liste.pdf");
    expect((await appel(RH, "SELECT societe_papier_modifier($1,$2) v", [un.id, { valable_jusquau: jours(90) }])).ok).toBe(true);
    expect((await appel(RH, "SELECT societe_papier_modifier($1,$2) v", [un.id, { mot: "cartes de séjour vérifiées" }])).ok).toBe(true);
    expect((await appel(RH, "SELECT societe_papier_modifier($1,$2) v", [un.id, { mot: "passeport de Lou joint" }])).ok).toBe(false);
    const autre = await papier({ genre: "autre", intitule: "Divers corrigé" }, "divers.pdf");
    const refuse = await appel(RH, "SELECT societe_papier_modifier($1,$2) v", [autre.id, { mot: "titres de séjour" }]);
    expect(refuse.ok ? null : refuse.message).toMatch(/identité/);
  });
  it("sinistre : rien sur la santé d'une personne", async () => {
    for (const x of [{ degats: "Un poseur blessé à la main" }, { circonstances: "Parti à l'hôpital" }, { tiers: "arrêt de travail du cariste" }]) {
      const r = await sinistre(x);
      expect(r.ok ? null : r.message, JSON.stringify(x)).toMatch(/préviens la RH/);
    }
    expect((await sinistre({ degats: "Porte fracturée, serrure abîmée" })).ok).toBe(true);
  });
});

describe("un fichier remplace l'ancien", () => {
  it("l'ancien reste dans l'historique ; le même envoi deux fois n'ajoute rien", async () => {
    const cle = randomUUID();
    const un = await papier({}, "kbis 2026.pdf");
    const x = { cle, papier_id: un.id, valable_jusquau: jours(100) };
    const f = fichier("papier", cle, "kbis 2027.pdf");
    expect((await deposer(COMPTABLE, "papier", x, f)).ok).toBe(true);
    const encore = await deposer(COMPTABLE, "papier", x, f);
    expect(encore.ok && encore.r).toMatchObject({ rejoue: true, version: 2 });
    const controle = await deposer(COMPTABLE, "papier", x, { nom: "kbis 2027.pdf" }, true);
    expect(controle.ok && controle.r.rejoue).toBe(true);
    const autre = await deposer(COMPTABLE, "papier", x, fichier("papier", cle, "kbis 2027.pdf", "autre contenu"));
    expect(autre.ok ? null : autre.message).toMatch(/ne correspond pas/);
    const p = (await lire()).papiers[0];
    expect(p.versions.map((v: any) => [v.numero, v.fichier])).toEqual([[2, "kbis 2027.pdf"], [1, "kbis 2026.pdf"]]);
    expect(await nb("societe_versions")).toBe(2);
  });
  it("un même papier ne s'ouvre pas deux fois ; le chemin doit être celui du fichier", async () => {
    await papier();
    const r = await deposer(RH, "papier", { cle: randomUUID(), genre: "kbis", societe: "société fictive" }, { nom: "x.pdf" }, true);
    expect(r.ok ? null : r.message).toMatch(/déjà au dossier/);
    const cle = randomUUID();
    const faux = await deposer(RH, "papier", { cle, genre: "rc", societe: "Société Fictive" }, { ...fichier("papier", cle, "a.pdf"), chemin: "compta/x.pdf" });
    expect(faux.ok).toBe(false);
  });
});

describe("préparer un envoi", () => {
  it("noms clairs, message à copier, trace ; rien ne part", async () => {
    await papier({ valable_jusquau: jours(-1) });
    await papier({ genre: "vigilance", valable_jusquau: jours(60) }, "urssaf.pdf");
    const versions = await versionsDe();
    const cle = randomUUID();
    const x = { destinataire: "Service achats, Maison Inventée", affaire_id: C1, mot: "Comme convenu.", versions };
    const r = await envoyer(CHARGE, cle, x);
    if (!r.ok) throw new Error(r.message);
    expect(r.r.fichiers.map((f: any) => f.nom).sort()).toEqual([
      expect.stringMatching(/^Attestation de vigilance - Société Fictive - jusqu'au \d\d-\d\d-\d{4}\.pdf$/),
      expect.stringMatching(/^Kbis - Société Fictive - jusqu'au \d\d-\d\d-\d{4}\.pdf$/),
    ]);
    expect(r.r.message).toContain("pour le chantier 7201 Stand inventé");
    expect(r.r.message).toContain("Comme convenu.");
    const t = (await lire()).envois[0];
    expect(t).toMatchObject({ destinataire: x.destinataire, chantier: "7201 Stand inventé" });
    expect(t.pieces.map((p: any) => [p.numero, p.perime]).sort()).toEqual([[1, false], [1, true]]);
    const encore = await envoyer(CHARGE, cle, x);
    expect(encore.ok && encore.r).toMatchObject({ rejoue: true, id: r.r.id });
    const change = await envoyer(CHARGE, cle, { ...x, destinataire: "Quelqu'un d'autre" });
    expect(change.ok ? null : change.message).toMatch(/ne correspond pas/);
    expect(await nb("societe_envois")).toBe(1);
  });
  it("un fichier remplacé entre-temps : refusé, rien de noté ; l'ancien envoi garde sa version", async () => {
    const { id } = await papier();
    const versions = await versionsDe();
    const premier = await envoyer(CHEF, randomUUID(), { destinataire: "Organisateur", versions });
    expect(premier.ok).toBe(true);
    const cle = randomUUID();
    expect((await deposer(RH, "papier", { cle, papier_id: id }, fichier("papier", cle, "neuf.pdf"))).ok).toBe(true);
    const r = await envoyer(CHEF, randomUUID(), { destinataire: "Organisateur", versions });
    expect(r.ok ? null : r.message).toMatch(/remplacé/);
    expect(await nb("societe_envois")).toBe(1);
    expect((await lire()).envois[0].pieces[0].numero).toBe(1);
    // L'ancienne version se télécharge toujours.
    const f = await ok("service", "SELECT societe_srv_fichier($1,'papier',$2) result", [CHEF, versions[0]]);
    expect(f.nom).toBe("kbis.pdf");
  });
  it("les fichiers ne sortent que vers le serveur, et selon le droit", async () => {
    await papier();
    const [v] = await versionsDe();
    expect(await refus(COMPTABLE, "SELECT societe_srv_fichier($1,'papier',$2) result", [COMPTABLE, v])).toMatch(/permission denied/);
    for (const qui of [AUTRE, SALARIE, TABLETTE, COUPE])
      expect(await ok("service", "SELECT societe_srv_fichier($1,'papier',$2) result", [qui, v])).toBeNull();
    expect((await ok("service", "SELECT societe_srv_fichier($1,'papier',$2) result", [CHARGE, v])).chemin).toMatch(/^societe\/papiers\//);
  });
});

describe("dates et alertes", () => {
  it.each([
    ["sans date", null, "sans_date"],
    ["hier", -1, "perime"],
    ["aujourd'hui", 0, "bientot"],
    ["dans 20 jours", 20, "bientot"],
    ["dans 40 jours", 40, "bon"],
  ])("%s → %s", async (_n, j, etat) => {
    await papier({ valable_jusquau: j === null ? "" : jours(j as number) });
    expect((await lire()).papiers[0].versions[0].etat).toBe(etat);
  });
  it("une seule notification par échéance, à la personne qui s'en occupe, aucun mail", async () => {
    const { id } = await papier({ valable_jusquau: jours(5), responsable: RH });
    await ok("service", "SELECT societe_srv_deposer($1,'papier',$2::jsonb,$3::jsonb,true) result", [COMPTABLE, JSON.stringify({ cle: randomUUID(), genre: "rc", societe: "Société Fictive" }), '{"nom":"a.pdf"}']);
    expect(await admin("SELECT societe_int_alerter() n")).toMatchObject({ rows: [{ n: 0 }] });
    let n = await notes(RH);
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ titre: "À renouveler dans un mois : Kbis", lien: "/compta?vue=dossier" });
    // La veille : périmé, une nouvelle échéance, une fois.
    await admin("UPDATE societe_versions SET valable_jusquau = $1", [jours(-1)]);
    await admin("SELECT societe_int_alerter()");
    await admin("SELECT societe_int_alerter()");
    n = await notes(RH);
    expect(n.map((x) => x.titre).sort()).toEqual(["Périmé : Kbis", "À renouveler dans un mois : Kbis"].sort());
    // Une date corrigée : sa propre alerte, une fois.
    await ok(RH, "SELECT societe_papier_modifier($1,$2::jsonb) result", [id, JSON.stringify({ valable_jusquau: jours(3) })]);
    await ok(RH, "SELECT societe_papier_modifier($1,$2::jsonb) result", [id, JSON.stringify({ mot: "relancé" })]);
    expect(await notes(RH)).toHaveLength(3);
    // La tâche du jour ne s'appelle pas depuis un compte.
    expect(await refus(ADMIN, "SELECT societe_int_alerter() result")).toMatch(/permission denied/);
  });
  it("responsable coupé ou absent : la comptable est prévenue", async () => {
    await papier({ valable_jusquau: jours(5), responsable: RH });
    await admin("DELETE FROM notifications");
    await admin("DELETE FROM societe_alertes");
    await admin("UPDATE societe_papiers SET responsable = NULL");
    await admin("SELECT societe_int_alerter()");
    expect(await notes(COMPTABLE)).toHaveLength(1);
    expect(await notes(COUPE)).toHaveLength(0);
  });
});

describe("garanties", () => {
  it("montants pour la comptable et la direction ; le chef de projet lit les siens, sans montant", async () => {
    expect((await garantie()).ok).toBe(true);
    expect((await garantie({ affaire_id: C2, client_id: null, fournisseur_id: FOURNISSEUR, genre: "caution_donnee", motif: "Caution du local" }, ADMIN)).ok).toBe(true);
    const c = await ok(COMPTABLE, "SELECT societe_garanties_lire() result");
    expect(c.tout).toBe(true);
    expect(c.rows.map((g: any) => g.montant)).toEqual([1234.5, 1234.5]);
    const chef = await ok(CHEF, "SELECT societe_garanties_lire() result");
    expect(chef.rows).toHaveLength(1);
    expect(chef.rows[0]).not.toHaveProperty("montant");
    expect(chef.rows[0]).not.toHaveProperty("fichier");
    // Le motif est un texte libre : il ne part pas du tout vers un chef de projet.
    expect(chef.rows[0].motif).toBeNull();
    expect(JSON.stringify(chef)).not.toMatch(/234|Retenue de garantie/);
    expect(chef.fournisseurs).toEqual([]);
    for (const qui of [RH, CHARGE, AUTRE, SALARIE, TABLETTE])
      expect(await refus(qui, "SELECT societe_garanties_lire() result"), qui).toMatch(/Accès refusé/);
    for (const qui of [CHEF, RH, CHARGE]) expect((await garantie({}, qui)).ok).toBe(false);
    expect(await refus(CHEF, "SELECT societe_garantie_rendue($1) result", [c.rows[0].id])).toMatch(/Accès refusé/);
  });
  it("un client ou un fournisseur, un montant, des dates dans l'ordre ; le même envoi une fois", async () => {
    for (const x of [{ client_id: null }, { fournisseur_id: FOURNISSEUR }, { montant: "0" }, { montant: "" }, { a_rendre_le: jours(-60) }, { motif: "" }])
      expect((await garantie(x)).ok, JSON.stringify(x)).toBe(false);
    const cle = randomUUID();
    await garantie({}, COMPTABLE, cle);
    const encore = await garantie({}, COMPTABLE, cle);
    expect(encore.ok && encore.r.rejoue).toBe(true);
    expect(await nb("societe_garanties")).toBe(1);
  });
  it("alerte quinze jours avant, une fois ; plus rien une fois rendue", async () => {
    await garantie({ a_rendre_le: jours(16) });
    expect(await notes(COMPTABLE)).toHaveLength(0);
    await admin("UPDATE societe_garanties SET a_rendre_le = $1", [jours(15)]);
    await admin("SELECT societe_int_alerter()");
    await admin("SELECT societe_int_alerter()");
    const n = await notes(COMPTABLE);
    expect(n).toHaveLength(1);
    expect(n[0]!.message + n[0]!.titre).not.toMatch(/€|1234/);
    expect(n[0]!.lien).toBe("/compta?vue=garanties");
    const g = (await ok(COMPTABLE, "SELECT societe_garanties_lire($1) result", [C1])).rows[0];
    await ok(COMPTABLE, "SELECT societe_garantie_rendue($1,$2) result", [g.id, jours(0)]);
    await admin("UPDATE societe_garanties SET a_rendre_le = $1", [jours(10)]);
    await admin("SELECT societe_int_alerter()");
    expect(await notes(COMPTABLE)).toHaveLength(1);
  });
});

describe("sinistres", () => {
  it.each([
    ["Montant estimé : 800 HT", "Montant estimé : …"],
    ["Retenue de 1234.50 à prévoir", "Retenue de … à prévoir"],
    ["Devis 1 234,50€ et 900EUR, soit 2k", "Devis … et …, soit …"],
    ["Environ 800, franchise EUR 150", "Environ …, franchise …"],
    ["Stand B12 à 14h30, 3 chaises", "Stand B12 à 14h30, … chaises"],
  ])("un chef de projet ne lit aucun montant : %s", async (degats, vu) => {
    await sinistre({ degats, circonstances: degats, tiers: degats });
    const [s] = (await ok(CHEF, "SELECT societe_sinistres_lire() result")).rows;
    expect([s.degats, s.circonstances, s.tiers]).toEqual([vu, vu, vu]);
    expect((await ok(ADMIN, "SELECT societe_sinistres_lire() result")).rows[0].degats).toBe(degats);
  });
  it("la comptable et la direction déclarent ; le chef de projet lit les siens ; une fois par envoi", async () => {
    const cle = randomUUID();
    const a = await sinistre({ degats: "Vitre cassée, 800 € environ" }, ADMIN, cle);
    const b = await sinistre({ degats: "Vitre cassée, 800 € environ" }, ADMIN, cle);
    expect(a.ok && b.ok && b.r).toMatchObject({ rejoue: true });
    await sinistre({ lieu_genre: "stockage", affaire_id: null });
    expect((await ok(COMPTABLE, "SELECT societe_sinistres_lire() result")).rows).toHaveLength(2);
    const chef = await ok(CHEF, "SELECT societe_sinistres_lire() result");
    expect(chef.rows.map((s: any) => s.degats)).toEqual(["Vitre cassée, … environ"]);
    expect(chef.chantiers).toEqual([]);
    for (const qui of [CHEF, RH, CHARGE]) expect((await sinistre({}, qui)).ok).toBe(false);
    for (const x of [{ affaire_id: null }, { survenu_le: jours(2) }, { lieu: "" }])
      expect((await sinistre(x)).ok, JSON.stringify(x)).toBe(false);
  });
  it("les photos : déposées ici, ou reprises de « Reçu du chantier » quand il existe", async () => {
    const s = await sinistre();
    const id = s.ok ? s.r.id : "";
    expect(await ok(COMPTABLE, "SELECT societe_photos_chantier($1) result", [C1])).toEqual([]);
    expect(await refus(COMPTABLE, "SELECT societe_sinistre_reprendre($1,ARRAY[gen_random_uuid()]) result", [id])).toMatch(/Pas de photos/);
    const cle = randomUUID();
    const f = fichier("photo", cle, "vitre.jpg", "vitre", "jpg");
    expect((await deposer(COMPTABLE, "photo", { cle, sinistre_id: id }, f)).ok).toBe(true);
    const encore = await deposer(COMPTABLE, "photo", { cle, sinistre_id: id }, f);
    expect(encore.ok && encore.r.rejoue).toBe(true);
    const pdf = randomUUID();
    expect((await deposer(COMPTABLE, "photo", { cle: pdf, sinistre_id: id }, fichier("photo", pdf, "a.pdf"))).ok).toBe(false);
    await db.exec("RESET ROLE");
    await db.exec(`CREATE TABLE public.chantier_envois(id uuid PRIMARY KEY, affaire_id uuid, fichier text, auteur text, pris_le timestamptz, texte text);
      INSERT INTO public.chantier_envois VALUES ('${u(300)}','${C1}','chantier-envois/${C1}/a.jpg','Mila Fictive',now(),'vitre'),
        ('${u(301)}','${C2}','chantier-envois/${C2}/b.jpg','Théo Fictif',now(),NULL);`);
    expect(await ok(COMPTABLE, "SELECT societe_photos_chantier($1) result", [C1])).toHaveLength(1);
    const r = await ok(COMPTABLE, "SELECT societe_sinistre_reprendre($1,ARRAY[$2,$3]::uuid[]) result", [id, u(300), u(301)]);
    expect(r.ajoutees).toBe(1);
    expect((await ok(COMPTABLE, "SELECT societe_sinistre_reprendre($1,ARRAY[$2]::uuid[]) result", [id, u(300)])).ajoutees).toBe(0);
    const photos = (await ok(CHEF, "SELECT societe_sinistres_lire() result")).rows[0].photos;
    expect(photos).toHaveLength(2);
    // Le nom d'un fichier déposé peut dire un montant : un chef de projet lit « Photo ».
    expect(photos.map((p: any) => p.nom).sort()).toEqual(["Photo", expect.stringMatching(/^Photo du chantier, Mila Fictive/)]);
    const deposee = photos.find((p: any) => !p.envoi_id);
    expect((await ok("service", "SELECT societe_srv_fichier($1,'photo',$2) result", [CHEF, deposee.id])).nom).toBe("photo");
    expect((await ok("service", "SELECT societe_srv_fichier($1,'photo',$2) result", [ADMIN, deposee.id])).nom).toBe("vitre.jpg");
    const chantier = photos.find((p: any) => p.envoi_id);
    expect((await ok("service", "SELECT societe_srv_fichier($1,'photo',$2) result", [CHEF, chantier.id])).bucket).toBe("affaires-photos");
    expect(await ok("service", "SELECT societe_srv_fichier($1,'photo',$2) result", [AUTRE, chantier.id])).toBeNull();
    expect(await ok("service", "SELECT societe_srv_fichier($1,'garantie',$2) result", [CHEF, chantier.id])).toBeNull();
  });
});

describe("retour en arrière", () => {
  it("les lignes --RETOUR rendent la base à l'identique", async () => {
    await papier({ valable_jusquau: jours(1) });
    await garantie();
    await sinistre();
    await db.exec("DELETE FROM notifications");
    await db.exec(RETOUR);
    expect(await value(ETAT)).toEqual(avant);
  });
});
