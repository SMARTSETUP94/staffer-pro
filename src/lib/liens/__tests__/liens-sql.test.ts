/* eslint-disable @typescript-eslint/no-explicit-any -- Banc d'essai : réponses JSON libres. */
// Lot 2.30 : la proposition telle quelle, sur PostgreSQL jetable. Aucune donnée réelle.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import {
  ADMIN,
  AFFAIRE,
  allumer,
  ARCHIVE,
  ATELIER,
  ATELIER_CHEF,
  AUTRE,
  BE,
  CHARGE,
  CHEF,
  CHEF_PAR_ROLE,
  COMPTABLE,
  creerLien,
  DOC,
  DONNEES_ACCORD,
  DONNEES_COMMANDE,
  DONNEES_LIVRAISON,
  ECRAN,
  hash,
  INTERMITTENT,
  jeton,
  monterLiens,
  PROPOSITION,
  REPONSE,
  RETOUR,
  rpc,
  u,
  VOISINE,
} from "./banc-liens";

let db: PGlite;
const ip = "203.0.113.7";
const un = async <T = any>(sql: string, args: unknown[] = []) =>
  (await db.query<{ v: T }>(sql, args)).rows[0]?.v as T;
const ouvrir = (empreinte: string, adresse = ip) =>
  rpc(db, "liens_srv_ouvrir", { _empreinte: empreinte, _ip: adresse });
const repondre = (empreinte: string, contenu: unknown, cle = randomUUID(), adresse = ip) =>
  rpc(db, "liens_srv_repondre", {
    _empreinte: empreinte,
    _cle: cle,
    _contenu: contenu,
    _ip: adresse,
  });
const reserver = (empreinte: string, sha = hash(randomUUID()), o: Record<string, unknown> = {}) =>
  rpc(db, "liens_srv_fichier_reserver", {
    _empreinte: empreinte,
    _cle: randomUUID(),
    _mime: "application/pdf",
    _taille: 1000,
    _sha: sha,
    _ip: ip,
    ...o,
  });
const expirer = (id: string) =>
  db.exec(`ALTER TABLE liens_demandes DISABLE TRIGGER liens_demandes_figees;
    UPDATE liens_demandes SET expire_le = now() - interval '1 minute' WHERE id = '${id}';
    ALTER TABLE liens_demandes ENABLE TRIGGER liens_demandes_figees;`);
const copie = (genre: string, donnees: unknown, compte = CHARGE, affaire = AFFAIRE) =>
  rpc(db, "liens_srv_preparer", {
    _compte: compte,
    _affaire: affaire,
    _genre: genre,
    _donnees: donnees,
  });

beforeAll(async () => {
  db = new PGlite();
  await monterLiens(db);
}, 60_000);
afterAll(async () => {
  await db.close();
});
beforeEach(async () => {
  await db.exec("BEGIN; SAVEPOINT essai");
  await allumer(db, "tous");
});
afterEach(async () => {
  await db.exec("ROLLBACK");
});
/** Un refus annule la transaction en cours : on revient au point de reprise avant de poursuivre. */
async function refuse(action: () => Promise<unknown>, motif: RegExp) {
  await db.exec("SAVEPOINT refus");
  await expect(action()).rejects.toThrow(motif);
  await db.exec("ROLLBACK TO SAVEPOINT refus; RELEASE SAVEPOINT refus; RESET ROLE");
}

