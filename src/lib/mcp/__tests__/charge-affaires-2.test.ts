import { describe, expect, it, vi } from "vitest";
import { chercherEntreprises, INDISPONIBLE, versEntreprise } from "../entreprises";
import { cheminJustificatif, readSuivi, runSuivi, suiviReadEnabled, suiviWriteEnabled, suiviWriteSchemas } from "../suivi";
import { PAS_PRETE, REFUS_AUTONOMIE } from "../charge-affaires";
import { aRecontacter, csv, doublonsClients, montantDemande, nomComparable, refusDemande } from "@/lib/suivi-commercial";
import { z } from "zod";

type Reponse = { data: unknown; error: unknown };
/** Requête chaînable : toute méthode rend la requête, l'attente rend la réponse ; les filtres sont notés. */
function requete(reponse: Reponse, appels: unknown[][]) {
  const q: any = new Proxy({}, { get: (_t, m: string) => m === "then" ? (ok: (r: Reponse) => unknown) => Promise.resolve(reponse).then(ok)
    : (...a: unknown[]) => { appels.push([m, ...a]); return ["maybeSingle", "single"].includes(m) ? Promise.resolve(reponse) : q; } });
  return q;
}
const CAPS = ["api.mcp", "api.mcp.write", "clients.view", "clients.update", "devis.rediger", "devis.view", "action.edit_opportunite", "section.affaires", "section.pipeline_opportunites", "opportunites.read.all"];
function contexte(tables: Record<string, Reponse> = {}, rpcs: Record<string, Reponse> = {}, caps = CAPS) {
  const appels: unknown[][] = [];
  const db = {
    from: vi.fn((t: string) => requete(tables[t] ?? { data: [], error: null }, appels)),
    rpc: vi.fn((n: string) => Promise.resolve(rpcs[n] ?? (n === "mcp_charge_affaires_2_prete" ? { data: true, error: null }
      : n === "mcp_assert_write" ? { data: "x", error: null } : n === "mcp_write_preview" ? { data: { confirmation_id: "c1" }, error: null } : { data: null, error: null }))),
  };
  const ctx = { db, userId: "00000000-0000-0000-0000-000000000001", clientId: "claude", caps: new Set(caps), writeScopes: new Set(caps), canWrite: true } as any;
  return { ctx, db, appels };
}
const corps = (r: any) => JSON.parse(r.content[0].text);
const AFF = { id: "11111111-1111-1111-1111-111111111111", numero: "6001", nom: "Chantier fictif", client: "Société Fictive", phase: "signe", statut_opportunite: null, archived_at: null, updated_at: "2026-01-01" };
const DEVIS = "22222222-2222-2222-2222-222222222222";
const etatFacturation = (extra: Record<string, unknown> = {}) => ({ data: { empreinte: "e", affaire: { ...AFF }, client: { id: "c", nom: "Société Fictive", emails_facturation: [], siren_present: false },
  devis: [{ id: DEVIS, numero: "6001-01-R1", version: 1, signe: true, net_ht: 1000 }], demandes: [], bons: [], ...extra }, error: null });

