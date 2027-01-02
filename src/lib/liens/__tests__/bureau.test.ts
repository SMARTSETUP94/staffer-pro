/* eslint-disable @typescript-eslint/no-explicit-any -- Banc d'essai : réponses JSON libres. */
// Les gestes du bureau sur le vrai SQL : rien sans clic, chemins existants, fiche changée entre-temps, document changé.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import {
  AFFAIRE,
  allumer,
  CHARGE,
  CLIENT,
  COMMANDE,
  creerLien,
  DOC,
  DONNEES_ACCORD,
  DONNEES_COMMANDE,
  hash,
  monterLiens,
  REPONSE,
  rpc,
} from "./banc-liens";
import {
  doublureAdmin,
  doublureCompte,
  doublureMetier,
  PDF,
  PNG,
  type Stockage,
} from "./banc-serveur";

const banc = vi.hoisted(() => ({ admin: {} as any }));
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return banc.admin;
  },
}));

import * as bureau from "../bureau.server";
import { differences } from "../regles";

let db: PGlite;
const fichiers: Stockage = new Map();
let compte: ReturnType<typeof doublureCompte>;
const ctx = () => ({ compte: CHARGE, db: compte });
const un = async <T = any>(sql: string, args: unknown[] = []) =>
  (await db.query<{ v: T }>(sql, args)).rows[0]?.v as T;

const appels: Record<string, Record<string, unknown>[]> = {};
const metier = doublureMetier(() => db, appels);
const repondre = (empreinte: string, contenu: unknown) =>
  rpc(db, "liens_srv_repondre", {
    _empreinte: empreinte,
    _cle: randomUUID(),
    _contenu: contenu,
    _ip: "203.0.113.1",
  });

beforeAll(async () => {
  db = new PGlite();
  await monterLiens(db);
  banc.admin = doublureAdmin(() => db, fichiers);
}, 60_000);
afterAll(async () => {
  await db.close();
});
beforeEach(async () => {
  await allumer(db, "tous");
  compte = doublureCompte(() => db, fichiers, metier);
  fichiers.clear();
  fichiers.set(`affaires-photos/${AFFAIRE}/plan.pdf`, PDF("plan"));
  fichiers.set(`affaires-photos/${AFFAIRE}/teinte.png`, PNG);
  for (const k of Object.keys(appels)) delete appels[k];
  await db.exec(
    `DELETE FROM affaire_bons_commande WHERE numero <> 'BC-ANCIEN';
     DELETE FROM affaire_documents WHERE description IS NOT NULL;
     UPDATE clients SET raison_sociale='Maison Fictive SAS', adresse='1 rue Inventée', code_postal='75001', emails_facturation='{compta@fictive.test}';
     UPDATE compta_pieces SET promis_le=NULL; TRUNCATE liens_limites, compta_journal;`,
  );
});

/** Une commande répondue avec son bon de commande en PDF. */
async function commandeRepondue() {
  const l = await creerLien(db, "commande");
  const chemin = `recu/${l.id}/${randomUUID()}.pdf`;
  const f = await rpc(db, "liens_srv_fichier_reserver", {
    _empreinte: l.empreinte,
    _cle: randomUUID(),
    _mime: "application/pdf",
    _taille: 30,
    _sha: hash(chemin),
    _ip: "203.0.113.1",
  });
  fichiers.set(`liens-externes/${f.chemin}`, PDF("bon du client"));
  await repondre(l.empreinte, { ...REPONSE.commande, sans_bon: false, fichiers: [f.id] });
  return { ...l, fichier: f.id as string };
}
const etat = async () => ({
  bons: await un<number>("SELECT count(*)::int v FROM affaire_bons_commande"),
  documents: await un<number>(
    "SELECT count(*)::int v FROM affaire_documents WHERE deleted_at IS NULL",
  ),
  client: await un<string>("SELECT row_to_json(c)::text v FROM clients c"),
});