describe("la proposition", () => {
  it("interrupteur éteint à l'application, tables fermées à tous", async () => {
    const neuve = new PGlite();
    await monterLiens(neuve);
    const f = await neuve.query<{ enabled_globally: boolean; n: number }>(
      "SELECT enabled_globally, cardinality(enabled_for_user_ids) n FROM feature_flags WHERE flag_key='liens_externes'",
    );
    expect(f.rows).toEqual([{ enabled_globally: false, n: 0 }]);
    for (const t of [
      "liens_options",
      "liens_demandes",
      "liens_reponses",
      "liens_fichiers",
      "liens_limites",
    ])
      for (const role of ["anon", "authenticated", "service_role"])
        for (const droit of ["SELECT", "INSERT", "UPDATE", "DELETE"])
          expect(
            (
              await neuve.query<{ v: boolean }>("SELECT has_table_privilege($1,$2,$3) v", [
                role,
                t,
                droit,
              ])
            ).rows[0]!.v,
            `${role} ${droit} ${t}`,
          ).toBe(false);
    await neuve.close();
  });
  it("seul le serveur appelle : ni anonyme, ni compte, ni connecteur", async () => {
    const fonctions = (
      await db.query<{ nom: string; anon: boolean; compte: boolean; serveur: boolean }>(
        `SELECT p.proname nom, has_function_privilege('anon', p.oid, 'EXECUTE') anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') compte,
           has_function_privilege('service_role', p.oid, 'EXECUTE') serveur FROM pg_proc p WHERE p.proname LIKE 'liens\\_%'`,
      )
    ).rows;
    expect(fonctions.length).toBeGreaterThan(20);
    for (const f of fonctions) {
      expect([f.nom, f.anon, f.compte]).toEqual([f.nom, false, false]);
      expect([f.nom, f.serveur]).toEqual([f.nom, f.nom.startsWith("liens_srv_")]);
    }
    // Le connecteur se présente comme un compte « authenticated » : refusé avant toute lecture.
    for (const role of ["anon", "authenticated"])
      await refuse(
        () => rpc(db, "liens_srv_droits", { _compte: ADMIN, _affaire: AFFAIRE }, role),
        /permission denied/,
      );
  });
  it("retour en arrière : fonctions, tables et interrupteurs à l'identique", async () => {
    const neuve = new PGlite();
    const etat = async () =>
      (
        await neuve.query(
          `SELECT (SELECT jsonb_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,'') ORDER BY 1) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace) f,
             (SELECT jsonb_agg(relname ORDER BY relname) FROM pg_class WHERE relnamespace='public'::regnamespace) t,
             (SELECT jsonb_agg(flag_key) FROM feature_flags) i`,
        )
      ).rows;
    const banc = await import("./banc-liens");
    await banc.monterLiens(neuve);
    await neuve.exec(RETOUR);
    const avant = await etat();
    await neuve.transaction(async (tx) => {
      await tx.exec(PROPOSITION);
    });
    const t = await creerLien(neuve, "commande").catch(async () => {
      await allumer(neuve, "tous");
      return creerLien(neuve, "commande");
    });
    expect(t.id).toBeTruthy();
    await neuve.exec(RETOUR);
    expect(await etat()).toEqual(avant);
    await neuve.close();
  });
  it("ne s'applique pas deux fois", async () => {
    await refuse(() => db.exec(PROPOSITION), /déjà appliquée/);
  });
});

describe("qui crée et qui lit", () => {
  const genres = (compte: string, affaire = AFFAIRE) =>
    rpc(db, "liens_srv_droits", { _compte: compte, _affaire: affaire }).then(
      (r) => r?.genres ?? [],
    );
  const TOUS = ["commande", "accord", "livraison"];
  it.each([
    ["administrateur", ADMIN, TOUS],
    ["chargé d'affaires de l'affaire", CHARGE, TOUS],
    ["chef de projet de l'affaire", CHEF, TOUS],
    ["chef de projet par l'équipe projet", CHEF_PAR_ROLE, TOUS],
    ["bureau d'études : fournisseur seulement", BE, ["livraison"]],
    ["comptable : fournisseur seulement", COMPTABLE, ["livraison"]],
    ["atelier", ATELIER, []],
    ["chef d'atelier", ATELIER_CHEF, []],
    ["intermittent", INTERMITTENT, []],
    ["écran d'atelier", ECRAN, []],
    ["chargé d'une autre affaire", AUTRE, []],
  ])("%s", async (_nom, compte, attendu) => {
    expect(await genres(compte)).toEqual(attendu);
  });
  it("le refus vaut pour créer, lire, fermer et enregistrer", async () => {
    const l = await creerLien(db, "commande");
    for (const compte of [ATELIER, INTERMITTENT, AUTRE, BE]) {
      await refuse(() => copie("commande", DONNEES_COMMANDE, compte), /Droits insuffisants/);
      for (const nom of ["liens_srv_une", "liens_srv_fermer"])
        await refuse(() => rpc(db, nom, { _compte: compte, _id: l.id }), /droits insuffisants/);
    }
    // Le bureau d'études ne voit pas la demande du client dans la liste.
    expect((await rpc(db, "liens_srv_liste", { _compte: BE, _affaire: AFFAIRE })).demandes).toEqual(
      [],
    );
    expect(await rpc(db, "liens_srv_liste", { _compte: ATELIER, _affaire: AFFAIRE })).toBeNull();
  });
  it("chantier archivé : plus de nouveau lien", async () => {
    await refuse(() => copie("commande", DONNEES_COMMANDE, CHARGE, ARCHIVE), /archivé/);
  });
  it("essai limité à des comptes choisis", async () => {
    await allumer(db, [CHARGE]);
    expect(await genres(CHARGE)).toEqual(TOUS);
    expect(await genres(ADMIN)).toEqual([]);
    const l = await creerLien(db, "commande");
    expect((await ouvrir(l.empreinte)).ok).toBe(true);
  });
});

