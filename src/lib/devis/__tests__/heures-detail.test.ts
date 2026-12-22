import { describe, it, expect } from "vitest";
import { calculerDevis } from "../calcul";
import { agregerRealise, detaillerHeures, ecartHeures, formatEcart, phaseHeure, type DetailLigne } from "../heures-detail";

const lignes: DetailLigne[] = [
  { id: "z", parent_id: null, type: "zone", quantite: 1, libelle: "Accueil" },
  { id: "o1", parent_id: "z", type: "objet", quantite: 4, libelle: "Comptoir" },
  { id: "o2", parent_id: "z", type: "objet", quantite: 1, libelle: "Totem" },
  { id: "s", parent_id: null, type: "chapitre_suivi", quantite: 1, libelle: null },
  { id: "p", parent_id: null, type: "chapitre_pose", quantite: 1, libelle: null },
  { id: "opt", parent_id: null, type: "option", quantite: 1, libelle: "Éclairage", option_incluse: false },
  { id: "oo", parent_id: "opt", type: "objet", quantite: 2, libelle: "Rampe" },
  { id: "inc", parent_id: null, type: "option", quantite: 1, libelle: "Vitrine", option_incluse: true },
];
const heures = [
  { ligne_id: "o1", heures: 10, par_unite: true, metier_id: 1, niveau: "standard", poste_libelle: "Construction", taux_vente: 50, cout_revient: 30 },
  { ligne_id: "o2", heures: 6, par_unite: false, metier_id: 1, niveau: "standard", poste_libelle: "Construction", taux_vente: 50, cout_revient: 30 },
  { ligne_id: "o1", heures: 8, par_unite: false, metier_id: 8, niveau: "standard", poste_libelle: "Plans BEM", taux_vente: 75, cout_revient: null },
  { ligne_id: "s", heures: 4, par_unite: true, metier_id: 8, niveau: "standard", poste_libelle: "Suivi de projet", taux_vente: 72.5, cout_revient: 40 },
  { ligne_id: "p", heures: 14, par_unite: false, metier_id: 6, niveau: "chef", poste_libelle: "Montage", taux_vente: 60, cout_revient: 35 },
  { ligne_id: "p", heures: 7, par_unite: false, metier_id: 6, niveau: "monteur", poste_libelle: "Montage", taux_vente: 50, cout_revient: 28, montant_force: 300 },
  { ligne_id: "p", heures: 3, par_unite: false, metier_id: 3, niveau: "standard", poste_libelle: "Peinture", taux_vente: 50, cout_revient: 30 },
  { ligne_id: "oo", heures: 5, par_unite: true, metier_id: 2, niveau: "standard", poste_libelle: "Métallerie", taux_vente: 55, cout_revient: 30 },
  { ligne_id: "inc", heures: 2, par_unite: false, metier_id: 2, niveau: "standard", poste_libelle: "Métallerie", taux_vente: 55, cout_revient: 30 },
];
const libres = [{ ligne_id: "o2", par_unite: false, heures_info: 1.5, metier_info_id: 7 }];