describe("créer un lien", () => {
  it("l'aperçu est la copie même ; les documents sont copiés à part, le jeton n'est gardé nulle part", async () => {
    const s = { affaireId: AFFAIRE, genre: "accord" as const, donnees: DONNEES_ACCORD };
    const a = await bureau.apercu(ctx(), s);
    if (!("copie" in a)) throw new Error(a.refus);
    const r = await bureau.creer(ctx(), { ...s, langue: "fr", jours: 21, vu: a.copie });
    if (!("jeton" in r)) throw new Error(r.refus);
    expect(r.jeton).toMatch(/^[0-9a-f]{64}$/);
    const copies = [...fichiers.keys()].filter((k) => k.startsWith("liens-externes/montre/"));
    expect(copies).toHaveLength(2);
    expect(
      await un("SELECT count(*)::int v FROM liens_demandes WHERE jeton_empreinte=$1", [r.jeton]),
    ).toBe(0);
    expect(compte.ecritures).toEqual([]);
  });
  it("une copie qui a changé depuis la relecture : refus, aucun fichier ne reste", async () => {
    const r = await bureau.creer(ctx(), {
      affaireId: AFFAIRE,
      genre: "accord",
      donnees: DONNEES_ACCORD,
      langue: "fr",
      jours: 21,
      vu: { projet: "autre" },
    });
    expect(r).toMatchObject({ refus: expect.stringMatching(/relecture/) });
    expect([...fichiers.keys()].filter((k) => k.startsWith("liens-externes/"))).toEqual([]);
  });
  it("un faux PDF dans les documents est refusé", async () => {
    fichiers.set(`affaires-photos/${AFFAIRE}/plan.pdf`, new TextEncoder().encode("<html>"));
    const s = { affaireId: AFFAIRE, genre: "accord" as const, donnees: DONNEES_ACCORD };
    const a = await bureau.apercu(ctx(), s);
    const r = await bureau.creer(ctx(), {
      ...s,
      langue: "fr",
      jours: 7,
      vu: (a as { copie: Record<string, unknown> }).copie,
    });
    expect(r).toMatchObject({ refus: expect.stringMatching(/lisible/) });
  });
});