describe("la copie figée : ni montant, ni document à prix, ni portable", () => {
  it("la commande montre le projet, le numéro et la date du devis, rien d'autre", async () => {
    expect((await copie("commande", DONNEES_COMMANDE)).copie).toEqual({
      projet: "Pavillon fictif",
      devis_numero: "6094-01-R1",
      devis_date: "2026-12-01",
    });
  });
  it("la livraison part de la commande sans ses montants, avec le numéro du chantier", async () => {
    const f = await rpc(db, "liens_srv_formulaire", { _compte: CHARGE, _affaire: AFFAIRE });
    expect(f.commandes).toEqual([
      {
        id: u(500),
        numero: "CF-12",
        objet: "Panneaux de peuplier",
        fournisseur: "Bois Fictifs",
        le: "2026-12-10",
        promis_le: null,
      },
    ]);
    expect(JSON.stringify(f)).not.toMatch(/900|1080|12500|FR76|iban/);
    expect((await copie("livraison", DONNEES_LIVRAISON)).copie.chantier).toBe("6094");
  });
  it.each([
    ["un devis Set Up", DOC.devis],
    ["une offre fournisseur", DOC.offre],
    ["un bon de commande", DOC.bon],
    ["une pièce de comptabilité", DOC.facture],
    ["le document d'une autre affaire", DOC.voisin],
  ])("jamais %s", async (_nom, document) => {
    await refuse(
      () => copie("accord", { ...DONNEES_ACCORD, documents: [document] }),
      /ne peut pas être montré/,
    );
  });
  it("un document sans catégorie demande « J'ai regardé »", async () => {
    const d = { ...DONNEES_ACCORD, documents: [DOC.sans] };
    await refuse(() => copie("accord", d), /J’ai regardé/);
    expect((await copie("accord", { ...d, sans_prix: true })).copie.fichiers).toEqual([
      { nom: "photo.jpg" },
    ]);
  });
  it("un à six documents", async () => {
    await refuse(() => copie("accord", { ...DONNEES_ACCORD, documents: [] }), /Un à six/);
    await refuse(
      () => copie("accord", { ...DONNEES_ACCORD, documents: Array(7).fill(DOC.plan) }),
      /Un à six/,
    );
  });
  it.each([
    ["1 200 € à prévoir", /montant/],
    ["Total 450,50 euros", /montant/],
    ["EUR 300", /montant/],
    ["soit 12 HT", /montant/],
    ["TTC : 99", /montant/],
    ["Virement FR76 3000 6000 0112 3456 7890 189", /IBAN/],
    ["Carte 4111 1111 1111 1111", /carte/],
    ["Voir <img src=x>", /balise/],
    ["Voir https://exemple.test/a", /adresse internet/],
    ["Appelez le 06 12 34 56 78", /portable/],
    ["Appelez le +33 7 12 34 56 78", /portable/],
  ])("refuse à la sortie « %s »", async (texte, motif) => {
    await refuse(() => copie("accord", { ...DONNEES_ACCORD, question: texte }), motif);
  });
  it("laisse passer les nombres ordinaires", async () => {
    for (const question of [
      "Départ à 12 h le 4/01, 40 panneaux de 18 mm ?",
      "SIRET 552 100 554 00013 et TVA FR40303265045",
      "Standard 01 45 12 34 56, salle B12",
      "Euroméditerranée, hall 3 : la teinte RAL 9005 ?",
      "Livraison de 12 caisses et de 30 chevalets",
    ])
      expect((await copie("accord", { ...DONNEES_ACCORD, question })).copie.question).toBe(
        question,
      );
  });
  it("quantité et unité se lisent ensemble", async () => {
    await refuse(
      () =>
        copie("livraison", {
          ...DONNEES_LIVRAISON,
          lignes: [{ designation: "Lot", quantite: "1200", unite: "€" }],
        }),
      /montant/,
    );
  });
  it("on ne crée que ce qui a été relu, sept, vingt et un ou soixante jours", async () => {
    const args = {
      _compte: CHARGE,
      _affaire: AFFAIRE,
      _genre: "commande",
      _langue: "fr",
      _jours: 21,
      _donnees: DONNEES_COMMANDE,
      _vu: { projet: "Autre chose" },
      _empreinte: hash(jeton()),
      _fichiers: [],
    };
    await refuse(() => rpc(db, "liens_srv_creer", args), /depuis la relecture/);
    await refuse(() => creerLien(db, "commande", { jours: 30 }), /durée refusée/);
    for (const jours of [7, 60]) {
      const l = await creerLien(db, "commande", { jours });
      expect(
        await un(
          "SELECT round(extract(epoch FROM expire_le - cree_le) / 86400)::int v FROM liens_demandes WHERE id=$1",
          [l.id],
        ),
      ).toBe(jours);
    }
  });
});

