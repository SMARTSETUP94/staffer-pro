import { describe, it, expect } from "vitest";
import { detaillerHeures, resumerSelection } from "../heures-detail";
import { casePhrase, motsConnus, SIGLES, construireTableau, couperObjets, feuillesTableau, nomFichierHeures, totalSelection, zonesDuMetier, type LigneTableau } from "../heures-tableau";

const lignes: LigneTableau[] = [
  { id: "z", parent_id: null, type: "zone", quantite: 1, libelle: "ACCUEIL ET SALON VIP", ordre: 1 },
  { id: "o2", parent_id: "z", type: "objet", quantite: 1, libelle: "Totem", ordre: 2 },
  { id: "o1", parent_id: "z", type: "objet", quantite: 4, libelle: "Jour - Comptoir", ordre: 1 },
  { id: "sous", parent_id: "o1", type: "objet", quantite: 1, libelle: "Tiroir", ordre: 1 },
  { id: "p", parent_id: null, type: "chapitre_pose", quantite: 1, libelle: "POSE ET INSTALLATION SUR SITE - DU 18 AU 23 JANVIER 2027", ordre: 2 },
  { id: "po", parent_id: "p", type: "objet", quantite: 1, libelle: "Nuit - Montage", ordre: 1 },
  { id: "seul", parent_id: null, type: "objet", quantite: 1, libelle: "Enseigne", ordre: 3 },
  { id: "opt", parent_id: null, type: "option", quantite: 1, libelle: "Éclairage", option_incluse: false, ordre: 4 },
  { id: "oo", parent_id: "opt", type: "objet", quantite: 2, libelle: "Rampe", ordre: 1 },
];
const heures = [
  { ligne_id: "o1", heures: 10, par_unite: true, metier_id: 1, taux_vente: 50, cout_revient: 30 },
  { ligne_id: "sous", heures: 3, par_unite: false, metier_id: 1, taux_vente: 50, cout_revient: 30 },
  { ligne_id: "o2", heures: 6, par_unite: false, metier_id: 1, taux_vente: 50, cout_revient: 30 },
  { ligne_id: "o1", heures: 8, par_unite: false, metier_id: 8, taux_vente: 75, cout_revient: null },
  { ligne_id: "p", heures: 14, par_unite: false, metier_id: 6, taux_vente: 60, cout_revient: 35 },
  { ligne_id: "po", heures: 20.25, par_unite: false, metier_id: 6, taux_vente: 60, cout_revient: 35 },
  { ligne_id: "seul", heures: 2, par_unite: false, metier_id: 1, taux_vente: 50, cout_revient: 30 },
  { ligne_id: "oo", heures: 5, par_unite: true, metier_id: 2, taux_vente: 55, cout_revient: 30 },
];
const libres = [{ ligne_id: "o2", par_unite: false, heures_info: 1.5, metier_info_id: 7 }];
const nom = (cle: string) => `M${cle}`;