describe("détail des heures d'un devis", () => {
  const d = detaillerHeures(lignes, heures, libres, { avecCouts: true });

  it("total hors options non retenues, jours à 7 h, options à part", () => {
    // 40 + 6 + 8 + 4 + 14 + 7 + 3 + 2 (option retenue) + 1,5 (ligne libre) = 85,5 ; option non retenue 5 × 2 = 10
    expect(d.total).toBe(85.5);
    expect(d.jours).toBe(12.2);
    expect(d.options).toBe(10);
  });

  it("mêmes heures par métier que le calcul du devis", () => {
    const calc = calculerDevis(
      lignes, heures.map((h) => ({ ...h, taux_vente: h.taux_vente })), [],
      libres.map((f) => ({ ...f, quantite: 1, coefficient: 1 })),
    );
    expect(Object.fromEntries(d.metiers.map((m) => [m.cle, m.heures]))).toEqual(calc.heures_metier);
    expect(d.metiers.reduce((s, m) => s + (m.vente ?? 0), 0)).toBeCloseTo(calc.decomposition.main_oeuvre.vente, 2);
    expect(d.metiers.reduce((s, m) => s + (m.cout ?? 0), 0)).toBeCloseTo(calc.decomposition.main_oeuvre.cout, 2);
  });

  it("métiers triés par heures décroissantes avec leur part du total", () => {
    expect(d.metiers.map((m) => m.cle)).toEqual(["1", "6", "8", "3", "2", "7"]);
    expect(d.metiers[0]?.pct).toBe(53.8);
    expect(d.metiers.reduce((s, m) => s + m.pct, 0)).toBeCloseTo(100, 0);
  });

  it("détail par objet (zone › objet) et par niveau, du plus gros au plus petit", () => {
    const menuiserie = d.metiers.find((m) => m.cle === "1");
    expect(menuiserie?.objets).toEqual([
      { ligne_id: "o1", chemin: "Accueil › Comptoir", heures: 40 },
      { ligne_id: "o2", chemin: "Accueil › Totem", heures: 6 },
    ]);
    const montage = d.metiers.find((m) => m.cle === "6");
    expect(montage?.niveaux).toEqual([{ libelle: "Montage · chef", heures: 14 }, { libelle: "Montage · monteur", heures: 7 }]);
    expect(montage?.objets[0]?.chemin).toBe("Pose");
    expect(d.metiers.find((m) => m.cle === "8")?.niveaux.map((n) => n.libelle)).toEqual(["Plans BEM · standard", "Suivi de projet · standard"]);
  });

  it("coût et vente par métier, montant saisi prioritaire, coût manquant signalé", () => {
    const montage = d.metiers.find((m) => m.cle === "6");
    expect(montage?.vente).toBe(14 * 60 + 300);
    expect(montage?.cout).toBe(14 * 35 + 7 * 28);
    expect(d.metiers.find((m) => m.cle === "8")?.coutIncomplet).toBe(true);
    expect(montage?.coutIncomplet).toBe(false);
  });

  it("sans le droit coûts, aucun montant n'est calculé", () => {
    const sans = detaillerHeures(lignes, heures, libres);
    expect(sans.metiers.every((m) => m.cout === null && m.vente === null && !m.coutIncomplet)).toBe(true);
    expect(sans.total).toBe(d.total);
  });

  it("regroupement par phase : le chapitre fait foi, sinon le métier", () => {
    expect(phaseHeure("chapitre_pose", 3)).toBe("logistique");
    expect(phaseHeure("objet", 8)).toBe("be");
    expect(phaseHeure("objet", 7)).toBe("logistique");
    expect(phaseHeure("objet", null)).toBe("autre");
    // BE : 8 + 4 ; fabrication : 46 + 2 ; logistique-montage : 14 + 7 + 3 (peinture en pose) + 1,5
    expect(d.phases.map((p) => [p.phase, p.heures])).toEqual([["be", 12], ["fabrication", 48], ["logistique", 25.5]]);
    expect(d.phases.reduce((s, p) => s + p.heures, 0)).toBe(d.total);
  });

  it("devis sans heure", () => {
    const v = detaillerHeures(lignes, [], []);
    expect(v).toEqual({ total: 0, jours: 0, options: 0, metiers: [], phases: [] });
  });
});

describe("heures réalisées", () => {
  it("compte les heures soumises et validées, sans brouillon, rejet ni autre devis", () => {
    const r = agregerRealise([
      { metier_id: 1, heures_reelles: 20, statut: "valide" },
      { metier_id: 1, heures_reelles: 5.5, statut: "soumis", devis_id: "d1" },
      { metier_id: 1, heures_reelles: 9, statut: "brouillon" },
      { metier_id: 1, heures_reelles: 9, statut: "rejete" },
      { metier_id: 1, heures_reelles: 9, statut: "valide", devis_id: "autre" },
      { metier_id: null, heures_reelles: 2, statut: "valide" },
      { metier_id: 6, heures_reelles: null, statut: "valide" },
    ], "d1");
    expect(r).toEqual({ total: 27.5, parMetier: { "1": { realise: 25.5, valide: 20 }, aucun: { realise: 2, valide: 2 } } });
  });

  it("écart = réalisé − prévu", () => {
    expect(ecartHeures(46, 25.5)).toBe(-20.5);
    expect(ecartHeures(12, 15)).toBe(3);
    expect(formatEcart(3)).toBe("+3 h");
    expect(formatEcart(-20.5)).toBe("−20,5 h");
    expect(formatEcart(0)).toBe("0 h");
  });
});