describe("la page publique", () => {
  it("la base ne garde que l'empreinte ; ouvrir note la date et ne répond pas", async () => {
    const l = await creerLien(db, "commande");
    expect(
      await un("SELECT count(*)::int v FROM liens_demandes WHERE jeton_empreinte=$1", [l.jeton]),
    ).toBe(0);
    const o = await ouvrir(l.empreinte);
    expect(o).toMatchObject({ ok: true, genre: "commande", langue: "fr", derniere: null });
    expect(Object.keys(o).sort()).toEqual(
      ["copie", "derniere", "expire_le", "fichiers", "genre", "langue", "ok"].sort(),
    );
    const d = await rpc(db, "liens_srv_une", { _compte: CHARGE, _id: l.id });
    expect(d.ouvert_le).toBeTruthy();
    expect(d.repondu_le).toBeNull();
    // L'adresse de celui qui ouvre n'est gardée nulle part en clair.
    expect(
      await un("SELECT count(*)::int v FROM liens_limites WHERE cle LIKE '%203.0.113.7%'"),
    ).toBe(0);
  });
  it("inconnu, expiré, fermé, éteint : la même réponse", async () => {
    const [a, b, c] = [
      await creerLien(db, "commande"),
      await creerLien(db, "accord"),
      await creerLien(db, "livraison"),
    ];
    const invalide = { ok: false };
    expect(await ouvrir(hash("inconnu"))).toEqual(invalide);
    await expirer(a.id);
    expect(await ouvrir(a.empreinte)).toEqual(invalide);
    await rpc(db, "liens_srv_fermer", { _compte: CHARGE, _id: b.id });
    expect(await ouvrir(b.empreinte)).toEqual(invalide);
    await allumer(db, "aucun");
    expect(await ouvrir(c.empreinte)).toEqual(invalide);
    for (const l of [a, b, c])
      expect(await repondre(l.empreinte, REPONSE.commande)).toEqual(invalide);
  });
  it("les trop nombreuses tentatives sont arrêtées par adresse et par lien", async () => {
    const l = await creerLien(db, "commande");
    for (let i = 0; i < 40; i++) await repondre(l.empreinte, { nom: "" });
    expect(await repondre(l.empreinte, { nom: "" })).toEqual({ trop: true });
    // Une autre adresse est arrêtée par la limite du lien.
    expect(await repondre(l.empreinte, { nom: "" }, randomUUID(), "198.51.100.9")).toEqual({
      trop: true,
    });
  });
});