describe("tableau complet des heures", () => {
  const t = construireTableau(lignes, heures, libres);
  const d = detaillerHeures(lignes, heures, libres, { avecCouts: true });

  it("total, total par métier et options égaux à ceux de l'onglet Heures", () => {
    expect(t.retenu.heures).toBe(d.total);
    expect(t.options.heures).toBe(d.options);
    for (const m of d.metiers) expect(t.retenu.parMetier[m.cle]).toBe(m.heures);
    expect(t.metiers.filter((m) => t.retenu.parMetier[m])).toEqual(d.metiers.map((m) => m.cle));
  });

  it("somme des objets = sous-total de zone ; somme des zones = total (en bas et à droite)", () => {
    for (const b of [t.retenu, t.options]) {
      expect(b.zones.reduce((s, z) => s + z.heures, 0)).toBeCloseTo(b.heures, 2);
      for (const z of b.zones) {
        expect(z.objets.reduce((s, o) => s + o.heures, 0)).toBeCloseTo(z.heures, 2);
        for (const m of t.metiers) expect(z.objets.reduce((s, o) => s + (o.parMetier[m] ?? 0), 0)).toBeCloseTo(z.parMetier[m] ?? 0, 2);
      }
    }
  });

  it("zones dans l'ordre du devis, objet sans répéter la zone, sous-ligne rattachée à son objet de premier niveau", () => {
    expect(t.retenu.zones.map((z) => z.id)).toEqual(["z", "p", "_sans_zone"]);
    const z = t.retenu.zones[0]!;
    expect(z.objets.map((o) => o.libelle)).toEqual(["Jour - Comptoir", "Totem"]);
    expect(z.objets[0]!.parMetier).toEqual({ "1": 43, "8": 8 });
    expect(t.retenu.zones[1]!.objets.map((o) => o.libelle)).toEqual(["(sans objet)", "Nuit - Montage"]);
    expect(t.retenu.zones[2]!.objets.map((o) => o.libelle)).toEqual(["Enseigne"]);
  });

  it("options non retenues à part, jamais dans le total", () => {
    expect(t.options.zones.map((z) => z.libelle)).toEqual(["Éclairage"]);
    expect(t.options.heures).toBe(10);
    expect(t.retenu.parMetier["2"]).toBeUndefined();
  });

  it("casse phrase pour les libellés tout en majuscules seulement ; Jour / Nuit inchangés", () => {
    expect(t.retenu.zones[1]!.libelle).toBe("Pose et installation sur site - du 18 au 23 janvier 2027");
    expect(t.retenu.zones[1]!.titre).toBe("POSE ET INSTALLATION SUR SITE - DU 18 AU 23 JANVIER 2027");
    expect(casePhrase("Accueil VIP")).toBe("Accueil VIP");
    expect(casePhrase("ÉTAGE DEUX")).toBe("Étage deux");
    expect(casePhrase("RDC")).toBe("RDC");
    expect(casePhrase("Jour - Pose du plafond RDC")).toBe("Jour - Pose du plafond RDC");
    expect(casePhrase("2027")).toBe("2027");
  });

  it("casse phrase : les sigles restent en majuscules", () => {
    expect(casePhrase("ZONE 2 - RDC, COULOIR, ASCENSEUR ET ESCALIER (h 2,20 à 3,25 m)")).toBe("Zone 2 - RDC, couloir, ascenseur et escalier (h 2,20 à 3,25 m)");
    expect(casePhrase("ZONE 3 - R+1, COULOIR PODIUM")).toBe("Zone 3 - R+1, couloir podium");
    expect(casePhrase("CLOISON BA13 ET PLAFOND M1 AU R-1, VUE 3D")).toBe("Cloison BA13 et plafond M1 au R-1, vue 3D");
    expect(casePhrase("PLANS BEM ET DÉCOUPE CNC DU MDF")).toBe("Plans BEM et découpe CNC du MDF");
    expect(casePhrase("ÉCLAIRAGE LED ET IMPRESSION UV SUR PVC")).toBe("Éclairage LED et impression UV sur PVC");
    expect(casePhrase("ACCÈS PMR, DTU, ERP ET SSI")).toBe("Accès PMR, DTU, ERP et SSI");
    expect(casePhrase("ENTRÉE DE L'ASCENSEUR ET PORTES B ET C")).toBe("Entrée de l'ascenseur et portes B et C");
    for (const x of ["RDC", "CP", "UV", "PVC", "MDF", "PMR", "BE", "BEM", "CNC", "LED", "DTU", "ERP", "SSI"]) expect(SIGLES).toContain(x);
  });

  it("casse phrase : noms propres et sigles déjà écrits ailleurs dans le devis", () => {
    const connus = motsConnus(["Livraison atelier - 25 rue Boissy d'Anglas", "Plateau de tournage – Vœux Edvance 2027", "Jour - Pose du châssis HSHC", "pose des portes", null]);
    expect([...connus.propres.values()].sort()).toEqual(["Anglas", "Boissy", "Edvance"]);
    expect(connus.sigles.has("hshc")).toBe(true);
    expect(casePhrase("POSE HSHC RUE BOISSY D'ANGLAS POUR EDVANCE", connus)).toBe("Pose HSHC rue Boissy d'Anglas pour Edvance");
    expect(casePhrase("POSE HSHC RUE BOISSY D'ANGLAS POUR EDVANCE")).toBe("Pose hshc rue boissy d'anglas pour edvance");
  });

  it("détail d'un métier : zones et objets par heures décroissantes, parts du métier et de la zone", () => {
    const z = zonesDuMetier(t, "1");
    expect(z.map((x) => [x.id, x.heures, x.pct])).toEqual([["z", 49, 96.1], ["_sans_zone", 2, 3.9]]);
    expect(z[0]!.objets.map((o) => [o.libelle, o.heures, o.pct])).toEqual([["Jour - Comptoir", 43, 87.8], ["Totem", 6, 12.2]]);
    expect(zonesDuMetier(t, "2")).toEqual([]);
  });

  it("les 5 plus gros objets puis « + N autres · X h »", () => {
    const objets = [9, 8, 7, 6, 5, 4, 3.5].map((heures, i) => ({ id: String(i), heures }));
    expect(couperObjets(objets)).toEqual({ visibles: objets.slice(0, 5), reste: { n: 2, heures: 7.5 } });
    expect(couperObjets(objets.slice(0, 6)).reste).toBeNull();
  });

  it("total de la sélection égal au bandeau « Sélection » (options comprises)", () => {
    const coches = new Set(["o1", "oo", "p"]);
    const s = totalSelection(t, coches);
    expect(s.heures).toBe(resumerSelection(lignes, heures, libres, coches)!.detail.total);
    expect(s.parMetier).toEqual({ "1": 43, "8": 8, "6": 14, "2": 10 });
  });

  it("export Excel : heures seulement sans le droit coûts, feuille coût / vente en plus avec", () => {
    const sans = feuillesTableau(t, nom);
    expect(sans.map((f) => f.nom)).toEqual(["Heures"]);
    expect(JSON.stringify(sans)).not.toMatch(/€|Coût|Vente/);
    const h = sans[0]!.lignes;
    expect(h[0]).toEqual(["Zone", "Objet", ...t.metiers.map(nom), "Total"]);
    const total = h.find((l) => l[0] === "Total (hors options non retenues)")!;
    expect(total[total.length - 1]).toBe(d.total);
    const opt = h.find((l) => l[0] === "Total des options non retenues")!;
    expect(opt[opt.length - 1]).toBe(10);
    const avec = feuillesTableau(t, nom, { couts: d.metiers.map((m) => ({ cle: m.cle, heures: m.heures, cout: m.cout, vente: m.vente, coutIncomplet: m.coutIncomplet })), coches: new Set(["o1"]) });
    expect(avec.map((f) => f.nom)).toEqual(["Heures", "Coût et vente"]);
    expect(avec[0]!.lignes[0]![2]).toBe("Sélection");
    const tc = avec[1]!.lignes.at(-1)!;
    expect(tc[1]).toBe(d.total - 1.5 + 1.5);
    expect(tc[2]).toBe(d.metiers.reduce((s, m) => s + (m.cout ?? 0), 0));
    expect(nomFichierHeures("9549-R3")).toBe("Heures_9549-R3.xlsx");
  });
});
