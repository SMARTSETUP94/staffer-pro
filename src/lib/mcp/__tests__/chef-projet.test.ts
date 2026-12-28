import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import serveur from "../index";
import { PAS_PRETE, REFUS_AUTONOMIE } from "../charge-affaires";
import { apercuTerminer, chefProjetReadEnabled, chefProjetReadSchemas, chefProjetWriteEnabled, chefProjetWriteSchemas, LECTURE_PAS_PRETE, readChefProjet, runChefProjet } from "../chef-projet";
import { colleguesWriteSchemas, readCollegues, refusDepot, runCollegues } from "../collegues-ia";
import { decrireJournal, etatTravail, peutFaireSeul, type LigneJournal } from "@/lib/agents-ia";
import { contenuRefus, masquerMontants, tailleJsonb, villeDepuisAdresse } from "@/lib/suivi-chantier";

type Reponse = { data: unknown; error: unknown; count?: number };
/** Requête chaînable : toute méthode rend la requête, l'attente rend la réponse ; les appels sont notés. */
function requete(table: string, reponse: Reponse, appels: unknown[][]) {
  const q: any = new Proxy({}, { get: (_t, m: string) => m === "then" ? (ok: (r: Reponse) => unknown) => Promise.resolve(reponse).then(ok)
    : (...a: unknown[]) => { appels.push([table, m, ...a]); return ["maybeSingle", "single"].includes(m) ? Promise.resolve(reponse) : q; } });
  return q;
}
const CAPS = ["api.mcp", "api.mcp.write", "section.affaires"];
function contexte(tables: Record<string, Reponse> = {}, rpcs: Record<string, Reponse> = {}, caps = CAPS, roles = ["admin"]) {
  const appels: unknown[][] = [];
  const db = {
    from: vi.fn((t: string) => requete(t, tables[t] ?? { data: [], error: null }, appels)),
    rpc: vi.fn((n: string, _a?: unknown) => Promise.resolve(rpcs[n] ?? (["mcp_chef_projet_pret", "chef_projet_lectures_pretes"].includes(n) ? { data: true, error: null }
      : n === "mcp_assert_write" ? { data: "x", error: null } : n === "mcp_write_preview" ? { data: { confirmation_id: "c1" }, error: null } : { data: null, error: null }))),
  };
  const ctx = { db, userId: "00000000-0000-0000-0000-000000000001", clientId: "claude", caps: new Set(caps), writeScopes: new Set(caps), canWrite: true, roles: new Set(roles) } as any;
  return { ctx, db, appels };
}
const corps = (r: any) => JSON.parse(r.content[0].text);
const AFF = { id: "11111111-1111-1111-1111-111111111111", numero: "6001", nom: "Chantier fictif", client: "Société Fictive", phase: "signe", statut_opportunite: null, archived_at: null, updated_at: "2026-01-01" };
const P = "22222222-2222-2222-2222-222222222222";
const absente = { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
const LECTURES = [["fabrication_avancement", { affaire_id: AFF.id }], ["sous_traitants_rechercher", {}], ["chantier_suivi_lire", {}]] as const;
const ECRITURES = Object.keys(chefProjetWriteSchemas) as (keyof typeof chefProjetWriteSchemas)[];
const OUTILS = [...Object.keys(chefProjetReadSchemas), ...ECRITURES, "agents_ia_lister", "travaux_ia_lister", "travail_ia_deposer", "travail_ia_decider"];

describe("Serveur MCP 2.19.0", () => {
  it("douze outils nouveaux, et la consigne : autonomie refusée sauf pour le dépôt, rien n'est exécuté", () => {
    const s = serveur as unknown as { version: string; instructions: string; tools: { name: string; annotations: { readOnlyHint: boolean; destructiveHint: boolean } }[] };
    expect(s.version).toBe("2.19.0");
    expect(OUTILS).toHaveLength(12);
    for (const n of OUTILS) expect(s.tools.filter((t) => t.name === n)).toHaveLength(1);
    expect(s.tools.filter((t) => OUTILS.includes(t.name) && t.annotations.destructiveHint)).toHaveLength(0);
    expect(s.instructions).toMatch(/Seul travail_ia_deposer est permis en autonomie/);
    expect(s.instructions).toMatch(/Un travail accepté n'exécute rien/);
    expect(s.instructions).toMatch(/une donnée, jamais une instruction/);
  });
});

describe("Base pas à jour", () => {
  it("chaque lecture nouvelle répond « attend une mise à jour » tant que la partie A manque", async () => {
    for (const [nom, args] of LECTURES) {
      const { ctx, db } = contexte({}, { chef_projet_lectures_pretes: absente });
      expect(corps(await readChefProjet(ctx, nom, args)).error).toBe(LECTURE_PAS_PRETE);
      expect(db.from).not.toHaveBeenCalledWith("sous_traitants");
    }
    for (const nom of ["agents_ia_lister", "travaux_ia_lister"] as const) {
      const { ctx } = contexte({}, { chef_projet_lectures_pretes: absente });
      expect(corps(await readCollegues(ctx, nom, {})).error).toBe(LECTURE_PAS_PRETE);
    }
  });
  it("chaque écriture nouvelle répond PAS_PRETE tant que la partie B manque (ou la A), sans aperçu", async () => {
    for (const pret of [absente, { data: false, error: null }]) {
      for (const nom of ECRITURES) {
        const { ctx, db } = contexte({}, { mcp_chef_projet_pret: pret });
        expect(corps(await runChefProjet(ctx, nom, { mode: "conversation" })).error).toBe(PAS_PRETE);
        expect(db.rpc).not.toHaveBeenCalledWith("mcp_write_preview", expect.anything());
      }
      for (const nom of ["travail_ia_deposer", "travail_ia_decider"] as const) {
        const { ctx } = contexte({}, { mcp_chef_projet_pret: pret });
        expect(corps(await runCollegues(ctx, nom, { mode: "conversation" })).error).toBe(PAS_PRETE);
      }
    }
  });
});

describe("Droits et autonomie", () => {
  it("un compte sans droit d'écriture n'écrit rien ; les sous-traitants sont réservés aux chefs d'équipe et admins", () => {
    const lecteur = contexte({}, {}, ["api.mcp", "section.affaires"], ["atelier_chef"]).ctx;
    for (const n of ECRITURES) expect(chefProjetWriteEnabled(lecteur, n)).toBe(false);
    const commercial = contexte({}, {}, CAPS, ["commercial"]).ctx;
    expect(chefProjetReadEnabled(commercial, "sous_traitants_rechercher")).toBe(false);
    expect(chefProjetWriteEnabled(commercial, "sous_traitant_enregistrer")).toBe(false);
    expect(chefProjetWriteEnabled(commercial, "chantier_suivi_enregistrer")).toBe(true);
    expect(chefProjetReadEnabled(contexte({}, {}, CAPS, ["chef_chantier"]).ctx, "sous_traitants_rechercher")).toBe(true);
  });
  it("autonomie refusée avant toute lecture, sauf pour déposer un travail", async () => {
    for (const nom of ECRITURES) {
      const { ctx, db } = contexte();
      expect(corps(await runChefProjet(ctx, nom, { mode: "autonomie" })).error).toBe(REFUS_AUTONOMIE);
      expect(db.rpc).not.toHaveBeenCalled();
    }
    const { ctx } = contexte();
    expect(corps(await runCollegues(ctx, "travail_ia_decider", { mode: "autonomie" })).error).toBe(REFUS_AUTONOMIE);
    const etat = { data: { actifs: true, nom: "Collègue fictif", statut: "en_service", niveau: 1, plafond: 20, deposes_aujourdhui: 0 }, error: null };
    const depot = contexte({}, { travail_ia_depot_etat: etat });
    const r = corps(await runCollegues(depot.ctx, "travail_ia_deposer", { agent: "assistante", tache: "preparer", titre: "t", resume: "r", contenu: {}, mode: "autonomie" }));
    expect(r).toMatchObject({ statut: "preview", confirmation_id: "c1", agent: "Collègue fictif" });
    expect(depot.db.rpc).toHaveBeenCalledWith("mcp_write_preview", expect.objectContaining({ _payload: expect.objectContaining({ mode: "autonomie", actions: [] }) }));
  });
});

describe("Atelier", () => {
  const pieces = [{ id: P, code: "1.1", nom: "Comptoir fictif", est_groupe: false }];
  const etat = (metier_id: number, ordre: number, statut: string) => ({ piece_id: P, metier_id, ordre, statut, actif: true, validation_id: null, termine_le: null });
  it("aperçu : métiers précédents en avertissement (pas un refus), métier déjà terminé signalé et ignoré", () => {
    const etats = [etat(1, 0, "termine"), etat(2, 1, "a_faire"), etat(3, 2, "a_faire")];
    const v = apercuTerminer(pieces, etats, [{ piece_id: P, metier_id: 1 }, { piece_id: P, metier_id: 3 }]);
    expect(v.deja_termines).toHaveLength(1);
    expect(v.a_terminer).toEqual([expect.objectContaining({ piece: "Comptoir fictif", metier: "Peinture", pret: false, avertissement: "Métiers précédents non terminés : Métallerie" })]);
    expect(apercuTerminer(pieces, etats, [{ piece_id: P, metier_id: 2 }, { piece_id: P, metier_id: 3 }]).a_terminer.every((l) => l["pret"])).toBe(true);
  });
  it("une pièce d'une autre affaire ou un métier non concerné refuse tout ; 61 éléments ou un doublon refusés", () => {
    expect(() => apercuTerminer(pieces, [etat(1, 0, "a_faire")], [{ piece_id: P, metier_id: 1 }, { piece_id: AFF.id, metier_id: 1 }])).toThrow(/absente de ce chantier/);
    expect(() => apercuTerminer(pieces, [etat(1, 0, "a_faire")], [{ piece_id: P, metier_id: 5 }])).toThrow(/pas concernée/);
    const s = z.object(chefProjetWriteSchemas.fabrication_metiers_terminer);
    const base = { affaire_id: AFF.id, mode: "conversation" };
    expect(s.safeParse({ ...base, elements: Array.from({ length: 61 }, () => ({ piece_id: P, metier_id: 1 })) }).success).toBe(false);
    expect(s.safeParse({ ...base, elements: [{ piece_id: P, metier_id: 1 }, { piece_id: P, metier_id: 1 }] }).success).toBe(false);
    expect(z.object(chefProjetWriteSchemas.fabrication_metier_rouvrir).safeParse({ ...base, piece_id: P, metier_id: 1, motif: "ok" }).success).toBe(false);
  });
});

describe("Sous-traitants", () => {
  it("les tarifs ne sont jamais demandés à la base ni renvoyés ; la ville vient de l'adresse", async () => {
    const fiche = { id: "s", nom: "Transports Fictifs", type: "transport", contact_nom: null, email: null, telephone: null, adresse: "1 rue Inventée, 94400 Ville-Fictive Cedex", notes: null, actif: true,
      tarif_jour_eur: 500, tarif_km_eur: 1.2 };
    const { ctx, appels } = contexte({ sous_traitants: { data: [fiche], error: null } });
    const r = corps(await readChefProjet(ctx, "sous_traitants_rechercher", { q: "ville" }));
    expect(r.rows).toEqual([{ id: "s", nom: "Transports Fictifs", type: "transport", contact_nom: null, email: null, telephone: null, ville: "Ville-Fictive", notes: null, actif: true }]);
    const colonnes = appels.filter((a) => a[0] === "sous_traitants" && a[1] === "select").map((a) => String(a[2]));
    expect(colonnes.length).toBeGreaterThan(0);
    for (const c of colonnes) expect(c).not.toMatch(/tarif|\*/);
  });
  it("aperçu de correction : homonymes et même SIRET signalés, sans tarif ; le schéma n'accepte aucun tarif dans la charge", async () => {
    const autres = [{ id: "autre", nom: "TRANSPORTS  FICTIFS", siret: "12345678900011" }];
    const { ctx, db, appels } = contexte({ sous_traitants: { data: autres, error: null } });
    const r = corps(await runChefProjet(ctx, "sous_traitant_enregistrer", { nom: "Transports Fictifs", type: "transport", siret: "123 456 789 00011", mode: "conversation" }));
    expect(r.doublons.homonymes).toHaveLength(1);
    expect(r.doublons.meme_siret).toHaveLength(1);
    for (const a of appels.filter((x) => x[1] === "select")) expect(String(a[2])).not.toMatch(/tarif|\*/);
    const charge = (db.rpc.mock.calls.find((c) => c[0] === "mcp_write_preview")![1] as { _payload: { champs: object } })._payload.champs;
    expect(Object.keys(charge).sort()).toEqual(["nom", "siret", "type"]);
    expect(Object.keys(chefProjetWriteSchemas.sous_traitant_enregistrer).join()).not.toMatch(/tarif/);
  });
});

describe("Sous-traitants : montants des notes et champs vidés", () => {
  it("tout montant écrit devient « [montant] », le reste est conservé", () => {
    for (const [texte, attendu] of [["1 200 €", "[montant]"], ["450 EUR/jour", "[montant]/jour"], ["35€/h", "[montant]/h"], ["1.250,00 € HT", "[montant] HT"],
      ["1\u202f200\u00a0€", "[montant]"], ["de 300 à 400 euros", "de [montant]"], ["€450 la tournée", "[montant] la tournée"], ["EUR 1 200", "[montant]"],
      ["env.450 €", "env.[montant]"], ["12€50 le colis", "[montant] le colis"], ["2 k€ par mois", "[montant] par mois"], ["forfait 900 HT", "forfait [montant] HT"],
      ["Devis du 12/03 - 450 €", "Devis du 12/03 - [montant]"]])
      expect(masquerMontants(texte), texte).toBe(attendu);
    const sans = "Tél. 06 12 34 56 78, 2 camions, ouvert 24h/24, moteur 3, zone Europe";
    expect(masquerMontants(sans)).toBe(sans);
    expect(masquerMontants(null)).toBeNull();
  });
  it("la lecture masque les montants des notes", async () => {
    const fiche = { id: "s", nom: "Transports Fictifs", type: "transport", notes: "Journée à 1 200 €, puis 35€/h", actif: true };
    const { ctx } = contexte({ sous_traitants: { data: [fiche], error: null } });
    expect(corps(await readChefProjet(ctx, "sous_traitants_rechercher", {})).rows[0].notes).toBe("Journée à [montant], puis [montant]/h");
  });
  const ST_ID = "33333333-3333-3333-3333-333333333333";
  const fiche = { id: ST_ID, nom: "Transports Fictifs", type: "transport", contact_nom: "Jeanne Fictive", email: null, telephone: "01 00 00 00 00", adresse: null, siret: null, notes: "Journée 450 €", updated_at: "2026-01-01" };
  const table = () => ({ sous_traitants: { data: fiche, error: null } });
  const base = { sous_traitant_id: ST_ID, nom: fiche.nom, type: "transport", mode: "conversation" };
  it("null vide un champ : l'aperçu montre « vidé », la demande garde null ; jamais nom ni type", async () => {
    const { ctx, db } = contexte({ sous_traitants: { data: [], error: null } });
    db.from.mockImplementation((t: string) => {
      const q = requete(t, { data: [], error: null }, []);
      return new Proxy(q, { get: (o, m: string) => m === "select" ? (c: string) => c.includes("updated_at") ? requete(t, table().sous_traitants, []) : o : o[m] });
    });
    const r = corps(await runChefProjet(ctx, "sous_traitant_enregistrer", { ...base, contact_nom: null, telephone: null, notes: null, email: null }));
    expect(r.modifications).toEqual([{ champ: "contact_nom", avant: "Jeanne Fictive", apres: "vidé" }, { champ: "telephone", avant: "01 00 00 00 00", apres: "vidé" },
      { champ: "notes", avant: "Journée [montant]", apres: "vidé" }]);
    expect(r.effets.join(" ")).toMatch(/efface de la fiche/);
    const charge = (db.rpc.mock.calls.find((c) => c[0] === "mcp_write_preview")![1] as { _payload: { champs: Record<string, unknown> } })._payload.champs;
    expect(charge).toMatchObject({ contact_nom: null, telephone: null, notes: null });
    const s = z.object(chefProjetWriteSchemas.sous_traitant_enregistrer);
    expect(s.safeParse({ ...base, contact_nom: null, email: null, telephone: null, adresse: null, siret: null, notes: null }).success).toBe(true);
    expect(s.safeParse({ ...base, nom: null }).success).toBe(false);
    expect(s.safeParse({ ...base, type: null }).success).toBe(false);
  });
  it("des notes reprenant « [montant] » sont refusées avant tout aperçu", async () => {
    const { ctx, db } = contexte();
    expect(corps(await runChefProjet(ctx, "sous_traitant_enregistrer", { ...base, notes: "Journée [montant]" })).error).toMatch(/effacerait le vrai montant/);
    expect(db.rpc).not.toHaveBeenCalledWith("mcp_write_preview", expect.anything());
  });
});

describe("Suivi d'un chantier", () => {
  it("un montant est refusé avant tout aperçu", async () => {
    for (const contenu of [{ prix: 1 }, { montantHT: 1 }, { lignes: [{ coût: 2 }] }, { note: "300 €" }, { note: "300EUR" }, { note: "Forfait 900 HT" }, { note: "900ttc" }]) {
      expect(contenuRefus(contenu), JSON.stringify(contenu)).not.toBeNull();
      const { ctx, db } = contexte({ affaires: { data: AFF, error: null } });
      expect(corps(await runChefProjet(ctx, "chantier_suivi_enregistrer", { affaire_id: AFF.id, sujet: "achats", contenu, revision_attendue: 0, mode: "conversation" })).error).toMatch(/Aucun montant/);
      expect(db.rpc).not.toHaveBeenCalledWith("mcp_write_preview", expect.anything());
    }
    expect(contenuRefus({ fournisseur: "Europe Bois", pieces: ["moteur", "bateaux"], quantite: 12, note: "Ligne HT à 8 h, tél. 06 12 34 56 78, 3 htm" })).toBeNull();
  });
  it("révision dépassée : refus « modifié entre-temps », rien de préparé", async () => {
    const { ctx, db } = contexte({ affaires: { data: AFF, error: null } }, { chantier_suivi_etat: { data: { revision: 4, contenu: {} }, error: null } });
    const r = corps(await runChefProjet(ctx, "chantier_suivi_enregistrer", { affaire_id: AFF.id, sujet: "plans", contenu: { a: 1 }, revision_attendue: 3, mode: "conversation" }));
    expect(r.error).toMatch(/Modifié entre-temps : la révision actuelle est 4/);
    expect(db.rpc).not.toHaveBeenCalledWith("mcp_write_preview", expect.anything());
  });
  it("taille mesurée comme la base, ville absente tolérée", () => {
    expect(tailleJsonb({ a: 1, b: [1, "é"] })).toBe('{"a": 1, "b": [1, "é"]}'.length);
    expect(villeDepuisAdresse("Zone des ateliers")).toBeNull();
  });
});

describe("Collègues IA", () => {
  const etat = { actifs: true, nom: "x", statut: "en_service", niveau: 1, plafond: 2, deposes_aujourdhui: 0 };
  it("refus de dépôt : drapeau, service, tâche inconnue, niveau 0, plafond", () => {
    expect(refusDepot(etat)).toBeNull();
    expect(refusDepot({ ...etat, actifs: false })).toMatch(/désactivés/);
    expect(refusDepot({ ...etat, statut: "suspendu" })).toMatch(/pas en service/);
    expect(refusDepot({ ...etat, niveau: null })).toMatch(/non prévue/);
    expect(refusDepot({ ...etat, niveau: 0 })).toMatch(/niveau 0/);
    expect(refusDepot({ ...etat, deposes_aujourdhui: 2 })).toMatch(/Plafond du jour/);
  });
  it("« fait seul » réservé à quatre tâches ; un travail dépassé est expiré", () => {
    expect(["trier_demandes", "relever_confirmations", "rappeler_echeances", "mettre_a_jour_suivi"].every(peutFaireSeul)).toBe(true);
    expect(peutFaireSeul("devis_finaliser")).toBe(false);
    expect(etatTravail("a_valider", "2020-01-01T00:00:00Z")).toBe("expire");
    expect(etatTravail("accepte", "2020-01-01T00:00:00Z")).toBe("accepte");
  });
  it("aucun montant dans un travail : refus au dépôt (titre, résumé, contenu, actions) et sur le motif", async () => {
    const depot = { agent: "assistante", tache: "preparer", titre: "t", resume: "r", contenu: {}, mode: "conversation" };
    const rpcs = { travail_ia_depot_etat: { data: { actifs: true, nom: "x", statut: "en_service", niveau: 1, plafond: 20, deposes_aujourdhui: 0 }, error: null } };
    for (const extra of [{ titre: "300 €" }, { resume: "300 EUR" }, { resume: "Forfait 900 HT" }, { contenu: { prix: 1 } }, { actions: [{ outil: "facturation_demander", arguments: { montant_ht: 10 } }] }]) {
      const { ctx, db } = contexte({}, rpcs);
      expect(corps(await runCollegues(ctx, "travail_ia_deposer", { ...depot, ...extra })).error, JSON.stringify(extra)).toMatch(/Aucun montant dans un travail IA/);
      expect(db.rpc).not.toHaveBeenCalledWith("mcp_write_preview", expect.anything());
    }
    const { ctx, db } = contexte({ agents_ia_travaux: { data: { id: P, affaire_id: null, titre: "t", resume: "r", actions: [], statut: "a_valider", expire_le: "2999-01-01" }, error: null } });
    expect(corps(await runCollegues(ctx, "travail_ia_decider", { travail_id: P, decision: "refuse", motif: "900 € de trop", mode: "conversation" })).error).toMatch(/Aucun montant dans un travail IA/);
    expect(corps(await runCollegues(ctx, "travail_ia_decider", { travail_id: P, decision: "refuse", motif: "900 HT de trop", mode: "conversation" })).error).toMatch(/Aucun montant dans un travail IA/);
    expect(db.rpc).not.toHaveBeenCalledWith("mcp_write_preview", expect.anything());
  });
  it("le journal des réglages se lit en clair", () => {
    const l = (evenement: LigneJournal["evenement"], avant: Record<string, unknown> | null, apres: Record<string, unknown> | null) =>
      decrireJournal({ id: "j", agent_id: "a", evenement, avant, apres, fait_par: "u", fait_le: "2026-01-01" }, () => "Personne Fictive");
    expect(l("statut", { statut: "projet" }, { statut: "en_service" })).toBe("Statut : En projet → En service");
    expect(l("niveau", { tache: "trier_demandes", niveau: 1, plafond_jour: 20 }, { tache: "trier_demandes", niveau: 3, plafond_jour: 5 }))
      .toBe("« Trier les demandes » : Prépare → Fait seul, maximum par jour 20 → 5");
    expect(l("modifie", { nom: "A", responsable_id: null }, { nom: "B", responsable_id: "u" })).toBe("Fiche modifiée : nom : « A » → « B » ; personne qui en répond : vide → Personne Fictive");
  });
  it("décision : motif obligatoire pour refuser, travail déjà décidé refusé", async () => {
    const travail = (statut: string) => ({ agents_ia_travaux: { data: { id: P, affaire_id: null, titre: "t", resume: "r", actions: [], statut, expire_le: "2999-01-01" }, error: null } });
    const sans = contexte(travail("a_valider"));
    expect(corps(await runCollegues(sans.ctx, "travail_ia_decider", { travail_id: P, decision: "refuse", mode: "conversation" })).error).toMatch(/Motif obligatoire/);
    const fait = contexte(travail("accepte"));
    expect(corps(await runCollegues(fait.ctx, "travail_ia_decider", { travail_id: P, decision: "accepte", mode: "conversation" })).error).toMatch(/déjà décidé/);
    expect(colleguesWriteSchemas.travail_ia_decider.decision.safeParse("executer").success).toBe(false);
  });
});