describe("les réponses", () => {
  it("commande : gardée, le lien se ferme, le bureau est prévenu sans mail", async () => {
    const l = await creerLien(db, "commande", { compte: CHEF });
    expect(await repondre(l.empreinte, REPONSE.commande)).toEqual({ ok: true });
    expect(await ouvrir(l.empreinte)).toEqual({ ok: false });
    expect(await repondre(l.empreinte, REPONSE.commande)).toEqual({ ok: false });
    const n = await db.query<{ user_id: string; lien: string; type: string }>(
      "SELECT user_id, lien, type FROM notifications ORDER BY user_id",
    );
    expect(n.rows).toEqual(
      [CHARGE, CHEF].map((user_id) => ({
        user_id,
        lien: `/affaires/${AFFAIRE}/demandes`,
        type: "system",
      })),
    );
  });
  it("le même envoi reçu deux fois ne compte qu'une fois, même après fermeture", async () => {
    const l = await creerLien(db, "commande");
    const cle = randomUUID();
    await repondre(l.empreinte, REPONSE.commande, cle);
    expect(await repondre(l.empreinte, REPONSE.commande, cle)).toEqual({ ok: true, deja: true });
    await rpc(db, "liens_srv_fermer", { _compte: CHARGE, _id: l.id });
    expect(await repondre(l.empreinte, REPONSE.commande, cle)).toEqual({ ok: true, deja: true });
    expect(await un("SELECT count(*)::int v FROM liens_reponses")).toBe(1);
    expect(await un("SELECT count(*)::int v FROM notifications")).toBe(1);
  });
  it("accord : nom et fonction obligatoires, un mot pour un changement, l'empreinte de chaque fichier", async () => {
    const l = await creerLien(db, "accord");
    for (const [contenu, champ] of [
      [{ ...REPONSE.accord, nom: " " }, "nom"],
      [{ ...REPONSE.accord, fonction: "" }, "fonction"],
      [{ ...REPONSE.accord, decision: "changement" }, "mot"],
      [{ ...REPONSE.accord, decision: "peut-être" }, "decision"],
    ] as const)
      expect(await repondre(l.empreinte, contenu)).toMatchObject({ refus: "obligatoire", champ });
    expect(await repondre(l.empreinte, REPONSE.accord)).toEqual({ ok: true });
    const r = await un<{ fichiers: { empreinte: string }[]; question: string }>(
      "SELECT contenu v FROM liens_reponses",
    );
    expect(r.question).toBe(DONNEES_ACCORD.question);
    expect(r.fichiers.map((f) => f.empreinte)).toEqual([hash(DOC.plan), hash(DOC.brief)]);
  });
  it("livraison : chaque réponse s'ajoute ; le retard vient après, avec sa raison", async () => {
    const l = await creerLien(db, "livraison");
    const retard = { type: "retard", date: "2027-02-08", raison: "Camion en panne", nom: "" };
    expect(await repondre(l.empreinte, retard)).toEqual({ refus: "forme" });
    await repondre(l.empreinte, REPONSE.livraison);
    expect(await repondre(l.empreinte, { ...retard, raison: "" })).toMatchObject({
      champ: "raison",
    });
    expect(await repondre(l.empreinte, retard)).toEqual({ ok: true });
    expect(await un("SELECT count(*)::int v FROM liens_reponses")).toBe(2);
    expect((await ouvrir(l.empreinte)).derniere).toEqual({ type: "retard", date: "2027-02-08" });
    for (const date of ["2020-01-01", "2027-02-30", "demain", "2040-01-01"])
      expect(await repondre(l.empreinte, { ...retard, date })).toMatchObject({ refus: "date" });
  });
  it.each([
    ["mentions", "Remise 10 € par unité", "prix"],
    ["mentions", "IBAN FR76 3000 6000 0112 3456 7890 189", "iban"],
    ["mentions", "<script>alert(1)</script>", "balise"],
    ["societe", "www.exemple.test", "lien"],
    ["fonction", "carte 5500 0000 0000 0004", "carte"],
  ])("refuse à l'entrée (%s)", async (champ, texte, refus) => {
    const l = await creerLien(db, "commande");
    expect(await repondre(l.empreinte, { ...REPONSE.commande, [champ]: texte })).toEqual({ refus });
    expect(await un("SELECT count(*)::int v FROM liens_reponses")).toBe(0);
  });
  it("un champ inconnu, un mail faux ou ni bon ni « sans bon » sont refusés", async () => {
    const l = await creerLien(db, "commande");
    expect(await repondre(l.empreinte, { ...REPONSE.commande, montant: "3" })).toEqual({
      refus: "forme",
    });
    expect(
      await repondre(l.empreinte, { ...REPONSE.commande, emails: ["pas un mail"] }),
    ).toMatchObject({ refus: "email" });
    expect(await repondre(l.empreinte, { ...REPONSE.commande, sans_bon: false })).toMatchObject({
      refus: "bon",
    });
  });
  it("une réponse ne se modifie ni ne s'efface, la copie reste figée", async () => {
    const l = await creerLien(db, "commande");
    await repondre(l.empreinte, REPONSE.commande);
    for (const sql of [
      "UPDATE liens_reponses SET contenu='{}'",
      "DELETE FROM liens_reponses",
      "TRUNCATE liens_reponses CASCADE",
    ])
      await refuse(() => db.exec(sql), /ne se modifie pas|Rien ne se supprime/);
    await refuse(() => db.exec("DELETE FROM liens_demandes"), /Rien ne se supprime/);
    await refuse(() => db.exec("UPDATE liens_demandes SET copie='{}'"), /figée/);
    await refuse(() => db.exec("UPDATE liens_demandes SET repondu_le=NULL"), /figée/);
    await refuse(() => db.exec(`DELETE FROM affaires WHERE id='${AFFAIRE}'`), /foreign key/);
  });
  it("le bureau note « enregistré » une seule fois pour une commande", async () => {
    const l = await creerLien(db, "commande");
    const noter = () =>
      rpc(db, "liens_srv_enregistrer", { _compte: CHARGE, _id: l.id, _quoi: { numero: "PO-77" } });
    await refuse(noter, /Aucune réponse/);
    await repondre(l.empreinte, REPONSE.commande);
    expect(await noter()).toEqual({ ok: true });
    await refuse(noter, /Déjà enregistré/);
  });
});

