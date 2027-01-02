// La proposition « Hors ligne 2 » jouée telle quelle (après « Hors ligne 1 ») sur un PostgreSQL jetable, puis retirée.
// Données inventées ; la base disparaît à la fin.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import {
  ADMIN,
  affecter,
  ARCHIVE,
  BE,
  deposer,
  E,
  ETAPE_MONTAGE,
  JETON,
  JETON_INCONNU,
  JETON_KARIM,
  JETON_REFUSE,
  JETON_YANN,
  LOGIS,
  monterChantier,
  NINA,
  PLATEAU,
  plusJours,
  PROJET,
  PROPOSITION_2,
  semer,
  TECH,
  u,
  VITRINE,
} from "./banc-chantier";

const RETOUR = PROPOSITION_2.split("\n")
  .filter((l) => l.startsWith("--RETOUR"))
  .map((l) => l.slice("--RETOUR ".length))
  .join("\n");
const FONCTIONS = `SELECT jsonb_object_agg(p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid)) || coalesce((SELECT string_agg(a::text, ',' ORDER BY a::text) FROM unnest(p.proacl) a), '')) result
  FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'`;
const TABLES = `SELECT jsonb_agg(c.relname ORDER BY c.relname) result FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='r'`;
const DECLENCHEURS = `SELECT jsonb_agg(tgname ORDER BY tgname) result FROM pg_trigger WHERE NOT tgisinternal`;

let db: PGlite;
let jour: string;
let avant: { fonctions: unknown; tables: unknown; declencheurs: unknown };

