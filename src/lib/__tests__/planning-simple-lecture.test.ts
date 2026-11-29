// Lecture du Planning atelier : seuls les devis utiles sont relus, sans changer les barres ni la charge hebdomadaire.
// Données entièrement fictives ; la base est simulée avec un délai par appel.
import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { lirePlanningSimpleAvec, chantiersUtiles, PAQUET_DEVIS } from "@/lib/planning-simple.server";
import { chargeHebdomadaire, proposerPeriodeAtelier } from "@/lib/planning-barres";

const DELAI_DEVIS = 77, DELAI_LEGER = 12, DELAI_TABLE = 25;
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
const uid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

function jeu() {
  const affaires = [], periodes = [], roles = [], etapes = [], devis = [], be = [];
  const heures: Record<string, Record<string, number>> = {};
  for (let i = 1; i <= 73; i++) {
    const id = uid(i);
    // 1–8 période par métier, 9–12 période globale, 13–18 concepteur BE, 19–24 départ logistique, 25–29 date de montage, 30–73 rien.
    affaires.push({ id, numero: i <= 40 ? `6${String(100 + i)}` : `4${String(100 + i)}`, nom: `Chantier fictif ${i}`, phase: i % 3 ? "signe" : "opportunite", statut: "en_cours", statut_opportunite: i % 3 ? "gagne" : "presque_gagne",
      date_montage: i >= 25 && i <= 29 ? "2027-02-15" : null, atelier_date_debut: i >= 9 && i <= 12 ? "2027-01-11" : null, atelier_date_fin: i >= 9 && i <= 12 ? "2027-01-22" : null, atelier_heures_prevues: null });
    if (i <= 8) for (const m of [1, 3]) periodes.push({ id: uid(1000 + i * 10 + m), affaire_id: id, metier_id: m, date_debut: "2027-01-04", date_fin: "2027-01-15", heures_prevues: i % 2 ? null : 40 });
    if (i >= 13 && i <= 18) roles.push({ id: uid(2000 + i), affaire_id: id, employe_id: uid(9001), date_debut: "2027-01-04", date_fin: "2027-01-08" });
    if (i >= 19 && i <= 24) etapes.push({ id: uid(3000 + i), affaire_id: id, type: "chargement", date_debut: "2027-02-01" });
    const valide = i % 4 !== 0;
    devis.push({ id: uid(5000 + i), affaire_id: id, numero: `D-FICTIF-${i}`, version: 1, created_at: "2026-11-01", statut_redaction: valide ? "valide" : "brouillon" });
    if (valide && i % 3) be.push({ affaire_id: id, heures_be: 10 + i });
    heures[uid(5000 + i)] = { "1": 80 + i, "3": 24 + i, "8": 6 };
  }
  const metiers = [{ id: 1, code: "construction", libelle: "Construction", capacite_jour: 4 }, { id: 3, code: "peinture", libelle: "Peinture", capacite_jour: 2 }];
  return { affaires, periodes, roles, etapes, devis, be, heures, metiers };
}

function fausseBase(j: ReturnType<typeof jeu>) {
  const appels = { devis_lire: 0, devis_heures_be_net: 0, simultanes: 0, max: 0 };
  const tables: Record<string, unknown[]> = { affaires: j.affaires, metiers: j.metiers, affaire_planning_metier: j.periodes, affaire_roles: j.roles, role_referents: [], affaire_etapes_logistiques: j.etapes, devis: j.devis };
  const db = {
    from(table: string) {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "is", "not", "order", "limit", "eq", "in", "neq"]) q[m] = () => q;
      q["then"] = (ok: (v: unknown) => unknown) => attendre(DELAI_TABLE).then(() => ok({ data: tables[table] ?? [], error: null }));
      return q;
    },
    async rpc(nom: string, args?: { _devis_id?: string }) {
      if (nom === "devis_lire") {
        appels.devis_lire++; appels.simultanes++; appels.max = Math.max(appels.max, appels.simultanes);
        await attendre(DELAI_DEVIS); appels.simultanes--;
        return { data: { calcul: { heures_metier: j.heures[args?._devis_id ?? ""] } }, error: null };
      }
      await attendre(DELAI_LEGER);
      if (nom === "devis_charge_be") return { data: j.be, error: null };
      if (nom === "devis_heures_be_net") { appels.devis_heures_be_net++; return { data: 7, error: null }; }
      return { data: true, error: null };
    },
  };
  return { db: db as unknown as SupabaseClient<Database>, appels };
}