describe("« Noter la date promise »", () => {
  const noter = (compte: string, id: string, reponse: string) =>
    rpc(db, "liens_srv_noter_date", { _compte: compte, _id: id, _reponse: reponse });
  async function repondue(donnees: Record<string, unknown> = DONNEES_LIVRAISON) {
    const l = await creerLien(db, "livraison", { donnees });
    await repondre(l.empreinte, REPONSE.livraison);
    const reponse = await un<string>("SELECT id v FROM liens_reponses WHERE demande_id=$1", [l.id]);
    return { ...l, reponse };
  }
  it("vaut pour qui peut lire la demande, même sur la commande saisie par un collègue", async () => {
    await db.exec(`UPDATE compta_pieces SET cree_par='${COMPTABLE}'`);
    for (const compte of [CHARGE, CHEF, BE, ADMIN]) {
      const l = await repondue();
      expect(await noter(compte, l.id, l.reponse)).toEqual({ ok: true });
    }
    expect(await un("SELECT promis_le::text v FROM compta_pieces")).toBe("2027-02-01");
    const l = await repondue();
    for (const compte of [ATELIER, INTERMITTENT, AUTRE])
      await refuse(() => noter(compte, l.id, l.reponse), /droits insuffisants/);
  });
  it("refusé sans commande, sur une commande annulée, payée ou déplacée", async () => {
    const sans = await repondue({ ...DONNEES_LIVRAISON, piece_id: null });
    await refuse(() => noter(CHARGE, sans.id, sans.reponse), /Aucune date à noter/);
    const l = await repondue();
    for (const sql of [
      "UPDATE compta_pieces SET annule_le=now()",
      "UPDATE compta_pieces SET statut='payee'",
      "DELETE FROM compta_ventilations",
    ]) {
      await db.exec("SAVEPOINT etat");
      await db.exec(sql);
      await refuse(() => noter(CHARGE, l.id, l.reponse), /plus modifiable/);
      await db.exec("ROLLBACK TO SAVEPOINT etat; RELEASE SAVEPOINT etat");
    }
  });
});