describe("la commande", () => {
  it("rien n'est enregistré tant que personne ne clique", async () => {
    const avant = await etat();
    await commandeRepondue();
    const liste = (await bureau.liste(ctx(), AFFAIRE))!;
    expect(await etat()).toEqual(avant);
    expect(compte.ecritures).toEqual([]);
    // La réponse à côté de la fiche : une ligne par différence.
    const d = liste.demandes.find((x) => x.genre === "commande")!;
    if (liste.client?.etat !== "ok") throw new Error("fiche attendue");
    expect(differences(liste.client.fiche, d.reponses[0]!.contenu).map((x) => x.champ)).toEqual([
      "raison_sociale",
      "adresse",
      "code_postal",
      "tva_intracom",
      "emails_facturation",
    ]);
  });
  it("le clic enregistre le bon, range le fichier et ne change que les lignes cochées", async () => {
    const l = await commandeRepondue();
    const r = await bureau.enregistrerCommande(ctx(), {
      id: l.id,
      numero: "PO-77",
      mentions: "Stand 4, allée B",
      ranger: [l.fichier],
      client: [{ champ: "adresse", avant: "1 rue Inventée" }],
    });
    expect(r).toEqual({ ok: true, alerte: null });
    expect(appels["bon"]![0]).toMatchObject({
      _affaire_id: AFFAIRE,
      _numero: "PO-77",
      _mentions_facture: "Stand 4, allée B",
      _devis_id: DONNEES_COMMANDE.devis_id,
    });
    expect(appels["bon"]![0]!["_document_id"]).toBeTruthy();
    const client = await db.query("SELECT adresse, code_postal FROM clients WHERE id=$1", [CLIENT]);
    expect(client.rows).toEqual([{ adresse: "2 rue Neuve", code_postal: "75001" }]);
    expect(
      await un("SELECT filename v FROM affaire_documents WHERE description IS NOT NULL"),
    ).toMatch(/^recu-6094-/);
    expect(
      await un("SELECT enregistre->'champs' v FROM liens_demandes WHERE id=$1", [l.id]),
    ).toEqual(["adresse"]);
    expect(await bureau.enregistrerCommande(ctx(), vide(l.id))).toMatchObject({
      refus: expect.stringMatching(/déjà/),
    });
  });
  it("fiche client changée entre-temps : refus, rien n'est écrit", async () => {
    const l = await commandeRepondue();
    await db.exec("UPDATE clients SET adresse='9 rue Changée'");
    const avant = await etat();
    const r = await bureau.enregistrerCommande(ctx(), {
      id: l.id,
      numero: "PO-77",
      mentions: "",
      ranger: [l.fichier],
      client: [{ champ: "adresse", avant: "1 rue Inventée" }],
    });
    expect(r).toMatchObject({ refus: expect.stringMatching(/changé entre-temps/) });
    expect(await etat()).toEqual(avant);
    expect(compte.ecritures).toEqual([]);
  });
  it("numéro déjà pris, même avec une autre casse : refus avant tout dépôt", async () => {
    const l = await commandeRepondue();
    const avant = await etat();
    const r = await bureau.enregistrerCommande(ctx(), {
      ...vide(l.id),
      numero: "  bc-ancien  ",
      ranger: [l.fichier],
    });
    expect(r).toEqual({
      refus: "Le bon de commande bc-ancien est déjà enregistré sur cette affaire",
    });
    expect(await etat()).toEqual(avant);
    expect(appels["bon"]).toBeUndefined();
    expect(compte.ecritures).toEqual([]);
    expect([...fichiers.keys()].filter((k) => k.includes("/bons/"))).toEqual([]);
  });
  it("refus après le dépôt : la ligne et l'objet sont retirés, sans update direct du document", async () => {
    const l = await commandeRepondue();
    const avant = await etat();
    const original = metier.bon_commande_enregistrer;
    metier.bon_commande_enregistrer = async () => ({
      error: { message: "Le bon de commande PO-77 est déjà enregistré sur cette affaire" },
    });
    try {
      const r = await bureau.enregistrerCommande(ctx(), {
        ...vide(l.id),
        numero: "PO-77",
        ranger: [l.fichier],
      });
      expect(r).toMatchObject({ refus: expect.stringMatching(/déjà enregistré/) });
      expect(await etat()).toEqual(avant);
      expect(appels["soft_delete"]).toHaveLength(1);
      expect(compte.ecritures).toContain("rpc soft_delete_affaire_document");
      expect(compte.ecritures).not.toContain("update affaire_documents");
      expect(
        await un<number>(
          "SELECT count(*)::int v FROM affaire_documents WHERE description IS NOT NULL AND deleted_at IS NOT NULL",
        ),
      ).toBe(1);
      expect([...fichiers.keys()].filter((k) => k.includes("/bons/"))).toEqual([]);
    } finally {
      metier.bon_commande_enregistrer = original;
    }
  });
  it("si le retrait de la ligne échoue, le fichier reste et le refus le dit", async () => {
    const l = await commandeRepondue();
    const avant = await etat();
    const bonOriginal = metier.bon_commande_enregistrer;
    const retraitOriginal = metier.soft_delete_affaire_document;
    metier.bon_commande_enregistrer = async () => ({
      error: { message: "Le bon de commande PO-77 est déjà enregistré sur cette affaire" },
    });
    metier.soft_delete_affaire_document = async () => ({
      data: null,
      error: { message: "Retrait refusé" },
    });
    try {
      const r = await bureau.enregistrerCommande(ctx(), {
        ...vide(l.id),
        numero: "PO-77",
        ranger: [l.fichier],
      });
      expect(r).toMatchObject({
        refus: expect.stringContaining(
          "Le fichier reçu est resté dans les documents de l'affaire : retirez-le à la main.",
        ),
      });
      expect(await etat()).toEqual({ ...avant, documents: avant.documents + 1 });
      expect(compte.ecritures).not.toContain("update affaire_documents");
      expect([...fichiers.keys()].filter((k) => k.includes("/bons/"))).toHaveLength(1);
    } finally {
      metier.bon_commande_enregistrer = bonOriginal;
      metier.soft_delete_affaire_document = retraitOriginal;
    }
  });
});
const vide = (id: string) => ({ id, numero: "", mentions: "", ranger: [], client: [] });