/** Lecture d'avant l'optimisation : tous les devis, par paquets de 5 (copie de référence). */
async function ancienneLecture(db: SupabaseClient<Database>, j: ReturnType<typeof jeu>) {
  await Promise.all([db.rpc("planning_atelier_ecriture_autorisee"), db.rpc("user_has_cap", { _cap: "planning.pilotage" }), db.rpc("user_has_cap", { _cap: "section.affaires" })]);
  await Promise.all(["affaires", "metiers", "affaire_planning_metier", "affaire_roles", "role_referents", "affaire_etapes_logistiques", "devis"].map((t) => db.from(t as "metiers").select("id")));
  const be = await db.rpc("devis_charge_be", { _affaire_ids: j.affaires.map((a) => a.id) });
  const charges: Record<string, { heures: Record<string, number>; be: number; estimation: boolean; numero: string }> = {};
  const entries = j.affaires.map((a) => [a.id, j.devis.find((d) => d.affaire_id === a.id)!] as const);
  for (let i = 0; i < entries.length; i += 5) await Promise.all(entries.slice(i, i + 5).map(async ([id, d]) => {
    const r = await db.rpc("devis_lire", { _devis_id: d.id });
    const h = (r.data as unknown as { calcul: { heures_metier: Record<string, number> } }).calcul.heures_metier;
    const c = (be.data ?? []).find((x) => x.affaire_id === id);
    const hb = c ? Number(c.heures_be) : Number((await db.rpc("devis_heures_be_net", { _devis_id: d.id })).data ?? 0);
    charges[id] = { heures: { ...h }, be: hb, estimation: !["valide", "transfere", "signe"].includes(d.statut_redaction), numero: d.numero };
  }));
  return charges;
}

type Charges = Awaited<ReturnType<typeof ancienneLecture>>;
/** Ce que la page tire des heures de devis : période proposée de chaque chantier et charge hebdomadaire par métier. */
function rendu(j: ReturnType<typeof jeu>, charges: Charges) {
  const depart = (id: string) => j.etapes.find((e) => e.affaire_id === id)?.date_debut ?? null;
  const barres = j.affaires.map((a) => {
    const c = charges[a.id]; const total = c ? Object.values(c.heures).reduce((s, n) => s + n, 0) : null;
    const prop = proposerPeriodeAtelier({ depart: depart(a.id), montage: a.date_montage, heures: total, capacite: c ? Math.max(1, ...Object.entries(c.heures).map(([k, h]) => (h > 0 ? j.metiers.find((m) => String(m.id) === k)?.capacite_jour ?? 1 : 1))) : null });
    return { id: a.id, debut: a.atelier_date_debut ?? prop?.debut ?? null, fin: a.atelier_date_fin ?? prop?.fin ?? null };
  });
  const charge = j.metiers.map((m) => ["2027-01-04", "2027-01-11", "2027-01-18"].map((lundi) => j.periodes.filter((p) => p.metier_id === m.id).map((p) =>
    chargeHebdomadaire({ debut: p.date_debut, fin: p.date_fin, heures: p.heures_prevues ?? (!charges[p.affaire_id]?.estimation ? charges[p.affaire_id]?.heures[String(m.id)] ?? 0 : 0) }, lundi, m.capacite_jour))));
  const heuresMetier = j.affaires.filter((a) => j.periodes.some((p) => p.affaire_id === a.id) || a.atelier_date_debut).map((a) => [a.id, charges[a.id]?.heures]);
  const be = j.affaires.map((a) => [a.id, charges[a.id]?.be, charges[a.id]?.estimation, charges[a.id]?.numero]);
  return { barres, charge, heuresMetier, be };
}

describe("lecture du Planning atelier", () => {
  it("retient les chantiers avec période, concepteur, départ ou montage", () => {
    const j = jeu();
    const utiles = chantiersUtiles(j);
    expect(utiles.size).toBe(29);
    expect(utiles.has(uid(30))).toBe(false);
  });

  it("lit moins de devis, par paquets de 8, avec les mêmes barres et la même charge hebdomadaire", async () => {
    const j = jeu();
    const avant = fausseBase(j); const t0 = performance.now();
    const anciennes = await ancienneLecture(avant.db, j); const dureeAvant = performance.now() - t0;
    const apres = fausseBase(j); const t1 = performance.now();
    const nouvelles = (await lirePlanningSimpleAvec(apres.db)).charges; const dureeApres = performance.now() - t1;
    console.info(`banc simulé — avant : ${avant.appels.devis_lire} devis lus, ${Math.round(dureeAvant)} ms ; après : ${apres.appels.devis_lire} devis lus, ${Math.round(dureeApres)} ms`);
    expect(avant.appels.devis_lire).toBe(73);
    expect(apres.appels.devis_lire).toBe(29);
    expect(apres.appels.max).toBe(PAQUET_DEVIS);
    expect(apres.appels.devis_heures_be_net).toBe(avant.appels.devis_heures_be_net);
    expect(rendu(j, nouvelles)).toEqual(rendu(j, anciennes));
    expect(Object.keys(nouvelles).sort()).toEqual(Object.keys(anciennes).sort());
    expect(dureeApres).toBeLessThan(dureeAvant * 0.6);
  });
});