describe("les fichiers reçus", () => {
  it("cinq au plus, le sixième est refusé ; un envoi refait retrouve le même", async () => {
    const l = await creerLien(db, "commande");
    const sha = hash("un");
    const premier = await reserver(l.empreinte, sha);
    expect(premier).toMatchObject({ ok: true, deja: false });
    expect(await reserver(l.empreinte, sha)).toMatchObject({ id: premier.id, deja: true });
    for (let i = 0; i < 4; i++) expect((await reserver(l.empreinte)).ok).toBe(true);
    expect(await reserver(l.empreinte)).toEqual({ refus: "nombre" });
    // Le retirer libère la place.
    await rpc(db, "liens_srv_fichier_retirer", { _empreinte: l.empreinte, _fichier: premier.id });
    expect((await reserver(l.empreinte)).ok).toBe(true);
  });
  it("type et taille refusés, et seulement pour une commande", async () => {
    const l = await creerLien(db, "commande");
    expect(await reserver(l.empreinte, hash("s"), { _mime: "image/svg+xml" })).toEqual({
      refus: "type",
    });
    expect(await reserver(l.empreinte, hash("g"), { _taille: 15728641 })).toEqual({
      refus: "taille",
    });
    const a = await creerLien(db, "accord");
    expect(await reserver(a.empreinte)).toEqual({ ok: false });
  });
  it("le jeton d'un autre lien ne touche ni le fichier ni la réponse", async () => {
    const [l, autre] = [await creerLien(db, "commande"), await creerLien(db, "commande")];
    const f = await reserver(l.empreinte);
    expect(
      await rpc(db, "liens_srv_fichier_retirer", { _empreinte: autre.empreinte, _fichier: f.id }),
    ).toEqual({ chemin: null });
    expect(
      await repondre(autre.empreinte, { ...REPONSE.commande, sans_bon: false, fichiers: [f.id] }),
    ).toMatchObject({ refus: "fichier" });
    const a = await creerLien(db, "accord");
    const montre = await un<string>("SELECT id v FROM liens_fichiers WHERE demande_id=$1 LIMIT 1", [
      a.id,
    ]);
    const piece = (empreinte: string) =>
      rpc(db, "liens_srv_piece", { _empreinte: empreinte, _fichier: montre, _ip: ip });
    expect(await piece(a.empreinte)).toMatchObject({ mime: "application/pdf" });
    expect(await piece(l.empreinte)).toBeNull();
  });
  it("lien fermé entre-temps : ni réponse ni nouveau fichier", async () => {
    const l = await creerLien(db, "commande");
    const f = await reserver(l.empreinte);
    await rpc(db, "liens_srv_fermer", { _compte: CHARGE, _id: l.id });
    expect(await reserver(l.empreinte)).toEqual({ ok: false });
    expect(
      await repondre(l.empreinte, { ...REPONSE.commande, sans_bon: false, fichiers: [f.id] }),
    ).toEqual({ ok: false });
  });
  it("sans réponse, effacé après 24 heures ; avec réponse, gardé", async () => {
    const l = await creerLien(db, "commande");
    const garde = await reserver(l.empreinte);
    const oublie = await reserver(l.empreinte);
    await repondre(l.empreinte, { ...REPONSE.commande, sans_bon: false, fichiers: [garde.id] });
    const passer = () => rpc(db, "liens_srv_orphelins", {});
    expect(await passer()).toEqual([]);
    await db.exec(
      `ALTER TABLE liens_fichiers DISABLE TRIGGER liens_fichiers_figes;
       UPDATE liens_fichiers SET cree_le = now() - interval '25 hours';
       ALTER TABLE liens_fichiers ENABLE TRIGGER liens_fichiers_figes;`,
    );
    expect(await passer()).toEqual([oublie.chemin]);
    await refuse(() => db.exec("DELETE FROM liens_fichiers"), /gardé/);
    expect(
      (await rpc(db, "liens_srv_bureau_fichier", { _compte: CHARGE, _fichier: garde.id })).chemin,
    ).toBe(garde.chemin);
    await refuse(
      () => rpc(db, "liens_srv_bureau_fichier", { _compte: AUTRE, _fichier: garde.id }),
      /droits insuffisants/,
    );
  });
});

describe("une autre affaire", () => {
  it("ne voit rien de la demande", async () => {
    await creerLien(db, "commande");
    expect(
      (await rpc(db, "liens_srv_liste", { _compte: AUTRE, _affaire: VOISINE })).demandes,
    ).toEqual([]);
  });
});