describe("Droits et garde-fous communs", () => {
  it("un compte sans droit (atelier : devis.view seul) n'a aucune écriture", () => {
    const { ctx } = contexte({}, {}, ["api.mcp", "devis.view", "section.affaires"]);
    for (const n of Object.keys(suiviWriteSchemas) as (keyof typeof suiviWriteSchemas)[]) expect(suiviWriteEnabled(ctx, n)).toBe(false);
    expect(suiviReadEnabled(ctx, "clients_suivi")).toBe(false);
    expect(suiviReadEnabled(ctx, "opportunites_perdues")).toBe(false);
  });
  it("autonomie refusée avant toute lecture ou écriture", async () => {
    const { ctx, db } = contexte();
    const r = await runSuivi(ctx, "facturation_demander", { affaire_id: AFF.id, nature: "total", mode: "autonomie" });
    expect(corps(r).error).toBe(REFUS_AUTONOMIE);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("base pas à jour (partie A ou B absente) : message habituel, rien d'écrit", async () => {
    for (const prete of [{ data: null, error: { code: "PGRST202", message: "Could not find the function" } }, { data: false, error: null }]) {
      const { ctx, db } = contexte({}, { mcp_charge_affaires_2_prete: prete });
      const r = await runSuivi(ctx, "budget_client_enregistrer", { affaire_id: AFF.id, montant_ht: 1, mode: "conversation" });
      expect(corps(r).error).toBe(PAS_PRETE);
      expect(db.rpc).not.toHaveBeenCalledWith("mcp_write_preview", expect.anything());
    }
  });
  it("lecture sur une base sans la partie A : message clair", async () => {
    const { ctx } = contexte({}, { facturation_suivi_lire: { data: null, error: { code: "PGRST202", message: "" } } });
    expect(corps(await readSuivi(ctx, "facturation_suivi", {})).error).toMatch(/attend une mise à jour de la base/);
  });
  it("pourcentage, taux et satisfaction bornés par le schéma", () => {
    const f = z.object(suiviWriteSchemas.facturation_demander);
    expect(f.safeParse({ affaire_id: AFF.id, nature: "acompte", pourcentage: 101, mode: "conversation" }).success).toBe(false);
    expect(f.safeParse({ affaire_id: AFF.id, nature: "acompte", pourcentage: 30, mode: "conversation" }).success).toBe(true);
    expect(z.object(suiviWriteSchemas.note_de_frais_creer).safeParse({ date_depense: "2026-01-01", fournisseur: "x", categorie: "repas", montant_ttc: 1, taux_tva: 19, mode: "conversation" }).success).toBe(false);
  });
});

describe("Facturation et stockage : refus dès l'aperçu", () => {
  const demander = (etat: Reponse, args: Record<string, unknown>) => {
    const c = contexte({ affaires: { data: AFF, error: null } }, { mcp_facturation_etat: etat });
    return runSuivi(c.ctx, "facturation_demander", { affaire_id: AFF.id, devis_id: DEVIS, nature: "acompte", mode: "conversation", ...args });
  };
  it("devis non signé", async () => {
    const r = await demander(etatFacturation({ devis: [{ id: DEVIS, numero: "x", version: 1, signe: false }] }), {});
    expect(corps(r).error).toMatch(/pas signé/);
  });
  it("somme des pourcentages au-delà de 100", async () => {
    const r = await demander(etatFacturation({ demandes: [{ id: "d", devis_id: DEVIS, nature: "acompte", pourcentage: 80, facturee_le: null }] }), { pourcentage: 30 });
    expect(corps(r).error).toMatch(/dépasse 100/);
  });
  it("aperçu : montant de la part et avertissements", async () => {
    const v = corps(await demander(etatFacturation(), { pourcentage: 30 }));
    expect(v.statut).toBe("preview");
    expect(v.montant_ht).toBe(300);
    expect(v.avertissements).toEqual(["Aucun bon de commande enregistré.", "Aucun e-mail de facturation sur la fiche client.", "Client sans SIREN."]);
  });
  it("chevauchement de périodes de stockage", async () => {
    const c = contexte({ affaires: { data: AFF, error: null } }, { mcp_stockage_etat: { data: { empreinte: "e", typologie: "stockage", periodes: [{ id: "p", debut: "2026-01-01", fin: "2026-03-31" }] }, error: null } });
    const r = await runSuivi(c.ctx, "stockage_periode_enregistrer", { affaire_id: AFF.id, debut: "2026-03-31", fin: "2026-06-30", mode: "conversation" });
    expect(corps(r).error).toMatch(/chevauche/);
  });
});

describe("Rappels, notes de frais et annuaire", () => {
  it("client en double refusé à la création d'un rappel", async () => {
    const c = contexte({ clients: { data: [{ id: "c", nom: "S.A.S. Dupont", actif: true }], error: null } }, { is_chef_or_admin: { data: true, error: null } });
    const r = await runSuivi(c.ctx, "rappel_commercial_enregistrer", { nouveau_client: { nom: "Dupont SAS" }, type: "prospect", objet: "x", mode: "conversation" });
    expect(corps(r).error).toMatch(/porte déjà ce nom/);
    expect(c.db.rpc).not.toHaveBeenCalledWith("mcp_write_preview", expect.anything());
  });
  it("mes notes de frais : filtrées sur le compte connecté, même administrateur", async () => {
    const c = contexte({ notes_de_frais: { data: [], error: null } });
    await readSuivi(c.ctx, "mes_notes_de_frais", {});
    expect(c.appels).toContainEqual(["eq", "user_id", c.ctx.userId]);
  });
  it("justificatif rangé dans le dossier du compte, comme l'écran", () => {
    expect(cheminJustificatif("u1", "a".repeat(64), "application/pdf")).toBe("u1/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.pdf");
  });
  const brut = { siren: "732829320", nom_raison_sociale: "SOCIÉTÉ FICTIVE", siege: { siret: "73282932000074", adresse: "1 RUE INVENTÉE 75001 PARIS", code_postal: "75001", libelle_commune: "PARIS" },
    etat_administratif: "A", nature_juridique: "5710", statut_diffusion: "O", dirigeants: [{ nom: "Personne" }] };
  it("annuaire : champs explicites, jamais les dirigeants, pas d'adresse d'entreprise individuelle", () => {
    const e = versEntreprise(brut)!;
    expect(e).toMatchObject({ siren: "732829320", tva_intracom: "FR44732829320", active: true, adresse: "1 RUE INVENTÉE 75001 PARIS" });
    expect(JSON.stringify(e)).not.toContain("Personne");
    expect(versEntreprise({ ...brut, nature_juridique: "1000" })!.adresse).toBeNull();
  });
  it("annuaire : panne ou délai dépassé, message clair", async () => {
    await expect(chercherEntreprises("x y", undefined, vi.fn().mockRejectedValue(new Error("timeout")) as never)).rejects.toThrow(INDISPONIBLE);
    const appel = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [brut] }) });
    expect(await chercherEntreprises("fictive", "75001", appel as never)).toHaveLength(1);
    expect(String(appel.mock.calls[0]?.[0])).toContain("per_page=10");
  });
});