describe("l'accord et la livraison", () => {
  it("un document changé ou supprimé depuis l'accord est signalé ; l'accord ne change pas", async () => {
    const s = { affaireId: AFFAIRE, genre: "accord" as const, donnees: DONNEES_ACCORD };
    const a = (await bureau.apercu(ctx(), s)) as { copie: Record<string, unknown> };
    const r = (await bureau.creer(ctx(), { ...s, langue: "fr", jours: 21, vu: a.copie })) as {
      id: string;
      jeton: string;
    };
    await repondre(hash(r.jeton), REPONSE.accord);
    const gardee = await un("SELECT contenu::text v FROM liens_reponses WHERE demande_id=$1", [
      r.id,
    ]);
    expect(await bureau.verifierFichiers(ctx(), r.id)).toEqual({ changes: [] });
    fichiers.set(`affaires-photos/${AFFAIRE}/plan.pdf`, PDF("plan modifié"));
    const plan = await un(
      "SELECT id v FROM liens_fichiers WHERE demande_id=$1 AND source_document_id=$2",
      [r.id, DOC.plan],
    );
    expect(await bureau.verifierFichiers(ctx(), r.id)).toEqual({ changes: [plan] });
    await db.exec(`UPDATE affaire_documents SET deleted_at=now() WHERE id='${DOC.brief}'`);
    expect(
      ((await bureau.verifierFichiers(ctx(), r.id)) as { changes: string[] }).changes,
    ).toHaveLength(2);
    expect(await un("SELECT contenu::text v FROM liens_reponses WHERE demande_id=$1", [r.id])).toBe(
      gardee,
    );
    await db.exec(`UPDATE affaire_documents SET deleted_at=NULL WHERE id='${DOC.brief}'`);
  });
  it("« Noter la date promise » : la dernière réponse seulement, et rien d'autre sur la commande", async () => {
    const l = await creerLien(db, "livraison");
    await repondre(l.empreinte, REPONSE.livraison);
    const premiere = await un<string>("SELECT id v FROM liens_reponses WHERE demande_id=$1", [
      l.id,
    ]);
    await repondre(l.empreinte, {
      type: "retard",
      date: "2027-02-09",
      raison: "Camion en panne",
      nom: "",
    });
    const commande = () =>
      un<string>("SELECT (to_jsonb(p) - 'maj_le' - 'promis_le')::text v FROM compta_pieces p");
    const promis = () => un<string | null>("SELECT promis_le::text v FROM compta_pieces");
    const avant = await commande();
    expect(await promis()).toBeNull();
    expect(await bureau.noterDatePromise(ctx(), l.id, premiere)).toMatchObject({
      refus: expect.stringMatching(/entre-temps/),
    });
    const derniere = await un<string>(
      "SELECT id v FROM liens_reponses WHERE demande_id=$1 ORDER BY cree_le DESC LIMIT 1",
      [l.id],
    );
    expect(await bureau.noterDatePromise(ctx(), l.id, derniere)).toEqual({ ok: true });
    expect(await promis()).toBe("2027-02-09");
    expect(await commande()).toBe(avant);
    // Gardé au journal de la comptabilité, au nom de la personne qui a cliqué.
    expect(
      await un("SELECT count(*)::int v FROM compta_journal WHERE piece_id=$1 AND par=$2", [
        COMMANDE,
        CHARGE,
      ]),
    ).toBe(1);
    // Aucun passage par les écritures générales de la comptabilité.
    expect(compte.ecritures).toEqual([]);
  });
  it("interrupteur éteint ou SQL absent : aucun droit, aucune liste", async () => {
    await allumer(db, "aucun");
    expect(await bureau.droits(ctx(), AFFAIRE)).toBeNull();
    expect(await bureau.liste(ctx(), AFFAIRE)).toBeNull();
    const complet = db;
    db = new PGlite();
    await db.exec("CREATE ROLE service_role");
    try {
      expect(await bureau.droits(ctx(), AFFAIRE)).toBeNull();
      expect(await bureau.liste(ctx(), AFFAIRE)).toBeNull();
    } finally {
      await db.close();
      db = complet;
    }
  }, 30_000);
});