async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  return rows[0]!.result;
}
type Qui = string | { service: true };
async function appel<T = any>(qui: Qui, sql: string, args: unknown[] = [], client?: string) {
  const role = typeof qui === "object" ? "service_role" : qui ? "authenticated" : "anon";
  const sub = typeof qui === "string" ? qui : "";
  const claims = { role, ...(sub ? { sub } : {}), ...(client ? { client_id: client } : {}) };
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
async function ok<T = any>(qui: Qui, sql: string, args: unknown[] = []): Promise<T> {
  const r = await appel<T>(qui, sql, args);
  if (!r.ok) throw new Error(r.message);
  return r.r;
}
const S = { service: true } as const;
const telephone = (jeton: string, affaire = PLATEAU) =>
  ok("", "SELECT chantier_public_lire($1,$2) result", [jeton, affaire]);
const compte = (qui: string, affaire = PLATEAU) =>
  ok(qui, "SELECT chantier_lire($1) result", [affaire]);
const allumer = (qui: string, doc: string, sansPrix = false) =>
  appel(qui, "SELECT chantier_document_allumer($1,$2) result", [doc, sansPrix]);
const documents = async (jeton = JETON) =>
  ((await telephone(jeton)).documents ?? []).map((d: { id: string }) => d.id);
const fichier = (
  jeton: string | null,
  qui: string | null,
  doc: string | null,
  envoi: string | null = null,
) => ok(S, "SELECT chantier_srv_fichier($1,$2,$3,$4) result", [jeton, qui, doc, envoi]);
const envoi = (e: Record<string, unknown>) =>
  JSON.stringify({
    cle: randomUUID(),
    affaire_id: PLATEAU,
    pris_le: new Date().toISOString(),
    ...e,
  });
const envoyer = (
  jeton: string | null,
  qui: string | null,
  contenu: string,
  fichierChemin: string | null = null,
  controle = false,
) =>
  ok(S, "SELECT chantier_srv_envoi($1,$2,$3::jsonb,$4,$5,$6) result", [
    jeton,
    qui,
    contenu,
    fichierChemin,
    fichierChemin ? 1234 : null,
    controle,
  ]);
const empreinte = "0123456789abcdef".repeat(4);
const photoDe = async (cle: string, affaire = PLATEAU) => {
  const chemin = `chantier-envois/${affaire}/${cle}-${empreinte.slice(0, 16)}.jpg`;
  await db.exec(
    `INSERT INTO storage.objects(bucket_id,name) VALUES ('affaires-photos','${chemin}')`,
  );
  return chemin;
};
const nb = async (t: string, where = "true") =>
  value<number>(`SELECT count(*)::int result FROM ${t} WHERE ${where}`);

beforeAll(async () => {
  db = new PGlite({ extensions: { unaccent, pg_trgm } });
  await monterChantier(db, { sansSql2: true });
  avant = {
    fonctions: await value(FONCTIONS),
    tables: await value(TABLES),
    declencheurs: await value(DECLENCHEURS),
  };
  await db.exec(PROPOSITION_2);
  jour = await semer(db);
}, 240_000);
afterAll(async () => {
  await db?.close();
});
beforeEach(() => db.exec("BEGIN"));
afterEach(() => db.exec("ROLLBACK"));

describe("ce qui est visible sur le chantier", () => {
  it("rien n'est visible tant que personne ne l'a décidé, même un plan déjà là", async () => {
    await deposer(db, u(500), PLATEAU, "plan");
    expect(await documents()).toEqual([]);
    expect(await fichier(JETON, null, u(500))).toBeNull();
  });

  it("chaque catégorie : devis et offre fournisseur jamais, les autres oui ; sans catégorie seulement avec la réponse", async () => {
    const categories = [
      "brief",
      "plan",
      "visuel",
      "reperage",
      "autre",
      "moodboard",
      "esquisse_commerciale",
      "logistique",
      "avant_montage",
      "incident",
    ];
    for (const [i, c] of categories.entries()) {
      await deposer(db, u(510 + i), PLATEAU, c);
      expect((await allumer(PROJET, u(510 + i))).ok, c).toBe(true);
    }
    for (const [i, c] of ["devis_setup", "offre_fournisseur"].entries()) {
      await deposer(db, u(530 + i), PLATEAU, c);
      const r = await allumer(ADMIN, u(530 + i), true);
      expect(r).toMatchObject({ ok: false });
      expect((r as { message: string }).message).toMatch(/jamais sur le chantier/);
    }
    await deposer(db, u(540), PLATEAU, null);
    expect((await allumer(BE, u(540))) as { message: string }).toMatchObject({
      message: expect.stringMatching(/aucun prix/),
    });
    expect((await allumer(BE, u(540), true)).ok).toBe(true);
    const vus = await documents();
    expect(vus).toHaveLength(categories.length + 1);
    expect(vus).not.toContain(u(530));
    expect(vus).not.toContain(u(531));
  });

  it("la base refuse aussi une écriture directe, et s'éteint quand le document change, quel que soit le chemin", async () => {
    await deposer(db, u(500), PLATEAU, "devis_setup");
    await expect(
      db.exec(
        `INSERT INTO chantier_documents_visibles(document_id,allume_par,sans_prix,fichier) VALUES ('${u(500)}','${ADMIN}',true,chantier_int_fichier('${PLATEAU}/${u(500)}.pdf'))`,
      ),
    ).rejects.toThrow(/jamais/);
    await db.exec("ROLLBACK; BEGIN");
    for (const [i, changement] of [
      "categorie = 'devis_setup'",
      "categorie = 'offre_fournisseur'",
      "deleted_at = now()",
      "storage_path = 'autre/chemin.pdf'",
      "taille_bytes = 2000",
      "categorie = NULL",
    ].entries()) {
      const id = u(550 + i);
      await deposer(db, id, PLATEAU, "plan");
      expect((await allumer(ADMIN, id)).ok).toBe(true);
      await db.exec(`UPDATE affaire_documents SET ${changement} WHERE id = '${id}'`);
      expect(await nb("chantier_documents_visibles", `document_id='${id}'`), changement).toBe(0);
    }
  });

  it("une page tirée d'un devis ne s'allume pas, et s'éteint quand le PDF d'origine devient un devis", async () => {
    await deposer(db, u(500), PLATEAU, "brief");
    await deposer(db, u(501), PLATEAU, null);
    await db.exec(
      `UPDATE affaire_documents SET document_parent_id = '${u(500)}' WHERE id = '${u(501)}'`,
    );
    expect((await allumer(ADMIN, u(501), true)).ok).toBe(true);
    await db.exec(`UPDATE affaire_documents SET categorie = 'devis_setup' WHERE id = '${u(500)}'`);
    expect(await documents()).toEqual([]);
    expect((await allumer(ADMIN, u(501), true)).ok).toBe(false);
  });

  it("le fichier remplacé au même endroit n'est plus montré", async () => {
    const chemin = await deposer(db, u(500), PLATEAU, "plan");
    await allumer(ADMIN, u(500));
    expect(await documents()).toEqual([u(500)]);
    await db.exec(
      `UPDATE storage.objects SET version = '2', metadata = '{"eTag":"v2","size":1000}' WHERE name = '${chemin}'`,
    );
    expect(await documents()).toEqual([]);
    expect(await fichier(JETON, null, u(500))).toBeNull();
  });

  it("un HEIC demande son JPEG, rangé par le serveur ; le JPEG est ce qui se lit", async () => {
    await deposer(db, u(500), PLATEAU, "plan", { nom: "photo.HEIC", mime: "image/heic" });
    expect((await allumer(ADMIN, u(500))) as { message: string }).toMatchObject({
      message: expect.stringMatching(/JPEG/),
    });
    expect(
      await ok(S, "SELECT chantier_srv_document_allumer($1,$2,false,NULL,NULL) result", [
        PROJET,
        u(500),
      ]),
    ).toEqual({ controle: true });
    expect(
      await ok(S, "SELECT chantier_srv_document_allumer($1,$2,false,NULL,NULL) result", [
        TECH,
        u(500),
      ]),
    ).toBeNull();
    const jpeg = `chantier-visibles/${u(500)}/a.jpg`;
    const refus = await appel(S, "SELECT chantier_srv_document_allumer($1,$2,false,$3,10) result", [
      PROJET,
      u(500),
      "ailleurs/a.jpg",
    ]);
    expect(refus.ok).toBe(false);
    await db.exec(
      `INSERT INTO storage.objects(bucket_id,name) VALUES ('affaires-photos','${jpeg}')`,
    );
    await ok(S, "SELECT chantier_srv_document_allumer($1,$2,false,$3,10) result", [
      PROJET,
      u(500),
      jpeg,
    ]);
    expect(await fichier(JETON, null, u(500))).toEqual({
      chemin: jpeg,
      mime: "image/jpeg",
      nom: "photo.HEIC",
    });
  });

  it("le chef de projet, le bureau d'études et les administrateurs allument ; les autres non ; le nom et la date restent", async () => {
    await deposer(db, u(500), PLATEAU, "plan");
    for (const qui of [LOGIS, TECH, NINA]) expect((await allumer(qui, u(500))).ok, qui).toBe(false);
    await db.exec(
      `DELETE FROM affaire_roles WHERE affaire_id='${PLATEAU}'; UPDATE affaires SET chef_projet_id = NULL WHERE id='${PLATEAU}'`,
    );
    expect((await allumer(PROJET, u(500))).ok).toBe(false);
    await db.exec(
      `INSERT INTO affaire_roles(affaire_id,role,employe_id) VALUES ('${PLATEAU}','responsable_projet','${E.projet}')`,
    );
    expect((await allumer(PROJET, u(500))).ok).toBe(true);
    const lu = await ok(ADMIN, "SELECT chantier_documents_lire($1) result", [PLATEAU]);
    expect(lu.visibles[u(500)]).toMatchObject({ par: "Paul Projet" });
    expect(lu.peut).toBe(true);
    // Qui lit l'affaire voit la mention, sans pouvoir allumer ; qui ne la lit pas ne voit rien.
    expect(await ok(LOGIS, "SELECT chantier_documents_lire($1) result", [PLATEAU])).toMatchObject({
      peut: false,
    });
    expect(await ok(TECH, "SELECT chantier_documents_lire($1) result", [PLATEAU])).toBeNull();
    await ok(BE, "SELECT chantier_document_eteindre($1) result", [u(500)]);
    expect(await documents()).toEqual([]);
  });
});

describe("qui voit quoi", () => {
  beforeEach(async () => {
    await deposer(db, u(500), PLATEAU, "plan");
    await allumer(ADMIN, u(500));
  });

  it("affectée : le chantier, sans prix, sans portable de collègue, sans note interne, avec le contact sur place", async () => {
    const page = await telephone(JETON);
    expect(page).toMatchObject({
      acces: "ouvert",
      adresse: "12 rue Inventée, Paris",
      acces_site: "Quai B · code 4521",
      tenue: "Tenue noire",
      contact: { nom: "Rose Imaginée", tel: "0612345678" },
    });
    expect(page.etapes).toHaveLength(1);
    expect(page.etapes[0]).toMatchObject({
      id: ETAPE_MONTAGE,
      consigne: "Entrer par le quai",
      debut: "08:00",
    });
    expect(page.etapes[0].peut_valider).toBeUndefined();
    const texte = JSON.stringify(page);
    for (const interdit of [
      "NOTE INTERNE",
      "06000000",
      "taux",
      "montant",
      "prix",
      "heures_vendues",
      "storage",
      "chemin",
    ])
      expect(texte).not.toContain(interdit);
    expect(texte).not.toContain(`${PLATEAU}/`);
  });

  it("non affectée, autre chantier, téléphone refusé, jeton inconnu, fiche inactive : rien, pas même un nom", async () => {
    for (const [jeton, affaire] of [
      [JETON_KARIM, PLATEAU],
      [JETON, VITRINE],
      [JETON_REFUSE, PLATEAU],
      [JETON_INCONNU, PLATEAU],
    ] as const)
      expect(await telephone(jeton, affaire)).toEqual({ acces: "non" });
    await db.exec(`UPDATE employes SET actif = false WHERE id = '${E.yann}'`);
    expect(await telephone(JETON_YANN)).toEqual({ acces: "non" });
    expect(await ok("", "SELECT chantier_public_lire(NULL,$1) result", [PLATEAU])).toEqual({
      acces: "non",
    });
  });

  it("l'avant-veille rien, la veille et le dernier soir oui, le lendemain rien ; retirée du planning : rien tout de suite", async () => {
    const quand = async (decalages: number[]) => {
      await db.exec(`DELETE FROM assignations WHERE employe_id='${E.yann}'`);
      for (const n of decalages) await affecter(db, E.yann, PLATEAU, null, plusJours(jour, n));
      return (await telephone(JETON_YANN)).acces;
    };
    expect(await quand([2])).toBe("non");
    expect(await quand([1])).toBe("ouvert");
    expect(await quand([-3, 0])).toBe("ouvert");
    expect(await quand([-1])).toBe("non");
    expect(await quand([])).toBe("non");
    expect(await fichier(JETON_YANN, null, u(500))).toBeNull();
  });

  it("un compte : ses droits d'aujourd'hui sur l'affaire, et seulement les documents visibles", async () => {
    await deposer(db, u(501), PLATEAU, "plan");
    const admin = await compte(ADMIN);
    expect(admin.documents.map((d: { id: string }) => d.id)).toEqual([u(500)]);
    expect(admin.etapes[0].peut_valider).toBe(true);
    // Technique : pas de droit sur l'affaire, sauf planifié dessus.
    expect(await compte(TECH)).toEqual({ acces: "non" });
    await affecter(db, E.tech, PLATEAU, ETAPE_MONTAGE, jour);
    expect((await compte(TECH)).acces).toBe("ouvert");
    expect((await compte(TECH)).etapes[0].peut_valider).toBeUndefined();
    await db.exec(`UPDATE affaires SET archived_at = now() WHERE id='${PLATEAU}'`);
    expect(await compte(ADMIN)).toEqual({ acces: "non" });
    expect((await appel(ADMIN, "SELECT chantier_lire($1) result", [PLATEAU], "claude")).ok).toBe(
      true,
    );
  });

  it("un compte connecté par le connecteur ne lit rien", async () => {
    const r = await appel(ADMIN, "SELECT chantier_lire($1) result", [PLATEAU], "claude");
    expect(r.ok && r.r).toEqual({ acces: "non" });
  });

  it("le fichier : la même réponse (rien) sans jeton, avec le jeton d'un autre, éteint, archivé, inventé", async () => {
    expect(await fichier(JETON, null, u(500))).toMatchObject({ mime: "application/pdf" });
    expect(await fichier(null, ADMIN, u(500))).toMatchObject({ mime: "application/pdf" });
    const refus = [
      await fichier(null, null, u(500)),
      await fichier(JETON_KARIM, null, u(500)),
      await fichier(JETON_INCONNU, null, u(500)),
      await fichier(null, TECH, u(500)),
      await fichier(JETON, null, u(999)),
      await fichier(JETON, null, null),
    ];
    await ok(ADMIN, "SELECT chantier_document_eteindre($1) result", [u(500)]);
    refus.push(await fichier(JETON, null, u(500)));
    await allumer(ADMIN, u(500));
    await db.exec(`UPDATE affaires SET archived_at = now() WHERE id='${PLATEAU}'`);
    refus.push(await fichier(JETON, null, u(500)));
    expect(refus).toEqual(refus.map(() => null));
  });
});

describe("cocher une étape", () => {
  const faire = (qui: string, cle: string, vu: string) =>
    ok(qui, "SELECT chantier_etape_faire($1,$2,$3,$4) result", [
      ETAPE_MONTAGE,
      cle,
      vu,
      "2027-01-01T10:00:00+01:00",
    ]);
  const version = async (qui = ADMIN) => (await compte(qui)).etapes[0].version as string;
  const statut = () =>
    value<string>(
      `SELECT statut::text result FROM affaire_etapes_logistiques WHERE id='${ETAPE_MONTAGE}'`,
    );

  it("un compte qui peut la modifier la valide, une seule fois, avec l'heure du téléphone", async () => {
    const v = await version();
    const cle = randomUUID();
    expect(await faire(ADMIN, cle, v)).toMatchObject({ ok: true });
    expect(await faire(ADMIN, cle, v)).toMatchObject({ ok: true, rejoue: true });
    expect(await statut()).toBe("fait");
    expect((await compte(ADMIN)).etapes[0].fait).toMatchObject({ par: "Ada Admin" });
    expect(await nb("chantier_etapes_faites")).toBe(1);
  });

  it("sans ce droit, ou sans compte : refusée, rien ne change", async () => {
    await affecter(db, E.tech, PLATEAU, ETAPE_MONTAGE, jour);
    expect(await faire(TECH, randomUUID(), await version(TECH))).toMatchObject({
      refus: expect.stringMatching(/droit/),
    });
    const anon = await appel("", "SELECT chantier_etape_faire($1,$2,NULL,now()) result", [
      ETAPE_MONTAGE,
      randomUUID(),
    ]);
    expect(anon.ok).toBe(false);
    expect(await statut()).toBe("valide");
  });

  it("changée entre-temps : les deux versions, puis le choix ; rien n'est écrasé sans choisir", async () => {
    const vu = await version();
    await db.exec(
      `UPDATE affaire_etapes_logistiques SET heure_debut = '10:00' WHERE id='${ETAPE_MONTAGE}'`,
    );
    const r = await faire(ADMIN, randomUUID(), vu);
    expect(r).toMatchObject({ conflit: true, leur: { statut: "valide", debut: "10:00" } });
    expect(await statut()).toBe("valide");
    expect(await faire(ADMIN, randomUUID(), r.vu)).toMatchObject({ ok: true });
    expect(await statut()).toBe("fait");
    // Déjà faite : il n'y a rien à écraser.
    expect(await faire(ADMIN, randomUUID(), vu)).toMatchObject({ ok: true, deja: true });
  });
});

describe("photos et problèmes", () => {
  it("la même clé ne crée qu'une photo ; un autre contenu sous la même clé est refusé", async () => {
    const cle = randomUUID();
    const e = JSON.stringify({
      cle,
      affaire_id: PLATEAU,
      genre: "photo",
      moment: "avant",
      empreinte,
      pris_le: new Date().toISOString(),
    });
    expect(await envoyer(JETON, null, e, null, true)).toMatchObject({ ok: true, controle: true });
    const chemin = await photoDe(cle);
    const r = await envoyer(JETON, null, e, chemin);
    expect(r).toMatchObject({ ok: true });
    expect(await envoyer(JETON, null, e, chemin)).toMatchObject({
      ok: true,
      rejoue: true,
      id: r.id,
    });
    expect(await nb("chantier_envois")).toBe(1);
    expect(await envoyer(JETON, null, e.replace('"avant"', '"apres"'), chemin)).toMatchObject({
      refus: expect.any(String),
    });
    expect(await envoyer(JETON_YANN, null, e, chemin)).toMatchObject({ refus: expect.any(String) });
    expect((await telephone(JETON)).envoyes).toHaveLength(1);
    expect((await telephone(JETON_YANN)).envoyes).toEqual([]);
  });

  it("pas de fichier à l'emplacement attendu, pas de ligne ; accès fermé ou interrupteur fermé : introuvable", async () => {
    const e = envoi({ genre: "photo", empreinte });
    expect(await envoyer(JETON, null, e, `chantier-envois/${PLATEAU}/autre.jpg`)).toMatchObject({
      refus: expect.any(String),
    });
    expect(await nb("chantier_envois")).toBe(0);
    expect(
      await envoyer(JETON_KARIM, null, envoi({ genre: "probleme", motif: "casse" })),
    ).toBeNull();
    expect(
      await envoyer(JETON_INCONNU, null, envoi({ genre: "probleme", motif: "casse" })),
    ).toBeNull();
    expect(await envoyer(null, null, envoi({ genre: "probleme", motif: "casse" }))).toBeNull();
    await db.exec("UPDATE heures_options SET valeur = 'ferme' WHERE cle = 'hors_ligne'");
    expect(await envoyer(JETON, null, envoi({ genre: "probleme", motif: "casse" }))).toBeNull();
    expect(await nb("chantier_envois")).toBe(0);
  });

  it("une photo prise le dernier soir part encore le lendemain ; prise après, non", async () => {
    await db.exec(`DELETE FROM assignations WHERE employe_id='${E.yann}'`);
    await affecter(db, E.yann, PLATEAU, null, plusJours(jour, -1));
    const hier = `${plusJours(jour, -1)}T20:00:00+01:00`;
    expect(
      await envoyer(JETON_YANN, null, envoi({ genre: "probleme", motif: "casse", pris_le: hier })),
    ).toMatchObject({ ok: true });
    expect(
      await envoyer(JETON_YANN, null, envoi({ genre: "probleme", motif: "casse" })),
    ).toBeNull();
  });

  it("un problème prévient le chef de projet et les administrateurs, pas l'expéditeur", async () => {
    await ok(S, "SELECT chantier_srv_envoi($1,NULL,$2::jsonb,NULL,NULL,false) result", [
      JETON,
      envoi({ genre: "probleme", motif: "danger", texte: "Câble à nu" }),
    ]);
    const recus = (
      await db.query<{ user_id: string; titre: string }>(
        "SELECT user_id, titre FROM notifications WHERE type='mission_probleme' ORDER BY user_id",
      )
    ).rows;
    expect(recus.map((x) => x.user_id)).toEqual([ADMIN, PROJET]);
    expect(recus[0]!.titre).toBe("DANGER sur 7014 Plateau fictif");
  });

  it("un compte passe par le même chemin ; 60 photos par personne et par jour", async () => {
    const e = envoi({ genre: "photo", empreinte, cle: randomUUID() });
    expect(await envoyer(null, NINA, e, null, true)).toMatchObject({ ok: true });
    await db.exec(`INSERT INTO chantier_envois(cle,contenu,affaire_id,employe_id,auteur,genre,fichier,pris_le)
      SELECT gen_random_uuid(),'x','${PLATEAU}','${E.nina}','Nina','photo','f'||n,now() FROM generate_series(1,60) n`);
    expect(await envoyer(null, NINA, e, null, true)).toMatchObject({
      refus: "60 photos aujourd'hui : c'est le maximum.",
    });
    expect(await envoyer(JETON, null, e, null, true)).toMatchObject({
      refus: expect.stringMatching(/60 photos/),
    });
    expect(
      await envoyer(JETON_YANN, null, envoi({ genre: "photo", empreinte }), null, true),
    ).toMatchObject({ ok: true });
  });

  it("au bureau : lire, répondre, traiter, ranger ; la personne voit la réponse ; la photo ne se lit qu'au bureau", async () => {
    const cle = randomUUID();
    const chemin = await photoDe(cle);
    const r = await envoyer(
      JETON,
      null,
      JSON.stringify({
        cle,
        affaire_id: PLATEAU,
        genre: "photo",
        moment: "apres",
        etape_id: ETAPE_MONTAGE,
        empreinte,
      }),
      chemin,
    );
    const recus = await ok(PROJET, "SELECT chantier_recus($1) result", [PLATEAU]);
    expect(recus).toMatchObject([{ id: r.id, auteur: "Nina Peintre", photo: true }]);
    expect(await ok(TECH, "SELECT chantier_recus($1) result", [PLATEAU])).toBeNull();
    expect(await fichier(null, ADMIN, null, r.id)).toMatchObject({ chemin });
    expect(await fichier(JETON, null, null, r.id)).toBeNull();
    expect(await fichier(null, TECH, null, r.id)).toBeNull();
    await ok(PROJET, "SELECT chantier_envoi_repondre($1,$2) result", [r.id, "Bien reçu"]);
    await ok(PROJET, "SELECT chantier_envoi_traiter($1,true) result", [r.id]);
    expect((await telephone(JETON)).envoyes[0]).toMatchObject({
      reponse: "Bien reçu",
      repondu_par: "Paul Projet",
    });
    const range = await ok(S, "SELECT chantier_srv_ranger($1,$2) result", [PROJET, r.id]);
    expect(range).toMatchObject({ affaire_id: PLATEAU, categorie: "apres_montage" });
    await deposer(db, u(600), PLATEAU, "apres_montage");
    await db.exec(`UPDATE affaire_documents SET uploaded_by='${PROJET}' WHERE id='${u(600)}'`);
    expect(
      (await ok(PROJET, "SELECT chantier_envoi_ranger($1,$2) result", [r.id, u(600)]))[0],
    ).toMatchObject({ range: true });
    expect(await ok(S, "SELECT chantier_srv_ranger($1,$2) result", [PROJET, r.id])).toBeNull();
    // Rien ne se range ni ne devient visible tout seul.
    expect(await nb("chantier_documents_visibles")).toBe(0);
  });

  it("un fichier sans ligne depuis plus de 24 heures est désigné à l'effacement", async () => {
    await db.exec(`INSERT INTO storage.objects(bucket_id,name,created_at) VALUES ('affaires-photos','chantier-envois/x/vieux.jpg',now() - interval '25 hours'),
      ('affaires-photos','chantier-envois/x/neuf.jpg',now()), ('affaires-photos','${PLATEAU}/doc.pdf',now() - interval '3 days')`);
    expect(await ok(S, "SELECT chantier_srv_orphelins() result")).toEqual([
      "chantier-envois/x/vieux.jpg",
    ]);
  });
});

describe("droits, interrupteur, retour en arrière", () => {
  it("chaque fonction nouvelle : anon, connecté et serveur n'appellent que les leurs ; les tables sont fermées", async () => {
    const droits = await value<
      Record<string, string>
    >(`SELECT jsonb_object_agg(p.oid::regprocedure::text,
        concat_ws(',', CASE WHEN has_function_privilege('anon', p.oid, 'execute') THEN 'anon' END,
          CASE WHEN has_function_privilege('authenticated', p.oid, 'execute') THEN 'compte' END,
          CASE WHEN has_function_privilege('service_role', p.oid, 'execute') THEN 'serveur' END)) result
      FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'chantier\\_%' AND p.proname NOT LIKE 'chantier\\_suivi%'`);
    const ouverts = Object.fromEntries(
      Object.entries(droits)
        .filter(([, v]) => v)
        .map(([k, v]) => [k.split("(")[0], v]),
    );
    expect(ouverts).toEqual({
      chantier_public_lire: "anon,compte",
      chantier_lire: "compte",
      chantier_etape_faire: "compte",
      chantier_bureau_ouvert: "compte",
      chantier_documents_lire: "compte",
      chantier_document_allumer: "compte",
      chantier_document_eteindre: "compte",
      chantier_recus: "compte",
      chantier_envoi_repondre: "compte",
      chantier_envoi_traiter: "compte",
      chantier_envoi_ranger: "compte",
      chantier_srv_envoi: "serveur",
      chantier_srv_fichier: "serveur",
      chantier_srv_orphelins: "serveur",
      chantier_srv_document_allumer: "serveur",
      chantier_srv_ranger: "serveur",
    });
    for (const t of ["chantier_documents_visibles", "chantier_envois", "chantier_etapes_faites"])
      for (const role of ["anon", "authenticated", "service_role"])
        expect(
          await value(
            `SELECT has_table_privilege('${role}','public.${t}','select') OR has_table_privilege('${role}','public.${t}','insert') result`,
          ),
        ).toBe(false);
  });

  it("interrupteur fermé ou à l'essai pour une autre personne : rien, et pas de « chantier » annoncé", async () => {
    await db.exec("UPDATE heures_options SET valeur = 'ferme' WHERE cle = 'hors_ligne'");
    expect(await telephone(JETON)).toEqual({ acces: "non" });
    expect(await compte(ADMIN)).toEqual({ acces: "non" });
    expect(await ok(ADMIN, "SELECT chantier_bureau_ouvert() result")).toBe(false);
    expect(await ok(ADMIN, "SELECT chantier_documents_lire($1) result", [PLATEAU])).toBeNull();
    expect(await ok(ADMIN, "SELECT chantier_recus($1) result", [PLATEAU])).toBeNull();
    expect(await ok(NINA, "SELECT hors_ligne_moi() result")).toEqual({ ouvert: false });
    await db.exec(
      `UPDATE heures_options SET valeur = 'essai' WHERE cle = 'hors_ligne'; INSERT INTO heures_hors_ligne_essai(employe_id) VALUES ('${E.yann}')`,
    );
    expect(await telephone(JETON)).toEqual({ acces: "non" });
    expect(await ok("", "SELECT heures_public_moi($1) result", [JETON])).not.toHaveProperty(
      "chantier",
    );
    expect((await telephone(JETON_YANN)).acces).toBe("ouvert");
    expect(await ok("", "SELECT heures_public_moi($1) result", [JETON_YANN])).toMatchObject({
      chantier: true,
    });
    expect(await ok(ADMIN, "SELECT chantier_bureau_ouvert() result")).toBe(true);
  });

  it("le retour en arrière rend les fonctions, les tables et les déclencheurs d'avant, à l'identique", async () => {
    await db.exec(RETOUR);
    expect(await value(FONCTIONS)).toEqual(avant.fonctions);
    expect(await value(TABLES)).toEqual(avant.tables);
    expect(await value(DECLENCHEURS)).toEqual(avant.declencheurs);
  });
});

// ARCHIVE sert au banc navigateur (chantier clos).
export const _archive = ARCHIVE;