describe("Règles pures du suivi", () => {
  it("doublons : SIREN, nom sans forme juridique ni accents, domaine professionnel seulement", () => {
    expect(nomComparable("S.A.S. Été Décor")).toBe("etedecor");
    const d = doublonsClients([
      { id: "1", nom: "Été Décor", siren: null, emails: ["a@gmail.com"], domaines_email: [] },
      { id: "2", nom: "ETE DECOR SARL", siren: null, emails: ["b@gmail.com"], domaines_email: [] },
      { id: "3", nom: "Autre", siren: null, emails: ["x@wetransfer.com"], domaines_email: [] },
      { id: "4", nom: "Zeta", siren: null, emails: ["y@wetransfer.com"], domaines_email: [] },
    ]);
    expect(d.get("1")).toEqual([{ id: "2", nom: "ETE DECOR SARL", raison: "meme_nom" }]);
    expect(d.has("3")).toBe(false);
  });
  it("à recontacter : rappel échu, ou six mois sans rien et aucune opportunité en cours", () => {
    const base = { siret_present: true, adresse_presente: true, mail_facturation_present: true, contact: {}, nb_opportunites: 1, nb_en_cours: 0, rappel_du: false,
      dernier_echange_le: null, derniere_commande_le: "2026-01-10", derniere_affaire: null };
    expect(aRecontacter(base, "2026-12-27")).toBe(true);
    expect(aRecontacter({ ...base, dernier_echange_le: "2026-11-01" }, "2026-12-27")).toBe(false);
    expect(aRecontacter({ ...base, nb_en_cours: 1 }, "2026-12-27")).toBe(false);
    expect(aRecontacter({ ...base, nb_opportunites: 0 }, "2026-12-27")).toBe(false);
  });
  it("facturation : une seule demande totale, solde = reste, CSV protégé", () => {
    expect(refusDemande([{ nature: "total", pourcentage: null }], "solde", null)).toMatch(/existe déjà/);
    expect(montantDemande(1000, "solde", null, [{ nature: "acompte", pourcentage: 30 }])).toBe(700);
    expect(csv(["a"], [["=1+1"], [1.5]])).toBe("\uFEFFa\r\n'=1+1\r\n1,5");
  });
});
